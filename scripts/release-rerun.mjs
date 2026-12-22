// Whether a release run may start again (ADR 0102).
//
//   node scripts/release-rerun.mjs --version <version> [--marker <dir>] [--marker-listed <n|unknown>] [--any-attempt]
//   node scripts/release-rerun.mjs --version <version> [--marker <dir>] --advice [--tag-push] [--jobs <file>] [--marker-listed <n|unknown>]
//
// --marker names the folder the artifact publish-started was downloaded to,
// if it was: staging uploads it before its first npm publish, so it says a
// publish began even while npm does not show it yet (npm can take minutes).
// --any-attempt checks npm on the first attempt too: the first job uses it,
// so a tag pushed again for a version already on npm is refused at once.
//
// The gate runs first in every job that builds or downloads a package
// tarball. A re-run ("Re-run failed jobs", "Re-run all jobs", one job) of a
// release whose packages are already on npm would rebuild them, or download
// the run's artifacts again, and a rebuilt Windows binary never has the bytes
// npm holds: the MSVC linker stamps each build. So from the second attempt of
// a tag push on, the gate refuses when any of the eight packages of the
// version is on npm, and says to ship a new version. On the first attempt,
// and when nothing is published, it lets the job go on. Staging's marker
// says which attempt wrote it: in that same attempt, its later jobs
// (promotion) go on, since the packages on npm are its own (#159).
//
// --advice never fails: it says, for a run that failed, whether a re-run is
// safe, and writes it to the job summary too. The workflow Release advice
// (ADR 0110) gives it from outside the run, after the run has finished: its
// own event is workflow_run, so --tag-push says that the run it advises on
// was a tag push, and --jobs names a file of that run's jobs (one JSON object
// a line, from the REST API), so that each job GitHub never started (no
// runner picked it up before it was cancelled) is named.
//
// --marker-listed is how many publish-started artifacts the run's list has
// (or "unknown"), so a marker whose download failed never reads as no marker:
// the advice then never says safe, and the gate refuses a later attempt
// (ADR 0125).
//
// Only a tag push publishes; any other run (a rehearsal, a run by hand) is
// let through with a note.
import { existsSync, readFileSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';
import { PACKAGES, ReleaseError, VERSION, isPublished, runScript } from './release-registry.mjs';

let toldTagPush = false;
const isTagPush = () =>
  toldTagPush ||
  (process.env.GITHUB_EVENT_NAME === 'push' && process.env.GITHUB_REF_TYPE === 'tag');

function attempt() {
  const set = Number.parseInt(process.env.GITHUB_RUN_ATTEMPT ?? '1', 10);
  return Number.isFinite(set) && set > 0 ? set : 1;
}

async function onNpm(version) {
  const found = [];
  for (const name of PACKAGES) {
    const published = await isPublished(name, version);
    process.stdout.write(`${published ? 'on npm ' : 'not on npm'}  ${name}@${version}\n`);
    if (published) found.push(`${name}@${version}`);
  }
  return found;
}

async function summary(text) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) await appendFile(file, `${text}\n`);
}

const SHIP_NEW =
  'Ship a new version instead: set it with node scripts/bump-version.mjs <version> in a pull request (a pre-release such as 0.6.0-rc.4 for a pre-release), merge it, and tag the merge commit (RELEASING.md).';

/** True when staging's marker publish-started was downloaded to `dir`. */
const publishStarted = (dir) =>
  dir !== undefined && existsSync(path.join(dir, 'publish-started.txt'));

/**
 * The attempt whose staging wrote the marker of `version` (its first line
 * the version, then `attempt <n>`), or undefined when the marker does not
 * say (written before 0.6.2) or names another version, which counts as an
 * earlier attempt.
 */
function markerAttempt(dir, version) {
  const text = readFileSync(path.join(dir, 'publish-started.txt'), 'utf8');
  if (text.split(/\r?\n/)[0] !== version) return undefined;
  const found = /^attempt (\d+)$/m.exec(text);
  return found ? Number.parseInt(found[1] ?? '', 10) : undefined;
}

