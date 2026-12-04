const assert = require('node:assert/strict');
const {
  openPaperPosition,
  closePaperPosition,
  markPriceFor,
} = require('../src/lib/simulationCore.ts');

const base = {
  enabled: false,
  startingBalanceUsdc: 1000,
  cashUsdc: 1000,
  positions: [],
  createdAt: 1,
};

// Disabled means no position.
let result = openPaperPosition(base, {
  kind: 'POLY_YES',
  marketId: 'market-1',
  symbol: 'YES',
  question: 'Live question',
  quantity: 10,
  price: 0.4,
});
assert.equal(result.ok, false);
assert.equal(result.state.positions.length, 0);

// Live quote + enabled paper creates an explicitly simulated position.
const enabled = { ...base, enabled: true };
result = openPaperPosition(enabled, {
  kind: 'POLY_YES',
  marketId: 'market-1',
  symbol: 'YES',
  question: 'Live question',
  quantity: 10,
  price: 0.4,
}, 1234);
assert.equal(result.ok, true);
assert.equal(result.state.cashUsdc, 996);
assert.equal(result.state.positions.length, 1);
assert.equal(result.state.positions[0].simulated, true);
assert.equal(result.state.positions[0].entryPrice, 0.4);

// Marks come only from live inputs; missing quote stays null.
const pos = result.state.positions[0];
assert.equal(markPriceFor(pos, {}), null);
assert.equal(markPriceFor(pos, { yesPrice: 0.55 }), 0.55);
assert.equal(markPriceFor(pos, { tokenPriceUsd: 999 }), null);

// Close realizes PnL at the supplied live mark.
const closed = closePaperPosition(result.state, pos.id, 0.55);
assert.equal(closed.ok, true);
assert.equal(closed.state.positions.length, 0);
assert.equal(closed.state.cashUsdc, 1001.5);
assert.equal(closePaperPosition(result.state, pos.id, 0).ok, false);
assert.equal(closePaperPosition(result.state, pos.id, 0).state.positions.length, 1);

// No overdraft / no fake fills.
const tooBig = openPaperPosition(enabled, {
  kind: 'TOKEN_USD',
  marketId: 'mint',
  symbol: 'TOK',
  question: 'Token',
  quantity: 1_000_000,
  price: 1,
});
assert.equal(tooBig.ok, false);
assert.equal(tooBig.state.positions.length, 0);

console.log('simulation core: 12 assertions passed');
