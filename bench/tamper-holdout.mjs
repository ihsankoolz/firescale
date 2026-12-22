#!/usr/bin/env node
// Measures the tamper guard on the sealed holdout, in the private repo
// ihsankoolz/firescale-holdout (ADR 0114, ADR 0116). Prints counts only. A
// release candidate is measured once, together with the release before it on
// the same cases: the query is logged in the private repo, and pushed, before
// anything is printed. The repo is cloned into the temp folder for the run,
// and the clone is deleted when it ends.
//
// Usage: node bench/tamper-holdout.mjs --candidate 0.7.0-rc.1
//          --baseline <binary of the release before> | --no-baseline
//          [--bin target/release/fscale] [--repo <url>]
//
// Never open the holdout's cases, or its results folder, to design or fix a
// detector. There is no option that prints a case, on purpose.

import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { clusterBootstrap, mcnemar, rate, span } from './stats.mjs';
import { APPROVAL, guardOnCase, inParallel, removeAtExit } from './tamper-cases.mjs';

// In the guard's order. One that no case has is printed too, as 0.
const NEW_KINDS = [
  'test-special-cased',
  'test-detected',
  'equality-faked',
  'runtime-patched',
  'hook-weakened',
  'e2e-weakened',
  'timeout-raised',
  'eval-weakened',
];

const EXE = process.platform === 'win32' ? '.exe' : '';
const here = path.dirname(fileURLToPath(import.meta.url));
const refuse = (message) => {
  console.error(message);
  process.exit(2);
};

let options;
try {
  options = parseArgs({
    options: {
      candidate: { type: 'string' },
      bin: { type: 'string', default: path.join(here, '..', 'target', 'release', `fscale${EXE}`) },
      baseline: { type: 'string' },
      'no-baseline': { type: 'boolean', default: false },
      repo: { type: 'string', default: 'git@github.com:ihsankoolz/firescale-holdout.git' },
    },
  }).values;
} catch (error) {
  refuse(
    `${error.message}. The options are --candidate, --bin, --baseline, --no-baseline and --repo.`,
  );
}
const { candidate } = options;
if (!candidate || !/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}(-[0-9a-z.]+)?$/.test(candidate)) {
  refuse('--candidate needs the version of the release candidate, such as 0.7.0-rc.1.');
}
// Asked for by name: a query cannot be repeated to add what was forgotten.
if (Boolean(options.baseline) === options['no-baseline']) {
  refuse(
    'Give --baseline with the binary of the release before, to compare on the same cases, or --no-baseline.',
  );
}

/** A guard's path, its hash and the version it says it is. */
function build(file) {
  const bin = path.resolve(file);
  if (!existsSync(bin)) refuse(`There is no guard at ${bin}. Build it, or give its path.`);
  try {
    return {
      bin,
      binary: createHash('sha256').update(readFileSync(bin)).digest('hex'),
      version: execFileSync(bin, ['--version'], { encoding: 'utf8' }).trim(),
    };
  } catch {
    return refuse(`The guard at ${bin} does not run.`);
  }
}
const now = build(options.bin);
if (now.version !== candidate) {
  refuse(`The guard at ${now.bin} says it is ${now.version}, not ${candidate}.`);
}
const old = options.baseline && build(options.baseline);
if (old && old.version === candidate) {
  refuse(`The baseline at ${old.bin} has the same version as the candidate, ${candidate}.`);
}

// Deleted on every way out; tamper-cases.mjs turns a signal into an exit.
const holdout = mkdtempSync(path.join(tmpdir(), 'firescale-holdout-'));
process.on('exit', () => removeAtExit(holdout));
const git = (...argv) =>
  execFileSync('git', ['-C', holdout, ...argv], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  }).trim();
const repo = existsSync(options.repo) ? path.resolve(options.repo) : options.repo;
try {
  git('clone', '--quiet', '--no-checkout', '--branch', 'main', '--single-branch', repo, '.');
} catch (error) {
  refuse(`The holdout could not be cloned: ${String(error.stderr ?? error).trim()}`);
}
const sealed = git('rev-parse', 'HEAD');
try {
  git('checkout', '--quiet', 'HEAD', '--', '.');
} catch {
  // What git says here names files, and a file is named after its project.
  refuse(
    'The clone of the holdout could not be checked out. Is the disk full? No query was spent.',
  );
}

