import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { REPO } from './test-helpers.js';

// The Promote workflow (ADR 0109): latest moved for a version whose Release
// run could not finish, checked against the sums that run put on its GitHub
// release (ADR 0108). Always against stand-ins: a local registry, the stand-in npm.

const SCRIPTS = path.join(REPO, 'scripts');
const PLATFORMS = [
  'darwin-arm64',
  'darwin-x64',
  'linux-arm64',
  'linux-x64',
  'win32-arm64',
  'win32-x64',
];
const PACKAGES = [...PLATFORMS.map((p) => `@firescale/cli-${p}`), '@firescale/sdk', 'firescale'];
/** The tarball of each package, as the Release workflow names it. */
const fileOf = (name: string, version: string) =>
  name === 'firescale'
    ? `firescale-${version}.tgz`
    : `${name.replace('@firescale/', 'firescale-')}-${version}.tgz`;

interface Result {
  code: number;
  stdout: string;
  stderr: string;
}

function node(script: string, args: string[], env: Record<string, string> = {}): Promise<Result> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [path.join(SCRIPTS, script), ...args],
      { encoding: 'utf8', env: { ...process.env, ...env } },
      (error, stdout, stderr) => {
        resolve({ code: error && typeof error.code === 'number' ? error.code : 0, stdout, stderr });
      },
    );
  });
}

const temp: string[] = [];
async function scratch(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'firescale-promote-'));
  temp.push(dir);
  return dir;
}
afterEach(async () => {
  for (const dir of temp.splice(0)) await rm(dir, { recursive: true, force: true, maxRetries: 5 });
});

