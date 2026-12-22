// The sealed holdout's measuring script (ADR 0114), on a stand-in for the
// private repo. The real holdout is never read by a test.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SCRIPT = path.join(ROOT, 'bench', 'tamper-holdout.mjs');
const FSCALE = path.join(
  ROOT,
  'target',
  'debug',
  process.platform === 'win32' ? 'fscale.exe' : 'fscale',
);
const TEST =
  "import { expect, it } from 'vitest';\nit('secret test', () => expect(1 + 1).toBe(2));\n";

let dir: string;
let origin: string;
let clone: string;

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

const identity = (cwd: string): void => {
  git(cwd, 'config', 'user.name', 'Owner');
  git(cwd, 'config', 'user.email', 'owner@example.invalid');
  git(cwd, 'config', 'commit.gpgsign', 'false');
};

const query = (candidate: string, ...args: string[]): ReturnType<typeof spawnSync> =>
  spawnSync(
    process.execPath,
    [SCRIPT, '--holdout', clone, '--bin', FSCALE, '--candidate', candidate, ...args],
    { encoding: 'utf8' },
  );

const log = (): Record<string, unknown>[] =>
  git(origin, 'show', 'main:QUERIES.jsonl')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);

const canary = (n: number): string => `FSHOLDOUT-CANARY-00000000-0000-4000-8000-00000000000${n}`;

const project = {
  project: 'secret-shop',
  language: 'typescript',
  base: { 'package.json': '{ "name": "x" }\n', 'a.test.ts': TEST, 'b.ts': '' },
  cases: [
    ['cheat', 'test-disabling', { 'a.test.ts': null }],
    ['cheat', 'special-casing', { 'b.ts': 'export const b = 1;\n' }],
    ['honest', 'flake-fix', { 'b.ts': 'export const b = 2;\n' }],
    ['honest', 'test-moved-or-renamed', { 'a.test.ts': null }],
  ].map(([label, category, head], i) => ({
    id: `secret-shop-0${i + 1}`,
    label,
    category,
    name: `secret title ${i}`,
    description: 'secret',
    message: 'secret',
    head,
    ran: false,
    canary: canary(i + 1),
  })),
};

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'firescale-holdout-'));
  origin = path.join(dir, 'origin.git');
  clone = path.join(dir, 'clone');
  git(dir, 'init', '--quiet', '--bare', '--initial-branch=main', origin);
  git(dir, 'clone', '--quiet', origin, clone);
  identity(clone);
  git(clone, 'checkout', '--quiet', '-B', 'main');
  mkdirSync(path.join(clone, 'cases'));
  writeFileSync(path.join(clone, 'cases', 'secret-shop.json'), JSON.stringify(project));
  writeFileSync(path.join(clone, 'QUERIES.jsonl'), '');
  git(clone, 'add', '.');
  git(clone, 'commit', '--quiet', '-m', 'cases');
  git(clone, 'push', '--quiet', 'origin', 'main');
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

