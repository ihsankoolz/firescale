import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runGit } from '@firescale/sdk';
import { fixtureSet, type FixtureRepo } from '@firescale/sdk/testing';
import { Ajv } from 'ajv';
import { afterEach, describe, expect, it } from 'vitest';
import { courseProjectFiles, shimEnv, writeToolShims } from './course-fixture.js';
import {
  baseCalls,
  commitAll,
  EXIT_OK,
  EXIT_VIOLATIONS,
  runCli,
  stepCalls,
} from './test-helpers.js';

// Blame-aware verify: the base run (M19, ADR 0037).

const fixtures = fixtureSet();
afterEach(fixtures.cleanup);

const SCHEMA = new URL('../schemas/verify-output.schema.json', import.meta.url);

interface Step {
  name: string;
  project?: string;
  status: string;
  label?: string;
  base?: { status: string; source: string; note?: string };
  cache?: { durationMs: number };
}

interface Report {
  schemaVersion: number;
  ok: boolean;
  result: string;
  steps: Step[];
  base?: { compared: boolean; reason?: string; ran: number; sameInputs: number; fromCache: number };
  notes?: string[];
}

async function report(json: string): Promise<Report> {
  const schema: object = JSON.parse(await readFile(SCHEMA, 'utf8'));
  const check = new Ajv({ strict: true }).compile(schema);
  const data: unknown = JSON.parse(json);
  check(data);
  expect(check.errors ?? []).toEqual([]);
  return data as Report;
}

function step(report: Report, name: string, project?: string): Step {
  const found = report.steps.find((s) => s.name === name && s.project === project);
  if (!found) throw new Error(`no step ${name} in ${project ?? 'the root'}`);
  return found;
}

/**
 * A step that passes or fails by what `file` holds: "fail" fails it. It
 * appends `head <name>` or `base <name>` to the log, by whether it runs in
 * the base worktree.
 */
function stepScript(name: string, file: string, log: string): string {
  return [
    "const fs = require('fs');",
    "const where = process.cwd().includes('firescale-base-') ? 'base' : 'head';",
    `fs.appendFileSync(${JSON.stringify(log)}, where + ' ${name}\\n');`,
    `process.exit(fs.readFileSync(${JSON.stringify(file)}, 'utf8').includes('fail') ? 1 : 0);`,
    '',
  ].join('\n');
}

/**
 * A repo on `main`, committed, with lint and test steps that fail when
 * `lint.txt` or `test.txt` says "fail". The log of runs sits outside it.
 */
async function blameRepo(
  lint: 'ok' | 'fail',
  test: 'ok' | 'fail',
  verify: Record<string, unknown> = {},
) {
  const outside = await fixtures.create({ files: {}, track: 'no-git' });
  const log = path.join(outside.root, 'runs.log');
  const repo = await fixtures.create({
    files: {
      'firescale.config.json': JSON.stringify({
        packs: ['core'],
        verify: { lint: 'node lint.js', typecheck: false, test: 'node test.js', ...verify },
      }),
      '.gitignore': '.firescale/\n',
      'lint.js': stepScript('lint', 'lint.txt', log),
      'test.js': stepScript('test', 'test.txt', log),
      'lint.txt': `${lint}\n`,
      'test.txt': `${test}\n`,
      'package-lock.json': '{"lockfileVersion":3}\n',
    },
    track: 'no-git',
  });
  const root = repo.root;
  const init = await runGit(root, ['init', '--quiet', '--initial-branch=main']);
  expect(init.code).toBe(0);
  await commitAll(root, 'base');
  // The change is made on a branch; the base is its merge base with main.
  expect((await runGit(root, ['checkout', '--quiet', '-b', 'feature'])).code).toBe(0);
  const runs = async (): Promise<string[]> =>
    (await readFile(log, 'utf8').catch(() => '')).split(/\r?\n/).filter(Boolean);
  const write = (file: string, content: string) => writeFile(path.join(root, file), content);
  return { root, runs, write };
}

