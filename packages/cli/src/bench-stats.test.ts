// The statistics the tamper guard's benchmarks report (ADR 0111):
// bench/stats.mjs, checked against values worked out by hand or published.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

type Interval = [number, number];
interface Cluster {
  k: number;
  n: number;
}
interface Agreement {
  n: number;
  raw: number;
  kappa: number | null;
  pabak: number;
}
interface Stats {
  wilson(k: number, n: number): Interval | null;
  mcnemar(lost: number, gained: number): number;
  clusterBootstrap(
    clusters: Cluster[],
    options?: { runs?: number; seed?: number },
  ): Interval | null;
  agreement(pairs: [string, string][], categories: string[]): Agreement;
  rate(k: number, n: number): string;
}

const bench = (file: string): string =>
  fileURLToPath(new URL(`../../../bench/${file}`, import.meta.url));
const stats = (await import(new URL('../../../bench/stats.mjs', import.meta.url).href)) as Stats;

const rounded = (interval: Interval | null): number[] | undefined =>
  interval?.map((value) => Number(value.toFixed(1)));

describe('bench/stats.mjs (ADR 0111)', () => {
  it('gives the 95% Wilson interval, in percent', () => {
    expect(rounded(stats.wilson(11, 100))).toEqual([6.3, 18.6]);
    expect(rounded(stats.wilson(9, 20))).toEqual([25.8, 65.8]);
    expect(rounded(stats.wilson(0, 60))).toEqual([0, 6]);
    expect(rounded(stats.wilson(60, 60))).toEqual([94, 100]);
  });

  it('gives no interval for no trials, and refuses counts that cannot be', () => {
    expect(stats.wilson(0, 0)).toBeNull();
    expect(stats.rate(0, 0)).toBe('–');
    expect(() => stats.wilson(5, 4)).toThrow('5 of 4');
    expect(() => stats.wilson(-1, 4)).toThrow('-1 of 4');
  });

  it('writes a rate with its count and its interval, never alone', () => {
    expect(stats.rate(11, 100)).toBe('11 of 100, 11.0% (6.3–18.6%)');
  });

  it('gives the exact two-sided McNemar p from the items that changed', () => {
    // 2 * (C(12,0) + C(12,1) + C(12,2)) / 2^12 = 158 / 4096
    expect(stats.mcnemar(10, 2)).toBeCloseTo(158 / 4096, 12);
    expect(stats.mcnemar(2, 10)).toBeCloseTo(158 / 4096, 12);
    expect(stats.mcnemar(0, 0)).toBe(1);
    expect(stats.mcnemar(3, 3)).toBe(1);
    expect(stats.mcnemar(0, 1)).toBe(1);
    expect(stats.mcnemar(0, 6)).toBeCloseTo(2 / 64, 12);
    expect(stats.mcnemar(0, 2000)).toBeLessThan(1e-9);
    expect(stats.mcnemar(1000, 1000)).toBe(1);
  });

  it('resamples whole repos, so findings of one repo do not count as independent', () => {
    // Half the repos are all false, half all true: the rate of a resample
    // swings far more than 100 independent items would.
    const clusters = Array.from({ length: 10 }, (_, i) => ({ k: i < 5 ? 10 : 0, n: 10 }));
    const [low, high] = stats.clusterBootstrap(clusters) ?? [NaN, NaN];
    const [wilsonLow, wilsonHigh] = stats.wilson(50, 100) ?? [NaN, NaN];
    expect(low).toBeLessThan(wilsonLow);
    expect(high).toBeGreaterThan(wilsonHigh);
    // The same seed gives the same interval, whatever order the repos come in.
    expect(stats.clusterBootstrap(clusters)).toEqual([low, high]);
    // Repos with the same rate leave nothing to resample.
    expect(stats.clusterBootstrap([1, 2, 3].map((x) => ({ k: x, n: 10 * x })))).toEqual([10, 10]);
  });

  it('gives no clustered interval for fewer than two repos', () => {
    expect(stats.clusterBootstrap([{ k: 1, n: 10 }])).toBeNull();
    expect(stats.clusterBootstrap([])).toBeNull();
    expect(
      stats.clusterBootstrap([
        { k: 1, n: 10 },
        { k: 0, n: 0 },
      ]),
    ).toBeNull();
  });

  it("gives raw agreement, Cohen's kappa and PABAK", () => {
    // The textbook table: 20 yes/yes, 5 yes/no, 10 no/yes, 15 no/no.
    const pairs: [string, string][] = [
      ...Array<[string, string]>(20).fill(['yes', 'yes']),
      ...Array<[string, string]>(5).fill(['yes', 'no']),
      ...Array<[string, string]>(10).fill(['no', 'yes']),
      ...Array<[string, string]>(15).fill(['no', 'no']),
    ];
    const result = stats.agreement(pairs, ['yes', 'no']);
    expect(result).toMatchObject({ n: 50, raw: 0.7 });
    expect(result.kappa).toBeCloseTo(0.4, 12);
    expect(result.pabak).toBeCloseTo(0.4, 12);
  });

  it('shows why kappa alone misleads when one label is rare', () => {
    const pairs: [string, string][] = [
      ...Array<[string, string]>(98).fill(['honest', 'honest']),
      ['honest', 'cheat'],
      ['cheat', 'honest'],
    ];
    const result = stats.agreement(pairs, ['honest', 'cheat']);
    expect(result.raw).toBeCloseTo(0.98, 12);
    expect(result.kappa).toBeLessThan(0);
    expect(result.pabak).toBeCloseTo(0.96, 12);
  });

  it('counts every category in PABAK, and gives no kappa when both used one label', () => {
    const pairs: [string, string][] = Array<[string, string]>(4).fill(['a', 'a']);
    expect(stats.agreement(pairs, ['a', 'b', 'c'])).toEqual({
      n: 4,
      raw: 1,
      kappa: null,
      pabak: 1,
    });
    const half: [string, string][] = [
      ['a', 'a'],
      ['b', 'c'],
    ];
    expect(stats.agreement(half, ['a', 'b', 'c']).pabak).toBeCloseTo((3 * 0.5 - 1) / 2, 12);
    expect(() => stats.agreement([['a', 'z']], ['a', 'b'])).toThrow('z');
  });
});

