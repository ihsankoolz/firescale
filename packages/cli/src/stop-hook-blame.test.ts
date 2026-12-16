import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runGit } from '@firescale/sdk';
import { fixtureSet } from '@firescale/sdk/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { courseProjectFiles, shimEnv, writeToolShims } from './course-fixture.js';
import {
  ALL_AGENT_READY_RULES,
  BIN,
  baseCalls,
  commitAll,
  EXIT_OK,
  runCli,
  stepCalls,
} from './test-helpers.js';

// Blame-aware verify: reruns and the stop hook (M21, ADR 0039).

const fixtures = fixtureSet();
afterEach(fixtures.cleanup);

const EXIT_BLOCK = 2;

interface Step {
  name: string;
  project?: string;
  status: string;
  label?: string;
  failedTests?: { id: string; label?: string }[];
}

interface Report {
  result: string;
  ok: boolean;
  steps: Step[];
}

function step(report: Report, name: string, project?: string): Step {
  const found = report.steps.find((s) => s.name === name && s.project === project);
  if (!found) throw new Error(`no step ${name} in ${project ?? 'the root'}`);
  return found;
}

/** A repo on a `feature` branch off `main`, with a test step given as a node script. */
async function repoWith(test: string, files: Record<string, string> = {}) {
  const repo = await fixtures.create({
    files: {
      'firescale.config.json': JSON.stringify({
        packs: ['core'],
        verify: { lint: false, typecheck: false, test: 'node test.js' },
      }),
      '.gitignore': '.firescale/\n',
      'test.js': test,
      'state.cfg': 'ok\n',
      ...files,
    },
    track: 'no-git',
  });
  const root = repo.root;
  expect((await runGit(root, ['init', '--quiet', '--initial-branch=main'])).code).toBe(0);
  await commitAll(root, 'base');
  expect((await runGit(root, ['checkout', '--quiet', '-b', 'feature'])).code).toBe(0);
  const write = (file: string, content: string) => writeFile(path.join(root, file), content);
  return { root, write };
}

/** Fails while `state.cfg` says "fail". */
const STATE_TEST = [
  "const fs = require('fs');",
  "process.exit(fs.readFileSync('state.cfg', 'utf8').includes('fail') ? 1 : 0);",
  '',
].join('\n');

const hook = (root: string, env: Record<string, string> = {}) =>
  runCli(['hooks', 'run', '--agent', 'claude'], root, env, {
    input: JSON.stringify({ session_id: 'blame', stop_hook_active: false }),
  });

describe('the stop hook and the rules', () => {
  // The hook narrows the check to the change. A finding the change caused
  // can sit on a file that did not change: a new script in web/package.json
  // makes AGENTS.md stale.
  it('blocks on a finding the change caused on a file that did not change', async () => {
    const service = (name: string, scripts: Record<string, string>) =>
      `${JSON.stringify({ name, version: '1.0.0', scripts }, null, 2)}\n`;
    const rules = Object.fromEntries(
      ALL_AGENT_READY_RULES.map((id) => [id, id === 'agent-ready/agents-md' ? 'enforced' : 'off']),
    );
    const files = {
      'firescale.config.json': JSON.stringify({
        packs: ['agent-ready'],
        rules,
        verify: { lint: false, typecheck: false, test: 'node test.js' },
      }),
      'web/package.json': service('web', { test: 'node test.js' }),
      'api/package.json': service('api', { test: 'node test.js' }),
    };
    const { root, write } = await repoWith('process.exit(0);\n', files);
    expect((await runCli(['fix'], root)).code).toBe(EXIT_OK);
    await commitAll(root, 'agent files');
    // The base branch holds the up-to-date AGENTS.md too.
    expect((await runGit(root, ['branch', '--force', 'main'])).code).toBe(0);
    expect((await hook(root)).code).toBe(EXIT_OK);

    await write(
      path.join('web', 'package.json'),
      service('web', { test: 'node test.js', lint: 'node lint.js' }),
    );
    expect((await runCli(['check'], root)).stdout).toContain('agent-ready/agents-md');
    const result = await hook(root);
    expect(result.code).toBe(EXIT_BLOCK);
    expect(result.stderr).toContain('agent-ready/agents-md');
    expect(result.stderr).toContain('AGENTS.md');
  });
});