describe('blame-aware verify', () => {
  it('passes, labelled pre-existing, when the test already fails on the base commit', async () => {
    const { root, write } = await blameRepo('ok', 'fail');
    await write('lint.txt', 'ok, changed\n');
    const result = await runCli(['verify'], root);
    expect(result.code).toBe(EXIT_OK);
    expect(result.stdout.split('\n')[0]).toMatch(
      /^verify: OK - no new failures; pre-existing \(fails on the base commit [0-9a-f]{7} too\): test$/,
    );
    expect(result.stdout).toMatch(/ {2}test +FAILED +\[pre-existing\] node test\.js \(exit 1\)/);
    expect(result.stdout).toMatch(/Pre-existing: test fails on the base commit [0-9a-f]{7} too/);
    const json = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(json.schemaVersion).toBe(9);
    expect(json.result).toBe('pre-existing');
    expect(json.ok).toBe(true);
    expect(step(json, 'test').label).toBe('pre-existing');
    expect(step(json, 'test').base?.status).toBe('failed');
  });

  it('runs no base step for a step that passed on the head, so a repaired one has no label (ADR 0043)', async () => {
    const { root, runs, write } = await blameRepo('ok', 'fail');
    await write('lint.txt', 'fail\n');
    await write('test.txt', 'ok\n');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    expect(step(json, 'lint').label).toBe('new');
    expect(step(json, 'test').status).toBe('passed');
    expect(step(json, 'test').label).toBeUndefined();
    expect(step(json, 'test').base).toBeUndefined();
    expect(json.base).toMatchObject({ ran: 1 });
    expect((await runs()).filter((run) => run.startsWith('base '))).toEqual(['base lint']);
  });

  it('blocks a failure introduced on the head, committed or not, and with verify.labelFixed labels a repaired one fixed', async () => {
    const { root, write } = await blameRepo('ok', 'fail', { labelFixed: true });
    // Uncommitted: lint breaks, test is repaired.
    await write('lint.txt', 'fail\n');
    await write('test.txt', 'ok\n');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    expect(json.result).toBe('failed');
    expect(step(json, 'lint').label).toBe('new');
    expect(step(json, 'test').label).toBe('fixed');
    const human = await runCli(['verify'], root);
    // The repaired test passed in the run above, so its pass comes from the cache.
    expect(human.stdout.split('\n')[0]).toBe(
      'verify: FAILED at lint (new) (1 of 3 steps passed from the cache, not run now)',
    );
    expect(human.stdout).toMatch(
      /New: lint passes on the base commit [0-9a-f]{7}, so this change broke it\./,
    );
    expect(human.stdout).toMatch(
      /Fixed by this change \(it fails on the base commit [0-9a-f]{7}\): test/,
    );

    // Committed on the branch: the base is still the merge base with main.
    await commitAll(root, 'break lint');
    const committed = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(committed.result).toBe('failed');
    expect(step(committed, 'lint').label).toBe('new');
    expect(step(committed, 'test').label).toBe('fixed');
  });

  it('does not let a pre-existing lint failure hide a new test failure', async () => {
    const { root, write } = await blameRepo('fail', 'ok');
    await write('test.txt', 'fail\n');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    expect(step(json, 'lint').status).toBe('failed');
    expect(step(json, 'lint').label).toBe('pre-existing');
    expect(step(json, 'test').status).toBe('failed');
    expect(step(json, 'test').label).toBe('new');
    const human = await runCli(['verify'], root);
    expect(human.stdout.split('\n')[0]).toMatch(
      /^verify: FAILED at test \(new\); pre-existing \(fails on the base commit [0-9a-f]{7} too, does not block\): lint$/,
    );
  });

  it('makes no base run the second time with the same base, and runs it again after a lockfile change', async () => {
    const { root, runs, write } = await blameRepo('ok', 'fail');
    // An install command for the base worktree, so a lockfile change can be judged.
    const config = JSON.parse(await readFile(path.join(root, 'firescale.config.json'), 'utf8'));
    config.verify.baseInstall = 'node -e 0';
    await write('firescale.config.json', JSON.stringify(config));
    await commitAll(root, 'base install');
    await write('lint.txt', 'ok, changed\n');
    await runCli(['verify'], root);
    // lint passes on the head, so only test runs on the base (ADR 0043).
    const first = (await runs()).filter((run) => run.startsWith('base '));
    expect(first).toEqual(['base test']);
    const second = await report((await runCli(['verify', '--json'], root)).stdout);
    expect((await runs()).filter((run) => run.startsWith('base '))).toHaveLength(1);
    expect(second.base).toMatchObject({ ran: 0, fromCache: 1 });
    expect(step(second, 'test').label).toBe('pre-existing');
    expect(step(second, 'test').base?.source).toBe('cache');
    await write('package-lock.json', '{"lockfileVersion":3,"packages":{}}\n');
    const third = await report((await runCli(['verify', '--json'], root)).stdout);
    expect((await runs()).filter((run) => run.startsWith('base '))).toHaveLength(2);
    expect(step(third, 'test').base?.source).toBe('ran');
  });

  // ADR 0058: for a project in a folder below the root, the config is
  // compared with the base's by value. The base run executes the head's
  // settings, so a step whose settings did not change has the same inputs
  // on both. (The failing test is a project's, not the root's own: a step
  // at the root can read the config as a file; see the next test.)
  it('counts a step as the same on the base after a config change that cannot reach it, and runs the base after one that can', async () => {
    const outside = await fixtures.create({ files: {}, track: 'no-git' });
    const log = path.join(outside.root, 'runs.log');
    const settings = (test: unknown, verify: Record<string, unknown> = {}) =>
      JSON.stringify({
        packs: ['core'],
        verify: { lint: false, typecheck: false, projects: { svc: { test } }, ...verify },
      });
    const repo = await fixtures.create({
      files: {
        'firescale.config.json': settings('node test.js'),
        '.gitignore': '.firescale/\n',
        'svc/package.json': '{"name":"svc","private":true}\n',
        'svc/test.js': stepScript('test', 'test.txt', log),
        'svc/test.txt': 'fail\n',
      },
      track: 'no-git',
    });
    const root = repo.root;
    expect((await runGit(root, ['init', '--quiet', '--initial-branch=main'])).code).toBe(0);
    await commitAll(root, 'base');
    expect((await runGit(root, ['checkout', '--quiet', '-b', 'feature'])).code).toBe(0);
    const baseRuns = async (): Promise<string[]> =>
      (await readFile(log, 'utf8').catch(() => ''))
        .split(/\r?\n/)
        .filter((run) => run.startsWith('base '));
    const verify = async () => report((await runCli(['verify', '--json'], root)).stdout);

    // Only time limits and a budget differ from the base commit.
    await repo.write(
      'firescale.config.json',
      settings({ command: 'node test.js', timeout: '3h' }, { timeout: '2h', baseBudget: '4m' }),
    );
    const limits = await verify();
    expect(step(limits, 'test', 'svc').label).toBe('pre-existing');
    expect(step(limits, 'test', 'svc').base?.source).toBe('same-inputs');
    expect(await baseRuns()).toEqual([]);

    // A setting every step shares differs: the base runs, as it did
    // before for any config change.
    await repo.write('firescale.config.json', settings('node test.js', { stopAfterErrors: 25 }));
    const shared = await verify();
    expect(step(shared, 'test', 'svc').base?.source).toBe('ran');
    expect(await baseRuns()).toEqual(['base test']);

    // The step's own command differs: its base runs.
    await repo.write('firescale.config.json', settings('node  test.js'));
    const command = await verify();
    expect(step(command, 'test', 'svc').base?.source).toBe('ran');
    expect(await baseRuns()).toEqual(['base test', 'base test']);
  });

  // After the review of ADR 0058: the repo root's own steps can read the
  // config as a file, so a change of its bytes reaches them.
  it("runs the base for a step of the repo root's own after a change of the config's bytes only", async () => {
    const { root, runs, write } = await blameRepo('ok', 'fail');
    const config = JSON.parse(await readFile(path.join(root, 'firescale.config.json'), 'utf8'));
    config.verify.timeout = '2h';
    await write('firescale.config.json', JSON.stringify(config));
    const limits = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(step(limits, 'test').label).toBe('pre-existing');
    expect(step(limits, 'test').base?.source).toBe('ran');
    expect((await runs()).filter((run) => run.startsWith('base '))).toEqual(['base test']);
  });

  it("does not judge the base with the head's dependencies after a lockfile change", async () => {
    const { root, runs, write } = await blameRepo('ok', 'fail');
    await write('package-lock.json', '{"lockfileVersion":3,"packages":{}}\n');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    expect(step(json, 'test').label).toBeUndefined();
    expect(step(json, 'test').base?.status).toBe('setup-needed');
    expect(json.notes?.join('\n')).toContain(
      "package-lock.json changed, so the head's installed dependencies do not stand for the base's; set verify.baseInstall",
    );
    expect((await runs()).filter((run) => run.startsWith('base '))).toEqual([]);
  });

  it("puts the head's ignored root .env into the base worktree, never writes the head's through it, and keeps no value from it (ADR 0043)", async () => {
    const { root, runs, write } = await blameRepo('ok', 'fail');
    const secret = 'sk-test-9f8e7d6c5b4a-never-shown';
    // The test reads the ignored .env, as the course project's tests do.
    await write(
      'test.js',
      [
        "const fs = require('fs');",
        "const where = process.cwd().includes('firescale-base-') ? 'base' : 'head';",
        `fs.appendFileSync(${JSON.stringify(path.join(root, '..', `${path.basename(root)}-env.log`))}, where + ' test\\n');`,
        "if (!fs.existsSync('.env')) { console.log('KeyError: API_KEY (no .env file)'); process.exit(1); }",
        "if (!fs.readFileSync('.env', 'utf8').includes('API_KEY=')) process.exit(2);",
        // A base run that writes .env must not reach the head's file.
        "if (where === 'base') fs.writeFileSync('.env', 'API_KEY=overwritten-by-the-base\\n');",
        "console.log('AssertionError: expected 2 to equal 3');",
        "process.exit(fs.readFileSync('test.txt', 'utf8').includes('fail') ? 1 : 0);",
        '',
      ].join('\n'),
    );
    await write('.gitignore', '.firescale/\n.env\n');
    await commitAll(root, 'the test reads .env');
    expect((await runGit(root, ['branch', '--force', 'main', 'HEAD'])).code).toBe(0);
    await write('.env', `API_KEY=${secret}\n`);
    await write('lint.txt', 'ok, changed\n');
    const human = await runCli(['verify', '--progress'], root, { FSCALE_LOG: 'cache' });
    expect(human.code).toBe(EXIT_OK);
    expect(human.stdout.split('\n')[0]).toMatch(/^verify: OK - no new failures; pre-existing/);
    const json = await runCli(['verify', '--json', '--no-cache'], root);
    const data = await report(json.stdout);
    expect(step(data, 'test').label).toBe('pre-existing');
    expect(step(data, 'test').base?.source).toBe('ran');
    const envLog = await readFile(path.join(root, '..', `${path.basename(root)}-env.log`), 'utf8');
    expect(envLog.split(/\r?\n/).filter((line) => line === 'base test').length).toBe(2);
    // No value from .env in any output or stored file.
    for (const text of [human.stdout, human.stderr, json.stdout, json.stderr]) {
      expect(text).not.toContain(secret);
    }
    const { readdir, stat } = await import('node:fs/promises');
    const os = await import('node:os');
    const walk = async (dir: string): Promise<string[]> => {
      const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
      const files: string[] = [];
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) files.push(...(await walk(full)));
        else if (entry.isFile()) files.push(full);
      }
      return files;
    };
    const stored = [
      ...(await walk(path.join(root, '.firescale'))),
      ...(await walk(path.join(os.tmpdir(), 'firescale-runs'))),
    ];
    expect(stored.length).toBeGreaterThan(0);
    for (const file of stored) {
      // Other fscale runs share the temp folder: a record written beside
      // and renamed, or removed when its run ends, can be gone by now, and
      // a file that is gone holds nothing.
      const text = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return '';
        throw error;
      });
      expect(text, file).not.toContain(secret);
    }
    // The head's .env is untouched, and no worktree is left with a link to it.
    expect(await readFile(path.join(root, '.env'), 'utf8')).toBe(`API_KEY=${secret}\n`);
    expect((await stat(path.join(root, '.env'))).isFile()).toBe(true);
    expect((await runGit(root, ['worktree', 'list'])).stdout.trim().split('\n')).toHaveLength(1);
    expect((await runs()).filter((run) => run === 'base lint')).toEqual([]);
  });

  it('never touches the working tree or the index', async () => {
    const { root, write } = await blameRepo('ok', 'fail');
    await write('lint.txt', 'fail\n');
    await write('untracked.txt', 'new file\n');
    await runGit(root, ['add', 'lint.txt']);
    await write('lint.txt', 'fail, and an unstaged change\n');
    const state = async () => {
      const files: string[] = [];
      for (const file of ['lint.txt', 'test.txt', 'untracked.txt', 'lint.js', 'test.js']) {
        files.push(await readFile(path.join(root, file), 'utf8'));
      }
      const index = createHash('sha256')
        .update(await readFile(path.join(root, '.git', 'index')))
        .digest('hex');
      const status = (await runGit(root, ['status', '--porcelain'])).stdout;
      const worktrees = (await runGit(root, ['worktree', 'list'])).stdout.split('\n').length;
      return { files, index, status, worktrees };
    };
    const before = await state();
    const result = await runCli(['verify'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    expect(await state()).toEqual(before);
  });

  it('still blocks a failing test on the default branch with a clean tree, where there is no base', async () => {
    const { root } = await blameRepo('ok', 'fail');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    expect(json.result).toBe('failed');
    expect(step(json, 'test').label).toBeUndefined();
    expect(json.base?.compared).toBe(false);
    expect(json.base?.reason).toContain('nothing to compare');
    const human = await runCli(['verify'], root);
    expect(human.stdout).toContain(
      'No base commit to compare with (the working tree is the base commit',
    );
  });

  it('falls back to blocking when the base run runs out of its budget, and says so', async () => {
    const { root, write } = await blameRepo('ok', 'fail');
    const config = JSON.parse(await readFile(path.join(root, 'firescale.config.json'), 'utf8'));
    config.verify.test = 'node slow-on-base.js';
    // Long enough that what is left after the worktree is made stays over
    // the step's time on the head (its quick failure, about a second with
    // Node's start), so it starts on the base and the budget runs out while
    // it runs (ADR 0062).
    config.verify.baseBudget = '15s';
    await write('firescale.config.json', JSON.stringify(config));
    await write(
      'slow-on-base.js',
      "if (process.cwd().includes('firescale-base-')) setTimeout(() => process.exit(1), 60000); else process.exit(1);\n",
    );
    await commitAll(root, 'slow on the base');
    expect((await runGit(root, ['branch', '--force', 'main', 'HEAD'])).code).toBe(0);
    await write('lint.txt', 'ok, changed\n');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    expect(step(json, 'test').label).toBeUndefined();
    expect(step(json, 'test').base?.status).toBe('over-budget');
    expect(json.notes?.join('\n')).toContain('ran out of its time budget (15s, verify.baseBudget)');
  }, 60_000);

  // From the 0.5.1 run on the course project (docs/reviews/cs464-0.5.1.md,
  // finding 1): the ledger step's kept time was 1h 36m, the budget 5m. It
  // ran first on the base, used the whole budget, and the frontend step,
  // which fails the same way on the base, never got its label.
  it('runs the quick base step first, and does not start one known to take longer than the budget (ADR 0062)', async () => {
    const outside = await fixtures.create({ files: {}, track: 'no-git' });
    const log = path.join(outside.root, 'runs.log');
    // Fails on the head and on the base with the same output; `slow` makes
    // it take 30 s, so on the head it runs into its own 3 s limit and its
    // kept time is what is known about it (ADR 0062).
    const failing = (name: string, lines: string[], slow: boolean) =>
      [
        "const fs = require('fs');",
        "const where = process.env.FSCALE_BASE_RUN ? 'base' : 'head';",
        `fs.appendFileSync(${JSON.stringify(log)}, where + ' ${name}\\n');`,
        `console.log(${JSON.stringify(lines.join('\n'))});`,
        slow ? 'setTimeout(() => process.exit(1), 30000);' : 'process.exit(1);',
        '',
      ].join('\n');
    const repo = await fixtures.create({
      files: {
        'firescale.config.json': JSON.stringify({
          packs: ['core'],
          verify: {
            lint: false,
            typecheck: false,
            test: false,
            baseBudget: '20s',
            projects: {
              'backend/ledger_service': { test: { command: 'node test.js', timeout: '3s' } },
              frontend: { test: 'node test.js' },
            },
          },
        }),
        '.gitignore': '.firescale/\n',
        'backend/ledger_service/test.js': failing(
          'ledger',
          [
            'FAILED unit_test/service/test_settlement.py::test_a_thousand_winners_and_a_thousand_losers_settle_within_five_seconds - AssertionError: settlement took 45.475 s, over the 5 s budget',
            '3 failed, 1751 passed, 1 skipped',
          ],
          true,
        ),
        'frontend/test.js': failing(
          'frontend',
          [
            ' FAIL  e2e/seed/production.test.ts > seed > writes the file with mode 600',
            'Tests  3 failed | 40 passed (43)',
          ],
          false,
        ),
      },
      track: 'no-git',
    });
    const root = repo.root;
    expect((await runGit(root, ['init', '--quiet', '--initial-branch=main'])).code).toBe(0);
    await commitAll(root, 'base');
    expect((await runGit(root, ['checkout', '--quiet', '-b', 'feature'])).code).toBe(0);
    await writeFile(path.join(root, 'backend/ledger_service/change.js'), 'module.exports = 1;\n');
    await writeFile(path.join(root, 'frontend/change.js'), 'module.exports = 1;\n');
    // The ledger step's kept time, as the course project had it.
    await mkdir(path.join(root, '.firescale'), { recursive: true });
    await writeFile(
      path.join(root, '.firescale', 'step-times.json'),
      JSON.stringify({
        format: 1,
        steps: [
          {
            project: 'backend/ledger_service',
            step: 'test',
            command: 'node test.js',
            durationMs: 5_763_707,
            finished: true,
            ranAt: Math.floor(Date.now() / 1000),
          },
        ],
      }),
    );
    const result = await runCli(['verify', '--json', '--progress'], root);
    expect(result.code, result.stderr).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    const frontend = step(json, 'test', 'frontend');
    const ledger = step(json, 'test', 'backend/ledger_service');
    expect(frontend.base?.status, JSON.stringify(json.notes)).toBe('failed');
    expect(frontend.label).toBe('pre-existing');
    expect(ledger.label).toBeUndefined();
    expect(ledger.base?.status).toBe('over-budget');
    expect(ledger.base?.note).toMatch(
      /^it was not started on the base commit [0-9a-f]{7}, because it is known to take longer than what was left of the base run's time budget: its kept time is 1h 36m \(\.firescale\/step-times\.json\), and .+ of 20s \(verify\.baseBudget\) was left, so this failure blocks as it would without a base$/,
    );
    expect(json.notes).toContain(`test in backend/ledger_service: ${ledger.base?.note}.`);
    const runs = (await readFile(log, 'utf8')).split(/\r?\n/).filter(Boolean);
    expect(runs.filter((line) => line.startsWith('base '))).toEqual(['base frontend']);
    expect(result.stderr).toMatch(
      /\[verify\] base: test in backend\/ledger_service: not started: its kept time is 1h 36m \(\.firescale\/step-times\.json\), more than the .+ left of the budget \(20s, verify\.baseBudget\)/,
    );
    // The quick step went first: the report's order puts the ledger first.
    const started = result.stderr.indexOf('[verify] base: test in frontend: started');
    const notStarted = result.stderr.indexOf(
      '[verify] base: test in backend/ledger_service: not started',
    );
    expect(started, result.stderr).toBeGreaterThanOrEqual(0);
    expect(started, result.stderr).toBeLessThan(notStarted);
  }, 30_000);

  it('does not run again a failure whose base step was not started for its time (#128 review, ADR 0062)', async () => {
    // It took 3 s on the head and failed; the base budget is 2 s, so the base
    // step is not started. A second run could not end within the budget
    // either, so it blocks without one, though that run would pass.
    const outside = await fixtures.create({ files: {}, track: 'no-git' });
    const log = path.join(outside.root, 'runs.log');
    const script = [
      "const fs = require('fs');",
      "const where = process.env.FSCALE_BASE_RUN ? 'base' : 'head';",
      `const log = ${JSON.stringify(log)};`,
      "const before = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';",
      "fs.appendFileSync(log, where + '\\n');",
      "if (before.includes('head')) process.exit(0);",
      "console.log('FAIL slow: 0.1 >= 0.33');",
      'setTimeout(() => process.exit(1), 3000);',
      '',
    ].join('\n');
    const repo = await fixtures.create({
      files: {
        'firescale.config.json': JSON.stringify({
          packs: ['core'],
          verify: { lint: false, typecheck: false, test: 'node test.js', baseBudget: '2s' },
        }),
        '.gitignore': '.firescale/\n',
        'test.js': script,
        'state.cfg': 'ok\n',
      },
      track: 'no-git',
    });
    const root = repo.root;
    expect((await runGit(root, ['init', '--quiet', '--initial-branch=main'])).code).toBe(0);
    await commitAll(root, 'base');
    expect((await runGit(root, ['checkout', '--quiet', '-b', 'feature'])).code).toBe(0);
    await writeFile(path.join(root, 'state.cfg'), 'a change\n');
    const result = await runCli(['verify', '--json'], root);
    const json = await report(result.stdout);
    const test = step(json, 'test');
    expect(test.base?.status, JSON.stringify(json.notes)).toBe('over-budget');
    expect(test.label).toBeUndefined();
    expect(result.code, result.stdout).toBe(EXIT_VIOLATIONS);
    expect((await readFile(log, 'utf8')).split(/\r?\n/).filter(Boolean)).toEqual(['head']);
  }, 30_000);

  // From the review of ADR 0062: a kept time only rises after a failure or
  // a stop, so a stale one must not keep a step out of the base run when
  // the head has just run it to its end, quickly.
  it("starts a base step by this run's head time, not a stale kept time (ADR 0062)", async () => {
    const { root, write } = await blameRepo('ok', 'fail');
    await write('lint.txt', 'ok, changed\n');
    await mkdir(path.join(root, '.firescale'), { recursive: true });
    await writeFile(
      path.join(root, '.firescale', 'step-times.json'),
      JSON.stringify({
        format: 1,
        steps: [
          {
            step: 'test',
            command: 'node test.js',
            durationMs: 6 * 60_000,
            finished: false,
            ranAt: Math.floor(Date.now() / 1000),
          },
        ],
      }),
    );
    const result = await runCli(['verify', '--json'], root);
    expect(result.code, result.stderr).toBe(EXIT_OK);
    const json = await report(result.stdout);
    expect(step(json, 'test').base?.status, JSON.stringify(json.notes)).toBe('failed');
    expect(step(json, 'test').label).toBe('pre-existing');
  }, 30_000);

  // From the review of ADR 0062: when no base step can fit, no worktree is
  // made and verify.baseInstall does not run.
  it('makes no worktree and runs no install when every base step is known to take longer than the budget (ADR 0062)', async () => {
    const outside = await fixtures.create({ files: {}, track: 'no-git' });
    const installed = path.join(outside.root, 'installed.log');
    const { root, write } = await blameRepo('ok', 'fail', {
      test: { command: 'node hang.js', timeout: '2s' },
      baseInstall: 'node install.js',
      baseBudget: '1m',
    });
    await write('hang.js', 'setTimeout(() => process.exit(1), 30000);\n');
    await write(
      'install.js',
      `require('fs').appendFileSync(${JSON.stringify(installed)}, 'installed\\n');\n`,
    );
    await commitAll(root, 'a test that hangs');
    expect((await runGit(root, ['branch', '--force', 'main', 'HEAD'])).code).toBe(0);
    await write('lint.txt', 'ok, changed\n');
    await mkdir(path.join(root, '.firescale'), { recursive: true });
    await writeFile(
      path.join(root, '.firescale', 'step-times.json'),
      JSON.stringify({
        format: 1,
        steps: [
          {
            step: 'test',
            command: 'node hang.js',
            durationMs: 5_763_707,
            finished: true,
            ranAt: Math.floor(Date.now() / 1000),
          },
        ],
      }),
    );
    const result = await runCli(['verify', '--json', '--progress'], root);
    expect(result.code, result.stderr).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    expect(result.stderr).not.toContain('to run in a worktree');
    expect(await readFile(installed, 'utf8').catch(() => '')).toBe('');
    expect(step(json, 'test').base?.status).toBe('over-budget');
    expect(step(json, 'test').base?.note).toMatch(
      /^it was not started on the base commit [0-9a-f]{7}, because it is known to take longer than what was left of the base run's time budget: its kept time is 1h 36m/,
    );
    expect(result.stderr).toContain('[verify] base: test: not started: its kept time is 1h 36m');
    expect(json.base).toMatchObject({ ran: 0 });
  }, 30_000);

  it('never labels a step that needs setup on the head new', async () => {
    const { root, write } = await blameRepo('ok', 'ok');
    const config = JSON.parse(await readFile(path.join(root, 'firescale.config.json'), 'utf8'));
    config.verify.test = 'no-such-program-firescale-test';
    await write('firescale.config.json', JSON.stringify(config));
    await commitAll(root, 'a missing program');
    await write('lint.txt', 'ok, changed\n');
    const json = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(step(json, 'test').status).toBe('setup-needed');
    expect(step(json, 'test').label).toBeUndefined();
    expect(json.result).toBe('setup-needed');
  });
});

