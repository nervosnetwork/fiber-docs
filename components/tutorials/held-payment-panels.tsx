import { useState, type ReactNode } from 'react';
import type { Channel, CkbInvoiceStatus, SendPaymentResult } from '@fiber-pay/sdk/browser';
import { heldPaymentRequest, type useHeldPayment } from './use-held-payment';
import { ChannelLiquidity, LiveRpcInspector, ResultHeading, ResultValue, type RoutingNodeRuntime } from './payment-kit';
import { CopyIconButton } from './copy-icon-button';
import { ckbToHex } from './fiber-routing-runtime';
import styles from './fiber-wasm-quickstart.module.css';
import lesson from './encrypted-data-lesson.module.css';
import multiHop from './multi-hop-lesson.module.css';

type Flow = ReturnType<typeof useHeldPayment>;
type Route = { payer: string; receiver: string };
type Panel = {
  flow: Flow;
  busy: boolean;
  routeReady: boolean;
  prerequisite?: { href: string; label: string };
};

export function HoldInvoiceExplanation({ children }: { children: ReactNode }) {
  return (
    <>
      <p>
        A <strong>Hold Invoice</strong> lets the receiver wait before collecting a payment. When the payer sends the money, Fiber locks it until the receiver collects it or cancels the payment. If the hold expires, the money goes back to the payer.
      </p>
      <p>{children}</p>
      <p>
        Your browser creates a secret called the <strong>preimage</strong>. It’s the key that releases the payment.
        The invoice includes a fingerprint of that key, called the <strong>payment hash</strong>.
        Keep this tab open until you settle or cancel the payment. If you refresh, restore both nodes here to continue.
      </p>
    </>
  );
}

export function HoldInvoicePanel({
  flow, amount, payee, routeReady, busy, prerequisite, showPreimage = false, children,
}: Panel & {
  amount: string;
  payee: RoutingNodeRuntime;
  showPreimage?: boolean;
  children?: ReactNode;
}) {
  const editableAmount = Boolean(children);
  const { invoice, invoiceAmount, invoiceStatus, invoiceTone, paymentHash, preimage, invoiceRpcSnapshot,
    recoveryReady, recoveryError, missingKey, readyToPay, create, resetFlow } = flow;
  return (
    <div className={`${lesson.experiment} ${lesson.paymentContent}`} aria-label="Create Hold Invoice">
      {invoice ? (
        <div className={lesson.result}>
          <div role="status"><ResultHeading title="Hold Invoice created" tone="success" /></div>
          <dl className={`${styles.multiHopOutcomeFacts} ${lesson.resultFacts}`}>
            <div className={styles.multiHopOutcomeAmount}>
              <dt>Invoice amount</dt>
              <dd>{invoiceAmount} <span>CKB</span></dd>
            </div>
            {invoiceStatus && (
              <div>
                <dt>Invoice status</dt>
                <dd className={lesson.resultStatus} data-tone={invoiceTone}>{invoiceStatus}</dd>
              </div>
            )}
          </dl>
          <div className={multiHop.invoiceBox}>
            <div className={lesson.copyableValue}>
              <span className={lesson.nodeCardLabel}>Hold Invoice</span>
              <CopyIconButton value={invoice} label="Copy hold invoice" />
            </div>
            <code title={invoice}>{invoice}</code>
          </div>
          <ResultValue label="Payment hash (on the invoice)" value={paymentHash} copyLabel="Copy payment hash" />
          {showPreimage && preimage && (
            <ResultValue label="Preimage (kept in this tab)" value={preimage} copyLabel="Copy preimage" />
          )}
          {!invoiceStatus && (
            <p className={lesson.waitingBanner} role="status">{flow.statusNotice || 'Waiting for the node to confirm the invoice…'}</p>
          )}
          {readyToPay && missingKey && (
            <p className={lesson.feedback}>This tab doesn’t have the preimage. Create a new invoice to continue.</p>
          )}
          {readyToPay && (
            <div className={lesson.actions}>
              {!missingKey && <a className={lesson.resultLink} href="#fund">Continue to payment</a>}
              {(editableAmount || missingKey) && (
                <button type="button" disabled={busy} onClick={() => resetFlow(false)}>Create another Hold Invoice</button>
              )}
            </div>
          )}
          <LiveRpcInspector
            className={multiHop.rpcInspector}
            kind={invoiceRpcSnapshot ? 'response' : 'summary'}
            method="new_invoice"
            request={invoiceRpcSnapshot?.request ?? { amount: ckbToHex(invoiceAmount ?? amount), currency: 'Fibt', payment_hash: paymentHash, hash_algorithm: 'sha256' }}
            response={invoiceRpcSnapshot?.response ?? { invoice_address: invoice, payment_hash: paymentHash, status: invoiceStatus }}
          />
        </div>
      ) : (
        <div className={multiHop.invoiceForm}>
          {children}
          <div className={lesson.actions}>
            <button
              className={lesson.primary}
              type="button"
              disabled={!recoveryReady || !routeReady || busy}
              onClick={() => void create(amount)}
            >
              {payee.busy === 'create hold invoice' ? 'Creating Hold Invoice…' : editableAmount ? 'Create Hold Invoice' : `Create ${amount} CKB Hold Invoice`}
            </button>
          </div>
          {prerequisite && (
            <p className={lesson.prerequisiteHint}><a href={prerequisite.href}>{prerequisite.label}</a></p>
          )}
          {recoveryError && <p role="alert" className={styles.paymentError}>{recoveryError}</p>}
          {payee.error && <p className={styles.paymentError} role="alert">{payee.error}</p>}
        </div>
      )}
    </div>
  );
}

