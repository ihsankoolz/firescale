// What the release scripts share (ADR 0021, ADR 0092): the eight packages and
// their tarballs, running npm, and reading the registry.
//
// Where the registry is read from:
//   FSCALE_NPM_REGISTRY set   that URL (the tests' stand-in registry)
//   FSCALE_NPM_COMMAND set    the stand-in npm (the tests and the rehearsal):
//                             `<it> view ...`, so a rehearsal never reads npm
//   neither                   https://registry.npmjs.org, public reads only
//
// The real npm is never started in a GitHub Actions run whose event is not a
// pushed tag: a run started by hand never publishes or moves a tag. A
// rehearsal sets FSCALE_NPM_COMMAND to the stand-in.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';

export const PLATFORMS = [
  'darwin-arm64',
  'darwin-x64',
  'linux-arm64',
  'linux-x64',
  'win32-arm64',
  'win32-x64',
];
/** The artifact whose copies of the two platform-independent tarballs are published. */
export const SHARED_FROM = 'linux-x64';
/** The eight packages, in the order they are published and promoted: `firescale` last. */
export const PACKAGES = [
  ...PLATFORMS.map((p) => `@firescale/cli-${p}`),
  '@firescale/sdk',
  'firescale',
];

/** An error the scripts print with their own prefix, and exit 1. */
export class ReleaseError extends Error {}

/** Runs `main`, and prints a ReleaseError as `<name>: <message>` with exit code 1. */
export async function runScript(name, main) {
  try {
    await main();
  } catch (error) {
    if (!(error instanceof ReleaseError)) throw error;
    process.stderr.write(`${name}: ${error.message}\n`);
    process.exit(1);
  }
}

/** A plain version such as 1.2.3 or 1.2.3-rc.1: it goes into command lines. */
export const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
/** A dist-tag such as next or latest. */
export const TAG = /^[a-z][a-z0-9-]*$/;
export const isPrerelease = (version) => version.includes('-');

/** -1, 0 or 1, by semver precedence (a pre-release is lower than its release). */
export function compareVersions(a, b) {
  const split = (v) => {
    const [core, pre] = v.split(/-(.*)/s);
    return { core: core.split('.').map(Number), pre: pre === undefined ? [] : pre.split('.') };
  };
  const x = split(a);
  const y = split(b);
  for (let i = 0; i < 3; i += 1) {
    if (x.core[i] !== y.core[i]) return x.core[i] > y.core[i] ? 1 : -1;
  }
  if (x.pre.length === 0 || y.pre.length === 0) {
    return x.pre.length === y.pre.length ? 0 : x.pre.length === 0 ? 1 : -1;
  }
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i += 1) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn) return Number(p) > Number(q) ? 1 : -1;
    if (pn !== qn) return pn ? -1 : 1;
    return p > q ? 1 : -1;
  }
  return 0;
}

export function atLeast(version, minimum) {
  const parts = version.split('.').map((part) => Number.parseInt(part, 10));
  for (let i = 0; i < 3; i += 1) {
    if ((parts[i] ?? 0) !== minimum[i]) return (parts[i] ?? 0) > minimum[i];
  }
  return true;
}

/** How long to wait between reads while the registry catches up. FSCALE_RELEASE_WAIT_MS for tests. */
export function waitMs(normal) {
  const set = process.env.FSCALE_RELEASE_WAIT_MS;
  return set === undefined || set === '' ? normal : Number.parseInt(set, 10) || 0;
}

/** Every `.tgz` below `dir`, three levels deep. */
export async function tarballs(dir) {
  const found = [];
  const walk = async (current, depth) => {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory() && depth < 3) await walk(full, depth + 1);
      else if (entry.isFile() && entry.name.endsWith('.tgz')) found.push(full);
    }
  };
  try {
    await walk(dir, 0);
  } catch (error) {
    throw new ReleaseError(
      `cannot read the folder ${dir} (${error.message}). Pass the folder the artifacts were downloaded to.`,
    );
  }
  return found.sort();
}