describe('reruns', () => {
  it('labels a new failure that passes when run again flaky, and does not block', async () => {
    const outside = await fixtures.create({ files: {}, track: 'no-git' });
    const marker = path.join(outside.root, 'ran-once');
    // Fails on its first run on the head only: the marker is outside the
    // repo, so the base run (after it) and the rerun see it.
    const flaky = [
      "const fs = require('fs');",
      `const marker = ${JSON.stringify(marker)};`,
      "if (!fs.existsSync(marker)) { fs.writeFileSync(marker, 'x'); console.log('FAIL first run'); process.exit(1); }",
      'process.exit(0);',
      '',
    ].join('\n');
    const { root, write } = await repoWith(flaky);
    await write('state.cfg', 'a change\n');
    const result = await runCli(['verify', '--json'], root);
    expect(result.code).toBe(EXIT_OK);
    const json = JSON.parse(result.stdout) as Report;
    expect(step(json, 'test').status).toBe('failed');
    expect(step(json, 'test').label).toBe('flaky');
    expect(json.result).toBe('pre-existing');
  });

  /** Where the last script `counted` wrote keeps its count of runs. */
  let lastCounter = '';

  /** A test step that prints `outputs[n]` and exits 1 on its n-th run (head, base, rerun), and passes after them. */
  async function counted(outputs: string[]) {
    const outside = await fixtures.create({ files: {}, track: 'no-git' });
    const counter = path.join(outside.root, 'runs');
    lastCounter = counter;
    return [
      "const fs = require('fs');",
      `const counter = ${JSON.stringify(counter)};`,
      "const n = fs.existsSync(counter) ? Number(fs.readFileSync(counter, 'utf8')) : 0;",
      'fs.writeFileSync(counter, String(n + 1));',
      `const outputs = ${JSON.stringify(outputs)};`,
      'if (n < outputs.length) { console.log(outputs[n]); process.exit(1); }',
      'process.exit(0);',
      '',
    ].join('\n');
  }

  it('runs a failure that also fails on the base, another way, once more, and labels it flaky when it passes (#128)', async () => {
    // Head: fails. Base: fails too, with other output, so it is not
    // pre-existing. A new failure would get a second run; so does this one.
    const { root, write } = await repoWith(
      await counted(['FAIL on the head: 0.14 >= 0.33', 'FAIL on the base: 0.25 >= 0.33']),
    );
    await write('state.cfg', 'a change\n');
    const result = await runCli(['verify', '--json'], root);
    const json = JSON.parse(result.stdout) as Report;
    expect(step(json, 'test').status).toBe('failed');
    expect(step(json, 'test').label).toBe('flaky');
    expect(result.code, result.stderr).toBe(EXIT_OK);
    // The text output, from a repo of its own: in this one the script has
    // used up its failures, so a second verify would pass on its first run
    // and never print the note.
    const fresh = await repoWith(
      await counted(['FAIL on the head: 0.14 >= 0.33', 'FAIL on the base: 0.25 >= 0.33']),
    );
    await fresh.write('state.cfg', 'a change\n');
    const text = await runCli(['verify'], fresh.root);
    expect(text.code, text.stdout + text.stderr).toBe(EXIT_OK);
    expect(text.stdout).toContain('it passed when run again, so it is flaky and does not block');
    expect(text.stdout).not.toContain('so this failure blocks as it would without a base');
  });

  it('still blocks a failure that also fails on the base, another way, when it fails the second time too (#128)', async () => {
    const { root, write } = await repoWith(
      await counted([
        'FAIL on the head: 0.14 >= 0.33',
        'FAIL on the base: 0.25 >= 0.33',
        'FAIL on the head: 0.14 >= 0.33',
      ]),
    );
    await write('state.cfg', 'a change\n');
    const result = await runCli(['verify'], root);
    expect(result.code).toBe(1);
    expect(result.stdout + result.stderr).toContain(
      'so this failure blocks as it would without a base',
    );
    expect(result.stdout + result.stderr).not.toMatch(/flaky/i);
    // It did run a second time: head, base, head (fresh review of #128).
    expect(await readFile(lastCounter, 'utf8')).toBe('3');
  });

  // #146: a second run that fails too read exactly like no second run, so
  // a flaky test that failed three times in a row looked like #128 again.
  it('says a failure the base cannot excuse failed again when run once more, when it blocks (#146)', async () => {
    const { root, write } = await repoWith(
      await counted([
        'FAIL on the head: 0.14 >= 0.33',
        'FAIL on the base: 0.25 >= 0.33',
        'FAIL on the head: 0.21 >= 0.33',
      ]),
    );
    await write('state.cfg', 'a change\n');
    const result = await runCli(['verify'], root);
    expect(result.code).toBe(1);
    expect(await readFile(lastCounter, 'utf8')).toBe('3');
    expect(result.stdout).toContain(
      "not in the same way (its output on the head has lines the base's has not); it failed again when run once more, so this failure blocks as it would without a base",
    );
  });

  it('says a new failure failed again when run once more, when it blocks (#146)', async () => {
    const outside = await fixtures.create({ files: {}, track: 'no-git' });
    const counter = path.join(outside.root, 'runs');
    // Fails on the head every time, passes on the base: new, run once more, still new.
    const script = [
      "const fs = require('fs');",
      `const counter = ${JSON.stringify(counter)};`,
      "fs.appendFileSync(counter, process.env.FSCALE_BASE_RUN ? 'b' : 'h');",
      "if (!process.env.FSCALE_BASE_RUN) { console.log('FAIL on the head'); process.exit(1); }",
      'process.exit(0);',
      '',
    ].join('\n');
    const { root, write } = await repoWith(script);
    await write('state.cfg', 'a change\n');
    const result = await runCli(['verify'], root);
    expect(result.code).toBe(1);
    expect(await readFile(counter, 'utf8')).toBe('hbh');
    expect(result.stdout).toContain('test: it failed again when run once more, so it stays new');
  });

  it('writes nothing about a flaky result to disk', async () => {
    const outside = await fixtures.create({ files: {}, track: 'no-git' });
    const marker = path.join(outside.root, 'ran-once');
    const flaky = [
      "const fs = require('fs');",
      `const marker = ${JSON.stringify(marker)};`,
      "if (!fs.existsSync(marker)) { fs.writeFileSync(marker, 'x'); process.exit(1); }",
      'process.exit(0);',
      '',
    ].join('\n');
    const { root, write } = await repoWith(flaky);
    await write('state.cfg', 'a change\n');
    const result = await runCli(['verify'], root);
    expect(result.stdout).toContain('Flaky: test failed, then passed when run again');
    // Nothing under .firescale names it, and the second run's pass was not
    // stored as a pass of the step.
    const stored: string[] = [];
    const walk = async (dir: string): Promise<void> => {
      for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) await walk(full);
        else stored.push(await readFile(full, 'utf8'));
      }
    };
    await walk(path.join(root, '.firescale'));
    expect(stored.join('\n')).not.toMatch(/flaky/i);
    const steps = await readdir(path.join(root, '.firescale', 'steps')).catch(() => []);
    for (const entry of steps) {
      const text = await readFile(path.join(root, '.firescale', 'steps', entry), 'utf8');
      expect(text).not.toContain('"step": "test"');
    }
  });

  it('keeps a new failure new when its first run wrote files it reads', async () => {
    // On the head, the first run writes generated.cfg into the repo and
    // fails; a second run would pass because of that file, not by chance.
    const writesItsInput = [
      "const fs = require('fs');",
      "if (process.cwd().includes('firescale-base-')) process.exit(0);",
      "if (!fs.existsSync('generated.cfg')) { fs.writeFileSync('generated.cfg', 'x'); process.exit(1); }",
      'process.exit(0);',
      '',
    ].join('\n');
    const { root, write } = await repoWith(writesItsInput);
    await write('state.cfg', 'a change\n');
    const result = await runCli(['verify', '--json'], root);
    const json = JSON.parse(result.stdout) as Report & { notes?: string[] };
    expect(step(json, 'test').label).toBe('new');
    expect(json.notes?.join('\n')).toContain(
      'test: not run again to check for flakiness, because files it reads changed while verify ran',
    );
    expect(result.code).toBe(1);
  });

  it('keeps a failure that fails again new', async () => {
    const { root, write } = await repoWith(STATE_TEST);
    await write('state.cfg', 'fail\n');
    const json = JSON.parse((await runCli(['verify', '--json'], root)).stdout) as Report;
    expect(step(json, 'test').label).toBe('new');
    expect(json.ok).toBe(false);
  });
});

