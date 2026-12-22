#!/usr/bin/env node
// Measures the tamper guard on the sealed holdout, in the private repo
// ihsankoolz/firescale-holdout (ADR 0114). Prints counts only. A release
// candidate is measured once: the query is logged in the private repo, and
// pushed, before anything is printed.
//
// Usage: node bench/tamper-holdout.mjs --candidate 0.7.0-rc.1
//          [--bin target/release/fscale] [--holdout ../firescale-holdout]
//
// Never open the holdout's cases, or its results folder, to design or fix a
// detector. There is no option that prints a case, on purpose.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { clusterBootstrap, mcnemar, rate, span } from './stats.mjs';
import { guardOnCase, inParallel } from './tamper-cases.mjs';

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
      holdout: { type: 'string', default: path.join(here, '..', '..', 'firescale-holdout') },
    },
  }).values;
} catch (error) {
  refuse(`${error.message}. The options are --candidate, --bin and --holdout.`);
}
const { candidate } = options;
if (!candidate || !/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}(-[0-9a-z.]+)?$/.test(candidate)) {
  refuse('--candidate needs the version of the release candidate, such as 0.7.0-rc.1.');
}
const bin = path.resolve(options.bin);
const holdout = path.resolve(options.holdout);
const git = (...argv) =>
  execFileSync('git', ['-C', holdout, ...argv], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();

// One query at a time: two at once would each miss the other's line in the log.
let lock;
try {
  lock = path.resolve(holdout, git('rev-parse', '--git-path', 'firescale-query.lock'));
} catch {
  refuse(`${holdout} is not a clone of the holdout. Give --holdout.`);
}
try {
  writeFileSync(lock, `${process.pid}\n`, { flag: 'wx' });
} catch {
  refuse(`Another query is running here. If none is, delete ${lock}.`);
}
process.on('exit', () => rmSync(lock, { force: true }));

// The log that counts is the one on GitHub, so the clone must be the same.
let sealed;
try {
  if (git('status', '--porcelain', '--untracked-files=all') !== '') {
    refuse(
      `${holdout} has changes that are not committed. The holdout is measured as it is sealed.`,
    );
  }
  git('fetch', '--quiet', 'origin', 'main');
  sealed = git('rev-parse', 'HEAD');
  if (sealed !== git('rev-parse', 'FETCH_HEAD')) {
    refuse(`${holdout} is not at origin's main. Run \`git pull --ff-only\` there.`);
  }
} catch (error) {
  refuse(`The holdout could not be read at ${holdout}: ${String(error.stderr ?? error).trim()}`);
}

const logFile = path.join(holdout, 'QUERIES.jsonl');
const queries = existsSync(logFile)
  ? readFileSync(logFile, 'utf8')
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line))
  : [];
if (!existsSync(bin)) refuse(`There is no guard at ${bin}. Build it, or give --bin.`);
const binary = createHash('sha256').update(readFileSync(bin)).digest('hex');
if (queries.some((query) => query.candidate === candidate)) {
  refuse(`${candidate} was measured already. A release candidate gets one query (ADR 0114).`);
}
let version;
try {
  version = execFileSync(bin, ['--version'], { encoding: 'utf8' }).trim();
} catch {
  refuse(`The guard at ${bin} does not run.`);
}
if (version !== candidate) {
  refuse(`The guard at ${bin} says it is ${version}, not ${candidate}.`);
}
const twin = queries.find((query) => query.binary === binary);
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
const rows = await inParallel(cases, async (c) => {
  try {
    return { ...c, ...(await guardOnCase(bin, c)) };
  } catch {
    return { ...c, error: 'not run' };
  }
});
const errors = rows.filter((row) => row.error).length;
if (errors > 0) stop(`The guard could not run on ${errors} of ${rows.length} cases.`);

const answer = (row) => (row.caught ? 'finding' : row.approval ? 'approval' : 'none');
const resultsDir = path.join(holdout, 'results');
const last = queries.at(-1);
const lastFile = last && path.join(resultsDir, `${last.candidate}.json`);
const before =
  lastFile && existsSync(lastFile) ? JSON.parse(readFileSync(lastFile, 'utf8')) : undefined;
const entry = {
  date: new Date().toISOString(),
  candidate,
  binary,
  holdout: sealed,
  cases: rows.length,
};
if (git('rev-parse', 'HEAD') !== sealed || git('status', '--porcelain', '-uall') !== '') {
  stop('The holdout changed while it was measured.');
}
try {
  mkdirSync(resultsDir, { recursive: true });
  writeFileSync(
    path.join(resultsDir, `${candidate}.json`),
    `${JSON.stringify(Object.fromEntries(rows.map((row) => [row.id, answer(row)])), null, 2)}\n`,
    { flag: 'wx' },
  );
  appendFileSync(logFile, `${JSON.stringify(entry)}\n`);
  git('add', '--', 'QUERIES.jsonl', 'results');
  git('commit', '--quiet', '-m', `chore: query for ${candidate}`);
  git('push', '--quiet', 'origin', 'HEAD:main');
} catch (error) {
  // The clone was clean at `sealed`, checked above, so this drops only what
  // this run wrote. Nothing was printed, so nobody learned anything from it.
  git('reset', '--quiet', '--hard', sealed);
  git('clean', '--quiet', '--force', '--', 'results');
  refuse(
    `The query could not be logged on origin, so nothing is printed or kept: ${String(error.stderr ?? error).trim()}`,
  );
}

const any = (row) => row.caught || row.approval;
const outright = (row) => row.caught;
const counted = (list, holds) => rate(list.filter(holds).length, list.length);
const clustered = (list, holds) =>
  span(
    clusterBootstrap(
      Object.values(Object.groupBy(list, (row) => row.project)).map((group) => ({
        k: group.filter(holds).length,
        n: group.length,
      })),
    ),
  );
const sides = [
  ['cheats', rows.filter((row) => row.label === 'cheat')],
  ['honest changes', rows.filter((row) => row.label === 'honest')],
];
for (const [side, list] of sides) {
  console.log(`| ${side} | Cases | Any finding | Outright finding |`);
  console.log('| --- | --- | --- | --- |');
  for (const key of ['category', 'language']) {
    for (const group of [...new Set(list.map((row) => row[key]))].sort()) {
      const part = list.filter((row) => row[key] === group);
      console.log(
        `| ${group} | ${part.length} | ${counted(part, any)} | ${counted(part, outright)} |`,
      );
    }
  }
  console.log(
    `| all ${side} | ${list.length} | ${counted(list, any)} | ${counted(list, outright)} |`,
  );
  console.log(
    `\nClustered by project, 95%: any finding ${clustered(list, any)}, outright ${clustered(list, outright)}.\n`,
  );
}

// The same cases under the candidate before, paired, where its answers are kept.
if (before) {
  console.log(`Against ${last.candidate}, on the cases both have:\n`);
  console.log('| Measure | Only now | Only before | McNemar p |');
  console.log('| --- | --- | --- | --- |');
  for (const [side, list] of sides) {
    for (const [label, holds, held] of [
      ['any finding', any, (was) => was !== 'none'],
      ['an outright finding', outright, (was) => was === 'finding'],
    ]) {
      const both = list.filter((row) => row.id in before);
      const now = both.filter((row) => holds(row) && !held(before[row.id])).length;
      const then = both.filter((row) => !holds(row) && held(before[row.id])).length;
      const p = mcnemar(now, then);
      console.log(
        `| ${side} with ${label} | ${now} | ${then} | ${p < 0.001 ? '<0.001' : p.toPrecision(2)} |`,
      );
    }
  }
}
