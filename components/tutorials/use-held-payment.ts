'use client';

import { useEffect, useRef, useState } from 'react';
import type { Channel, CkbInvoiceStatus, SendPaymentParams, SendPaymentResult } from '@fiber-pay/sdk/browser';
import { bottlePeer, ckbToHex, findReusableChannel } from './fiber-routing-runtime';
import type { RoutingNodeRuntime } from './fiber-routing-runtime';
import { holdProgress, holdPaymentUpdate, readHold, readReleaseKey, saveHold, toHex, type HoldRecord, type VerificationSampleId } from './lesson-payments';
import { availableChannelBalance, isMultiHopChannelReady } from './multi-hop-progress';

function browserLastHop(channel: Channel) {
  return [{
    pubkey: bottlePeer.pubkey,
    channel_outpoint: channel.channel_outpoint,
    fee_rate: channel.tlc_fee_proportional_millionths,
    tlc_expiry_delta: channel.tlc_expiry_delta,
  }] as unknown as NonNullable<SendPaymentParams['hop_hints']>;
}

export function heldPaymentRequest(invoice: string, channel?: Channel) {
  return {
    invoice, hop_hints: channel ? browserLastHop(channel) : [],
    max_fee_amount: ckbToHex('1'), max_parts: '0x1' as const,
  };
}

type Snapshot = { method: string; request: Record<string, unknown>; response: unknown };