export function HeldRouteBalances({ flow, payer, receiver, from, to }: Route & {
  flow: Flow;
  from: Channel;
  to: Channel;
}) {
  const { before, settled, paymentInFlight, invoiceAmount, paymentFee } = flow;
  const payerBefore = before?.payer.channel_id === from.channel_id ? before.payer : undefined;
  const receiverBefore = before?.payee.channel_id === to.channel_id ? before.payee : undefined;
  const paid = settled && invoiceAmount ? BigInt(ckbToHex(invoiceAmount)) : undefined;
  const total = paid !== undefined && paymentFee !== undefined ? paid + BigInt(paymentFee) : undefined;
  return (
    <>
      <ChannelLiquidity
        label={payer}
        channel={paymentInFlight ? payerBefore ?? from : from}
        before={payerBefore}
        transferred={total}
      />
      <ChannelLiquidity
        label={receiver}
        bottleFirst
        channel={paymentInFlight ? receiverBefore ?? to : to}
        before={receiverBefore}
        transferred={paid}
      />
    </>
  );
}

export function HoldStatusExplanation({ payer, receiver }: Route) {
  return (
    <p>
      While the money is on hold, {payer}’s payment shows <code>Inflight</code> and {receiver}’s invoice shows <code>Received</code>. Neither side can spend the money yet.
    </p>
  );
}

export function HeldPaymentFacts({ flow, payer, receiver, children }: Route & { flow: Flow; children?: ReactNode }) {
  const { invoiceAmount, settled, cancelled, canDecide, paymentStatus, payerTone, invoiceStatus, invoiceTone } = flow;
  return (
    <dl className={`${styles.multiHopOutcomeFacts} ${lesson.resultFacts} ${children ? multiHop.outcomeFactsWide : ''}`}>
      <div className={styles.multiHopOutcomeAmount}>
        <dt>{settled ? 'Amount settled' : cancelled ? 'Amount returned' : canDecide ? 'Held amount' : 'Invoice amount'}</dt>
        <dd>{invoiceAmount} <span>CKB</span></dd>
      </div>
      {paymentStatus && (
        <div>
          <dt>{payer} payment</dt>
          <dd className={lesson.resultStatus} data-tone={payerTone}>{paymentStatus}</dd>
        </div>
      )}
      {invoiceStatus && (
        <div>
          <dt>{receiver} invoice</dt>
          <dd className={lesson.resultStatus} data-tone={invoiceTone}>{invoiceStatus}</dd>
        </div>
      )}
      {children}
    </dl>
  );
}

