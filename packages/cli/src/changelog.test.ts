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

  it('offers no other pre-release of this version: only the one in package.json', async () => {
    const pkg = JSON.parse(await readFile(path.join(REPO, 'package.json'), 'utf8')) as {
      version: string;
    };
    const changelog = await readFile(path.join(REPO, 'CHANGELOG.md'), 'utf8');
    const top = changelog.split(/^## /m)[1] ?? '';
    // Ends on a word character, so a sentence's full stop is not part of it.
    const offered = [
      ...top.matchAll(/firescale@(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]*[0-9A-Za-z])?)/g),
    ].map((m) => m[1] ?? '');
    const [release, pre] = pkg.version.split(/-(.*)/s);
    // A pre-release is installed by its version only, so its notes must give it.
    if (pre) expect(offered).toContain(pkg.version);
    // An older release may be named for comparison; another pre-release of this one may not.
    const siblings = offered.filter((v) => v.startsWith(`${release ?? ''}-`));
    expect(new Set(siblings)).toEqual(new Set(pre ? [pkg.version] : []));
  });
});
