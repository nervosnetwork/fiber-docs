import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getCwbtcSnippets,
  getHoldInvoiceSnippets,
  getMultiHopSnippets,
  getVerifiedResultSnippets,
} from '../lib/tutorial-snippets.ts';

function assertCleanSnippets(snippets, expectedIds) {
  assert.deepEqual(
    snippets.map((snippet) => snippet.id),
    expectedIds,
  );
  for (const snippet of snippets) {
    assert.ok(snippet.code.length > 40, `Expected non-empty code for ${snippet.id}`);
    assert.ok(!snippet.code.includes('#region'), `Unexpected #region marker in ${snippet.id}`);
    assert.ok(!snippet.code.includes('#endregion'), `Unexpected #endregion marker in ${snippet.id}`);
  }
}

test('getMultiHopSnippets loads all multi-hop code regions cleanly', () => {
  assertCleanSnippets(getMultiHopSnippets(), [
    'nodes', 'balance', 'channels', 'liquidity', 'invoice', 'route', 'status',
  ]);
});

test('getHoldInvoiceSnippets loads all hold-invoice code regions cleanly', () => {
  assertCleanSnippets(getHoldInvoiceSnippets(), [
    'nodes', 'balance', 'channels', 'inbound', 'hold', 'payment', 'decide',
  ]);
});

test('getVerifiedResultSnippets loads all verified-result code regions cleanly', () => {
  assertCleanSnippets(getVerifiedResultSnippets(), [
    'nodes', 'balance', 'channels', 'contract', 'hold', 'payment', 'decide',
  ]);
});

test('getCwbtcSnippets loads all cWBTC code regions cleanly', () => {
  assertCleanSnippets(getCwbtcSnippets(), [
    'asset', 'balance', 'channel', 'payment',
  ]);
});

test('every tutorial example points to an existing symbol in its starter project', async () => {
  const { readFileSync } = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  for (const [name, snippets] of [
    ['multi-hop-invoice', getMultiHopSnippets()],
    ['hold-invoice', getHoldInvoiceSnippets()],
    ['verified-result-payment', getVerifiedResultSnippets()],
    ['cwbtc-payment', getCwbtcSnippets()],
  ]) {
    for (const { starter } of snippets) {
      const source = name === 'hold-invoice' || name === 'verified-result-payment'
        ? execFileSync('unzip', ['-p', `public/downloads/fiber-${name}.zip`, `${name}/${starter.path}`], { encoding: 'utf8' })
        : readFileSync(`examples/tutorials/${name}/${starter.path}`, 'utf8');
      assert.ok(source.includes(starter.symbol), `${name}/${starter.path} missing ${starter.symbol}`);
    }
  }
});

test('both tutorials share the payment example and keep invoice creation separate', () => {
  const hold = getHoldInvoiceSnippets();
  const verified = getVerifiedResultSnippets();
  const payment = verified.find(file => file.id === 'payment').code;
  assert.equal(payment, hold.find(file => file.id === 'payment').code);
  assert.match(payment, /sendPayment\(/);
  const invoice = verified.find(file => file.id === 'hold').code;
  assert.match(invoice, /newInvoice\(/);
  assert.doesNotMatch(invoice, /sendPayment\(/);
});