function PaymentNotice({ flow, payer, receiver }: Route & { flow: Flow }) {
  const { expired, paymentFailed, paymentFailureMessage, paymentAttemptError, paymentInFlight, paymentHeld,
    paymentStatus, invoiceAmount, canDecide, settled, cancelled, statusNotice } = flow;
  if (expired || paymentFailed) {
    return (
      <div className={multiHop.payLiveStatus} role="alert">
        <ResultHeading title={expired ? 'Hold Invoice expired' : 'Payment failed'} tone="error" />
        <p className={lesson.feedback} style={{ margin: 0 }}>
          {expired ? 'Create a new Hold Invoice to continue.' : paymentFailureMessage}
        </p>
      </div>
    );
  }
  if (!paymentInFlight && !paymentHeld && !paymentAttemptError) return null;

  const title = canDecide ? `${invoiceAmount} CKB on hold`
    : settled ? 'Payment settled'
    : cancelled ? 'Payment cancelled'
    : paymentAttemptError ? 'Payment not submitted'
    : !paymentStatus ? 'Waiting for the payment status…'
    : 'Waiting for the invoice to update…';
  const message = settled ? `${receiver} received ${invoiceAmount} CKB.`
    : cancelled ? `${payer} can use the money again.`
    : paymentAttemptError || (paymentInFlight && statusNotice);
  return (
    <div className={`${multiHop.payLiveStatus} ${canDecide ? multiHop.heldPayment : paymentInFlight ? lesson.waitingBanner : ''}`} role="status">
      <ResultHeading heading="h4" title={title}
        tone={canDecide ? 'held' : settled ? 'success' : cancelled || paymentAttemptError ? 'error' : 'pending'} />
      {message && <p className={lesson.feedback} style={{ margin: 0 }}>{message}</p>}
    </div>
  );
}

export function HeldPaymentPanel({
  flow, payer, receiver, routeReady, busy, prerequisite, receiverChannel, payerError, next, amountError, waitingForLiquidity, children,
}: Panel & Route & {
  receiverChannel?: Channel;
  payerError?: string;
  next: { href: string; label: string };
  amountError?: string;
  waitingForLiquidity?: boolean;
  children?: ReactNode;
}) {
  const { invoice, invoiceAmount, paymentHash, paymentStatus, invoiceStatus, paymentFee, paymentAttempting, paymentFailureReason,
    paymentAttemptError, statusNotice, paymentInFlight, paymentFailed, expired, canDecide, readyToPay,
    missingKey, submit, resetFlow } = flow;
  return (
    <div className={lesson.experiment} aria-label={`Put ${payer}’s payment on hold`}>
      {children}
      <div className={lesson.paymentContent}>
        {invoice ? (
          <div className={lesson.result}>
            <HeldPaymentFacts flow={flow} payer={payer} receiver={receiver} />
            <PaymentNotice flow={flow} payer={payer} receiver={receiver} />
            <div className={lesson.actions}>
              {readyToPay && !missingKey && (
                <button className={lesson.primary} type="button" disabled={!routeReady || busy} onClick={() => void submit()}>
                  {paymentAttempting ? 'Placing payment on hold…' : paymentAttemptError ? 'Retry payment' : `Place ${invoiceAmount} CKB on hold`}
                </button>
              )}
              {canDecide && <a className={lesson.resultLink} href={next.href}>{next.label}</a>}
              {(expired || paymentFailed || (readyToPay && missingKey)) && (
                <button type="button" disabled={busy} onClick={() => resetFlow(true)}>Create a new Hold Invoice</button>
              )}
            </div>
            {readyToPay && (missingKey || prerequisite || amountError) && (
              <p className={waitingForLiquidity && !missingKey && !prerequisite ? lesson.waitingBanner : lesson.prerequisiteHint}>
                {missingKey ? 'This tab doesn’t have the preimage needed to release this payment.'
                  : prerequisite ? <a href={prerequisite.href}>{prerequisite.label}</a>
                  : waitingForLiquidity ? amountError
                  : <a href="#hold">{amountError} Create another invoice.</a>}
              </p>
            )}
            {!paymentInFlight && (!invoiceStatus || statusNotice) && (
              <p className={lesson.waitingBanner} role="status">{statusNotice || 'Waiting for the node to confirm the invoice…'}</p>
            )}
            <LiveRpcInspector
              className={multiHop.rpcInspector}
              method="send_payment"
              request={heldPaymentRequest(invoice, receiverChannel)}
              response={paymentStatus ? {
                status: paymentStatus,
                payment_hash: paymentHash,
                receiver_invoice_status: invoiceStatus,
                ...(paymentFailureReason && { failed_error: paymentFailureReason }),
                ...(paymentFee !== undefined && { fee: paymentFee }),
              } : undefined}
            />
          </div>
        ) : (
          <p className={lesson.prerequisiteHint}><a href="#hold">Create a Hold Invoice as {receiver} first.</a></p>
        )}
        {payerError && <p className={styles.paymentError} role="alert">{payerError}</p>}
      </div>
    </div>
  );
}

