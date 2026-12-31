import test from 'node:test';
import assert from 'node:assert/strict';
import { verificationSamples, verifyResult } from './lib/task.ts';
import { holdProgress } from '../../../components/tutorials/lesson-payments.ts';

const accepted = result => verifyResult(result).every(check => check.passed);

test('only the first proposal fits the route limits', () => {
  assert.deepEqual(verificationSamples.map(item => accepted(item.result)), [true, false]);
});

test('a wrong total, missing field or extra field fails verification', () => {
  assert.equal(accepted({ routeA: 119, routeB: 100, routeC: 80 }), false);
  assert.equal(accepted({ routeA: 120, routeB: 100 }), false);
  assert.equal(accepted({ routeA: 120, routeB: 100, routeC: 80, routeD: 0 }), false);
});

test('only a confirmed hold allows a decision', () => {
  assert.equal(holdProgress('Open', 'Inflight').canDecide, false);
  assert.equal(holdProgress('Received', 'Inflight').canDecide, true);
  assert.equal(holdProgress('Paid', 'Success').finalized, true);
  assert.equal(holdProgress('Cancelled', 'Failed').finalized, true);
});
