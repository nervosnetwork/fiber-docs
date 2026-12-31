'use client';

import { useEffect, useState } from 'react';
import type { Channel, NodeInfoResult } from '@fiber-pay/sdk/browser';
import { bottlePeer, ckbToHex, queryCkbBalance, samePubkey, useFiberRoutingNode } from './fiber-routing-runtime';
import { isChannelReady, progressFromChannelState } from './channel-state';
import { checkRecovery, findClosingHash, fundingOutpoint, hasPendingPayments, recoveryChannels } from './channel-recovery';

export function useChannelClose(profileKey: string, oneWay: boolean) {
  const runtime = useFiberRoutingNode(profileKey, undefined, undefined, { includeClosed: true });
  const { busy, nodeInfo, balance } = runtime;
  const starting = busy === 'start';
  const started = Boolean(nodeInfo) && !starting;
  const connected = runtime.peers.some(key => samePubkey(key, bottlePeer.pubkey));
  const channels = recoveryChannels(runtime.channels, bottlePeer.pubkey, oneWay);
  const [chosenId, setChosenId] = useState('');
  const [review, setReview] = useState<Channel>();
  const [opening, setOpening] = useState(false);
  const [submitted, setSubmitted] = useState('');
  const channel = chosenId ? channels.find(item => item.channel_id === chosenId) : channels[0];
  const stage = progressFromChannelState(channel);
  const recovery = useRecovery(stage === 'closed' || stage === 'closing' ? channel : undefined, nodeInfo?.default_funding_lock_script);
  const recovered = recovery.amount !== null;
  const closed = stage === 'closed' || recovered;
  const ready = stage === 'ready';
  const closing = !closed && (stage === 'closing' || Boolean(submitted && submitted === channel?.channel_id));
  const pending = !closing && !closed && !ready && (opening || Boolean(channel));
  const needChannel = started && !channel && !chosenId && !opening;
  const funded = (balance ?? 0n) > BigInt(ckbToHex('500'));
  const needsPeer = channel && !closed && !connected && started;
  const reviewing = Boolean(channel && review?.channel_id === channel.channel_id && review.local_balance === channel.local_balance);
  const blocked = !ready || closing ? 'Wait for a ready channel.'
    : !connected ? 'Reconnect to Bottle first.'
    : channel && hasPendingPayments(channel) ? 'Wait for pending payments to finish before closing.'
    : null;
  const nodeLabel = starting ? 'Starting…' : started ? 'Running' : 'Not started';
  const stateLabel = !started ? 'Not checked' : closed ? 'Closed' : closing ? 'Closing' : ready ? 'Ready' : pending ? 'Opening' : 'No channel';

  async function open() {
    if (!needChannel || !funded || busy) return;
    setOpening(true);
    try {
      if (!connected && !await runtime.connect(bottlePeer)) return;
      await runtime.run('open channel', async node => {
        const active = recoveryChannels((await node.listChannels()).channels, bottlePeer.pubkey, oneWay);
        if (!active.length) {
          await node.openChannel({
            pubkey: bottlePeer.pubkey, funding_amount: ckbToHex('500'),
            public: !oneWay, one_way: oneWay,
          });
        }
        await runtime.refresh();
      });
    } finally { setOpening(false); }
  }

  async function close() {
    if (!channel || !nodeInfo || blocked || !reviewing || busy) return;
    const id = channel.channel_id;
    setReview(undefined);
    setChosenId(id);
    await runtime.run('close channel', async node => {
      const before = await queryCkbBalance(nodeInfo.default_funding_lock_script);
      const current = recoveryChannels((await node.listChannels()).channels, bottlePeer.pubkey, oneWay)
        .find(item => item.channel_id === id);
      if (!current || !isChannelReady(current) || hasPendingPayments(current) || current.local_balance !== channel.local_balance) {
        await runtime.refresh();
        throw Error('The channel changed. Review its latest balance before closing.');
      }
      localStorage.setItem('fiber-docs:before-close:' + id, before.toString());
      await node.shutdownChannel({ channel_id: id, force: false });
      setSubmitted(id);
      await runtime.refresh();
    });
  }

  return {
    runtime, started, starting, nodeLabel, connected, channels, channel, stateLabel,
    ready, closing, closed, pending, opening, needChannel, funded, needsPeer,
    reviewing, blocked, recovered, recovery, setChosenId, setReview, open, close,
  };
}

function useRecovery(channel?: Channel, lock?: NodeInfoResult['default_funding_lock_script']) {
  const [result, setResult] = useState<{ id: string; hash?: string; amount: bigint | null; error?: string }>();
  const id = channel?.channel_id;
  const hash = channel?.shutdown_transaction_hash ?? undefined;
  const outpoint = fundingOutpoint(channel?.channel_outpoint);
  const fundingHash = outpoint?.tx_hash;
  const index = outpoint?.index;
  const code = lock?.code_hash;
  const type = lock?.hash_type;
  const args = lock?.args;
  useEffect(() => {
    if (!id || !code || !type || !args) return;
    const controller = new AbortController();
    const { signal } = controller;
    const funding = fundingHash && index ? { tx_hash: fundingHash, index } : undefined;
    let timer: number;
    const check = async () => {
      try {
        const candidate = hash ?? (funding && await findClosingHash(funding, signal));
        if (candidate) {
          const amount = await checkRecovery(candidate, { code_hash: code, hash_type: type, args }, funding, signal);
          if (signal.aborted) return;
          setResult({ id, hash: amount === null ? hash : candidate, amount });
          if (amount !== null) return;
        }
      } catch {
        if (signal.aborted) return;
        setResult({ id, hash, amount: null, error: 'Waiting for the Testnet node to verify your payout. We’ll check again automatically.' });
      }
      if (!signal.aborted) timer = window.setTimeout(check, 10_000);
    };
    void check();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [id, hash, code, type, args, fundingHash, index]);
  return result && result.id === id ? result : { hash, amount: null, error: undefined };
}

export function useBalanceBeforeClose(id: string | undefined, active: boolean) {
  const [before, setBefore] = useState<bigint | null>(null);
  useEffect(() => {
    const stored = id && active ? localStorage.getItem('fiber-docs:before-close:' + id) : null;
    setBefore(stored && /^\d+$/.test(stored) ? BigInt(stored) : null);
  }, [id, active]);
  return before;
}