/** The eight packages in publish order, each with the tarball that is published. */
export function plan(files, version) {
  const pick = (name, tarball, artifact) => {
    const matches = files.filter(
      (file) =>
        path.basename(file) === tarball &&
        (artifact === undefined || file.split(path.sep).includes(`npm-${artifact}`)),
    );
    if (matches.length === 0) {
      throw new ReleaseError(
        `no tarball ${tarball}${artifact ? ` in the artifact npm-${artifact}` : ''} for ${name}@${version}. Check that every build job finished and that the tag matches the version.`,
      );
    }
    return { name, file: matches[0] };
  };
  return [
    ...PLATFORMS.map((platform) =>
      pick(`@firescale/cli-${platform}`, `firescale-cli-${platform}-${version}.tgz`, platform),
    ),
    pick('@firescale/sdk', `firescale-sdk-${version}.tgz`, SHARED_FROM),
    pick('firescale', `firescale-${version}.tgz`, SHARED_FROM),
  ];
}

/** npm's integrity string for a file: `sha512-<base64>`. */
export async function integrity(file) {
  return `sha512-${createHash('sha512')
    .update(await readFile(file))
    .digest('base64')}`;
}

const standIn = () => process.env.FSCALE_NPM_COMMAND || '';

/**
 * Throws unless the real npm may run here: anywhere but a GitHub Actions run
 * that is neither a tag push nor the Promote workflow (ADR 0109) started by
 * hand on main.
 */
export function assertRealNpmAllowed() {
  if (standIn()) return;
  const env = process.env;
  if (env.GITHUB_ACTIONS !== 'true') return;
  if (env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_REF_TYPE === 'tag') return;
  if (
    env.GITHUB_EVENT_NAME === 'workflow_dispatch' &&
    env.GITHUB_REPOSITORY &&
    env.GITHUB_WORKFLOW_REF ===
      `${env.GITHUB_REPOSITORY}/.github/workflows/promote.yml@refs/heads/main`
  ) {
    return;
  }
  throw new ReleaseError(
    `refusing to run the real npm in a run that is not a tag push (event ${env.GITHUB_EVENT_NAME || 'unknown'}, ref type ${env.GITHUB_REF_TYPE || 'unknown'}). Only a pushed tag v<version> publishes or moves a tag, and the Promote workflow started on main moves one; a rehearsal sets FSCALE_NPM_COMMAND to scripts/fake-npm.mjs.`,
  );
}

/** Runs npm, or the stand-in named by FSCALE_NPM_COMMAND (a Node script given the same arguments). */
export function npm(args, options = {}) {
  const override = standIn();
  if (override) {
    return spawnSync(process.execPath, [override, ...args], { encoding: 'utf8', ...options });
  }
  assertRealNpmAllowed();
  // On Windows npm is a .cmd file and needs a shell, so an argument with a
  // space in it must be quoted by hand.
  const windows = process.platform === 'win32';
  const quoted = windows ? args.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)) : args;
  return spawnSync('npm', quoted, { encoding: 'utf8', shell: windows, ...options });
}

/** The registry's URL, or undefined when the stand-in npm is the registry. */
export function registryUrl() {
  const set = process.env.FSCALE_NPM_REGISTRY;
  if (set) return set.replace(/\/+$/, '');
  return standIn() ? undefined : 'https://registry.npmjs.org';
}

const encoded = (name) => name.replace('/', '%2f');

/**
 * How long one registry request may take before it is given up (ADR 0104,
 * addendum): a request that never answers would otherwise hold the
 * read-back until the job's limit.
 */
export const REQUEST_TIMEOUT_MS = 30_000;

