#!/usr/bin/env node
// Production for the eight firescale packages (ADR 0092, steps 8 and 10):
// only dist-tags move. Nothing is ever unpublished.
//
//   record   --version <v> --out <file>
//            Reads the current `latest` of all eight from the registry and
//            writes it to <file>. Refuses a pre-release, a `latest` that is
//            already <v> (a record never holds the candidate), and a <v> lower
//            than the latest of firescale. Moves nothing.
//   promote  --version <v> --record <file> --dir <artifacts>
//            Checks that the registry holds the built bytes of all eight, and
//            that each `latest` is still the recorded one (or already <v>);
//            then moves `latest` to <v>, the platform packages first and
//            firescale last, and reads each back.
//   fetch    --version <v> --sums <file> --out <dir>
//            For the Promote workflow (ADR 0109): downloads the eight
//            tarballs of <v> from the registry, checks each against the
//            integrity npm gives for it and against <file>, the SHA256SUMS the
//            Release run attached to its GitHub release (ADR 0108), and lays
//            them out in <dir> as the build's artifacts are (npm-<platform>,
//            the sdk and firescale with linux-x64, a SHA256SUMS in each), so
//            that `promote --dir <dir>` checks and moves them as in a release.
//            Writes nothing unless all eight match.
//   sums-asset --version <v> --release <file>
//            Reads <file>, the GitHub release of v<v> as the REST API gives
//            it, and prints the API url of its SHA256SUMS, after checking that
//            the release is v<v>, not a draft, and that the one SHA256SUMS on
//            it was uploaded by the Release workflow (github-actions[bot]).
//   release-run --version <v> --run <file> --jobs <file>
//            For the Promote workflow: <file> is the latest Release run of the
//            tag v<v> (REST API), and <jobs> its jobs, one a line. Refuses
//            unless that run has finished without success, its staging job
//            published, its own promotion and rollback never ran, and every
//            other job passed, was skipped, or was never started by GitHub
//            (cancelled with runner_id 0, ADR 0110). Promote finishes only a
//            run that could not finish, never one that failed.
//   rollback --record <file>
//            Moves `latest` back to the recorded version on every package
//            whose `latest` is the candidate, firescale first, and reads each
//            back. A `latest` that is neither is left alone: someone else
//            moved it. Tries every package, then fails if any could not be
//            moved.
//
// Moving a dist-tag through trusted publishing (OIDC) needs npm 11.21.0 or
// later and "Allow npm dist-tag" on the package's trusted publisher. A call
// that fails stops the job; a call that exits 0 is not trusted: every tag is
// read back from the registry.
//
// FSCALE_NPM_COMMAND replaces `npm` and the registry (the tests and the
// rehearsal); the real npm is refused in a run that is not a tag push.
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  PACKAGES,
  PLATFORMS,
  ReleaseError,
  SHARED_FROM,
  VERSION,
  assertRealNpmAllowed,
  atLeast,
  checkOnRegistry,
  compareVersions,
  distTags,
  isPrerelease,
  npm,
  plan,
  registryUrl,
  runScript,
  tarballs,
  versionDocument,
  waitMs,
} from './release-registry.mjs';

const MIN_NPM = [11, 21, 0];
const USAGE = [
  'Usage: node scripts/promote-npm.mjs record --version <v> --out <file>',
  '       node scripts/promote-npm.mjs promote --version <v> --record <file> --dir <artifacts>',
  '       node scripts/promote-npm.mjs fetch --version <v> --sums <file> --out <dir>',
  '       node scripts/promote-npm.mjs sums-asset --version <v> --release <file>',
  '       node scripts/promote-npm.mjs release-run --version <v> --run <file> --jobs <file>',
  '       node scripts/promote-npm.mjs rollback --record <file>',
].join('\n');
const READS = 10;
const READ_WAIT = 6000;

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = { command };
  for (let i = 0; i < rest.length; i += 2) {
    const key = rest[i] ?? '';
    const value = rest[i + 1];
    if (
      ![
        '--version',
        '--out',
        '--record',
        '--dir',
        '--sums',
        '--release',
        '--run',
        '--jobs',
      ].includes(key) ||
      value === undefined
    ) {
      throw new ReleaseError(`unknown argument "${key}".\n${USAGE}`);
    }
    options[key.slice(2)] = value;
  }
  const need = {
    record: ['version', 'out'],
    promote: ['version', 'record', 'dir'],
    fetch: ['version', 'sums', 'out'],
    'sums-asset': ['version', 'release'],
    'release-run': ['version', 'run', 'jobs'],
    rollback: ['record'],
  }[command ?? ''];
  if (!need) throw new ReleaseError(`unknown command "${command ?? ''}".\n${USAGE}`);
  for (const key of need) {
    if (!options[key]) throw new ReleaseError(`${command} needs --${key}.\n${USAGE}`);
  }
  if (options.version !== undefined && !VERSION.test(options.version)) {
    throw new ReleaseError(`"${options.version}" is not a version such as 1.2.3.`);
  }
  return options;
}

