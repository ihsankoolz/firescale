import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { REPO } from './test-helpers.js';

// The read-back after publishing (ADR 0104) has a timeout per registry
// request and a deadline of its own, so a registry that hangs or keeps
// failing ends it, naming what is missing, before the staging job's limit
// does (the fresh review of ADR 0104).

interface Step {
  name: string;
  file: string;
}
interface Registry {
  checkOnRegistry(
    steps: Step[],
    version: string,
    options?: { gaps?: number[]; requestTimeoutMs?: number; deadlineMs?: number },
  ): Promise<void>;
  READBACK_GAPS_MS: number[];
  READBACK_DEADLINE_MS: number;
  REQUEST_TIMEOUT_MS: number;
}
const registry = async () =>
  (await import(path.join(REPO, 'scripts', 'release-registry.mjs'))) as Registry;

/** How each package's version document is answered. */
type Answer = 'ok' | 'hang' | 'slow-503' | 'late';
/** For `late`: the time (Date.now()) from which the package is there. */
let showsAt = 0;
let answers = new Map<string, Answer>();
const integrities = new Map<string, string>();
let server: Server;
let dir = '';
const saved = {
  registry: process.env.FSCALE_NPM_REGISTRY,
  command: process.env.FSCALE_NPM_COMMAND,
  wait: process.env.FSCALE_RELEASE_WAIT_MS,
};

beforeAll(async () => {
  server = createServer((request, response) => {
    const name = decodeURIComponent((request.url ?? '').slice(1).replace(/\/[^/]*$/, ''));
    const answer = answers.get(name) ?? 'ok';
    if (answer === 'hang') return; // never answers
    if (answer === 'late' && Date.now() < showsAt) {
      response.statusCode = 404;
      response.end('{}');
      return;
    }
    if (answer === 'slow-503') {
      setTimeout(() => {
        response.statusCode = 503;
        response.end('{}');
      }, 300);
      return;
    }
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ dist: { integrity: integrities.get(name) } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.FSCALE_NPM_REGISTRY = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.FSCALE_NPM_COMMAND = '';
  // The waits between tries and rounds, shortened as in the other release tests.
  process.env.FSCALE_RELEASE_WAIT_MS = '10';
  dir = await mkdtemp(path.join(tmpdir(), 'fscale-readback-'));
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => void server.close(() => resolve()));
  await rm(dir, { recursive: true, force: true });
  for (const [key, value] of [
    ['FSCALE_NPM_REGISTRY', saved.registry],
    ['FSCALE_NPM_COMMAND', saved.command],
    ['FSCALE_RELEASE_WAIT_MS', saved.wait],
  ] as const) {
    if (value === undefined) Reflect.deleteProperty(process.env, key);
    else process.env[key] = value;
  }
});
afterEach(() => {
  answers = new Map();
  server.closeAllConnections();
});

async function steps(names: string[]): Promise<Step[]> {
  const out: Step[] = [];
  for (const name of names) {
    const file = path.join(dir, `${name.replace(/[@/]/g, '_')}.tgz`);
    await writeFile(file, name);
    integrities.set(name, `sha512-${createHash('sha512').update(name).digest('base64')}`);
    out.push({ name, file });
  }
  return out;
}

describe('scripts/release-registry.mjs: the read-back', () => {
  it(
    'gives up on a registry request that never answers after its timeout, and reads on',
    { timeout: 20_000 },
    async () => {
      const { checkOnRegistry } = await registry();
      answers.set('@firescale/cli-linux-x64', 'hang');
      const started = Date.now();
      const done = checkOnRegistry(
        await steps(['@firescale/cli-linux-x64', 'firescale']),
        '1.2.3',
        {
          gaps: [50, 50],
          requestTimeoutMs: 200,
          deadlineMs: 60_000,
        },
      );
      await expect(done).rejects.toThrow(
        /@firescale\/cli-linux-x64@1\.2\.3 could not be read: could not find out whether @firescale\/cli-linux-x64@1\.2\.3 is on the registry \(no answer within 200ms\)/,
      );
      // Three tries in each of three rounds at 200 ms, and short waits.
      expect(Date.now() - started).toBeLessThan(5_000);
    },
  );

  it(
    'stops at its deadline, naming each package still missing, when every read fails slowly',
    { timeout: 20_000 },
    async () => {
      const { checkOnRegistry } = await registry();
      answers.set('@firescale/sdk', 'slow-503');
      answers.set('firescale', 'hang');
      const started = Date.now();
      const done = checkOnRegistry(await steps(['@firescale/sdk', 'firescale']), '1.2.3', {
        gaps: Array<number>(200).fill(100),
        requestTimeoutMs: 1_000,
        deadlineMs: 1_500,
      });
      await expect(done).rejects.toThrow(
        /the read-back's limit of 1\.5s ran out after [0-9.]+s of reads: 2 of the 2 packages are not as they should be: @firescale\/sdk@1\.2\.3 could not be read: .*; firescale@1\.2\.3 could not be read: /,
      );
      // The deadline, plus at most one request that started before it.
      expect(Date.now() - started).toBeLessThan(4_000);
    },
  );

  it(
    'still reads once more at its deadline, so a package that shows just before it is checked',
    { timeout: 20_000 },
    async () => {
      // The fresh review: a last gap cut short by the deadline must not end
      // the read-back without a read.
      const { checkOnRegistry } = await registry();
      answers.set('firescale', 'late');
      // Real gaps here: the package shows after the second read and before
      // the deadline, which cuts the third gap short.
      process.env.FSCALE_RELEASE_WAIT_MS = '';
      try {
        showsAt = Date.now() + 650;
        await expect(
          checkOnRegistry(await steps(['firescale']), '1.2.3', {
            gaps: [300, 300, 300],
            requestTimeoutMs: 1_000,
            deadlineMs: 700,
          }),
        ).resolves.toBeUndefined();
      } finally {
        process.env.FSCALE_RELEASE_WAIT_MS = '10';
      }
    },
  );

  it('has a request timeout, and a deadline past the gaps that fits the staging job with time to spare', async () => {
    const { READBACK_GAPS_MS, READBACK_DEADLINE_MS, REQUEST_TIMEOUT_MS } = await registry();
    const gaps = READBACK_GAPS_MS.reduce((sum, gap) => sum + gap, 0);
    expect(REQUEST_TIMEOUT_MS).toBeGreaterThanOrEqual(10_000);
    expect(REQUEST_TIMEOUT_MS).toBeLessThanOrEqual(60_000);
    // Every gap is waited, with room for the reads themselves.
    expect(READBACK_DEADLINE_MS).toBeGreaterThan(gaps);
    expect(READBACK_DEADLINE_MS).toBeLessThanOrEqual(gaps + 5 * 60_000);
    // The staging job's limit covers the deadline, with fifteen minutes for
    // the rest of the job (ADR 0104), so the read-back names what is
    // missing before GitHub stops the job.
    const workflow = await readFile(path.join(REPO, '.github', 'workflows', 'release.yml'), 'utf8');
    const staging = workflow.slice(workflow.indexOf('\n  staging:\n'));
    const limit = /timeout-minutes: (\d+)/.exec(staging)?.[1];
    expect(Number(limit) * 60_000).toBeGreaterThanOrEqual(READBACK_DEADLINE_MS + 15 * 60_000);
  });
});