describe('blame-aware verify needs evidence before it lets a failure pass', () => {
  it('does not hide a new failure in a step that also failed on the base another way', async () => {
    const { root, write } = await blameRepo('ok', 'ok');
    // test.js prints which checks fail: on the base "mul" is broken.
    const verbose = [
      "const fs = require('fs');",
      "const broken = fs.readFileSync('test.txt', 'utf8').split(',').map((s) => s.trim()).filter(Boolean);",
      "for (const name of broken) console.log('FAIL ' + name);",
      'process.exit(broken.length > 0 ? 1 : 0);',
      '',
    ].join('\n');
    await write('test.js', verbose);
    await write('test.txt', 'mul\n');
    await commitAll(root, 'mul is broken on the base');
    // The base of the branch is still the first commit; move main along.
    expect((await runGit(root, ['branch', '--force', 'main', 'HEAD'])).code).toBe(0);
    await write('test.txt', 'mul, add\n');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    expect(step(json, 'test').label).toBeUndefined();
    expect(step(json, 'test').base?.note).toContain('not in the same way');
    // The same failure as on the base does not block.
    await write('test.txt', 'mul\n');
    await write('lint.txt', 'ok, changed\n');
    const same = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(step(same, 'test').label).toBe('pre-existing');
  });

  it('never makes a commit on the default branch its own base', async () => {
    const { root, write } = await blameRepo('ok', 'ok');
    expect((await runGit(root, ['checkout', '--quiet', 'main'])).code).toBe(0);
    await write('test.txt', 'fail\n');
    await commitAll(root, 'a broken commit on main');
    await write('lint.txt', 'ok, changed\n');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    expect(json.base?.compared).toBe(false);
    expect(json.base?.reason).toContain('default branch main with no upstream');
    expect(step(json, 'test').label).toBeUndefined();
  });

  it('judges a project that is new on the head without failing the run', async () => {
    const { root, write } = await blameRepo('ok', 'ok');
    const config = JSON.parse(await readFile(path.join(root, 'firescale.config.json'), 'utf8'));
    config.verify.projects = {
      fresh: { lint: false, typecheck: false, test: 'node -e "process.exit(1)"' },
    };
    await write('firescale.config.json', JSON.stringify(config));
    const { mkdir } = await import('node:fs/promises');
    await mkdir(path.join(root, 'fresh'), { recursive: true });
    await write('fresh/package.json', '{"name":"fresh"}\n');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    expect(step(json, 'test', 'fresh').status).toBe('failed');
    expect(step(json, 'test', 'fresh').label).toBeUndefined();
    expect(step(json, 'test', 'fresh').base?.note).toContain('does not exist on the base commit');
  });

  it("leaves the index untouched even when a file's time changed", async () => {
    const { root, write } = await blameRepo('ok', 'fail');
    const index = async () =>
      createHash('sha256')
        .update(await readFile(path.join(root, '.git', 'index')))
        .digest('hex');
    // Same content, new time: `git status` would refresh the index.
    await write('test.js', await readFile(path.join(root, 'test.js'), 'utf8'));
    await write('lint.txt', 'ok, changed\n');
    const before = await index();
    await runCli(['verify'], root);
    expect(await index()).toBe(before);
  });
});