function refusePrerelease(version) {
  if (isPrerelease(version)) {
    throw new ReleaseError(
      `${version} is a pre-release: it stays under next and is never moved to latest (ADR 0092).`,
    );
  }
}

function checkNpm() {
  // Before any read: a run that may not move a tag stops here.
  assertRealNpmAllowed();
  const version = npm(['--version']).stdout?.trim() ?? '';
  if (!atLeast(version, MIN_NPM)) {
    throw new ReleaseError(
      `moving dist-tags with trusted publishing needs npm ${MIN_NPM.join('.')} or later, and this is ${version || 'unknown'}. The job installs npm@11.21.3; check that step.`,
    );
  }
}

async function readRecord(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    throw new ReleaseError(
      `no promotion record at ${file}. The record job writes it before promotion; without it there is nothing to roll back to.`,
    );
  }
  const record = JSON.parse(text);
  for (const name of PACKAGES) {
    if (typeof record.latest?.[name] !== 'string') {
      throw new ReleaseError(`the promotion record ${file} has no latest for ${name}.`);
    }
  }
  return record;
}

/** Moves `tag` of name to version and reads it back. Returns an error text, or undefined. */
async function moveTag(name, version, tag) {
  const result = npm(['dist-tag', 'add', `${name}@${version}`, tag], { timeout: 120_000 });
  if (result.status !== 0) {
    const said = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
      .trim()
      .split(/\r?\n/)
      .slice(-6)
      .join(' | ');
    return {
      call: `npm dist-tag add ${name}@${version} ${tag} failed (exit ${result.status ?? 'none: timed out'}): ${said}`,
    };
  }
  let seen;
  for (let attempt = 1; attempt <= READS; attempt += 1) {
    seen = (await distTags(name))[tag];
    if (seen === version) return undefined;
    if (attempt < READS) await sleep(waitMs(READ_WAIT));
  }
  return { readBack: seen ?? 'not set' };
}

async function record(options) {
  refusePrerelease(options.version);
  const latest = {};
  for (const name of PACKAGES) {
    const current = (await distTags(name)).latest;
    if (current === undefined) {
      throw new ReleaseError(
        `${name} has no latest on the registry; there would be nothing to roll back to.`,
      );
    }
    if (current === options.version) {
      throw new ReleaseError(
        `latest of ${name} is already ${options.version}. A record never holds the candidate: someone moved latest by hand, or a promotion ran without this record. Check the dist-tags on npmjs.com.`,
      );
    }
    latest[name] = current;
  }
  if (compareVersions(options.version, latest.firescale) < 0) {
    throw new ReleaseError(
      `${options.version} is lower than the latest of firescale, ${latest.firescale}. Moving latest down is a rollback, not a release.`,
    );
  }
  await writeFile(
    options.out,
    `${JSON.stringify({ version: options.version, latest }, null, 2)}\n`,
  );
  process.stdout.write(
    `recorded latest of ${PACKAGES.length} packages: firescale is ${latest.firescale}, candidate ${options.version}\n`,
  );
}

