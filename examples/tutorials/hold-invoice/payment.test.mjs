import test from 'node:test';
import assert from 'node:assert/strict';
import { bookings, canIssueTicket } from './lib/booking.ts';
import { holdProgress } from '../../../components/tutorials/lesson-payments.ts';

test('the seat check supports both collection and cancellation', () => {
  assert.deepEqual(bookings.map(b => canIssueTicket(b.seatsLeft)), [true, false]);
  for (const seats of [-1, 0.5, undefined]) assert.equal(canIssueTicket(seats), false);
});

test('the seller can decide only when the hold reaches the receiver', () => {
  assert.equal(holdProgress('Open', 'Inflight').canDecide, false);
  assert.equal(holdProgress('Received', 'Inflight').canDecide, true);
  assert.equal(holdProgress('Expired', 'Failed').canDecide, false);
});

test('cancelling returns the fare and ends the hold', () => {
  const result = holdProgress('Cancelled', 'Failed');
  assert.equal(result.cancelled, true);
  assert.equal(result.finalized, true);
  assert.equal(result.readyToPay, false);
});
