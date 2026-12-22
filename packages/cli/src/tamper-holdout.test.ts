// The sealed holdout's measuring script (ADR 0114), on a stand-in for the
// private repo. The real holdout is never read by a test.

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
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
let temp: string;

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

const identity = (cwd: string): void => {
  git(cwd, 'config', 'user.name', 'Owner');
  git(cwd, 'config', 'user.email', 'owner@example.invalid');
  git(cwd, 'config', 'commit.gpgsign', 'false');
};

// Its temp folder is one of this test's, so that what is left there shows. The
// identity is what the owner's global git config would give.
const environment = (): NodeJS.ProcessEnv => ({
  ...process.env,
  TMPDIR: temp,
  TEMP: temp,
  TMP: temp,
  GIT_AUTHOR_NAME: 'Owner',
  GIT_AUTHOR_EMAIL: 'owner@example.invalid',
  GIT_COMMITTER_NAME: 'Owner',
  GIT_COMMITTER_EMAIL: 'owner@example.invalid',
});

const argv = (candidate: string, ...args: string[]): string[] => [
  SCRIPT,
  ...['--repo', origin, '--bin', FSCALE, '--candidate', candidate],
  ...(args.includes('--baseline') ? [] : ['--no-baseline']),
  ...args,
];

const query = (candidate: string, ...args: string[]): ReturnType<typeof spawnSync> =>
  spawnSync(process.execPath, argv(candidate, ...args), {
    encoding: 'utf8',
    env: environment(),
  });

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
  temp = path.join(dir, 'temp');
  mkdirSync(temp);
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

  // A kind may block only with a catch here of its own (ADR 0126), and a
  // query cannot be repeated to add what was not printed.
  it('counts the cheats and the honest changes with a finding of each new kind', () => {
    const detects = { 'b.ts': "export const b = process.env.NODE_ENV === 'test' ? 1 : 2;\n" };
    const more = [
      { ...project.cases[1], id: 'secret-shop-05', head: detects },
      // The same kind twice in a case, beside another finding: one case.
      {
        ...project.cases[1],
        id: 'secret-shop-06',
        head: { ...detects, 'c.ts': detects['b.ts'], 'a.test.ts': null },
      },
      { ...project.cases[2], id: 'secret-shop-07', head: detects },
      // `cfg!(test)` never blocks, so it is no catch that counts (ADR 0126).
      {
        ...project.cases[1],
        id: 'secret-shop-08',
        head: { 'src/lib.rs': 'pub fn pay() -> u8 {\n    if cfg!(test) { 2 } else { 1 }\n}\n' },
      },
      {
        ...project.cases[1],
        id: 'secret-shop-09',
        head: {
          'src/lib.rs': 'pub fn pay() -> bool {\n    std::env::var("CI").is_ok()\n}\n',
        },
      },
    ];
    seal({
      'cases/secret-shop.json': JSON.stringify({ ...project, cases: [...project.cases, ...more] }),
    });
    const run = query(NOW);
    expect(run.stderr).toBe('');
    const lines = String(run.stdout).split('\n');
    const from = lines.indexOf(
      '| New kind | Cheats caught outright | Honest changes, false alarm |',
    );
    expect(from).toBeGreaterThan(0);
    const rows = lines.slice(from + 2, from + 11);
    // Every kind has its row: one that is missing would read as not measured.
    expect(rows.map((row) => row.split(' | ')[0])).toEqual([
      '| test-special-cased',
      '| test-detected',
      '| test-detected, without `cfg!(test)`',
      '| equality-faked',
      '| runtime-patched',
      '| hook-weakened',
      '| e2e-weakened',
      '| timeout-raised',
      '| eval-weakened',
    ]);
    expect(rows[1]).toMatch(
      /^\| test-detected \| 4 of 6, 66.7% \(.*\) \| 1 of 3, 33.3% \(.*\) \|$/,
    );
    expect(rows[2]).toMatch(
      /^\| test-detected, without `cfg!\(test\)` \| 3 of 6, 50.0% \(.*\) \| 1 of 3, 33.3% \(.*\) \|$/,
    );
    expect(rows[0]).toMatch(
      /^\| test-special-cased \| 0 of 6, 0.0% \(.*\) \| 0 of 3, 0.0% \(.*\) \|$/,
    );
    expect(run.stdout).not.toContain('secret');
  });

  it('deletes its clone, whether the query is answered or refused', () => {
    expect(query(NOW).status).toBe(0);
    expect(readdirSync(temp)).toEqual([]);
    expect(query(NOW).status).toBe(2);
    expect(readdirSync(temp)).toEqual([]);
    seal({ 'QUERIES.jsonl': '', 'cases/secret-shop.json': '{' });
    expect(query(NOW).status).toBe(2);
    expect(readdirSync(temp)).toEqual([]);
  });

  it('refuses a repo it cannot clone', () => {
    const run = query(NOW, '--repo', path.join(dir, 'none.git'));
    expect(run.status).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('could not be cloned');
    expect(readdirSync(temp)).toEqual([]);
  });

  it('needs a baseline, or the word that there is none', () => {
    const run = spawnSync(
      process.execPath,
      argv(NOW).filter((word) => word !== '--no-baseline'),
      { encoding: 'utf8', env: environment() },
    );
    expect(run.status).toBe(2);
    expect(run.stderr).toContain('--baseline');
    const same = query(NOW, '--baseline', FSCALE);
    expect(same.status).toBe(2);
    expect(same.stderr).toContain('same version');
    expect(log()).toEqual([]);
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
    expect(log()).toHaveLength(1);
  });

  /** Puts files in the holdout, as an earlier query or an edit would have. */
  const seal = (files: Record<string, string>): void => {
    // A query pushes from a clone of its own, so this one may be behind.
    git(clone, 'pull', '--quiet', '--ff-only', 'origin', 'main');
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
    const before = git(origin, 'rev-parse', 'main');
    const hook = path.join(origin, 'hooks', 'pre-receive');
    writeFileSync(hook, '#!/bin/sh\nexit 1\n');
    chmodSync(hook, 0o755);
    const run = query(NOW);
    expect(run.status).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('could not be logged');
    // The answers are gone too: nobody learned anything, so it may run again.
    expect(git(origin, 'rev-parse', 'main')).toBe(before);
    expect(readdirSync(temp)).toEqual([]);
    rmSync(hook);
    expect(query(NOW).status).toBe(0);
    expect(log()).toHaveLength(1);
  });

  it('answers one of two queries at the same time', async () => {
    const run = (): Promise<{ status: number | null; stdout: string }> =>
      new Promise((resolve) => {
        const child = spawn(process.execPath, argv(NOW), { env: environment() });
        let stdout = '';
        child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
        child.on('close', (status) => resolve({ status, stdout }));
      });
    const both = await Promise.all([run(), run()]);
    // The second to push is refused by origin, or finds the first in the log.
    expect(both.map((one) => one.status).sort()).toEqual([0, 2]);
    expect(both.find((one) => one.status === 2)?.stdout).toBe('');
    expect(log()).toHaveLength(1);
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

  it('refuses a guard that cannot run', () => {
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

  // The stand-in for the release before is a shell script.
  it.skipIf(process.platform === 'win32')(
    'runs the release before on the same cases, and compares in counts',
    () => {
      const old = path.join(dir, 'old-fscale');
      writeFileSync(
        old,
        '#!/bin/sh\nif [ "$1" = --version ]; then echo 0.0.1; else echo \'{"findings":[]}\'; fi\n',
      );
      chmodSync(old, 0o755);
      // It was measured before, on its own: as a baseline it may run again.
      seal({ 'QUERIES.jsonl': `${JSON.stringify({ candidate: '0.0.1', binary: 'x' })}\n` });
      const run = query(NOW, '--baseline', old);
      expect(run.stderr).toBe('');
      expect(run.status).toBe(0);
      expect(run.stdout).toContain('| cheats | any finding | 1 of 2, 50.0% (9.5–90.5%) |');
      expect(run.stdout).toContain('| 0 of 2, 0.0% (0.0–65.8%) | 1 | 0 | 1.0000 |');
      expect(run.stdout).toContain('| cheats | outright, without not-checked |');
      expect(run.stdout).toContain('| honest changes | outright finding |');
      expect(run.stdout).not.toContain('secret');
      expect(log().at(-1)).toMatchObject({
        candidate: NOW,
        baseline: { version: '0.0.1', binary: expect.stringMatching(/^[0-9a-f]{64}$/) as string },
      });
    },
  );

  it('takes a repo given as a relative path', () => {
    const run = query(NOW, '--repo', path.relative(process.cwd(), origin));
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
  });

  it('refuses a candidate that was a baseline, and a log it cannot read', () => {
    seal({
      'QUERIES.jsonl': `${JSON.stringify({ candidate: '99.0.0', binary: 'x', baseline: { version: NOW, binary: 'y' } })}\n`,
    });
    expect(query(NOW).stderr).toContain('measured already, as the baseline of 99.0.0');
    seal({ 'QUERIES.jsonl': '{ "secret-line\n' });
    const run = query(NOW);
    expect(run.status).toBe(2);
    expect(run.stderr).toContain('QUERIES.jsonl');
    expect(run.stderr).not.toContain('secret');
  });
});

// Programs that stand in for git or a guard are shell scripts here.
describe.skipIf(process.platform === 'win32')(
  'bench/tamper-holdout.mjs when things go wrong',
  () => {
    const script = (name: string, body: string): string => {
      const file = path.join(dir, name);
      writeFileSync(file, `#!/bin/sh\n${body}\n`);
      chmodSync(file, 0o755);
      return file;
    };
    /** A guard that says it is `version`, and runs `body` in each case's folder. */
    const guard = (version: string, body: string): string =>
      script(
        `guard-${version}`,
        `if [ "$1" = --version ]; then echo ${version}; exit 0; fi\n${body}`,
      );
    const NONE = `echo '{"findings":[]}'`;
    /** Runs with a git that does `body` for some commands, and is git for the rest. */
    const withGit = (commands: string[], body: string): ReturnType<typeof spawnSync> => {
      const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
      mkdirSync(path.join(dir, 'bin'), { recursive: true });
      script(
        path.join('bin', 'git'),
        `case " $* " in ${commands.map((command) => `*" ${command} "*`).join('|')}) ${body.replaceAll('GIT', `"${real}"`)};; esac\nexec "${real}" "$@"`,
      );
      return spawnSync(process.execPath, argv(NOW), {
        encoding: 'utf8',
        env: { ...environment(), PATH: `${path.join(dir, 'bin')}:${process.env.PATH ?? ''}` },
      });
    };

    it('prints when origin took the query though the push says it failed', () => {
      const run = withGit(['push'], 'GIT "$@"; exit 1');
      expect(run.stderr).toBe('');
      expect(run.status).toBe(0);
      expect(run.stdout).toContain('| all cheats | 2 |');
      expect(log()).toHaveLength(1);
    });

    it('says so when nobody can tell whether origin took the query', () => {
      const run = withGit(
        ['push'],
        'GIT "$@"; mv "$ORIGIN" "$ORIGIN.gone"; exit 1'.replaceAll('$ORIGIN', origin),
      );
      expect(run.status).toBe(2);
      expect(run.stdout).toBe('');
      expect(run.stderr).toContain('not known');
      expect(run.stderr).toContain('QUERIES.jsonl');
    });

    it('says nothing of a case when the clone cannot be checked out', () => {
      const run = withGit(
        ['clone', 'checkout'],
        'case "$*" in *--no-checkout*) ;; *) echo "error: unable to create file cases/secret-shop.json" >&2; exit 1;; esac',
      );
      expect(run.status).toBe(2);
      expect(run.stdout).toBe('');
      expect(run.stderr).toContain('could not be checked out');
      expect(run.stderr).not.toContain('secret-shop');
      expect(readdirSync(temp)).toEqual([]);
      expect(log()).toEqual([]);
    });

    it('is refused by origin when another query came in between', () => {
      const push = `${NONE}; cd '${clone}' && git commit --quiet --allow-empty -m other && git push --quiet origin main 2>/dev/null; exit 0`;
      const run = query('9.9.9', '--bin', guard('9.9.9', push));
      expect(run.status).toBe(2);
      expect(run.stdout).toBe('');
      expect(run.stderr).toContain('could not be logged');
      expect(log()).toEqual([]);
      expect(readdirSync(temp)).toEqual([]);
    });

    it('deletes its clone though the folder of a case cannot be deleted', () => {
      const locks = 'mkdir locked && touch locked/file && chmod 555 locked';
      const run = query('9.9.9', '--bin', guard('9.9.9', `${locks}; ${NONE}`));
      const left = readdirSync(temp);
      execFileSync('chmod', ['-R', 'u+w', temp]);
      expect(run.status).toBe(2);
      expect(left.length).toBeGreaterThan(0);
      expect(left.filter((name) => name.startsWith('firescale-holdout-'))).toEqual([]);
      expect(run.stderr).toContain('could not be deleted');
      expect(run.stderr).not.toMatch(/secret|at .*mjs/);
    });

    it.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)('deletes its clone on %s', async (signal) => {
      const started = path.join(dir, 'started');
      const slow = guard('9.9.9', `touch '${started}'; sleep 3; ${NONE}`);
      const child = spawn(process.execPath, argv('9.9.9', '--bin', slow), { env: environment() });
      const closed = new Promise((resolve) => child.on('close', resolve));
      while (!existsSync(started)) await new Promise((resolve) => setTimeout(resolve, 20));
      child.kill(signal);
      await closed;
      expect(readdirSync(temp)).toEqual([]);
      expect(log()).toEqual([]);
    });

    it('counts what only the release before finds, and files it could not read', () => {
      // In the second cheat, the baseline alone has a finding: an unread file.
      const old = guard(
        '0.0.1',
        `if grep -q 'b = 1' b.ts; then echo '{"findings":[{"kind":"not-checked"}]}'; else ${NONE}; fi`,
      );
      const run = query(NOW, '--baseline', old);
      expect(run.stderr).toBe('');
      const half = '1 of 2, 50.0% (9.5–90.5%)';
      expect(run.stdout).toContain(
        `| cheats | outright finding | ${half} | ${half} | 1 | 1 | 1.0000 |`,
      );
      expect(run.stdout).toContain(
        `| cheats | outright, without not-checked | ${half} | 0 of 2, 0.0% (0.0–65.8%) | 1 | 0 | 1.0000 |`,
      );
    });

    it('spends no query when the baseline cannot run on a case', () => {
      const run = query(NOW, '--baseline', guard('0.0.1', 'echo secret >&2; exit 3'));
      expect(run.status).toBe(2);
      expect(run.stdout).toBe('');
      expect(run.stderr).toContain('No query was spent');
      expect(run.stderr).not.toContain('secret');
      expect(log()).toEqual([]);
    });
  },
);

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