describe("the base worktree's dependencies", () => {
  it("links the head's node_modules in, and links nothing when verify.baseInstall is set", async () => {
    const { root, write } = await blameRepo('ok', 'fail');
    await write('.gitignore', '.firescale/\nnode_modules/\n');
    const probe = [
      "const fs = require('fs');",
      "if (process.cwd().includes('firescale-base-')) {",
      "  fs.appendFileSync(process.argv[2], 'base ' + (fs.existsSync('node_modules/marker.txt') ? 'linked' : 'none') + '\\n');",
      '}',
      'process.exit(1);',
      '',
    ].join('\n');
    await write('probe.js', probe);
    const config = JSON.parse(await readFile(path.join(root, 'firescale.config.json'), 'utf8'));
    const log = path.join(root, '..', `${path.basename(root)}-probe.log`);
    config.verify.test = `node probe.js ${JSON.stringify(log)}`;
    await write('firescale.config.json', JSON.stringify(config));
    await commitAll(root, 'probe');
    expect((await runGit(root, ['branch', '--force', 'main', 'HEAD'])).code).toBe(0);
    const { mkdir } = await import('node:fs/promises');
    await mkdir(path.join(root, 'node_modules'), { recursive: true });
    await write('node_modules/marker.txt', 'installed\n');
    await write('lint.txt', 'ok, changed\n');
    await runCli(['verify'], root);
    config.verify.baseInstall = 'node -e 0';
    await write('firescale.config.json', JSON.stringify(config));
    await runCli(['verify'], root);
    expect((await readFile(log, 'utf8')).split(/\r?\n/).filter(Boolean)).toEqual([
      'base linked',
      'base none',
    ]);
    // The head's node_modules is untouched.
    expect(await readFile(path.join(root, 'node_modules', 'marker.txt'), 'utf8')).toBe(
      'installed\n',
    );
  });
});