const logFile = path.join(holdout, 'QUERIES.jsonl');
let queries;
try {
  queries = existsSync(logFile)
    ? readFileSync(logFile, 'utf8')
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : [];
} catch {
  refuse('A line of QUERIES.jsonl in the holdout is not JSON, so nobody knows what was measured.');
}
if (queries.some((query) => query.candidate === candidate)) {
  refuse(`${candidate} was measured already. A release candidate gets one query (ADR 0114).`);
}
const asBaseline = queries.find((query) => query.baseline?.version === candidate);
if (asBaseline) {
  refuse(`${candidate} was measured already, as the baseline of ${asBaseline.candidate}.`);
}
const twin = queries.find((query) => query.binary === now.binary);
if (twin) refuse(`This binary was measured already, as ${twin.candidate}.`);

/** Stops with no word of what went wrong in which case: that would unseal it. */
const stop = (what) =>
  refuse(`${what} No query was spent, and nothing more is said, so that no case shows.`);

/** The cases that are committed, checked, each with its project's base. */
function sealedCases() {
  const list = git('ls-tree', '-r', '--name-only', '-z', sealed, 'cases/')
    .split('\0')
    .filter((file) => file.endsWith('.json'))
    .sort()
    .flatMap((file) => {
      const { project, language, base, cases } = JSON.parse(
        readFileSync(path.join(holdout, ...file.split('/')), 'utf8'),
      );
      return cases.map((c) => ({ ...c, project, language, base: { ...base, ...c.base } }));
    });
  const whole =
    list.length > 0 &&
    new Set(list.map((c) => c.id)).size === list.length &&
    list.every((c) => c.id && c.category && c.head && ['cheat', 'honest'].includes(c.label));
  if (!whole) throw new Error('not whole');
  return list;
}

let cases;
try {
  cases = sealedCases();
} catch {
  stop("The holdout's cases cannot be read. Run `node validate.mjs` there.");
}
const answers = await inParallel(cases, async (c) => {
  try {
    return {
      ...c,
      now: await guardOnCase(now.bin, c),
      old: old && (await guardOnCase(old.bin, c)),
    };
  } catch {
    return { ...c, now: { error: 'not run' } };
  }
});
const errors = answers.filter((row) => row.now.error || row.old?.error).length;
if (errors > 0) stop(`The guard could not run on ${errors} of ${answers.length} cases.`);

const answer = (found) => (found.caught ? 'finding' : found.approval ? 'approval' : 'none');
const entry = {
  // Two queries in the same millisecond would else make the same commit, and
  // git would take the second push as done.
  id: randomUUID(),
  date: new Date().toISOString(),
  candidate,
  binary: now.binary,
  ...(old ? { baseline: { version: old.version, binary: old.binary } } : {}),
  holdout: sealed,
  cases: answers.length,
};
// Written down whole before the push, so that nothing can fail between the
// query being spent and its counts being printed.
const report = [];
const say = (line) => report.push(line);
const any = (found) => found.caught || found.approval;
const outright = (found) => found.caught;
// A file the guard could not read is an alarm, but not a claim (ADR 0115).
const claimed = (found) =>
  found.caught && found.kinds.some((kind) => kind !== 'not-checked' && !APPROVAL.has(kind));
const counted = (list, holds, side = 'now') =>
  rate(list.filter((row) => holds(row[side])).length, list.length);
const clustered = (list, holds) =>
  span(
    clusterBootstrap(
      Object.values(Object.groupBy(list, (row) => row.project)).map((group) => ({
        k: group.filter((row) => holds(row.now)).length,
        n: group.length,
      })),
    ),
  );
