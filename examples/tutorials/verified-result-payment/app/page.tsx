'use client';

import { Exchange, Nodes, Receipt, useDemo } from '../../held-payment-kit/demo';
import { job, verificationSamples, verifyResult } from '#task';

export default function Page() {
  const demo = useDemo('fiber-verified-result-payment-customer-v1', 'fiber-verified-result-payment-solver-v1', '1', true);
  const { payment, busy } = demo;
  const proposal = verificationSamples.find(item => item.id === payment.selectedSampleId) ?? verificationSamples[0];
  const checks = verifyResult(proposal.result);
  const release = !payment.missingKey && checks.length > 0 && checks.every(check => check.passed);

  function applyVerdict() {
    return payment.decide(release);
  }

  return (
    <main>
      <p className="eyebrow">Fiber Testnet</p>
      <h1>Pay for a verified result</h1>
      <Nodes demo={demo} labels={['Customer A', 'Solver C']} />
      <Exchange demo={demo}>
        <p>Solver fee · 1 CKB</p>
      </Exchange>

      {payment.canDecide && (
        <section className="card">
          <h2>Check Solver C’s proposal</h2>
          <p>Split {job.amount} CKB across three simulated routes. Only the fee and routing costs move on Testnet.</p>
          <div className="grid">
            {verificationSamples.map(({ id, label, result }) => (
              <label key={id} className="proposal">
                <input type="radio" name="proposal" checked={proposal.id === id} disabled={busy}
                  onChange={() => payment.setSelectedSampleId(id)} />
                {label}
                <code>A {result.routeA} · B {result.routeB} · C {result.routeC} CKB</code>
              </label>
            ))}
          </div>
          <div aria-live="polite">
            {checks.map(check => (
              <p key={check.label} className={check.passed ? 'status' : 'failed'}>
                {check.passed ? '✓' : '×'} {check.label}
              </p>
            ))}
          </div>
          {payment.missingKey && <p>This tab no longer has the release key. Cancel the payment to return the fee.</p>}
          <button disabled={busy} onClick={applyVerdict}>
            {release ? 'Release 1 CKB to Solver C' : 'Cancel and return 1 CKB'}
          </button>
        </section>
      )}
      <Receipt demo={demo} />
    </main>
  );
}
