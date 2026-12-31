'use client';

import { fundingTransactionHash } from './channel-recovery';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Channel } from '@fiber-pay/sdk/browser';
import { RoutingTutorialFrame, type RoutingCodeFile, type RoutingCodeFocus } from './routing-tutorial-frame';
import { ActionHint, ChannelDetails, ChannelTimeline, DemoSteps, PaymentStatusGrid, RefreshIcon } from './channel-demo';
import { matchesDirectTransfer } from './fiber-payment-balance';
import { useDirectPayment } from './use-direct-payment';
import { CopyIconButton } from './copy-icon-button';
import {
  bottlePeer,
  hexToCkb,
  samePubkey,
  shorten,
  useFiberRoutingNode,
} from './fiber-routing-runtime';
import {
  findMatchingChannel,
  isChannelReady,
  progressFromChannelState,
  type ChannelProgressStage,
} from './fiber-tutorial-utils';
import {
  cwbtcReserveCkb,
  cwbtcToHex,
  cwbtcTypeScript,
  cwbtcUnit,
  cwbtcWhitelist,
  formatCwbtc,
  isCwbtcType,
  queryCwbtcBalance,
} from './fiber-cwbtc-asset';
import {
  channelOpeningDescriptions,
  channelOpeningStates,
  channelStateLabel,
} from './multi-hop-progress';
import { savedNodeIdentifier } from './encrypted-data-session';
import { LiveRpcInspector } from './lesson-kit';
import styles from './fiber-wasm-quickstart.module.css';
import lesson from './encrypted-data-lesson.module.css';
import token from './cwbtc-demo.module.css';

const sectionCode: Record<string, RoutingCodeFocus> = {
  asset: { file: 'asset', start: 2, end: 12 },
  balance: { file: 'balance', start: 9, end: 13 },
  channel: { file: 'channel', start: 15, end: 20 },
  payment: { file: 'payment', start: 6, end: 11 },
  reconcile: { file: 'payment', start: 12, end: 19 },
  check: { file: 'asset', start: 2, end: 6 },
};
const downloadHref = '/downloads/fiber-cwbtc-payment.zip';
const cwbtcProfileKey = 'fiber-docs:cwbtc-payment-v1';
const channelFundingCwbtc = '10';