async function promote(options) {
  refusePrerelease(options.version);
  const saved = await readRecord(options.record);
  if (saved.version !== options.version) {
    throw new ReleaseError(`the record is for ${saved.version}, not ${options.version}.`);
  }
  checkNpm();
  const steps = plan(await tarballs(path.resolve(options.dir)), options.version);
  // The bytes once more, after the approval: what moves to latest is what was built.
  await checkOnRegistry(steps, options.version, { gaps: [6000, 6000] });
  // Nothing moves unless every latest is where the record left it, or already moved by this run.
  const current = {};
  for (const name of PACKAGES) {
    current[name] = (await distTags(name)).latest;
    if (current[name] !== saved.latest[name] && current[name] !== options.version) {
      throw new ReleaseError(
        `latest of ${name} is ${current[name] ?? 'not set'}; the record says ${saved.latest[name]}. latest moved since this run recorded it, so nothing was moved. Find out who moved it before releasing.`,
      );
    }
  }
  let moved = 0;
  for (const name of PACKAGES) {
    if (current[name] === options.version) {
      process.stdout.write(`already  ${name} is ${options.version}\n`);
      continue;
    }
    const problem = await moveTag(name, options.version, 'latest');
    if (problem?.call) {
      throw new ReleaseError(
        `${problem.call}. If npm says ENEEDAUTH, or that the trusted publisher cannot manage dist-tags, turn on "Allow npm dist-tag" in that package's trusted publisher on npmjs.com. ${moved} package(s) were moved before it; the rollback job moves them back.`,
      );
    }
    if (problem) {
      throw new ReleaseError(
        `npm reported success, but latest of ${name} is ${problem.readBack}, not ${options.version}, after ${READS} reads. ${moved} package(s) were moved before it; the rollback job moves them back.`,
      );
    }
    moved += 1;
    process.stdout.write(`latest   ${name} is ${options.version} (was ${saved.latest[name]})\n`);
  }
  process.stdout.write(
    `Promoted: latest is ${options.version} on all ${PACKAGES.length} packages.\n`,
  );
}

/** Each of the eight packages of `version`: its tarball's name and the artifact folder it goes in. */
function expected(version) {
  return [
    ...PLATFORMS.map((platform) => ({
      name: `@firescale/cli-${platform}`,
      file: `firescale-cli-${platform}-${version}.tgz`,
      folder: `npm-${platform}`,
    })),
    { name: '@firescale/sdk', file: `firescale-sdk-${version}.tgz`, folder: `npm-${SHARED_FROM}` },
    { name: 'firescale', file: `firescale-${version}.tgz`, folder: `npm-${SHARED_FROM}` },
  ];
}

/** The release's SHA256SUMS: exactly the eight tarballs of `version`, by file name. */
async function readSums(file, version) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    throw new ReleaseError(
      `cannot read the sums ${file}. Download SHA256SUMS from the GitHub release v${version} first.`,
    );
  }
  const want = new Set(expected(version).map((e) => e.file));
  const sums = new Map();
  const problems = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '') continue;
    const match = /^([0-9a-f]{64}) [ *](.+)$/.exec(line);
    if (!match) problems.push(`a line that is not "<sha256>  <file>": ${line}`);
    else if (!want.has(match[2])) problems.push(`lists ${match[2]}, which is not one of the eight`);
    else if (sums.has(match[2])) problems.push(`lists ${match[2]} twice`);
    else sums.set(match[2], match[1]);
  }
  for (const name of want) if (!sums.has(name)) problems.push(`lists no ${name}`);
  if (problems.length > 0) {
    throw new ReleaseError(
      `the sums ${file} are not the eight tarballs of ${version}: ${problems.join('; ')}. Use the SHA256SUMS the Release run of v${version} attached to its GitHub release (ADR 0108).`,
    );
  }
  return sums;
}

/** The bytes at `url`, three tries; a ReleaseError naming `what` after that. */
async function download(url, what) {
  let last = '';
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await globalThis.fetch(url, {
        signal: globalThis.AbortSignal.timeout(120_000),
      });
      if (response.status === 200) return Buffer.from(await response.arrayBuffer());
      last = `HTTP ${response.status}`;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    if (attempt < 3) await sleep(waitMs(2000) * attempt);
  }
  throw new ReleaseError(
    `could not download ${what} (${last}). Nothing was written. Run the job again.`,
  );
}

