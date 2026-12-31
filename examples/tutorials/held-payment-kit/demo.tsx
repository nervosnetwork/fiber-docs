'use client';

import { useState, type ReactNode } from 'react';
import {
  bottlePeer, ckbToHex, findReusableChannel, hexToCkb, samePubkey, useFiberRoutingNode,
  type RoutingNodeRuntime,
} from '../../../components/tutorials/fiber-routing-runtime';
import {
  availableChannelBalance, inboundTransferPlan, invoiceAmountError, isMultiHopChannelReady,
} from '../../../components/tutorials/multi-hop-progress';
import { previewInboundRoute } from '../../../components/tutorials/lesson-payments';
import { useDirectPayment } from '../../../components/tutorials/use-direct-payment';
import { useHeldPayment } from '../../../components/tutorials/use-held-payment';

const channelAmount = '500';

function channelFor(node: RoutingNodeRuntime) {
  return findReusableChannel(node.channels, bottlePeer.pubkey);
}

function connected(node: RoutingNodeRuntime) {
  return node.peers.some(key => samePubkey(key, bottlePeer.pubkey));
}

async function openChannel(node: RoutingNodeRuntime) {
  if (!connected(node) && !(await node.connect(bottlePeer))) return;
  await node.run('open channel', async fiber => {
    const { channels } = await fiber.listChannels();
    if (!findReusableChannel(channels, bottlePeer.pubkey)) {
      if ((node.balance ?? 0n) <= BigInt(ckbToHex(channelAmount))) {
        throw Error('Fund this address and refresh the balance first.');
      }
      await fiber.openChannel({ pubkey: bottlePeer.pubkey, funding_amount: ckbToHex(channelAmount), public: true });
    }
    await node.refreshChannels();
  });
}

function NodeCard({ node, label }: { node: RoutingNodeRuntime; label: string }) {
  const channel = channelFor(node);
  const ready = channel && isMultiHopChannelReady(channel.state.state_name);
  const funded = (node.balance ?? 0n) > BigInt(ckbToHex(channelAmount));
  const [opening, setOpening] = useState(false);
  const busy = opening || Boolean(node.busy);
  return (
    <section className="card">
      <h2>{label}</h2>
      {node.busy === 'start' ? (
        <p className="waiting" role="status">{channel ? 'Reconnecting to Bottle…' : 'Starting node…'}</p>
      ) : !node.nodeInfo ? (
        <button disabled={busy} onClick={() => void node.start()}>Start node</button>
      ) : (
        <>
          <code>{node.address}</code>
          <p>On-chain balance · {node.balance === null ? 'Checking…' : hexToCkb(node.balance) + ' CKB'}</p>
          {!channel && !funded && (
            <>
              <p>Fund this address with more than {channelAmount} Testnet CKB to cover the channel and transaction fee.</p>
              <a href="https://faucet.nervos.org" rel="noreferrer" target="_blank">Get Testnet CKB ↗</a>
            </>
          )}
          {channel && (
            <>
              <code>{channel.state.state_name}</code>
              {ready ? (
                <p>{label} · {hexToCkb(channel.local_balance)} CKB<br />Bottle B · {hexToCkb(channel.remote_balance)} CKB</p>
              ) : <p className="waiting">Opening a channel can take several minutes.</p>}
            </>
          )}
          {(!channel || !connected(node)) && (
            <button disabled={busy || (!channel && !funded)} onClick={async () => {
              setOpening(true);
              try {
                if (channel) await node.connect(bottlePeer);
                else await openChannel(node);
              } finally { setOpening(false); }
            }}>
              {opening ? 'Connecting…' : channel ? 'Reconnect to Bottle' : 'Open ' + channelAmount + ' CKB channel'}
            </button>
          )}
          <button disabled={busy} onClick={() => void node.run('refresh', node.refresh)}>Refresh balance and channel</button>
        </>
      )}
      {node.error && <p role="alert">{node.error}</p>}
    </section>
  );
}

export function useDemo(payerKey: string, receiverKey: string, amount: string, verified = false) {
  const payer = useFiberRoutingNode(payerKey, { p2pListeningAddr: '/ip4/127.0.0.1/tcp/8228', rpcListeningAddr: '127.0.0.1:8227' });
  const receiver = useFiberRoutingNode(receiverKey, { p2pListeningAddr: '/ip4/127.0.0.1/tcp/8328', rpcListeningAddr: '127.0.0.1:8327' });
  const payment = useHeldPayment(payer, receiver, verified);
  const transfer = useDirectPayment(receiver, 'inbound');
  const from = channelFor(payer);
  const to = channelFor(receiver);
  const ready = from && to && isMultiHopChannelReady(from.state.state_name) &&
    isMultiHopChannelReady(to.state.state_name) && to.channel_outpoint && connected(payer) && connected(receiver);
  const value = payment.invoiceAmount ?? amount;
  const outbound = availableChannelBalance(from?.local_balance, from?.offered_tlc_balance);
  const inbound = availableChannelBalance(to?.remote_balance, to?.received_tlc_balance);
  const starting = payer.busy === 'start' || receiver.busy === 'start';
  let issue = '';
  if (ready) {
    issue = invoiceAmountError(value, outbound, inbound, { payer: 'Node A', payee: 'Node C' }) ?? '';
  } else if (!starting) {
    issue = from && to && (!connected(payer) || !connected(receiver))
      ? 'Reconnect to Bottle B to use your existing channels.'
      : 'Start both nodes and open their channels to Bottle B.';
  }
  const busy = Boolean(payer.busy || receiver.busy || payment.paymentAttempting || transfer.pending);
  return { payer, receiver, payment, transfer, value, issue, busy, outbound, ready };
}

