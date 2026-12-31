'use client';

import { useEffect, useState } from 'react';
import type { Channel } from '@fiber-pay/sdk/browser';
import { CopyIconButton } from './copy-icon-button';
import {
  bottlePeer,
  ckbToHex,
  findReusableChannel,
  hexToCkb,
  samePubkey,
  shorten,
  type RoutingNodeRuntime,
} from './fiber-routing-runtime';
import {
  type ChannelProgressStage,
  isChannelReady,
  progressFromChannelState,
} from './fiber-tutorial-utils';
import { inboundTransferPlan, channelOpeningProgress } from './multi-hop-progress';
import { useDirectPayment } from './use-direct-payment';
import { previewInboundRoute } from './lesson-payments';
import { encryptedNodeStatus } from './encrypted-data-session';
import styles from './fiber-wasm-quickstart.module.css';
import lesson from './encrypted-data-lesson.module.css';

export type { RoutingNodeRuntime } from './fiber-routing-runtime';

function getNodeStatus(runtime: RoutingNodeRuntime) {
  return encryptedNodeStatus({
    nodeState: runtime.nodeState,
    starting: runtime.busy === 'start',
    hasNode: Boolean(runtime.nodeInfo),
    hasChannel: Boolean(findReusableChannel(runtime.channels, bottlePeer.pubkey)),
    connected: runtime.peers.some((peer) => samePubkey(peer, bottlePeer.pubkey)),
    error: Boolean(runtime.error),
  });
}

export function SetupNodeCard({
  label,
  mark,
  nodeId,
  runtime,
  channelAmount,
  readyToStart = true,
  savedProfile = false,
  onStart,
}: {
  label: string;
  mark: 'A' | 'C';
  nodeId: string;
  runtime: RoutingNodeRuntime;
  channelAmount: string;
  readyToStart?: boolean;
  savedProfile?: boolean;
  onStart?: () => void;
}) {
  const channel = findReusableChannel(runtime.channels, bottlePeer.pubkey);
  const funded = (runtime.balance ?? 0n) > BigInt(ckbToHex(channelAmount));
  const status = getNodeStatus(runtime);
  const title = runtime.busy === 'start' ? (savedProfile ? 'Restoring node…' : 'Starting node…')
    : status.tone === 'error' ? 'Node error'
    : !runtime.nodeInfo ? (savedProfile ? 'Ready to restore' : 'Ready to start')
    : runtime.nodeState === 'stopped' ? 'Node stopped' : 'Node running';

  return (
    <div id={nodeId} className={`${lesson.experiment} ${lesson.nodeSetup}`} aria-label={`${label} setup`}>
      <div className={lesson.nodeCardHeader}>
        <span className={lesson.nodeMark} aria-hidden="true">{mark}</span>
        <div>
          <span className={lesson.nodeCardLabel}>{label}</span>
          <strong>{title}</strong>
        </div>
        <span className={lesson.cardStatus} data-tone={status.tone} role="status" aria-label={`${label}: ${status.label}`}>
          <i aria-hidden="true" />
        </span>
      </div>
      <div className={lesson.nodeIdentity}>
        <span className={lesson.nodeCardLabel}>Node pubkey</span>
        <div className={lesson.copyableValue}>
          <code title={runtime.nodeInfo?.pubkey}>
            {runtime.nodeInfo?.pubkey ? shorten(runtime.nodeInfo.pubkey, 12, 10) : 'Waiting for node'}
          </code>
          {runtime.nodeInfo?.pubkey && (
            <CopyIconButton value={runtime.nodeInfo.pubkey} label={`Copy ${label} pubkey`} />
          )}
        </div>
      </div>
      <details className={lesson.supportingDetails}>
        <summary>Node technical details</summary>
        <dl className={lesson.nodeFacts}>
          <div><dt>Runtime</dt><dd>Fiber WASM</dd></div>
          <div><dt>Storage</dt><dd>IndexedDB</dd></div>
          <div><dt>Transport</dt><dd>WSS</dd></div>
        </dl>
      </details>
      {!runtime.nodeInfo && (
        <div className={lesson.actions}>
          <button
            className={lesson.primary}
            disabled={!readyToStart || Boolean(runtime.busy)}
            onClick={runtime.isolationReady === false ? () => window.location.reload() : (onStart ?? runtime.start)}
            type="button"
          >
            {runtime.busy === 'start'
              ? (savedProfile ? 'Restoring Fiber…' : 'Starting Fiber…')
              : runtime.isolationReady === false
                ? 'Reload to enable WASM'
                : savedProfile
                  ? 'Restore WASM node'
                  : 'Start WASM node'}
            <span aria-hidden="true">→</span>
          </button>
        </div>
      )}
      {runtime.nodeInfo && runtime.busy !== 'start' && runtime.address && (
        <div className={lesson.fundingAddress}>
          <span className={lesson.nodeCardLabel}>Funding address</span>
          <div className={lesson.copyableValue}>
            <code title={runtime.address}>{shorten(runtime.address, 14, 12)}</code>
            <CopyIconButton value={runtime.address} label={`Copy ${label} address`} />
          </div>
          <div className={lesson.balanceSummary}>
            <dl className={lesson.onChainBalance}>
              <dt className={lesson.balanceLabel}>
                <span className={lesson.nodeCardLabel}>On-chain CKB</span>
                <button
                  className={lesson.refreshIcon}
                  aria-label={`Refresh ${label} on-chain balance`}
                  aria-busy={runtime.busy === 'refresh'}
                  title="Refresh balance"
                  disabled={Boolean(runtime.busy)}
                  onClick={() => void runtime.run('refresh', () => runtime.refresh())}
                  type="button"
                >
                  <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none">
                    <path d="M13.25 6A5.5 5.5 0 1 0 13.5 9" />
                    <path d="M13.25 2.75V6H10" />
                  </svg>
                </button>
              </dt>
              <dd>{runtime.balance === null ? '—' : hexToCkb(runtime.balance)}<span>CKB</span></dd>
            </dl>
            {runtime.balance !== null && !funded && !channel && (
              <p className={lesson.waitingBanner} role="status">
                Faucet confirmation usually takes about 30s, sometimes longer. Refresh to check.
              </p>
            )}
          </div>
          {runtime.balance !== null && !funded && !channel && (
            <div className={lesson.fundingActions}>
              <a className={lesson.primary} href="https://faucet.nervos.org" rel="noreferrer" target="_blank">
                Get Testnet CKB ↗
              </a>
            </div>
          )}
        </div>
      )}
      {runtime.error && !channel && <p role="alert" className={styles.paymentError}>{runtime.error}</p>}
    </div>
  );
}