async function fetchFromRegistry(options) {
  refusePrerelease(options.version);
  const version = options.version;
  const sums = await readSums(options.sums, version);
  const base = registryUrl();
  if (base === undefined) {
    throw new ReleaseError(
      'fetch reads the registry itself, and the stand-in npm has no tarballs: set FSCALE_NPM_REGISTRY, or leave both unset for npm.',
    );
  }
  const origin = new globalThis.URL(base).origin;
  const problems = [];
  const got = [];
  for (const entry of expected(version)) {
    const label = `${entry.name}@${version}`;
    const document = await versionDocument(entry.name, version);
    if (document === undefined) {
      problems.push(`${label} is not on npm`);
      continue;
    }
    const tarball = String(document.dist?.tarball ?? '');
    let host = '';
    try {
      host = new globalThis.URL(tarball).origin;
    } catch {
      // Not a URL: refused below.
    }
    if (host !== origin) {
      problems.push(`${label}: its tarball is not on the registry (${tarball || 'none'})`);
      continue;
    }
    const bytes = await download(tarball, label);
    const sri = `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
    if (sri !== document.dist?.integrity) {
      problems.push(`${label}: the download does not match the integrity npm gives for it`);
      continue;
    }
    if (createHash('sha256').update(bytes).digest('hex') !== sums.get(entry.file)) {
      problems.push(`${label} on npm is not the bytes of the release's SHA256SUMS (${entry.file})`);
      continue;
    }
    got.push({ ...entry, bytes });
    process.stdout.write(`checked  ${label}: npm's bytes match the release's SHA256SUMS\n`);
  }
  if (problems.length > 0) {
    throw new ReleaseError(
      `${problems.join('\n  ')}\nDo not promote ${version}: what npm serves is not what its Release run built and recorded (ADR 0108, ADR 0109). Nothing was written and nothing moved.`,
    );
  }
  const root = path.resolve(options.out);
  const folders = new Map();
  for (const entry of got) {
    const dir = path.join(root, entry.folder);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, entry.file), entry.bytes);
    const lines = folders.get(dir) ?? [];
    lines.push(`${sums.get(entry.file)}  ${entry.file}`);
    folders.set(dir, lines);
  }
  for (const [dir, lines] of folders) {
    await writeFile(
      path.join(dir, 'SHA256SUMS'),
      `${lines.sort((a, b) => (a.slice(66) < b.slice(66) ? -1 : 1)).join('\n')}\n`,
    );
  }
  process.stdout.write(
    `npm's bytes of all ${got.length} packages of ${version} match the release's SHA256SUMS; laid out in ${options.out}\n`,
  );
}

/** The release's SHA256SUMS, uploaded by the Release workflow: its API url. */
async function sumsAsset(options) {
  const tag = `v${options.version}`;
  let release;
  try {
    release = JSON.parse(await readFile(options.release, 'utf8'));
  } catch {
    throw new ReleaseError(
      `cannot read the release ${options.release} as JSON. Pass the REST API's answer for releases/tags/${tag}.`,
    );
  }
  if (release.tag_name !== tag) {
    throw new ReleaseError(`the release is for ${release.tag_name ?? 'no tag'}, not ${tag}.`);
  }
  if (release.draft) {
    throw new ReleaseError(
      `the release ${tag} is a draft. Publish it first: its sums are the Release run's (ADR 0108).`,
    );
  }
  const found = (release.assets ?? []).filter((asset) => asset.name === 'SHA256SUMS');
  if (found.length === 0) {
    throw new ReleaseError(
      `the release ${tag} has no SHA256SUMS. Its Release run attaches one before it publishes (ADR 0108); a release made before that cannot be promoted by this workflow.`,
    );
  }
  if (found.length > 1) {
    throw new ReleaseError(
      `the release ${tag} has ${found.length} assets named SHA256SUMS; it should have one.`,
    );
  }
  const [asset] = found;
  const uploader = asset.uploader?.login ?? 'nobody';
  if (uploader !== 'github-actions[bot]') {
    throw new ReleaseError(
      `SHA256SUMS on the release ${tag} was uploaded by ${uploader}, not by the Release workflow (github-actions[bot]). Only the sums the Release run wrote are trusted (ADR 0109). Nothing was done.`,
    );
  }
  if (asset.state !== 'uploaded') {
    throw new ReleaseError(`SHA256SUMS on the release ${tag} is ${asset.state}, not uploaded.`);
  }
  process.stdout.write(`${asset.url}\n`);
}

const STAGING_JOB = 'staging / publish to npm under next';
const OWN_PROMOTION = ['production / move latest', 'rollback / move latest back'];

/** A job GitHub never started: cancelled, runner_id 0, no runner, no step (ADR 0110). */
const neverStarted = (job) =>
  job.conclusion === 'cancelled' &&
  job.runner_id === 0 &&
  !job.runner_name &&
  (job.steps ?? []).length === 0;