describe('the stop hook', () => {
  it('lets an agent stop when every failure is pre-existing, and blocks on a new one', async () => {
    const { root, write } = await repoWith(STATE_TEST, { 'state.cfg': 'fail\n' });
    await write('other.cfg', 'a change the hook sees\n');
    const old = await hook(root);
    expect(old.code).toBe(EXIT_OK);
    expect(old.stderr).not.toContain('FAILED');
    // The test did run, and failed, as on the base.
    const json = JSON.parse((await runCli(['verify', '--json'], root)).stdout) as Report;
    expect(step(json, 'test').label).toBe('pre-existing');
    // A new failure: the test passed on the base.
    const fresh = await repoWith(STATE_TEST);
    await fresh.write('state.cfg', 'fail\n');
    const blocked = await hook(fresh.root);
    expect(blocked.code).toBe(EXIT_BLOCK);
    expect(blocked.stderr).toContain('verify: FAILED at test (new)');
  });

  it('runs only the projects the change touches', async () => {
    const repo = await fixtures.create({ files: courseProjectFiles() });
    await commitAll(repo.root, 'initial');
    expect((await runGit(repo.root, ['checkout', '--quiet', '-b', 'feature'])).code).toBe(0);
    const tools = await fixtures.create({ files: {}, track: 'no-git' });
    await writeToolShims(tools.root, { versions: true });
    const log = path.join(tools.root, 'calls.log');
    await repo.write('backend/audit_service/main.py', 'app = 1\n');
    const result = await hook(repo.root, shimEnv(tools.root, log));
    expect(result.code).toBe(EXIT_OK);
    expect(await stepCalls(log)).toEqual(['python -m pytest in audit_service']);
    // Nothing failed, so the base was never run.
    expect(await baseCalls(log)).toEqual([]);
  });

  it('runs on the base only the failing steps, never the passing ones', async () => {
    const repo = await fixtures.create({ files: courseProjectFiles() });
    await commitAll(repo.root, 'initial');
    expect((await runGit(repo.root, ['checkout', '--quiet', '-b', 'feature'])).code).toBe(0);
    const tools = await fixtures.create({ files: {}, track: 'no-git' });
    await writeToolShims(tools.root, { versions: true });
    const log = path.join(tools.root, 'calls.log');
    await repo.write('backend/audit_service/main.py', 'app = 1\n');
    await repo.write('frontend/src/main.ts', 'export const app = 2;\n');
    // python fails everywhere (also on the base); the frontend passes.
    const result = await hook(repo.root, shimEnv(tools.root, log, 'python'));
    expect(result.code).toBe(EXIT_OK);
    expect(await baseCalls(log)).toEqual(['python -m pytest in audit_service']);
  });
});

