import type { useHeldPayment } from './use-held-payment';
import { hexToCkb } from './fiber-routing-runtime';
import { ResultHeading, type RoutingNodeRuntime } from './payment-kit';
import { HoldDecisionActions, HeldPaymentFacts, HoldReceipt } from './held-payment-panels';
import lesson from './encrypted-data-lesson.module.css';
import multiHop from './multi-hop-lesson.module.css';

type Payment = ReturnType<typeof useHeldPayment>;

export function BookingDecision({ flow, receiver }: { flow: Payment; receiver: RoutingNodeRuntime }) {
  const { canDecide, decide, missingKey, invoiceAmount } = flow;
  return (
    <div className={lesson.subsection} id="decision">
      <h3 id="decision-title">Choose the booking outcome</h3>
      <p>
        If the seat is available, choose <strong>Settle payment</strong>. The app shares the preimage with Receiver C’s node using <code>settleInvoice()</code> so the seller can collect the fare.
      </p>
      <p>
        If the train is sold out, choose <strong>Cancel payment</strong>. The app calls <code>cancelInvoice()</code> so the passenger can use the money again.
      </p>
      <div className={`${lesson.experiment} ${lesson.paymentContent} ${lesson.result}`} aria-label="Settle or cancel held payment">
        {canDecide && <ResultHeading heading="h4" title={`${invoiceAmount} CKB on hold`} tone="held" />}
        {canDecide && missingKey && (
          <p role="alert" className={lesson.feedback}>This tab doesn’t have the preimage you need to collect the fare. You can still cancel the payment and start again.</p>
        )}
        <HoldDecisionActions flow={flow} error={receiver.error}>
          <button
            className={lesson.primary}
            type="button"
            disabled={missingKey || Boolean(receiver.busy)}
            onClick={() => void decide(true)}
          >
            {receiver.busy === 'settle invoice' ? 'Settling…' : 'Settle payment'}
          </button>
          <button
            className={multiHop.dangerButton}
            type="button"
            disabled={Boolean(receiver.busy)}
            onClick={() => void decide(false)}
          >
            {receiver.busy === 'cancel invoice' ? 'Cancelling…' : 'Cancel payment'}
          </button>
        </HoldDecisionActions>
      </div>
    </div>
  );
}

export function BookingReceipt({ flow, busy }: { flow: Payment; busy: boolean }) {
  const { settled, paymentFee } = flow;
  return (
    <HoldReceipt flow={flow} busy={busy} title={settled ? 'Payment settled' : 'Payment cancelled'}>
      <HeldPaymentFacts flow={flow} payer="Payer A" receiver="Receiver C">
        {settled && (
          <div>
            <dt>Routing fee</dt>
            <dd>{paymentFee !== undefined ? `${hexToCkb(paymentFee)} CKB` : 'Pending'}</dd>
          </div>
        )}
      </HeldPaymentFacts>
    </HoldReceipt>
  );
}