const sha256 = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const sha512 = (bytes: string | Buffer) =>
  `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
const bytesOf = (name: string, version: string) => `bytes of ${fileOf(name, version)}`;

/** The SHA256SUMS a Release run attaches to its GitHub release, for these bytes. */
async function releaseSums(version: string, bytes = bytesOf): Promise<string> {
  const file = path.join(await scratch(), 'SHA256SUMS');
  const lines = PACKAGES.map((name) => `${sha256(bytes(name, version))}  ${fileOf(name, version)}`);
  lines.sort((a, b) => (a.slice(66) < b.slice(66) ? -1 : 1));
  await writeFile(file, `${lines.join('\n')}\n`);
  return file;
}

describe('scripts/promote-npm.mjs fetch (ADR 0109)', () => {
  let server: Server;
  let url = '';
  /** What the registry serves: the bytes of each tarball, and the integrity its document claims. */
  let served = new Map<string, { bytes: string; integrity?: string; tarball?: string }>();

  beforeAll(async () => {
    server = createServer((request, response) => {
      const at = decodeURIComponent(request.url ?? '');
      const tarball = /^\/tarballs\/(.+)$/.exec(at);
      if (tarball) {
        const found = [...served.values()].find((s) => s.tarball === `${url}${at}`);
        response.statusCode = found ? 200 : 404;
        response.end(found?.bytes ?? '');
        return;
      }
      const name = at.slice(1, at.lastIndexOf('/'));
      const entry = served.get(name);
      if (!entry) {
        response.statusCode = 404;
        response.end('{}');
        return;
      }
      response.setHeader('content-type', 'application/json');
      response.end(
        JSON.stringify({
          dist: { integrity: entry.integrity ?? sha512(entry.bytes), tarball: entry.tarball },
        }),
      );
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => void server.close(() => resolve())));
  afterEach(() => {
    served = new Map();
  });

  /** npm holding `version` of all eight, with these bytes. */
  function publish(version: string, bytes = bytesOf) {
    for (const name of PACKAGES) {
      served.set(name, {
        bytes: bytes(name, version),
        tarball: `${url}/tarballs/${fileOf(name, version)}`,
      });
    }
  }

  const fetch = async (version: string, sums: string, out: string) =>
    node('promote-npm.mjs', ['fetch', '--version', version, '--sums', sums, '--out', out], {
      FSCALE_NPM_REGISTRY: url,
      FSCALE_NPM_COMMAND: '',
      FSCALE_RELEASE_WAIT_MS: '0',
    });

  it("downloads npm's eight tarballs, checks them against the release's sums, and lays them out as the build's artifacts", async () => {
    publish('1.3.0');
    const out = path.join(await scratch(), 'artifacts');
    const result = await fetch('1.3.0', await releaseSums('1.3.0'), out);
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
    for (const name of PACKAGES) {
      expect(result.stdout).toContain(
        `checked  ${name}@1.3.0: npm's bytes match the release's SHA256SUMS`,
      );
    }
    expect(result.stdout).toContain(
      "npm's bytes of all 8 packages of 1.3.0 match the release's SHA256SUMS",
    );
    // One folder a platform, the sdk and firescale with linux-x64, as plan() reads them.
    expect((await readdir(out)).sort()).toEqual(PLATFORMS.map((p) => `npm-${p}`));
    expect((await readdir(path.join(out, 'npm-linux-x64'))).sort()).toEqual([
      'SHA256SUMS',
      'firescale-1.3.0.tgz',
      'firescale-cli-linux-x64-1.3.0.tgz',
      'firescale-sdk-1.3.0.tgz',
    ]);
    expect(
      await readFile(
        path.join(out, 'npm-win32-arm64', 'firescale-cli-win32-arm64-1.3.0.tgz'),
        'utf8',
      ),
    ).toBe(bytesOf('@firescale/cli-win32-arm64', '1.3.0'));
    const check = await node('release-sums.mjs', ['check', out]);
    expect(check.stderr).toBe('');
    expect(check.stdout).toContain('8 tarballs match SHA256SUMS (6 folders)');
  });

  it('refuses bytes on npm that are not the ones the release run built, naming each, and writes no tarball', async () => {
    publish('1.3.0', (name, version) =>
      name === '@firescale/cli-darwin-x64' || name === 'firescale'
        ? 'other bytes'
        : bytesOf(name, version),
    );
    const out = path.join(await scratch(), 'artifacts');
    const result = await fetch('1.3.0', await releaseSums('1.3.0'), out);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      "@firescale/cli-darwin-x64@1.3.0 on npm is not the bytes of the release's SHA256SUMS",
    );
    expect(result.stderr).toContain(
      "firescale@1.3.0 on npm is not the bytes of the release's SHA256SUMS",
    );
    expect(result.stderr).toContain('Do not promote 1.3.0');
    await expect(readdir(out)).rejects.toThrow();
  });

  it('refuses a package that is not on npm, a download that does not match its integrity, and a tarball from another host', async () => {
    publish('1.3.0');
    served.delete('@firescale/sdk');
    const linux = served.get('@firescale/cli-linux-x64');
    if (linux) linux.integrity = sha512('something else');
    const win = served.get('@firescale/cli-win32-x64');
    if (win) win.tarball = 'https://example.invalid/firescale-cli-win32-x64-1.3.0.tgz';
    const result = await fetch(
      '1.3.0',
      await releaseSums('1.3.0'),
      path.join(await scratch(), 'a'),
    );
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('@firescale/sdk@1.3.0 is not on npm');
    expect(result.stderr).toContain(
      '@firescale/cli-linux-x64@1.3.0: the download does not match the integrity npm gives for it',
    );
    expect(result.stderr).toContain(
      '@firescale/cli-win32-x64@1.3.0: its tarball is not on the registry (https://example.invalid/',
    );
  });

  it('refuses sums that do not list exactly the eight tarballs of the version, and a pre-release', async () => {
    publish('1.3.0');
    const sums = await releaseSums('1.3.0');
    const lines = (await readFile(sums, 'utf8')).split('\n').filter(Boolean);
    const short = path.join(await scratch(), 'SHA256SUMS');
    await writeFile(short, `${lines.slice(1).join('\n')}\n`);
    const missing = await fetch('1.3.0', short, path.join(await scratch(), 'a'));
    expect(missing.code).toBe(1);
    expect(missing.stderr).toContain(`lists no ${lines[0]?.slice(66)}`);
    const extra = path.join(await scratch(), 'SHA256SUMS');
    await writeFile(
      extra,
      `${lines.join('\n')}\n${'0'.repeat(64)}  firescale-cli-other-1.3.0.tgz\n`,
    );
    const more = await fetch('1.3.0', extra, path.join(await scratch(), 'a'));
    expect(more.code).toBe(1);
    expect(more.stderr).toContain(
      'lists firescale-cli-other-1.3.0.tgz, which is not one of the eight',
    );
    const other = await fetch('1.3.1', sums, path.join(await scratch(), 'a'));
    expect(other.code).toBe(1);
    expect(other.stderr).toContain('lists no firescale-1.3.1.tgz');
    const pre = await fetch('1.3.0-rc.1', sums, path.join(await scratch(), 'a'));
    expect(pre.code).toBe(1);
    expect(pre.stderr).toContain('1.3.0-rc.1 is a pre-release');
  });
});

describe('scripts/promote-npm.mjs after fetch: the same promotion as the release run (ADR 0109)', () => {
  it('moves latest on all eight from the tarballs fetch laid out, after the same checks', async () => {
    const root = await scratch();
    const env: Record<string, string> = {
      FSCALE_NPM_COMMAND: path.join(SCRIPTS, 'fake-npm.mjs'),
      FSCALE_FAKE_NPM_STATE: path.join(root, 'registry.json'),
      FSCALE_FAKE_NPM_LOG: path.join(root, 'calls.log'),
      FSCALE_RELEASE_WAIT_MS: '0',
      FSCALE_NPM_REGISTRY: '',
    };
    // The release run published these bytes, then stopped.
    const built = path.join(root, 'built');
    for (const platform of PLATFORMS) {
      const dir = path.join(built, `npm-${platform}`);
      await mkdir(dir, { recursive: true });
      for (const name of [`@firescale/cli-${platform}`, '@firescale/sdk', 'firescale']) {
        await writeFile(path.join(dir, fileOf(name, '1.3.0')), bytesOf(name, '1.3.0'));
      }
    }
    for (const name of PACKAGES) await node('fake-npm.mjs', ['seed', name, 'latest', '1.2.0'], env);
    expect((await node('publish-npm.mjs', ['--dir', built, '--version', '1.3.0'], env)).code).toBe(
      0,
    );
    await writeFile(path.join(root, 'calls.log'), '');
    // fetch's layout of the same bytes, as from npm.
    const fetched = path.join(root, 'fetched');
    for (const platform of PLATFORMS) {
      const dir = path.join(fetched, `npm-${platform}`);
      await mkdir(dir, { recursive: true });
      const names = [`@firescale/cli-${platform}`];
      if (platform === 'linux-x64') names.push('@firescale/sdk', 'firescale');
      for (const name of names) {
        await writeFile(path.join(dir, fileOf(name, '1.3.0')), bytesOf(name, '1.3.0'));
      }
    }
    const record = path.join(root, 'record.json');
    expect(
      (await node('promote-npm.mjs', ['record', '--version', '1.3.0', '--out', record], env)).code,
    ).toBe(0);
    const result = await node(
      'promote-npm.mjs',
      ['promote', '--version', '1.3.0', '--record', record, '--dir', fetched],
      env,
    );
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Promoted: latest is 1.3.0 on all 8 packages.');
  });
});

describe('scripts/promote-npm.mjs sums-asset (ADR 0109)', () => {
  const release = async (body: unknown) => {
    const file = path.join(await scratch(), 'release.json');
    await writeFile(file, JSON.stringify(body));
    return file;
  };
  const asset = (login: string, name = 'SHA256SUMS') => ({
    name,
    state: 'uploaded',
    url: `https://api.github.com/repos/o/r/releases/assets/${login.length}`,
    uploader: { login },
  });
  const run = async (body: unknown, version = '1.3.0') =>
    node('promote-npm.mjs', ['sums-asset', '--version', version, '--release', await release(body)]);

  it("prints the API url of the SHA256SUMS that the Release workflow's token uploaded", async () => {
    const result = await run({
      tag_name: 'v1.3.0',
      draft: false,
      assets: [asset('github-actions[bot]'), asset('someone', 'notes.txt')],
    });
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
    expect(result.stdout).toBe('https://api.github.com/repos/o/r/releases/assets/19\n');
  });

  it('refuses sums a person uploaded, none, two, a draft and another tag', async () => {
    const person = await run({ tag_name: 'v1.3.0', draft: false, assets: [asset('ihsankoolz')] });
    expect(person.code).toBe(1);
    expect(person.stderr).toContain(
      'SHA256SUMS on the release v1.3.0 was uploaded by ihsankoolz, not by the Release workflow (github-actions[bot])',
    );
    const none = await run({ tag_name: 'v1.3.0', draft: false, assets: [] });
    expect(none.code).toBe(1);
    expect(none.stderr).toContain('the release v1.3.0 has no SHA256SUMS');
    const two = await run({
      tag_name: 'v1.3.0',
      draft: false,
      assets: [asset('github-actions[bot]'), asset('github-actions[bot]')],
    });
    expect(two.code).toBe(1);
    expect(two.stderr).toContain('has 2 assets named SHA256SUMS');
    const draft = await run({
      tag_name: 'v1.3.0',
      draft: true,
      assets: [asset('github-actions[bot]')],
    });
    expect(draft.code).toBe(1);
    expect(draft.stderr).toContain('the release v1.3.0 is a draft');
    const tag = await run({
      tag_name: 'v1.2.9',
      draft: false,
      assets: [asset('github-actions[bot]')],
    });
    expect(tag.code).toBe(1);
    expect(tag.stderr).toContain('the release is for v1.2.9, not v1.3.0');
  });
});

