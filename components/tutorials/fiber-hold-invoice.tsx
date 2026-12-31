'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { BookingDecision, BookingReceipt } from './hold-booking';
import { useHeldPayment } from './use-held-payment';
import type { RoutingCodeFile } from './routing-tutorial-frame';
import {
  BottleChannelIntro,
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
  hexToCkb,
  samePubkey,
  useFiberRoutingNode,
} from './fiber-routing-runtime';
import { type ChannelProgressStage, isChannelReady } from './fiber-tutorial-utils';
import {
  availableChannelBalance,
  inboundTransferPlan,
  invoiceAmountError,
} from './multi-hop-progress';
import {
  defaultSenderKey,
  detectMultiHopProfiles,
  receiverChoiceKey,
  receiverKey,
  senderChoiceKey,
} from './multi-hop-setup';
import {
  LessonCode,
  LessonShell,
  OpenChannelCard,
  PrepareInboundCard,
  SetupNodeCard,
} from './lesson-kit';
import styles from './fiber-wasm-quickstart.module.css';
import lesson from './encrypted-data-lesson.module.css';
import multiHop from './multi-hop-lesson.module.css';

export { FiberVerifiedResultPaymentTutorial } from './fiber-verified-result-payment';

const tutorialIndex = liveTutorials.findIndex((tutorial) => tutorial.id === 'hold-invoice');

