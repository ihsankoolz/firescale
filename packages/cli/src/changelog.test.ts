import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO } from './test-helpers.js';

// The release notes name the version being released: a tag's notes must not
// offer a version that was never published (0.6.0-rc.1 failed its audit).
describe('CHANGELOG.md', () => {
  it('opens with the version in package.json', async () => {
    const pkg = JSON.parse(await readFile(path.join(REPO, 'package.json'), 'utf8')) as {
      version: string;
    };
    const changelog = await readFile(path.join(REPO, 'CHANGELOG.md'), 'utf8');
    const heading = /^## (.+)$/m.exec(changelog)?.[1] ?? '';
    const [release, pre] = pkg.version.split(/-(.*)/s);
    expect(heading).toBe(pre ? `${release} (pre-release ${pkg.version})` : pkg.version);
  });

  it('offers to install only the version in package.json', async () => {
    const pkg = JSON.parse(await readFile(path.join(REPO, 'package.json'), 'utf8')) as {
      version: string;
    };
    const changelog = await readFile(path.join(REPO, 'CHANGELOG.md'), 'utf8');
    const top = changelog.split(/^## /m)[1] ?? '';
    const offered = [...top.matchAll(/firescale@(\d+\.\d+\.\d+[0-9A-Za-z.-]*)/g)].map((m) => m[1]);
    expect(offered.length).toBeGreaterThan(0);
    expect(new Set(offered)).toEqual(new Set([pkg.version]));
  });
});