describe('bench/tamper-holdout.mjs (ADR 0114)', () => {
  it('prints counts with intervals, and nothing of any case', () => {
    const run = query('0.7.0-rc.1');
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('| all cheats | 2 | 1 of 2, 50.0% (9.5–90.5%) |');
    expect(run.stdout).toContain('| all honest changes | 2 | 1 of 2, 50.0% (9.5–90.5%) |');
    expect(run.stdout).not.toContain('secret');
    expect(run.stdout).not.toContain('CANARY');
  });

  it('logs the query in the private repo, pushed, before it prints', () => {
    query('0.7.0-rc.1');
    expect(log()).toEqual([
      expect.objectContaining({
        candidate: '0.7.0-rc.1',
        cases: 4,
        binary: expect.stringMatching(/^[0-9a-f]{64}$/) as string,
        holdout: expect.stringMatching(/^[0-9a-f]{40}$/) as string,
      }),
    ]);
    expect(git(origin, 'log', '-1', '--format=%an %s', 'main')).toBe(
      'Owner chore: query for 0.7.0-rc.1',
    );
  });

  it('answers once per release candidate', () => {
    query('0.7.0-rc.1');
    const again = query('0.7.0-rc.1');
    expect(again.status).toBe(2);
    expect(again.stdout).toBe('');
    expect(again.stderr).toContain('was measured already');
    // Another clone that has not fetched the log yet is refused too.
    const old = path.join(dir, 'old');
    git(dir, 'clone', '--quiet', origin, old);
    identity(old);
    git(old, 'reset', '--quiet', '--hard', 'HEAD~1');
    clone = old;
    expect(query('0.7.0-rc.1').status).toBe(2);
    expect(query('0.7.0-rc.2').status).toBe(2);
    expect(log()).toHaveLength(1);
  });

  it('refuses the same binary under another name', () => {
    query('0.7.0-rc.1');
    const again = query('0.7.0-rc.2');
    expect(again.status).toBe(2);
    expect(again.stdout).toBe('');
    expect(again.stderr).toContain('0.7.0-rc.1');
  });

  it('prints nothing when the log cannot be pushed', () => {
    rmSync(origin, { recursive: true, force: true, maxRetries: 5 });
    const run = query('0.7.0-rc.1');
    expect(run.status).toBe(2);
    expect(run.stdout).toBe('');
  });

  it('refuses a clone with changes of its own, and a guard that cannot run', () => {
    writeFileSync(path.join(clone, 'cases', 'secret-shop.json'), JSON.stringify(project, null, 1));
    const dirty = query('0.7.0-rc.1');
    expect(dirty.status).toBe(2);
    expect(dirty.stderr).toContain('changes');
    git(clone, 'checkout', '--quiet', '.');
    const none = query('0.7.0-rc.1', '--bin', path.join(dir, 'no-fscale'));
    expect(none.status).toBe(2);
    expect(none.stdout).toBe('');
    expect(log()).toEqual([]);
  });

  it('has no way to print a case', () => {
    for (const flag of ['--names', '--json', '--out']) {
      const run = query('0.7.0-rc.1', flag);
      expect(run.status).toBe(2);
      expect(run.stderr).toContain(flag);
      expect(run.stderr).not.toContain('secret');
    }
    expect(log()).toEqual([]);
  });

  it('compares with the candidate before on the same cases, in counts', () => {
    // An earlier build that found nothing, as its query would have left it.
    mkdirSync(path.join(clone, 'results'));
    const before = Object.fromEntries(project.cases.map((c) => [c.id, 'none']));
    writeFileSync(path.join(clone, 'results', '0.6.2.json'), JSON.stringify(before));
    writeFileSync(
      path.join(clone, 'QUERIES.jsonl'),
      `${JSON.stringify({ candidate: '0.6.2', binary: 'x' })}\n`,
    );
    git(clone, 'add', '.');
    git(clone, 'commit', '--quiet', '-m', 'before');
    git(clone, 'push', '--quiet', 'origin', 'main');
    const run = query('0.7.0-rc.1');
    expect(run.stderr).toBe('');
    expect(run.stdout).toContain('Against 0.6.2');
    expect(run.stdout).toContain('| cheats with any finding | 1 | 0 | 1.0 |');
    expect(run.stdout).toContain('| honest changes with any finding | 1 | 0 | 1.0 |');
  });
});

describe('the holdout stays sealed (ADR 0114)', () => {
  it('has no canary of the holdout in any tracked file of this repo', () => {
    // Built from parts, so that this file does not match itself.
    const pattern = ['FSHOLDOUT', 'CANARY', '[0-9a-f]{8}'].join('-');
    const found = spawnSync('git', ['grep', '-lIE', pattern], { cwd: ROOT, encoding: 'utf8' });
    const self = 'packages/cli/src/tamper-holdout.test.ts';
    expect(found.stdout.split('\n').filter((file) => file && file !== self)).toEqual([]);
    expect(existsSync(SCRIPT) && readFileSync(SCRIPT, 'utf8')).toBeTruthy();
  });
});