/** 1.5s, 200ms, 30s: for times shorter than a minute. */
function brief(ms) {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${Number((ms / 1000).toFixed(1))}s`;
}

/**
 * The least time a read is given, even at the read-back's deadline: the
 * last round still reads each package once (fresh review of ADR 0104's
 * addendum).
 */
export const LAST_TRY_MS = 10_000;

/**
 * GET a JSON document; undefined for 404; a ReleaseError for anything else
 * after three tries. Each try is given up after `timeoutMs`. With a
 * `deadline` (a `Date.now()` time), a try is cut to what is left of it, but
 * never below `LAST_TRY_MS` (or `timeoutMs`, when shorter), and no further
 * try or wait starts once it has passed: so a read at the deadline is still
 * made once.
 */
async function getJson(url, what, { timeoutMs = REQUEST_TIMEOUT_MS, deadline } = {}) {
  let lastError = '';
  const left = () => (deadline === undefined ? Infinity : deadline - Date.now());
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    if (attempt > 1 && left() <= 0) break;
    const limit = Math.min(timeoutMs, Math.max(left(), LAST_TRY_MS));
    try {
      const response = await globalThis.fetch(url, {
        headers: { accept: 'application/json' },
        signal: globalThis.AbortSignal.timeout(limit),
      });
      if (response.status === 200) return await response.json();
      if (response.status === 404) return undefined;
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError =
        error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
          ? `no answer within ${brief(limit)}`
          : error instanceof Error
            ? error.message
            : String(error);
    }
    if (attempt < 3) {
      const pause = Math.min(attempt * waitMs(2000), left());
      if (pause <= 0) break;
      await sleep(pause);
    }
  }
  throw new ReleaseError(
    `could not find out ${what} (${lastError}). Nothing more was done. Run the job again.`,
  );
}

/** `<stand-in> view <spec> <field> --json`, parsed; undefined for E404. */
function viewStandIn(spec, field, what) {
  const result = npm(['view', spec, field, '--json']);
  if (result.status === 0) {
    const text = (result.stdout ?? '').trim();
    return text === '' ? undefined : JSON.parse(text);
  }
  if (/E404/.test(result.stderr ?? '')) return undefined;
  throw new ReleaseError(
    `could not find out ${what} (${(result.stderr ?? '').trim()}). Nothing more was done. Run the job again.`,
  );
}

/** The registry's version document of name@version, or undefined. `limits`: getJson's. */
export async function versionDocument(name, version, limits = {}) {
  const url = registryUrl();
  if (url === undefined) {
    const found = viewStandIn(
      `${name}@${version}`,
      'dist.integrity',
      `whether ${name}@${version} is on the registry`,
    );
    return found === undefined ? undefined : { dist: { integrity: found } };
  }
  return getJson(
    `${url}/${encoded(name)}/${version}`,
    `whether ${name}@${version} is on the registry`,
    limits,
  );
}

/** True when name@version is on the registry. */
export async function isPublished(name, version) {
  return (await versionDocument(name, version)) !== undefined;
}

/** The dist-tags of a package ({} when it has none or is not there). Public: no authentication. `limits`: getJson's. */
export async function distTags(name, limits = {}) {
  const url = registryUrl();
  if (url === undefined) return viewStandIn(name, 'dist-tags', `the dist-tags of ${name}`) ?? {};
  return (
    (await getJson(
      `${url}/-/package/${encoded(name)}/dist-tags`,
      `the dist-tags of ${name}`,
      limits,
    )) ?? {}
  );
}

/**
 * The gaps between reads while the registry catches up after a publish: from
 * 5 s, growing to 60 s for the first ten minutes, then 120 s, thirty minutes
 * in all. npm can take minutes to show a new version: the rc.2 release run
 * gave up after one, the rc.3 run after ten, when one package showed some
 * minutes later (ADR 0102, ADR 0104).
 */
export const READBACK_GAPS_MS = [
  5_000,
  10_000,
  15_000,
  30_000,
  ...Array(9).fill(60_000),
  ...Array(10).fill(120_000),
];

/**
 * When the read-back stops waiting: its gaps, and two minutes for the reads
 * themselves (ADR 0104, addendum). Every request and wait is cut to what is
 * left; then each package still missing is read once more (at most
 * LAST_TRY_MS a read), and the job fails naming them. A registry that hangs
 * or keeps failing thus ends it well inside the staging job's limit.
 */
export const READBACK_DEADLINE_MS =
  READBACK_GAPS_MS.reduce((sum, gap) => sum + gap, 0) + 2 * 60_000;

/** 1m 05s, 10m, 0s. */
function shortTime(ms) {
  const seconds = Math.round(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  if (minutes === 0) return `${seconds}s`;
  const rest = seconds % 60;
  return rest === 0 ? `${minutes}m` : `${minutes}m ${String(rest).padStart(2, '0')}s`;
}

/**
 * Checks that the registry holds the bytes of each tarball, and that `tag`
 * (when given) points at the version. Reads again, in the growing `gaps`, for
 * the packages that are not there yet, and prints the state of each while it
 * waits. Bytes that differ fail at once: they never change once published.
 */
export async function checkOnRegistry(
  steps,
  version,
  {
    tag,
    gaps = READBACK_GAPS_MS,
    requestTimeoutMs = REQUEST_TIMEOUT_MS,
    deadlineMs = READBACK_DEADLINE_MS,
  } = {},
) {
  const total = gaps.reduce((sum, gap) => sum + gap, 0);
  const want = new Map();
  for (const step of steps) want.set(step, await integrity(step.file));
  const started = Date.now();
  const deadline = started + deadlineMs;
  const limits = { timeoutMs: requestTimeoutMs, deadline };
  const elapsed = () => {
    const ms = Date.now() - started;
    return ms < 60_000 ? brief(ms) : shortTime(ms);
  };
  const span = deadlineMs < 60_000 ? brief(deadlineMs) : shortTime(deadlineMs);
  let pending = [...steps];
  let waited = 0;
  for (let round = 0; ; round += 1) {
    const still = [];
    for (const step of pending) {
      const label = `${step.name}@${version}`;
      // A read that fails (the registry down for a moment) is a state to
      // wait through, not the end of the read-back.
      const unread = (error) => {
        if (!(error instanceof ReleaseError)) throw error;
        const why = error.message.replace(/ Nothing more was done\. Run the job again\.$/, '');
        return { final: `${label} could not be read: ${why}`, now: `could not read it (${why})` };
      };
      let document;
      let problem;
      try {
        document = await versionDocument(step.name, version, limits);
      } catch (error) {
        problem = unread(error);
      }
      const got = document?.dist?.integrity;
      if (problem) {
        // Read again in the next round.
      } else if (document === undefined) {
        problem = { final: `${label} is not on the registry`, now: 'not on the registry yet' };
      } else if (got !== want.get(step)) {
        // Bytes do not change once published: no point in reading again.
        throw new ReleaseError(
          `${label} on the registry is not the bytes of ${path.basename(step.file)} (registry ${got ?? 'none'}, tarball ${want.get(step)}). Do not promote ${version}, and do not re-run this release: ship a new version (RELEASING.md).`,
        );
      } else if (tag !== undefined) {
        let now;
        try {
          now = (await distTags(step.name, limits))[tag];
        } catch (error) {
          problem = unread(error);
        }
        if (!problem && now !== version) {
          const what = `${tag} is ${now ?? 'not set'}, not ${version}`;
          problem = {
            final: `${tag} of ${step.name} is ${now ?? 'not set'}, not ${version}`,
            now: what,
          };
        }
      }
      if (problem) {
        still.push({ step, label, problem });
        continue;
      }
      process.stdout.write(
        `checked  ${label}: the registry has the bytes of ${path.basename(step.file)}${tag ? `, ${tag} is ${version}` : ''}\n`,
      );
    }
    if (still.length === 0) return;
    if (Date.now() >= deadline) {
      throw new ReleaseError(
        `the read-back's limit of ${span} ran out after ${elapsed()} of reads: ${still.length} of the ${steps.length} packages are not as they should be: ${still.map((s) => s.problem.final).join('; ')}. Check them on npmjs.com. Do not re-run this release: a re-run would build the packages again, with other bytes (ADR 0102). If they show up later, ${version} is published but not checked: ship a new version (RELEASING.md).`,
      );
    }
    if (round >= gaps.length) {
      throw new ReleaseError(
        `after ${shortTime(total)} of reads, ${still.length} of the ${steps.length} packages are not as they should be: ${still.map((s) => s.problem.final).join('; ')}. Check them on npmjs.com. Do not re-run this release: a re-run would build the packages again, with other bytes (ADR 0102). If they show up later, ${version} is published but not checked: ship a new version (RELEASING.md).`,
      );
    }
    for (const { label, problem } of still) {
      process.stdout.write(
        `waiting  ${label}: ${problem.now} (read ${round + 1}, ${shortTime(waited)} of ${shortTime(total)} waited)\n`,
      );
    }
    // Never past the deadline: the last round then reads each package once
    // more at it (getJson gives each read at least LAST_TRY_MS).
    await sleep(Math.max(0, Math.min(waitMs(gaps[round]), deadline - Date.now())));
    waited += gaps[round];
    pending = still.map((s) => s.step);
  }
}