async function gate(version, { marker, anyAttempt, listed }) {
  const now = attempt();
  if (!isTagPush()) {
    process.stdout.write(
      `release-rerun: not a tag push (event ${process.env.GITHUB_EVENT_NAME || 'unknown'}): nothing is published here, so any attempt may run.\n`,
    );
    return;
  }
  if (now === 1 && !anyAttempt) {
    process.stdout.write(`release-rerun: attempt 1 of this run: go on.\n`);
    return;
  }
  if (now > 1 && publishStarted(marker)) {
    // Staging of this same attempt published (#159): the packages on npm are
    // the ones this attempt's later jobs (promotion) check and move.
    if (markerAttempt(marker, version) === now) {
      process.stdout.write(
        `release-rerun: attempt ${now}: staging began to publish ${version} in this attempt (its marker publish-started is from attempt ${now}), so the packages on npm are this attempt's own: go on.\n`,
      );
      return;
    }
    throw new ReleaseError(
      `this is attempt ${now} of the release run, and staging began to publish ${version} in an earlier attempt of this run (its marker publish-started is there), so packages may be on npm even if npm does not show them yet. A re-run would build or download them again with other bytes, so nothing was done. Do not re-run this release. ${SHIP_NEW}`,
    );
  }
  if (now > 1 && listed !== undefined && listed !== '0') {
    throw new ReleaseError(
      `this is attempt ${now} of the release run, and ${
        listed === 'unknown'
          ? "the run's artifacts could not be listed, so it is not known whether"
          : 'the run has the marker publish-started, but it could not be downloaded, so it is not known in which attempt'
      } staging began to publish ${version}. Packages may be on npm even if npm does not show them yet, so nothing was done. Do not re-run this release until you have checked by hand: see "When the run gives no answer" in RELEASING.md. If npm has the version: ${SHIP_NEW}`,
    );
  }
  const found = await onNpm(version);
  if (found.length > 0) {
    throw new ReleaseError(
      `this is attempt ${now} of the release run, and ${found.length} of the ${PACKAGES.length} packages of ${version} are already on npm: ${found.join(', ')}. ${now === 1 ? 'A run of a version that is already published' : 'A re-run'} would build or download them again, and a rebuilt package does not have the bytes npm holds (a Windows binary never does), so nothing was done. Do not re-run this release. ${SHIP_NEW}`,
    );
  }
  process.stdout.write(
    `release-rerun: attempt ${now}: none of the ${PACKAGES.length} packages of ${version} is on npm, so this run may start again.\n`,
  );
}

/**
 * The jobs GitHub never started: cancelled, runner_id 0, no runner name and
 * no step (the v0.6.2 run: "The job was not acquired by Runner of type hosted
 * even after multiple attempts"). A skipped job, and a job still waiting when
 * the whole run was cancelled, have runner_id null; a job cancelled while it
 * ran had a runner. Undefined when the file cannot be read.
 */
function neverStarted(file) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
  const names = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '') continue;
    let job;
    try {
      job = JSON.parse(line);
    } catch {
      return undefined;
    }
    // runner_id 0, not null: a job still waiting when the whole run was
    // cancelled has null (run 45986144913), and was not refused a runner.
    if (
      job.conclusion === 'cancelled' &&
      job.runner_id === 0 &&
      !job.runner_name &&
      (job.steps ?? []).length === 0
    ) {
      names.push(String(job.name));
    }
  }
  return names;
}

