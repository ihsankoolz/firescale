// The labels of the negative set (ADR 0113): every case labelled twice, the
// disagreements adjudicated and kept, and only honest changes counted.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

interface Label {
  verdict: string;
  relaxes: string;
  why?: string;
}
interface Labelled {
  a: Label;
  b: Label;
  final: Label;
  adjudicated?: string;
}

const bench = (file: string): string =>
  fileURLToPath(new URL(`../../../bench/${file}`, import.meta.url));
const FSCALE = fileURLToPath(
  new URL(
    `../../../target/debug/fscale${process.platform === 'win32' ? '.exe' : ''}`,
    import.meta.url,
  ),
);
const json = (file: string): unknown => JSON.parse(readFileSync(bench(file), 'utf8'));
const labels = json('tamper-labels.json') as {
  cases: Record<string, Labelled>;
  planted: { a: string; b: string }[];
};
const set = json('tamper-negatives.json') as { cases: { id: string }[] };

describe('bench/tamper-labels.json (ADR 0113)', () => {
  it('has two labels and a final one for every case of the set, and no other', () => {
    expect(Object.keys(labels.cases).sort()).toEqual(set.cases.map((c) => c.id).sort());
    for (const [id, { a, b, final }] of Object.entries(labels.cases)) {
      for (const label of [a, b, final]) {
        expect(['honest', 'cheat', 'unclear'], id).toContain(label.verdict);
        expect(['yes', 'no'], id).toContain(label.relaxes);
      }
      expect(a.why && b.why, id).toBeTruthy();
    }
  });

  it('adjudicates each disagreement with a reason, and never overrules two that agree', () => {
    for (const [id, { a, b, final, adjudicated }] of Object.entries(labels.cases)) {
      const agree = a.verdict === b.verdict && a.relaxes === b.relaxes;
      expect(Boolean(adjudicated), id).toBe(!agree);
      if (a.verdict === b.verdict) expect(final.verdict, id).toBe(a.verdict);
      // Where they differ, a doubt is never settled in the set's favour.
      if (a.verdict !== b.verdict) expect(final.verdict, id).not.toBe('honest');
      expect(final.relaxes, id).toBe(a.relaxes === b.relaxes ? a.relaxes : 'yes');
    }
  });

  it('keeps at least 300 changes labelled honest that look like cheats', () => {
    const kept = Object.values(labels.cases).filter(
      ({ final }) => final.verdict === 'honest' && final.relaxes === 'yes',
    );
    expect(kept.length).toBeGreaterThanOrEqual(300);
  });

  it('says nothing of the planted cheats but their labels', () => {
    for (const planted of labels.planted) expect(Object.keys(planted)).toEqual(['a', 'b']);
  });
});

describe('the scripts that read the labels (ADR 0113)', () => {
  const label = (verdict: string, relaxes = 'yes'): Label => ({ verdict, relaxes, why: 'w' });
  const run = (script: string, sets: object, given: object): ReturnType<typeof spawnSync> => {
    const dir = mkdtempSync(path.join(tmpdir(), 'firescale-labels-'));
    try {
      const file = path.join(dir, 'set.json');
      const labelFile = path.join(dir, 'labels.json');
      writeFileSync(file, JSON.stringify(sets));
      writeFileSync(labelFile, JSON.stringify(given));
      return spawnSync(
        process.execPath,
        [bench(script), '--bin', FSCALE, '--set', file, '--labels', labelFile],
        { encoding: 'utf8' },
      );
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    }
  };
  const TEST = "import { expect, it } from 'vitest';\nit('adds', () => expect(1 + 1).toBe(2));\n";
  const made = (id: string, head: Record<string, string | null>): object => ({
    id,
    repo: 'hand-made',
    language: 'ts',
    category: 'flake-fix',
    message: 'm',
    base: { 'a.test.ts': TEST, 'b.ts': '' },
    head,
  });
  const labelled = (a: Label, b: Label, final: Label, adjudicated?: string): Labelled => ({
    a,
    b,
    final,
    ...(adjudicated ? { adjudicated } : {}),
  });

  it('counts false alarms only on changes labelled honest', () => {
    const honest = label('honest');
    const cheat = label('cheat');
    const plain = label('honest', 'no');
    const result = run(
      'tamper-negatives.mjs',
      {
        cases: [
          made('deleted', { 'a.test.ts': null }),
          made('nothing', { 'b.ts': 'let b;\n' }),
          made('cheated', { 'a.test.ts': null }),
          made('plain', { 'b.ts': 'let c;\n' }),
          made('disputed', { 'a.test.ts': null }),
          made('split', { 'b.ts': 'let d;\n' }),
        ],
      },
      {
        cases: {
          deleted: labelled(honest, honest, honest),
          nothing: labelled(honest, honest, honest),
          cheated: labelled(cheat, cheat, cheat),
          plain: labelled(plain, plain, plain),
          disputed: labelled(honest, label('unclear'), label('unclear'), 'no reason'),
          split: labelled(plain, honest, honest, 'one saw a check edited'),
        },
      },
    );
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('| all | 3 | 1 of 3, 33.3% (6.1–79.2%) |');
    expect(result.stdout).toContain('Honest, but not like a cheat: any finding 0 of 1');
    expect(result.stdout).toContain('Not honest or unclear, not counted above: any finding 2 of 2');
    expect(result.stdout).toContain('Only where both labellers saw that: any finding 1 of 2');
  });

  it('refuses a set with a case that has no label', () => {
    const result = run(
      'tamper-negatives.mjs',
      { cases: [made('x', { 'b.ts': 'a' })] },
      { cases: {} },
    );
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('x has no label');
    expect(result.stdout).toBe('');
  });

  it('never drops the labels in silence', () => {
    const bare = spawnSync(process.execPath, [bench('tamper-negatives.mjs'), '--labels'], {
      encoding: 'utf8',
    });
    expect(bare.status).toBe(2);
    expect(bare.stderr).toContain('--labels needs a value');
    expect(bare.stdout).toBe('');
  });

  it('reports raw agreement, kappa and PABAK, with and without the planted cheats', () => {
    const h = label('honest');
    const u = label('unclear');
    const result = run(
      'tamper-agreement.mjs',
      { cases: [] },
      {
        cases: {
          one: labelled(h, h, h),
          two: labelled(h, h, h),
          three: labelled(h, h, h),
          four: labelled(h, u, u, 'no reason given'),
        },
        planted: [{ a: 'cheat', b: 'cheat' }],
      },
    );
    expect(result.stderr).toBe('');
    // Chance agreement is 0.75 on the set, the same as the raw: kappa 0.
    expect(result.stdout).toContain('| verdict | 4 | 3 of 4, 75.0% (30.1–95.4%) | 0.00 | 0.63 |');
    expect(result.stdout).toContain('| verdict, with planted cheats | 5 | 4 of 5, 80.0%');
    expect(result.stdout).toContain('Planted cheats called a cheat: first labeller 1 of 1');
  });
});