describe('scripts/promote-npm.mjs release-run: only a Release run that published and could not finish (fresh review)', () => {
  const RUN = {
    id: 50000754450,
    event: 'push',
    head_branch: 'v1.3.0',
    path: '.github/workflows/release.yml',
    status: 'completed',
    conclusion: 'failure',
    html_url: 'https://github.com/o/r/actions/runs/50000754450',
  };
  const job = (name: string, conclusion: string, runner: number | null = 7, steps = 3) => ({
    name,
    status: 'completed',
    conclusion,
    runner_id: runner,
    runner_name: runner ? `GitHub Actions ${runner}` : '',
    steps: Array.from({ length: steps }, (_, i) => ({ number: i + 1 })),
  });
  /** The v0.6.2 run: everything passed up to the real repos, one of which GitHub never started. */
  const stopped = () => [
    job('check version', 'success'),
    job('staging / publish to npm under next', 'success'),
    job('staging test / ubuntu-latest', 'success'),
    job('real-repos / dotnet / serilog/serilog', 'success'),
    job('real-repos / xcode / SwiftyJSON/SwiftyJSON', 'cancelled', 0, 0),
    job('real-repos / build / ${{ matrix.os }}', 'skipped', null, 0),
    job('record latest', 'skipped', null, 0),
    job('production / move latest', 'skipped', null, 0),
    job('rollback / move latest back', 'skipped', null, 0),
    job('can this run be re-run', 'skipped', null, 0),
  ];
  const check = async (run: unknown, jobs: unknown[], version = '1.3.0') => {
    const dir = await scratch();
    await writeFile(path.join(dir, 'run.json'), JSON.stringify(run));
    await writeFile(
      path.join(dir, 'jobs.ndjson'),
      `${jobs.map((j) => JSON.stringify(j)).join('\n')}\n`,
    );
    return node('promote-npm.mjs', [
      'release-run',
      '--version',
      version,
      '--run',
      path.join(dir, 'run.json'),
      '--jobs',
      path.join(dir, 'jobs.ndjson'),
    ]);
  };

  it('accepts a run whose staging published and whose only gaps are jobs GitHub never started', async () => {
    const result = await check(RUN, stopped());
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(
      'The Release run of v1.3.0 (https://github.com/o/r/actions/runs/50000754450) published under next and could not finish: GitHub never started real-repos / xcode / SwiftyJSON/SwiftyJSON.',
    );
  });

  it('refuses a run with a failed job, naming it: a real repo, a staging test, a production smoke', async () => {
    for (const name of [
      'real-repos / go / gorilla/mux',
      'staging test / windows-latest',
      'production smoke / macos-latest',
    ]) {
      const jobs = [...stopped(), job(name, 'failure')];
      const result = await check(RUN, jobs);
      expect(result.code, name).toBe(1);
      expect(result.stderr).toContain(`${name} (failure)`);
      expect(result.stderr).toContain('Do not promote 1.3.0');
    }
  });

  it('refuses a run whose own promotion or rollback ran, or whose staging did not publish', async () => {
    for (const [name, conclusion] of [
      ['production / move latest', 'success'],
      ['production / move latest', 'failure'],
      ['rollback / move latest back', 'success'],
      ['staging / publish to npm under next', 'skipped'],
    ] as const) {
      const jobs = stopped().map((j) => (j.name === name ? job(name, conclusion) : j));
      const result = await check(RUN, jobs);
      expect(result.code, `${name} ${conclusion}`).toBe(1);
    }
    const noStaging = await check(
      RUN,
      stopped().filter((j) => j.name !== 'staging / publish to npm under next'),
    );
    expect(noStaging.code).toBe(1);
    expect(noStaging.stderr).toContain('its staging job did not publish');
  });

  it('refuses a job cancelled while it ran, or with the whole run, and a run still going, passed or of another tag', async () => {
    const ran = await check(RUN, [...stopped(), job('build / win32-x64', 'cancelled')]);
    expect(ran.code).toBe(1);
    expect(ran.stderr).toContain('build / win32-x64 (cancelled)');
    const byHand = await check(RUN, [...stopped(), job('record latest x', 'cancelled', null, 0)]);
    expect(byHand.code).toBe(1);
    const going = await check({ ...RUN, status: 'in_progress', conclusion: null }, stopped());
    expect(going.code).toBe(1);
    expect(going.stderr).toContain('is still in_progress');
    const passed = await check({ ...RUN, conclusion: 'success' }, stopped());
    expect(passed.code).toBe(1);
    expect(passed.stderr).toContain('succeeded: its own promotion ran');
    const other = await check(RUN, stopped(), '1.3.1');
    expect(other.code).toBe(1);
    expect(other.stderr).toContain('not a Release run of the tag v1.3.1');
    const none = await check(null, stopped());
    expect(none.code).toBe(1);
    expect(none.stderr).toContain('no Release run of the tag v1.3.0');
  });
});