export function FiberHoldInvoiceTutorial({ codeFiles = [] }: { codeFiles?: RoutingCodeFile[] }) {
  const amountInputId = useId();
  const [profiles, setProfiles] = useState<ReturnType<typeof detectMultiHopProfiles> | null>(null);
  const selectionEdited = useRef(false);
  const sender = useFiberRoutingNode(profiles?.sender.key ?? defaultSenderKey);
  const receiver = useFiberRoutingNode(profiles?.receiver.key ?? receiverKey);

  const [senderStage, setSenderStage] = useState<ChannelProgressStage>('idle');
  const [receiverStage, setReceiverStage] = useState<ChannelProgressStage>('idle');
  const [restoringBoth, setRestoringBoth] = useState(false);

  const [amount, setAmount] = useState('1');
  const flow = useHeldPayment(sender, receiver);
  const {
    invoice, paymentAttempting, recoveryReady, missingKey,
    invoiceAmount = amount, finalized, paymentHeld, readyToPay,
  } = flow;

  useEffect(() => {
    const inspect = () => {
      if (sender.nodeInfo || receiver.nodeInfo || selectionEdited.current) return;
      setProfiles(detectMultiHopProfiles(window.localStorage));
    };
    inspect();
    window.addEventListener('storage', inspect);
    return () => window.removeEventListener('storage', inspect);
  }, [sender.nodeInfo, receiver.nodeInfo]);

  const startSender = () => {
    if (!profiles) return;
    try { window.localStorage.setItem(senderChoiceKey, profiles.sender.key); } catch { /* Storage optional. */ }
    void sender.start();
  };

  const startReceiver = () => {
    if (!profiles) return;
    try { window.localStorage.setItem(receiverChoiceKey, profiles.receiver.key); } catch { /* Storage optional. */ }
    void receiver.start();
  };

  const restoreBothNodes = async () => {
    if (!profiles || restoringBoth || sender.busy || receiver.busy) return;
    setRestoringBoth(true);
    try {
      try {
        window.localStorage.setItem(senderChoiceKey, profiles.sender.key);
        window.localStorage.setItem(receiverChoiceKey, profiles.receiver.key);
      } catch { /* Storage optional. */ }
      if (!sender.nodeInfo) await sender.start();
      if (sender.nodeRef.current?.isRunning && !receiver.nodeInfo) await receiver.start();
    } finally {
      setRestoringBoth(false);
    }
  };

  const useFreshProfiles = () => {
    if (!profiles || sender.nodeInfo || receiver.nodeInfo || sender.busy || receiver.busy) return;
    selectionEdited.current = true;
    sender.setError('');
    receiver.setError('');
    const id = crypto.randomUUID();
    const nextSenderKey = `${defaultSenderKey}:fresh:${id}`;
    const nextReceiverKey = `${receiverKey}:fresh:${id}`;
    try {
      window.localStorage.setItem(senderChoiceKey, nextSenderKey);
      window.localStorage.setItem(receiverChoiceKey, nextReceiverKey);
    } catch { /* Storage optional. */ }
    setProfiles({
      sender: { key: nextSenderKey, saved: false, source: 'new' },
      receiver: { key: nextReceiverKey, saved: false, source: 'new' },
    });
  };

  const senderChannel = findReusableChannel(sender.channels, bottlePeer.pubkey);
  const receiverChannel = findReusableChannel(receiver.channels, bottlePeer.pubkey);
  const paymentAmount = (() => {
    try { return BigInt(ckbToHex(invoiceAmount)); }
    catch { return 0n; }
  })();
  const amountValid = paymentAmount > 0n;
  const senderConnected = sender.peers.some((key) => samePubkey(key, bottlePeer.pubkey));
  const receiverConnected = receiver.peers.some((key) => samePubkey(key, bottlePeer.pubkey));
  const senderChannelReady = isChannelReady(senderChannel);
  const receiverChannelReady = isChannelReady(receiverChannel);
  const channelsReady = Boolean(
    senderChannelReady && receiverChannelReady && senderConnected && receiverConnected &&
    receiverChannel?.channel_outpoint,
  );
  const outbound = availableChannelBalance(senderChannel?.local_balance, senderChannel?.offered_tlc_balance);
  const inbound = availableChannelBalance(receiverChannel?.remote_balance, receiverChannel?.received_tlc_balance);
  const amountError = channelsReady ? invoiceAmountError(invoiceAmount, outbound, inbound, { payer: 'Payer A' }) : '';
  const waitingForLiquidity = outbound === undefined || inbound === undefined;
  const routeReady = channelsReady && amountValid && !amountError;

  const inboundPlan = inboundTransferPlan(receiverChannel, paymentAmount);
  const canTopUp = channelsReady && recoveryReady && inboundPlan?.canSend &&
    outbound !== undefined && outbound >= paymentAmount + BigInt(ckbToHex('1')) &&
    (!invoice || (readyToPay && !missingKey));

  const routePrerequisite = [
    { needed: !sender.nodeInfo && !receiver.nodeInfo, href: '#nodes', label: 'Start nodes A & C.' },
    { needed: !sender.nodeInfo, href: '#node-a', label: 'Start node A.' },
    { needed: !receiver.nodeInfo, href: '#node-c', label: 'Start node C.' },
    { needed: !senderChannelReady || !senderConnected, href: '#channel-a', label: senderChannelReady ? 'Reconnect Payer A to Bottle.' : 'Open Payer A’s channel with Bottle.' },
    { needed: !receiverChannelReady || !receiverConnected, href: '#channel-c', label: receiverChannelReady ? 'Reconnect Receiver C to Bottle.' : 'Open Receiver C’s channel with Bottle.' },
    { needed: canTopUp, href: '#liquidity', label: 'Increase Receiver C’s inbound liquidity.' },
  ].find(({ needed }) => needed);

  const busy = Boolean(sender.busy || receiver.busy) || paymentAttempting || restoringBoth;
  const hasSavedProfiles = Boolean(profiles?.sender.saved || profiles?.receiver.saved);
  const bothProfilesSaved = Boolean(profiles?.sender.saved && profiles?.receiver.saved);

  const steps = [
    { id: 'setup', label: 'Setup', complete: channelsReady },
    { id: 'hold', label: 'Create invoice', complete: Boolean(invoice) },
    { id: 'fund', label: 'Hold payment', complete: paymentHeld },
    { id: 'decide', label: 'Decide', complete: finalized },
    { id: 'outcome', label: 'Outcome', complete: finalized },
  ];

  return (
    <LessonShell
      tutorialIndex={tutorialIndex}
      eyebrow="Fiber v0.10.1 · 20 min"
      title="Build a Conditional Payment with a Hold Invoice"
      lead="A passenger is booking the last seat on a train. The ticket seller needs a moment to check that the seat is still available. A Hold Invoice lets the seller put the fare on hold and collect it only when the booking is confirmed."
      overview={
        <>
          <p>
            You’ll play both roles in your browser. As the ticket seller (<strong>Receiver C</strong>), you’ll create an invoice. As the passenger (<strong>Payer A</strong>), you’ll put the fare on hold using Testnet CKB.
          </p>
          <p>
            The booking is simulated, so you decide whether the seller can issue the ticket. Try confirming the booking first, then run through it again and cancel the payment to see what changes.
          </p>
        </>
      }
      steps={steps}
    >
      <section className={lesson.section} id="setup" aria-labelledby="setup-step-title">
        <h2 id="setup-step-title">Setup</h2>

        <div className={lesson.subsection} id="nodes">
          <h3 id="nodes-title">Start nodes for Payer A and Receiver C</h3>
          <NodeFundingInstructions payer="Payer A" receiver="Receiver C" />
          <p>
            If you’ve tried other tutorials in this browser, you may already have nodes and channels you can reuse.
            {hasSavedProfiles && !sender.nodeInfo && !receiver.nodeInfo && (
              <>
                {' '}
                <button
                  type="button"
                  className={multiHop.restoreLink}
                  disabled={restoringBoth || Boolean(sender.busy || receiver.busy)}
                  onClick={() => void restoreBothNodes()}
                >
                  {restoringBoth ? 'Restoring nodes…' : bothProfilesSaved ? 'Restore both nodes' : 'Restore & start both nodes'}
                </button>
                {' or '}
                <button
                  type="button"
                  className={multiHop.restoreLink}
                  disabled={restoringBoth || Boolean(sender.busy || receiver.busy)}
                  onClick={useFreshProfiles}
                >
                  start with new nodes
                </button>.
              </>
            )}
          </p>
          <ChannelFundingBreakdown />
          <div className={lesson.nodeGrid}>
            <SetupNodeCard
              label="Payer Node A"
              mark="A"
              nodeId="node-a"
              runtime={sender}
              channelAmount={channelAmount}
              readyToStart={Boolean(profiles)}
              savedProfile={Boolean(profiles?.sender.saved)}
              onStart={startSender}
            />
            <SetupNodeCard
              label="Receiver Node C"
              mark="C"
              nodeId="node-c"
              runtime={receiver}
              channelAmount={channelAmount}
              readyToStart={Boolean(profiles)}
              savedProfile={Boolean(profiles?.receiver.saved)}
              onStart={startReceiver}
            />
          </div>
          <LessonCode codeFiles={codeFiles} files={['nodes', 'balance']} />
        </div>

        <div className={lesson.subsection} id="channels">
          <BottleChannelIntro payer="Payer A" receiver="Receiver C" explainInbound />
          <div className={lesson.nodeGrid}>
            <OpenChannelCard
              label="Payer Node A"
              liquidityLabel="Payer A"
              nodeLetter="A"
              runtime={sender}
              channelAmount={channelAmount}
              stage={senderStage}
              setStage={setSenderStage}
            />
            <OpenChannelCard
              label="Receiver Node C"
              liquidityLabel="Receiver C"
              nodeLetter="C"
              runtime={receiver}
              channelAmount={channelAmount}
              stage={receiverStage}
              setStage={setReceiverStage}
            />
          </div>
          <ChannelOpeningGuide stages={[senderStage, receiverStage]} />
          <LessonCode codeFiles={codeFiles} files={['channels']} />
        </div>
      </section>

      <section className={lesson.section} id="hold" aria-labelledby="hold-step-title">
        <h2 id="hold-step-title">Create a Hold Invoice for the fare</h2>
        <HoldInvoiceExplanation>
          As the ticket seller, you can wait until you’ve confirmed the seat before collecting the fare. Keep the fare at 1 CKB or enter a different amount.
        </HoldInvoiceExplanation>
        <HoldInvoicePanel
          flow={flow}
          amount={amount}
          payee={receiver}
          busy={busy}
          routeReady={routeReady}
          prerequisite={canTopUp ? undefined : routePrerequisite}
          showPreimage
        >
          <div className={multiHop.amountField}>
            <div className={multiHop.amountHeader}>
              <label className={lesson.nodeCardLabel} htmlFor={amountInputId}>Hold Invoice amount</label>
              <span className={multiHop.expiryNote}>Expires after one hour</span>
            </div>
            <div className={multiHop.amountInputWrap}>
              <input
                id={amountInputId}
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                aria-invalid={!canTopUp && !waitingForLiquidity && Boolean(amountError)}
                aria-describedby={canTopUp ? 'inbound-hint' : amountError ? 'hold-amount-error' : undefined}
                disabled={!channelsReady || Boolean(receiver.busy)}
              />
              <span>CKB</span>
            </div>
          </div>
          {amountError && !canTopUp && (
            <p id="hold-amount-error" role={waitingForLiquidity ? 'status' : 'alert'} className={waitingForLiquidity ? lesson.waitingBanner : styles.paymentError}>{amountError}</p>
          )}
        </HoldInvoicePanel>
        {canTopUp && inboundPlan && (
          <div className={lesson.subsection} id="liquidity">
            <p id="inbound-hint">
              Bottle B can forward <strong>{hexToCkb(inboundPlan.inbound)} CKB</strong> to Receiver C.{' '}
              {inboundPlan.inbound > 0n && !invoice ? 'Choose a smaller fare or send' : 'Send'} the difference from Receiver C to Bottle B as a separate Testnet payment.
            </p>
            <PrepareInboundCard receiverLabel="Receiver C" runtime={receiver} requiredAmount={paymentAmount} enabled={!busy} />
          </div>
        )}
        <LessonCode codeFiles={codeFiles} files={['hold', 'inbound']} />
      </section>

      <section className={lesson.section} id="fund" aria-labelledby="fund-step-title">
        <h2 id="fund-step-title">Put the fare on hold</h2>
        <p>
          Now you’re the passenger. The app uses the invoice you just created to put the fare on hold through Bottle B.
        </p>
        <HoldStatusExplanation payer="Payer A" receiver="Receiver C" />
        <HeldPaymentPanel
          flow={flow}
          payer="Payer A"
          receiver="Receiver C"
          receiverChannel={receiverChannel}
          payerError={sender.error}
          busy={busy}
          routeReady={routeReady}
          prerequisite={routePrerequisite}
          amountError={amountError}
          waitingForLiquidity={waitingForLiquidity}
          next={{ href: '#decide', label: 'Continue to settle or cancel' }}
        >
          {senderChannel && receiverChannel && senderChannelReady && receiverChannelReady && (
            <aside className={lesson.paymentLiquidity} aria-label="Payment route liquidity">
              <h3>Channel liquidity</h3>
              <HeldRouteBalances flow={flow} payer="Payer A" receiver="Receiver C" from={senderChannel} to={receiverChannel} />
            </aside>
          )}
        </HeldPaymentPanel>
        <p>
          The app tells <code>sendPayment()</code> how to reach Receiver C through Bottle B. This routing hint helps Payer A find the new channel even if the rest of the network hasn’t heard about it yet.
        </p>
        <HoldStatusGuide payer="Payer A" receiver="Receiver C" />
        <LessonCode codeFiles={codeFiles} files={['payment']} />
      </section>

      <HoldDecisionStep flow={flow} id="decide" title="Settle or cancel the payment">
        <BookingDecision flow={flow} receiver={receiver} />
        <LessonCode codeFiles={codeFiles} files={['decide']} />
      </HoldDecisionStep>

      <HoldOutcomeStep flow={flow} decisionId="decide" payer="Payer A" receiver="Receiver C">
        <BookingReceipt flow={flow} busy={busy} />
        <HoldQuiz
          question={<>The ticket seller’s invoice shows <code>Received</code>. Can the seller spend the fare yet?</>}
          answers={[
            { label: 'No. The seller still needs to settle the payment.', correct: true },
            { label: 'Yes. The seller has already collected the fare.', correct: false },
          ]}
          correctFeedback="Correct. The seller needs the preimage to collect the fare. Until then, the seller can still cancel the payment."
          incorrectFeedback={<>Try again. <code>Received</code> means the fare is on hold. The seller can spend it once the invoice shows <code>Paid</code>.</>}
        />
      </HoldOutcomeStep>

      <section className={lesson.section} id="build-your-own" aria-labelledby="build-your-own-title">
        <h2 id="build-your-own-title">Build your own Hold Invoice demo</h2>
        <p>
          Try replacing the seat check with a decision your own app needs to make before collecting a payment.
        </p>
        <ul className={lesson.starterIdeas}>
          <li><strong>Online shop.</strong> Hold the payment while you check stock. Cancel it if the last item has sold.</li>
          <li><strong>Video processing.</strong> Collect the fee once the customer’s video is ready to download.</li>
          <li><strong>Paid tasks.</strong> Check the work before releasing the fee, as in <a className="underline underline-offset-4" href="/docs/build/verified-result-payment">Pay for a Verified Result</a>.</li>
        </ul>
        <p>
          <a className={lesson.starterDownload} href="/downloads/fiber-hold-invoice.zip" download>
            Download the starter project
          </a>
          {' '}and unzip it. In the project folder, run <code>npm install</code>, then <code>npm run dev</code>. Open <code>http://localhost:3001</code> in your browser.
        </p>
        <p>
          The starter uses the same payment flow as this tutorial. Open <code>lib/booking.ts</code> to replace the seat check with your own decision.
        </p>
      </section>
    </LessonShell>
  );
}