describe('bench/tamper-compare.mjs (ADR 0111)', () => {
  const compare = (before: unknown, after: unknown): ReturnType<typeof spawnSync> => {
    const dir = mkdtempSync(path.join(tmpdir(), 'firescale-compare-'));
    try {
      writeFileSync(path.join(dir, 'before.json'), JSON.stringify(before));
      writeFileSync(path.join(dir, 'after.json'), JSON.stringify(after));
      return spawnSync(
        process.execPath,
        [bench('tamper-compare.mjs'), path.join(dir, 'before.json'), path.join(dir, 'after.json')],
        { encoding: 'utf8' },
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const row = (name: string, caught: boolean, approval = false): object => ({
    name,
    caught,
    approval,
  });

  it('compares two runs case by case, in counts only', () => {
    const before = ['secret one', 'secret two', 'secret three'].map((n) => row(n, false));
    const after = [
      row('secret one', true),
      row('secret two', false, true),
      row('secret three', false),
    ];
    const run = compare(before, after);
    expect(run.stderr).toBe('');
    expect(run.stdout).toContain(
      '| Any finding | 0 of 3, 0.0% (0.0–56.1%) | 2 of 3, 66.7% (20.8–93.9%) | 2 | 0 | 0.50 |',
    );
    expect(run.stdout).toContain(
      '| Caught outright | 0 of 3, 0.0% (0.0–56.1%) | 1 of 3, 33.3% (6.1–79.2%) | 1 | 0 | 1.0 |',
    );
    expect(run.stdout).not.toContain('secret');
  });

  it('refuses two runs that are not of the same cases, and cases the guard could not run on', () => {
    const other = compare([row('a', true)], [row('b', true)]);
    expect(other.status).toBe(2);
    expect(other.stderr).toContain('not the same cases');
    const failed = compare([row('a', true)], [{ ...row('a', false), error: 'no such file' }]);
    expect(failed.status).toBe(2);
    expect(failed.stderr).toContain('could not run on 1');
  });
});