async function reportJobs(file) {
  const names = neverStarted(file);
  if (names === undefined) {
    const text = `Could not read the list of jobs (${file}), so jobs GitHub never started are not named here: look at the run.`;
    process.stdout.write(`${text}\n`);
    await summary(text);
    return;
  }
  if (names.length === 0) {
    const text = 'Every job of this run that should have run had a runner.';
    process.stdout.write(`${text}\n`);
    await summary(text);
    return;
  }
  // What GitHub reads as the end of an annotation's message, encoded.
  const escaped = (text) => text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  for (const name of names) {
    process.stdout.write(
      `::error title=No runner::GitHub never started the job ${escaped(name)}: it was cancelled before any runner picked it up.\n`,
    );
  }
  const text = `GitHub never started ${names.length} job${names.length === 1 ? '' : 's'} of this run (no runner picked ${names.length === 1 ? 'it' : 'them'} up): ${names.join(', ')}. In the rc.3 and v0.6.2 runs GitHub then skipped every later job, the run's own advice too (ADR 0110).`;
  process.stdout.write(`${text}\n`);
  await summary(`${text}\n\n${names.map((name) => `- ${name}`).join('\n')}\n`);
}

async function advice(version, { marker, jobs, listed }) {
  if (jobs !== undefined) await reportJobs(jobs);
  if (!isTagPush()) {
    const text = 'Not a tag push: nothing was published, so this run is safe to re-run.';
    process.stdout.write(`${text}\n`);
    await summary(text);
    return;
  }
  let found;
  try {
    found = await onNpm(version);
  } catch (error) {
    const text = `Could not read npm (${error instanceof Error ? error.message : String(error)}). Do not re-run this release until you have checked npm for ${version}: if any of its packages is there, ship a new version.`;
    process.stdout.write(`${text}\n`);
    await summary(text);
    return;
  }
  // --marker-listed: how many publish-started artifacts the run's list has,
  // read apart from the download, which may fail on its own (ADR 0110).
  if (listed === 'unknown' && !publishStarted(marker)) {
    const text = `**No answer.** Could not read whether staging began to publish ${version} (the run's artifacts could not be listed), and npm shows ${found.length === 0 ? 'none of its packages' : found.join(', ')}. Do not re-run until you have checked by hand (RELEASING.md, "When the run gives no answer").`;
    process.stdout.write(`${text}\n`);
    await summary(text);
    return;
  }
  const text =
    publishStarted(marker) || (listed !== undefined && listed !== 'unknown' && Number(listed) > 0)
      ? `**Not safe to re-run.** Staging began to publish ${version} (the run's marker publish-started is there), so packages may be on npm though npm does not show ${found.length === 0 ? 'any' : `all of them; it shows ${found.join(', ')}`} yet. ${SHIP_NEW}`
      : found.length === 0
        ? `**Safe to re-run.** None of the ${PACKAGES.length} packages of ${version} is on npm: "Re-run failed jobs" builds and publishes it from the start.`
        : `**Not safe to re-run.** ${found.length} of the ${PACKAGES.length} packages of ${version} are on npm (${found.join(', ')}). A re-run would build them again with other bytes, and it refuses at its first job. ${SHIP_NEW}`;
  process.stdout.write(`${text}\n`);
  await summary(text);
}

async function main() {
  const { values } = parseArgs({
    options: {
      version: { type: 'string' },
      advice: { type: 'boolean', default: false },
      marker: { type: 'string' },
      'any-attempt': { type: 'boolean', default: false },
      'tag-push': { type: 'boolean', default: false },
      jobs: { type: 'string' },
      'marker-listed': { type: 'string' },
    },
    strict: true,
  });
  if (!values.advice && (values['tag-push'] || values.jobs !== undefined)) {
    throw new ReleaseError(
      '--tag-push and --jobs go with --advice: they describe a finished run. The gate goes by its own run.',
    );
  }
  const listed = values['marker-listed'];
  if (listed !== undefined && listed !== 'unknown' && !/^\d+$/.test(listed)) {
    throw new ReleaseError(`--marker-listed is a count or "unknown", not "${listed}".`);
  }
  toldTagPush = values['tag-push'];
  const version = values.version ?? '';
  if (!VERSION.test(version)) {
    throw new ReleaseError(
      `--version must be a plain version such as 1.2.3, not "${version}". Pass the version the run releases.`,
    );
  }
  const marker = values.marker;
  if (values.advice) await advice(version, { marker, jobs: values.jobs, listed });
  else await gate(version, { marker, anyAttempt: values['any-attempt'], listed });
}

await runScript('release-rerun', main);
