const assert = require('node:assert/strict');
const {
  DEFAULT_SCREENER_SPECS,
  STRATEGY_PRESETS,
  evaluateToken,
  formatCompactUsd,
} = require('../src/lib/screener/scoring.ts');

const now = Date.now();
const base = {
  mint: 'LiveMint111111111111111111111111111111111111',
  symbol: 'LIVE',
  name: 'Live Only Token',
  marketCapUsd: 40_000,
  liquidityUsd: 10_000,
  priceUsd: 0.001,
  bondingCurvePct: 50,
  graduated: false,
  buys5m: 40,
  sells5m: 20,
  volume5mUsd: 5_000,
  priceChange5mPct: 1.2,
  priceChangeH1Pct: 3.4,
  priceChangeH24Pct: 8.9,
  ageMinutes: 30,
  socials: { twitter: 'https://x.com/example', linksLive: true },
  sparkline: [0.001],
  dexId: 'pumpswap',
  source: 'LIVE',
  updatedAt: now,
};

const preset = STRATEGY_PRESETS['anti-rug'];
const result = evaluateToken(base, {
  ...DEFAULT_SCREENER_SPECS,
  preset: preset.id,
  curveSweetSpot: preset.curveSweetSpot,
  weights: preset.weights,
});
assert.equal(result.gatesPassed, true);
assert.equal(result.buySellCountRatio, 2);
assert.ok(result.score >= 0 && result.score <= 100);
assert.equal(result.breakdown.curvePosition !== null, true);
assert.match(result.breakdown.derivedFrom, /DexScreener/);

// No live SOL price -> no curve number, but score is still explicitly derived
// only from the remaining live pillars.
const noCurve = evaluateToken({ ...base, bondingCurvePct: null }, DEFAULT_SCREENER_SPECS);
assert.equal(noCurve.breakdown.curvePosition, null);
assert.ok(noCurve.score >= 0 && noCurve.score <= 100);

// Insufficient 5m trades is not a passing gate and ratio is not fabricated.
const thin = evaluateToken({ ...base, buys5m: 1, sells5m: 0 }, DEFAULT_SCREENER_SPECS);
assert.equal(thin.buySellCountRatio, null);
assert.equal(thin.insufficientData, true);
assert.equal(thin.gatesPassed, false);

assert.equal(formatCompactUsd(1500), '$1.5K');
console.log('screener derivation: 10 assertions passed');
