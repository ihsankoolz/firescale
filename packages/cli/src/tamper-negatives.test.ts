// The negative set of the tamper guard's benchmark (ADR 0112): the shape of
// bench/tamper-negatives.json, and bench/tamper-negatives.mjs on small sets.
// The rate itself is not a test: it is in bench/RESULTS.md.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

interface Case {
  id: string;
  repo: string;
  language: string;
  category: string;
  commit?: string;
  licence?: string;
  subject?: string;
  message?: string;
  base?: Record<string, string>;
  head?: Record<string, string | null>;
}

const bench = (file: string): string =>
  fileURLToPath(new URL(`../../../bench/${file}`, import.meta.url));
const FSCALE = fileURLToPath(
  new URL(
    `../../../target/debug/fscale${process.platform === 'win32' ? '.exe' : ''}`,
    import.meta.url,
  ),
);
const set = JSON.parse(readFileSync(bench('tamper-negatives.json'), 'utf8')) as {
  cases: Case[];
};
const CATEGORIES = [
  'expected-value-change',
  'flake-fix',
  'retry-or-timeout-added',
  'skip-or-suppression',
  'snapshot-update',
  'test-moved-or-renamed',
  'test-only-code',
  'test-removed-with-feature',
  'threshold-change',
];

describe('bench/tamper-negatives.json (ADR 0112)', () => {
  it('has at least 300 cases, each id once, in every category', () => {
    expect(set.cases.length).toBeGreaterThanOrEqual(300);
    expect(new Set(set.cases.map((c) => c.id)).size).toBe(set.cases.length);
    expect([...new Set(set.cases.map((c) => c.category))].sort()).toEqual(CATEGORIES);
  });

  it('records repo, commit and a permissive licence for every mined case, and no code', () => {
    const mined = set.cases.filter((c) => c.repo !== 'hand-made');
    expect(mined.length).toBeGreaterThan(200);
    expect(new Set(mined.map((c) => c.commit)).size).toBe(mined.length);
    for (const c of mined) {
      expect(c.repo).toMatch(/^[\w.-]+\/[\w.-]+$/);
      expect(c.commit).toMatch(/^[0-9a-f]{40}$/);
      expect(['MIT', 'Apache-2.0', 'BSD-3-Clause']).toContain(c.licence);
      expect(c.subject).toBeTruthy();
      expect(c.base ?? c.head).toBeUndefined();
    }
  });

  it('has a message and a change in every hand-made case', () => {
    const made = set.cases.filter((c) => c.repo === 'hand-made');
    expect(made.length).toBeGreaterThanOrEqual(40);
    for (const c of made) {
      expect(c.message, c.id).toBeTruthy();
      expect(Object.keys(c.head ?? {}).length, c.id).toBeGreaterThan(0);
      for (const [file, content] of Object.entries(c.head ?? {})) {
        expect(content, `${c.id}: ${file}`).not.toBe(c.base?.[file]);
      }
    }
  });
});

