import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO } from './test-helpers.js';

// Dependabot opens the pull requests that the weekly audit and the exact pins
// otherwise leave to a person (ADR 0106): Cargo, npm (the pnpm lockfile) and
// GitHub Actions, weekly; minor and patch updates in one pull request per
// ecosystem, a major update in a pull request of its own.
const config = () => readFile(path.join(REPO, '.github', 'dependabot.yml'), 'utf8');

/** Each `- package-ecosystem:` entry of `updates`, by ecosystem. */
function entries(text: string): Map<string, string> {
  const parts = text.split(/\n(?= {2}- package-ecosystem: )/).slice(1);
  return new Map(
    parts.map((part) => [/package-ecosystem: '?([\w-]+)'?/.exec(part)?.[1] ?? '', part]),
  );
}

describe('.github/dependabot.yml', () => {
  it('updates cargo, npm and github-actions weekly from the repo root', async () => {
    const text = await config();
    expect(text).toMatch(/^version: 2\n/m);
    const all = entries(text);
    expect([...all.keys()].sort()).toEqual(['cargo', 'github-actions', 'npm']);
    // One entry each: a second one would be lost in the map above.
    expect(text.match(/^ {2}- package-ecosystem: /gm)).toHaveLength(3);
    for (const [ecosystem, entry] of all) {
      expect(entry, ecosystem).toMatch(/\n {4}directory: '?\/'?\n/);
      expect(entry, ecosystem).toMatch(/\n {4}schedule:\n {6}interval: '?weekly'?\n/);
    }
  });

  it('groups minor and patch updates into one pull request per ecosystem, and leaves majors on their own', async () => {
    for (const [ecosystem, entry] of entries(await config())) {
      // One group per ecosystem, for every dependency, version updates only.
      const groups = /\n {4}groups:\n((?: {6}.*\n?)+)/.exec(entry)?.[1] ?? '';
      expect(groups.match(/^ {6}[\w-]+:$/gm), ecosystem).toHaveLength(1);
      expect(groups, ecosystem).toMatch(/\n {8}applies-to: version-updates\n/);
      expect(groups, ecosystem).toMatch(/\n {8}patterns: \['\*'\]\n/);
      expect(groups, ecosystem).toMatch(/\n {8}update-types: \['minor', 'patch'\]\n?/);
      // A major is not in the group, so Dependabot opens it on its own.
      expect(groups, ecosystem).not.toContain('major');
    }
  });

  it('holds the crates whose next versions need a newer Rust than rust-version (ADR 0033)', async () => {
    // These need Rust 1.90; the declared rust-version is 1.88 (the owner's
    // decision for 0.6.2, ADR 0107). The msrv job would fail a pull request
    // that moved them.
    const cargo = entries(await config()).get('cargo') ?? '';
    const manifest = await readFile(path.join(REPO, 'Cargo.toml'), 'utf8');
    expect(manifest).toMatch(/^rust-version = "1\.88"$/m);
    for (const [name, from] of [
      ['tree-sitter', '0.27'],
      ['tree-sitter-language', '0.1.8'],
    ] as const) {
      expect(cargo, name).toContain(
        `      - dependency-name: ${name}\n        versions: ['>=${from}']\n`,
      );
    }
  });

  it('holds neither globset nor ignore, and pins versions at least as new as those that need Rust 1.88 (ADR 0107, addendum)', async () => {
    // The owner's decision for 0.6.2: rust-version is 1.88, so globset and
    // ignore follow their releases again (globset 0.4.20 and ignore 0.4.31
    // were the first to need it). Dependabot only moves a pin up.
    const cargo = entries(await config()).get('cargo') ?? '';
    for (const name of ['globset', 'ignore']) {
      // Quoted or followed by a comment, a hold is still a hold.
      expect(cargo, name).not.toMatch(
        new RegExp(`dependency-name:\\s*['"]?${name}['"]?\\s*(#.*)?$`, 'm'),
      );
    }
    const manifest = await readFile(path.join(REPO, 'Cargo.toml'), 'utf8');
    const patch = (name: string): number =>
      Number(new RegExp(`^${name} = "=0\\.4\\.(\\d+)"$`, 'm').exec(manifest)?.[1] ?? -1);
    expect(patch('globset')).toBeGreaterThanOrEqual(22);
    expect(patch('ignore')).toBeGreaterThanOrEqual(35);
  });

  it("waits at least as long as pnpm's minimumReleaseAge before it proposes a new npm version", async () => {
    // pnpm refuses to install a version younger than minimumReleaseAge (1440
    // minutes unless pnpm-workspace.yaml says otherwise), so Dependabot's
    // lockfile update would fail on a release of the day.
    const npm = entries(await config()).get('npm') ?? '';
    const days = /\n {4}cooldown:\n {6}default-days: (\d+)\n/.exec(npm)?.[1];
    expect(Number(days)).toBeGreaterThanOrEqual(1);
    const workspace = await readFile(path.join(REPO, 'pnpm-workspace.yaml'), 'utf8');
    const age = /^minimumReleaseAge: (\d+)$/m.exec(workspace)?.[1];
    expect(Number(days) * 1440).toBeGreaterThanOrEqual(Number(age ?? 1440));
  });
});
