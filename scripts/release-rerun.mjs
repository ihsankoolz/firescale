// Whether a release run may start again (ADR 0102).
//
//   node scripts/release-rerun.mjs --version <version>            the gate
//   node scripts/release-rerun.mjs --version <version> --advice   what to do
//
// The gate runs first in every job that builds or downloads a package
// tarball. A re-run ("Re-run failed jobs", "Re-run all jobs", one job) of a
// release whose packages are already on npm would rebuild them, or download
// the run's artifacts again, and a rebuilt Windows binary never has the bytes
// npm holds: the MSVC linker stamps each build. So from the second attempt of
// a tag push on, the gate refuses when any of the eight packages of the
// version is on npm, and says to ship a new version. On the first attempt,
// and when nothing is published, it lets the job go on.
//
// --advice never fails: it says, for a run that failed, whether a re-run is
// safe, and writes it to the job summary too.
//
// Only a tag push publishes; any other run (a rehearsal, a run by hand) is
// let through with a note.
import { appendFile } from 'node:fs/promises';
import process from 'node:process';
import { parseArgs } from 'node:util';
import { PACKAGES, ReleaseError, VERSION, isPublished, runScript } from './release-registry.mjs';

const isTagPush = () =>
  process.env.GITHUB_EVENT_NAME === 'push' && process.env.GITHUB_REF_TYPE === 'tag';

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

async function gate(version) {
  const now = attempt();
  if (!isTagPush()) {
    process.stdout.write(
      `release-rerun: not a tag push (event ${process.env.GITHUB_EVENT_NAME || 'unknown'}): nothing is published here, so any attempt may run.\n`,
    );
    return;
  }
  if (now === 1) {
    process.stdout.write(`release-rerun: attempt 1 of this run: go on.\n`);
    return;
  }
  const found = await onNpm(version);
  if (found.length > 0) {
    throw new ReleaseError(
      `this is attempt ${now} of the release run, and ${found.length} of the ${PACKAGES.length} packages of ${version} are already on npm: ${found.join(', ')}. A re-run would build or download them again, and a rebuilt package does not have the bytes npm holds (a Windows binary never does), so nothing was done. Do not re-run this release. ${SHIP_NEW}`,
    );
  }
  process.stdout.write(
    `release-rerun: attempt ${now}: none of the ${PACKAGES.length} packages of ${version} is on npm, so this run may start again.\n`,
  );
}

async function advice(version) {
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
  const text =
    found.length === 0
      ? `**Safe to re-run.** None of the ${PACKAGES.length} packages of ${version} is on npm: "Re-run failed jobs" builds and publishes it from the start.`
      : `**Not safe to re-run.** ${found.length} of the ${PACKAGES.length} packages of ${version} are on npm (${found.join(', ')}). A re-run would build them again with other bytes, and it refuses at its first job. ${SHIP_NEW}`;
  process.stdout.write(`${text}\n`);
  await summary(text);
}

async function main() {
  const { values } = parseArgs({
    options: { version: { type: 'string' }, advice: { type: 'boolean', default: false } },
    strict: true,
  });
  const version = values.version ?? '';
  if (!VERSION.test(version)) {
    throw new ReleaseError(
      `--version must be a plain version such as 1.2.3, not "${version}". Pass the version the run releases.`,
    );
  }
  if (values.advice) await advice(version);
  else await gate(version);
}

await runScript('release-rerun', main);