type Demo = ReturnType<typeof useDemo>;

export function Nodes({ demo, labels }: { demo: Demo; labels: [string, string] }) {
  const { payer, receiver, payment, transfer, ready, value, busy, outbound } = demo;
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  let required = 0n;
  try { required = BigInt(ckbToHex(value)); } catch { /* The invoice card shows input errors. */ }
  const plan = inboundTransferPlan(channelFor(receiver), required);
  const canPrepare = ready && payment.recoveryReady && (!payment.invoice || payment.readyToPay) &&
    plan?.canSend && outbound !== undefined && outbound >= required + BigInt(ckbToHex('1'));

  async function prepareInbound() {
    const node = receiver.nodeRef.current;
    if (!node || !canPrepare || !plan || checking || busy) return;
    setChecking(true);
    setError('');
    try {
      const channel = findReusableChannel((await node.listChannels()).channels, bottlePeer.pubkey);
      const fresh = inboundTransferPlan(channel, required);
      if (!channel || !fresh?.canSend || fresh.amount !== plan.amount) throw Error('Refresh the channel balances and try again.');
      const amount = hexToCkb(fresh.amount);
      const params = { target_pubkey: bottlePeer.pubkey, amount: ckbToHex(amount), keysend: true };
      await previewInboundRoute(node, params);
      await transfer.send(amount, channel, params);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Check the route to Bottle B.');
    } finally { setChecking(false); }
  }

  return (
    <>
      <div className="grid">
        <NodeCard node={payer} label={labels[0]} />
        <NodeCard node={receiver} label={labels[1]} />
      </div>
      {canPrepare && (
        <section className="card">
          <h2>Inbound liquidity</h2>
          <p>Bottle B needs more balance to forward this payment. You can send the difference from {labels[1]}.</p>
          <button disabled={busy || checking || !transfer.ready} onClick={prepareInbound}>Send {hexToCkb(plan.amount)} CKB to Bottle B</button>
          {error && <p role="alert">{error}</p>}
        </section>
      )}
      {transfer.pending && <p className="waiting" role="status">Checking the liquidity transfer…</p>}
      {transfer.error && !transfer.pending && <p role="alert">{transfer.error}</p>}
    </>
  );
}

export function Exchange({ demo, children }: { demo: Demo; children?: ReactNode }) {
  const { payment, value, issue, busy } = demo;
  const { invoice, invoiceStatus, paymentStatus, expired, paymentFailed, missingKey, readyToPay } = payment;
  const startOver = expired || paymentFailed || (readyToPay && missingKey);
  return (
    <div className="grid exchange">
      <section className="card" id="hold">
        <h2>Hold Invoice</h2>
        {invoice ? (
          <>
            <p>{value} CKB · {invoiceStatus ?? 'Checking invoice…'}</p>
            <textarea aria-label="Hold Invoice" readOnly value={invoice} />
          </>
        ) : (
          <>
            {children}
            <button disabled={busy || Boolean(issue) || !payment.recoveryReady} onClick={() => void payment.create(value)}>
              Create Hold Invoice
            </button>
            {payment.recoveryError && <p role="alert">{payment.recoveryError}</p>}
          </>
        )}
        {readyToPay && !missingKey && <button disabled={busy} onClick={() => payment.resetFlow()}>Change invoice</button>}
      </section>
      <section className="card">
        <h2>Payment</h2>
        {!invoice && <p>Create an invoice to send it to the payer automatically.</p>}
        {payment.cancelled ? (
          <div role="status">
            <strong>Cancelled</strong>
            {paymentStatus === 'Failed' && (
              <p>Fiber reports <code>Failed</code> because the receiver cancelled the invoice. The payer keeps the funds.</p>
            )}
          </div>
        ) : paymentStatus && <code>{paymentStatus}</code>}
        {(!invoice || readyToPay) && issue && <p>{issue}</p>}
        {payment.canDecide && <p className="status">{value} CKB on hold</p>}
        {invoiceStatus === 'Open' && payment.paymentInFlight && <p className="waiting" role="status">Waiting for the receiver to confirm the hold…</p>}
        {!invoice || (readyToPay && !missingKey) ? (
          <button disabled={!readyToPay || busy || Boolean(issue)} onClick={() => void payment.submit()}>Put {value} CKB on hold</button>
        ) : null}
        {payment.statusNotice && <p className="waiting">{payment.statusNotice}</p>}
        {payment.paymentAttemptError && <p role="alert">{payment.paymentAttemptError}</p>}
        {startOver && (
          <>
            <p role="alert">{expired ? 'The invoice expired.' : paymentFailed ? payment.paymentFailureMessage : 'This tab no longer has the release key.'}</p>
            <button disabled={busy} onClick={() => payment.resetFlow(true)}>Create a new invoice</button>
          </>
        )}
      </section>
    </div>
  );
}

export function Receipt({ demo }: { demo: Demo }) {
  const { payment, value, busy } = demo;
  if (!payment.finalized) return null;
  return (
    <section className="result" id="outcome" tabIndex={-1} aria-live="polite">
      <h2>{payment.settled ? 'Payment settled' : 'Payment cancelled'}</h2>
      <p>{value} CKB {payment.settled ? 'paid to the receiver' : 'returned to the payer'}
        {payment.settled && payment.paymentFee !== undefined && ' · Routing fee ' + hexToCkb(payment.paymentFee) + ' CKB'}</p>
      <span>Payment hash</span>
      <code>{payment.paymentHash}</code>
      <button disabled={busy} onClick={() => payment.resetFlow(true)}>Start another payment</button>
    </section>
  );
}
