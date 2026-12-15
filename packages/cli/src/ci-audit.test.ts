import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO } from './test-helpers.js';

// CI runs the release's dependency audit on every pull request and once a
// week, so an advisory is found before a tag, not at it (ADR 0095): pnpm
// audit, and cargo-deny with the same release and deny.toml (ADR 0103).
const workflow = (name: string) => readFile(path.join(REPO, '.github', 'workflows', name), 'utf8');

/** The text of one job: from its key to the next key at the same depth. */
function job(text: string, name: string): string {
  const start = text.indexOf(`\n  ${name}:\n`);
  expect(start, `job ${name}`).toBeGreaterThan(-1);
  const rest = text.slice(start + 1);
  const next = /\n {2}[a-z][a-z-]*:\n/.exec(rest.slice(1));
  return next ? rest.slice(0, next.index + 1) : rest;
}

/** Every `run:` line of a job that calls pnpm audit. */
function auditCommands(jobText: string): string[] {
  return [...jobText.matchAll(/^ +run: (pnpm audit\b.*)$/gm)].map((m) => m[1] ?? '');
}

/** The two crons of ci.yml: the nightly one, and the weekly one (day of month `*`, one day of the week). */
function crons(text: string): { nightly: string; weekly: string } {
  const all = [...text.matchAll(/^ {4}- cron: '([^']+)'$/gm)].map((m) => m[1] ?? '');
  expect(all, 'the crons of ci.yml').toHaveLength(2);
  const weekly = all.filter((c) => /^\d+ \d+ \* \* [0-6]$/.test(c));
  const nightly = all.filter((c) => /^\d+ \d+ \* \* \*$/.test(c));
  expect(weekly, `weekly cron in ${all.join(', ')}`).toHaveLength(1);
  expect(nightly, `nightly cron in ${all.join(', ')}`).toHaveLength(1);
  return { nightly: nightly[0] ?? '', weekly: weekly[0] ?? '' };
}
const weeklyCron = (text: string): string => crons(text).weekly;

/** The steps of a job from `- name: <first>` up to (not including) the step after `- name: <last>`. */
function steps(jobText: string, first: string, last: string): string {
  const start = jobText.indexOf(`- name: ${first}`);
  expect(start, `step ${first}`).toBeGreaterThan(-1);
  const end = jobText.indexOf(`- name: ${last}`, start);
  expect(end, `step ${last}`).toBeGreaterThan(-1);
  const next = jobText.slice(end + 1).search(/\n {6}- /);
  return next === -1 ? jobText.slice(start) : jobText.slice(start, end + 1 + next);
}

describe('.github/workflows/ci.yml: the dependency audit', () => {
  it("runs the release's cargo-deny: the same release, its SHA-256, and the same command (ADR 0103)", async () => {
    // The v0.6.0-rc.3 release run stopped at cargo-deny on advisories and
    // yanked crates that no pull request had been checked for.
    const release = job(await workflow('release.yml'), 'audit');
    const ci = job(await workflow('ci.yml'), 'audit');
    const deny = (text: string) => steps(text, 'Install Rust', 'cargo-deny check');
    expect(deny(release)).toContain('sha256sum --check --strict');
    expect(deny(release)).toMatch(/run: cargo-deny check\n/);
    expect(deny(ci)).toBe(deny(release));
  });

  it('runs exactly the command the release runs', async () => {
    const release = auditCommands(job(await workflow('release.yml'), 'audit'));
    const ci = auditCommands(job(await workflow('ci.yml'), 'audit'));
    expect(release).toEqual(['pnpm audit --audit-level high']);
    expect(ci).toEqual(release);
  });

  it('runs on every pull request, weekly, and by hand, whatever files changed', async () => {
    const text = await workflow('ci.yml');
    const audit = job(text, 'audit');
    const cron = weeklyCron(text);
    expect(audit).toContain(
      `if: \${{ github.event_name == 'pull_request' || github.event.schedule == '${cron}' || github.event_name == 'workflow_dispatch' }}`,
    );
    // Not gated on the `changes` job: a lockfile advisory appears without any change here.
    expect(audit).not.toMatch(/needs:/);
    expect(audit).toMatch(/timeout-minutes: \d+/);
    // The step fails the job: nothing lets it pass on error.
    expect(audit).not.toMatch(/continue-on-error/);
    expect(audit).not.toMatch(/\|\| true/);
  });

  it('fails the required `tests` check when it fails', async () => {
    const tests = job(await workflow('ci.yml'), 'tests');
    expect(tests).toMatch(/needs: \[[^\]]*\baudit\b[^\]]*\]/);
    expect(tests).toContain('audit ${{ needs.audit.result }}');
    const cron = weeklyCron(await workflow('ci.yml'));
    expect(tests).toContain(`github.event.schedule == '${cron}' && 'tests (weekly audit)'`);
    expect(tests).toContain(
      "FAILED: ${{ contains(needs.*.result, 'failure') || contains(needs.*.result, 'cancelled') }}",
    );
  });

  it('the weekly run is the audit only: no test job runs for it', async () => {
    const text = await workflow('ci.yml');
    const { nightly, weekly } = crons(text);
    for (const name of ['linux', 'docs']) {
      expect(job(text, name)).toContain(`github.event.schedule != '${weekly}'`);
    }
    // macOS and Windows run on the nightly schedule only: the cron in on.schedule, so the two cannot drift.
    expect(job(text, 'desktop')).toContain(`github.event.schedule == '${nightly}'`);
    expect(job(text, 'desktop')).not.toContain("github.event_name == 'schedule'");
  });
});