async function releaseRun(options) {
  const tag = `v${options.version}`;
  const stop = (why) => {
    throw new ReleaseError(
      `${why} Do not promote ${options.version} with this workflow: it finishes only a Release run that published under next and could not go on (ADR 0109). Fix the cause and ship a new version.`,
    );
  };
  let run;
  let jobs;
  try {
    run = JSON.parse(await readFile(options.run, 'utf8'));
    jobs = (await readFile(options.jobs, 'utf8'))
      .split(/\r?\n/)
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line));
  } catch (error) {
    throw new ReleaseError(
      `cannot read the Release run or its jobs (${error instanceof Error ? error.message : String(error)}). Nothing was done.`,
    );
  }
  if (!run) stop(`There is no Release run of the tag ${tag}.`);
  if (
    run.head_branch !== tag ||
    run.event !== 'push' ||
    run.path !== '.github/workflows/release.yml'
  ) {
    stop(`The run ${run.html_url ?? run.id} is not a Release run of the tag ${tag}.`);
  }
  if (run.status !== 'completed')
    stop(`The Release run of ${tag} is still ${run.status}: let it finish.`);
  if (run.conclusion === 'success') {
    stop(`The Release run of ${tag} succeeded: its own promotion ran.`);
  }
  const staging = jobs.find((job) => job.name === STAGING_JOB);
  if (staging?.conclusion !== 'success') {
    stop(
      `In the Release run of ${tag} (${run.html_url}), its staging job did not publish (${staging?.conclusion ?? 'not in the run'}).`,
    );
  }
  const problems = [];
  const missing = [];
  for (const job of jobs) {
    if (OWN_PROMOTION.includes(job.name) && job.conclusion !== 'skipped') {
      problems.push(`${job.name} ran (${job.conclusion})`);
    } else if (neverStarted(job)) {
      missing.push(job.name);
    } else if (job.conclusion !== 'success' && job.conclusion !== 'skipped') {
      problems.push(`${job.name} (${job.conclusion})`);
    }
  }
  if (problems.length > 0) {
    stop(`The Release run of ${tag} (${run.html_url}) did not just stop: ${problems.join(', ')}.`);
  }
  process.stdout.write(
    `The Release run of ${tag} (${run.html_url}) published under next and could not finish: ${missing.length > 0 ? `GitHub never started ${missing.join(', ')}.` : 'no job failed, and none was left out by GitHub.'}\n`,
  );
}

async function rollback(options) {
  const saved = await readRecord(options.record);
  checkNpm();
  const problems = [];
  let moved = 0;
  // firescale first: the launcher goes back before the packages it depends on.
  for (const name of [...PACKAGES].reverse()) {
    const want = saved.latest[name];
    const now = (await distTags(name)).latest;
    if (now === want) {
      process.stdout.write(`already  ${name} is ${want}\n`);
      continue;
    }
    // Only undo what this run did: a latest that is neither the candidate nor
    // the record was moved by someone else (another release, a person).
    if (now !== saved.version) {
      process.stdout.write(
        `left     ${name} is ${now ?? 'not set'}, neither ${saved.version} nor the recorded ${want}: not moved by this run\n`,
      );
      continue;
    }
    const problem = await moveTag(name, want, 'latest');
    if (problem?.call) {
      problems.push(`latest of ${name} is still ${now ?? 'not set'} (${problem.call})`);
    } else if (problem) {
      problems.push(`latest of ${name} is still ${problem.readBack}: npm reported success`);
    } else {
      moved += 1;
      process.stdout.write(`latest   ${name} is back on ${want} (was ${now ?? 'not set'})\n`);
    }
  }
  if (problems.length > 0) {
    throw new ReleaseError(
      `could not move latest back:\n  ${problems.join('\n  ')}\nRun the rollback job again. If it keeps failing, an owner moves each by hand: npm dist-tag add <package>@<recorded version> latest (the record: ${options.record}).`,
    );
  }
  process.stdout.write(
    `Rolled back: latest is the recorded version on all ${PACKAGES.length} packages (${moved} moved).\n`,
  );
}

await runScript('promote-npm', async () => {
  const options = parseArgs(process.argv.slice(2));
  if (options.command === 'record') await record(options);
  else if (options.command === 'promote') await promote(options);
  else if (options.command === 'fetch') await fetchFromRegistry(options);
  else if (options.command === 'sums-asset') await sumsAsset(options);
  else if (options.command === 'release-run') await releaseRun(options);
  else await rollback(options);
});
