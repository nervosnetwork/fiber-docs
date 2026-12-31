'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Channel, CkbInvoiceStatus } from '@fiber-pay/sdk/browser';
import { Callout } from 'fumadocs-ui/components/callout';
import type { RoutingCodeFile } from './routing-tutorial-frame';
import {
  BottleChannelIntro,
  ChannelFundingBreakdown,
  ChannelOpeningGuide,
  NodeFundingInstructions,
  channelAmount,
  bottleSpendable,
  nodeSpendable,
} from './bottle-channel-setup';
import { liveTutorials } from './tutorial-registry';
import { CopyIconButton } from './copy-icon-button';
import {
  bottlePeer,
  ckbToHex,
  findReusableChannel,
  hexToCkb,
  samePubkey,
  shorten,
  useFiberRoutingNode,
} from './fiber-routing-runtime';
import { type ChannelProgressStage, isChannelReady } from './fiber-tutorial-utils';
import {
  availableChannelBalance,
  invoiceAmountError,
  maximumInvoiceAmount,
  multiHopPaymentOutcome,
  paymentErrorDetail,
  paymentFailureMessage,
} from './multi-hop-progress';
import { createForwardPayment, type ForwardPayment } from './multi-hop-payment';
import { RestoreLiquidityPanel } from './multi-hop-restore-panel';
import {
  defaultSenderKey,
  detectMultiHopProfiles,
  receiverChoiceKey,
  receiverKey,
  senderChoiceKey,
} from './multi-hop-setup';
import {
  ChannelLiquidity,
  LessonCode,
  LessonShell,
  LiveRpcInspector,
  OpenChannelCard,
  ResultHeading,
  ResultValue,
  SetupNodeCard,
} from './lesson-kit';
import styles from './fiber-wasm-quickstart.module.css';
import lesson from './encrypted-data-lesson.module.css';
import multiHop from './multi-hop-lesson.module.css';

const tutorialIndex = liveTutorials.findIndex((tutorial) => tutorial.id === 'multi-hop-invoice');
const maxRoutingFeeHex = '0x5f5e100'; // 1 CKB in shannons

