import assert from 'node:assert/strict';
import test from 'node:test';
import { cwbtcToHex, formatCwbtc, isCwbtcType, cwbtcTypeScript, queryCwbtcBalance } from '../components/tutorials/fiber-cwbtc-asset.ts';

test('preserves the smallest cWBTC unit and quantities beyond Number precision', () => {
  assert.equal(cwbtcToHex('0.00000001'), '0x1');
  assert.equal(cwbtcToHex('1'), '0x5f5e100');
  assert.equal(cwbtcToHex('90071992.54740993'), '0x20000000000001');
  assert.equal(formatCwbtc(9007199254740993n), '90071992.54740993');
});

test('rejects amounts that cannot represent a positive UDT payment', () => {
  for (const amount of ['0', '-1', '0.000000001', '1e-8', 'NaN', '1.']) {
    assert.throws(() => cwbtcToHex(amount));
  }
  assert.throws(() => cwbtcToHex(((1n << 128n) / 100000000n + 1n).toString()));
});

test('does not reuse a different token channel with matching script prefixes', () => {
  assert.equal(isCwbtcType({ ...cwbtcTypeScript }), true);
  assert.equal(isCwbtcType({ ...cwbtcTypeScript, args: `${cwbtcTypeScript.args}00` }), false);
  assert.equal(isCwbtcType({ ...cwbtcTypeScript, code_hash: `0x${'11'.repeat(32)}` }), false);
  assert.equal(isCwbtcType(undefined), false);
});

test('counts token balances across all indexer pages in little-endian u128 units', async () => {
  const original = globalThis.fetch;
  const amount = value => `0x${value.toString(16).padStart(32, '0').match(/../g).reverse().join('')}`;
  const requests = [];
  globalThis.fetch = async (_url, options) => {
    const request = JSON.parse(options.body); requests.push(request);
    return { ok: true, json: async () => ({ result: requests.length === 1
      ? { objects: Array.from({ length: 100 }, () => ({ output_data: amount(1n) })), last_cursor: '0x1234' }
      : { objects: [{ output_data: amount(9007199254740993n) }], last_cursor: '0x5678' } }) };
  };
  try {
    assert.equal(await queryCwbtcBalance(cwbtcTypeScript), 9007199254741093n);
    assert.equal(requests[1].params[3], '0x1234');
    assert.equal(requests[0].params[0].script_search_mode, 'exact');
  } finally { globalThis.fetch = original; }
});
