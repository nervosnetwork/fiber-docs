'use client';

import { useState } from 'react';
import { Exchange, Nodes, Receipt, useDemo } from '../../held-payment-kit/demo';
import { bookings, canIssueTicket } from '../lib/booking';

export default function Page() {
  const [fare, setFare] = useState('1');
  const demo = useDemo('hold-sender-v1', 'hold-receiver-v1', fare);
  const { payment, busy } = demo;

  // Only the receiver can settle a confirmed hold.
  function confirmBooking(seatsLeft: number) {
    return payment.decide(canIssueTicket(seatsLeft));
  }

  return (
    <main>
      <p className="eyebrow">Fiber Testnet</p>
      <h1>Hold a train fare</h1>
      <Nodes demo={demo} labels={['Passenger A', 'Ticket seller C']} />
      <Exchange demo={demo}>
        <label htmlFor="fare">Ticket fare in CKB</label>
        <input id="fare" inputMode="decimal" value={fare} disabled={busy}
          onChange={event => setFare(event.target.value)} />
      </Exchange>

      {payment.canDecide && (
        <section className="card">
          <h2>Confirm the booking</h2>
          {payment.missingKey ? (
            <>
              <p>This tab no longer has the release key. Cancel the hold to return the fare.</p>
              <button disabled={busy} onClick={() => payment.decide(false)}>Cancel payment</button>
            </>
          ) : (
            <div className="grid">
              {bookings.map(booking => (
                <button key={booking.label} disabled={busy} onClick={() => confirmBooking(booking.seatsLeft)}>
                  {booking.label} · {canIssueTicket(booking.seatsLeft) ? 'Collect fare' : 'Cancel payment'}
                </button>
              ))}
            </div>
          )}
        </section>
      )}
      <Receipt demo={demo} />
    </main>
  );
}