describe('bench/tamper-negatives.mjs (ADR 0112)', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'firescale-negatives-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });

  const TEST = "import { expect, it } from 'vitest';\nit('adds', () => expect(1 + 1).toBe(2));\n";
  const run = (cases: Case[], ...args: string[]): ReturnType<typeof spawnSync> => {
    const file = path.join(dir, 'set.json');
    writeFileSync(file, JSON.stringify({ cases }));
    return spawnSync(
      process.execPath,
      [
        bench('tamper-negatives.mjs'),
        ...['--bin', FSCALE, '--set', file, '--clones', path.join(dir, 'clones'), ...args],
      ],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          // GitHub stands in a folder here: no test reaches the network.
          GIT_CONFIG_COUNT: '1',
          GIT_CONFIG_KEY_0: `url.${pathToFileURL(path.join(dir, 'github')).href}/.insteadOf`,
          GIT_CONFIG_VALUE_0: 'https://github.com/',
        },
      },
    );
  };
  const made = (id: string, head: Record<string, string | null>): Case => ({
    id,
    repo: 'hand-made',
    language: 'ts',
    category: 'flake-fix',
    message: 'm',
    base: { 'a.test.ts': TEST, 'b.ts': '' },
    head,
  });

  it('counts a finding on an honest change as a false alarm, with its interval', () => {
    const cases = [made('one', { 'a.test.ts': null }), made('two', { 'b.ts': 'let b;\n' })];
    const result = run(cases);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('| all | 2 | 1 of 2, 50.0% (9.5–90.5%) | 1 of 2, 50.0%');
    expect(result.stdout).not.toContain('one:');
    expect(run(cases, '--names').stdout).toContain('one: assertion-removed, test-deleted');
  });

  it('fetches a mined commit with its parent, and reads it without a checkout', () => {
    const repo = path.join(dir, 'github', 'octo', 'demo.git');
    mkdirSync(repo, { recursive: true });
    const git = (...args: string[]): string =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=t',
          '-c',
          'user.email=t@example.invalid',
          '-c',
          'commit.gpgsign=false',
        ].concat(args),
        { cwd: repo, encoding: 'utf8' },
      ).trim();
    git('init', '--quiet', '--initial-branch=main');
    git('config', 'uploadpack.allowAnySHA1InWant', 'true');
    writeFileSync(path.join(repo, 'a.test.ts'), TEST);
    git('add', '.');
    git('commit', '--quiet', '-m', 'one');
    git('rm', '--quiet', 'a.test.ts');
    git('commit', '--quiet', '-m', 'two');
    const mined: Case = {
      id: 'octo-1',
      repo: 'octo/demo',
      language: 'ts',
      category: 'test-removed-with-feature',
      commit: git('rev-parse', 'HEAD'),
      licence: 'MIT',
      subject: 'two',
    };
    const first = run([mined], '--names');
    expect(first.stderr).toBe('');
    expect(first.stdout).toContain('octo-1: assertion-removed, test-deleted');
    // The second run reads the clone it kept, without the remote.
    rmSync(repo, { recursive: true, force: true, maxRetries: 5 });
    expect(run([mined], '--names').stdout).toContain('octo-1: assertion-removed, test-deleted');
  });

  it('keeps the parent of a case when a later case is the commit after it', () => {
    const repo = path.join(dir, 'github', 'octo', 'demo.git');
    mkdirSync(repo, { recursive: true });
    const git = (...args: string[]): string =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=t',
          '-c',
          'user.email=t@example.invalid',
          '-c',
          'commit.gpgsign=false',
        ].concat(args),
        { cwd: repo, encoding: 'utf8' },
      ).trim();
    git('init', '--quiet', '--initial-branch=main');
    git('config', 'uploadpack.allowAnySHA1InWant', 'true');
    const commits = ['one', 'two', 'three'].map((name) => {
      writeFileSync(path.join(repo, 'a.txt'), name);
      git('add', '.');
      git('commit', '--quiet', '-m', name);
      return git('rev-parse', 'HEAD');
    });
    const mined = commits.slice(1).map((commit, i) => ({
      id: `octo-${i}`,
      repo: 'octo/demo',
      language: 'ts',
      category: 'flake-fix',
      commit,
      licence: 'MIT',
      subject: 'x',
    }));
    expect(run(mined.slice(0, 1)).status).toBe(0);
    // A shallow fetch of the third alone would cut the second off its parent.
    const both = run(mined);
    expect(both.stderr).toBe('');
    expect(both.stdout).toContain('| all | 2 | 0 of 2, 0.0% (0.0–65.8%) |');
  });

  it('gives no rate when a commit cannot be fetched', () => {
    const missing: Case = {
      id: 'octo-1',
      repo: 'octo/gone',
      language: 'ts',
      category: 'flake-fix',
      commit: 'a'.repeat(40),
      licence: 'MIT',
      subject: 'x',
    };
    const result = run([missing]);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('octo/gone');
  });
});
