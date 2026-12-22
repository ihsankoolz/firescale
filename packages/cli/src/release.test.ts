import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { REPO } from './test-helpers.js';

const SCRIPTS = path.join(REPO, 'scripts');
const PLATFORMS = [
  'darwin-arm64',
  'darwin-x64',
  'linux-arm64',
  'linux-x64',
  'win32-arm64',
  'win32-x64',
];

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
  const dir = await mkdtemp(path.join(tmpdir(), 'firescale-release-'));
  temp.push(dir);
  return dir;
}
afterEach(async () => {
  for (const dir of temp.splice(0)) await rm(dir, { recursive: true, force: true, maxRetries: 5 });
});

/** A copy of the files of this repo that record the version. */
async function versionFiles(): Promise<string> {
  const root = await scratch();
  for (const file of ['Cargo.toml', 'Cargo.lock', 'package.json']) {
    await cp(path.join(REPO, file), path.join(root, file));
  }
  for (const [folder, manifest] of [
    ['crates', 'Cargo.toml'],
    ['packages', 'package.json'],
  ] as const) {
    for (const entry of await readdir(path.join(REPO, folder), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const from = path.join(REPO, folder, entry.name, manifest);
      const text = await readFile(from, 'utf8').catch(() => undefined);
      if (text === undefined) continue;
      await mkdir(path.join(root, folder, entry.name), { recursive: true });
      await writeFile(path.join(root, folder, entry.name, manifest), text);
    }
  }
  return root;
}

describe('scripts/bump-version.mjs', () => {
  it('finds the same version everywhere in this repo', async () => {
    const result = await node('bump-version.mjs', ['--check']);
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
    const manifest = JSON.parse(await readFile(path.join(REPO, 'package.json'), 'utf8')) as {
      version: string;
    };
    expect(result.stdout).toBe(`${manifest.version}\n`);
  });

  it('sets the version everywhere it is recorded, and nothing else', async () => {
    const root = await versionFiles();
    const before = await readFile(path.join(root, 'Cargo.lock'), 'utf8');
    const result = await node('bump-version.mjs', ['9.8.7-rc.1', '--root', root]);
    expect(result.code).toBe(0);
    expect(result.stdout.split('\n').slice(1, -1)).toEqual([
      '  Cargo.toml',
      '  Cargo.lock',
      '  package.json',
      '  packages/agents/package.json',
      '  packages/cli/package.json',
      '  packages/generators/package.json',
      '  packages/sdk/package.json',
    ]);
    const check = await node('bump-version.mjs', [
      '--check',
      '--tag',
      'v9.8.7-rc.1',
      '--root',
      root,
    ]);
    expect(check).toEqual({ code: 0, stdout: '9.8.7-rc.1\n', stderr: '' });

    // Only the workspace's own crates change in the lockfile.
    const after = await readFile(path.join(root, 'Cargo.lock'), 'utf8');
    const changed = after.split('\n').filter((line, index) => line !== before.split('\n')[index]);
    expect(changed).toEqual(Array.from({ length: 4 }, () => 'version = "9.8.7-rc.1"'));
    expect(await readFile(path.join(root, 'Cargo.toml'), 'utf8')).toContain(
      '[workspace.package]\nversion = "9.8.7-rc.1"\n',
    );

    const again = await node('bump-version.mjs', ['9.8.7-rc.1', '--root', root]);
    expect(again.stdout).toBe('Already at 9.8.7-rc.1. Nothing changed.\n');
  });

  it('keeps CRLF line endings', async () => {
    const root = await versionFiles();
    const file = path.join(root, 'packages', 'sdk', 'package.json');
    await writeFile(file, (await readFile(file, 'utf8')).replace(/\r?\n/g, '\r\n'));
    expect((await node('bump-version.mjs', ['2.0.0', '--root', root])).code).toBe(0);
    const text = await readFile(file, 'utf8');
    expect(text).toContain('"version": "2.0.0",\r\n');
    expect(text.replace(/\r\n/g, '')).not.toContain('\n');
  });

  it('fails when one place disagrees, and when the tag does not match', async () => {
    const root = await versionFiles();
    await node('bump-version.mjs', ['1.2.3', '--root', root]);
    const wrongTag = await node('bump-version.mjs', ['--check', '--tag', 'v1.2.4', '--root', root]);
    expect(wrongTag.code).toBe(1);
    expect(wrongTag.stderr).toContain('the tag "v1.2.4" does not match the version 1.2.3');
    expect(wrongTag.stderr).toContain('Tag the commit v1.2.3');
    // A tag without the "v" is not a release tag.
    expect(
      (await node('bump-version.mjs', ['--check', '--tag', '1.2.3', '--root', root])).code,
    ).toBe(1);

    const file = path.join(root, 'packages', 'cli', 'package.json');
    await writeFile(file, (await readFile(file, 'utf8')).replace('"1.2.3"', '"1.2.2"'));
    const drift = await node('bump-version.mjs', ['--check', '--root', root]);
    expect(drift.code).toBe(1);
    expect(drift.stderr).toContain('the version is not the same everywhere');
    expect(drift.stderr).toContain('1.2.2  packages/cli/package.json');
  });

  it('rejects something that is not a version', async () => {
    const root = await versionFiles();
    for (const bad of ['v1.2.3', '1.2', 'latest', '1.2.3+build']) {
      const result = await node('bump-version.mjs', [bad, '--root', root]);
      expect(result.code).toBe(1);
      expect(result.stderr).toContain('is not a version');
    }
    expect((await node('bump-version.mjs', ['--root', root])).stderr).toContain('no version given');
    expect((await node('bump-version.mjs', ['--check', '--root', root])).code).toBe(0);
  });
});

describe('scripts/publish-npm.mjs', () => {
  let server: Server;
  let registry = '';
  /** Paths the fake registry answers with 200. Everything else is 404. */
  let published = new Set<string>();
  let broken = false;
  const requests: string[] = [];

  beforeAll(async () => {
    server = createServer((request, response) => {
      requests.push(request.url ?? '');
      response.statusCode = broken ? 503 : published.has(request.url ?? '') ? 200 : 404;
      response.end('{}');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    registry = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => void server.close(() => resolve())));
  afterEach(() => {
    published = new Set();
    broken = false;
    requests.length = 0;
  });

  /** The downloaded artifacts of a release: one folder per platform, three tarballs each. */
  async function artifacts(version: string, skip: string[] = []): Promise<string> {
    const dir = await scratch();
    for (const platform of PLATFORMS) {
      const folder = path.join(dir, `npm-${platform}`);
      await mkdir(folder, { recursive: true });
      for (const name of [
        `firescale-cli-${platform}-${version}.tgz`,
        `firescale-sdk-${version}.tgz`,
        `firescale-${version}.tgz`,
      ]) {
        // Each tarball has bytes of its own, so a mix-up shows in its integrity.
        if (!skip.includes(`${platform}/${name}`)) {
          await writeFile(path.join(folder, name), `${platform}/${name}`);
        }
      }
    }
    return dir;
  }

  const plan = (dir: string, version: string) =>
    node('publish-npm.mjs', ['--dir', dir, '--version', version, '--dry-run'], {
      FSCALE_NPM_REGISTRY: registry,
    });

  it('plans the six platform packages, then the sdk, then firescale', async () => {
    const result = await plan(await artifacts('1.2.3'), '1.2.3');
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
    expect(result.stdout.split('\n').slice(0, -1)).toEqual([
      ...PLATFORMS.map(
        (platform) =>
          `publish  @firescale/cli-${platform}@1.2.3 from firescale-cli-${platform}-1.2.3.tgz (dry run)`,
      ),
      'publish  @firescale/sdk@1.2.3 from firescale-sdk-1.2.3.tgz (dry run)',
      'publish  firescale@1.2.3 from firescale-1.2.3.tgz (dry run)',
      'Dry run: 8 to publish, 0 already on the registry.',
    ]);
    // One lookup per package, for exactly that version.
    expect(requests).toEqual([
      ...PLATFORMS.map((platform) => `/@firescale%2fcli-${platform}/1.2.3`),
      '/@firescale%2fsdk/1.2.3',
      '/firescale/1.2.3',
    ]);
  });

  it('skips what is already on the registry, so a half-finished release can be completed', async () => {
    published = new Set([
      '/@firescale%2fcli-darwin-arm64/1.2.3',
      '/@firescale%2fcli-darwin-x64/1.2.3',
      '/@firescale%2fsdk/1.2.3',
    ]);
    const result = await plan(await artifacts('1.2.3'), '1.2.3');
    expect(result.code).toBe(0);
    const lines = result.stdout.split('\n');
    expect(lines.filter((line) => line.startsWith('skip'))).toEqual([
      'skip     @firescale/cli-darwin-arm64@1.2.3 (already on the registry)',
      'skip     @firescale/cli-darwin-x64@1.2.3 (already on the registry)',
      'skip     @firescale/sdk@1.2.3 (already on the registry)',
    ]);
    expect(lines.filter((line) => line.startsWith('publish'))).toHaveLength(5);
    expect(lines.at(-2)).toBe('Dry run: 5 to publish, 3 already on the registry.');

    // Everything published: nothing left to do, and still exit 0.
    published = new Set(requests);
    const done = await plan(await artifacts('1.2.3'), '1.2.3');
    expect(done.code).toBe(0);
    expect(done.stdout.split('\n').at(-2)).toBe(
      'Dry run: 0 to publish, 8 already on the registry.',
    );
  });

  it('stops before anything is published when a tarball is missing', async () => {
    const dir = await artifacts('1.2.3', ['win32-arm64/firescale-cli-win32-arm64-1.2.3.tgz']);
    const result = await plan(dir, '1.2.3');
    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('no tarball firescale-cli-win32-arm64-1.2.3.tgz');
    expect(requests).toEqual([]);

    // Tarballs of another version do not count.
    const other = await plan(await artifacts('1.2.2'), '1.2.3');
    expect(other.code).toBe(1);
    expect(other.stderr).toContain('no tarball');
  });

  it('stops when the registry cannot say whether a version exists', async () => {
    broken = true;
    const result = await plan(await artifacts('1.2.3'), '1.2.3');
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('could not find out whether @firescale/cli-darwin-arm64@1.2.3');
    expect(result.stdout).not.toContain('publish');
  }, 30_000);

  /** The stand-in npm (scripts/fake-npm.mjs), with a registry of its own in a JSON file. */
  async function fakeNpm(version = '11.21.3'): Promise<{
    env: Record<string, string>;
    calls: () => Promise<string[]>;
    tags: (name: string) => Promise<Record<string, string>>;
  }> {
    const dir = await scratch();
    const state = path.join(dir, 'registry.json');
    const log = path.join(dir, 'calls.log');
    const env = {
      FSCALE_NPM_COMMAND: path.join(SCRIPTS, 'fake-npm.mjs'),
      FSCALE_FAKE_NPM_STATE: state,
      FSCALE_FAKE_NPM_LOG: log,
      FSCALE_FAKE_NPM_VERSION: version,
      FSCALE_RELEASE_WAIT_MS: '0',
    };
    const calls = async () =>
      (await readFile(log, 'utf8').catch(() => '')).split('\n').filter(Boolean);
    const tags = async (name: string) => {
      const registry = JSON.parse(await readFile(state, 'utf8')) as {
        packages: Record<string, { tags: Record<string, string> }>;
      };
      return registry.packages[name]?.tags ?? {};
    };
    return { env, calls, tags };
  }

  const publish = (
    dir: string,
    version: string,
    env: Record<string, string>,
    extra: Record<string, string> = {},
  ) => node('publish-npm.mjs', ['--dir', dir, '--version', version], { ...env, ...extra });

  it('publishes the eight tarballs in order under next, never latest, the shared two from the linux-x64 build', async () => {
    const npm = await fakeNpm();
    const dir = await artifacts('1.2.3');
    const result = await publish(dir, '1.2.3', npm.env);
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
    expect(await npm.calls()).toEqual([
      ...PLATFORMS.map((p) => `publish firescale-cli-${p}-1.2.3.tgz --access public --tag next`),
      'publish firescale-sdk-1.2.3.tgz --access public --tag next',
      'publish firescale-1.2.3.tgz --access public --tag next',
    ]);
    expect(result.stdout).toContain('Done: 8 published, 0 already on the registry.');
    // latest is never touched by a publish: only promotion moves it (ADR 0092).
    for (const name of ['@firescale/cli-linux-x64', '@firescale/sdk', 'firescale']) {
      expect(await npm.tags(name)).toEqual({ next: '1.2.3' });
    }
    // The registry holds the bytes of the linux-x64 build's copy of the shared two.
    expect(result.stdout).toContain(
      'checked  firescale@1.2.3: the registry has the bytes of firescale-1.2.3.tgz, next is 1.2.3',
    );
    expect(result.stdout).toContain(
      'Checked: all 8 on the registry with the built bytes, under next.',
    );
  });

  it('stops at the first publish that fails, and a second run finishes the release', async () => {
    const npm = await fakeNpm();
    const dir = await artifacts('1.2.3');
    const first = await publish(dir, '1.2.3', npm.env, { FSCALE_FAKE_NPM_FAIL: 'firescale-sdk-' });
    expect(first.code).toBe(1);
    expect(first.stderr).toContain('npm publish failed for @firescale/sdk@1.2.3');
    expect(first.stderr).toContain('run the job again');
    // Six went out, so this release may not be run again (ADR 0102).
    expect(first.stderr).toContain(
      '6 of the 8 packages of 1.2.3 are on npm, so do not re-run this release: ship a new version',
    );
    // firescale itself was never attempted.
    expect(await npm.calls()).toHaveLength(7);

    // The registry now has the six that went through.
    const second = await publish(dir, '1.2.3', npm.env);
    expect(second.code).toBe(0);
    expect(second.stdout).toContain('Done: 2 published, 6 already on the registry.');
    expect((await npm.calls()).slice(7)).toEqual([
      'publish firescale-sdk-1.2.3.tgz --access public --tag next',
      'publish firescale-1.2.3.tgz --access public --tag next',
    ]);
  });

  it('publishes a pre-release under the dist-tag next', async () => {
    const npm = await fakeNpm();
    const result = await publish(await artifacts('2.0.0-rc.1'), '2.0.0-rc.1', npm.env);
    expect(result.code).toBe(0);
    const calls = await npm.calls();
    expect(calls).toHaveLength(8);
    expect(calls.every((call) => call.endsWith('--access public --tag next'))).toBe(true);
    expect(await npm.tags('firescale')).toEqual({ next: '2.0.0-rc.1' });
  });

  it('refuses an npm too old for trusted publishing, before anything is published', async () => {
    const npm = await fakeNpm('10.9.9');
    const result = await publish(await artifacts('1.2.3'), '1.2.3', npm.env);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('needs npm 11.5.1 or later, and this is 10.9.9');
    expect(await npm.calls()).toEqual([]);
  });

  it('fails when the registry does not hold the bytes of the tarball', async () => {
    const npm = await fakeNpm();
    const result = await publish(await artifacts('1.2.3'), '1.2.3', npm.env, {
      FSCALE_FAKE_NPM_CORRUPT: 'firescale-sdk-',
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      '@firescale/sdk@1.2.3 on the registry is not the bytes of firescale-sdk-1.2.3.tgz',
    );
    expect(result.stderr).toContain('Do not promote 1.2.3');
  });

  it('fails when a publish exits 0 but the version never reaches the registry', async () => {
    const npm = await fakeNpm();
    const result = await publish(await artifacts('1.2.3'), '1.2.3', npm.env, {
      FSCALE_FAKE_NPM_SILENT: 'firescale-1.2.3.tgz',
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('firescale@1.2.3 is not on the registry');
  });

  it('waits for a package npm shows late, and prints the state of each package while it waits', async () => {
    // The rc.2 release run: npm took longer than the old 10 reads, 6 s apart.
    const npm = await fakeNpm();
    const result = await publish(await artifacts('1.2.3'), '1.2.3', npm.env, {
      FSCALE_FAKE_NPM_LATE: 'cli-win32-arm64@1.2.3:12',
    });
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(
      /waiting {2}@firescale\/cli-win32-arm64@1\.2\.3: not on the registry yet \(read 1, 0s of 30m waited\)/,
    );
    expect(result.stdout).toContain(
      'checked  @firescale/cli-win32-arm64@1.2.3: the registry has the bytes of firescale-cli-win32-arm64-1.2.3.tgz, next is 1.2.3',
    );
    // A package that is there is not read again while another is waited for.
    expect(result.stdout.match(/checked {2}firescale@1\.2\.3/g)).toHaveLength(1);
  });

  it('keeps waiting through a registry read that fails, and says so (review of ADR 0102)', async () => {
    const npm = await fakeNpm();
    const result = await publish(await artifacts('1.2.3'), '1.2.3', npm.env, {
      FSCALE_FAKE_NPM_FLAKY: 'cli-linux-x64@1.2.3:2',
    });
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(
      /waiting {2}@firescale\/cli-linux-x64@1\.2\.3: could not read it \(/,
    );
    expect(result.stdout).toContain('checked  @firescale/cli-linux-x64@1.2.3');
  });

  it('gives up after about thirty minutes of growing gaps, naming every package that is still missing', async () => {
    // The rc.3 release run: @firescale/cli-linux-x64 showed some minutes after the old ten.
    const npm = await fakeNpm();
    const result = await publish(await artifacts('1.2.3'), '1.2.3', npm.env, {
      FSCALE_FAKE_NPM_SILENT: 'cli-win32',
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      'after 30m of reads, 2 of the 8 packages are not as they should be: @firescale/cli-win32-arm64@1.2.3 is not on the registry; @firescale/cli-win32-x64@1.2.3 is not on the registry.',
    );
    expect(result.stderr).toContain('Do not re-run this release');
    const registry = (await import(path.join(SCRIPTS, 'release-registry.mjs'))) as {
      READBACK_GAPS_MS: number[];
    };
    const gaps = registry.READBACK_GAPS_MS;
    const total = gaps.reduce((sum, gap) => sum + gap, 0);
    expect(total).toBeGreaterThanOrEqual(1_800_000);
    expect(total).toBeLessThan(1_860_000);
    expect(gaps[0]).toBeLessThanOrEqual(10_000);
    for (let i = 1; i < gaps.length; i += 1)
      expect(gaps[i]).toBeGreaterThanOrEqual(gaps[i - 1] ?? 0);
  });

  it("reads the real registry, never the stand-in's file, when FSCALE_NPM_COMMAND is empty", async () => {
    // The rc.2 run set FSCALE_FAKE_NPM_STATE with an empty FSCALE_NPM_COMMAND.
    const npm = await fakeNpm();
    const dir = await artifacts('1.2.3');
    expect((await publish(dir, '1.2.3', npm.env)).code).toBe(0);
    const result = await node(
      'publish-npm.mjs',
      ['--dir', dir, '--version', '1.2.3', '--dry-run'],
      {
        FSCALE_NPM_COMMAND: '',
        FSCALE_FAKE_NPM_STATE: npm.env.FSCALE_FAKE_NPM_STATE ?? '',
        FSCALE_NPM_REGISTRY: registry,
      },
    );
    expect(result.code, result.stderr).toBe(0);
    // The stand-in's file holds all eight; the registry asked holds none.
    expect(result.stdout).toContain('Dry run: 8 to publish, 0 already on the registry.');
    expect(requests).toHaveLength(8);
  });

  it('fails when next is not the version after publishing', async () => {
    const npm = await fakeNpm();
    const dir = await artifacts('1.2.3');
    expect((await publish(dir, '1.2.3', npm.env)).code).toBe(0);
    // Someone pointed next elsewhere; a second run skips every publish and still checks.
    await node('fake-npm.mjs', ['seed', 'firescale', 'next', '1.2.4'], npm.env);
    const again = await publish(dir, '1.2.3', npm.env);
    expect(again.code).toBe(1);
    expect(again.stderr).toContain('next of firescale is 1.2.4, not 1.2.3');
  });

  it('refuses the real npm in a run that is not a tag push', async () => {
    for (const [event, refType] of [
      ['workflow_dispatch', 'branch'],
      ['push', 'branch'],
      ['schedule', 'branch'],
    ]) {
      const result = await node(
        'publish-npm.mjs',
        ['--dir', await artifacts('1.2.3'), '--version', '1.2.3'],
        {
          FSCALE_NPM_REGISTRY: registry,
          FSCALE_NPM_COMMAND: '',
          // Should the guard ever be missing, npm still reaches only the
          // stand-in registry, and only as a dry run: this test never publishes.
          npm_config_registry: registry,
          npm_config_dry_run: 'true',
          GITHUB_ACTIONS: 'true',
          GITHUB_EVENT_NAME: event ?? '',
          GITHUB_REF_TYPE: refType ?? '',
        },
      );
      expect(result.code, event).toBe(1);
      expect(result.stderr).toContain('refusing to run the real npm');
      expect(result.stdout).not.toContain('publish ');
    }
  });

  it('needs --dir and --version', async () => {
    const result = await node('publish-npm.mjs', ['--dry-run']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('--dir and --version are both needed');
  });
});

describe('scripts/verify-published.mjs', () => {
  it('passes when the command prints the version, with or without a leading v', async () => {
    for (const version of ['1.2.3', 'v1.2.3']) {
      const result = await node('verify-published.mjs', [version, '--attempts', '1'], {
        FSCALE_NPX_COMMAND: 'node -e "console.log(\'1.2.3\')"',
      });
      expect(result.stderr).toBe('');
      expect(result.code).toBe(0);
      expect(result.stdout).toContain('firescale@1.2.3 is installable');
    }
  });

  it('tries again, then fails with the next step', async () => {
    const wrong = await node('verify-published.mjs', ['1.2.3', '--attempts', '2', '--wait', '0'], {
      FSCALE_NPX_COMMAND: 'node -e "console.log(\'1.2.2\')"',
    });
    expect(wrong.code).toBe(1);
    expect(wrong.stdout).toContain('attempt 1 of 2: not yet (it printed "1.2.2")');
    expect(wrong.stdout).toContain('attempt 2 of 2');
    expect(wrong.stderr).toContain('did not print 1.2.3 after 2 attempts');

    const failing = await node(
      'verify-published.mjs',
      ['1.2.3', '--attempts', '1', '--wait', '0'],
      {
        FSCALE_NPX_COMMAND: 'node -e "process.exit(7)"',
      },
    );
    expect(failing.code).toBe(1);
    expect(failing.stdout).toContain('not yet (exit 7');
  });

  it('with --tag, checks that the tag gives the version', async () => {
    const ok = await node('verify-published.mjs', ['1.2.3', '--tag', 'next', '--attempts', '1'], {
      FSCALE_NPX_COMMAND: 'node -e "console.log(\'1.2.3\')"',
    });
    expect(ok.stderr).toBe('');
    expect(ok.code).toBe(0);
    expect(ok.stdout).toContain('firescale@next is 1.2.3');

    const behind = await node(
      'verify-published.mjs',
      ['1.2.3', '--tag', 'latest', '--attempts', '1', '--wait', '0'],
      { FSCALE_NPX_COMMAND: 'node -e "console.log(\'1.2.2\')"' },
    );
    expect(behind.code).toBe(1);
    expect(behind.stderr).toContain('firescale@latest did not give 1.2.3');

    for (const bad of ['next; echo hi', 'NEXT', '']) {
      const result = await node('verify-published.mjs', ['1.2.3', '--tag', bad, '--attempts', '1']);
      expect(result.code, bad).toBe(1);
      expect(result.stderr).toContain('is not a dist-tag');
    }
  });

  it('rejects something that is not a version', async () => {
    const result = await node('verify-published.mjs', ['1.2.3 && echo hi', '--attempts', '1']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('is not a version');
  });
});

describe('scripts/release-sums.mjs', () => {
  /** One artifact folder as a build job leaves it: three tarballs. */
  async function folder(root: string, name: string): Promise<string> {
    const dir = path.join(root, name);
    await mkdir(dir, { recursive: true });
    for (const file of [
      'firescale-1.2.3.tgz',
      'firescale-sdk-1.2.3.tgz',
      'firescale-cli-x-1.2.3.tgz',
    ]) {
      await writeFile(path.join(dir, file), `bytes of ${name}/${file}`);
    }
    return dir;
  }

  it('writes SHA256SUMS for every tarball, and a check of the same bytes passes', async () => {
    const root = await scratch();
    const dir = await folder(root, 'npm-linux-x64');
    const written = await node('release-sums.mjs', ['write', dir]);
    expect(written.stderr).toBe('');
    expect(written.code).toBe(0);
    const sums = await readFile(path.join(dir, 'SHA256SUMS'), 'utf8');
    const lines = sums.split('\n').filter(Boolean);
    expect(lines).toHaveLength(3);
    for (const line of lines) expect(line).toMatch(/^[0-9a-f]{64} {2}firescale[\w.-]*\.tgz$/);
    // The format `sha256sum -c` reads, sorted by file name.
    expect(lines.map((line) => line.slice(66))).toEqual([
      'firescale-1.2.3.tgz',
      'firescale-cli-x-1.2.3.tgz',
      'firescale-sdk-1.2.3.tgz',
    ]);
    const check = await node('release-sums.mjs', ['check', dir]);
    expect(check.stderr).toBe('');
    expect(check.code).toBe(0);
    expect(check.stdout).toContain('3 tarballs match SHA256SUMS');
  });

  it('checks every artifact folder below the given one', async () => {
    const root = await scratch();
    for (const name of ['npm-linux-x64', 'npm-win32-x64']) {
      await node('release-sums.mjs', ['write', await folder(root, name)]);
    }
    const check = await node('release-sums.mjs', ['check', root]);
    expect(check.code).toBe(0);
    expect(check.stdout).toContain('6 tarballs match SHA256SUMS');
  });

  it('fails on a changed byte, naming the file', async () => {
    const root = await scratch();
    const dir = await folder(root, 'npm-linux-x64');
    await node('release-sums.mjs', ['write', dir]);
    await writeFile(path.join(dir, 'firescale-sdk-1.2.3.tgz'), 'other bytes');
    const check = await node('release-sums.mjs', ['check', root]);
    expect(check.code).toBe(1);
    expect(check.stderr).toContain(
      'npm-linux-x64/firescale-sdk-1.2.3.tgz does not match SHA256SUMS',
    );
  });

  it('fails on a tarball that is not listed, a listed one that is gone, and a folder with no sums', async () => {
    const root = await scratch();
    const dir = await folder(root, 'npm-linux-x64');
    await node('release-sums.mjs', ['write', dir]);
    await writeFile(path.join(dir, 'extra-1.2.3.tgz'), 'x');
    const extra = await node('release-sums.mjs', ['check', root]);
    expect(extra.code).toBe(1);
    expect(extra.stderr).toContain('npm-linux-x64/extra-1.2.3.tgz is not in SHA256SUMS');

    await rm(path.join(dir, 'extra-1.2.3.tgz'));
    await rm(path.join(dir, 'firescale-1.2.3.tgz'));
    const gone = await node('release-sums.mjs', ['check', root]);
    expect(gone.code).toBe(1);
    expect(gone.stderr).toContain('npm-linux-x64/firescale-1.2.3.tgz is in SHA256SUMS but missing');

    const bare = await folder(root, 'npm-darwin-arm64');
    expect(bare).toBeTruthy();
    const none = await node('release-sums.mjs', ['check', path.join(root, 'npm-darwin-arm64')]);
    expect(none.code).toBe(1);
    expect(none.stderr).toContain('no SHA256SUMS');
  });

  it('fails on a name listed twice, and on an empty SHA256SUMS', async () => {
    const root = await scratch();
    const dir = await folder(root, 'npm-linux-x64');
    await node('release-sums.mjs', ['write', dir]);
    const sums = path.join(dir, 'SHA256SUMS');
    const first = (await readFile(sums, 'utf8')).split('\n')[0] ?? '';
    await writeFile(sums, `${await readFile(sums, 'utf8')}${'0'.repeat(64)}  ${first.slice(66)}\n`);
    const twice = await node('release-sums.mjs', ['check', root]);
    expect(twice.code).toBe(1);
    expect(twice.stderr).toContain(
      `npm-linux-x64/${first.slice(66)} is listed twice in SHA256SUMS`,
    );

    const empty = await scratch();
    await writeFile(path.join(empty, 'SHA256SUMS'), '');
    const none = await node('release-sums.mjs', ['check', empty]);
    expect(none.code).toBe(1);
    expect(none.stderr).toContain('SHA256SUMS lists no tarball');
  });

  it('refuses a folder with no tarballs, and a wrong command', async () => {
    const empty = await scratch();
    expect((await node('release-sums.mjs', ['write', empty])).stderr).toContain('no .tgz');
    expect((await node('release-sums.mjs', ['frob', empty])).code).toBe(1);
  });

  /** The downloaded artifacts of a whole release: six folders, each with its SHA256SUMS. */
  async function artifacts(version: string): Promise<string> {
    const root = await scratch();
    for (const platform of PLATFORMS) {
      const dir = path.join(root, `npm-${platform}`);
      await mkdir(dir, { recursive: true });
      for (const file of [
        `firescale-cli-${platform}-${version}.tgz`,
        `firescale-sdk-${version}.tgz`,
        `firescale-${version}.tgz`,
      ]) {
        // The sdk and firescale differ from build to build, as they may.
        await writeFile(path.join(dir, file), `bytes of ${platform}/${file}`);
      }
      await node('release-sums.mjs', ['write', dir]);
    }
    return root;
  }

  it('writes one SHA256SUMS of the eight published tarballs for the GitHub release (ADR 0108)', async () => {
    const root = await artifacts('1.2.3');
    const out = path.join(await scratch(), 'release', 'SHA256SUMS');
    const result = await node('release-sums.mjs', [
      'release',
      root,
      '--version',
      '1.2.3',
      '--out',
      out,
    ]);
    expect(result.stderr).toBe('');
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('18 tarballs match SHA256SUMS (6 folders)');
    expect(result.stdout).toContain('the 8 published tarballs of 1.2.3');
    const lines = (await readFile(out, 'utf8')).split('\n').filter(Boolean);
    const { createHash } = await import('node:crypto');
    const sum = (text: string) => createHash('sha256').update(text).digest('hex');
    // Sorted by file name; the sdk and firescale are linux-x64's, the copies that are published.
    expect(lines).toEqual(
      [
        ...PLATFORMS.map((p) => ({
          file: `firescale-cli-${p}-1.2.3.tgz`,
          from: `npm-${p}`,
        })),
        { file: 'firescale-sdk-1.2.3.tgz', from: 'npm-linux-x64' },
        { file: 'firescale-1.2.3.tgz', from: 'npm-linux-x64' },
      ]
        .map(({ file, from }) => `${sum(`bytes of ${from.slice(4)}/${file}`)}  ${file}`)
        .sort((a, b) => (a.slice(66) < b.slice(66) ? -1 : 1)),
    );
  });

  it('writes no release sums when a tarball does not match its build, or one of the eight is missing (ADR 0108)', async () => {
    const changed = await artifacts('1.2.3');
    await writeFile(path.join(changed, 'npm-win32-x64', 'firescale-cli-win32-x64-1.2.3.tgz'), 'x');
    const out = path.join(await scratch(), 'SHA256SUMS');
    const bad = await node('release-sums.mjs', [
      'release',
      changed,
      '--version',
      '1.2.3',
      '--out',
      out,
    ]);
    expect(bad.code).toBe(1);
    expect(bad.stderr).toContain(
      'npm-win32-x64/firescale-cli-win32-x64-1.2.3.tgz does not match SHA256SUMS',
    );
    await expect(readFile(out, 'utf8')).rejects.toThrow();

    const missing = await artifacts('1.2.3');
    await rm(path.join(missing, 'npm-darwin-x64'), { recursive: true });
    const gone = await node('release-sums.mjs', [
      'release',
      missing,
      '--version',
      '1.2.3',
      '--out',
      out,
    ]);
    expect(gone.code).toBe(1);
    expect(gone.stderr).toContain('no tarball firescale-cli-darwin-x64-1.2.3.tgz');
    await expect(readFile(out, 'utf8')).rejects.toThrow();

    const other = await node('release-sums.mjs', [
      'release',
      await artifacts('1.2.3'),
      '--version',
      '1.2.4',
      '--out',
      out,
    ]);
    expect(other.code).toBe(1);
    expect(other.stderr).toContain('no tarball firescale-cli-darwin-arm64-1.2.4.tgz');
    const usage = await node('release-sums.mjs', ['release', changed, '--version', 'v1']);
    expect(usage.code).toBe(1);
    expect(usage.stderr).toContain('Usage');
  });
});

describe('scripts/release-rerun.mjs', () => {
  let server: Server;
  let registry = '';
  /** Packages the fake registry has, by name. */
  let published = new Set<string>();

  beforeAll(async () => {
    server = createServer((request, response) => {
      const url = decodeURIComponent(request.url ?? '');
      const name = url.slice(1, url.lastIndexOf('/'));
      response.statusCode = published.has(name) ? 200 : 404;
      response.end('{"dist":{"integrity":"sha512-x"}}');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    registry = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => void server.close(() => resolve())));
  afterEach(() => {
    published = new Set();
  });

  const run = (
    attempt: string,
    extra: Record<string, string> = {},
    advice = false,
    flags: string[] = [],
  ) =>
    node('release-rerun.mjs', ['--version', '1.2.3', ...(advice ? ['--advice'] : []), ...flags], {
      GITHUB_EVENT_NAME: 'push',
      GITHUB_REF_TYPE: 'tag',
      GITHUB_RUN_ATTEMPT: attempt,
      GITHUB_STEP_SUMMARY: '',
      FSCALE_NPM_COMMAND: '',
      FSCALE_FAKE_NPM_STATE: '',
      FSCALE_NPM_REGISTRY: registry,
      ...extra,
    });

  it('lets the first attempt of a tag push go on', async () => {
    published = new Set(['firescale']);
    const result = await run('1');
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain('attempt 1 of this run: go on');
  });

  it('refuses a later attempt when any package of the version is on npm, naming each, and says to ship a new version', async () => {
    published = new Set(['@firescale/cli-win32-arm64', 'firescale']);
    const result = await run('2');
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      'release-rerun: this is attempt 2 of the release run, and 2 of the 8 packages of 1.2.3 are already on npm: @firescale/cli-win32-arm64@1.2.3, firescale@1.2.3.',
    );
    expect(result.stderr).toContain('Do not re-run this release. Ship a new version instead');
    expect(result.stdout).toContain('not on npm  @firescale/cli-darwin-arm64@1.2.3');
    expect(result.stdout).toContain('on npm   @firescale/cli-win32-arm64@1.2.3');
  });

  it('refuses a later attempt once staging began to publish, though npm shows nothing yet (review of ADR 0102)', async () => {
    // npm can take minutes to show a publish: the marker staging uploads
    // before its first npm publish decides, whatever npm shows.
    const dir = await scratch();
    await writeFile(path.join(dir, 'publish-started.txt'), '1.2.3\n');
    const result = await node('release-rerun.mjs', ['--version', '1.2.3', '--marker', dir], {
      GITHUB_EVENT_NAME: 'push',
      GITHUB_REF_TYPE: 'tag',
      GITHUB_RUN_ATTEMPT: '2',
      GITHUB_STEP_SUMMARY: '',
      FSCALE_NPM_COMMAND: '',
      FSCALE_FAKE_NPM_STATE: '',
      FSCALE_NPM_REGISTRY: registry,
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      'staging began to publish 1.2.3 in an earlier attempt of this run',
    );
    expect(result.stderr).toContain('Do not re-run this release');
    // An empty marker folder (no earlier publish) lets it go on.
    const empty = await scratch();
    const go = await node('release-rerun.mjs', ['--version', '1.2.3', '--marker', empty], {
      GITHUB_EVENT_NAME: 'push',
      GITHUB_REF_TYPE: 'tag',
      GITHUB_RUN_ATTEMPT: '2',
      GITHUB_STEP_SUMMARY: '',
      FSCALE_NPM_COMMAND: '',
      FSCALE_FAKE_NPM_STATE: '',
      FSCALE_NPM_REGISTRY: registry,
    });
    expect(go.code, go.stderr).toBe(0);
  });

  it('lets a later attempt go on when its own staging began to publish: the packages on npm are its own (#159)', async () => {
    // The 0.6.1 run: attempt 1 failed before publishing (a build got no
    // runner), attempt 2 published, then its promotion was refused because
    // the marker was there, though attempt 2 itself had written it.
    published = new Set(['firescale', '@firescale/sdk', '@firescale/cli-linux-x64']);
    const dir = await scratch();
    await writeFile(path.join(dir, 'publish-started.txt'), '1.2.3\nattempt 2\n');
    const result = await run('2', {}, false, ['--marker', dir]);
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain(
      "release-rerun: attempt 2: staging began to publish 1.2.3 in this attempt (its marker publish-started is from attempt 2), so the packages on npm are this attempt's own: go on.",
    );
  });

  it('refuses a later attempt when the marker is from an earlier attempt, or says no attempt (#159)', async () => {
    published = new Set(['firescale']);
    for (const [now, text] of [
      ['2', '1.2.3\nattempt 1\n'],
      ['3', '1.2.3\nattempt 2\n'],
      ['2', '1.2.3\n'],
      ['2', '1.2.3\nattempt two\n'],
      // The marker of another version is not this run's (fresh review).
      ['2', '9.9.9\nattempt 2\n'],
    ] as const) {
      const dir = await scratch();
      await writeFile(path.join(dir, 'publish-started.txt'), text);
      const result = await run(now, {}, false, ['--marker', dir]);
      expect(result.code, `${now} ${JSON.stringify(text)}`).toBe(1);
      expect(result.stderr).toContain(
        `this is attempt ${now} of the release run, and staging began to publish 1.2.3 in an earlier attempt of this run`,
      );
    }
  });

  it('refuses a later attempt when the run lists a marker that was not downloaded, or its list could not be read (0.6.2 leftover, ADR 0125)', async () => {
    // npm shows nothing yet, and the download of the marker failed: before,
    // that read as no marker, and the re-run went on.
    const empty = await scratch();
    for (const listed of ['1', 'unknown']) {
      const result = await run('2', {}, false, ['--marker', empty, '--marker-listed', listed]);
      expect(result.code, listed).toBe(1);
      expect(result.stderr).toContain('Do not re-run this release');
    }
    const listed = await run('2', {}, false, ['--marker', empty, '--marker-listed', '1']);
    expect(listed.stderr).toContain(
      'the run has the marker publish-started, but it could not be downloaded',
    );
    const unknown = await run('2', {}, false, ['--marker', empty, '--marker-listed', 'unknown']);
    expect(unknown.stderr).toContain("the run's artifacts could not be listed");
    // None listed: nothing was published. The first attempt never looks.
    const none = await run('2', {}, false, ['--marker', empty, '--marker-listed', '0']);
    expect(none.code, none.stderr).toBe(0);
    const first = await run('1', {}, false, ['--marker', empty, '--marker-listed', 'unknown']);
    expect(first.code, first.stderr).toBe(0);
    // This attempt's own marker, downloaded, still lets promotion go on.
    const own = await scratch();
    await writeFile(path.join(own, 'publish-started.txt'), '1.2.3\nattempt 2\n');
    const go = await run('2', {}, false, ['--marker', own, '--marker-listed', '1']);
    expect(go.code, go.stderr).toBe(0);
  });

  it('with --any-attempt, refuses even a first attempt when the version is on npm: a tag pushed again (review of ADR 0102)', async () => {
    published = new Set(['@firescale/sdk']);
    const result = await run('1', {}, false, ['--any-attempt']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      '1 of the 8 packages of 1.2.3 are already on npm: @firescale/sdk@1.2.3.',
    );
    published = new Set();
    expect((await run('1', {}, false, ['--any-attempt'])).code).toBe(0);
  });

  it('lets a later attempt go on when nothing of the version is on npm', async () => {
    const result = await run('3');
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain(
      'attempt 3: none of the 8 packages of 1.2.3 is on npm, so this run may start again.',
    );
  });

  it('lets any attempt of a run that is not a tag push go on: it publishes nothing', async () => {
    published = new Set(['firescale']);
    const result = await run('2', {
      GITHUB_EVENT_NAME: 'workflow_dispatch',
      GITHUB_REF_TYPE: 'branch',
    });
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain('not a tag push');
  });

  it("ignores the stand-in's file when FSCALE_NPM_COMMAND is empty", async () => {
    const dir = await scratch();
    const state = path.join(dir, 'registry.json');
    await writeFile(
      state,
      JSON.stringify({ packages: { firescale: { versions: { '1.2.3': 'sha512-x' }, tags: {} } } }),
    );
    const result = await run('2', { FSCALE_FAKE_NPM_STATE: state });
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain('none of the 8 packages of 1.2.3 is on npm');
  });

  it('with --advice, says whether a re-run is safe, in the job summary too, and never fails', async () => {
    const dir = await scratch();
    const summary = path.join(dir, 'summary.md');
    await writeFile(summary, '');
    published = new Set(['firescale']);
    const unsafe = await run('1', { GITHUB_STEP_SUMMARY: summary }, true);
    expect(unsafe.code).toBe(0);
    expect(unsafe.stdout).toContain(
      '**Not safe to re-run.** 1 of the 8 packages of 1.2.3 are on npm',
    );
    expect(await readFile(summary, 'utf8')).toContain('Not safe to re-run');
    published = new Set();
    const safe = await run('1', { GITHUB_STEP_SUMMARY: summary }, true);
    expect(safe.code).toBe(0);
    expect(safe.stdout).toContain('**Safe to re-run.** None of the 8 packages of 1.2.3 is on npm');
    // Once staging began to publish, never safe, whatever npm shows yet.
    const marker = await scratch();
    await writeFile(path.join(marker, 'publish-started.txt'), '1.2.3\n');
    const started = await run('1', { GITHUB_STEP_SUMMARY: summary }, true, ['--marker', marker]);
    expect(started.code).toBe(0);
    expect(started.stdout).toContain('**Not safe to re-run.** Staging began to publish 1.2.3');
    // A marker from the failed attempt itself (its promotion failed): still
    // never safe (fresh review of #159).
    await writeFile(path.join(marker, 'publish-started.txt'), '1.2.3\nattempt 2\n');
    const own = await run('2', { GITHUB_STEP_SUMMARY: summary }, true, ['--marker', marker]);
    expect(own.code).toBe(0);
    expect(own.stdout).toContain('**Not safe to re-run.** Staging began to publish 1.2.3');
  });
});

describe('scripts/release-rerun.mjs --advice for a finished run (ADR 0110)', () => {
  let server: Server;
  let registry = '';
  let published = new Set<string>();
  beforeAll(async () => {
    server = createServer((request, response) => {
      const url = decodeURIComponent(request.url ?? '');
      const name = url.slice(1, url.lastIndexOf('/'));
      response.statusCode = published.has(name) ? 200 : 404;
      response.end('{"dist":{"integrity":"sha512-x"}}');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    registry = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => void server.close(() => resolve())));
  afterEach(() => {
    published = new Set();
  });

  // Run from the workflow Release advice: its own event is workflow_run, not the tag push it advises on.
  const advise = (flags: string[], extra: Record<string, string> = {}) =>
    node('release-rerun.mjs', ['--version', '0.6.2', '--advice', ...flags], {
      GITHUB_EVENT_NAME: 'workflow_run',
      GITHUB_REF_TYPE: 'branch',
      GITHUB_RUN_ATTEMPT: '1',
      GITHUB_STEP_SUMMARY: '',
      FSCALE_NPM_COMMAND: '',
      FSCALE_FAKE_NPM_STATE: '',
      FSCALE_NPM_REGISTRY: registry,
      ...extra,
    });

  /** Jobs as `gh api --paginate .../attempts/<n>/jobs --jq '.jobs[]'` prints them: one per line. */
  async function jobs(): Promise<string> {
    const file = path.join(await scratch(), 'jobs.ndjson');
    const lines = [
      // The v0.6.2 run (50000754450): the job GitHub never gave a runner.
      {
        name: 'real-repos / xcode / SwiftyJSON/SwiftyJSON',
        status: 'completed',
        conclusion: 'cancelled',
        runner_id: 0,
        runner_name: '',
        steps: [],
      },
      {
        name: 'real-repos / dotnet / serilog/serilog',
        status: 'completed',
        conclusion: 'success',
        runner_id: 1000006280,
        runner_name: 'GitHub Actions 1000006280',
        steps: [{ name: 'Set up job' }],
      },
      // Skipped by GitHub after it: no runner either, but not a job that should have run.
      {
        name: 'record latest',
        status: 'completed',
        conclusion: 'skipped',
        runner_id: null,
        runner_name: null,
        steps: [],
      },
      // Waiting when the owner cancelled the whole run (run 45986144913): runner_id null,
      // not 0. Not a job GitHub failed to start (fresh review).
      {
        name: 'production / move latest',
        status: 'completed',
        conclusion: 'cancelled',
        runner_id: null,
        runner_name: '',
        steps: [],
      },
      // Cancelled while it ran: it had a runner.
      {
        name: 'build / win32-x64',
        status: 'completed',
        conclusion: 'cancelled',
        runner_id: 42,
        runner_name: 'GitHub Actions 42',
        steps: [{ name: 'Set up job' }],
      },
    ];
    await writeFile(file, `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`);
    return file;
  }

  it('advises on the tag push it is told of, not its own event', async () => {
    published = new Set(['firescale']);
    const result = await advise(['--tag-push']);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(
      '**Not safe to re-run.** 1 of the 8 packages of 0.6.2 are on npm',
    );
    expect(result.stdout).not.toContain('Not a tag push');
    // Without it, a workflow_run is no tag push: the advice must be told.
    const bare = await advise([]);
    expect(bare.stdout).toContain('Not a tag push');
  });

  it('names each job GitHub never started, and only those, in the summary too', async () => {
    const summary = path.join(await scratch(), 'summary.md');
    await writeFile(summary, '');
    const marker = await scratch();
    await writeFile(path.join(marker, 'publish-started.txt'), '0.6.2\nattempt 1\n');
    const result = await advise(['--tag-push', '--marker', marker, '--jobs', await jobs()], {
      GITHUB_STEP_SUMMARY: summary,
    });
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain(
      '::error title=No runner::GitHub never started the job real-repos / xcode / SwiftyJSON/SwiftyJSON: it was cancelled before any runner picked it up.',
    );
    expect(result.stdout).toContain(
      'GitHub never started 1 job of this run (no runner picked it up): real-repos / xcode / SwiftyJSON/SwiftyJSON.',
    );
    for (const name of ['serilog', 'record latest', 'production / move latest', 'win32-x64']) {
      expect(result.stdout).not.toMatch(new RegExp(`never started[^\\n]*${name}`));
    }
    expect(result.stdout).toContain('**Not safe to re-run.** Staging began to publish 0.6.2');
    const written = await readFile(summary, 'utf8');
    expect(written).toContain('- real-repos / xcode / SwiftyJSON/SwiftyJSON');
    expect(written).toContain('**Not safe to re-run.**');
  });

  it('says so when every job started, and when the job list cannot be read', async () => {
    const file = path.join(await scratch(), 'jobs.ndjson');
    await writeFile(
      file,
      `${JSON.stringify({ name: 'audit', conclusion: 'failure', runner_id: 7, runner_name: 'x', steps: [{}] })}\n`,
    );
    const started = await advise(['--tag-push', '--jobs', file]);
    expect(started.stdout).toContain('Every job of this run that should have run had a runner.');
    expect(started.stdout).toContain('**Safe to re-run.**');
    const missing = await advise([
      '--tag-push',
      '--jobs',
      path.join(await scratch(), 'none.ndjson'),
    ]);
    expect(missing.code).toBe(0);
    expect(missing.stdout).toContain('Could not read the list of jobs');
    expect(missing.stdout).toContain('**Safe to re-run.**');
  });

  it('never says safe when the run lists a marker it could not download, or its artifacts could not be read (fresh review)', async () => {
    const empty = await scratch();
    // The artifact list says publish-started is there, but the download failed.
    const listed = await advise(['--tag-push', '--marker', empty, '--marker-listed', '1']);
    expect(listed.code).toBe(0);
    expect(listed.stdout).toContain('**Not safe to re-run.** Staging began to publish 0.6.2');
    expect(listed.stdout).not.toContain('Safe to re-run.** None');
    const unknown = await advise(['--tag-push', '--marker', empty, '--marker-listed', 'unknown']);
    expect(unknown.code).toBe(0);
    expect(unknown.stdout).toContain(
      '**No answer.** Could not read whether staging began to publish',
    );
    expect(unknown.stdout).not.toContain('**Safe to re-run.**');
    const none = await advise(['--tag-push', '--marker', empty, '--marker-listed', '0']);
    expect(none.stdout).toContain('**Safe to re-run.** None of the 8 packages of 0.6.2 is on npm');
  });

  it('escapes what GitHub would read as the end of an annotation in a job name', async () => {
    const file = path.join(await scratch(), 'jobs.ndjson');
    await writeFile(
      file,
      `${JSON.stringify({ name: 'odd %\r\nname', conclusion: 'cancelled', runner_id: 0, runner_name: '', steps: [] })}\n`,
    );
    const result = await advise(['--tag-push', '--jobs', file]);
    expect(result.stdout).toContain('the job odd %25%0D%0Aname');
  });

  it('takes --tag-push and --jobs with --advice only: the gate goes by its own run', async () => {
    const gate = await node('release-rerun.mjs', ['--version', '0.6.2', '--tag-push'], {
      FSCALE_NPM_REGISTRY: registry,
    });
    expect(gate.code).toBe(1);
    expect(gate.stderr).toContain('--tag-push and --jobs go with --advice');
  });
});

describe('.github/workflows/release-advice.yml (ADR 0110)', () => {
  const read = () =>
    readFile(path.join(REPO, '.github', 'workflows', 'release-advice.yml'), 'utf8');

  it('advises after every Release run of a tag that did not succeed, from outside that run', async () => {
    const text = await read();
    // GitHub skips every later job of a run, always() or not, once it cancels a job it never
    // gave a runner (the rc.3 and v0.6.2 runs): only another workflow is sure to run then.
    expect(text).toMatch(
      /\non:\n {2}workflow_run:\n {4}workflows: \[Release\]\n {4}types: \[completed\]\n/,
    );
    expect(text).toContain("github.event.workflow_run.event == 'push'");
    expect(text).toContain("github.event.workflow_run.conclusion != 'success'");
    expect(text).toContain("startsWith(github.event.workflow_run.head_branch, 'v')");
    expect(text).toContain('name: can this run be re-run');
    // Reads only: another run's jobs and artifacts, and npm.
    expect(text).toMatch(/\npermissions:\n {2}contents: read\n/);
    expect(text).toMatch(/permissions:\n {6}contents: read\n {6}actions: read\n/);
    expect(text).not.toMatch(/: write/);
    expect(text).not.toMatch(/secrets\./);
    // The run's jobs, of the attempt that finished.
    // A list cut short is never read as the whole run: written aside, moved only when complete,
    // and the advice runs even when the list could not be read (fresh review).
    expect(text).toContain(
      'gh api --paginate "repos/$GITHUB_REPOSITORY/actions/runs/$RUN_ID/attempts/$ATTEMPT/jobs?per_page=100" --jq \'.jobs[]\' > "$RUNNER_TEMP/jobs.part"',
    );
    expect(text).toContain('mv "$RUNNER_TEMP/jobs.part" "$RUNNER_TEMP/jobs.ndjson"');
    expect(text).toMatch(/- name: The run's jobs\n {8}continue-on-error: true\n/);
    // Whether the run has the marker at all, read apart from its download.
    expect(text).toContain(
      'gh api "repos/$GITHUB_REPOSITORY/actions/runs/$RUN_ID/artifacts?name=publish-started" --jq \'.total_count\'',
    );
    expect(text).toContain('RUN_ID: ${{ github.event.workflow_run.id }}');
    expect(text).toContain('ATTEMPT: ${{ github.event.workflow_run.run_attempt }}');
    // The marker from that run, not from this one.
    expect(text).toMatch(
      /name: publish-started\n {10}path: release-marker\n {10}run-id: \$\{\{ github\.event\.workflow_run\.id \}\}\n {10}github-token: \$\{\{ github\.token \}\}\n/,
    );
    expect(text).toContain(
      'node scripts/release-rerun.mjs --version "$VERSION" --marker release-marker --marker-listed "$LISTED" --advice --tag-push --jobs "$RUNNER_TEMP/jobs.ndjson"',
    );
    // The version from the tag the run was for.
    expect(text).toContain('TAG: ${{ github.event.workflow_run.head_branch }}');
    // Pinned actions, no cache.
    for (const line of text.split('\n').filter((l) => /uses: /.test(l))) {
      expect(line).toMatch(/@[0-9a-f]{40} # v/);
    }
    expect(text).toContain('package-manager-cache: false');
    const releasing = await readFile(path.join(REPO, 'RELEASING.md'), 'utf8');
    expect(releasing).toContain('**Release advice**');
  });
});

describe('.github/workflows/release.yml', () => {
  const read = () => readFile(path.join(REPO, '.github', 'workflows', 'release.yml'), 'utf8');
  /** The text of one job: from its key to the next key at the same depth. */
  const job = (text: string, name: string): string => {
    const start = text.indexOf(`\n  ${name}:\n`);
    expect(start).toBeGreaterThan(-1);
    const rest = text.slice(start + 1);
    const next = /\n {2}[a-z][a-z-]*:\n/.exec(rest.slice(1));
    return next ? rest.slice(0, next.index + 1) : rest;
  };

  it('runs one release at a time, for every tag: a later run waits in order and never cancels one', async () => {
    const text = await read();
    // One group for the whole workflow, not one per ref: two tags never promote at the same time.
    // queue: max keeps every waiting run; the default queue cancels a pending run when a third arrives.
    expect(text).toMatch(
      /\nconcurrency:\n {2}group: release\n {2}cancel-in-progress: false\n {2}queue: max\n/,
    );
    expect(text.match(/^\s*concurrency:/gm)).toHaveLength(1);
    expect(text).not.toMatch(/cancel-in-progress: true/);
    // The workflow it calls has no group: one in `release` would wait on its own caller forever.
    const called = await readFile(
      path.join(REPO, '.github', 'workflows', 'real-repos.yml'),
      'utf8',
    );
    expect(text).toContain('uses: ./.github/workflows/real-repos.yml');
    expect(called).not.toMatch(/^\s*concurrency:/m);
  });

  it('uses no token and no secret', async () => {
    const text = (await read()).replace(/^\s*#.*$/gm, '');
    expect(text).not.toMatch(/secrets\./);
    expect(text).not.toMatch(/NODE_AUTH_TOKEN|NPM_TOKEN|_authToken/);
  });

  it('gives the OIDC permission only to the jobs that publish or move tags, each in its environment', async () => {
    const text = await read();
    expect(text.match(/id-token: write/g)).toHaveLength(3);
    for (const [name, environment] of [
      ['staging', 'staging'],
      ['promote', 'production'],
      ['rollback', 'rollback'],
    ] as const) {
      expect(job(text, name), name).toContain('id-token: write');
      expect(job(text, name), name).toContain(`environment: ${environment}`);
    }
    // The record reads public data; the issue job writes an issue, nothing on npm.
    expect(job(text, 'record')).not.toContain('id-token');
    expect(job(text, 'issue')).not.toContain('id-token');
    expect(job(text, 'issue')).toMatch(/permissions:\n {6}contents: read\n {6}issues: write\n/);
    // The default for every other job.
    expect(text).toMatch(/\npermissions:\n {2}contents: read\n/);
  });

  it('publishes only for a pushed tag, after the version check and the build', async () => {
    const text = await read();
    const publish = job(text, 'staging');
    expect(publish).toContain(
      "if: (github.event_name == 'push' && github.ref_type == 'tag') || (github.event_name == 'workflow_dispatch' && inputs.rehearsal)",
    );
    expect(publish).toContain('runs-on: ubuntu-latest');
    expect(publish).toContain('node scripts/publish-npm.mjs --dir artifacts');
    expect(job(text, 'build')).toContain('needs: [version, audit]');
    expect(job(text, 'build')).not.toContain('npm publish');
    expect(job(text, 'version')).toContain('bump-version.mjs --check --tag "$TAG"');
    // A tag on a commit that is not on main is refused before any build.
    expect(job(text, 'version')).toContain(
      'git merge-base --is-ancestor "$GITHUB_SHA" origin/main',
    );
    for (const name of ['version', 'staging', 'staging-test']) {
      expect(job(text, name)).toMatch(/timeout-minutes: \d+/);
    }
    // A manual run without the rehearsal has no job that publishes: the staging tests need staging, which is skipped.
    const verify = job(text, 'staging-test');
    expect(verify).toContain('needs: [version, staging]');
    expect(verify).toContain('os: [ubuntu-latest, macos-latest, windows-latest]');
    expect(text).toMatch(
      /\non:\n {2}workflow_dispatch:\n {4}inputs:\n {6}rehearsal:\n(?: {8}.+\n)+ {2}push:\n {4}tags: \['v\*'\]\n/,
    );
  });

  it("gives the staging job time for the whole read-back, so the job's limit never cuts it short", async () => {
    // The rc.3 run: the read-back needed more than ten minutes; the job had 25.
    const registry = (await import(path.join(SCRIPTS, 'release-registry.mjs'))) as {
      READBACK_GAPS_MS: number[];
    };
    const readBack = registry.READBACK_GAPS_MS.reduce((sum, gap) => sum + gap, 0);
    const limit = /timeout-minutes: (\d+)/.exec(job(await read(), 'staging'));
    expect(limit).not.toBeNull();
    // Fifteen minutes for the rest of the job: setup, downloads, eight publishes, the reads themselves.
    expect(Number(limit?.[1]) * 60_000).toBeGreaterThanOrEqual(readBack + 15 * 60_000);
  });

  it('audits the dependencies before any build: pnpm audit and a pinned cargo-deny', async () => {
    const text = await read();
    const audit = job(text, 'audit');
    expect(audit).toContain('needs: version');
    expect(audit).toContain('run: pnpm audit --audit-level high');
    // cargo-deny is a downloaded binary: one exact version, its SHA-256 checked before it runs.
    expect(audit).toMatch(/cargo-deny-0\.22\.1-x86_64-unknown-linux-musl/);
    expect(audit).toContain('13f7e825e9cb811c2f8de63f29b0f45851dfb53004029f0f2501af524728364d');
    expect(audit).toMatch(/sha256sum (-c|--check)/);
    expect(audit).toContain('cargo-deny check');
    expect(audit).toMatch(/timeout-minutes: \d+/);
    // Nothing is built until the audit passes.
    expect(job(text, 'build')).toContain('needs: [version, audit]');
  });

  it('writes SHA256SUMS in each build, and checks them wherever a tarball is read', async () => {
    const text = await read();
    const build = job(text, 'build');
    const write = build.indexOf('node scripts/release-sums.mjs write dist-npm');
    expect(write).toBeGreaterThan(build.indexOf('scripts/pack-npm.mjs'));
    expect(write).toBeLessThan(build.indexOf('actions/upload-artifact'));
    expect(build).toContain('dist-npm/SHA256SUMS');
    // The check runs before the tarballs are used.
    const smoke = job(text, 'smoke');
    expect(smoke.indexOf('release-sums.mjs check')).toBeGreaterThan(-1);
    expect(smoke.indexOf('release-sums.mjs check')).toBeLessThan(smoke.indexOf('smoke-npm.mjs'));
    const publish = job(text, 'staging');
    expect(publish.indexOf('release-sums.mjs check artifacts')).toBeGreaterThan(-1);
    expect(publish.indexOf('release-sums.mjs check artifacts')).toBeLessThan(
      publish.indexOf('publish-npm.mjs'),
    );
  });

  it('attaches the sums of the eight published tarballs to the GitHub release before anything is published (ADR 0108)', async () => {
    const text = await read();
    const sums = job(text, 'sums');
    // Before staging, and only where staging runs: a tag push, or a rehearsal.
    expect(sums).toContain('needs: [version, build, smoke]');
    expect(sums).toContain(
      "if: (github.event_name == 'push' && github.ref_type == 'tag') || (github.event_name == 'workflow_dispatch' && inputs.rehearsal)",
    );
    expect(job(text, 'staging')).toContain('needs: [version, build, smoke, sums]');
    // The one job that may write to the repository, and only to its release.
    expect(sums).toMatch(/permissions:\n {6}contents: write\n/);
    expect(sums).not.toContain('id-token');
    expect(text.match(/contents: write/g)).toHaveLength(1);
    // The token that may write is not left in .git/config for the scripts (fresh review).
    expect(sums).toMatch(
      /actions\/checkout@[0-9a-f]{40} # v[\d.]+\n {8}with:\n {10}persist-credentials: false\n/,
    );
    // The re-run gate first (it downloads the tarballs), then the builds' sums,
    // then the release's, uploaded and read back.
    const order = [
      'name: publish-started',
      'node scripts/release-rerun.mjs --version "$VERSION" --marker release-marker',
      'pattern: npm-*',
      'node scripts/release-sums.mjs check artifacts',
      'node scripts/release-sums.mjs release artifacts --version "$VERSION" --out release-sums/SHA256SUMS',
      'name: release-sums',
      'gh release view "$TAG"',
      'gh release upload "$TAG" release-sums/SHA256SUMS --clobber',
      'gh release download "$TAG" --pattern SHA256SUMS',
      'cmp release-sums/SHA256SUMS',
    ];
    let at = -1;
    for (const step of order) {
      const found = sums.indexOf(step);
      expect(found, step).toBeGreaterThan(at);
      at = found;
    }
    // A rehearsal keeps them as an artifact only: it has no release.
    expect(sums).toMatch(
      /- name: Attach the sums to the GitHub release\n {8}if: \$\{\{ !inputs\.rehearsal \}\}\n/,
    );
    const releasing = await readFile(path.join(REPO, 'RELEASING.md'), 'utf8');
    expect(releasing).toContain('| release sums     |');
    expect(releasing).toContain('No GitHub release for');
    expect(releasing).toContain('gh release create v0.1.2 --target <merge commit>');
  });

  it('smokes the tarballs on three OSes with npm, pnpm and yarn before anything is published', async () => {
    const text = await read();
    const smoke = job(text, 'smoke');
    expect(smoke).toContain('needs: [version, build]');
    for (const [os, key] of [
      ['ubuntu-latest', 'linux-x64'],
      ['macos-latest', 'darwin-arm64'],
      ['windows-latest', 'win32-x64'],
    ]) {
      expect(smoke).toMatch(new RegExp(`- \\{ os: ${os}, key: ${key} \\}`));
    }
    expect(smoke).toContain('name: npm-${{ matrix.key }}');
    for (const pm of ['npm', 'pnpm', 'yarn']) {
      expect(smoke).toContain(`node scripts/smoke-npm.mjs --pm ${pm} --tarballs dist-npm`);
    }
    expect(smoke).toMatch(/timeout-minutes: \d+/);
    expect(smoke).not.toContain('id-token');
    expect(job(text, 'staging')).toContain('needs: [version, build, smoke, sums]');
  });

  it('tests what npm serves under next on three OSes, and runs the real repos against it', async () => {
    const text = await read();
    const tests = job(text, 'staging-test');
    // The version first (retried while the registry catches up), then the commands.
    const wait = tests.indexOf('node scripts/verify-published.mjs "$VERSION" --tag next');
    const run = tests.indexOf('node scripts/try-published.mjs next --expect "$VERSION"');
    expect(wait).toBeGreaterThan(-1);
    expect(run).toBeGreaterThan(wait);
    expect(tests).not.toContain('id-token');

    const real = job(text, 'real-repos');
    // After the staging tests: the many repo jobs start only when next installs.
    expect(real).toContain('needs: [version, staging, staging-test]');
    expect(real).toContain('uses: ./.github/workflows/real-repos.yml');
    expect(real).toContain('fscale: next');
    expect(real).toContain('version: ${{ needs.version.outputs.version }}');
    expect(real).toMatch(/permissions:\n {6}contents: read\n/);
  });

  it('records latest once, after the staging tests, and never for a pre-release', async () => {
    const text = await read();
    const record = job(text, 'record');
    expect(record).toContain('needs: [version, staging, staging-test, real-repos]');
    expect(record).toContain("!contains(needs.version.outputs.version, '-')");
    // In a rehearsal the staging tests are skipped; otherwise they must pass.
    expect(record).toContain("(needs.staging-test.result == 'success' || inputs.rehearsal)");
    expect(record).toContain("(needs.real-repos.result == 'success' || inputs.rehearsal)");
    expect(record).toContain('node scripts/promote-npm.mjs record --version "$VERSION"');
    expect(record).toContain('name: promotion-record');
    expect(record).not.toContain('environment:');
  });

  it('promotes after the approval, with the sums and npm 11.21.3, then smokes latest on three OSes', async () => {
    const text = await read();
    const promote = job(text, 'promote');
    expect(promote).toContain('needs: [version, record]');
    expect(promote).toContain('environment: production');
    expect(promote).toContain('npm install -g npm@11.21.3');
    const sums = promote.indexOf('release-sums.mjs check artifacts');
    const move = promote.indexOf('node scripts/promote-npm.mjs promote --version "$VERSION"');
    expect(sums).toBeGreaterThan(-1);
    expect(move).toBeGreaterThan(sums);

    const smoke = job(text, 'smoke-latest');
    expect(smoke).toContain('needs: [version, promote]');
    expect(smoke).toContain('os: [ubuntu-latest, macos-latest, windows-latest]');
    expect(smoke).toContain('node scripts/verify-published.mjs "$VERSION" --tag latest');
    expect(smoke).toContain('node scripts/try-published.mjs latest --expect "$VERSION"');
    expect(smoke).not.toContain('id-token');
  });

  it('rolls back on a failed or cancelled promotion or smoke, without waiting for anyone, then opens an issue', async () => {
    const text = await read();
    const rollback = job(text, 'rollback');
    expect(rollback).toContain('needs: [version, promote, smoke-latest]');
    expect(rollback).toContain('always()');
    // No record, nothing to undo: rollback never runs when promotion did not start.
    expect(rollback).toContain("needs.promote.result != 'skipped'");
    for (const result of ['failure', 'cancelled']) {
      expect(rollback).toContain(`needs.promote.result == '${result}'`);
      expect(rollback).toContain(`needs.smoke-latest.result == '${result}'`);
    }
    expect(rollback).toContain('environment: rollback');
    expect(rollback).toContain('npm install -g npm@11.21.3');
    expect(rollback).toContain('node scripts/promote-npm.mjs rollback --record');
    // Only dist-tags move back: nothing is unpublished, anywhere.
    expect(text.replace(/^\s*#.*$/gm, '')).not.toMatch(/npm unpublish/);

    const issue = job(text, 'issue');
    expect(issue).toContain('needs: [version, promote, smoke-latest, rollback]');
    expect(issue).toContain("needs.rollback.result != 'skipped'");
    expect(issue).toContain('node scripts/release-issue.mjs');
    expect(issue).toContain('gh issue create');
    expect(issue).toContain('GH_TOKEN: ${{ github.token }}');
  });

  it('uses the stand-in npm only in a rehearsal, and fails the production smoke there on purpose', async () => {
    const text = await read();
    const standIn = "FSCALE_NPM_COMMAND: ${{ inputs.rehearsal && 'scripts/fake-npm.mjs' || '' }}";
    for (const name of ['staging', 'record', 'promote', 'rollback']) {
      expect(job(text, name), name).toContain(standIn);
    }
    expect(text.match(/FSCALE_NPM_COMMAND:/g)).toHaveLength(4);
    // A rehearsal reaches staging only when started by hand with the input.
    expect(job(text, 'staging')).toContain(
      "if: (github.event_name == 'push' && github.ref_type == 'tag') || (github.event_name == 'workflow_dispatch' && inputs.rehearsal)",
    );
    expect(job(text, 'staging')).toContain('node scripts/rehearsal-seed.mjs --version "$VERSION"');
    for (const name of ['staging-test', 'real-repos']) {
      expect(job(text, name), name).toContain('if: ${{ !inputs.rehearsal }}');
    }
    const smoke = job(text, 'smoke-latest');
    expect(smoke).toContain('rehearsal: forced failure');
    // The rehearsal's issue is closed at once.
    expect(job(text, 'issue')).toContain('gh issue close');
  });

  it('reaches promotion when the staging tests were skipped in a rehearsal, and never in a cancelled run', async () => {
    // A job's implicit success() also looks at the jobs before the ones it
    // needs: with the staging tests skipped (a rehearsal), promote would be
    // skipped too. The first rehearsal showed it (run 45747767942).
    const text = await read();
    expect(job(text, 'record')).toMatch(
      /if: >-\n {6}!cancelled\(\) && needs\.staging\.result == 'success'/,
    );
    expect(job(text, 'promote')).toContain(
      "if: ${{ !cancelled() && needs.record.result == 'success' }}",
    );
    expect(job(text, 'smoke-latest')).toContain(
      "if: ${{ !cancelled() && needs.promote.result == 'success' }}",
    );
    // Only the rollback and the issue run in a cancelled run (a step may still
    // use always() to keep the rehearsal's registry).
    const jobLevel = (name: string) =>
      job(text, name)
        .split(/\r?\n(?= {6}- )/)[0]
        ?.split(/\r?\n/)
        .filter((line) => !/^\s*#/.test(line))
        .join('\n') ?? '';
    for (const name of ['record', 'promote', 'smoke-latest']) {
      expect(jobLevel(name), name).not.toContain('always()');
    }
    for (const name of ['rollback', 'issue']) expect(jobLevel(name), name).toContain('always()');
  });

  it('starts every job that builds or downloads a package with the re-run gate, and says after a failure whether a re-run is safe (ADR 0102)', async () => {
    const text = await read();
    const gate = 'node scripts/release-rerun.mjs --version "$VERSION"';
    for (const name of ['version', 'build', 'smoke', 'staging', 'promote']) {
      const body = job(text, name);
      const at = body.indexOf(gate);
      expect(at, name).toBeGreaterThan(-1);
      // Before any download of a package tarball (the marker publish-started
      // is read first, for the gate), and before any build.
      for (const later of ['pattern: npm-*', 'name: npm-', 'cargo build']) {
        const found = body.indexOf(later);
        if (found > -1) expect(at, `${name}: ${later}`).toBeLessThan(found);
      }
      const marker = body.indexOf('name: publish-started');
      expect(marker, name).toBeGreaterThan(-1);
      expect(marker, name).toBeLessThan(at);
    }
    // Every job that downloads a package tarball has the gate.
    for (const name of ['smoke', 'staging', 'promote']) {
      expect(job(text, name)).toMatch(/download-artifact[\s\S]*(pattern: npm-\*|name: npm-)/);
    }
    // Every download of the marker is followed by whether the run lists it,
    // and every gate and advice is told (ADR 0125).
    const downloads =
      text.split('name: publish-started\n          path: release-marker\n').length - 1;
    expect(downloads).toBe(7);
    expect(text.split("artifacts?name=publish-started\" --jq '.total_count'").length - 1).toBe(7);
    expect(text.split('--marker-listed "$LISTED"').length - 1).toBe(7);
    expect(text.split("LISTED: ${{ steps.listed.outputs.count || 'unknown' }}").length - 1).toBe(7);
    // A job's own permissions replace the workflow's, so each job that lists
    // artifacts asks for it, and no other job has it.
    expect(text).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    for (const name of [
      'version',
      'build',
      'smoke',
      'sums',
      'staging',
      'promote',
      'rerun-advice',
    ]) {
      expect(job(text, name), name).toContain('artifacts?name=publish-started');
      expect(job(text, name), name).toMatch(
        /\n {4}permissions:\n {6}contents: (?:read|write)\n(?: {6}#.*\n)? {6}actions: read\n/,
      );
    }
    expect(text.split('actions: read\n').length - 1).toBe(7);
    // Staging leaves a marker before its first npm publish; every gate and
    // the advice read it (npm can lag behind a publish).
    const staging = job(text, 'staging');
    const marker = staging.indexOf('name: publish-started');
    expect(marker).toBeGreaterThan(-1);
    // The marker says which attempt wrote it, so that attempt's own later
    // jobs go on and a later attempt is refused (#159).
    expect(staging).toContain(
      'printf \'%s\\nattempt %s\\n\' "$VERSION" "$GITHUB_RUN_ATTEMPT" > release-marker/publish-started.txt',
    );
    expect(marker).toBeLessThan(staging.indexOf('node scripts/publish-npm.mjs'));
    for (const name of ['version', 'build', 'smoke', 'staging', 'promote', 'rerun-advice']) {
      expect(job(text, name), name).toContain('--marker release-marker');
    }
    // A tag pushed again for a version on npm is refused at once.
    expect(job(text, 'version')).toContain(`${gate} --marker release-marker --any-attempt`);
    const advice = job(text, 'rerun-advice');
    expect(advice).toContain("contains(needs.*.result, 'failure')");
    expect(advice).toContain("contains(needs.*.result, 'cancelled')");
    expect(advice).toContain(
      'node scripts/release-rerun.mjs --version "$VERSION" --marker release-marker --advice',
    );
    for (const name of ['version', 'build', 'smoke', 'staging', 'promote', 'rollback']) {
      expect(advice).toMatch(new RegExp(`needs:\\s*\\[[^\\]]*\\b${name}\\b`));
    }
    // The stand-in's registry file is named only in a rehearsal.
    expect(text).not.toContain('FSCALE_FAKE_NPM_STATE: rehearsal/registry.json');
    expect(
      text.match(
        /FSCALE_FAKE_NPM_STATE: \$\{\{ inputs\.rehearsal && 'rehearsal\/registry\.json' \|\| '' \}\}/g,
      ),
    ).toHaveLength(4);
  });

  it('says whether a re-run is safe after any failed or cancelled job, and RELEASING.md says what to do when it does not run (ADR 0105)', async () => {
    const text = await read();
    const advice = job(text, 'rerun-advice');
    // It needs every other job of the workflow, so a cancel anywhere reaches its condition.
    const jobs = [...(text.split(/\njobs:\n/)[1] ?? '').matchAll(/^ {2}([a-z][\w-]*):$/gm)].map(
      (m) => m[1],
    );
    expect(jobs.length).toBeGreaterThan(10);
    const needs = /needs:\s*\[([^\]]*)\]/
      .exec(advice)?.[1]
      ?.split(',')
      .map((n) => n.trim())
      .filter((n) => n !== '');
    expect(needs?.sort()).toEqual(jobs.filter((name) => name !== 'rerun-advice').sort());
    // always(): it runs after a cancel too, the run's or a job's (runs 49573923424 and
    // 49574427404: needs.<matrix job>.result was 'cancelled', and this condition was true).
    expect(advice).toMatch(
      /if: >-\n\s+always\(\) && needs\.version\.outputs\.version != ''\n\s+&& \(contains\(needs\.\*\.result, 'failure'\) \|\| contains\(needs\.\*\.result, 'cancelled'\)\)\n/,
    );
    // The rc.3 run: GitHub skipped it after a job no runner picked up. RELEASING.md says
    // what to check by hand when the run has no answer.
    const releasing = await readFile(path.join(REPO, 'RELEASING.md'), 'utf8');
    expect(releasing).toContain(
      'does not say **Safe to re-run** or **Not safe to re-run** (the job **can this run be re-run** was skipped',
    );
    expect(releasing).toContain("/artifacts?name=publish-started\" --jq '.total_count'");
    expect(releasing).toContain(
      'npm view <package>@<version> version --registry https://registry.npmjs.org',
    );
  });

  it('ADR 0102 writes down reproducible Windows builds as the way to make a re-run safe again', async () => {
    const adr = await readFile(
      path.join(REPO, 'docs', 'decisions', '0102-a-release-run-is-never-re-run-past-publishing.md'),
      'utf8',
    );
    const notDone = adr.split(/\n## Not done\n/)[1]?.split(/\n## /)[0] ?? '';
    for (const flag of ['-C link-arg=/Brepro', '/DEBUG:NONE', '--remap-path-prefix']) {
      expect(notDone, flag).toContain(flag);
    }
    // Written down, not built: nothing passes the flag yet, where the ADR says
    // it would go or anywhere else a build reads flags from.
    expect(notDone).toContain('`.cargo/config.toml`');
    for (const file of [
      ['.cargo', 'config.toml'],
      ['.cargo', 'config'],
      ['Cargo.toml'],
      ['.github', 'workflows', 'release.yml'],
      ['.github', 'workflows', 'ci.yml'],
      ...['cli', 'core', 'rules', 'testkit'].map((crate) => ['crates', crate, 'build.rs']),
    ]) {
      const text = await readFile(path.join(REPO, ...file), 'utf8').catch(() => '');
      expect(text, file.join('/')).not.toMatch(/Brepro/i);
    }
  });

  it('pins every action to a commit', async () => {
    const uses = (await read()).match(/uses: .+/g) ?? [];
    expect(uses.length).toBeGreaterThan(8);
    for (const line of uses) {
      // A workflow of this repository is read from the same commit: nothing to pin.
      if (line.startsWith('uses: ./')) {
        expect(line).toMatch(/^uses: \.\/\.github\/workflows\/[\w-]+\.yml$/);
        continue;
      }
      expect(line).toMatch(/^uses: [\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
    }
    // Every action is still pinned: only the one local workflow is exempt.
    expect(uses.filter((line) => line.startsWith('uses: ./'))).toEqual([
      'uses: ./.github/workflows/real-repos.yml',
    ]);
  });

  it('restores no cache in any job', async () => {
    // What a release publishes is built from the tagged commit and the
    // lockfiles only. A cache is files from an earlier run, which a run on
    // another ref may have written. So no job may hold a line that names a
    // cache: an action (actions/cache, actions/cache/restore, rust-cache,
    // sccache), a `cache:` input of a setup action, a `cache-from:`, an env
    // variable. The one thing allowed is a key that turns a cache off.
    const text = await read();
    const jobs = text.slice(text.indexOf('\njobs:\n'));
    const names = [...jobs.matchAll(/^ {2}([a-z][\w-]*):\r?$/gm)].map((match) => match[1] ?? '');
    expect(names).toEqual([
      'version',
      'audit',
      'build',
      'smoke',
      'sums',
      'staging',
      'staging-test',
      'real-repos',
      'record',
      'promote',
      'smoke-latest',
      'rollback',
      'issue',
      'rerun-advice',
    ]);
    const turnedOff = /^\s*(- )?[\w-]*cache[\w-]*: (false|none)$/i;
    const found = names.flatMap((name) =>
      job(text, name)
        .split(/\r?\n/)
        // Comments may say "cache"; a comment restores nothing.
        .filter((line) => !/^\s*#/.test(line))
        .filter((line) => /cache/i.test(line) && !turnedOff.test(line))
        .map((line) => `${name}: ${line.trim()}`),
    );
    expect(found).toEqual([]);
  });

  it("turns off setup-node's own cache in every job", async () => {
    // setup-node can cache a package manager's store without a `cache:`
    // input (ADR 0041), and it saves in a post step. A release turns it off.
    const text = await read();
    for (const name of [
      'version',
      'audit',
      'build',
      'smoke',
      'staging',
      'staging-test',
      'record',
      'promote',
      'smoke-latest',
      'rollback',
      'issue',
    ]) {
      const steps = job(text, name).split(/\r?\n(?= {6}- )/);
      const setups = steps.filter((step) => step.includes('uses: actions/setup-node@'));
      expect(setups, name).toHaveLength(1);
      for (const step of setups) expect(step, name).toMatch(/^ {10}package-manager-cache: false$/m);
    }
  });

  it('builds all six platforms', async () => {
    const build = job(await read(), 'build');
    for (const platform of PLATFORMS) expect(build).toContain(`key: ${platform}`);
  });
});
