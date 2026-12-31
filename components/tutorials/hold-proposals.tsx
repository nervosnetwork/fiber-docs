import type { useHeldPayment } from './use-held-payment';
import type { RoutingNodeRuntime } from './payment-kit';
import { HoldDecisionActions, HoldReceipt } from './held-payment-panels';
import styles from './fiber-wasm-quickstart.module.css';
import lesson from './encrypted-data-lesson.module.css';
import multiHop from './multi-hop-lesson.module.css';
import {
  groupVerificationChecks, job, paymentDecision, paymentReceipt, selectVerificationSample,
  summarizeVerification, verificationSamples, verifyResult,
} from '../../examples/tutorials/verified-result-payment/lib/job';

const routeKeys = Object.keys(job.limits) as (keyof typeof job.limits)[];

export function Proposals({ flow, solver }: { flow: ReturnType<typeof useHeldPayment>; solver: RoutingNodeRuntime }) {
  const {
    canDecide: canVerify, finalized, expired, paymentAttempting, missingKey, decide, selectedSampleId, setSelectedSampleId,
  } = flow;
  const selectedSample = verificationSamples.find((sample) => sample.id === selectedSampleId) ?? verificationSamples[0];
  const selectedGroupedChecks = groupVerificationChecks(verifyResult({ ...selectedSample.result }));
  const selectedDecision = paymentDecision({ ...selectedSample.result });

  return (
    <div className={lesson.experiment} aria-label="Check a proposal and release or cancel the payment">
      <div className={lesson.result}>
        <div className={multiHop.sampleGrid} role="radiogroup" aria-label="Solver C’s proposals">
          {verificationSamples.map((sample) => {
            const selected = selectedSampleId === sample.id;
            const title = sample.label;
            const summary = summarizeVerification(sample.result);
            const verdict = summary.passed ? 'Meets all criteria' : summary.message;
            return (
              <label
                key={sample.id}
                className={multiHop.sampleCard}
                data-selected={selected ? 'true' : 'false'}
              >
                <span className={multiHop.sampleCardTop}>
                  <input
                    type="radio"
                    name="verification-sample"
                    aria-label={`${title}, ${verdict}`}
                    value={sample.id}
                    checked={selected}
                    disabled={finalized || expired || paymentAttempting || Boolean(solver.busy)}
                    onChange={() => setSelectedSampleId(selectVerificationSample(selectedSampleId, sample.id))}
                  />
                  <strong>{title}</strong>
                  <span className={multiHop.proposalVerdict} data-passed={summary.passed}>{verdict}</span>
                </span>
                <span className={multiHop.sampleValues}>
                  {routeKeys.map(key => {
                    const amount = sample.result[key];
                    const limit = job.limits[key];
                    const excess = amount - limit;
                    return (
                      <span key={key} data-over-limit={excess > 0}>
                        <small>{key.replace('route', 'Route ')}</small>
                        <b>{amount} CKB</b>
                        <small>{excess > 0 ? `${excess} CKB over` : `Max ${limit} CKB`}</small>
                      </span>
                    );
                  })}
                </span>
              </label>
            );
          })}
        </div>

        <div className={multiHop.criteriaList} aria-label="Verification criteria">
          {selectedGroupedChecks.map((check) => (
            <div key={check.label} className={multiHop.criteriaRow} data-passed={check.passed ? 'true' : 'false'}>
              <i aria-hidden="true">{check.passed ? '✓' : '×'}</i>
              <span>{check.label}</span>
              <strong>{check.rule}</strong>
            </div>
          ))}
        </div>

        {canVerify && missingKey && (
          <p role="alert" className={lesson.feedback}>This tab doesn’t have the release key. You can cancel the payment here and start again.</p>
        )}
        <HoldDecisionActions flow={flow} error={solver.error}>
          <button
            className={!missingKey && selectedDecision.passed ? lesson.primary : multiHop.dangerButton}
            type="button"
            disabled={!canVerify || Boolean(solver.busy)}
            onClick={() => void decide(!missingKey && selectedDecision.passed)}
          >
            {solver.busy
              ? (!missingKey && selectedDecision.passed ? 'Releasing 1 CKB…' : 'Cancelling payment…')
              : missingKey ? 'Cancel and return 1 CKB' : selectedDecision.actionLabel}
          </button>
        </HoldDecisionActions>
      </div>
    </div>
  );
}

export function ProposalReceipt({ flow, busy }: { flow: ReturnType<typeof useHeldPayment>; busy: boolean }) {
  const { settled, cancelled, cancelledWithoutKey, invoiceStatus, invoiceTone, paymentStatus } = flow;
  const receipt = cancelled && cancelledWithoutKey
    ? { ...paymentReceipt('Cancelled'), description: 'You cancelled the payment because this tab didn’t have the release key.', result: 'No decision' }
    : invoiceStatus === 'Paid' || invoiceStatus === 'Cancelled' ? paymentReceipt(invoiceStatus) : null;

  if (!receipt) return null;
  return (
    <HoldReceipt flow={flow} busy={busy} title={receipt.title}>
      <p className={lesson.feedback} style={{ margin: 0 }}>{receipt.description}</p>
      <dl className={`${styles.multiHopOutcomeFacts} ${lesson.resultFacts} ${multiHop.outcomeFactsWide}`}>
        <div className={styles.multiHopOutcomeAmount}>
          <dt>Final payment</dt>
          <dd>{receipt.payment}</dd>
        </div>
        <div>
          <dt>Proposal review</dt>
          <dd className={lesson.resultStatus} data-tone={settled ? 'success' : 'error'}>{receipt.result}</dd>
        </div>
        <div>
          <dt>Invoice status</dt>
          <dd className={lesson.resultStatus} data-tone={invoiceTone}>{invoiceStatus}</dd>
        </div>
        {paymentStatus && (
          <div>
            <dt>Customer A payment</dt>
            <dd className={lesson.resultStatus} data-tone={flow.payerTone}>{paymentStatus}</dd>
          </div>
        )}
      </dl>
    </HoldReceipt>
  );
}
