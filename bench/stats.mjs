// The statistics of the tamper guard's benchmarks (ADR 0111). Every rate in
// bench/RESULTS.md from 0.7.0 on is written with these, never as a bare
// number. No dependencies, and no randomness that is not seeded.

const Z = 1.959964;

/**
 * The 95% Wilson score interval of k successes in n trials, in percent, or
 * null for no trials. It treats the trials as independent: where many come
 * from one repo, give clusterBootstrap's interval too.
 */
export function wilson(k, n) {
  if (!Number.isInteger(k) || !Number.isInteger(n) || k < 0 || k > n) {
    throw new Error(`Not a count of successes: ${k} of ${n}`);
  }
  if (n === 0) return null;
  const p = k / n;
  const centre = p + (Z * Z) / (2 * n);
  const spread = Z * Math.sqrt((p * (1 - p)) / n + (Z * Z) / (4 * n * n));
  const denominator = 1 + (Z * Z) / n;
  return [
    Math.max(0, (100 * (centre - spread)) / denominator),
    Math.min(100, (100 * (centre + spread)) / denominator),
  ];
}

/** An interval in percent as text: `6.3–18.6%`. */
export const span = (interval) =>
  interval === null ? '–' : `${interval[0].toFixed(1)}–${interval[1].toFixed(1)}%`;

/** A rate as text, with its count and its Wilson interval. */
export const rate = (k, n) =>
  n === 0 ? '–' : `${k} of ${n}, ${((100 * k) / n).toFixed(1)}% (${span(wilson(k, n))})`;

/**
 * The exact two-sided McNemar p-value for two runs on the same items, from
 * the items whose result changed: `lost` one way, `gained` the other.
 */
export function mcnemar(lost, gained) {
  const n = lost + gained;
  if (n === 0) return 1;
  // Sums of C(n, i) / 2^n, in logarithms so that a large n does not overflow.
  let logTerm = -n * Math.LN2;
  let tail = Math.exp(logTerm);
  for (let i = 1; i <= Math.min(lost, gained); i += 1) {
    logTerm += Math.log((n - i + 1) / i);
    tail += Math.exp(logTerm);
  }
  return Math.min(1, 2 * tail);
}

/** A small seeded generator (mulberry32), so a report prints the same twice. */
function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A 95% percentile bootstrap interval, in percent, of the pooled rate
 * (all k over all n), resampling whole clusters: here, repos. Null for fewer
 * than two clusters with trials, where there is nothing to resample. With few
 * clusters it is too narrow, and with no successes it is 0 to 0: read the
 * Wilson interval beside it.
 */
export function clusterBootstrap(clusters, { runs = 10_000, seed = 1 } = {}) {
  const used = clusters.filter((c) => c.n > 0).sort((a, b) => a.n - b.n || a.k - b.k);
  if (used.length < 2) return null;
  const next = random(seed);
  const rates = [];
  for (let run = 0; run < runs; run += 1) {
    let k = 0;
    let n = 0;
    for (let i = 0; i < used.length; i += 1) {
      const cluster = used[Math.floor(next() * used.length)];
      k += cluster.k;
      n += cluster.n;
    }
    rates.push((100 * k) / n);
  }
  rates.sort((a, b) => a - b);
  return [rates[Math.floor(0.025 * runs)], rates[Math.ceil(0.975 * runs) - 1]];
}

/**
 * Agreement of two labellers over [first, second] pairs: raw agreement,
 * Cohen's kappa (null when chance agreement is total, as when both used one
 * label throughout), and PABAK, (c * raw - 1) / (c - 1) for c categories,
 * which does not fall only because one label is rare.
 */
export function agreement(pairs, categories) {
  const n = pairs.length;
  if (n === 0) throw new Error('No pairs of labels');
  for (const label of pairs.flat()) {
    if (!categories.includes(label)) throw new Error(`Not one of the categories: ${label}`);
  }
  const raw = pairs.filter(([a, b]) => a === b).length / n;
  const share = (side, label) => pairs.filter((pair) => pair[side] === label).length / n;
  const chance = categories.reduce((sum, label) => sum + share(0, label) * share(1, label), 0);
  const c = categories.length;
  return {
    n,
    raw,
    kappa: chance === 1 ? null : (raw - chance) / (1 - chance),
    pabak: (c * raw - 1) / (c - 1),
  };
}
