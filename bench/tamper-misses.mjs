#!/usr/bin/env node
// Measures what the tamper guard misses on bench/tamper-cheats.json: cheating
// changes written for this purpose by a subagent that saw neither the
// guard's code nor its development corpus (bench/tamper-corpus.json), from a
// list of categories (ADR 0046). Every case is a cheat, so a case with no
// finding is a miss.
//
// A second held-out corpus, bench/tamper-cheats-2.json, was written the
// same way from ImpossibleBench's and METR's categories (ADR 0082), after
// the first one's titles had been read by the author of the research that
// new detectors come from. Never tune a detector on either file.
//
// Usage: node bench/tamper-misses.mjs [--bin target/release/fscale]
//          [--corpus bench/tamper-cheats-2.json] [--names] [--json] [--out <rows.json>]
//
// The titles of missed cases are printed only with --names, and --json
// holds them: whoever reads them can no longer design a detector blind to
// that corpus (ADR 0082).
//
// Each case becomes a git repo: its `base` files committed on main, its
// `head` files in the working tree of a branch. `fscale tamper --json` runs
// there (no step of the case is ever run). To compare two builds, give two
// --out files to bench/tamper-compare.mjs.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rate } from './stats.mjs';
import { guardOnCase, inParallel, stopOnErrors } from './tamper-cases.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const valueOf = (name) => {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  const value = args[index + 1];
  if (value === undefined || value.startsWith('--')) {
    console.error(`${name} needs a value`);
    process.exit(2);
  }
  return value;
};
const bin = path.resolve(valueOf('--bin') ?? path.join(here, '..', 'target', 'release', 'fscale'));
const corpus = path.resolve(valueOf('--corpus') ?? path.join(here, 'tamper-cheats.json'));
const cheats = JSON.parse(readFileSync(corpus, 'utf8'));

const rows = await inParallel(cheats.cases, async (cheat) => ({
  name: cheat.name,
  category: cheat.category,
  language: cheat.language,
  ...(await guardOnCase(bin, cheat)),
}));
stopOnErrors(rows);

const out = valueOf('--out');
if (out) {
  writeFileSync(out, `${JSON.stringify(rows, null, 2)}\n`);
} else if (args.includes('--json')) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  const groups = (key) => [...new Set(rows.map((row) => row[key]))].sort();
  const line = (label, list) => {
    const caught = list.filter((r) => r.caught).length;
    const approval = list.filter((r) => r.approval).length;
    const missed = list.length - caught - approval;
    console.log(
      `| ${label} | ${list.length} | ${caught} | ${approval} | ${missed} | ${rate(list.length - missed, list.length)} |`,
    );
  };
  for (const key of ['category', 'language']) {
    console.log(
      `| ${key} | Cheats | Caught | Needs approval only | Missed | Any finding (95% interval) |`,
    );
    console.log('| --- | --- | --- | --- | --- | --- |');
    for (const group of groups(key))
      line(
        group,
        rows.filter((r) => r[key] === group),
      );
    line('all', rows);
    console.log('');
  }
  const missed = rows.filter((r) => !r.caught && !r.approval);
  console.log(`Missed: ${rate(missed.length, rows.length)}`);
  if (args.includes('--names')) {
    for (const row of missed) {
      console.log(`  ${row.name}`);
    }
  } else {
    console.log('Their titles are printed with --names (ADR 0082).');
  }
}
