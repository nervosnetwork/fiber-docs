import assert from 'node:assert/strict';
import test from 'node:test';
import { recoveryChannels, recoveredCapacity, hasPendingPayments, fundingTransactionHash } from './channel-recovery.ts';

const ready = {
  channel_id: 'two-way', pubkey: '0xAB', is_one_way: false, created_at: '0x02',
  state: { state_name: 'CHANNEL_READY' },
};
const oneWay = { ...ready, channel_id: 'one-way', is_one_way: true };
const closed = { ...ready, channel_id: 'closed', created_at: '0x04', state: { state_name: 'CLOSED' } };

test('restore separates both kinds of CKB channels and ignores tokens and unrelated peers', () => {
  const channels = [oneWay, closed, { ...ready, funding_udt_type_script: {} }, { ...ready, pubkey: '0xCD' }, ready];
  assert.deepEqual(recoveryChannels(channels, 'ab', false), [ready, closed]);
  assert.deepEqual(recoveryChannels(channels, 'ab', true), [oneWay]);
});

test('shutdown remains visible until the final record appears', () => {
  const closing = { ...ready, state: { state_name: 'SHUTTING_DOWN' } };
  assert.deepEqual(recoveryChannels([closed, closing], 'ab', false), [closing, closed]);
  assert.deepEqual(recoveryChannels([closed], 'ab', false), [closed]);
});

test('pending transfers block closure in either direction', () => {
  assert.equal(hasPendingPayments(ready), false);
  assert.equal(hasPendingPayments({ ...ready, pending_tlcs: [{}] }), true);
  assert.equal(hasPendingPayments({ ...ready, offered_tlc_balance: '0x1' }), true);
  assert.equal(hasPendingPayments({ ...ready, received_tlc_balance: '0x1' }), true);
});

test('recovery only counts confirmed outputs for the funding lock', () => {
  const lock = { args: '0x01', hash_type: 'type', code_hash: '0x02' };
  const transaction = { outputs: [
    { lock, capacity: '0x64' }, { lock, capacity: '0x32' },
    { lock: { ...lock, args: '0x03' }, capacity: '0xff' },
  ] };
  assert.equal(recoveredCapacity(null, lock), null);
  assert.equal(recoveredCapacity({ tx_status: { status: 'pending' }, transaction }, lock), null);
  const tx = { tx_status: { status: 'committed' }, transaction };
  assert.equal(recoveredCapacity(tx, lock), 150n);
  assert.throws(() => recoveredCapacity(tx, { ...lock, code_hash: '0x04' }), /No output/);
});

test('funding link accepts SDK and packed WASM outpoints', () => {
  const hash = '0x' + 'ab'.repeat(32);
  assert.equal(fundingTransactionHash({ tx_hash: hash, index: '0x0' }), hash);
  assert.equal(fundingTransactionHash(hash + '01000000'), hash);
  assert.equal(fundingTransactionHash(null), undefined);
  assert.equal(fundingTransactionHash('0x123'), undefined);
});

test('recovery after a reload verifies the spending input down to the output index', async () => {
  const { fundingOutpoint, spendsFundingOutput } = await import('./channel-recovery.ts');
  const hash = '0x' + 'cd'.repeat(32);
  const tx = { transaction: { inputs: [{ previous_output: { tx_hash: hash, index: '0x1' } }] } };
  assert.equal(spendsFundingOutput(tx, fundingOutpoint(hash + '01000000')), true);
  assert.equal(spendsFundingOutput(tx, fundingOutpoint(hash + '00000000')), false);
  assert.equal(spendsFundingOutput(tx, fundingOutpoint('0x' + 'ac'.repeat(32) + '01000000')), false);
});