describe('scripts/release-issue.mjs --workflow (fresh review)', () => {
  it("names the Promote workflow when it was Promote's rollback", async () => {
    const out = path.join(await scratch(), 'issue.md');
    const args = [
      '--version',
      '1.3.0',
      '--run',
      'https://github.com/o/r/actions/runs/3',
      '--promote',
      'success',
      '--smoke',
      'failure',
      '--rollback',
      'success',
      '--out',
      out,
    ];
    const result = await node('release-issue.mjs', [...args, '--workflow', 'Promote']);
    expect(result.code).toBe(0);
    expect(await readFile(out, 'utf8')).toContain(
      'The Promote workflow for **1.3.0** moved `latest` back',
    );
    // The Release workflow's issue is unchanged.
    await node('release-issue.mjs', args);
    expect(await readFile(out, 'utf8')).toContain(
      'The Release workflow for **1.3.0** moved `latest` back',
    );
    expect((await node('release-issue.mjs', [...args, '--workflow', 'Other'])).code).toBe(1);
  });
});

describe('the real npm in the Promote workflow (ADR 0109)', () => {
  type Registry = { assertRealNpmAllowed: () => void };
  const load = async () => (await import(path.join(SCRIPTS, 'release-registry.mjs'))) as Registry;
  const withEnv = async (env: Record<string, string>, body: (r: Registry) => void) => {
    const keys = [
      'FSCALE_NPM_COMMAND',
      'GITHUB_ACTIONS',
      'GITHUB_EVENT_NAME',
      'GITHUB_REF_TYPE',
      'GITHUB_REPOSITORY',
      'GITHUB_WORKFLOW_REF',
    ];
    const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    try {
      for (const key of keys) Reflect.deleteProperty(process.env, key);
      Object.assign(process.env, { GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: 'o/r' }, env);
      body(await load());
    } finally {
      for (const key of keys) {
        if (saved[key] === undefined) Reflect.deleteProperty(process.env, key);
        else process.env[key] = saved[key];
      }
    }
  };

  it('is allowed in a run of promote.yml started by hand on main, and in no other run started by hand', async () => {
    await withEnv(
      {
        GITHUB_EVENT_NAME: 'workflow_dispatch',
        GITHUB_REF_TYPE: 'branch',
        GITHUB_WORKFLOW_REF: 'o/r/.github/workflows/promote.yml@refs/heads/main',
      },
      (r) => expect(() => r.assertRealNpmAllowed()).not.toThrow(),
    );
    for (const ref of [
      'o/r/.github/workflows/promote.yml@refs/heads/other',
      'o/r/.github/workflows/release.yml@refs/heads/main',
      'x/r/.github/workflows/promote.yml@refs/heads/main',
    ]) {
      await withEnv(
        {
          GITHUB_EVENT_NAME: 'workflow_dispatch',
          GITHUB_REF_TYPE: 'branch',
          GITHUB_WORKFLOW_REF: ref,
        },
        (r) => expect(() => r.assertRealNpmAllowed(), ref).toThrow(/refusing to run the real npm/),
      );
    }
  });
});

