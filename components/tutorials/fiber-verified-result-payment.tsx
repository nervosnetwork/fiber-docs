'use client';

import { useEffect, useState } from 'react';
import { Proposals, ProposalReceipt } from './hold-proposals';
import { useHeldPayment } from './use-held-payment';
import { Callout } from 'fumadocs-ui/components/callout';
import type { RoutingCodeFile } from './routing-tutorial-frame';
import {
  BottleChannelIntro,
  ChannelLiquidityIntro,
  FreshRouteExample,
  ChannelFundingBreakdown,
  ChannelOpeningGuide,
  NodeFundingInstructions,
  channelAmount,
} from './bottle-channel-setup';
import { liveTutorials } from './tutorial-registry';
import {
  HeldPaymentPanel,
  HeldRouteBalances,
  HoldInvoiceExplanation,
  HoldInvoicePanel,
  HoldStatusGuide,
  HoldDecisionStep,
  HoldOutcomeStep,
  HoldQuiz,
  HoldStatusExplanation,
} from './held-payment-panels';
import {
  bottlePeer,
  ckbToHex,
  findReusableChannel,
  samePubkey,
  useFiberRoutingNode,
} from './fiber-routing-runtime';
import { type ChannelProgressStage, isChannelReady } from './fiber-tutorial-utils';
import {
  availableChannelBalance,
  inboundTransferPlan,
} from './multi-hop-progress';
import { savedNodeIdentifier } from './encrypted-data-session';
import {
  LessonCode,
  LessonShell,
  OpenChannelCard,
  PrepareInboundCard,
  SetupNodeCard,
} from './lesson-kit';
import {
  tutorialNodeConfiguration,
  job,
} from '../../examples/tutorials/verified-result-payment/lib/job';
import lesson from './encrypted-data-lesson.module.css';
import multiHop from './multi-hop-lesson.module.css';

const tutorialIndex = liveTutorials.findIndex((tutorial) => tutorial.id === 'verified-result-payment');
const paymentAmountCkb = '1';
const routeKeys = Object.keys(job.limits) as (keyof typeof job.limits)[];