function LiquidityDelta({ amount }: { amount: bigint }) {
  return (
    <span className={lesson.liquidityDelta} data-direction={amount < 0n ? 'decrease' : 'increase'}>
      {amount < 0n ? '−' : '+'}{hexToCkb(amount < 0n ? -amount : amount)} CKB
    </span>
  );
}

export function ChannelLiquidity({
  channel,
  label,
  pending = false,
  bottleFirst = false,
  before,
  transferred,
}: {
  channel?: Pick<Channel, 'local_balance' | 'remote_balance'>;
  label: string;
  pending?: boolean;
  bottleFirst?: boolean;
  before?: Pick<Channel, 'local_balance' | 'remote_balance'>;
  transferred?: bigint;
}) {
  const leftLabel = bottleFirst ? 'Bottle B' : label;
  const rightLabel = bottleFirst ? label : 'Bottle B';
  const leftSide = bottleFirst ? 'remote_balance' : 'local_balance';
  const rightSide = bottleFirst ? 'local_balance' : 'remote_balance';
  const left = channel ? BigInt(channel[leftSide]) : undefined;
  const right = channel ? BigInt(channel[rightSide]) : undefined;
  const total = (left ?? 0n) + (right ?? 0n);
  const share = total > 0n ? Number((left ?? 0n) * 1_000_000n / total) / 10_000 : 0;
  const leftDelta = before && left !== undefined ? left - BigInt(before[leftSide]) : 0n;
  const rightDelta = before && right !== undefined ? right - BigInt(before[rightSide]) : 0n;
  const showDelta = transferred !== undefined && transferred !== 0n && leftDelta === -transferred && rightDelta === transferred;
  const leftChange = showDelta && <LiquidityDelta amount={leftDelta} />;
  const rightChange = showDelta && <LiquidityDelta amount={rightDelta} />;

  return (
    <div className={lesson.liquidity} role="group" aria-busy={pending} aria-label={`${leftLabel}–${rightLabel} channel liquidity`}>
      <dl aria-live="polite">
        <div><dt>{leftLabel}</dt><dd>{hexToCkb(left)} CKB{leftChange}</dd></div>
        <div><dt>{rightLabel}</dt><dd>{rightChange}{hexToCkb(right)} CKB</dd></div>
      </dl>
      <div className={lesson.liquidityTrack} data-known={Boolean(channel)} data-loading={pending || undefined} aria-hidden="true">
        <span style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}

export function OpenChannelCard({
  label,
  liquidityLabel,
  nodeLetter,
  runtime,
  channelAmount,
  stage,
  setStage,
}: {
  label: string;
  liquidityLabel: string;
  nodeLetter: 'A' | 'C';
  runtime: RoutingNodeRuntime;
  channelAmount: string;
  stage: ChannelProgressStage;
  setStage: (stage: ChannelProgressStage) => void;
}) {
  const channel = findReusableChannel(runtime.channels, bottlePeer.pubkey);
  const ready = isChannelReady(channel);
  const connected = runtime.peers.some((pubkey) => samePubkey(pubkey, bottlePeer.pubkey));
  const funded = (runtime.balance ?? 0n) > BigInt(ckbToHex(channelAmount));
  const pending = ['connecting', 'submitting', 'confirming'].includes(stage);
  const { refreshChannels, setError } = runtime;
  const stateName = channel?.state.state_name;
  const lifecycle = channelOpeningProgress(stateName);

  const open = async () => {
    const node = runtime.nodeRef.current;
    if (!node) return;
    let hasFundingRequest = false;
    setStage('connecting');
    try {
      const peerConnected =
        runtime.peers.some((key) => samePubkey(key, bottlePeer.pubkey)) ||
        (await runtime.connect(bottlePeer));
      if (!peerConnected) return setStage('error');
      const existing = findReusableChannel(
        (await node.listChannels()).channels,
        bottlePeer.pubkey,
      );
      if (existing) {
        hasFundingRequest = true;
        setStage(progressFromChannelState(existing));
        await refreshChannels();
        return;
      }
      if (!funded) {
        throw new Error(`Fund this node with more than ${channelAmount} on-chain Testnet CKB before opening a channel.`);
      }
      setStage('submitting');
      const opened = await runtime.run('open channel', (current) =>
        current.openChannel({
          pubkey: bottlePeer.pubkey,
          funding_amount: ckbToHex(channelAmount),
          public: true,
        }),
      );
      if (!opened) return setStage('error');
      hasFundingRequest = true;
      setStage('confirming');
      await refreshChannels();
    } catch (error) {
      if (!hasFundingRequest) setStage('error');
      setError(
        error instanceof Error
          ? error.message
          : hasFundingRequest
            ? 'Unable to read the channel status.'
            : 'Unable to open the channel.',
      );
    }
  };

  useEffect(() => {
    if (channel) setStage(progressFromChannelState(channel));
  }, [channel, setStage]);

  const prerequisite = runtime.busy === 'start'
    ? `Wait for node ${nodeLetter} to finish starting.`
    : !runtime.nodeInfo
      ? `Start node ${nodeLetter} before opening channel.`
      : !channel && !funded && !pending
        ? `Fund node ${nodeLetter} with more than ${channelAmount} on-chain CKB.`
        : '';
  const blocked = Boolean(prerequisite) || Boolean(runtime.busy) || pending;

  return (
    <div id={`channel-${nodeLetter.toLowerCase()}`} className={`${lesson.experiment} ${lesson.channelCard}`} aria-label={`${label} channel`}>
      <div className={lesson.channelCardHeader}><strong>Channel {nodeLetter} - B</strong></div>
      {(!channel || !ready || !connected) && (
        <div className={lesson.actions}>
          <button
            className={lesson.primary}
            aria-describedby={prerequisite ? `channel-${nodeLetter}-hint` : undefined}
            aria-busy={pending}
            disabled={blocked}
            onClick={() => void open()}
            type="button"
          >
            {pending
              ? 'Opening channel…'
              : channel && !connected
                ? 'Reconnect channel'
                : `Open ${channelAmount} CKB channel`}
            {pending && <span className={lesson.channelSpinner} aria-hidden="true" />}
          </button>
        </div>
      )}
      {prerequisite && (
        <p className={lesson.prerequisiteHint} id={`channel-${nodeLetter}-hint`}>
          <a href={nodeLetter === 'A' ? '#node-a' : '#node-c'}>{prerequisite}</a>
        </p>
      )}
      {(pending || channel) && (
        <details className={lesson.channelOpening} open={!ready}>
          <summary>{pending ? 'Opening channel' : 'View opening states'}</summary>
          <ol>
            {lifecycle.map(({ state, status }) => (
              <li
                aria-current={status === 'current' ? 'step' : undefined}
                aria-label={`${state}: ${status}`}
                data-state={status}
                key={state}
              >
                <span className={lesson.channelStageMarker} aria-hidden="true">
                  {status === 'current' ? <span className={lesson.channelSpinner} /> : status === 'complete' ? '✓' : '○'}
                </span>
                {state}
              </li>
            ))}
          </ol>
        </details>
      )}
      {ready && channel && (
        <ChannelLiquidity
          channel={channel}
          label={liquidityLabel}
          bottleFirst={nodeLetter === 'C'}
        />
      )}
      {runtime.error && (
        <p role="alert" className={styles.paymentError}>
          {/CHANNEL_V2 is required/i.test(runtime.error)
            ? 'Bottle and your browser node need Channel V2 support to open a new channel. Try again once the peer supports V2.'
            : runtime.error}
        </p>
      )}
    </div>
  );
}

export function ResultHeading({
  title,
  tone,
  heading: Heading = 'h4',
}: {
  title: string;
  tone: 'success' | 'held' | 'pending' | 'error';
  heading?: 'h3' | 'h4';
}) {
  const showMark = tone === 'success' || tone === 'held';
  return (
    <Heading className={`${lesson.resultHeading} ${showMark ? lesson.resultSuccess : lesson.resultStatus}`} data-tone={tone}>
      {showMark && (
        <span className={styles.multiHopOutcomeMark} data-tone="success" aria-hidden="true">
          {tone === 'held' ? (
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <rect x="4" y="10" width="16" height="11" rx="2" />
              <path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v3" />
            </svg>
          ) : '✓'}
        </span>
      )}
      {title}
    </Heading>
  );
}

export function ResultValue({ label, value, copyLabel }: { label: string; value: string; copyLabel: string }) {
  return (
    <dl className={lesson.resultValue}>
      <div>
        <dt className={lesson.nodeCardLabel}>{label}</dt>
        <dd className={lesson.copyableValue}>
          <code>{value}</code>
          <CopyIconButton value={value} label={copyLabel} />
        </dd>
      </div>
    </dl>
  );
}

export function LiveRpcInspector({
  method,
  request,
  response,
  kind = response === undefined ? 'preview' : 'summary',
  className,
}: {
  method: string;
  request: unknown;
  response?: unknown;
  kind?: 'preview' | 'response' | 'summary';
  className?: string;
}) {
  const summary = { preview: 'Preview RPC request', response: 'Inspect RPC response', summary: 'View status summary' }[kind];
  const payload = JSON.stringify(
    kind === 'summary' ? { method, params: request, summary: response }
      : kind === 'response' ? { method, params: request, result: response } : { method, params: request },
    null,
    2,
  );

  return (
    <details className={className ? `${lesson.supportingDetails} ${className}` : lesson.supportingDetails}>
      <summary>{summary} (<code>{method}</code>)</summary>
      <div className={lesson.codeFileHeading}>
        <span>JSON</span>
        <CopyIconButton value={payload} label={`Copy ${method} JSON`} />
      </div>
      <pre className={lesson.report} style={{ fontSize: '12px', lineHeight: 1.65, padding: '14px', overflowX: 'auto' }}>
        <code>{payload}</code>
      </pre>
    </details>
  );
}

export function PrepareInboundCard({
  receiverLabel,
  runtime,
  requiredAmount,
  enabled,
}: {
  receiverLabel: string;
  runtime: RoutingNodeRuntime;
  requiredAmount: bigint;
  enabled: boolean;
}) {
  const channel = findReusableChannel(runtime.channels, bottlePeer.pubkey);
  const ready = isChannelReady(channel);
  const plan = inboundTransferPlan(channel, requiredAmount);
  const transfer = useDirectPayment(runtime, 'inbound');
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');
  const working = transfer.pending;
  const sent = transfer.record?.status === 'Success';
  const beforeTransfer = transfer.record?.before;
  const enough = plan && requiredAmount > 0n && plan.inbound >= requiredAmount;
  const canPrepare = enabled && transfer.ready && !working && !checking && !runtime.busy && plan?.canSend;

  const prepare = async () => {
    const node = runtime.nodeRef.current;
    if (!node || !canPrepare || !channel || !plan) return;
    setChecking(true);
    setCheckError('');
    try {
      // The rendered balance can be one polling interval behind the node.
      const [{ channels }, { peers }] = await Promise.all([node.listChannels(), node.listPeers()]);
      const current = findReusableChannel(channels, bottlePeer.pubkey);
      const fresh = inboundTransferPlan(current, requiredAmount);
      if (runtime.nodeRef.current !== node) return;
      if (!current || current.channel_id !== channel.channel_id || !fresh?.canSend ||
          fresh.amount !== plan.amount || !peers.some(peer => samePubkey(peer.pubkey, bottlePeer.pubkey))) {
        setCheckError('The channel changed. Check the updated balances before continuing.');
        await runtime.refresh();
        return;
      }
      const amount = hexToCkb(fresh.amount);
      const params = { target_pubkey: bottlePeer.pubkey, amount: ckbToHex(amount), keysend: true };
      await previewInboundRoute(node, params);
      if (runtime.nodeRef.current === node) await transfer.send(amount, current, params);
    } catch (error) {
      setCheckError(/max outbound liquidity 0\b/i.test(String(error))
        ? `Fiber reports no spendable route from ${receiverLabel} to Bottle yet. No funds moved. Wait for the channel to sync, then try again.`
        : 'Could not confirm the route. Check the connection to Bottle and try again.');
    } finally {
      setChecking(false);
    }
  };

  const failedRoute = /failed to build route|max outbound liquidity|no path found/i.test(transfer.error);
  const transferError = failedRoute
    ? `Fiber couldn’t find a route from ${receiverLabel} to Bottle. Check the channel connection and available balance, then try again.`
    : transfer.error;
  const needsTransfer = !enough;
  return (
    <div className={`${lesson.experiment} ${lesson.centeredPanel}`} aria-label={`${receiverLabel} inbound liquidity`}>
      <ChannelLiquidity
        channel={ready ? channel : undefined}
        label={receiverLabel}
        bottleFirst
        pending={working}
        before={beforeTransfer?.channel_id === channel?.channel_id ? beforeTransfer : undefined}
        transferred={sent && transfer.record ? -BigInt(ckbToHex(transfer.record.amount)) : undefined}
      />
      {working ? (
        <div className={lesson.actions}>
          <button type="button" disabled={transfer.checking || Boolean(runtime.busy)} onClick={() => void transfer.check()}>
            {transfer.checking ? 'Checking…' : 'Check payment status'}
          </button>
        </div>
      ) : needsTransfer && plan ? (
        <div className={lesson.actions}>
          <button className={lesson.primary} disabled={!canPrepare} onClick={prepare} type="button">
            {checking ? 'Checking channel…' : `Send ${hexToCkb(plan.amount)} CKB to Bottle`}
          </button>
        </div>
      ) : null}
      {enough && !working && (
        <p className={lesson.feedback} role="status">
          Bottle B has <strong>{hexToCkb(plan.inbound)} CKB</strong> available toward {receiverLabel}.{' '}
          That covers the {hexToCkb(requiredAmount)} CKB payment.
        </p>
      )}
      {!enabled && !working && !runtime.busy && (
        <p className={lesson.prerequisiteHint}>
          <a href="#channels">Open both channels and connect both nodes to Bottle.</a>
        </p>
      )}
      {enabled && needsTransfer && plan && !plan.canSend && !working && (
        <p className={lesson.feedback} role="status">
          {plan.outbound < plan.amount
            ? `${receiverLabel} has ${hexToCkb(plan.outbound)} CKB available to send. Wait for pending payments to clear or add channel liquidity.`
            : `Check that ${receiverLabel}’s channel allows payments to Bottle.`}
        </p>
      )}
      {(working || needsTransfer) && (checkError || transferError) && (
        <p className={working ? lesson.waitingBanner : lesson.feedback} role="status">{checkError || transferError}</p>
      )}
    </div>
  );
}