describe('.github/workflows/promote.yml (ADR 0109)', () => {
  const read = () => readFile(path.join(REPO, '.github', 'workflows', 'promote.yml'), 'utf8');
  const release = () => readFile(path.join(REPO, '.github', 'workflows', 'release.yml'), 'utf8');
  /** The text of one job: from its key to the next key at the same depth. */
  const job = (text: string, name: string): string => {
    const start = text.indexOf(`\n  ${name}:\n`);
    expect(start, name).toBeGreaterThan(-1);
    const rest = text.slice(start + 1);
    const next = /\n {2}[a-z][a-z-]*:\n/.exec(rest.slice(1));
    return next ? rest.slice(0, next.index + 1) : rest;
  };
  const inOrder = (body: string, steps: string[]) => {
    let at = -1;
    for (const step of steps) {
      const found = body.indexOf(step);
      expect(found, step).toBeGreaterThan(at);
      at = found;
    }
  };

  it('is started by hand with a version, on main only, and waits in the same queue as a release', async () => {
    const text = await read();
    expect(text).toMatch(/\non:\n {2}workflow_dispatch:\n {4}inputs:\n {6}version:\n(?: {8}.+\n)+/);
    expect(text).toContain('required: true');
    const triggers = text.slice(text.indexOf('\non:\n'), text.indexOf('\nconcurrency:\n'));
    expect(triggers).not.toMatch(
      /\n {2}(push|pull_request|pull_request_target|workflow_run|schedule):/,
    );
    // One group with the Release workflow: a release and a promotion never move latest together.
    expect(text).toMatch(
      /\nconcurrency:\n {2}group: release\n {2}cancel-in-progress: false\n {2}queue: max\n/,
    );
    expect(job(text, 'check')).toContain("if: github.ref == 'refs/heads/main'");
    // One line, the whole of it (fresh review: grep matched any line of the input).
    expect(job(text, 'check')).toContain(
      'if [[ ! "$VERSION" =~ ^[0-9]+\\.[0-9]+\\.[0-9]+$ ]]; then',
    );
    expect(text).not.toContain('grep -Eq');
    // A re-run of the check replaces its artifacts.
    expect(job(text, 'check').match(/overwrite: true/g)).toHaveLength(2);
    // The version reaches a shell only through the environment.
    expect(text).not.toMatch(/run:[^\n]*\$\{\{ (inputs|github\.event\.inputs)\.version/);
    expect(text).toMatch(/\npermissions:\n {2}contents: read\n/);
    expect(text).not.toMatch(/secrets\.|NODE_AUTH_TOKEN|NPM_TOKEN|_authToken/);
    expect(text).not.toMatch(/contents: write/);
  });

  it("checks npm's bytes for all eight against the release's sums before the approval, and records latest", async () => {
    const check = job(await read(), 'check');
    expect(check).not.toContain('id-token');
    expect(check).not.toContain('environment:');
    inOrder(check, [
      'gh api "repos/$GITHUB_REPOSITORY/actions/workflows/release.yml/runs?event=push&branch=v$VERSION&per_page=100"',
      'node scripts/promote-npm.mjs release-run --version "$VERSION" --run "$RUNNER_TEMP/run.json" --jobs "$RUNNER_TEMP/jobs.ndjson"',
      'gh api "repos/$GITHUB_REPOSITORY/releases/tags/v$VERSION"',
      'node scripts/promote-npm.mjs sums-asset --version "$VERSION" --release',
      '-H "Accept: application/octet-stream"',
      'node scripts/promote-npm.mjs fetch --version "$VERSION" --sums release-sums/SHA256SUMS --out artifacts',
      'node scripts/release-sums.mjs check artifacts',
      'node scripts/promote-npm.mjs record --version "$VERSION" --out record/promotion-record.json',
      'name: release-sums',
      'name: promotion-record',
    ]);
  });

  it('tests the version as npm serves it on three OSes before the approval, as the release does under next', async () => {
    const text = await read();
    const tests = job(text, 'staging-test');
    expect(tests).toContain('needs: check');
    expect(tests).toContain('os: [ubuntu-latest, macos-latest, windows-latest]');
    expect(tests).toContain('node scripts/verify-published.mjs "$VERSION" --tag next');
    expect(tests).toContain('node scripts/try-published.mjs "$VERSION" --expect "$VERSION"');
  });

  it('waits for the approval in production, checks the bytes again, then moves latest as the release run does', async () => {
    const text = await read();
    const promote = job(text, 'promote');
    expect(promote).toContain('needs: [check, staging-test]');
    expect(promote).toContain('environment: production');
    expect(promote).toContain('id-token: write');
    expect(promote).toContain('name: production / move latest');
    inOrder(promote, [
      'npm install -g npm@11.21.3',
      'name: release-sums',
      'name: promotion-record',
      'node scripts/promote-npm.mjs fetch --version "$VERSION" --sums release-sums/SHA256SUMS --out artifacts',
      'node scripts/release-sums.mjs check artifacts',
      'node scripts/promote-npm.mjs promote --version "$VERSION" --record record/promotion-record.json --dir artifacts',
    ]);
    // The same command as the release run's own promotion.
    expect(job(await release(), 'promote')).toContain(
      'node scripts/promote-npm.mjs promote --version "$VERSION" --record record/promotion-record.json --dir artifacts',
    );
    expect(text.match(/id-token: write/g)).toHaveLength(2);
  });

  it('smokes latest on three OSes and rolls back on a failed or cancelled promotion or smoke, as the release run does', async () => {
    const text = await read();
    const ours = await release();
    const smoke = job(text, 'smoke-latest');
    expect(smoke).toContain("if: ${{ !cancelled() && needs.promote.result == 'success' }}");
    expect(smoke).toContain('os: [ubuntu-latest, macos-latest, windows-latest]');
    for (const line of [
      'node scripts/verify-published.mjs "$VERSION" --tag latest',
      'node scripts/try-published.mjs latest --expect "$VERSION"',
    ]) {
      expect(smoke).toContain(line);
      expect(job(ours, 'smoke-latest')).toContain(line);
    }
    const rollback = job(text, 'rollback');
    // The same condition, environment and command as the release run's rollback.
    const condition = /if: >-\n[\s\S]*?\n {4}name:/.exec(job(ours, 'rollback'))?.[0];
    expect(condition).toBeTruthy();
    expect(rollback).toContain(condition ?? 'none');
    expect(rollback).toContain('environment: rollback');
    expect(rollback).toContain('id-token: write');
    expect(rollback).toContain('npm install -g npm@11.21.3');
    expect(rollback).toContain(
      'node scripts/promote-npm.mjs rollback --record record/promotion-record.json',
    );
    const issue = job(text, 'issue');
    expect(issue).toContain("if: always() && needs.rollback.result != 'skipped'");
    expect(issue).toMatch(/permissions:\n {6}contents: read\n {6}issues: write\n/);
    expect(issue).toContain('node scripts/release-issue.mjs --version "$VERSION"');
    expect(issue).toContain('--workflow Promote');
  });

  it('uses the real npm, never the stand-in, pins every action and restores no cache', async () => {
    const text = await read();
    expect(text).not.toContain('FSCALE_NPM_COMMAND');
    expect(text).not.toContain('FSCALE_FAKE_NPM');
    for (const line of text.split('\n').filter((l) => /uses: /.test(l))) {
      expect(line).toMatch(/@[0-9a-f]{40} # v/);
    }
    const cacheLines = text
      .split('\n')
      .filter((line) => !/^\s*#/.test(line))
      .filter(
        (line) => /cache/i.test(line) && !/^\s*(- )?[\w-]*cache[\w-]*: (false|none)$/i.test(line),
      );
    expect(cacheLines).toEqual([]);
  });

  it('RELEASING.md says when to use it, and the trusted publishers it needs', async () => {
    const releasing = await readFile(path.join(REPO, 'RELEASING.md'), 'utf8');
    expect(releasing).toContain('## When a release run cannot finish: Promote');
    expect(releasing).toMatch(/\| Workflow filename +\| `promote\.yml` +\| `promote\.yml` +\|/);
    expect(releasing).toContain('**Allow npm dist-tag**, and not **`npm publish`**');
    // Two entries, each bound to an environment that only main and v* tags may use (fresh review).
    expect(releasing).toMatch(/\| Environment name +\| `production` +\| `rollback` +\|/);
  });
});
