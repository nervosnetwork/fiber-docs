'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Channel, SendPaymentParams } from '@fiber-pay/sdk/browser';
import type { RoutingNodeRuntime } from './fiber-routing-runtime';
import { createDirectPayment, pendingTransfer } from './lesson-payments';

type Controller = ReturnType<typeof createDirectPayment>;
const unknownStatus = 'Waiting for confirmation. We’ll keep checking this payment before you can send again.';

export function useDirectPayment(runtime: RoutingNodeRuntime, purpose: 'cwbtc' | 'inbound') {
  const { nodeRef, refreshChannels } = runtime;
  const pubkey = runtime.nodeInfo?.pubkey;
  const controller = useRef<Controller | null>(null);
  const [record, setRecord] = useState<ReturnType<Controller['current']>>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const pending = pendingTransfer(record);

  useEffect(() => {
    setRecord(null);
    setReady(false);
    setError('');
    if (!pubkey || !nodeRef.current) return;
    try {
      const flow = createDirectPayment(nodeRef.current, window.localStorage,
        `fiber-docs:direct:${purpose}:${pubkey}`, next => {
          setRecord(next);
          setError('');
          if (!pendingTransfer(next)) void refreshChannels().catch(() => setError('Refresh to check channel balances.'));
        });
      controller.current = flow;
      setRecord(flow.current());
      setReady(true);
      return () => { flow.dispose(); controller.current = null; };
    } catch {
      setError('Unable to read saved payments. Check this node’s payment history before sending again.');
    }
  }, [nodeRef, pubkey, purpose, refreshChannels]);

  const check = useCallback(async () => {
    const flow = controller.current;
    if (!flow) return;
    setChecking(true);
    try { await flow.check(); }
    catch { if (controller.current === flow) setError(unknownStatus); }
    finally { setChecking(false); }
  }, []);

  useEffect(() => {
    if (!pending) return;
    void check();
    const timer = window.setInterval(check, 3_000);
    return () => window.clearInterval(timer);
  }, [pending, check]);

  async function send(amount: string, channel: Channel, params: SendPaymentParams) {
    const flow = controller.current;
    if (!flow || pending || runtime.busy) return;
    setError('');
    await runtime.run(purpose === 'cwbtc' ? 'send cWBTC' : 'prepare inbound liquidity', async () => {
      try { await flow.send(amount, channel, params); }
      catch {
        setError(pendingTransfer(flow.current()) ? unknownStatus : 'Unable to save payment progress. No payment was sent.');
      }
    });
  }
  const message = pending ? unknownStatus
    : record?.status === 'Failed' ? 'The transfer failed. Check the channel before trying again.' : '';
  return { record, ready, pending, checking, check, send, error: error || record?.error || message };
}