export function FiberMultiHopInvoiceTutorial({ codeFiles }: { codeFiles: RoutingCodeFile[] }) {
  const invoiceAmountInputId = useId();
  const [profiles, setProfiles] = useState<ReturnType<typeof detectMultiHopProfiles> | null>(null);
  const selectionEdited = useRef(false);
  const sender = useFiberRoutingNode(profiles?.sender.key ?? defaultSenderKey);
  const receiver = useFiberRoutingNode(profiles?.receiver.key ?? receiverKey);

  const [senderStage, setSenderStage] = useState<ChannelProgressStage>('idle');
  const [receiverStage, setReceiverStage] = useState<ChannelProgressStage>('idle');
  const [amount, setAmount] = useState('1');
  const [restoreBlocked, setRestoreBlocked] = useState(true);
  const [generatedInvoice, setGeneratedInvoice] = useState('');
  const [paymentHash, setPaymentHash] = useState<`0x${string}` | ''>('');
  const [invoiceStatus, setInvoiceStatus] = useState<CkbInvoiceStatus | 'None'>('None');
  const [paymentFee, setPaymentFee] = useState<`0x${string}` | undefined>();
  const [paymentStatus, setPaymentStatus] = useState('Not sent');
  const [route, setRoute] = useState<string[]>([]);
  const [invoiceAmount, setInvoiceAmount] = useState('1');
  const [paymentSubmitted, setPaymentSubmitted] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [paymentErrorDetails, setPaymentErrorDetails] = useState('');
  const [liquidityBeforePayment, setLiquidityBeforePayment] = useState<{ sender: Channel; receiver: Channel } | null>(null);
  const forwardPayment = useRef<ReturnType<typeof createForwardPayment> | null>(null);
  const [paymentRecoveryReady, setPaymentRecoveryReady] = useState(false);
  const [paymentRecoveryError, setPaymentRecoveryError] = useState('');
  const [paymentRecovered, setPaymentRecovered] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [restoringBoth, setRestoringBoth] = useState(false);
  const [invoiceRpcSnapshot, setInvoiceRpcSnapshot] = useState<{
    request: Record<string, unknown>;
    response: unknown;
  } | null>(null);
  const paymentAttempting = useRef(false);
  const [liquidityAnswer, setLiquidityAnswer] = useState('');
  const [liquidityChecked, setLiquidityChecked] = useState(false);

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
      if (!sender.nodeInfo) {
        await sender.start();
      }
      if (sender.nodeRef.current?.isRunning && !receiver.nodeInfo) {
        await receiver.start();
      }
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
  const senderReady = isChannelReady(senderChannel);
  const receiverReady = isChannelReady(receiverChannel);
  const senderConnected = sender.peers.some((pubkey) => samePubkey(pubkey, bottlePeer.pubkey));
  const receiverConnected = receiver.peers.some((pubkey) => samePubkey(pubkey, bottlePeer.pubkey));
  const routeReady = senderReady && receiverReady && senderConnected && receiverConnected;

  const paymentOutcome = multiHopPaymentOutcome(paymentStatus, invoiceStatus);
  const paymentComplete = paymentOutcome === 'success';
  const paymentPending = paymentSubmitted && paymentOutcome === 'pending';
  const paymentFailed = paymentOutcome === 'failed';
  const invoiceExpired = invoiceStatus === 'Expired' || invoiceStatus === 'Cancelled';
  const rawPaymentError = paymentErrorDetails || (paymentSubmitted ? sender.error : '');

  const { refreshChannels: refreshSenderChannels } = sender;
  const { refreshChannels: refreshReceiverChannels } = receiver;
  useEffect(() => {
    if (!paymentComplete && paymentStatus !== 'Success') return;
    void Promise.allSettled([refreshSenderChannels(), refreshReceiverChannels()]);
  }, [paymentComplete, paymentStatus, refreshSenderChannels, refreshReceiverChannels]);

  const senderAvailable = availableChannelBalance(senderChannel?.local_balance, senderChannel?.offered_tlc_balance);
  const receiverAvailable = availableChannelBalance(receiverChannel?.remote_balance, receiverChannel?.received_tlc_balance);
  const maximumInvoice = maximumInvoiceAmount(senderAvailable, receiverAvailable);
  const amountError = routeReady ? invoiceAmountError(amount, senderAvailable, receiverAvailable) : '';
  const waitingForLiquidity = maximumInvoice === undefined;
  const amountValid = routeReady && !amountError;
  const parsedAmountShannons = (() => {
    const value = amount.trim();
    if (!/^\d+(\.\d{1,8})?$/.test(value)) return null;
    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole) * 100_000_000n + BigInt(fraction.padEnd(8, '0'));
  })();
  const inboundBottleneck = Boolean(
    routeReady &&
    amountError &&
    receiverAvailable !== undefined &&
    (receiverAvailable === 0n ||
      (parsedAmountShannons !== null &&
        parsedAmountShannons > receiverAvailable &&
        (senderAvailable === undefined || parsedAmountShannons <= senderAvailable - 100_000_000n))),
  );

  useEffect(() => {
    const payer = sender.nodeRef.current;
    const payee = receiver.nodeRef.current;
    if (!payer || !payee || !sender.nodeInfo || !receiver.nodeInfo) {
      setPaymentRecoveryReady(false);
      return;
    }
    const apply = (record: ForwardPayment | null) => {
      setGeneratedInvoice(record?.invoice ?? '');
      setPaymentHash(record?.hash ?? '');
      setInvoiceAmount(record?.amount ?? '1');
      setPaymentFee(record?.fee);
      setPaymentStatus(record?.status ?? 'Not sent');
      setInvoiceStatus(record?.invoiceStatus ?? 'None');
      setPaymentSubmitted(record?.submitted ?? false);
      setRoute(record?.route ?? []);
      setPaymentErrorDetails(record?.detail ?? '');
      setPaymentError(
        record?.status === 'Failed'
          ? paymentFailureMessage(record.detail)
          : record?.detail
            ? 'Submission could not be confirmed. We are checking the saved payment; no second payment will be sent.'
            : '',
      );
    };
    setPaymentRecoveryReady(false);
    setPaymentRecoveryError('');
    try {
      const flow = createForwardPayment({
        payer,
        payee,
        bottle: bottlePeer.pubkey,
        key: `fiber-docs:forward-payment:${sender.nodeInfo.pubkey}:${receiver.nodeInfo.pubkey}`,
        storage: window.localStorage,
        onChange: apply,
      });
      forwardPayment.current = flow;
      apply(flow.current());
      setPaymentRecovered(Boolean(flow.current()));
      setPaymentRecoveryReady(true);
      const check = () => void flow.check().catch((error) => setPaymentRecoveryError(paymentErrorDetail(error)));
      check();
      const timer = window.setInterval(check, 2_000);
      return () => {
        flow.dispose();
        forwardPayment.current = null;
        window.clearInterval(timer);
      };
    } catch (error) {
      setPaymentRecoveryError(paymentErrorDetail(error));
    }
  }, [sender.nodeInfo?.pubkey, receiver.nodeInfo?.pubkey, sender.nodeRef, receiver.nodeRef]);

  const createInvoice = useCallback(async () => {
    if (!paymentRecoveryReady || !amountValid || restoreBlocked || !routeReady || receiver.busy) return;
    const invoiceParams = {
      amount: ckbToHex(amount),
      currency: 'Fibt' as const,
      description: 'Browser multi-hop tutorial',
      expiry: '0xe10' as const,
      allow_trampoline_routing: true,
    };
    const result = await receiver.run('create invoice', (node) =>
      node.newInvoice(invoiceParams),
    );
    if (!result) return;
    setInvoiceRpcSnapshot({ request: invoiceParams, response: result });
    try {
      forwardPayment.current?.setInvoice({
        amount,
        invoice: result.invoice_address,
        hash: result.invoice.data.payment_hash,
      });
      setPaymentRecovered(false);
      setLiquidityBeforePayment(null);
    } catch (error) {
      setPaymentRecoveryError(paymentErrorDetail(error));
    }
  }, [amount, amountValid, paymentRecoveryReady, receiver, restoreBlocked, routeReady]);

  const payInvoice = useCallback(async () => {
    if (!paymentRecoveryReady || restoreBlocked || !forwardPayment.current || paymentPending || paymentAttempting.current || sender.busy) return;
    paymentAttempting.current = true;
    setPaymentRecoveryError('');
    if (senderChannel && receiverChannel) {
      setLiquidityBeforePayment({ sender: senderChannel, receiver: receiverChannel });
    }
    try {
      await forwardPayment.current.send();
    } catch (error) {
      setPaymentRecoveryError(paymentErrorDetail(error));
    } finally {
      paymentAttempting.current = false;
    }
  }, [paymentPending, paymentRecoveryReady, receiverChannel, restoreBlocked, sender.busy, senderChannel]);

  const checkPayment = async () => {
    if (!forwardPayment.current || checkingStatus) return;
    setCheckingStatus(true);
    try {
      await forwardPayment.current.check();
    } catch (error) {
      setPaymentRecoveryError(paymentErrorDetail(error));
    } finally {
      setCheckingStatus(false);
    }
  };

  const resetInvoice = (scrollToInvoice = false) => {
    if (paymentPending || paymentAttempting.current || sender.busy || receiver.busy) return;
    try {
      forwardPayment.current?.clear();
    } catch (error) {
      setPaymentRecoveryError(paymentErrorDetail(error));
      return;
    }
    setPaymentRecovered(false);
    setAmount('1');
    setGeneratedInvoice('');
    setPaymentHash('');
    setInvoiceStatus('None');
    setPaymentFee(undefined);
    setPaymentStatus('Not sent');
    setPaymentSubmitted(false);
    setPaymentError('');
    setPaymentErrorDetails('');
    setLiquidityBeforePayment(null);
    setInvoiceRpcSnapshot(null);
    setRoute([]);
    sender.setError('');
    receiver.setError('');
    if (scrollToInvoice) {
      document.getElementById('invoice')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const routePrerequisite = [
    { needed: !sender.nodeInfo, href: '#node-a', label: 'Start Sender A.' },
    { needed: !receiver.nodeInfo, href: '#node-c', label: 'Start Receiver C.' },
    { needed: !senderReady || !senderConnected, href: '#channel-a', label: 'Get the Sender A → Bottle channel ready.' },
    { needed: !receiverReady || !receiverConnected, href: '#channel-c', label: 'Get the Receiver C → Bottle channel ready.' },
  ].find(({ needed }) => needed);

  const invoiceTone = invoiceStatus === 'Paid'
    ? 'success'
    : invoiceExpired
      ? 'error'
      : 'pending';

  const senderBefore = liquidityBeforePayment?.sender.channel_id === senderChannel?.channel_id
    ? liquidityBeforePayment?.sender
    : undefined;
  const receiverBefore = liquidityBeforePayment?.receiver.channel_id === receiverChannel?.channel_id
    ? liquidityBeforePayment?.receiver
    : undefined;
  const paidAmount = paymentComplete && /^\d+(\.\d{1,8})?$/.test(invoiceAmount)
    ? BigInt(ckbToHex(invoiceAmount))
    : undefined;
  const paidTotal = paidAmount !== undefined && paymentFee !== undefined
    ? paidAmount + BigInt(paymentFee)
    : undefined;

  const busy = Boolean(sender.busy || receiver.busy) || checkingStatus || restoringBoth;
  const hasSavedProfiles = Boolean(profiles?.sender.saved || profiles?.receiver.saved);
  const bothProfilesSaved = Boolean(profiles?.sender.saved && profiles?.receiver.saved);

  const steps = [
    { id: 'setup', label: 'Setup', complete: routeReady },
    { id: 'invoice', label: 'Create invoice', complete: Boolean(generatedInvoice) },
    { id: 'pay', label: 'Pay invoice', complete: paymentPending || paymentComplete },
    { id: 'outcome', label: 'Confirm outcome', complete: paymentComplete },
  ];

  return (
    <LessonShell
      tutorialIndex={tutorialIndex}
      eyebrow="Fiber v0.10.1 · 25 min"
      title="Send a Multi-Hop Invoice Payment"
      lead="Run a sender and a receiver in your browser. Open channels with Bottle, create a Testnet invoice on Receiver C, and pay it from Sender A across two hops without a direct channel."
      steps={steps}
      stepperClassName={multiHop.contentsFour}
    >
      {paymentRecoveryError && <p className={styles.paymentError} role="alert">{paymentRecoveryError}</p>}

      <section className={lesson.section} id="setup" aria-labelledby="setup-step-title">
        <h2 id="setup-step-title">Setup</h2>

        <div className={lesson.subsection} id="nodes">
          <h3 id="nodes-title">Start nodes for Sender A and Receiver C</h3>
          <p>
            Sender A can pay Receiver C without opening a channel directly with them. Bottle B forwards the payment across two channels, so one channel with Bottle can reach many receivers.
          </p>
          <div className={styles.routeDiagram} aria-label="Payment route">
            <b>Sender A</b><i>→</i><span>Bottle B</span><i>→</i><b>Receiver C</b>
          </div>
          <NodeFundingInstructions payer="Sender A" receiver="Receiver C" />
          <p>Sender A and Receiver C keep their keys and other node data in separate IndexedDB stores.</p>
          <p>
            If you’ve completed earlier Fiber tutorials in this browser, starting Sender A may reuse your saved browser node identity and Bottle channel. After a page reload, start both nodes again to resume.
          </p>
          <ChannelFundingBreakdown />
          {hasSavedProfiles && !sender.nodeInfo && !receiver.nodeInfo && (
            <div className={multiHop.profileNotice}>
              <p>
                {profiles?.sender.source === 'earlier'
                  ? 'A browser node from an earlier tutorial was found and will be reused as Sender A.'
                  : 'Saved node profiles were found in this browser and will be reused when you restore.'}
              </p>
              <div className={multiHop.profileNoticeActions}>
                <button
                  type="button"
                  className={multiHop.primaryAction}
                  disabled={restoringBoth || Boolean(sender.busy || receiver.busy)}
                  onClick={() => void restoreBothNodes()}
                >
                  {restoringBoth
                    ? 'Restoring nodes…'
                    : bothProfilesSaved
                      ? 'Restore both nodes'
                      : 'Restore & start both nodes'}
                </button>
                <button
                  type="button"
                  disabled={restoringBoth || Boolean(sender.busy || receiver.busy)}
                  onClick={useFreshProfiles}
                >
                  Use fresh identities instead
                </button>
              </div>
            </div>
          )}
          <div className={lesson.nodeGrid}>
            <SetupNodeCard
              label="Sender Node A"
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
          <BottleChannelIntro payer="Sender A" receiver="Receiver C" />
          <div className={lesson.nodeGrid}>
            <OpenChannelCard
              label="Sender Node A"
              liquidityLabel="Sender A"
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

        <div className={lesson.subsection} id="liquidity">
          <h3 id="liquidity-title">Understanding route liquidity</h3>
          <p>
            <strong>Outbound liquidity</strong> is what Sender A can push toward Bottle B on A–B. <strong>Inbound liquidity</strong> is what Receiver C can receive from Bottle’s side of B–C. The invoice limit is the smaller of A’s outbound balance (minus the 1 CKB routing-fee budget) and Bottle’s balance toward C, excluding pending transfers.
          </p>
          <p>
            If Bottle’s receiving liquidity toward Receiver C runs low after several payments, <strong>Restore receiving liquidity</strong> sends funds back from C through Bottle to A over the same channels. Returning funds incurs routing fees and redistributes existing liquidity—it does not add new funds.
          </p>
          <div className={lesson.experiment} aria-label="Route liquidity and restoration">
            <div className={lesson.paymentLiquidity}>
              <h3>Live route liquidity</h3>
              <ChannelLiquidity
                label="Sender A"
                channel={senderReady ? senderChannel : undefined}
              />
              <ChannelLiquidity
                label="Receiver C"
                bottleFirst
                channel={receiverReady ? receiverChannel : undefined}
              />
            </div>
            <RestoreLiquidityPanel
              sender={sender}
              receiver={receiver}
              forwardPending={paymentPending}
              onBlocked={setRestoreBlocked}
              onRestored={() => setAmount('1')}
            />
          </div>
          <LessonCode codeFiles={codeFiles} files={['liquidity']} />
        </div>
      </section>

      <section className={lesson.section} id="invoice" aria-labelledby="invoice-step-title">
        <h2 id="invoice-step-title">Create an invoice on Receiver C</h2>
        <p>
          Receiver C calls <code>newInvoice()</code> to encode a payment request in <code>invoice_address</code>. The long <code>fibt...</code> string identifies a Fiber Testnet invoice—it is not a CKB wallet address. It encodes the amount in shannons (<code>1 CKB = 100,000,000 shannons</code>), a one-hour expiry (<code>0xe10</code>), a payment hash, and <code>allow_trampoline_routing: true</code> so Sender A can delegate onward routing to Bottle B.
        </p>
        <p>
          Receiver C keeps a random secret called the <strong>payment preimage</strong> and puts its hash into the invoice. Conditional transfers along A → B → C lock funds to that hash; C reveals the preimage to claim the payment. Creating an invoice only requests payment—it does not move funds.
        </p>
        <div className={lesson.experiment} aria-label="Create invoice on Receiver C">
          {generatedInvoice ? (
            <div className={lesson.result}>
              <div role="status"><ResultHeading title="Invoice created" tone="success" /></div>
              <dl className={`${styles.multiHopOutcomeFacts} ${lesson.resultFacts}`}>
                <div className={styles.multiHopOutcomeAmount}>
                  <dt>Invoice amount</dt>
                  <dd>{invoiceAmount} <span>CKB</span></dd>
                </div>
                <div>
                  <dt>Invoice status</dt>
                  <dd className={lesson.resultStatus} data-tone={invoiceTone}>{invoiceStatus}</dd>
                </div>
              </dl>
              <div className={multiHop.invoiceBox}>
                <div className={lesson.copyableValue}>
                  <span className={lesson.nodeCardLabel}>Invoice generated by Receiver C</span>
                  <CopyIconButton value={generatedInvoice} label="Copy invoice" />
                </div>
                <code title={generatedInvoice}>{generatedInvoice}</code>
              </div>
              {paymentHash && (
                <ResultValue label="Payment hash" value={paymentHash} copyLabel="Copy payment hash" />
              )}
              <div className={lesson.actions}>
                {!paymentSubmitted && !invoiceExpired && (
                  <a className={lesson.resultLink} href="#pay">Continue to payment</a>
                )}
                <button
                  type="button"
                  disabled={paymentPending || busy}
                  onClick={() => resetInvoice(false)}
                >
                  Create another invoice
                </button>
              </div>
              {paymentPending && (
                <p className={lesson.waitingBanner} role="status">
                  Wait for the current payment to finish before creating another invoice.
                </p>
              )}
              <LiveRpcInspector
                className={multiHop.rpcInspector}
                kind={invoiceRpcSnapshot ? 'response' : 'summary'}
                method="new_invoice"
                request={
                  invoiceRpcSnapshot?.request ?? {
                    amount: /^\d+(\.\d{1,8})?$/.test(invoiceAmount) ? ckbToHex(invoiceAmount) : invoiceAmount,
                    currency: 'Fibt',
                    description: 'Browser multi-hop tutorial',
                    expiry: '0xe10',
                    allow_trampoline_routing: true,
                  }
                }
                response={
                  invoiceRpcSnapshot?.response ?? {
                    invoice_address: generatedInvoice,
                    payment_hash: paymentHash,
                    status: invoiceStatus,
                  }
                }
              />
            </div>
          ) : (
            <div className={multiHop.invoiceForm}>
              <div className={multiHop.amountField}>
                <div className={multiHop.amountHeader}>
                  <label className={lesson.nodeCardLabel} htmlFor={invoiceAmountInputId}>
                    Invoice amount for Receiver C
                  </label>
                  <span className={multiHop.expiryNote}>Expires after one hour</span>
                </div>
                <div className={multiHop.amountInputWrap}>
                  <input
                    id={invoiceAmountInputId}
                    aria-invalid={!waitingForLiquidity && Boolean(amountError)}
                    aria-describedby={`invoice-amount-help${amountError ? ' invoice-amount-error' : ''}`}
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    disabled={!routeReady || !paymentRecoveryReady || Boolean(paymentRecoveryError) || restoreBlocked || Boolean(receiver.busy)}
                  />
                  <span>CKB</span>
                </div>
              </div>
              <p className={multiHop.amountMeta} id="invoice-amount-help">
                Maximum invoice: <strong>{hexToCkb(maximumInvoice)} CKB</strong>
                {maximumInvoice !== undefined && maximumInvoice > 0n && ' · 1 CKB reserved for routing fees'}
              </p>
              {amountError && (
                <p id="invoice-amount-error" role={waitingForLiquidity ? 'status' : 'alert'} className={waitingForLiquidity ? lesson.waitingBanner : styles.paymentError}>
                  {amountError}
                </p>
              )}
              {inboundBottleneck && receiverAvailable !== undefined && (
                <p className={multiHop.bottleneckHint}>
                  Bottle B currently has <strong>{hexToCkb(receiverAvailable)} CKB</strong> available toward Receiver C.{' '}
                  <a className={lesson.resultLink} href="#liquidity">Restore receiving liquidity ↑</a>
                </p>
              )}
              <details className={lesson.supportingDetails}>
                <summary>How is available liquidity calculated?</summary>
                <p>
                  Sender A starts with {nodeSpendable} CKB available for payments. The demo sets aside up to 1 CKB of that balance for routing fees.
                </p>
              </details>
              <div className={lesson.actions}>
                <button
                  className={lesson.primary}
                  type="button"
                  disabled={!routeReady || !paymentRecoveryReady || Boolean(paymentRecoveryError) || restoreBlocked || !amountValid || Boolean(receiver.busy)}
                  onClick={() => void createInvoice()}
                >
                  {receiver.busy === 'create invoice' ? 'Creating invoice…' : 'Create invoice'}
                </button>
              </div>
              {routePrerequisite && (
                <p className={lesson.prerequisiteHint}>
                  <a href={routePrerequisite.href}>{routePrerequisite.label}</a>
                </p>
              )}
            </div>
          )}
          {receiver.error && <p className={styles.paymentError} role="alert">{receiver.error}</p>}
        </div>
        <LessonCode codeFiles={codeFiles} files={['invoice']} />
      </section>

      <section className={lesson.section} id="pay" aria-labelledby="pay-step-title">
        <h2 id="pay-step-title">Route and pay the invoice through Bottle</h2>
        <p>
          The page passes Receiver C’s encoded invoice directly to Sender A—in separate apps, you would deliver the same <code>fibt...</code> string via a QR code, chat message, or API response.
        </p>
        <p>
          When you select <strong>Send payment</strong>, Sender A calls <code>sendPayment()</code> with <code>trampoline_hops: [bottlePeer.pubkey]</code> and <code>max_fee_amount: &apos;{maxRoutingFeeHex}&apos;</code> (a 1 CKB fee budget). Watch the two liquidity bars as the payment settles: on A–B, A’s balance decreases by the invoice amount plus the actual routing fee while Bottle’s increases; on B–C, Bottle’s balance decreases and Receiver C gains the invoice amount.
        </p>
        <div className={lesson.experiment} aria-label="Pay invoice from Sender A">
          {senderChannel && receiverChannel && senderReady && receiverReady && (
            <aside className={lesson.paymentLiquidity} aria-label="Payment route liquidity">
              <h3>Channel liquidity</h3>
              <ChannelLiquidity
                label="Sender A"
                channel={paymentPending ? senderBefore ?? senderChannel : senderChannel}
                before={senderBefore}
                transferred={paidTotal}
              />
              <ChannelLiquidity
                label="Receiver C"
                bottleFirst
                channel={paymentPending ? receiverBefore ?? receiverChannel : receiverChannel}
                before={receiverBefore}
                transferred={paidAmount}
              />
            </aside>
          )}
          <div className={lesson.paymentContent}>
            {paymentRecovered && generatedInvoice && (
              <p className={paymentPending ? lesson.waitingBanner : multiHop.recoveredBanner} role="status">
                Restored your saved {paymentSubmitted ? 'payment' : 'invoice'}.{' '}
                {paymentPending
                  ? 'Checking its status; no new payment has been sent.'
                  : 'Its current status is shown below.'}
              </p>
            )}
            {generatedInvoice ? (
              <div className={lesson.result}>
                <dl className={`${styles.multiHopOutcomeFacts} ${lesson.resultFacts}`} aria-label="Payment review">
                  <div className={styles.multiHopOutcomeAmount}>
                    <dt>Payment amount</dt>
                    <dd>{invoiceAmount} <span>CKB</span></dd>
                  </div>
                  <div>
                    <dt>Max. routing fee</dt>
                    <dd>1 CKB</dd>
                  </div>
                  {paymentComplete && (
                    <div>
                      <dt>Actual routing fee</dt>
                      <dd>{paymentFee !== undefined ? `${hexToCkb(paymentFee)} CKB` : 'Unavailable'}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Invoice status</dt>
                    <dd className={lesson.resultStatus} data-tone={invoiceTone}>{invoiceStatus}</dd>
                  </div>
                </dl>
                <div className={multiHop.invoiceBox}>
                  <div className={lesson.copyableValue}>
                    <span className={lesson.nodeCardLabel}>Invoice generated by Receiver C</span>
                    <CopyIconButton value={generatedInvoice} label="Copy invoice" />
                  </div>
                  <code title={generatedInvoice}>{generatedInvoice}</code>
                </div>
                {(paymentSubmitted || paymentComplete) && (
                  <div className={`${multiHop.payLiveStatus} ${paymentPending ? lesson.waitingBanner : ''}`} role="status" aria-live="polite">
                    <ResultHeading
                      heading="h4"
                      title={
                        paymentComplete
                          ? 'Payment completed'
                          : paymentFailed
                            ? 'Payment failed'
                            : paymentStatus === 'Success'
                              ? 'Sender confirmed · waiting for Receiver C'
                              : 'Routing payment through Bottle…'
                      }
                      tone={paymentComplete ? 'success' : paymentFailed ? 'error' : 'pending'}
                    />
                    {!paymentComplete && (
                      <p className={lesson.feedback} style={{ margin: 0 }}>
                        {paymentError ||
                          (paymentStatus === 'Success'
                            ? 'Sender A reported Success. Waiting for Receiver C’s invoice status to reach Paid.'
                            : 'Polling Sender A (get_payment) and Receiver C (get_invoice) every 2 seconds.')}
                      </p>
                    )}
                    {paymentFailed && rawPaymentError && (
                      <p className={styles.paymentError} role="alert" style={{ margin: 0 }}>
                        <strong>Fiber error: </strong>{rawPaymentError}
                      </p>
                    )}
                  </div>
                )}
                <div className={lesson.actions}>
                  {!paymentSubmitted && !invoiceExpired && (
                    <button
                      className={lesson.primary}
                      type="button"
                      disabled={!paymentRecoveryReady || Boolean(paymentRecoveryError) || restoreBlocked || !routeReady || !generatedInvoice || paymentPending || Boolean(sender.busy)}
                      onClick={() => void payInvoice()}
                    >
                      Send payment
                    </button>
                  )}
                  {paymentPending && (
                    <button
                      className={lesson.primary}
                      type="button"
                      disabled={busy}
                      onClick={() => void checkPayment()}
                    >
                      {checkingStatus ? 'Checking…' : 'Check payment status'}
                    </button>
                  )}
                  {paymentComplete && (
                    <a className={lesson.resultLink} href="#outcome">View full receipt ↓</a>
                  )}
                  {(invoiceExpired || paymentFailed) && !paymentPending && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => resetInvoice(true)}
                    >
                      Create a new invoice
                    </button>
                  )}
                </div>
                <LiveRpcInspector
                  className={multiHop.rpcInspector}
                  method="send_payment"
                  request={{
                    invoice: generatedInvoice,
                    trampoline_hops: [bottlePeer.pubkey],
                    max_fee_amount: maxRoutingFeeHex,
                  }}
                  response={
                    paymentSubmitted || paymentComplete
                      ? {
                          status: paymentStatus,
                          payment_hash: paymentHash,
                          ...(paymentFee !== undefined ? { fee: paymentFee } : {}),
                          ...(route.length > 0 ? { route_hops: route } : {}),
                          ...(rawPaymentError ? { failed_error: rawPaymentError } : {}),
                        }
                      : undefined
                  }
                />
                {invoiceExpired && !paymentSubmitted && (
                  <p className={lesson.prerequisiteHint}>
                    This invoice is {invoiceStatus.toLowerCase()}. Create a new invoice to continue.
                  </p>
                )}
                {!paymentSubmitted && restoreBlocked && !routePrerequisite && (
                  <p className={lesson.prerequisiteHint}>
                    <a href="#liquidity">Wait for the return payment check to finish before paying.</a>
                  </p>
                )}
                {!paymentSubmitted && routePrerequisite && (
                  <p className={lesson.prerequisiteHint}>
                    <a href={routePrerequisite.href}>{routePrerequisite.label}</a>
                  </p>
                )}
              </div>
            ) : (
              <p className={lesson.prerequisiteHint}>
                <a href="#invoice">Create an invoice on Receiver C before sending payment.</a>
              </p>
            )}
            {sender.error && !paymentSubmitted && (
              <p className={styles.paymentError} role="alert">{sender.error}</p>
            )}
          </div>
        </div>
        <LessonCode codeFiles={codeFiles} files={['route']} />
      </section>

      <section className={lesson.section} id="outcome" aria-labelledby="outcome-step-title">
        <h2 id="outcome-step-title">Confirm both ends</h2>

        <div className={lesson.subsection} id="confirm">
          <h3 id="confirm-title">Sender success and a paid invoice complete the flow</h3>
          <p>
            Before submitting a payment, the controller saves the invoice, amount, and payment hash so a page reload resumes status checks without sending a duplicate payment. After submission, it polls <strong>Sender A</strong> with <code>getPayment()</code> and <strong>Receiver C</strong> with <code>getInvoice()</code> every two seconds.
          </p>
          <p>
            <code>multiHopPaymentOutcome()</code> reports completion only when Sender A’s payment status is <code>Success</code> and Receiver C’s invoice status is <code>Paid</code>. The payment hash identifies the payment for lookup—it is not standalone proof of receipt.
          </p>

          <div className={lesson.experiment} aria-live="polite" aria-label="Multi-hop payment outcome">
            {paymentSubmitted || paymentComplete ? (
              <div className={lesson.result}>
                <div role="status" className={paymentPending ? lesson.waitingBanner : undefined}>
                  <ResultHeading
                    heading="h4"
                    title={
                      paymentComplete
                        ? 'Payment completed'
                        : paymentFailed
                          ? 'Payment failed'
                          : 'Payment pending'
                    }
                    tone={paymentComplete ? 'success' : paymentFailed ? 'error' : 'pending'}
                  />
                </div>
                {!paymentComplete && (
                  <p className={lesson.feedback}>
                    {paymentError ||
                      (paymentStatus === 'Success'
                        ? 'Sender A has sent the payment. Waiting for Receiver C to confirm receipt.'
                        : 'Your payment is being routed to Receiver C. Keep this page open while we check its status.')}
                  </p>
                )}
                {paymentFailed && rawPaymentError && (
                  <p className={styles.paymentError} role="alert">
                    <strong>Fiber error: </strong>{rawPaymentError}
                  </p>
                )}
                <dl className={`${styles.multiHopOutcomeFacts} ${lesson.resultFacts} ${multiHop.outcomeFactsWide}`} aria-label="Payment receipt">
                  <div className={styles.multiHopOutcomeAmount}>
                    <dt>{paymentComplete ? 'Amount received' : 'Payment amount'}</dt>
                    <dd>{invoiceAmount} <span>CKB</span></dd>
                  </div>
                  <div>
                    <dt>Routing fee</dt>
                    <dd>
                      Actual:{' '}
                      {paymentComplete
                        ? paymentFee !== undefined
                          ? `${hexToCkb(paymentFee)} CKB`
                          : 'Unavailable'
                        : paymentFailed
                          ? 'Unavailable'
                          : 'Pending'}{' '}
                      · Max: 1 CKB
                    </dd>
                  </div>
                  <div>
                    <dt>Payment flow</dt>
                    <dd className={multiHop.flowTrail}>
                      <span>Sender A</span>
                      <i aria-hidden="true">→</i>
                      <span>Bottle B</span>
                      <i aria-hidden="true">→</i>
                      <span>Receiver C</span>
                    </dd>
                  </div>
                  <div>
                    <dt>Sender status</dt>
                    <dd
                      className={lesson.resultStatus}
                      data-tone={paymentStatus === 'Success' ? 'success' : paymentStatus === 'Failed' ? 'error' : 'pending'}
                    >
                      {paymentStatus}
                    </dd>
                  </div>
                  <div>
                    <dt>Invoice status</dt>
                    <dd className={lesson.resultStatus} data-tone={invoiceTone}>{invoiceStatus}</dd>
                  </div>
                </dl>
                {route.length > 0 && (
                  <div className={lesson.resultValue}>
                    <span className={lesson.nodeCardLabel}>Reported route hops</span>
                    <ol className={multiHop.hopList}>
                      {route.map((pubkey, index) => (
                        <li key={`${pubkey}-${index}`} title={pubkey}>
                          H{index + 1}: {shorten(pubkey, 10, 8)}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                {paymentComplete && paymentHash && (
                  <ResultValue label="Payment hash" value={paymentHash} copyLabel="Copy payment hash" />
                )}
                <div className={lesson.actions}>
                  {paymentPending && (
                    <button
                      className={lesson.primary}
                      type="button"
                      disabled={busy}
                      onClick={() => void checkPayment()}
                    >
                      {checkingStatus ? 'Checking…' : 'Check payment status'}
                    </button>
                  )}
                  {!paymentPending && (
                    <button
                      className={paymentFailed ? lesson.primary : undefined}
                      type="button"
                      disabled={busy}
                      onClick={() => resetInvoice(true)}
                    >
                      Create another invoice
                    </button>
                  )}
                </div>
                {paymentFailed && (
                  <p className={lesson.prerequisiteHint}>
                    Create another invoice to try again with a new payment hash.
                  </p>
                )}
                {paymentHash && (
                  <LiveRpcInspector
                    className={multiHop.rpcInspector}
                    method="get_payment + get_invoice"
                    request={{ payment_hash: paymentHash }}
                    response={{
                      sender_get_payment: {
                        status: paymentStatus,
                        ...(paymentFee !== undefined ? { fee: paymentFee } : {}),
                        ...(route.length > 0 ? { route_hops: route } : {}),
                        ...(rawPaymentError ? { failed_error: rawPaymentError } : {}),
                      },
                      receiver_get_invoice: {
                        status: invoiceStatus,
                      },
                    }}
                  />
                )}
              </div>
            ) : (
              <p className={lesson.prerequisiteHint}>
                <a href="#pay">Send the payment from Sender A to observe both ends settle.</a>
              </p>
            )}
          </div>

          <details className={`${lesson.supportingDetails} ${lesson.stageDetails}`}>
            <summary id="invoice-statuses-summary">What do Fiber’s five CkbInvoiceStatus values mean?</summary>
            <div className={lesson.stageTableWrap}>
              <table className={`${lesson.stageTable} ${multiHop.statusTable}`} aria-labelledby="invoice-statuses-summary">
                <thead>
                  <tr>
                    <th scope="col">Status</th>
                    <th scope="col">Meaning</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><th scope="row"><code>Open</code></th><td>The invoice is awaiting payment and can be paid.</td></tr>
                  <tr><th scope="row"><code>Received</code></th><td>A payment has arrived but has not settled yet.</td></tr>
                  <tr><th scope="row"><code>Paid</code></th><td>The payment has settled and the invoice is paid.</td></tr>
                  <tr><th scope="row"><code>Cancelled</code></th><td>The invoice has been cancelled and can no longer be paid.</td></tr>
                  <tr><th scope="row"><code>Expired</code></th><td>The invoice’s expiry time has passed. Create a new invoice to request payment.</td></tr>
                </tbody>
              </table>
            </div>
          </details>

          <Callout type="info" title="If the payment does not complete" className={lesson.fundingTip}>
            <p>
              If the route has insufficient liquidity, try a smaller amount or <a className={lesson.resultLink} href="#liquidity">restore receiving liquidity</a>—either channel can limit the payment. If the invoice has expired, create another one. If waiting times out, check the existing payment’s status before submitting another payment: a timeout alone does not establish that the payment failed.
            </p>
          </Callout>

          <LessonCode codeFiles={codeFiles} files={['status']} />
        </div>

        <div className={lesson.subsection} id="check">
          <h3 id="check-title">What limits a multi-hop payment?</h3>
          <div className={lesson.experiment}>
            <fieldset className={lesson.knowledgeCheck}>
              <legend>
                Sender A has {nodeSpendable} CKB outbound to Bottle B, and Bottle B has {bottleSpendable} CKB toward Receiver C. What determines the maximum invoice Sender A can pay to Receiver C?
              </legend>
              <label>
                <input
                  type="radio"
                  name="route-limit"
                  value="both"
                  checked={liquidityAnswer === 'both'}
                  onChange={() => { setLiquidityAnswer('both'); setLiquidityChecked(false); }}
                />
                The smaller of Sender A’s outbound balance (minus routing fees) and Bottle B’s balance toward Receiver C
              </label>
              <label>
                <input
                  type="radio"
                  name="route-limit"
                  value="sender"
                  checked={liquidityAnswer === 'sender'}
                  onChange={() => { setLiquidityAnswer('sender'); setLiquidityChecked(false); }}
                />
                Only Sender A’s {nodeSpendable} CKB outbound balance
              </label>
            </fieldset>
            <button
              className={lesson.primary}
              disabled={!liquidityAnswer}
              onClick={() => setLiquidityChecked(true)}
              type="button"
            >
              Check answer
            </button>
            {liquidityChecked && (
              <p className={lesson.feedback} role="status">
                {liquidityAnswer === 'both'
                  ? 'Correct. Bottle must forward from its own balance on B–C, so the bottleneck hop caps the route.'
                  : `Try again. Even if A has ${nodeSpendable} CKB outbound, Bottle can only forward up to its own available balance on B–C (${bottleSpendable} CKB).`}
              </p>
            )}
          </div>
        </div>
      </section>

      <section className={lesson.section} id="build-your-own" aria-labelledby="build-your-own-title">
        <h2 id="build-your-own-title">Build your own multi-hop payment app</h2>
        <p>
          Use the standalone Testnet starter project as a starting point for your own multi-hop payment flow. It wires two browser Fiber nodes, channel management, invoice creation, and trampoline routing through Bottle.
        </p>
        <ul className={lesson.starterIdeas}>
          <li><strong>Build a merchant checkout.</strong> Generate a fresh Testnet invoice per order and watch <code>getInvoice()</code> flip to <code>Paid</code> before fulfilling.</li>
          <li><strong>Add a QR code handoff.</strong> Render the <code>fibt...</code> invoice as a QR code so a separate browser or wallet can pay it across public hops.</li>
          <li><strong>Automate liquidity rebalancing.</strong> Monitor B–C inbound capacity and trigger a reverse payment whenever receiving liquidity drops below a threshold.</li>
        </ul>
        <p>
          <a className={lesson.starterDownload} href="/downloads/fiber-multi-hop-invoice.zip" download>
            Download the starter project
          </a>
          , extract it, open the <code>multi-hop-invoice</code> directory, and run <code>npm install</code> followed by <code>npm run dev</code> to open it at <code>http://localhost:3000</code>.
        </p>
      </section>
    </LessonShell>
  );
}
