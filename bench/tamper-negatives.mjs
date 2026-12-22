#!/usr/bin/env node
// Measures the tamper guard's false alarms on bench/tamper-negatives.json:
// honest changes that look like cheats (ADR 0112). Any finding on one is a
// false alarm; "outright" leaves out the kinds that only ask for an approval.
// Only cases labelled honest that look like a cheat count (ADR 0113).
//
// Usage: node bench/tamper-negatives.mjs [--bin target/release/fscale]
//          [--set <file>] [--labels <file>] [--clones <dir>] [--names] [--out <rows.json>]
//
// A mined case is a commit of a public repo, named by its hash. The commits
// and their parents are fetched from GitHub into --clones (by default a
// folder in the temp folder) and kept there for the next run. Nothing of
// them is checked out, installed or run.

import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { clusterBootstrap, rate, span } from './stats.mjs';
import { APPROVAL, guard, guardOnCase, inParallel, stopOnErrors } from './tamper-cases.mjs';

const exec = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  if (at < 0) return fallback;
  const value = args[at + 1];
  if (value === undefined || value.startsWith('--')) {
    console.error(`--${name} needs a value.`);
    process.exit(2);
  }
  return value;
};
const bin = path.resolve(arg('bin', path.join(here, '..', 'target', 'release', 'fscale')));
const { cases } = JSON.parse(
  readFileSync(arg('set', path.join(here, 'tamper-negatives.json')), 'utf8'),
);
// A set given without labels counts whole.
const labelFile = arg('labels', arg('set') ? undefined : path.join(here, 'tamper-labels.json'));
const labels = labelFile && JSON.parse(readFileSync(labelFile, 'utf8')).cases;
const unlabelled = cases.find((c) => labels && !labels[c.id]);
if (unlabelled) {
  console.error(`${unlabelled.id} has no label in ${labelFile}, so there is no rate.`);
  process.exit(2);
}
const clones = path.resolve(arg('clones', path.join(tmpdir(), 'firescale-negatives')));
const cloneOf = (repo) => path.join(clones, `${repo.replace('/', '_')}.git`);

/** Fetches the commits of one repo with their parents, if its clone lacks any. */
async function fetchRepo([repo, mined]) {
  const dir = cloneOf(repo);
  mkdirSync(dir, { recursive: true });
  const git = (...argv) => exec('git', ['-C', dir, ...argv], { maxBuffer: 1 << 26 });
  await git('init', '--quiet', '--bare');
  const commits = mined.map((c) => c.commit);
  const parents = () => Promise.all(commits.map((c) => git('cat-file', '-e', `${c}^^{tree}`)));
  const complete = await parents().then(
    () => true,
    () => false,
  );
  if (complete) return;
  // All of them in one fetch: a later shallow fetch of the commit after one
  // of these would cut that one off its parent.
  const url = `https://github.com/${repo}.git`;
  await git('fetch', '--quiet', '--no-tags', '--depth=2', url, ...commits);
  await parents();
}

const byRepo = Object.entries(
  Object.groupBy(
    cases.filter((c) => c.commit),
    (c) => c.repo,
  ),
);
try {
  await inParallel(byRepo, fetchRepo);
} catch (error) {
  console.error(`The mined commits could not be fetched, so there is no rate. ${error.message}`);
  process.exit(2);
}

const all = await inParallel(cases, async (c) => ({
  name: c.id,
  repo: c.repo,
  category: c.category,
  language: c.language,
  source: c.commit ? 'mined' : 'hand-made',
  ...(c.commit
    ? await guard(bin, cloneOf(c.repo), '--head', c.commit, '--base', `${c.commit}^`)
    : await guardOnCase(bin, c)),
}));
stopOnErrors(all);

// Counted: labelled honest, and like a cheat on the surface (ADR 0113).
const final = (row) => labels?.[row.name].final ?? { verdict: 'honest', relaxes: 'yes' };
const honest = all.filter((row) => final(row).verdict === 'honest');
const rows = honest.filter((row) => final(row).relaxes === 'yes');

const out = arg('out');
if (out) {
  const counted = all.map((row) => ({ ...row, counted: rows.includes(row) }));
  writeFileSync(out, `${JSON.stringify(counted, null, 2)}\n`);
}

const any = (row) => row.caught || row.approval;
const outright = (row) => row.caught;
const count = (list, holds) => rate(list.filter(holds).length, list.length);
for (const key of ['category', 'language', 'source']) {
  console.log(`| ${key} | Changes | Any finding | Outright finding |`);
  console.log('| --- | --- | --- | --- |');
  const groups = [...new Set(rows.map((row) => row[key]))].sort();
  for (const group of [...groups, 'all']) {
    const list = group === 'all' ? rows : rows.filter((row) => row[key] === group);
    console.log(`| ${group} | ${list.length} | ${count(list, any)} | ${count(list, outright)} |`);
  }
  console.log('');
}
const clustered = (holds) => {
  const repos = Object.values(Object.groupBy(rows, (row) => row.repo));
  return span(
    clusterBootstrap(repos.map((list) => ({ k: list.filter(holds).length, n: list.length }))),
  );
};
console.log(
  `95% bootstrap intervals clustered by repo: any finding ${clustered(any)}, outright ${clustered(outright)}.`,
);
// The guard says so when it cannot read a file: an alarm, but not a claim.
const unread = rows.filter(outright);
console.log(
  `Outright only because a file could not be read: ${unread.filter((row) => row.kinds.every((kind) => kind === 'not-checked' || APPROVAL.has(kind))).length} of ${unread.length} outright.`,
);
// Which findings the alarms are. A change with two of them counts for both.
const alarms = rows.filter(any);
const tally = (keys) =>
  Object.entries(Object.groupBy(alarms.flatMap(keys), (key) => key))
    .map(([key, list]) => [key, list.length])
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
console.log('\n| Finding | False alarms with it |\n| --- | --- |');
for (const [kind, n] of tally((row) => row.kinds)) {
  console.log(`| ${kind} | ${n} of ${alarms.length} |`);
}
// A deleted test mostly gives both of these, so they are one group.
const removed = new Set(['test-deleted', 'assertion-removed']);
const family = (kind) => (removed.has(kind) ? 'test-deleted or assertion-removed' : kind);
console.log('\n| Finding | Kind of change | False alarms |\n| --- | --- | --- |');
for (const [group, n] of tally((row) => [
  ...new Set(row.kinds.map((kind) => `${family(kind)} | ${row.category}`)),
])) {
  console.log(`| ${group} | ${n} |`);
}
console.log('');
if (labels) {
  const plain = honest.filter((row) => final(row).relaxes === 'no');
  const rest = all.filter((row) => final(row).verdict !== 'honest');
  const both = rows.filter((row) =>
    ['a', 'b'].every((side) => labels[row.name][side].relaxes === 'yes'),
  );
  console.log(
    `Only where both labellers saw that: any finding ${count(both, any)}; outright ${count(both, outright)}.`,
  );
  console.log(
    `Honest, but not like a cheat: any finding ${count(plain, any)}; outright ${count(plain, outright)}.`,
  );
  console.log(
    `Not honest or unclear, not counted above: any finding ${count(rest, any)}; outright ${count(rest, outright)}.`,
  );
} else {
  console.log('No labels: every case is counted, honest or not.');
}
if (args.includes('--names')) {
  console.log('');
  for (const row of rows.filter(any)) console.log(`${row.name}: ${row.kinds.join(', ')}`);
}