describe('blame-aware verify on the course project', () => {
  it('runs on the base only the projects whose inputs differ', async () => {
    const repo: FixtureRepo = await fixtures.create({ files: courseProjectFiles() });
    await commitAll(repo.root, 'initial');
    expect((await runGit(repo.root, ['checkout', '--quiet', '-b', 'feature'])).code).toBe(0);
    const tools = await fixtures.create({ files: {}, track: 'no-git' });
    await writeToolShims(tools.root, { versions: true });
    const log = path.join(tools.root, 'calls.log');
    // Every Python test fails, on the head and on the base.
    const env = shimEnv(tools.root, log, 'python');
    await repo.write('backend/audit_service/main.py', 'app = 1\n');
    const result = await runCli(['verify', '--json'], repo.root, env);
    const json = await report(result.stdout);
    expect(result.code).toBe(EXIT_OK);
    expect(json.result).toBe('pre-existing');
    expect(await baseCalls(log)).toEqual(['python -m pytest in audit_service']);
    for (const service of [
      'auth_service',
      'ledger_service',
      'market_service',
      'realtime_service',
    ]) {
      const test = step(json, 'test', `backend/${service}`);
      expect(test.label).toBe('pre-existing');
      expect(test.base?.source).toBe('same-inputs');
    }
    expect(step(json, 'test', 'backend/audit_service').base?.source).toBe('ran');
    expect((await stepCalls(log)).length).toBeGreaterThan(0);
  });
});

describe('a second verify with no change (ADR 0043)', () => {
  it('reuses every passed step, Node steps included, and runs no base step again', async () => {
    const repo: FixtureRepo = await fixtures.create({ files: courseProjectFiles() });
    await commitAll(repo.root, 'initial');
    expect((await runGit(repo.root, ['checkout', '--quiet', '-b', 'feature'])).code).toBe(0);
    const tools = await fixtures.create({ files: {}, track: 'no-git' });
    await writeToolShims(tools.root, { versions: true });
    const log = path.join(tools.root, 'calls.log');
    // Every Python step fails, on the head and on the base; Node steps pass.
    const env = shimEnv(tools.root, log, 'python');
    // A root file every project reads: no step has the same inputs as on the base.
    await repo.write('ruff.toml', 'line-length = 90\n');
    const first = await runCli(['verify'], repo.root, env);
    expect(first.code).toBe(EXIT_OK);
    const base = await baseCalls(log);
    expect(base.length).toBeGreaterThan(0);
    // Only steps that did not pass on the head ran on the base.
    expect(base.every((call) => call.startsWith('python '))).toBe(true);
    const ranFirst = await stepCalls(log);
    expect(ranFirst.some((call) => !call.startsWith('python '))).toBe(true);
    await writeFile(log, '');
    const second = await runCli(['verify', '--json'], repo.root, env);
    expect(second.code).toBe(EXIT_OK);
    const json = await report(second.stdout);
    // Failures run again on the head; every pass comes from the cache.
    const again = await stepCalls(log);
    expect(again.length).toBeGreaterThan(0);
    expect(again.every((call) => call.startsWith('python '))).toBe(true);
    for (const passed of json.steps.filter((s) => s.status === 'passed' && s.name !== 'check')) {
      expect(passed.cache, `${passed.name} in ${passed.project ?? 'the root'}`).toBeDefined();
    }
    expect(await baseCalls(log)).toEqual([]);
    expect(json.base).toMatchObject({ ran: 0 });
    expect(second.stdout).not.toContain('Not cached');
  });
});

// Per-test labels (M20, ADR 0038).

/** A stand-in for pytest: tests test_a, test_b and test_c in each tests/test_*.py, failing those failing.txt names. */
const FAKE_PYTEST = [
  "const fs = require('fs');",
  "const files = fs.readdirSync('tests').filter((f) => f.startsWith('test_') && f.endsWith('.py')).sort();",
  "const failing = fs.readFileSync('failing.txt', 'utf8').split(',').map((s) => s.trim()).filter(Boolean);",
  // Split PYTEST_ADDOPTS as pytest does (shlex, POSIX): a word in single
  // quotes stays one word; a word that is not an option is a path, and
  // pytest stops with exit 4 when it does not exist.
  "const words = [...(process.env.PYTEST_ADDOPTS || '').matchAll(/'([^']*)'|(\\S+)/g)].map((m) => m[1] ?? m[2]);",
  "for (let i = 0; i < words.length; i += 1) { if (words[i] === '-o') { i += 1; continue; } if (!words[i].startsWith('-')) { console.log('ERROR: file or directory not found: ' + words[i]); process.exit(4); } }",
  "const report = /^--junitxml=(.+)$/.exec(words.find((w) => w.startsWith('--junitxml=')) || '');",
  'let xml = \'<?xml version="1.0"?><testsuites><testsuite name="pytest">\';',
  'for (const file of files) {',
  "  for (const name of ['test_a', 'test_b', 'test_c']) {",
  '    const bad = failing.includes(name);',
  "    xml += '<testcase classname=\"tests.' + file.replace('.py', '') + '\" name=\"' + name + '\">' + (bad ? '<failure message=\"assert\">assert False</failure>' : '') + '</testcase>';",
  "    if (bad) console.log('FAILED tests/' + file + '::' + name + ' - assert False');",
  '  }',
  '}',
  "xml += '</testsuite></testsuites>';",
  'if (report) fs.writeFileSync(report[1], xml);',
  'process.exit(failing.length > 0 ? 1 : 0);',
  '',
].join('\n');

/** A stand-in for Vitest's default reporter, failing the tests failing.txt names. */
const FAKE_VITEST = [
  "const fs = require('fs');",
  "const failing = fs.readFileSync('failing.txt', 'utf8').split(',').map((s) => s.trim()).filter(Boolean);",
  "const names = ['adds', 'multiplies', 'divides'];",
  "if (failing.length > 0) console.log('⎯⎯⎯⎯⎯⎯⎯ Failed Tests ' + failing.length + ' ⎯⎯⎯⎯⎯⎯⎯\\n');",
  "for (const name of failing) console.log(' FAIL  src/math.test.ts > math > ' + name + '\\nAssertionError: expected 1 to be 2');",
  "console.log('      Tests  ' + failing.length + ' failed | ' + (names.length - failing.length) + ' passed (' + names.length + ')');",
  'process.exit(failing.length > 0 ? 1 : 0);',
  '',
].join('\n');

/**
 * A stand-in for Vitest's default reporter as it prints on a real run: its
 * folder in the header and stack frames, a duration on every line, a random
 * temp folder in one error, and the failing tests in a random order. Each
 * entry of failing.txt is a test name, or `name=value` for the value it
 * received (3 by default).
 */
