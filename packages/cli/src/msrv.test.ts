import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO } from './test-helpers.js';

// CI builds and tests on the minimum Rust version that Cargo.toml declares
// (`rust-version`), so a dependency update that needs a newer Rust fails a
// pull request instead of passing on the pinned toolchain (ADR 0107).
const read = (...parts: string[]) => readFile(path.join(REPO, ...parts), 'utf8');

/** The text of one job of a workflow: from its key to the next key at the same depth. */
function job(text: string, name: string): string {
  const start = text.indexOf(`\n  ${name}:\n`);
  expect(start, `job ${name}`).toBeGreaterThan(-1);
  const rest = text.slice(start + 1);
  const next = /\n {2}[a-z][a-z-]*:\n/.exec(rest.slice(1));
  return next ? rest.slice(0, next.index + 1) : rest;
}

describe('.github/workflows/ci.yml: the minimum Rust version', () => {
  it('builds and tests the workspace on the rust-version Cargo.toml declares, with the lockfile as it is', async () => {
    const cargo = await read('Cargo.toml');
    const declared = /^rust-version = "([0-9.]+)"$/m.exec(cargo)?.[1];
    expect(declared, 'rust-version in Cargo.toml').toBeDefined();
    const msrv = job(await read('.github', 'workflows', 'ci.yml'), 'msrv');
    // The version is read from Cargo.toml, never written a second time.
    expect(msrv).toMatch(/rust-version/);
    expect(msrv).not.toContain(`${declared}`);
    expect(msrv).toMatch(/cargo \+"\$MSRV" build --workspace --all-targets --locked/);
    expect(msrv).toMatch(/cargo \+"\$MSRV" test --workspace --locked/);
    // It must not pass on error.
    expect(msrv).not.toMatch(/continue-on-error/);
    expect(msrv).not.toMatch(/\|\| true/);
    expect(msrv).toMatch(/timeout-minutes: \d+/);
  });

  it('runs whenever the Linux tests run, and fails the required `tests` check', async () => {
    const text = await read('.github', 'workflows', 'ci.yml');
    const ifOf = (name: string) => /\n {4}if: (.+)\n/.exec(job(text, name))?.[1];
    expect(ifOf('msrv')).toBe(ifOf('linux'));
    const tests = job(text, 'tests');
    expect(tests).toMatch(/needs: \[[^\]]*\bmsrv\b[^\]]*\]/);
    expect(tests).toContain('msrv ${{ needs.msrv.result }}');
  });
});
