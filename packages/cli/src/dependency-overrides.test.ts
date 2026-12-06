import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO } from './test-helpers.js';

// cross-spawn before 7.1.0 has GHSA-ghv9-86vm-4v8m (critical) and
// GHSA-m6qr-m48x-3xhh (high). It comes in through eslint, and stopped the
// v0.6.0-rc.1 release at its audit. A pnpm override pins it everywhere.
function atLeast(version: string, min: [number, number, number]): boolean {
  const parts = version.split(/[.+-]/).slice(0, 3).map(Number);
  for (const [i, floor] of min.entries()) {
    const part = parts[i] ?? 0;
    if (part !== floor) return part > floor;
  }
  return true;
}

describe('dependency overrides', () => {
  it('pnpm-workspace.yaml overrides cross-spawn to ^7.1.2', async () => {
    const workspace = await readFile(path.join(REPO, 'pnpm-workspace.yaml'), 'utf8');
    expect(workspace).toMatch(/\noverrides:\n(?: {2}.+\n)* {2}cross-spawn: (['"]?)\^7\.1\.2\1\n/);
  });

  it('pnpm-lock.yaml resolves every cross-spawn to 7.1.2 or later', async () => {
    const lock = await readFile(path.join(REPO, 'pnpm-lock.yaml'), 'utf8');
    const versions = [...lock.matchAll(/^ {2}cross-spawn@(\d+\.\d+\.\d+[^:\s]*):/gm)].map(
      (m) => m[1] ?? '',
    );
    const used = [...lock.matchAll(/^ {6}cross-spawn: (\S+)$/gm)].map((m) => m[1] ?? '');
    expect(versions.length).toBeGreaterThan(0);
    for (const version of [...versions, ...used]) {
      expect(atLeast(version, [7, 1, 2]), `cross-spawn ${version}`).toBe(true);
    }
    expect(lock).toMatch(/\noverrides:\n(?: {2}.+\n)* {2}cross-spawn: \^7\.1\.2\n/);
  });
});