function CwbtcChannelLiquidity({
  channel,
  transferred,
  pending,
}: {
  channel?: Pick<Channel, 'local_balance' | 'remote_balance'>;
  transferred?: bigint;
  pending: boolean;
}) {
  const local = channel ? BigInt(channel.local_balance) : undefined;
  const remote = channel ? BigInt(channel.remote_balance) : undefined;
  const total = (local ?? 0n) + (remote ?? 0n);
  const share = total > 0n ? Number((local ?? 0n) * 1_000_000n / total) / 10_000 : 0;
  return (
    <div className={lesson.liquidity} role="group" aria-label="Your node–Bottle B cWBTC channel liquidity">
      <dl aria-live="polite">
        <div>
          <dt>Your node</dt>
          <dd>
            {formatCwbtc(local)} cWBTC
            {transferred !== undefined && (
              <span className={lesson.liquidityDelta} data-direction="decrease">
                −{formatCwbtc(transferred)} cWBTC
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt>Bottle B</dt>
          <dd>
            {transferred !== undefined && (
              <span className={lesson.liquidityDelta} data-direction="increase">
                +{formatCwbtc(transferred)} cWBTC
              </span>
            )}
            {formatCwbtc(remote)} cWBTC
          </dd>
        </div>
      </dl>
      <div className={lesson.liquidityTrack} data-known={Boolean(channel)} data-loading={pending} aria-hidden="true">
        <span style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}

function KnowledgeCheck() {
  const [udtAnswer, setUdtAnswer] = useState('');
  const [udtChecked, setUdtChecked] = useState(false);

  return (
    <div className={lesson.experiment}>
      <fieldset className={lesson.knowledgeCheck}>
        <legend>
          How does Fiber know a channel or payment uses Testnet cWBTC instead of CKB?
        </legend>
        <label>
          <input
            type="radio"
            name="cwbtc-check"
            value="script"
            checked={udtAnswer === 'script'}
            onChange={() => { setUdtAnswer('script'); setUdtChecked(false); }}
          />
          <span>By matching the token’s type script</span>
        </label>
        <label>
          <input
            type="radio"
            name="cwbtc-check"
            value="ticker"
            checked={udtAnswer === 'ticker'}
            onChange={() => { setUdtAnswer('ticker'); setUdtChecked(false); }}
          />
          <span>By passing the ticker string <code>&quot;cWBTC&quot;</code> as the currency field</span>
        </label>
      </fieldset>
      <button
        className={lesson.primary}
        disabled={!udtAnswer}
        onClick={() => setUdtChecked(true)}
        type="button"
      >
        Check answer
      </button>
      {udtChecked && (
        <p className={lesson.feedback} role="status">
          {udtAnswer === 'script'
            ? 'Correct. The type script identifies the token even if another token uses the same name.'
            : 'Try again. Two different tokens can use the same ticker.'}
        </p>
      )}
    </div>
  );
}

export function FiberCwbtcPaymentTutorial({ codeFiles }: { codeFiles: RoutingCodeFile[] }) {
  const runtime = useFiberRoutingNode(cwbtcProfileKey, undefined, cwbtcWhitelist);
  const [savedProfile, setSavedProfile] = useState<boolean | null>(null);
  const [walletCwbtc, setWalletCwbtc] = useState<bigint | null>(null);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [draftAmount, setAmount] = useState<string>();
  const payment = useDirectPayment(runtime, 'cwbtc');
  const { record, pending: paymentPending, checking: checkingPayment, error: paymentError } = payment;
  const sentAmount = record?.amount ?? '1';
  const amount = draftAmount ?? sentAmount;
  const paymentStatus = record?.status ?? 'Not sent';
  const paymentHash = record?.hash;
  const paymentFee = record?.fee;
  const beforePaymentChannel = record?.before ?? null;
  const [stage, setStage] = useState<ChannelProgressStage>('idle');
  const [slowOpening, setSlowOpening] = useState(false);
  const [openRpcSnapshot, setOpenRpcSnapshot] = useState<{ request: Record<string, unknown>; response: unknown } | null>(null);
  const [history, setHistory] = useState<string[]>([]);

  useEffect(() => {
    try {
      setSavedProfile(Boolean(savedNodeIdentifier(window.localStorage, cwbtcProfileKey)));
    } catch {
      setSavedProfile(false);
    }
  }, []);

  const channel = useMemo(
    () =>
      findMatchingChannel(runtime.channels, bottlePeer.pubkey, (item) =>
        isCwbtcType(item.funding_udt_type_script),
      ),
    [runtime.channels],
  );
  const ready = isChannelReady(channel);
  const connected = runtime.peers.some((key) => samePubkey(key, bottlePeer.pubkey));
  const pendingOpen = ['connecting', 'submitting', 'confirming'].includes(stage);
  const fundingLock = runtime.nodeInfo?.default_funding_lock_script;
  const state = channel?.state.state_name;
  useEffect(() => {
    if (!state) return;
    const label = channelStateLabel(state);
    setHistory(previous => previous.at(-1) === label ? previous : [...previous, label]);
  }, [state]);

  useEffect(() => {
    if (!pendingOpen) {
      setSlowOpening(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowOpening(true), 60_000);
    return () => window.clearTimeout(timer);
  }, [pendingOpen]);

  const refreshCwbtc = useCallback(async () => {
    if (!fundingLock) return;
    try {
      setWalletCwbtc(await queryCwbtcBalance(fundingLock));
    } catch (error) {
      runtime.setError(error instanceof Error ? error.message : 'Unable to query cWBTC.');
    }
  }, [fundingLock, runtime.setError]);

  const refreshAll = useCallback(async () => {
    if (!runtime.nodeInfo || refreshingAll) return;
    setRefreshingAll(true);
    runtime.setError('');
    try {
      await Promise.all([runtime.refresh(), refreshCwbtc()]);
    } catch (error) {
      runtime.setError(error instanceof Error ? error.message : 'Unable to refresh balances.');
    } finally {
      setRefreshingAll(false);
    }
  }, [refreshCwbtc, refreshingAll, runtime]);

  useEffect(() => {
    if (runtime.nodeInfo) void refreshCwbtc();
  }, [refreshCwbtc, runtime.nodeInfo]);

  useEffect(() => {
    if (channel) setStage(progressFromChannelState(channel));
  }, [channel]);

  const hasEnoughCkb = (runtime.balance ?? 0n) > cwbtcReserveCkb * cwbtcUnit;
  const hasEnoughCwbtc = (walletCwbtc ?? 0n) >= BigInt(cwbtcToHex(channelFundingCwbtc));
  const funded = hasEnoughCkb && hasEnoughCwbtc;

  const open = useCallback(async () => {
    const node = runtime.nodeRef.current;
    if (!node) return;
    setStage('connecting');
    try {
      const online = connected || (await runtime.connect(bottlePeer));
      if (!online) return setStage('error');
      const existing = findMatchingChannel(
        (await node.listChannels()).channels,
        bottlePeer.pubkey,
        (item) => isCwbtcType(item.funding_udt_type_script),
      );
      if (existing) {
        setStage(progressFromChannelState(existing));
        await runtime.refresh();
        return;
      }
      if (!hasEnoughCkb) {
        throw new Error(`Fund your node with more than ${cwbtcReserveCkb} Testnet CKB (500 CKB recommended) before opening a cWBTC channel.`);
      }
      if (!hasEnoughCwbtc) {
        throw new Error(`Fund your node with at least ${channelFundingCwbtc} Testnet cWBTC before opening the channel.`);
      }
      setStage('submitting');
      const params = {
        pubkey: bottlePeer.pubkey,
        funding_amount: cwbtcToHex(channelFundingCwbtc),
        funding_udt_type_script: cwbtcTypeScript,
        public: true,
      };
      const result = await runtime.run('open cWBTC channel', (current) => current.openChannel(params));
      if (!result) return setStage('error');
      setOpenRpcSnapshot({ request: params, response: result });
      setStage('confirming');
      await runtime.refresh();
    } catch (error) {
      setStage('error');
      runtime.setError(error instanceof Error ? error.message : 'Unable to open the cWBTC channel.');
    }
  }, [connected, hasEnoughCkb, hasEnoughCwbtc, runtime]);

  const paymentSucceeded = paymentStatus === 'Success';
  const paymentFailed = paymentStatus === 'Failed';

  const amountCheck = (() => {
    try {
      const units = BigInt(cwbtcToHex(amount));
      const local = channel ? BigInt(channel.local_balance) - BigInt(channel.offered_tlc_balance) : 0n;
      if (ready && !paymentPending && local <= 0n) {
        return { valid: false, error: 'No cWBTC is available to send on this channel.' };
      }
      if (ready && !paymentPending && units > local) {
        return { valid: false, error: `Enter no more than ${formatCwbtc(local)} cWBTC (available in your channel).` };
      }
      return { valid: true, error: '' };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'Enter a valid cWBTC amount.' };
    }
  })();

  const canSend = payment.ready && ready && connected && amountCheck.valid && !runtime.busy && !paymentPending && !checkingPayment;
  const pay = () => {
    if (!canSend || !channel) return;
    void payment.send(amount.trim(), channel, {
      target_pubkey: bottlePeer.pubkey, amount: cwbtcToHex(amount),
      udt_type_script: cwbtcTypeScript, keysend: true,
    });
  };

  const channelPrerequisite = runtime.busy === 'start'
    ? 'Wait for the browser node to finish starting.'
    : !runtime.nodeInfo
      ? 'Start your browser node before opening a cWBTC channel.'
      : !channel && !hasEnoughCkb && !pendingOpen
        ? `Fund your node with more than ${cwbtcReserveCkb} Testnet CKB (500 CKB recommended).`
        : !channel && !hasEnoughCwbtc && !pendingOpen
          ? `Fund your node with at least ${channelFundingCwbtc} Testnet cWBTC from the cWBTC faucet.`
          : '';

  const paidUnits = paymentSucceeded ? BigInt(cwbtcToHex(sentAmount)) : undefined;
  const reconciled = matchesDirectTransfer(beforePaymentChannel, channel, paidUnits);

  const starting = runtime.busy === 'start';
  const started = Boolean(runtime.nodeInfo);
  const canOpen = !channel && !pendingOpen && !channelPrerequisite && !runtime.busy;
  const reconnect = Boolean(channel && !connected && !starting);
  const needFunds = !funded && !channel && !pendingOpen;
  const nodeLabel = starting ? 'Starting…' : started ? 'Node running' : savedProfile ? 'Ready to restore' : 'Ready to start';
  const channelLabel = ready ? 'Channel ready' : pendingOpen ? 'Opening…' : stage === 'error' ? 'Open failed' : 'Not opened';
  const paymentLabel = paymentSucceeded ? 'Payment successful' : paymentPending ? 'Sending…' : paymentStatus;
  const sendHint = !started ? 'Prepare your browser node first.'
    : !ready ? 'Wait for the cWBTC channel to open.'
    : !connected ? 'Reconnect to Bottle before sending.'
    : paymentPending ? 'Wait for confirmation before sending another payment.'
    : amountCheck.error || null;
  const ckbBalance = runtime.balance === null ? '—' : hexToCkb(runtime.balance);
  const error = /timed? ?out/i.test(runtime.error)
    ? 'The Testnet request timed out. Refresh balances to check the latest state.'
    : runtime.error;
  const faucets = [
    { name: 'CKB', url: 'https://faucet.nervos.org', enough: hasEnoughCkb },
    { name: 'cWBTC', url: 'https://faucet-cwbtc.ckb.dev/', enough: hasEnoughCwbtc },
  ];
  const liveDemo = (
    <>
      <DemoSteps steps={[
        ['Prepare node', 'Enable cWBTC support.'],
        ['Fund address', 'Receive CKB and cWBTC.'],
        ['Open channel', 'Lock 10 cWBTC with Bottle.'],
        ['Send payment', 'Pay Bottle in cWBTC.'],
      ]} />
      <div className={styles.channelDemoSurface} id="setup">
        <div className={styles.paymentPreviewStage}>
          <div className={styles.paymentCard}>
            <PaymentStatusGrid
              node={[nodeLabel, started && !starting ? styles.statusSuccess : styles.statusWaiting]}
              peer={[connected ? 'Connected' : stage === 'connecting' ? 'Connecting…' : 'Offline', connected ? styles.statusSuccess : styles.statusIdle]}
              channel={[channelLabel, ready ? styles.statusSuccess : pendingOpen ? styles.statusWaiting : stage === 'error' ? styles.statusError : styles.statusIdle]}
              payment={[paymentLabel, paymentSucceeded ? styles.statusSuccess : paymentFailed ? styles.statusError : paymentPending ? styles.statusWaiting : styles.statusIdle]}
            />

            <div className={styles.paymentFlow} id="node-cwbtc">
              <div className={styles.paymentFlowNumber}>1</div>
              <div className={styles.paymentFlowBody}>
                <strong>Prepare browser node</strong>
                <span>This tutorial uses a separate node configured for cWBTC. It connects to Bottle when you open the channel.</span>
                {runtime.nodeInfo && (
                  <div className={styles.addressLine}>
                    <code title={runtime.nodeInfo.pubkey}>{shorten(runtime.nodeInfo.pubkey, 12, 10)}</code>
                    <CopyIconButton value={runtime.nodeInfo.pubkey} label="Copy node pubkey" />
                  </div>
                )}
              </div>
              <button
                className={`${styles.startButton} ${styles.demoAction} ${!started ? styles.demoPrimaryAction : ''}`}
                disabled={savedProfile === null || started || Boolean(runtime.busy)}
                onClick={runtime.isolationReady === false ? () => window.location.reload() : runtime.start}
                type="button"
              >
                {starting ? (savedProfile ? 'Restoring…' : 'Preparing…')
                  : runtime.isolationReady === false ? 'Reload to enable WASM'
                  : started ? 'Node running' : savedProfile ? 'Restore browser node' : 'Prepare browser node'}
              </button>
            </div>

            <div className={styles.paymentFlow} id="fund">
              <div className={styles.paymentFlowNumber}>2</div>
              <div className={styles.paymentFlowBody}>
                <strong>Fund the address</strong>
                {needFunds && <span>Use this address at both faucets. Allow 500 Testnet CKB for storage and fees. The token faucet sends 100 cWBTC.</span>}
                <div className={styles.addressLine}>
                  <code title={runtime.address}>{runtime.address ? shorten(runtime.address, 14, 10) : 'Waiting for address'}</code>
                  {runtime.address && <CopyIconButton value={runtime.address} label="Copy funding address" />}
                </div>
                <span>On-chain balance · <b>{ckbBalance} CKB</b> · <b>{formatCwbtc(walletCwbtc)} cWBTC</b></span>
                {needFunds && started && <span>Confirmation usually takes about 30 seconds. Refresh to check both balances.</span>}
              </div>
              <div className={`${styles.fundingActions} ${token.faucets}`}>
                {needFunds && faucets.filter(faucet => !faucet.enough).map(({ name, url }) => (
                  runtime.address
                    ? <a key={name} className={`${styles.demoAction} ${styles.demoPrimaryAction}`} href={url} rel="noreferrer" target="_blank">Get {name} ↗</a>
                    : <button key={name} className={styles.demoAction} disabled type="button">Get {name} ↗</button>
                ))}
                <button
                  type="button"
                  className={styles.demoAction}
                  disabled={!started || refreshingAll || Boolean(runtime.busy)}
                  onClick={refreshAll}
                  aria-label="Refresh on-chain CKB and cWBTC balances"
                >
                  <RefreshIcon />{refreshingAll ? 'Refreshing…' : 'Refresh'}
                </button>
              </div>
            </div>

            <div className={styles.paymentFlow} id="channel">
              <div className={styles.paymentFlowNumber}>3</div>
              <div className={styles.paymentFlowBody}>
                <strong>Open a {channelFundingCwbtc} cWBTC channel</strong>
                <span>{slowOpening && pendingOpen
                  ? 'Still opening. You can reload and restore this node to check the same channel.'
                  : reconnect ? 'Reconnect to use your existing channel.'
                  : `Your node reserves ${cwbtcReserveCkb} CKB for settlement. Only cWBTC moves during payments.`}</span>
              </div>
              <ActionHint id="token-channel-requirement" label="Open channel" reason={channelPrerequisite || null}>
                <button
                  type="button"
                  className={`${styles.channelButton} ${styles.demoAction} ${canOpen || reconnect ? styles.demoPrimaryAction : ''}`}
                  disabled={reconnect ? Boolean(runtime.busy) : !canOpen}
                  onClick={reconnect ? () => void runtime.connect(bottlePeer) : open}
                >
                  {reconnect ? 'Reconnect channel' : ready ? 'Channel ready' : pendingOpen ? 'Opening…' : 'Open channel'}
                </button>
              </ActionHint>
            </div>
            {(channel || pendingOpen) && <ChannelTimeline state={state} />}
            {channel && <ChannelDetails channelId={channel.channel_id} fundingTxHash={fundingTransactionHash(channel.channel_outpoint)} />}

            <div className={styles.paymentFlow} id="pay">
              <div className={styles.paymentFlowNumber}>4</div>
              <div className={styles.paymentFlowBody}>
                <strong>Send cWBTC to Bottle</strong>
                <label>
                  <input
                    aria-label="Payment amount in cWBTC"
                    disabled={!ready || paymentPending || Boolean(runtime.busy)}
                    inputMode="decimal"
                    value={amount}
                    onChange={event => setAmount(event.target.value)}
                  />
                  <span>cWBTC</span>
                </label>
              </div>
              <ActionHint id="token-payment-requirement" label="Send payment" reason={sendHint}>
                <button
                  type="button"
                  className={`${styles.paymentButton} ${styles.demoAction} ${canSend ? styles.demoPrimaryAction : ''}`}
                  disabled={!canSend}
                  onClick={pay}
                >
                  {paymentPending ? 'Sending…' : 'Send payment'}
                </button>
              </ActionHint>
            </div>
            {ready && !paymentPending && amountCheck.error && <p role="alert" className={styles.paymentError}>{amountCheck.error}</p>}
            {error && <p role="alert" className={styles.paymentError}>{error}</p>}
            {paymentPending && (
              <div className={`${token.pending} ${lesson.waitingBanner}`} role="status">
                {paymentError}
                <button type="button" className={styles.demoAction} disabled={checkingPayment || Boolean(runtime.busy)} onClick={payment.check}>
                  {checkingPayment ? 'Checking…' : 'Check payment status'}
                </button>
              </div>
            )}
            {!paymentPending && paymentError && <p role="alert" className={styles.paymentError}>{paymentError}</p>}
            {paymentHash && (
              <div className={`${styles.paymentReceipt} ${!paymentSucceeded ? styles.channelDetails : ''}`} role="status">
                <span>Payment receipt</span>
                <dl>
                  <div><dt>Status</dt><dd>{paymentStatus}</dd></div>
                  <div><dt>Amount</dt><dd>{sentAmount} cWBTC</dd></div>
                  <div>
                    <dt>Payment hash</dt>
                    <dd className={styles.copyableValue}>
                      <span title={paymentHash}>{shorten(paymentHash)}</span>
                      <CopyIconButton value={paymentHash} label="Copy payment hash" />
                    </dd>
                  </div>
                  {paymentSucceeded && <div><dt>Local balance</dt><dd>
                    {reconciled && beforePaymentChannel && channel
                      ? `${formatCwbtc(BigInt(beforePaymentChannel.local_balance))} → ${formatCwbtc(BigInt(channel.local_balance))} cWBTC`
                      : 'Waiting for channel balances…'}
                  </dd></div>}
                </dl>
              </div>
            )}
          </div>

          <div className={styles.eventPanel}>
            <div className={styles.eventPanelHeader}>
              <span>Runtime events and results</span>
              <i className={`${styles.liveDot} ${error || paymentFailed ? styles.statusError : started ? styles.statusSuccess : styles.statusIdle}`} />
            </div>
            <div className={styles.eventList}>
              <div><time>NODE</time><code>state</code><span>{nodeLabel}</span></div>
              <div className={connected ? styles.eventConnected : undefined}><time>PEER</time><code>connection</code><span>{connected ? 'Connected' : 'Offline'}</span></div>
              {!state && !record && !error && (
                <div className={styles.eventEmpty}><span>Channel and payment events will appear here.</span></div>
              )}
              {history.map((label, index) => (
                <div key={index}><time>CH {String(index + 1).padStart(2, '0')}</time><code>channel_state</code><span>{label}</span></div>
              ))}
              {record && <div><time>PAY</time><code>send_payment</code><span>{sentAmount} cWBTC · {paymentStatus}</span></div>}
            </div>
            <div className={token.results} id="reconcile">
              {ready && channel && (
                <>
                  <CwbtcChannelLiquidity channel={channel} pending={paymentPending} transferred={reconciled ? paidUnits : undefined} />
                  {paymentSucceeded && <p role="status">
                    {reconciled
                      ? `Your channel balance fell by ${sentAmount} cWBTC and Bottle’s rose by the same amount. Your on-chain wallet balance stays the same.`
                      : 'Payment succeeded. Refresh balances to confirm the transfer.'}
                  </p>}
                </>
              )}
              {openRpcSnapshot && (
                <LiveRpcInspector kind="response" method="open_channel" request={openRpcSnapshot.request} response={openRpcSnapshot.response} />
              )}
              {paymentHash && (
                <LiveRpcInspector
                  method="send_payment"
                  request={{
                    target_pubkey: bottlePeer.pubkey, amount: cwbtcToHex(sentAmount),
                    udt_type_script: cwbtcTypeScript, keysend: true, custom_records: { '0x1': record.tag },
                  }}
                  response={{ status: paymentStatus, payment_hash: paymentHash, fee: paymentFee }}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <RoutingTutorialFrame
      demoFirst
      tutorialId="cwbtc-payment"
      demoTitle="Pay with cWBTC over Fiber"
      demoDescription="cWBTC is a token that stands in for wrapped Bitcoin on CKB Testnet. Open a channel with Bottle and send 1 cWBTC without using real bitcoin."
      continuation={<>New to channels? Start with <Link href="/docs/build/open-channel-payment">Open a Fiber Channel and Send a Payment</Link>.</>}
      liveDemo={liveDemo}
      walkthroughDescription="See how Fiber identifies a token, locks it in a channel, and updates balances when you pay."
      article={<CwbtcWalkthrough />}
      codeFiles={codeFiles}
      sectionCode={sectionCode}
      defaultFile="asset"
      downloadHref={downloadHref}
    />
  );
}

function CwbtcWalkthrough() {
  return (
    <>
      <section className={styles.section} data-tutorial-section="asset">
        <div className={styles.stepLabel}><span>1</span> Prepare the node</div>
        <h2>Identify the token</h2>
        <p>On CKB, anyone can issue a user-defined token (UDT). Two tokens can share a name. Fiber checks the token’s <strong>type script</strong> to tell them apart.</p>
        <p className={styles.followupParagraph}>The browser node loads <code>cwbtcWhitelist</code> at startup. It specifies the script and the code dependencies needed to spend cWBTC. Your node stores its identity and channels in IndexedDB, so you can restore them after a refresh.</p>
        <p className={styles.followupParagraph}>Compare the script with the <a className={styles.inlineDownloadLink} href="https://faucet-cwbtc.ckb.dev/guide.html" target="_blank" rel="noreferrer">cWBTC token reference</a>.</p>
      </section>
      <section className={styles.section} data-tutorial-section="balance" id="balances">
        <div className={styles.stepLabel}><span>2</span> Check funding</div>
        <h2>One address, two balances</h2>
        <p>Your funding address receives CKB for storage and fees, plus the cWBTC you’ll use for payments. The two faucet transactions may confirm at different times.</p>
        <p className={styles.followupParagraph}>To calculate the token balance, <code>queryCwbtcBalance()</code> looks up cells owned by your address, filters for the cWBTC type script, and adds the token amounts stored in their data.</p>
      </section>
      <section className={styles.section} data-tutorial-section="channel">
        <div className={styles.stepLabel}><span>3</span> Open the channel</div>
        <h2>Fund a channel with tokens</h2>
        <p>The node checks for a matching channel with Bottle. To open one, pass the token’s type script as <code>funding_udt_type_script</code>. Each cWBTC has eight decimal places, so <code>cwbtcToHex('10')</code> encodes one billion base units.</p>
        <p className={styles.followupParagraph}>Once the funding transaction confirms, a wallet that started with 100 cWBTC holds 90 cWBTC on-chain. The other 10 cWBTC are in your channel.</p>
        <details className={lesson.supportingDetails}>
          <summary>What happens in the six opening stages?</summary>
          <div className={styles.checkList}>
            {channelOpeningStates.map(name => <span key={name}><strong>{name}</strong> — {channelOpeningDescriptions[name]}</span>)}
          </div>
        </details>
      </section>
      <section className={styles.section} data-tutorial-section="payment">
        <div className={styles.stepLabel}><span>4</span> Send payment</div>
        <h2>Pay Bottle in cWBTC</h2>
        <p>Once the channel reaches <code>CHANNEL_READY</code>, pass the same type script as <code>udt_type_script</code> in <code>sendPayment()</code>. This tells Fiber which asset to send.</p>
        <p className={styles.followupParagraph}>Bottle accepts direct payments without an invoice. Set <code>keysend</code> to <code>true</code> and specify Bottle’s public key and the amount.</p>
      </section>
      <section className={styles.section} data-tutorial-section="reconcile">
        <div className={styles.stepLabel}>Confirm the result</div>
        <h2>Compare the balances</h2>
        <p>Wait for the payment status to reach <code>Success</code>. After a 1 cWBTC payment, your side of a fresh channel holds 9 cWBTC and Bottle’s side holds 1. The wallet still holds 90 cWBTC because the payment happened off-chain.</p>
        <p className={styles.followupParagraph}>If you reload during payment, restore the same node. The demo checks the pending payment before enabling another send.</p>
      </section>
      <section className={`${styles.section} ${token.quiz}`} data-tutorial-section="check" id="check">
        <div className={styles.stepLabel}>Knowledge check</div>
        <h2>Check your understanding</h2>
        <KnowledgeCheck />
      </section>
      <section className={styles.section} data-tutorial-section="starter" id="build-your-own">
        <div className={styles.stepLabel}>Optional local setup</div>
        <h2>Build your own token payment app</h2>
        <p><a className={styles.inlineDownloadLink} href={downloadHref} download>Download the starter project</a>, extract it and run <code>npm install</code> followed by <code>npm run dev</code>. Open the local URL printed in your terminal.</p>
        <p className={styles.followupParagraph}>Try adding invoices with <code>newInvoice()</code> and the cWBTC type script. Or adapt the checkout for another Testnet token by replacing the script and cell dependencies and connecting to a peer that supports it.</p>
      </section>
    </>
  );
}