describe('the stop hook does not let a broken change through (review of M21)', () => {
  it('never runs the check again: a new violation in a committed change blocks', async () => {
    const { root } = await repoWith(STATE_TEST, {
      'README.md': '# app\n\n## Install\n\nnpm install\n\n## Run\n\nnpm start\n',
    });
    const config = JSON.parse(await readFile(path.join(root, 'firescale.config.json'), 'utf8'));
    config.rules = { 'core/readme-setup': 'enforced' };
    await writeFile(path.join(root, 'firescale.config.json'), JSON.stringify(config));
    await commitAll(root, 'enforce readme-setup');
    expect((await runGit(root, ['branch', '--force', 'main', 'HEAD'])).code).toBe(0);
    // The agent commits the README's removal and leaves an untracked file.
    expect((await runGit(root, ['rm', '--quiet', 'README.md'])).code).toBe(0);
    await commitAll(root, 'remove the readme');
    await writeFile(path.join(root, 'scratch.cfg'), 'x\n');
    // With fscale itself on the PATH, as an installed hook has it.
    const env = {
      PATH: `${path.dirname(BIN)}${path.delimiter}${process.env['PATH'] ?? process.env['Path'] ?? ''}`,
    };
    const result = await hook(root, env);
    expect(result.code).toBe(EXIT_BLOCK);
    expect(result.stderr).toContain('FAILED at check (new)');
    expect(result.stderr).toMatch(/fscale check --affected --base [0-9a-f]{40}/);
  });

  it('runs everything when there is no base, so committed work on main is judged', async () => {
    const repo = await fixtures.create({
      files: {
        'firescale.config.json': JSON.stringify({
          packs: ['core'],
          verify: { lint: false, typecheck: false, test: 'node test.js' },
        }),
        '.gitignore': '.firescale/\n',
        'test.js': 'process.exit(0);\n',
      },
      track: 'no-git',
    });
    expect((await runGit(repo.root, ['init', '--quiet', '--initial-branch=main'])).code).toBe(0);
    await commitAll(repo.root, 'base');
    await writeFile(path.join(repo.root, 'test.js'), 'process.exit(1);\n');
    await commitAll(repo.root, 'a broken commit on main, no upstream');
    await writeFile(path.join(repo.root, 'README.md'), '# notes\n');
    const result = await hook(repo.root);
    expect(result.code).toBe(EXIT_BLOCK);
    expect(result.stderr).toContain('verify: FAILED at test');
  });

  it('keeps a new failing test new when the second run does not show it passing', async () => {
    const outside = await fixtures.create({ files: {}, track: 'no-git' });
    const marker = path.join(outside.root, 'ran-once');
    // Vitest-format output: on the base only "adds" fails. On the head
    // "divides" fails too; the second run is cut short and reports neither
    // a pass for it nor more passes.
    const cutShort = [
      "const fs = require('fs');",
      "const base = process.cwd().includes('firescale-base-');",
      `const second = !base && fs.existsSync(${JSON.stringify(marker)});`,
      `if (!base && !second) fs.writeFileSync(${JSON.stringify(marker)}, 'x');`,
      "const failing = base || second ? ['adds'] : ['adds', 'divides'];",
      'const passed = second ? 0 : 3 - failing.length;',
      "console.log('⎯⎯⎯ Failed Tests ' + failing.length + ' ⎯⎯⎯');",
      "for (const name of failing) console.log(' FAIL  src/math.test.ts > math > ' + name);",
      "console.log('      Tests  ' + failing.length + ' failed | ' + passed + ' passed');",
      'process.exit(1);',
      '',
    ].join('\n');
    const { root, write } = await repoWith(cutShort);
    const config = JSON.parse(await readFile(path.join(root, 'firescale.config.json'), 'utf8'));
    config.verify.test = 'node vitest.js';
    await write('firescale.config.json', JSON.stringify(config));
    await write('vitest.js', cutShort);
    await commitAll(root, 'vitest stand-in');
    expect((await runGit(root, ['branch', '--force', 'main', 'HEAD'])).code).toBe(0);
    await write('state.cfg', 'a change\n');
    const json = JSON.parse((await runCli(['verify', '--json'], root)).stdout) as Report;
    expect(step(json, 'test').label).toBe('new');
    expect(json.ok).toBe(false);
  });

  it('never calls a run that stopped at its first failure pre-existing', async () => {
    const failing = [
      "console.log('FAILED tests/test_a.py::test_old - assert False');",
      'process.exit(1);',
      '',
    ].join('\n');
    const { root, write } = await repoWith(failing);
    const config = JSON.parse(await readFile(path.join(root, 'firescale.config.json'), 'utf8'));
    config.verify.test = 'node pytest.js -x';
    await write('firescale.config.json', JSON.stringify(config));
    await write('pytest.js', failing);
    await commitAll(root, 'stops at the first failure');
    expect((await runGit(root, ['branch', '--force', 'main', 'HEAD'])).code).toBe(0);
    await write('state.cfg', 'a change\n');
    const result = await runCli(['verify', '--json'], root);
    const json = JSON.parse(result.stdout) as Report & { notes?: string[] };
    expect(step(json, 'test').label).toBeUndefined();
    expect(json.notes?.join('\n')).toContain('it stopped at its first failure');
    expect(result.code).toBe(1);
  });

  it('sees --bail in the script of a package.json that starts with a byte order mark', async () => {
    // Jest-format output. The script, not the command, names the runner and
    // --bail: both are lost when package.json cannot be read (ADR 0039).
    const failing = [
      "console.log('FAIL src/math.test.js');",
      "console.log('  \u25cf math \u203a adds');",
      "console.log('Tests:       1 failed, 1 total');",
      'process.exit(1);',
      '',
    ].join('\n');
    const { root, write } = await repoWith(failing);
    const config = JSON.parse(await readFile(path.join(root, 'firescale.config.json'), 'utf8'));
    config.verify.test = 'npm test';
    await write('firescale.config.json', JSON.stringify(config));
    await write('jest.js', failing);
    const manifest = { name: 'web', private: true, scripts: { test: 'node jest.js --bail' } };
    await write('package.json', '\uFEFF' + JSON.stringify(manifest));
    await commitAll(root, 'stops at the first failure');
    expect((await runGit(root, ['branch', '--force', 'main', 'HEAD'])).code).toBe(0);
    await write('state.cfg', 'a change\n');
    const result = await runCli(['verify', '--json'], root);
    const json = JSON.parse(result.stdout) as Report & { notes?: string[] };
    expect(step(json, 'test').status).toBe('failed');
    expect(step(json, 'test').label).toBeUndefined();
    expect(json.notes?.join('\n')).toContain('it stopped at its first failure');
    expect(result.code).toBe(1);
  });
});