export function useHeldPayment(payer: RoutingNodeRuntime, payee: RoutingNodeRuntime, verified = false) {
  const { nodeRef: sender, refreshChannels: refreshSender } = payer;
  const { nodeRef: receiver, refreshChannels: refreshReceiver } = payee;
  const key = payer.nodeInfo && payee.nodeInfo
    ? `fiber-docs:${verified ? 'verified' : 'hold'}:${payer.nodeInfo.pubkey}:${payee.nodeInfo.pubkey}`
    : '';
  const [record, setRecord] = useState<HoldRecord | null>(null);
  const [preimage, setPreimage] = useState<`0x${string}` | ''>('');
  const [invoiceStatus, setInvoiceStatus] = useState<CkbInvoiceStatus>();
  const [paymentStatus, setPaymentStatus] = useState<SendPaymentResult['status']>();
  const [paymentFee, setPaymentFee] = useState<`0x${string}`>();
  const [paymentAttemptError, setPaymentAttemptError] = useState('');
  const [recoveryError, setRecoveryError] = useState('');
  const [retryingStatus, setRetryingStatus] = useState(false);
  const [readyKey, setReadyKey] = useState('');
  const [paymentAttempting, setPaymentAttempting] = useState(false);
  const [invoiceRpcSnapshot, setInvoiceRpcSnapshot] = useState<Snapshot | null>(null);
  const [decisionRpcSnapshot, setDecisionRpcSnapshot] = useState<Snapshot | null>(null);
  const [before, setBefore] = useState<{ payer: Channel; payee: Channel } | null>(null);
  const [selectedSampleId, setSample] = useState<VerificationSampleId>('within-limits');
  const lock = useRef(false);
  const paymentHash = record?.hash ?? '';
  const invoice = record?.invoice ?? '';
  const recoveryReady = Boolean(key && readyKey === key);
  const progress = holdProgress(invoiceStatus, paymentStatus, record?.submitted);
  const terminal = progress.finalized || progress.expired;
  const missingKey = Boolean(record && !preimage && !terminal);

  function applyPayment(hash: HoldRecord['hash'], payment: Parameters<typeof holdPaymentUpdate>[1]) {
    const update = holdPaymentUpdate(hash, payment);
    if (!update) return;
    setPaymentStatus(update.status);
    setPaymentFee(update.fee);
    setPaymentAttemptError(previous => update.status === 'Failed' ? update.failure || previous : '');
  }

  useEffect(() => {
    if (!key) return;
    let active = true;
    const restore = async () => {
      try {
        const saved = readHold(window.localStorage, key);
        if (saved) {
          const secret = await readReleaseKey(window.sessionStorage, key, saved.hash);
          if (!active) return;
          setRecord(saved);
          setSample(saved.sample ?? 'within-limits');
          setPreimage(secret);
          setInvoiceStatus(undefined);
          setPaymentStatus(undefined);
          setPaymentAttemptError('');
          setPaymentFee(undefined);
        }
        setReadyKey(key);
      } catch {
        if (active) setRecoveryError('Unable to restore the saved invoice. Check both nodes before starting another payment.');
      }
    };
    void restore();
    return () => { active = false; };
  }, [key]);

  // Only the nodes can confirm a hold or settlement. Restoring never submits a payment.
  useEffect(() => {
    if (!paymentHash || !sender.current || !receiver.current) return;
    const a = sender.current;
    const c = receiver.current;
    let active = true;
    let checking = false;
    const poll = async () => {
      if (checking) return;
      checking = true;
      try {
        const current = await c.getInvoice({ payment_hash: paymentHash });
        if (!active) return;
        setInvoiceStatus(previous => previous && ['Paid', 'Cancelled', 'Expired'].includes(previous) ? previous : current.status);
        if (record?.submitted || current.status === 'Received' || current.status === 'Paid') {
          const payment = await a.getPayment({ payment_hash: paymentHash });
          if (!active) return;
          applyPayment(paymentHash, payment);
        }
        setRetryingStatus(false);
      } catch {
        if (active) setRetryingStatus(true);
      } finally { checking = false; }
    };
    void poll();
    const timer = window.setInterval(poll, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [sender, receiver, paymentHash, record?.submitted]);

  useEffect(() => {
    if (!terminal) return;
    void Promise.allSettled([refreshSender(), refreshReceiver()]);
    window.sessionStorage.removeItem(key);
    setPreimage('');
  }, [terminal, key, refreshSender, refreshReceiver]);

  // Keep restored receipts in place. Only a decision made here should move the reader.
  useEffect(() => {
    if (!progress.finalized || !decisionRpcSnapshot) return;
    const receipt = document.getElementById('outcome');
    receipt?.focus({ preventScroll: true });
    receipt?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [progress.finalized, decisionRpcSnapshot]);

  function persist(next: HoldRecord) {
    saveHold(window.localStorage, key, next);
    setRecord(next);
  }

  function setSelectedSampleId(sample: VerificationSampleId) {
    if (terminal || lock.current) return;
    try {
      if (record) persist({ ...record, sample });
      setSample(sample);
    } catch {
      payee.setError('Unable to save the selected sample. Check browser storage and try again.');
    }
  }

  async function create(amount: string) {
    if (lock.current || !recoveryReady || record || payee.busy) return;
    lock.current = true;
    try {
      await payee.run('create hold invoice', async node => {
        const secret = crypto.getRandomValues(new Uint8Array(32));
        const hash = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', secret)));
        const params = {
          amount: ckbToHex(amount), currency: 'Fibt' as const, payment_hash: hash,
          hash_algorithm: 'sha256' as const, allow_trampoline_routing: true,
          description: verified ? 'Verified route allocation tutorial' : 'Browser hold invoice tutorial',
          expiry: '0xe10' as const,
        };
        const result = await node.newInvoice(params);
        const value = toHex(secret);
        window.sessionStorage.setItem(key, value);
        persist({ invoice: result.invoice_address, hash, amount: amount.trim(), submitted: false,
          sample: verified ? selectedSampleId : undefined });
        setPreimage(value);
        setInvoiceStatus(undefined);
        setPaymentStatus(undefined);
        setPaymentAttemptError('');
        setPaymentFee(undefined);
        setInvoiceRpcSnapshot({ method: 'new_invoice', request: params, response: result });
      });
    } finally { lock.current = false; }
  }

  async function submit() {
    const node = receiver.current;
    if (lock.current || !recoveryReady || !record || record.submitted || invoiceStatus !== 'Open' ||
        !preimage || !node || payer.busy || payee.busy) return;
    lock.current = true;
    setPaymentAttempting(true);
    setPaymentAttemptError('');
    try {
      const current = await node.getInvoice({ payment_hash: record.hash });
      setInvoiceStatus(current.status);
      if (current.status !== 'Open') return;
      const from = findReusableChannel(payer.channels, bottlePeer.pubkey);
      const to = findReusableChannel((await node.listChannels()).channels, bottlePeer.pubkey);
      if (!from || !to || !isMultiHopChannelReady(to.state.state_name) || !to.channel_outpoint ||
          (availableChannelBalance(to.remote_balance, to.received_tlc_balance) ?? 0n) < BigInt(ckbToHex(record.amount))) {
        setPaymentAttemptError('Check the receiving channel and its available balance before trying again.');
        return;
      }
      setBefore({ payer: from, payee: to });
      await payer.run('submit held payment', async currentNode => {
        persist({ ...record, submitted: true });
        try {
          const result = await currentNode.sendPayment(heldPaymentRequest(invoice, to));
          applyPayment(record.hash, result);
        } catch (error) {
          if (/no path found|failed to build route|pathfind error/i.test(String(error))) {
            persist(record);
            setPaymentStatus(undefined);
            setPaymentAttemptError('No route was found. Reconnect both nodes and try again.');
          }
          // An ambiguous timeout keeps the submitted marker until polling resolves it.
        }
      });
    } catch {
      setPaymentAttemptError('Could not check the invoice and route. Try again when both nodes are connected.');
    } finally {
      lock.current = false;
      setPaymentAttempting(false);
    }
  }

  async function decide(release: boolean) {
    if (!record || lock.current || invoiceStatus !== 'Received' || (release && !preimage) || payee.busy) return;
    lock.current = true;
    try {
      await payee.run(release ? 'settle invoice' : 'cancel invoice', async node => {
        persist({ ...record, sample: verified ? selectedSampleId : undefined, cancelledWithoutKey: !preimage });
        if (release && preimage) {
          const params = { payment_hash: record.hash, payment_preimage: preimage };
          const response = await node.settleInvoice(params);
          setDecisionRpcSnapshot({ method: 'settle_invoice', request: params, response: response ?? null });
          const result = await node.waitForInvoiceStatus(record.hash, 'Paid', { timeout: 30_000, interval: 500 });
          setInvoiceStatus(result.status);
        } else {
          const params = { payment_hash: record.hash };
          const response = await node.cancelInvoice(params);
          setDecisionRpcSnapshot({ method: 'cancel_invoice', request: params, response });
          setInvoiceStatus(response.status);
        }
      });
    } finally { lock.current = false; }
  }

  function resetFlow(scrollToHold = false) {
    if (lock.current || !recoveryReady || !invoiceStatus || invoiceStatus === 'Received' ||
        (record?.submitted && !terminal && paymentStatus !== 'Failed')) return;
    window.localStorage.removeItem(key);
    window.sessionStorage.removeItem(key);
    setRecord(null);
    setPreimage('');
    setInvoiceStatus(undefined);
    setPaymentStatus(undefined);
    setPaymentFee(undefined);
    setRecoveryError('');
    setRetryingStatus(false);
    setPaymentAttemptError('');
    setBefore(null);
    setSample('within-limits');
    setInvoiceRpcSnapshot(null);
    setDecisionRpcSnapshot(null);
    payer.setError('');
    payee.setError('');
    if (scrollToHold) document.getElementById('hold')?.scrollIntoView({ behavior: 'smooth' });
  }

  const paymentFailureReason = paymentStatus === 'Failed' ? paymentAttemptError : '';
  return {
    ...progress, invoice, invoiceAmount: record?.amount, invoiceStatus, paymentStatus, paymentHash, preimage,
    paymentFee, paymentAttempting, invoiceRpcSnapshot, decisionRpcSnapshot,
    paymentAttemptError: progress.readyToPay ? paymentAttemptError : '',
    paymentFailureReason,
    paymentFailureMessage: paymentFailureReason
      ? `The invoice was created. Fiber reported “${paymentFailureReason}” when placing the payment on hold.`
      : 'The invoice was created. Fiber didn’t provide a reason for the failed payment.',
    selectedSampleId, setSelectedSampleId, recoveryReady, recoveryError, missingKey, before,
    statusNotice: retryingStatus && !terminal
      ? 'The nodes haven’t confirmed the latest status yet. Checking again automatically.'
      : '',
    cancelledWithoutKey: record?.cancelledWithoutKey, create, submit, decide, resetFlow,
  };
}
