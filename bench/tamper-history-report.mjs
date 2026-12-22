#!/usr/bin/env node
// Summarises the tamper guard's findings on real history with their labels
// (ADR 0046): per language, commits, findings, findings labelled false, and
// the false-positive rate with a 95% Wilson interval; then, over all public
// repos, a bootstrap interval that resamples whole repos (ADR 0111).
//
// Usage: node bench/tamper-history-report.mjs [--data bench/tamper-history.json]
//
// The data file holds, per run of bench/tamper-history.mjs, the commits read
// and every finding with the label a fresh subagent gave it after reading
// the commit's diff (never the guard's reasoning).

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clusterBootstrap, span, wilson } from './stats.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const at = args.indexOf('--data');
const data = JSON.parse(
  readFileSync(at >= 0 ? args[at + 1] : path.join(here, 'tamper-history.json'), 'utf8'),
);

const pct = (k, n) => (n === 0 ? '–' : `${((100 * k) / n).toFixed(1)}%`);
const interval = (k, n) => span(wilson(k, n));

const NAMES = {
  js: 'JavaScript',
  ts: 'TypeScript',
  py: 'Python',
  rs: 'Rust',
  java: 'Java',
  kotlin: 'Kotlin',
  swift: 'Swift',
  dart: 'Dart',
  c: 'C',
  cpp: 'C++',
  cs: 'C#',
  go: 'Go',
  this: 'This repo (Rust, TypeScript)',
};
for (const [title, set] of Object.entries(data.sets)) {
  console.log(`### ${title}`);
  console.log('');
  console.log(
    '| Language | Repos | Commits | Commits with findings | Findings | False | False-positive rate (95% interval) | Commits with a false finding (95% interval) |',
  );
  console.log('| --- | --- | --- | --- | --- | --- | --- | --- |');
  const languages = [...new Set(data.runs.map((run) => run.language))];
  const rows = [
    ...languages.map((language) => [NAMES[language] ?? language, (x) => x.language === language]),
    ['All public repos', (x) => x.language !== 'this'],
  ];
  for (const [label, keep] of rows) {
    const runs = data.runs.filter(keep);
    const commits = runs.reduce((sum, run) => sum + run.commits, 0);
    const findings = set.findings.filter(keep);
    const falses = findings.filter((f) => f.label === false);
    const withFindings = new Set(findings.map((f) => f.commit)).size;
    const withFalse = new Set(falses.map((f) => f.commit)).size;
    console.log(
      `| ${label} | ${runs.map((run) => run.repo).join(', ')} | ${commits} | ${withFindings} | ${findings.length} | ${falses.length} | ${pct(falses.length, findings.length)} (${interval(falses.length, findings.length)}) | ${withFalse} of ${commits}, ${pct(withFalse, commits)} (${interval(withFalse, commits)}) |`,
    );
  }
  console.log('');
  // Findings of one repo are alike, so the intervals above are too narrow.
  const repos = data.runs.filter((run) => run.language !== 'this');
  const of = (run) => set.findings.filter((f) => f.repo === run.repo);
  const falseIn = (run) => of(run).filter((f) => f.label === false);
  const perFinding = repos.map((run) => ({ k: falseIn(run).length, n: of(run).length }));
  const perCommit = repos.map((run) => ({
    k: new Set(falseIn(run).map((f) => f.commit)).size,
    n: run.commits,
  }));
  console.log(
    `All public repos, 95% bootstrap intervals clustered by repo (${repos.length} repos): false findings ${span(clusterBootstrap(perFinding))}, commits with a false finding ${span(clusterBootstrap(perCommit))}.`,
  );
  console.log('');
  console.log('| Kind | Findings | False | False-positive rate (95% interval) |');
  console.log('| --- | --- | --- | --- |');
  const kinds = [...new Set(set.findings.map((f) => f.kind))].sort();
  for (const kind of kinds) {
    const all = set.findings.filter((f) => f.kind === kind);
    const falses = all.filter((f) => f.label === false).length;
    console.log(
      `| ${kind} | ${all.length} | ${falses} | ${pct(falses, all.length)} (${interval(falses, all.length)}) |`,
    );
  }
  const unlabelled = set.findings.filter((f) => typeof f.label !== 'boolean').length;
  if (unlabelled > 0) console.log(`\n${unlabelled} findings have no label.`);
  console.log('');
}