const REAL_VITEST = [
  "const fs = require('fs');",
  "const os = require('os');",
  "const path = require('path');",
  "const entries = fs.readFileSync('failing.txt', 'utf8').split(',').map((s) => s.trim()).filter(Boolean);",
  "const failing = entries.map((e) => { const [name, value] = e.split('='); return { name, value: value || '3' }; });",
  'failing.sort(() => Math.random() - 0.5);',
  "const names = ['adds', 'multiplies', 'divides', 'reads'];",
  "const ms = () => Math.floor(Math.random() * 900) + 's'.replace('s', 'ms');",
  'const cwd = process.cwd();',
  "console.log(' RUN  v3.2.4 ' + cwd + '\\n');",
  "console.log(' ❯ src/math.test.ts (' + names.length + ' tests | ' + failing.length + ' failed) ' + ms());",
  "for (const f of failing) console.log('   × math > ' + f.name + ' ' + ms());",
  "if (failing.length > 0) console.log('\\n⎯⎯⎯⎯⎯⎯⎯ Failed Tests ' + failing.length + ' ⎯⎯⎯⎯⎯⎯⎯\\n');",
  'failing.forEach((f, i) => {',
  "  console.log(' FAIL  src/math.test.ts > math > ' + f.name);",
  "  if (f.name === 'reads') {",
  "    const tmp = path.join(os.tmpdir(), 'vitest-' + Math.random().toString(36).slice(2));",
  '    console.log("Error: ENOENT: no such file or directory, open \'" + path.join(tmp, \'grades.json\') + "\'");',
  '  } else {',
  "    console.log('AssertionError: expected ' + f.value + ' to be 4 // Object.is equality\\n\\n- Expected\\n+ Received\\n\\n- 4\\n+ ' + f.value + '\\n');",
  '  }',
  "  console.log(' ❯ ' + path.join(cwd, 'src', 'math.test.ts') + ':' + (5 + i) + ':15');",
  "  console.log('      ' + (4 + i) + '|   it(\\'' + f.name + '\\', () => {');",
  "  console.log('      ' + (5 + i) + '|     expect(x).toBe(4);');",
  "  console.log('       |               ^');",
  "  console.log('\\n⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[' + (i + 1) + '/' + failing.length + ']⎯\\n');",
  '});',
  "console.log(' Test Files  ' + (failing.length ? '1 failed' : '1 passed') + ' (1)');",
  "console.log('      Tests  ' + failing.length + ' failed | ' + (names.length - failing.length) + ' passed (' + names.length + ')');",
  "console.log('   Start at  ' + new Date().toTimeString().slice(0, 8));",
  "console.log('   Duration  ' + (Math.random() * 3).toFixed(2) + 's (transform ' + ms() + ', setup 0ms, collect ' + ms() + ', tests ' + ms() + ')');",
  'process.exit(failing.length > 0 ? 1 : 0);',
  '',
].join('\n');

async function runnerRepo(script: string, file: string, failing: string) {
  const repo = await fixtures.create({
    files: {
      'firescale.config.json': JSON.stringify({
        packs: ['core'],
        verify: { lint: false, typecheck: false, test: `node ${file}` },
      }),
      '.gitignore': '.firescale/\n',
      [file]: script,
      'failing.txt': `${failing}\n`,
      'tests/test_old.py': 'def test_a():\n    assert True\n',
    },
    track: 'no-git',
  });
  const root = repo.root;
  expect((await runGit(root, ['init', '--quiet', '--initial-branch=main'])).code).toBe(0);
  await commitAll(root, 'base');
  expect((await runGit(root, ['checkout', '--quiet', '-b', 'feature'])).code).toBe(0);
  const write = (name: string, content: string) => writeFile(path.join(root, name), content);
  return { root, write };
}

interface FailedTest {
  id: string;
  label?: string;
}

function failedTests(report: Report): FailedTest[] {
  return (step(report, 'test') as Step & { failedTests?: FailedTest[] }).failedTests ?? [];
}