const paymentStatuses = {
  Created: 'Fiber accepted the payment request and is preparing to send it.',
  Inflight: 'The payer has sent the payment and is waiting for it to settle or fail. A payment on hold stays in this state.',
  Success: 'The receiver claimed the payment and the payer got the preimage.',
  Failed: 'The payment ended without settling. This is expected if the receiver cancelled the invoice.',
} satisfies Record<SendPaymentResult['status'], string>;

const invoiceStatuses = {
  Open: 'The invoice is ready for payment.',
  Received: 'The payment reached the receiver’s node. The receiver can now settle or cancel the hold.',
  Paid: 'The receiver collected the payment.',
  Cancelled: 'The receiver cancelled the invoice. Any money on hold goes back to the payer.',
  Expired: 'The invoice or hold timed out before the receiver collected the payment.',
} satisfies Record<CkbInvoiceStatus, string>;

export function HoldStatusGuide({ payer, receiver }: Route) {
  return (
    <details className={`${lesson.supportingDetails} ${lesson.stageDetails}`}>
      <summary>Payment and invoice statuses</summary>
      {[
        { label: `${payer}’s payment`, statuses: paymentStatuses, href: '/docs/concept/payments/payment-lifecycle' },
        { label: `${receiver}’s invoice`, statuses: invoiceStatuses, href: '/docs/concept/payments/invoice-guide' },
      ].map(({ label, statuses, href }) => (
        <div key={label} className={lesson.stageTableWrap}>
          <table className={`${lesson.stageTable} ${multiHop.statusTable}`}>
            <caption><a className="underline underline-offset-4" href={href} target="_blank" rel="noopener noreferrer">{label}</a></caption>
            <thead><tr><th scope="col">Status</th><th scope="col">Meaning</th></tr></thead>
            <tbody>
              {Object.entries(statuses).map(([status, meaning]) => (
                <tr key={status}><th scope="row"><code>{status}</code></th><td>{meaning}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </details>
  );
}

function QuizFeedback({ correct, children }: { correct: boolean; children: ReactNode }) {
  return (
    <p className={`${lesson.feedback} ${multiHop.quizFeedback}`} role="status" data-passed={correct}>
      <i aria-hidden="true">{correct ? '✓' : '×'}</i>
      <span>{children}</span>
    </p>
  );
}

function HoldPrompt({ flow }: { flow: Flow }) {
  const { invoice, invoiceAmount, expired, paymentFailed, readyToPay, missingKey, paymentAttempting, paymentInFlight, invoiceStatus } = flow;
  const needsNewInvoice = expired || paymentFailed || (readyToPay && missingKey);
  return (
    <p className={lesson.prerequisiteHint}>
      {!invoice ? (
        <a href="#hold">Create a Hold Invoice first.</a>
      ) : (
        <a href="#fund">
          {needsNewInvoice
            ? 'Create a new Hold Invoice to continue.'
            : paymentAttempting || paymentInFlight || !invoiceStatus
              ? 'Check the payment status.'
              : `Put ${invoiceAmount} CKB on hold first.`}
        </a>
      )}
    </p>
  );
}

type DecisionId = 'decide' | 'verify';

export function HoldDecisionStep({ flow, id, title, children }: {
  flow: Flow;
  id: DecisionId;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className={lesson.section} id={id} aria-labelledby={`${id}-step-title`}>
      <h2 id={`${id}-step-title`}>{title}</h2>
      {flow.paymentHeld ? children : <HoldPrompt flow={flow} />}
    </section>
  );
}

export function HoldDecisionActions({ flow, error, children }: { flow: Flow; error?: string; children: ReactNode }) {
  const { canDecide, finalized, decisionRpcSnapshot } = flow;
  return (
    <>
      <div className={lesson.actions}>
        {canDecide && children}
        {finalized && <a className={lesson.resultLink} href="#outcome">View payment outcome</a>}
      </div>
      {canDecide && error && <p className={styles.paymentError} role="alert">{error}</p>}
      {decisionRpcSnapshot && (
        <LiveRpcInspector
          className={multiHop.rpcInspector}
          kind="response"
          method={decisionRpcSnapshot.method}
          request={decisionRpcSnapshot.request}
          response={decisionRpcSnapshot.response}
        />
      )}
    </>
  );
}

export function HoldOutcomeStep({ flow, decisionId, payer, receiver, children }: Route & {
  flow: Flow;
  decisionId: DecisionId;
  children: ReactNode;
}) {
  return (
    <section className={lesson.section} id="outcome" tabIndex={-1} aria-labelledby="outcome-step-title">
      <h2 id="outcome-step-title">Payment outcome</h2>
      {flow.finalized ? (
        <>
          <p>
            {flow.settled ? (
              <>{receiver}’s invoice shows <code>Paid</code>. Once {payer}’s node confirms the payment, it shows <code>Success</code>.</>
            ) : (
              <>{receiver}’s invoice shows <code>Cancelled</code>. {payer} may see <code>Failed</code> because the payment didn’t go through. That’s expected after a cancellation.</>
            )}
          </p>
          {children}
        </>
      ) : flow.paymentHeld ? (
        <p className={lesson.prerequisiteHint}>
          <a href={`#${decisionId}`}>{decisionId === 'verify' ? 'Release' : 'Settle'} or cancel the payment to see the outcome.</a>
        </p>
      ) : <HoldPrompt flow={flow} />}
    </section>
  );
}

export function HoldReceipt({ flow, busy, title, children }: {
  flow: Flow;
  busy: boolean;
  title: string;
  children: ReactNode;
}) {
  const { settled, paymentHash, paymentStatus, paymentFee, invoiceStatus, resetFlow } = flow;
  return (
    <div id="receipt" className={`${lesson.experiment} ${lesson.paymentContent}`} aria-live="polite" aria-label="Payment receipt">
      <div className={lesson.result}>
        <div role="status">
          <ResultHeading heading="h4" title={title} tone={settled ? 'success' : 'error'} />
        </div>
        {children}
        {paymentHash && <ResultValue label="Payment hash" value={paymentHash} copyLabel="Copy payment hash" />}
        <div className={lesson.actions}>
          <button className={lesson.primary} type="button" disabled={busy} onClick={() => resetFlow(true)}>
            Start another payment
          </button>
        </div>
        {paymentHash && (
          <LiveRpcInspector
            className={multiHop.rpcInspector}
            method="get_payment + get_invoice"
            request={{ payment_hash: paymentHash }}
            response={{
              payer_get_payment: paymentStatus ? { status: paymentStatus, fee: paymentFee } : undefined,
              receiver_get_invoice: { status: invoiceStatus },
            }}
          />
        )}
      </div>
    </div>
  );
}

export function HoldQuiz({ question, answers, correctFeedback, incorrectFeedback }: {
  question: ReactNode;
  answers: { label: string; correct: boolean }[];
  correctFeedback: ReactNode;
  incorrectFeedback: ReactNode;
}) {
  const [choice, setChoice] = useState<number>();
  const [checked, setChecked] = useState(false);
  const correct = choice !== undefined && answers[choice].correct;
  return (
    <div className={lesson.subsection} id="check">
      <h3 id="check-title">Check your understanding</h3>
      <div className={lesson.experiment}>
        <fieldset className={lesson.knowledgeCheck}>
          <legend>{question}</legend>
          {answers.map(({ label }, index) => (
            <label key={label}>
              <input
                type="radio"
                name="hold-check"
                value={index}
                checked={choice === index}
                onChange={() => { setChoice(index); setChecked(false); }}
              />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <button className={lesson.primary} disabled={choice === undefined} onClick={() => setChecked(true)} type="button">
          Check answer
        </button>
        {checked && <QuizFeedback correct={correct}>{correct ? correctFeedback : incorrectFeedback}</QuizFeedback>}
      </div>
    </div>
  );
}