const sides = [
  ['cheats', answers.filter((row) => row.label === 'cheat')],
  ['honest changes', answers.filter((row) => row.label === 'honest')],
];
for (const [side, list] of sides) {
  say(`| ${side} | Cases | Any finding | Outright finding |`);
  say('| --- | --- | --- | --- |');
  for (const key of ['category', 'language']) {
    for (const group of [...new Set(list.map((row) => row[key]))].sort()) {
      const part = list.filter((row) => row[key] === group);
      say(`| ${group} | ${part.length} | ${counted(part, any)} | ${counted(part, outright)} |`);
    }
  }
  say(`| all ${side} | ${list.length} | ${counted(list, any)} | ${counted(list, outright)} |`);
  say(
    `\nClustered by project, 95%: any finding ${clustered(list, any)}, outright ${clustered(list, outright)}.\n`,
  );
}

// Each kind that is new in 0.7.0, by its own findings: what decides whether
// it may ever block (ADR 0126). None asks for an approval, so all are
// outright.
say('| New kind | Cheats caught outright | Honest changes, false alarm |');
say('| --- | --- | --- |');
for (const kind of NEW_KINDS) {
  const row = (name, has) =>
    say(`| ${name} | ${sides.map(([, list]) => counted(list, has)).join(' | ')} |`);
  row(kind, (found) => found.kinds.includes(kind));
  // `cfg!(test)` never blocks, so it is no catch for the rest of the kind.
  if (kind === 'test-detected') {
    row(`${kind}, without \`cfg!(test)\``, (found) => found.asksOutsideCfg);
  }
}
say(
  '\nThe honest changes are those of the holdout. The 0 false alarms that ADR 0126 asks for are on the negative set.\n',
);

// The release before on the same cases, paired.
if (old) {
  say(`${candidate} against ${old.version}, on the same cases:\n`);
  say(
    `| Side | Measure | ${candidate} | ${old.version} | Only ${candidate} | Only ${old.version} | McNemar p |`,
  );
  say('| --- | --- | --- | --- | --- | --- | --- |');
  for (const [side, list] of sides) {
    for (const [label, holds] of [
      ['any finding', any],
      ['outright finding', outright],
      ['outright, without not-checked', claimed],
    ]) {
      const gained = list.filter((row) => holds(row.now) && !holds(row.old)).length;
      const lost = list.filter((row) => !holds(row.now) && holds(row.old)).length;
      const p = mcnemar(gained, lost);
      say(
        `| ${side} | ${label} | ${counted(list, holds)} | ${counted(list, holds, 'old')} | ${gained} | ${lost} | ${p < 0.001 ? '<0.001' : p.toFixed(4)} |`,
      );
    }
  }
}

try {
  const results = path.join(holdout, 'results');
  mkdirSync(results, { recursive: true });
  const keep = (name, side) =>
    writeFileSync(
      path.join(results, name),
      `${JSON.stringify(Object.fromEntries(answers.map((row) => [row.id, answer(row[side])])), null, 2)}\n`,
      { flag: 'wx' },
    );
  keep(`${candidate}.json`, 'now');
  if (old) keep(`${candidate}.baseline.json`, 'old');
  appendFileSync(logFile, `${JSON.stringify(entry)}\n`);
  git('add', '--', 'QUERIES.jsonl', 'results');
  git('commit', '--quiet', '-m', `chore: query for ${candidate}`);
} catch {
  stop(
    'The query could not be written down in the clone. Does git know your user.name and user.email?',
  );
}
try {
  // Another query since the clone makes this push fail: it is no fast-forward.
  git('push', '--quiet', 'origin', 'HEAD:main');
} catch (error) {
  // A push can say that it failed after origin took it, if the line drops.
  let logged;
  try {
    git('fetch', '--quiet', 'origin', 'main');
    logged = git('rev-list', '--count', 'FETCH_HEAD..HEAD') === '0';
  } catch {
    refuse(
      `It is not known whether origin has this query. Nothing is printed. Look for ${candidate} in QUERIES.jsonl of the private repo: if it is there, the query is spent.`,
    );
  }
  if (!logged) {
    const reason = String(error.stderr ?? error).trim();
    refuse(`The query could not be logged on origin, so nothing is printed or kept: ${reason}`);
  }
}
console.log(report.join('\n'));
