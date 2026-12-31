import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDirectPayment, holdPaymentUpdate, holdProgress, pendingTransfer, previewInboundRoute, readHold, readReleaseKey, saveHold, toHex,
} from '../components/tutorials/lesson-payments.ts';

function storage() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
}

const channel = { channel_id: 'channel', local_balance: '1000000000', remote_balance: '0' };
const hash = '0x' + 'ab'.repeat(32);
const params = { keysend: true, amount: '0x5f5e100' };

test('a failed hold reports Fiber’s reason only for the matching payment hash', () => {
  const failed = { payment_hash: hash, status: 'Failed', failed_error: 'TemporaryChannelFailure', fee: '0x0' };
  assert.deepEqual(holdPaymentUpdate(hash, failed), {
    status: 'Failed', failure: 'TemporaryChannelFailure', fee: undefined,
  });
  assert.equal(holdPaymentUpdate('0x' + 'cd'.repeat(32), failed), undefined);
  assert.equal(holdPaymentUpdate(hash, { ...failed, failed_error: undefined }).failure, undefined);
  assert.deepEqual(holdPaymentUpdate(hash, { ...failed, status: 'Success' }), {
    status: 'Success', fee: '0x0', failure: undefined,
  });
});

test('a hold survives reload with a verified tab-only release key and the requested amount', async () => {
  const local = storage(), tab = storage();
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const digest = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', secret)));
  const record = { hash: digest, amount: '2.5', invoice: 'fibt-test', submitted: true, sample: 'over-route-a' };
  saveHold(local, 'pair', { ...record, preimage: toHex(secret) });
  tab.setItem('pair', toHex(secret));
  assert.deepEqual(readHold(local, 'pair'), record);
  assert.equal(readHold(local, 'different-pair'), null);
  assert.equal(await readReleaseKey(tab, 'pair', digest), toHex(secret));
  assert.equal(await readReleaseKey(tab, 'pair', hash), '');
  assert.equal(await readReleaseKey(storage(), 'pair', digest), '');
  assert.ok(!local.getItem('pair').includes(toHex(secret)));
});

test('a pending direct payment cannot be repeated after reload or a failed status check', async () => {
  const local = storage();
  let sends = 0;
  let status;
  const node = {
    async sendPayment() {
      sends++;
      assert.equal(JSON.parse(local.getItem('cwbtc')).status, 'Unconfirmed');
      return { status: 'Inflight', payment_hash: hash };
    },
    async getPayment({ payment_hash }) {
      assert.equal(payment_hash, hash);
      if (!status) throw Error('Timeout');
      return { status, payment_hash, fee: '0x0' };
    },
  };
  const create = () => createDirectPayment(node, local, 'cwbtc', () => {});
  const first = create();
  await first.send('1', channel, params);
  first.dispose();
  const restored = create();
  assert.deepEqual(restored.current().before, channel);
  await assert.rejects(restored.check(), /Timeout/);
  await restored.send('1', channel, params);
  status = 'Inflight';
  await restored.check();
  await restored.send('1', channel, params);
  assert.equal(sends, 1);
  status = 'Success';
  await restored.check();
  assert.equal(pendingTransfer(restored.current()), false);
  assert.equal(create().current().status, 'Success');
  assert.equal(sends, 1);
});

test('a lost keysend response is matched by the unique request tag, never by amount alone', async () => {
  const local = storage();
  let tag;
  let sends = 0;
  const history = [{ status: 'Success', payment_hash: hash }];
  const node = {
    async sendPayment({ custom_records }) {
      tag = custom_records['0x1'];
      sends++;
      throw Error('Connection closed');
    },
    async listPayments() { return { payments: history }; },
  };
  const create = () => createDirectPayment(node, local, 'inbound', () => {});
  await assert.rejects(create().send('5', channel, params), /Connection closed/);
  const restored = create();
  await restored.check();
  assert.equal(pendingTransfer(restored.current()), true);
  await restored.send('5', channel, params);
  assert.equal(sends, 1);
  history.push({ status: 'Failed', payment_hash: hash, custom_records: { '0x1': tag } });
  await restored.check();
  assert.equal(restored.current().status, 'Failed');
  await assert.rejects(restored.send('5', channel, params), /Connection closed/);
  assert.equal(sends, 2);
});

test('invalid or inaccessible progress never authorizes a new transfer', async () => {
  const local = storage();
  local.setItem('hold', '{}');
  assert.throws(() => readHold(local, 'hold'));
  assert.throws(() => createDirectPayment({}, local, 'hold', () => {}));
  let sent = false;
  const controller = createDirectPayment({ sendPayment() { sent = true; } }, local, 'fresh', () => {});
  local.setItem = () => { throw Error('Quota exceeded'); };
  await assert.rejects(controller.send('1', channel, params), /Quota exceeded/);
  assert.equal(sent, false);
});

test('zero outbound liquidity stops inbound preparation at a dry run', async () => {
  const requests = [];
  const node = {
    async sendPayment(request) {
      requests.push(request);
      throw Error('Send payment error: Failed to build route, Insufficient balance: max outbound liquidity 0 is insufficient, required amount: 500000000');
    },
  };
  const payment = { keysend: true, target_pubkey: 'bottle', amount: '0x1dcd6500' };
  await assert.rejects(previewInboundRoute(node, payment), /max outbound liquidity 0/);
  assert.deepEqual(requests, [{ ...payment, dry_run: true }]);
  assert.equal(payment.dry_run, undefined);
});

test('a hold is ready for a decision only after the receiver confirms it', () => {
  assert.equal(holdProgress(undefined, undefined).readyToPay, false);
  const open = holdProgress('Open', undefined);
  assert.equal(open.readyToPay, true);
  assert.equal(open.canDecide, false);
  const pending = holdProgress('Open', 'Inflight');
  assert.equal(pending.readyToPay, false);
  assert.equal(pending.paymentInFlight, true);
  assert.equal(pending.canDecide, false);
  const received = holdProgress('Received', 'Inflight');
  assert.equal(received.canDecide, true);
  assert.equal(received.paymentHeld, true);
  assert.equal(received.finalized, false);
  const paid = holdProgress('Paid', 'Success');
  assert.equal(paid.canDecide, false);
  assert.equal(paid.finalized, true);
  assert.equal(paid.paymentInFlight, false);
});

test('cancelled holds are complete even if the payer reports Failed', () => {
  const cancelled = holdProgress('Cancelled', 'Failed');
  assert.equal(cancelled.finalized, true);
  assert.equal(cancelled.paymentFailed, false);
  assert.equal(cancelled.paymentInFlight, false);
  assert.equal(holdProgress('Open', 'Failed').paymentFailed, true);
  assert.equal(holdProgress('Expired', 'Inflight').paymentInFlight, false);
});

test('waiting for Fiber after submission or restore does not allow a second payment', () => {
  for (const invoice of [undefined, 'Open']) {
    const waiting = holdProgress(invoice, undefined, true);
    assert.equal(waiting.readyToPay, false);
    assert.equal(waiting.paymentInFlight, true);
    assert.equal(waiting.canDecide, false);
    assert.equal(waiting.paymentFailed, false);
  }
  assert.equal(holdProgress('Open', undefined, false).paymentInFlight, false);
  assert.equal(holdProgress('Open', 'Created').readyToPay, false);
  assert.equal(holdProgress('Received', undefined, true).canDecide, true);
});