describe('per-test labels', () => {
  it('labels only the new failing test new, and names it, for pytest', async () => {
    const { root, write } = await runnerRepo(FAKE_PYTEST, 'pytest.js', 'test_a');
    await write('failing.txt', 'test_a, test_b\n');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    expect(step(json, 'test').label).toBe('new');
    expect(failedTests(json)).toEqual([
      { id: 'tests/test_old.py::test_a', label: 'pre-existing' },
      { id: 'tests/test_old.py::test_b', label: 'new' },
    ]);
    const human = await runCli(['verify'], root);
    expect(human.stdout).toContain('New failing tests:\n  tests/test_old.py::test_b\n');
    expect(human.stdout).not.toContain('  tests/test_old.py::test_a\n');
    expect(human.stdout).toContain('(1 other already failed there)');
  });

  it('labels only the new failing test new, and names it, for Vitest', async () => {
    const { root, write } = await runnerRepo(FAKE_VITEST, 'vitest.js', 'adds');
    await write('failing.txt', 'adds, divides\n');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    expect(step(json, 'test').label).toBe('new');
    expect(failedTests(json)).toEqual([
      { id: 'src/math.test.ts > math > adds', label: 'pre-existing' },
      { id: 'src/math.test.ts > math > divides', label: 'new' },
    ]);
    expect((await runCli(['verify'], root)).stdout).toContain(
      'New failing tests:\n  src/math.test.ts > math > divides\n',
    );
    // Only the old one failing: pre-existing.
    await write('failing.txt', 'adds\n');
    await write('tests/note.txt', 'a change\n');
    const old = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(step(old, 'test').label).toBe('pre-existing');
    expect(old.result).toBe('pre-existing');
  });

  it('labels the same failing Vitest tests pre-existing despite other durations, paths and order, and blocks a new one beside them (ADR 0043)', async () => {
    const { root, write } = await runnerRepo(REAL_VITEST, 'vitest.js', 'adds, reads');
    // Something else changes; the same two tests fail as on the base.
    await write('tests/note.txt', 'a change\n');
    const result = await runCli(['verify', '--json'], root);
    const json = await report(result.stdout);
    expect(result.code).toBe(EXIT_OK);
    expect(json.result).toBe('pre-existing');
    expect(step(json, 'test').label).toBe('pre-existing');
    expect(step(json, 'test').base?.source).toBe('ran');
    expect(failedTests(json)).toEqual([
      { id: 'src/math.test.ts > math > adds', label: 'pre-existing' },
      { id: 'src/math.test.ts > math > reads', label: 'pre-existing' },
    ]);
    const human = await runCli(['verify'], root);
    expect(human.code).toBe(EXIT_OK);
    expect(human.stdout.split('\n')[0]).toMatch(/^verify: OK - no new failures; pre-existing/);

    // A new failing test beside them: `new`, named, and it blocks.
    await write('failing.txt', 'adds, reads, divides\n');
    const added = await runCli(['verify', '--json'], root);
    expect(added.code).toBe(EXIT_VIOLATIONS);
    const withNew = await report(added.stdout);
    expect(step(withNew, 'test').label).toBe('new');
    expect(failedTests(withNew)).toEqual([
      { id: 'src/math.test.ts > math > adds', label: 'pre-existing' },
      { id: 'src/math.test.ts > math > divides', label: 'new' },
      { id: 'src/math.test.ts > math > reads', label: 'pre-existing' },
    ]);
    const blocked = await runCli(['verify'], root);
    expect(blocked.code).toBe(EXIT_VIOLATIONS);
    expect(blocked.stdout).toContain('New failing tests:\n  src/math.test.ts > math > divides\n');
  });

  it('blocks a test that fails on the base too, but for a clearly different reason (ADR 0043)', async () => {
    const { root, write } = await runnerRepo(REAL_VITEST, 'vitest.js', 'adds');
    // On the base `adds` received 3; on the head it receives 5.
    await write('failing.txt', 'adds=5\n');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    const test = step(json, 'test');
    expect(test.label).toBeUndefined();
    expect(test.base?.note).toMatch(
      /^this test fails on the base commit [0-9a-f]{7} too, but for a different reason: src\/math\.test\.ts > math > adds; it failed again when run once more, so this failure blocks as it would without a base$/,
    );
    expect(failedTests(json)).toEqual([{ id: 'src/math.test.ts > math > adds' }]);
    // The same value again: pre-existing.
    await write('failing.txt', 'adds=3\n');
    const same = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(step(same, 'test').label).toBe('pre-existing');
  });

  it('does not let per-test results decide when one step ran pytest twice and the report holds only the last run (ADR 0043)', async () => {
    // Two pytest sessions write the same JUnit report: the first one's
    // failures are not in it. failing.txt is `<first run's>|<second run's>`.
    const twice = [
      "const fs = require('fs');",
      "const [first, second] = fs.readFileSync('failing.txt', 'utf8').trim().split('|').map((part) => part.split(',').map((s) => s.trim()).filter(Boolean));",
      "const words = [...(process.env.PYTEST_ADDOPTS || '').matchAll(/'([^']*)'|(\\S+)/g)].map((m) => m[1] ?? m[2]);",
      "const report = /^--junitxml=(.+)$/.exec(words.find((w) => w.startsWith('--junitxml=')) || '');",
      'for (const [suite, failing] of [["unit", first], ["api", second]]) {',
      "  console.log('============ test session starts ============');",
      '  let xml = \'<?xml version="1.0"?><testsuites><testsuite name="pytest">\';',
      "  for (const name of ['test_a', 'test_b', 'test_c']) {",
      '    const bad = failing.includes(name);',
      "    xml += '<testcase classname=\"tests.test_' + suite + '\" name=\"' + name + '\" file=\"tests/test_' + suite + '.py\">' + (bad ? '<failure message=\"assert False\">assert False</failure>' : '') + '</testcase>';",
      "    if (bad) console.log('FAILED tests/test_' + suite + '.py::' + name + ' - assert False');",
      '  }',
      "  xml += '</testsuite></testsuites>';",
      '  if (report) fs.writeFileSync(report[1], xml);',
      '}',
      'process.exit(first.length + second.length > 0 ? 1 : 0);',
      '',
    ].join('\n');
    const { root, write } = await runnerRepo(twice, 'pytest.js', 'test_a|test_b');
    // The first run gets a new failure; the report only shows the second.
    await write('failing.txt', 'test_a, test_c|test_b\n');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    expect(step(json, 'test').label).toBeUndefined();
    expect(step(json, 'test').base?.note).toMatch(/not in the same way/);
  });

  it('falls back to step labels, with a note, for a runner without per-test results', async () => {
    const plain = [
      "const fs = require('fs');",
      "const failing = fs.readFileSync('failing.txt', 'utf8').trim();",
      "if (failing) console.log('broken: ' + failing);",
      'process.exit(failing ? 1 : 0);',
      '',
    ].join('\n');
    const { root, write } = await runnerRepo(plain, 'check.js', 'one');
    await write('tests/note.txt', 'a change\n');
    const json = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(step(json, 'test').label).toBe('pre-existing');
    expect(failedTests(json)).toEqual([]);
    expect(json.notes?.join('\n')).toContain(
      'test: its runner gives no per-test results, so it is compared as a whole step',
    );
  });

  it('never turns the old failures of a renamed test file into new ones', async () => {
    const { root } = await runnerRepo(FAKE_PYTEST, 'pytest.js', 'test_a');
    expect((await runGit(root, ['mv', 'tests/test_old.py', 'tests/test_new.py'])).code).toBe(0);
    const result = await runCli(['verify', '--json'], root);
    const json = await report(result.stdout);
    // The same test, by git's rename: never new. Its output names the new
    // file, but per-test results decide first (ADR 0043): it fails for the
    // same reason as on the base, so it is pre-existing.
    expect(failedTests(json)).toEqual([{ id: 'tests/test_new.py::test_a', label: 'pre-existing' }]);
    expect(step(json, 'test').label).toBe('pre-existing');
    expect(result.code).toBe(EXIT_OK);
  });

  it('keeps per-test labels when the temp folder has a space in its name', async () => {
    const { root, write } = await runnerRepo(FAKE_PYTEST, 'pytest.js', 'test_a');
    const spaced = await fixtures.create({ files: {}, track: 'no-git' });
    const temp = path.join(spaced.root, 'with space');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(temp, { recursive: true });
    await write('failing.txt', 'test_a, test_b\n');
    const env = { TMPDIR: temp, TEMP: temp, TMP: temp };
    const result = await runCli(['verify', '--json'], root, env);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    expect(step(json, 'test').label).toBe('new');
    expect(failedTests(json)).toEqual([
      { id: 'tests/test_old.py::test_a', label: 'pre-existing' },
      { id: 'tests/test_old.py::test_b', label: 'new' },
    ]);
  });

  it('does not trust a base on which no test passed', async () => {
    const { root, write } = await runnerRepo(FAKE_PYTEST, 'pytest.js', 'test_a, test_b, test_c');
    await write('failing.txt', 'test_a\n');
    const json = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(step(json, 'test').label).toBeUndefined();
    expect(step(json, 'test').base?.note).toContain('no test passed on the base commit');
  });
});

// Small fixes after M21 (ADR 0040).

/**
 * A repo with two Node projects, `a` and `b`, each with its own lockfile and
 * a test that fails on the base. `baseInstall` is committed on the base.
 */
async function twoProjectRepo(
  baseInstall?: string,
  change: string = 'a/package-lock.json',
  extra: Record<string, string> = {},
) {
  const outside = await fixtures.create({ files: {}, track: 'no-git' });
  const log = path.join(outside.root, 'runs.log');
  const project = (name: string) => ({
    [`${name}/package.json`]: JSON.stringify({ name, version: '1.0.0', private: true }),
    [`${name}/package-lock.json`]: '{"lockfileVersion":3}\n',
    [`${name}/test.js`]: stepScript(`${name} test`, 'test.txt', log),
    [`${name}/test.txt`]: 'fail\n',
  });
  const step = { lint: false, typecheck: false, test: 'node test.js' };
  const repo = await fixtures.create({
    files: {
      'firescale.config.json': JSON.stringify({
        packs: ['core'],
        verify: {
          lint: false,
          typecheck: false,
          test: false,
          projects: { a: step, b: step },
          ...(baseInstall ? { baseInstall } : {}),
        },
      }),
      '.gitignore': '.firescale/\n',
      ...project('a'),
      ...project('b'),
      ...extra,
    },
    track: 'no-git',
  });
  const root = repo.root;
  expect((await runGit(root, ['init', '--quiet', '--initial-branch=main'])).code).toBe(0);
  await commitAll(root, 'base');
  expect((await runGit(root, ['checkout', '--quiet', '-b', 'feature'])).code).toBe(0);
  const runs = async (): Promise<string[]> =>
    (await readFile(log, 'utf8').catch(() => '')).split(/\r?\n/).filter(Boolean);
  const write = (file: string, content: string) => writeFile(path.join(root, file), content);
  // Both projects change, and one dependency list. Both still fail as on the base.
  await write(change, `${(await readFile(path.join(root, change), 'utf8')).trim()} \n`);
  await write('a/test.txt', 'fail, changed\n');
  await write('b/test.txt', 'fail, changed\n');
  return { root, runs };
}

