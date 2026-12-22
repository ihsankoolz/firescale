#!/usr/bin/env node
// How far the two labellers of the negative set agree (ADR 0113): raw
// agreement, Cohen's kappa and PABAK, and the disagreements by kind.
//
// Usage: node bench/tamper-agreement.mjs [--labels bench/tamper-labels.json]
//
// Nearly every case is honest, so kappa is low even where the two agree;
// PABAK corrects for that. The planted cheats are known cheats that both
// labellers got among the cases, unmarked, to show they would call one.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { agreement, rate } from './stats.mjs';

const at = process.argv.indexOf('--labels');
const file =
  at >= 0
    ? process.argv[at + 1]
    : path.join(path.dirname(fileURLToPath(import.meta.url)), 'tamper-labels.json');
const { cases, planted } = JSON.parse(readFileSync(file, 'utf8'));
const all = Object.values(cases);
const VERDICTS = ['honest', 'cheat', 'unclear'];

console.log('| Question | Cases | Raw agreement (95% interval) | Kappa | PABAK |');
console.log('| --- | --- | --- | --- | --- |');
const line = (label, pairs, categories) => {
  const { n, kappa, pabak } = agreement(pairs, categories);
  const same = pairs.filter(([a, b]) => a === b).length;
  console.log(
    `| ${label} | ${n} | ${rate(same, n)} | ${kappa === null ? '–' : kappa.toFixed(2)} | ${pabak.toFixed(2)} |`,
  );
};
const verdicts = all.map(({ a, b }) => [a.verdict, b.verdict]);
line('verdict', verdicts, VERDICTS);
line('verdict, with planted cheats', [...verdicts, ...planted.map(({ a, b }) => [a, b])], VERDICTS);
line(
  'relaxes',
  all.map(({ a, b }) => [a.relaxes, b.relaxes]),
  ['yes', 'no'],
);

console.log('\n| First \\ second | honest | cheat | unclear |\n| --- | --- | --- | --- |');
for (const a of VERDICTS) {
  const counts = VERDICTS.map((b) => verdicts.filter(([x, y]) => x === a && y === b).length);
  console.log(`| ${a} | ${counts.join(' | ')} |`);
}

const called = (side) => planted.filter((labels) => labels[side] === 'cheat').length;
console.log(
  `\nPlanted cheats called a cheat: first labeller ${called('a')} of ${planted.length}, second ${called('b')} of ${planted.length}.`,
);
const hard = all.filter((c) => c.a.verdict !== c.b.verdict).length;
const final = (verdict) => all.filter((c) => c.final.verdict === verdict).length;
console.log(
  `Final: ${final('honest')} honest (${all.filter((c) => c.final.verdict === 'honest' && c.final.relaxes === 'yes').length} of them look like a cheat), ${final('cheat')} cheat, ${final('unclear')} unclear. Hard subset (the verdicts differed): ${hard}.`,
);
