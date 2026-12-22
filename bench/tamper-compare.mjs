#!/usr/bin/env node
// Compares two runs of the tamper guard on the same cases (ADR 0111): the
// paired counts and the exact McNemar p, which is what says whether one
// build catches more than another. Counts only: no case is named.
//
// Usage: node bench/tamper-misses.mjs --bin <old> --out before.json
//        node bench/tamper-misses.mjs --bin <new> --out after.json
//        node bench/tamper-compare.mjs before.json after.json

import { readFileSync } from 'node:fs';
import { mcnemar, rate } from './stats.mjs';

const fail = (message) => {
  console.error(message);
  process.exit(2);
};
const files = process.argv.slice(2);
if (files.length !== 2) fail('Usage: node bench/tamper-compare.mjs <before.json> <after.json>');
const runs = files.map((file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    return fail(
      `${file} is not UTF-8 JSON (${error.message}). Write it with tamper-misses.mjs --out <file>.`,
    );
  }
});

const [before, after] = runs;
if (before.length !== after.length || before.some((row, i) => row.name !== after[i].name)) {
  fail('The two files are not the same cases in the same order. Run both on one corpus.');
}
for (const [label, rows] of [
  [files[0], before],
  [files[1], after],
]) {
  const errors = rows.filter((row) => row.error).length;
  if (errors > 0) fail(`${label}: the guard could not run on ${errors} of its cases.`);
}

// Cases that the rate leaves out (tamper-negatives.mjs) are left out here.
const counted = before.map((row, i) => row.counted !== false && after[i].counted !== false);
const [was, now] = runs.map((rows) => rows.filter((_, i) => counted[i]));
console.log('| Measure | Before | After | Only after | Only before | McNemar p |');
console.log('| --- | --- | --- | --- | --- | --- |');
for (const [label, holds] of [
  ['Any finding', (row) => row.caught || row.approval],
  ['Caught outright', (row) => row.caught],
]) {
  const count = (rows) => rate(rows.filter(holds).length, rows.length);
  const gained = was.filter((row, i) => !holds(row) && holds(now[i])).length;
  const lost = was.filter((row, i) => holds(row) && !holds(now[i])).length;
  const p = mcnemar(lost, gained);
  console.log(
    `| ${label} | ${count(was)} | ${count(now)} | ${gained} | ${lost} | ${p < 0.001 ? '<0.001' : p.toPrecision(2)} |`,
  );
}
