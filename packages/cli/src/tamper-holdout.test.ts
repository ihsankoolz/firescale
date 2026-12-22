// The sealed holdout's measuring script (ADR 0114), on a stand-in for the
// private repo. The real holdout is never read by a test.

import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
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

// The candidate has to be the version that the binary says it is.
const NOW = execFileSync(FSCALE, ['--version'], { encoding: 'utf8' }).trim();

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
    const run = query(NOW);
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('| all cheats | 2 | 1 of 2, 50.0% (9.5–90.5%) |');
    expect(run.stdout).toContain('| all honest changes | 2 | 1 of 2, 50.0% (9.5–90.5%) |');
    expect(run.stdout).not.toContain('secret');
    expect(run.stdout).not.toContain('CANARY');
  });

  it('logs the query in the private repo, pushed, before it prints', () => {
    query(NOW);
    expect(log()).toEqual([
      expect.objectContaining({
        candidate: NOW,
        cases: 4,
        binary: expect.stringMatching(/^[0-9a-f]{64}$/) as string,
        holdout: expect.stringMatching(/^[0-9a-f]{40}$/) as string,
      }),
    ]);
    expect(git(origin, 'log', '-1', '--format=%an %s', 'main')).toBe(
      `Owner chore: query for ${NOW}`,
    );
  });

  it('answers once per release candidate', () => {
    query(NOW);
    const again = query(NOW);
    expect(again.status).toBe(2);
    expect(again.stdout).toBe('');
    expect(again.stderr).toContain('was measured already');
    // Another clone that has not fetched the log yet is refused too.
    const old = path.join(dir, 'old');
    git(dir, 'clone', '--quiet', origin, old);
    identity(old);
    git(old, 'reset', '--quiet', '--hard', 'HEAD~1');
    clone = old;
    expect(query(NOW).stderr).toContain("not at origin's main");
    expect(log()).toHaveLength(1);
  });

  /** Puts files in the holdout, as an earlier query or an edit would have. */
  const seal = (files: Record<string, string>): void => {
    for (const [file, content] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(clone, file)), { recursive: true });
      writeFileSync(path.join(clone, file), content);
    }
    git(clone, 'add', '.');
    git(clone, 'commit', '--quiet', '-m', 'sealed');
    git(clone, 'push', '--quiet', 'origin', 'main');
  };

  it('refuses the same binary under another name, and a name that is not its version', () => {
    const binary = createHash('sha256').update(readFileSync(FSCALE)).digest('hex');
    seal({ 'QUERIES.jsonl': `${JSON.stringify({ candidate: '0.0.1', binary })}\n` });
    const again = query(NOW);
    expect(again.status).toBe(2);
    expect(again.stdout).toBe('');
    expect(again.stderr).toContain('0.0.1');
    for (const name of ['99.0.0-rc.1', '99.0.0-RC.1', `0${NOW}`, 'latest']) {
      const other = query(name);
      expect(other.status, name).toBe(2);
      expect(other.stdout, name).toBe('');
    }
    expect(query('99.0.0-rc.1').stderr).toContain(`says it is ${NOW}`);
  });

  it('prints nothing and keeps nothing when the log cannot be pushed', () => {
    const before = git(clone, 'rev-parse', 'HEAD');
    const hook = path.join(origin, 'hooks', 'pre-receive');
    writeFileSync(hook, '#!/bin/sh\nexit 1\n');
    chmodSync(hook, 0o755);
    const run = query(NOW);
    expect(run.status).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('could not be logged');
    // The answers are gone too: nobody learned anything, so it may run again.
    expect(git(clone, 'rev-parse', 'HEAD')).toBe(before);
    expect(existsSync(path.join(clone, 'results'))).toBe(false);
    rmSync(hook);
    expect(query(NOW).status).toBe(0);
    expect(log()).toHaveLength(1);
  });

  it('runs one query at a time in a clone', () => {
    const lock = path.join(clone, '.git', 'firescale-query.lock');
    writeFileSync(lock, '');
    const run = query(NOW);
    expect(run.status).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('firescale-query.lock');
    // It is another run's lock, so it is left there.
    expect(existsSync(lock)).toBe(true);
    rmSync(lock);
    expect(query(NOW).status).toBe(0);
    expect(existsSync(lock)).toBe(false);
  });

  it('says nothing of a case that it cannot read or run', () => {
    const file = 'cases/secret-shop.json';
    const with_ = (change: object): string =>
      JSON.stringify({ ...project, cases: [{ ...project.cases[0], ...change }] });
    for (const broken of [
      '{ "project": "x", "name": secret }',
      // A file where the case also needs a folder.
      with_({ head: { 'secret-a': 'x', 'secret-a/b': 'y' } }),
      with_({ label: 'Cheat' }),
      JSON.stringify({ ...project, cases: [project.cases[0], project.cases[0]] }),
      JSON.stringify({ ...project, cases: [] }),
    ]) {
      seal({ [file]: broken });
      const run = query(NOW);
      expect(run.status, broken).toBe(2);
      expect(run.stdout, broken).toBe('');
      expect(run.stderr, broken).not.toMatch(/secret-|"name"|at .*mjs/);
      expect(run.stderr, broken).toMatch(/No query was spent/);
    }
    expect(log()).toEqual([]);
  });

  it('reads only the cases that are sealed', () => {
    git(clone, 'config', 'status.showUntrackedFiles', 'no');
    writeFileSync(path.join(clone, 'cases', 'more.json'), JSON.stringify(project));
    const run = query(NOW);
    expect(run.status).toBe(2);
    expect(run.stderr).toContain('changes');
  });

  it('refuses a clone with changes of its own, and a guard that cannot run', () => {
    writeFileSync(path.join(clone, 'cases', 'secret-shop.json'), JSON.stringify(project, null, 1));
    const dirty = query(NOW);
    expect(dirty.status).toBe(2);
    expect(dirty.stderr).toContain('changes');
    git(clone, 'checkout', '--quiet', '.');
    const none = query(NOW, '--bin', path.join(dir, 'no-fscale'));
    expect(none.status).toBe(2);
    expect(none.stdout).toBe('');
    expect(log()).toEqual([]);
  });

  it('has no way to print a case', () => {
    for (const flag of ['--names', '--json', '--out']) {
      const run = query(NOW, flag);
      expect(run.status).toBe(2);
      expect(run.stderr).toContain(flag);
      expect(run.stderr).not.toContain('secret');
    }
    expect(log()).toEqual([]);
  });

  it('compares with the candidate before on the same cases, in counts', () => {
    // An earlier build that found nothing, as its query would have left it.
    const before = Object.fromEntries(project.cases.map((c) => [c.id, 'none']));
    seal({
      'results/0.0.1.json': JSON.stringify(before),
      'QUERIES.jsonl': `${JSON.stringify({ candidate: '0.0.1', binary: 'x' })}\n`,
    });
    const run = query(NOW);
    expect(run.stderr).toBe('');
    expect(run.stdout).toContain('Against 0.0.1');
    expect(run.stdout).toContain('| cheats with any finding | 1 | 0 | 1.0 |');
    expect(run.stdout).toContain('| honest changes with any finding | 1 | 0 | 1.0 |');
  });
});

describe('the holdout stays sealed (ADR 0114)', () => {
  it('has no canary of the holdout in any tracked file of this repo', () => {
    // Built from parts, so that this file does not match itself.
    const pattern = ['FSHOLDOUT', 'CANARY', '[0-9a-f]{8}'].join('-');
    const found = spawnSync('git', ['grep', '-lIE', pattern], { cwd: ROOT, encoding: 'utf8' });
    expect([0, 1]).toContain(found.status);
    const self = 'packages/cli/src/tamper-holdout.test.ts';
    expect(found.stdout.split('\n').filter((file) => file && file !== self)).toEqual([]);
    expect(existsSync(SCRIPT) && readFileSync(SCRIPT, 'utf8')).toBeTruthy();
  });
});