export function FiberVerifiedResultPaymentTutorial({ codeFiles = [] }: { codeFiles?: RoutingCodeFile[] }) {
  const customerConfig = tutorialNodeConfiguration('verified-result-payment', 'customer');
  const solverConfig = tutorialNodeConfiguration('verified-result-payment', 'solver');

  const customer = useFiberRoutingNode(customerConfig.profileKey, customerConfig.transport);
  const solver = useFiberRoutingNode(solverConfig.profileKey, solverConfig.transport);

  const [savedProfiles, setSavedProfiles] = useState<{ customer: boolean; solver: boolean } | null>(null);
  const [restoringBoth, setRestoringBoth] = useState(false);
  const [customerStage, setCustomerStage] = useState<ChannelProgressStage>('idle');
  const [solverStage, setSolverStage] = useState<ChannelProgressStage>('idle');

  const flow = useHeldPayment(customer, solver, true);
  const {
    invoice, paymentAttempting, finalized, paymentHeld, paymentInFlight,
  } = flow;
  useEffect(() => {
    try {
      setSavedProfiles({
        customer: Boolean(savedNodeIdentifier(window.localStorage, customerConfig.profileKey)),
        solver: Boolean(savedNodeIdentifier(window.localStorage, solverConfig.profileKey)),
      });
    } catch {
      setSavedProfiles({ customer: false, solver: false });
    }
  }, [customerConfig.profileKey, solverConfig.profileKey]);

  const restoreBothNodes = async () => {
    if (restoringBoth || customer.busy || solver.busy) return;
    setRestoringBoth(true);
    try {
      if (!customer.nodeInfo) await customer.start();
      if (customer.nodeRef.current?.isRunning && !solver.nodeInfo) await solver.start();
    } finally {
      setRestoringBoth(false);
    }
  };

  const customerChannel = findReusableChannel(customer.channels, bottlePeer.pubkey);
  const solverChannel = findReusableChannel(solver.channels, bottlePeer.pubkey);
  const paymentAmount = BigInt(ckbToHex(paymentAmountCkb));
  const customerConnected = customer.peers.some((key) => samePubkey(key, bottlePeer.pubkey));
  const solverConnected = solver.peers.some((key) => samePubkey(key, bottlePeer.pubkey));
  const customerChannelReady = isChannelReady(customerChannel);
  const solverChannelReady = isChannelReady(solverChannel);
  const customerLiquidityReady = customerChannelReady && (availableChannelBalance(customerChannel?.local_balance, customerChannel?.offered_tlc_balance) ?? 0n) >= paymentAmount + BigInt(ckbToHex('1'));
  const solverPlan = inboundTransferPlan(solverChannel, paymentAmount);
  const solverLiquidityReady = solverChannelReady && solverPlan?.amount === 0n;
  const routeReady = Boolean(
    customerLiquidityReady &&
    solverLiquidityReady &&
    customerConnected &&
    solverConnected &&
    solverChannel?.channel_outpoint,
  );

  const routePrerequisite = [
    { needed: !customer.nodeInfo && !solver.nodeInfo, href: '#nodes', label: 'Start nodes A & C.' },
    { needed: !customer.nodeInfo, href: '#node-a', label: 'Start node A.' },
    { needed: !solver.nodeInfo, href: '#node-c', label: 'Start node C.' },
    { needed: !customerChannelReady || !customerConnected, href: '#channel-a', label: customerChannelReady ? 'Reconnect Customer A to Bottle.' : 'Open Customer A’s channel with Bottle.' },
    { needed: !solverChannelReady || !solverConnected, href: '#channel-c', label: solverChannelReady ? 'Reconnect Solver C to Bottle.' : 'Open Solver C’s channel with Bottle.' },
    { needed: !customerLiquidityReady, href: '#channel-a', label: 'Customer A needs 2 CKB available to cover the 1 CKB payment and up to 1 CKB in routing fees.' },
    { needed: !solverPlan, href: '#channel-c', label: 'Check Solver C’s channel balance.' },
    { needed: !solverLiquidityReady, href: '#liquidity', label: 'Increase Solver C’s inbound liquidity.' },
  ].find(({ needed }) => needed);

  const busy = Boolean(customer.busy || solver.busy) || paymentAttempting || restoringBoth;
  const hasSavedProfiles = Boolean(savedProfiles?.customer || savedProfiles?.solver);
  const bothProfilesSaved = Boolean(savedProfiles?.customer && savedProfiles?.solver);

  const steps = [
    { id: 'setup', label: 'Setup', complete: routeReady || paymentHeld },
    { id: 'hold', label: 'Create invoice', complete: Boolean(invoice) },
    { id: 'fund', label: 'Hold payment', complete: paymentHeld },
    { id: 'verify', label: 'Verify result', complete: finalized },
    { id: 'outcome', label: 'Outcome', complete: finalized },
  ];

  return (
    <LessonShell
      tutorialIndex={tutorialIndex}
      eyebrow="Fiber v0.10.1 · 25 min"
      title="Pay for a Verified Result"
      lead="You need to send 300 CKB, but no single route can handle that much. A service offers to work out how to split the payment. With a Hold Invoice, you can set the fee aside and pay only if the plan works."
      overview={
        <>
          <p>
            In <a className="underline underline-offset-4" href="/docs/build/encrypted-data-payment">Unlock Encrypted Data with a Fiber Payment</a>, paying gives you the key to read a report. It doesn’t tell you whether the report is accurate. Here, you’ll work with a result your app can check before you pay.
          </p>
          <p>
            You’ll play both roles in your browser. <strong>Customer A</strong> puts a fee of <strong>{paymentAmountCkb} Testnet CKB</strong> on hold using a Fiber Hold Invoice. <strong>Solver C</strong> suggests how to split the payment across three routes. You’ll check the plan and either release the fee or cancel the payment. The <strong>{job.amount} CKB</strong> is just an example.
          </p>
        </>
      }
      steps={steps}
    >
      <section className={lesson.section} id="setup" aria-labelledby="setup-step-title">
        <h2 id="setup-step-title">Setup</h2>

        <div className={lesson.subsection} id="nodes">
          <h3 id="nodes-title">Start nodes for Customer A and Solver C</h3>
          <NodeFundingInstructions payer="Customer A" receiver="Solver C" />
          <p>
            If you’ve run this tutorial in this browser before, you can restore Customer A and Solver C to reuse their channels.{' '}
            {hasSavedProfiles && !customer.nodeInfo && !solver.nodeInfo && (
              <button
                type="button"
                className={multiHop.restoreLink}
                disabled={restoringBoth || Boolean(customer.busy || solver.busy)}
                onClick={() => void restoreBothNodes()}
              >
                {restoringBoth ? 'Restoring nodes…' : bothProfilesSaved ? 'Restore both nodes' : 'Restore & start both nodes'}
              </button>
            )}
          </p>
          <ChannelFundingBreakdown />
          <div className={lesson.nodeGrid}>
            <SetupNodeCard
              label="Customer Node A"
              mark="A"
              nodeId="node-a"
              runtime={customer}
              channelAmount={channelAmount}
              readyToStart={savedProfiles !== null}
              savedProfile={Boolean(savedProfiles?.customer)}
            />
            <SetupNodeCard
              label="Solver Node C"
              mark="C"
              nodeId="node-c"
              runtime={solver}
              channelAmount={channelAmount}
              readyToStart={savedProfiles !== null}
              savedProfile={Boolean(savedProfiles?.solver)}
            />
          </div>
          <LessonCode codeFiles={codeFiles} files={['nodes', 'balance']} />
        </div>

        <div className={lesson.subsection} id="channels">
          <BottleChannelIntro payer="Customer A" receiver="Solver C" />
          <div className={lesson.nodeGrid}>
            <OpenChannelCard
              label="Customer Node A"
              liquidityLabel="Customer A"
              nodeLetter="A"
              runtime={customer}
              channelAmount={channelAmount}
              stage={customerStage}
              setStage={setCustomerStage}
            />
            <OpenChannelCard
              label="Solver Node C"
              liquidityLabel="Solver C"
              nodeLetter="C"
              runtime={solver}
              channelAmount={channelAmount}
              stage={solverStage}
              setStage={setSolverStage}
            />
          </div>
          <ChannelOpeningGuide stages={[customerStage, solverStage]} summaryId="verified-channel-stages-summary" />
          <LessonCode codeFiles={codeFiles} files={['channels']} />
        </div>

        <div className={lesson.subsection} id="liquidity">
          <ChannelLiquidityIntro receiver="Solver C" />
          <p>
            Customer A needs enough on its side of A–B to cover the 1 CKB fee and routing costs.
            Bottle B needs at least 1 CKB on its side of B–C to pass the fee on to Solver C.
          </p>
          {customerChannel && solverChannel && customerChannelReady && solverChannelReady ? (
            <div className={lesson.experiment} aria-label="Payment route liquidity">
              <HeldRouteBalances flow={flow} payer="Customer A" receiver="Solver C" from={customerChannel} to={solverChannel} />
            </div>
          ) : (
            <FreshRouteExample payer="Customer A" receiver="Solver C" />
          )}
          {solverPlan && solverPlan.amount > 0n && !paymentInFlight && !finalized && (
            <>
              <p>Send the difference from Solver C to Bottle B so Bottle can forward the fee.</p>
              <PrepareInboundCard
                receiverLabel="Solver C"
                runtime={solver}
                requiredAmount={paymentAmount}
                enabled={customerChannelReady && solverChannelReady && customerConnected && solverConnected && !busy}
              />
            </>
          )}
        </div>
      </section>

      <section className={lesson.section} id="hold" aria-labelledby="hold-step-title">
        <h2 id="hold-step-title">Create a Hold Invoice as Solver C</h2>
        <HoldInvoiceExplanation>
          Once Customer A puts the {paymentAmountCkb} CKB fee on hold, Solver C can see that the money is set aside and start work. Your app releases the fee only if the proposal passes its checks.
        </HoldInvoiceExplanation>
        <HoldInvoicePanel
          flow={flow}
          amount={paymentAmountCkb}
          payee={solver}
          busy={busy}
          routeReady={routeReady}
          prerequisite={routePrerequisite}
        />
        <LessonCode codeFiles={codeFiles} files={['hold']} />
      </section>

      <section className={lesson.section} id="fund" aria-labelledby="fund-step-title">
        <h2 id="fund-step-title">Put the fee on hold as Customer A</h2>
        <p>
          The app uses Solver C’s invoice to put 1 Testnet CKB on hold through Bottle B. The <a className="underline underline-offset-4" href="#liquidity">channel balances</a> change when you release the fee.
        </p>
        <HoldStatusExplanation payer="Customer A" receiver="Solver C" />
        <HeldPaymentPanel
          flow={flow}
          payer="Customer A"
          receiver="Solver C"
          receiverChannel={solverChannel}
          payerError={customer.error}
          busy={busy}
          routeReady={routeReady}
          prerequisite={routePrerequisite}
          next={{ href: '#verify', label: 'Check Solver C’s proposals' }}
        />
        <HoldStatusGuide payer="Customer A" receiver="Solver C" />
        <LessonCode codeFiles={codeFiles} files={['payment']} />
      </section>

      <HoldDecisionStep flow={flow} id="verify" title="Check Solver C’s proposals">
        <p>
          Solver C can collect the {paymentAmountCkb} CKB fee on hold if the proposed amounts add up to {job.amount} CKB and stay within each route’s limit.
        </p>
        <div className={multiHop.agreementBox}>
          <h3 className={lesson.nodeCardLabel}>Solver C’s job</h3>
          <dl className={multiHop.agreementGrid}>
            {routeKeys.map(key => (
              <div key={key}><dt>{key.replace('route', 'Route ')}</dt><dd>≤ {job.limits[key]} CKB</dd></div>
            ))}
            <div><dt>Total</dt><dd>= {job.amount} CKB</dd></div>
          </dl>
        </div>
        <Callout type="info" title="Simulated routes" className={lesson.fundingTip}>
          <p>Routes A, B and C are part of the example. They’re separate from the Testnet channels you opened to pay the fee.</p>
        </Callout>
        <p>
          Select a proposal to see how <code>verifyResult()</code> checks it. You can switch between proposals before you release the fee or cancel the payment.
        </p>
        <Proposals flow={flow} solver={solver} />
        <LessonCode codeFiles={codeFiles} files={['contract', 'decide']} />
      </HoldDecisionStep>

      <HoldOutcomeStep flow={flow} decisionId="verify" payer="Customer A" receiver="Solver C">
        <ProposalReceipt flow={flow} busy={busy} />
        <Callout type="info" title="When the payment becomes final" className={lesson.fundingTip}>
          <p>
            Once Solver C collects the fee, Customer A can’t cancel the payment. That’s why your app checks the proposal before sharing the key.
          </p>
        </Callout>
        <HoldQuiz
          question="What does Fiber check before Solver C gets paid?"
          answers={[
            { label: 'Whether the hash of the release key matches the payment hash on the invoice', correct: true },
            { label: 'Whether the amounts on all three routes add up to 300 CKB', correct: false },
          ]}
          correctFeedback="Correct. Your app checks the plan. Fiber checks the key by comparing its hash with the one on the invoice."
          incorrectFeedback="Try again. Only your app sees the plan, so it has to check the amounts itself."
        />
      </HoldOutcomeStep>

      <section className={lesson.section} id="build-your-own" aria-labelledby="build-your-own-title">
        <h2 id="build-your-own-title">Build your own pay-for-results demo</h2>
        <p>
          Here are a few real-life examples of how your app could check someone’s work before paying them.
        </p>
        <ul className={lesson.starterIdeas}>
          <li><strong>Fix a bug.</strong> Pay the developer when the fix passes your tests.</li>
          <li><strong>Clean up a spreadsheet.</strong> Pay once every row has the required fields and there are no duplicates.</li>
          <li><strong>Convert a video.</strong> Pay when the file has the format and resolution you requested.</li>
          <li><strong>Deliver a package.</strong> Release the fee when the courier’s tracking service confirms delivery.</li>
        </ul>
        <p>
          <a className={lesson.starterDownload} href="/downloads/fiber-verified-result-payment.zip" download>
            Download the starter project
          </a>
          {' '}and unzip it. In the project folder, run <code>npm install</code>, then <code>npm run dev</code>. Open <code>http://localhost:3001</code> in your browser.
        </p>
        <p>Open <code>lib/task.ts</code> to change the sample proposals and the rules that decide whether to release the fee.</p>
      </section>
    </LessonShell>
  );
}
