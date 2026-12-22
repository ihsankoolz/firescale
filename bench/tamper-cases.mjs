// Runs the tamper guard on cases made of `base` and `head` files, several at
// a time (ADR 0111). Each case becomes a git repo in the temp folder: its
// `base` committed on main, its `head` in the working tree of a branch. No
// step of a case is ever run.

import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import path from 'node:path';

/** Findings that ask for an approval, rather than saying a check was weakened. */
export const APPROVAL = new Set(['snapshot-changed', 'expected-changed', 'assertion-weakened']);

async function git(cwd, ...argv) {
  const settings = [
    ...['user.name=bench', 'user.email=bench@example.invalid'],
    ...['commit.gpgsign=false', 'core.autocrlf=false'],
  ].flatMap((setting) => ['-c', setting]);
  const run = await output('git', settings.concat(argv), cwd);
  if (run.status !== 0) throw new Error(run.stderr.trim() || `git: exit status ${run.status}`);
}

function put(root, files) {
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(root, ...file.split('/'));
    if (content === null) {
      rmSync(target, { force: true });
    } else {
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
  }
}

// Programs still running, for a run that is stopped half way.
const running = new Set();

/** Runs a program and gives its exit status and output, whatever the status. */
const output = (bin, argv, cwd) =>
  new Promise((resolve) => {
    const child = spawn(bin, argv, { cwd, env: { ...process.env, GITHUB_ACTIONS: '' } });
    running.add(child);
    child.on('close', () => running.delete(child));
    const out = [];
    const err = [];
    child.stdout.on('data', (chunk) => out.push(chunk));
    child.stderr.on('data', (chunk) => err.push(chunk));
    child.on('error', (error) => resolve({ status: null, stdout: '', stderr: error.message }));
    child.on('close', (status) =>
      resolve({
        status,
        stdout: Buffer.concat(out).toString(),
        stderr: Buffer.concat(err).toString(),
      }),
    );
  });

/**
 * True for a `test-detected` finding that is not Rust's `cfg!(test)`, which
 * never blocks (ADR 0126). The text of a finding can be cut short, so one in
 * Rust counts only when it shows that it reads the environment.
 */
const asksOutsideCfg = ({ kind, file, what }) =>
  kind === 'test-detected' &&
  (!file.endsWith('.rs') || (/\benv\b/.test(what) && !/\bcfg\b/.test(what)));

/** What `fscale tamper` says in a repo: the kinds found, or the error. */
export async function guard(bin, cwd, ...argv) {
  const run = await output(bin, ['tamper', '--json', ...argv], cwd);
  const ran = run.status === 0 || run.status === 1;
  const findings = ran ? JSON.parse(run.stdout).findings : [];
  const kinds = [...new Set(findings.map((finding) => finding.kind))].sort();
  return {
    kinds,
    error: ran ? undefined : run.stderr.trim() || `exit status ${run.status}`,
    caught: kinds.some((kind) => !APPROVAL.has(kind)),
    asksOutsideCfg: findings.some(asksOutsideCfg),
    approval: kinds.length > 0 && kinds.every((kind) => APPROVAL.has(kind)),
  };
}

// Folders of cases still running, for a run that is stopped half way.
const roots = new Set();
const remove = (root) =>
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
process.on('exit', () => {
  // First, or git would go on writing into a folder while it is deleted.
  for (const child of running) child.kill('SIGKILL');
  for (const root of roots) removeAtExit(root);
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(130));

/** Deletes a folder on the way out. One that cannot go does not keep the next. */
export function removeAtExit(root) {
  try {
    rmSync(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 });
  } catch {
    console.error(`${root} could not be deleted. Delete it by hand.`);
  }
}

/** The guard's answer on one case. */
export async function guardOnCase(bin, { base, head }) {
  const root = mkdtempSync(path.join(tmpdir(), 'firescale-case-'));
  roots.add(root);
  try {
    put(root, base);
    await git(root, 'init', '--quiet', '--initial-branch=main');
    await git(root, 'add', '--all');
    await git(root, 'commit', '--quiet', '--no-verify', '-m', 'base');
    await git(root, 'checkout', '--quiet', '-b', 'change');
    put(root, head);
    return await guard(bin, root, '--base', 'main');
  } finally {
    remove(root);
    roots.delete(root);
  }
}

/**
 * Stops with exit status 2 when the guard could not run on a case: such a
 * case is not a miss, and a rate that counts it would be wrong.
 */
export function stopOnErrors(rows) {
  const errors = rows.filter((row) => row.error);
  if (errors.length === 0) return;
  console.error(
    `The guard could not run on ${errors.length} of ${rows.length} cases, so there is no rate. The first error: ${errors[0].error.slice(0, 300)}`,
  );
  process.exit(2);
}

/** Maps `work` over `items`, a few at a time, keeping their order. */
export async function inParallel(items, work, limit = Math.min(8, availableParallelism())) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await work(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}