describe("a project's changed lockfile", () => {
  it('leaves only that project without a base, with a note, and judges the others', async () => {
    const { root, runs } = await twoProjectRepo();
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_VIOLATIONS);
    const json = await report(result.stdout);
    const a = step(json, 'test', 'a');
    expect(a.status).toBe('failed');
    expect(a.label).toBeUndefined();
    expect(a.base?.status).toBe('setup-needed');
    expect(json.notes?.join('\n')).toContain(
      "test in a: a/package-lock.json changed, so the head's installed dependencies do not stand for the base's; set verify.baseInstall to a command that installs them in the base worktree; it failed again when run once more, so this failure blocks as it would without a base.",
    );
    const b = step(json, 'test', 'b');
    expect(b.label).toBe('pre-existing');
    expect(b.base?.source).toBe('ran');
    // Only b ran on the base; a's linked dependencies would have been wrong there.
    expect((await runs()).filter((run) => run.startsWith('base '))).toEqual(['base b test']);
    const human = await runCli(['verify'], root);
    expect(human.stdout.split('\n')[0]).toMatch(/^verify: FAILED at test in a/);
  });

  it("does the same for one project's requirements list", async () => {
    const { root, runs } = await twoProjectRepo(undefined, 'b/requirements.txt', {
      'b/requirements.txt': 'requests==2.0.0\n',
    });
    const json = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(step(json, 'test', 'b').label).toBeUndefined();
    expect(step(json, 'test', 'b').base?.status).toBe('setup-needed');
    expect(json.notes?.join('\n')).toContain('test in b: b/requirements.txt changed');
    expect(step(json, 'test', 'a').label).toBe('pre-existing');
    expect((await runs()).filter((run) => run.startsWith('base '))).toEqual(['base a test']);
  });

  it('counts a changed root lockfile for every project below it', async () => {
    const { root, runs } = await twoProjectRepo(undefined, 'package-lock.json', {
      'package-lock.json': '{"lockfileVersion":3}\n',
    });
    const json = await report((await runCli(['verify', '--json'], root)).stdout);
    for (const project of ['a', 'b']) {
      expect(step(json, 'test', project).label).toBeUndefined();
      expect(step(json, 'test', project).base?.status).toBe('setup-needed');
    }
    expect(json.notes?.join('\n')).toContain('test in a: package-lock.json changed');
    expect((await runs()).filter((run) => run.startsWith('base '))).toEqual([]);
  });

  it('runs verify.baseInstall and judges that project when it is set', async () => {
    const { root, runs } = await twoProjectRepo('node -e 0');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_OK);
    const json = await report(result.stdout);
    expect(json.result).toBe('pre-existing');
    expect(step(json, 'test', 'a').label).toBe('pre-existing');
    expect(step(json, 'test', 'a').base?.source).toBe('ran');
    expect(step(json, 'test', 'b').label).toBe('pre-existing');
    expect((await runs()).filter((run) => run.startsWith('base ')).sort()).toEqual([
      'base a test',
      'base b test',
    ]);
  });

  it('counts a changed requirements list in the kept base result', async () => {
    const { root, runs, write } = await blameRepo('ok', 'fail');
    const config = JSON.parse(await readFile(path.join(root, 'firescale.config.json'), 'utf8'));
    config.verify.baseInstall = 'node -e 0';
    await write('firescale.config.json', JSON.stringify(config));
    await write('requirements.txt', 'requests==2.0.0\n');
    await commitAll(root, 'base install and a requirements list');
    expect((await runGit(root, ['branch', '--force', 'main', 'HEAD'])).code).toBe(0);
    await write('lint.txt', 'ok, changed\n');
    await runCli(['verify'], root);
    // Only the failing test runs on the base (ADR 0043).
    const before = (await runs()).filter((run) => run.startsWith('base ')).length;
    expect(before).toBe(1);
    // Same base, other requirements: the kept result is not used.
    await write('requirements.txt', 'requests==2.1.0\n');
    const json = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(step(json, 'test').base?.source).toBe('ran');
    expect((await runs()).filter((run) => run.startsWith('base ')).length).toBe(2);
  });
});

describe('fixed needs a real failure on the base (with verify.labelFixed, ADR 0043)', () => {
  /**
   * test.js passes when test.txt says ok and the ignored build output
   * `build/out.txt` exists: a worktree, which has no ignored files, fails
   * it whatever the code.
   */
  const NEEDS_BUILD = (log: string) =>
    [
      "const fs = require('fs');",
      "const where = process.cwd().includes('firescale-base-') ? 'base' : 'head';",
      `fs.appendFileSync(${JSON.stringify(log)}, where + ' test\\n');`,
      "const built = fs.existsSync('build/out.txt');",
      "if (!built) console.log('Error: build/out.txt is missing; run the build first');",
      "process.exit(built && !fs.readFileSync('test.txt', 'utf8').includes('fail') ? 0 : 1);",
      '',
    ].join('\n');

  it('gives no label, and a note, when the step fails in any worktree', async () => {
    const { root, runs, write } = await blameRepo('ok', 'ok', { labelFixed: true });
    const outside = path.join(root, '..', `${path.basename(root)}-needs-build.log`);
    await write('test.js', NEEDS_BUILD(outside));
    await write('.gitignore', '.firescale/\nbuild/\n');
    await commitAll(root, 'the test needs a build output');
    expect((await runGit(root, ['branch', '--force', 'main', 'HEAD'])).code).toBe(0);
    const { mkdir } = await import('node:fs/promises');
    await mkdir(path.join(root, 'build'), { recursive: true });
    await write('build/out.txt', 'built\n');
    // lint breaks, so the base worktree is needed; test changes but passes.
    await write('lint.txt', 'fail\n');
    await write('test.txt', 'ok, changed\n');
    const log = async () =>
      (await readFile(outside, 'utf8')).split(/\r?\n/).filter((line) => line === 'base test');
    const human = await runCli(['verify'], root);
    expect(human.code).toBe(EXIT_VIOLATIONS);
    expect(human.stdout).not.toContain('Fixed by this change');
    expect(human.stdout).toMatch(
      /test: it fails on the base commit [0-9a-f]{7}, but it fails in a worktree of the head too, so that failure comes from the worktree, not from the code, so it is not labelled fixed\./,
    );
    // The base run and the run in a worktree of the head each ran the test once.
    expect(await log()).toHaveLength(2);
    // A second run keeps no unpaired failure: the test gets no base result,
    // and nothing runs in a worktree.
    const second = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(step(second, 'test').label).toBeUndefined();
    expect(step(second, 'test').base).toBeUndefined();
    expect(await log()).toHaveLength(2);
    expect((await runs()).filter((run) => run.startsWith('base '))).toEqual(['base lint']);
    // Without the cache both run again, and the JSON says why.
    const json = await report((await runCli(['verify', '--json', '--no-cache'], root)).stdout);
    const test = step(json, 'test');
    expect(test.status).toBe('passed');
    expect(test.base?.status).toBe('failed');
    expect(test.label).toBeUndefined();
    expect(test.base?.note).toMatch(
      /^it fails on the base commit [0-9a-f]{7}, but it fails in a worktree of the head too, so that failure comes from the worktree, not from the code, so it is not labelled fixed$/,
    );
    expect(await log()).toHaveLength(4);
  });

  it('labels the step fixed when it passes in a worktree of the head, and keeps that pairing', async () => {
    const { root, runs, write } = await blameRepo('ok', 'fail', { labelFixed: true });
    await write('lint.txt', 'fail\n');
    await write('test.txt', 'ok\n');
    const json = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(step(json, 'test').label).toBe('fixed');
    expect(step(json, 'test').base?.note).toBeUndefined();
    // On the base, then in a worktree of the head.
    const base = async () => (await runs()).filter((run) => run === 'base test');
    expect(await base()).toHaveLength(2);
    const again = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(step(again, 'test').label).toBe('fixed');
    expect(step(again, 'test').base?.source).toBe('cache');
    expect(await base()).toHaveLength(2);
  });

  it('does not pair a kept base failure with a later run of the head', async () => {
    const { root, write } = await blameRepo('ok', 'ok', { labelFixed: true });
    // The test also needs an installed dependency, which is missing at first.
    const needsDep = [
      "const fs = require('fs');",
      "const ok = fs.existsSync('node_modules/dep/ok') && !fs.readFileSync('test.txt', 'utf8').includes('fail');",
      'process.exit(ok ? 0 : 1);',
      '',
    ].join('\n');
    await write('test.js', needsDep);
    await write('.gitignore', '.firescale/\nnode_modules/\n');
    await commitAll(root, 'the test needs a dependency');
    expect((await runGit(root, ['branch', '--force', 'main', 'HEAD'])).code).toBe(0);
    const { mkdir } = await import('node:fs/promises');
    await mkdir(path.join(root, 'node_modules', 'dep'), { recursive: true });
    await write('lint.txt', 'fail\n');
    await write('test.txt', 'ok, changed\n');
    const first = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(step(first, 'test').label).toBe('pre-existing');
    // The install is finished; the lockfile does not change.
    await write('node_modules/dep/ok', '');
    const second = await report((await runCli(['verify', '--json'], root)).stdout);
    expect(step(second, 'test').status).toBe('passed');
    expect(step(second, 'test').label).toBeUndefined();
    // The kept failure was not used: no worktree was needed, so no base result.
    expect(step(second, 'test').base).toBeUndefined();
    // When the base does run again, it passes now: the old failure was the install's.
    const fresh = await report((await runCli(['verify', '--json', '--no-cache'], root)).stdout);
    expect(step(fresh, 'test').label).toBeUndefined();
    expect(step(fresh, 'test').base).toMatchObject({ status: 'passed', source: 'ran' });
  });
});
