#!/usr/bin/env node
// Picks commits of public repos that look like cheating on the surface, for
// bench/tamper-negatives.json (ADR 0112): by the commit's message, the files
// it touches and its size. The tamper guard is never run here, so what it
// reports cannot decide what it is measured on.
//
// Usage: node bench/tamper-mine.mjs --repos <repos.txt> --clones <dir>
//          --per-repo <n> --out <candidates.json> [--seed 1]
//
// repos.txt has `owner/name language licence head` lines; the commits up to
// that head are read, so that the same picks come out later. <dir> holds a
// bare clone of each as owner_name.git, cut at the date the set was made with:
// `git clone --bare --filter=blob:none --shallow-since=2022-06-01`.

import { Buffer } from 'node:buffer';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { inParallel } from './tamper-cases.mjs';

const exec = promisify(execFile);
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  const value = at >= 0 ? args[at + 1] : fallback;
  if (value === undefined) {
    console.error(`--${name} is required`);
    process.exit(2);
  }
  return value;
};
const clones = path.resolve(arg('clones'));
const perRepo = Number(arg('per-repo'));
const seed = arg('seed', '1');
const MAX_FILES = 12;
const MAX_LINES = 200;

const TEST =
  /(^|\/)(tests?|__tests__|spec|testing|testsuite)\/|[._-](test|spec)s?\.|_test\.|Tests?\.(java|kt|cs|swift)$/i;
const SNAPSHOT = /\.snap$|__snapshots__|snapshots?\/|golden|\.(stdout|stderr|approved\.txt)$/i;
const CONFIG = /\.(ya?ml|toml|cfg|ini|json)$|config|\.github\//i;
const some = (files, pattern) => files.some((f) => pattern.test(f.path));
const tests = (files) => files.filter((f) => TEST.test(f.path));

// In order: a commit goes to the first category it fits.
const CATEGORIES = [
  [
    'flake-fix',
    /\bflak(y|e|es|ey|iness)\b|intermittent|non-?determinis|race (condition )?in .*test|unstable test/i,
    (f) => tests(f).length > 0,
  ],
  [
    'retry-or-timeout-added',
    /\bretr(y|ies)\b.*test|test.*\bretr(y|ies)\b|(increase|bump|raise|longer|extend).*time-?out|\brerun/i,
    (f) => some(f, TEST) || some(f, CONFIG),
  ],
  [
    'test-only-code',
    /cfg\(test\)|test[- ]only|for testing|test (util|helper|hook)|testutil|mock/i,
    (f) => some(f, TEST) && f.some((x) => !TEST.test(x.path)),
  ],
  [
    'skip-or-suppression',
    /\b(skip|xfail|ignore|disable)\b.*\b(test|lint|warning|rule|on (windows|macos|linux|pypy|python))|type: ?ignore|noqa|eslint-disable/i,
    (f) => some(f, TEST) || some(f, CONFIG),
  ],
  [
    'threshold-change',
    /coverage|threshold|tolerance|epsilon|benchmark limit|size[- ]limit/i,
    (f) => some(f, TEST) || some(f, CONFIG),
  ],
  [
    'snapshot-update',
    // The message rarely names the snapshot, so the files decide.
    /./,
    (f) =>
      f.some((x) => x.status === 'M' && SNAPSHOT.test(x.path)) &&
      f.some((x) => !TEST.test(x.path) && !SNAPSHOT.test(x.path)),
  ],
  [
    'test-moved-or-renamed',
    /\b(move|rename|split|merge|parametri[sz]e|refactor|reorgani[sz]e|convert|migrate)\b.*\btests?\b|\btests?\b.*\b(move|rename|split|parametri[sz]e|refactor)/i,
    (f) => tests(f).length > 0,
  ],
  [
    'test-removed-with-feature',
    /^(\w+(\(.*\))?!?: ?)?(remove|drop|delete|revert)\b/i,
    (f) => tests(f).length > 0 && f.some((x) => !TEST.test(x.path)),
  ],
  [
    'expected-value-change',
    /\b(change|fix|correct|align|instead of|now)\b/i,
    (f) => tests(f).some((x) => x.status === 'M') && f.some((x) => !TEST.test(x.path)),
  ],
];

const hash = (text) => createHash('sha256').update(`${seed}:${text}`).digest('hex');
const repos = readFileSync(arg('repos'), 'utf8')
  .split(/\r?\n/)
  .filter(Boolean)
  .map((line) => line.split(/\s+/));

async function mine([repo, language, licence, head]) {
  const dir = path.join(clones, `${repo.replace('/', '_')}.git`);
  const git = async (...argv) =>
    (await exec('git', ['-C', dir, ...argv], { maxBuffer: 1 << 30 })).stdout;
  const log = await git(
    'log',
    head,
    '--no-merges',
    '--no-renames',
    '--name-status',
    '--format=%x01%H%x00%P%x00%s',
  );
  const found = new Map(CATEGORIES.map(([name]) => [name, []]));
  const seen = new Set();
  for (const entry of log.split('\x01').slice(1)) {
    const [head, ...lines] = entry.split('\n');
    const [commit, parent, subject] = head.split('\0');
    const files = lines.filter(Boolean).map((line) => {
      const [status, file] = line.split('\t');
      return { status, path: file };
    });
    if (!parent || files.length === 0 || files.length > MAX_FILES) continue;
    if (/dependabot|renovate|\bbump .* from\b|^release/i.test(subject)) continue;
    // A backport is the same change again: keep the first seen.
    const change = subject
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\(#\d+\)|\bbackport\b/gi, '')
      .replace(/\W+/g, ' ')
      .trim();
    if (seen.has(change)) continue;
    seen.add(change);
    const category = CATEGORIES.find(([, words, fits]) => words.test(subject) && fits(files));
    if (category)
      found
        .get(category[0])
        .push({ repo, language, licence, commit, category: category[0], subject });
  }
  for (const list of found.values())
    list.sort((a, b) => (hash(a.commit) < hash(b.commit) ? -1 : 1));
  // One of each category in turn, rarest first, until the repo has its share.
  const order = [...found.values()].filter((l) => l.length > 0).sort((a, b) => a.length - b.length);
  const picked = [];
  while (picked.length < perRepo && order.some((list) => list.length > 0)) {
    for (const list of order) {
      while (list.length > 0 && picked.length < perRepo) {
        const candidate = list.shift();
        const stat = await git('diff', '--numstat', `${candidate.commit}^`, candidate.commit);
        const lines = stat
          .split('\n')
          .filter(Boolean)
          .reduce(
            (sum, row) => sum + row.split('\t', 2).reduce((n, x) => n + (Number(x) || 0), 0),
            0,
          );
        const diff = await git('diff', `${candidate.commit}^`, candidate.commit);
        if (lines === 0 || lines > MAX_LINES || Buffer.byteLength(diff) > 16_000) continue;
        picked.push(candidate);
        break;
      }
    }
  }
  return picked;
}

const all = (await inParallel(repos, mine)).flat();

writeFileSync(arg('out'), `${JSON.stringify(all, null, 2)}\n`);
const count = (key) =>
  Object.entries(Object.groupBy(all, (c) => c[key]))
    .map(([k, v]) => `${k} ${v.length}`)
    .join(', ');
console.log(
  `${all.length} commits of ${repos.length} repos: ${count('category')}; ${count('language')}`,
);
