'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createLiquidityRestore, type LiquidityReturn } from './multi-hop-restore';
import { availableChannelBalance, maximumInvoiceAmount, invoiceAmountError } from './multi-hop-progress';
import { bottlePeer, findReusableChannel, hexToCkb, useFiberRoutingNode } from './fiber-routing-runtime';
import { isChannelReady } from './fiber-tutorial-utils';
import { CopyIconButton } from './copy-icon-button';
import styles from './fiber-wasm-quickstart.module.css';
import lesson from './encrypted-data-lesson.module.css';
import multiHop from './multi-hop-lesson.module.css';

type Runtime = ReturnType<typeof useFiberRoutingNode>;

export function RestoreLiquidityPanel({ sender, receiver, forwardPending, onBlocked, onRestored }: {
  sender: Runtime;
  receiver: Runtime;
  forwardPending: boolean;
  onBlocked: (blocked: boolean) => void;
  onRestored: () => void;
}) {
  const inputId = useId();
  const [expanded, setExpanded] = useState(false);
  const [amount, setAmount] = useState('1');
  const [record, setRecord] = useState<LiquidityReturn | null>(null);
  const [working, setWorking] = useState(false);
  const [settling, setSettling] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const controller = useRef<ReturnType<typeof createLiquidityRestore> | null>(null);
  const notified = useRef('');
  const restoredCallback = useRef(onRestored);
  restoredCallback.current = onRestored;

  const a = findReusableChannel(sender.channels, bottlePeer.pubkey);
  const c = findReusableChannel(receiver.channels, bottlePeer.pubkey);
  const channelsReady = isChannelReady(a) && isChannelReady(c);
  const outbound = availableChannelBalance(c?.local_balance, c?.offered_tlc_balance);
  const inbound = availableChannelBalance(a?.remote_balance, a?.received_tlc_balance);
  const maximum = maximumInvoiceAmount(outbound, inbound);
  const validation = invoiceAmountError(amount, outbound, inbound, {
    payer: 'Receiver C', payee: 'Sender A',
  });
  const waitingForLiquidity = maximum === undefined;
  const pending = record?.phase === 'pending';
  const blocked = !ready || working || settling || pending;
  const canReturn = !blocked && !forwardPending && channelsReady && !sender.busy && !receiver.busy;

  useEffect(() => { onBlocked(blocked); }, [blocked, onBlocked]);

  useEffect(() => {
    const payer = receiver.nodeRef.current;
    const payee = sender.nodeRef.current;
    if (!payer || !payee || !sender.nodeInfo || !receiver.nodeInfo) {
      setReady(false);
      return;
    }
    let active = true;
    try {
      const flow = createLiquidityRestore({
        payer, payee, bottle: bottlePeer.pubkey,
        key: `fiber-docs:liquidity-return:${receiver.nodeInfo.pubkey}:${sender.nodeInfo.pubkey}`,
        storage: window.localStorage,
        readLiquidity: async () => {
          const [aChannels, cChannels] = await Promise.all([payee.listChannels(), payer.listChannels()]);
          const aChan = findReusableChannel(aChannels.channels, bottlePeer.pubkey);
          const cChan = findReusableChannel(cChannels.channels, bottlePeer.pubkey);
          const isReady = (state?: string) => state?.replace(/[^a-z]/gi, '').toLowerCase() === 'channelready';
          if (!isReady(aChan?.state.state_name) || !isReady(cChan?.state.state_name)) {
            throw new Error('Both channels must be ready before sending back to Sender A.');
          }
          return [
            availableChannelBalance(cChan?.local_balance, cChan?.offered_tlc_balance),
            availableChannelBalance(aChan?.remote_balance, aChan?.received_tlc_balance),
          ];
        },
        onChange: next => {
          if (!active) return;
          setRecord(next);
          if (next.phase === 'success' && notified.current !== next.hash) {
            notified.current = next.hash;
            setSettling(true);
            void Promise.allSettled([sender.refresh(), receiver.refresh()]).then(() => {
              if (active) {
                restoredCallback.current();
                setSettling(false);
              }
            });
          }
        },
      });
      controller.current = flow;
      const saved = flow.current();
      setRecord(saved);
      if (saved?.phase === 'success') notified.current = saved.hash;
      if (saved?.phase === 'pending') setExpanded(true);
      setReady(true);
      void flow.check();
      const timer = window.setInterval(() => void flow.check(), 2_000);
      return () => { active = false; flow.dispose(); controller.current = null; window.clearInterval(timer); };
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load the return payment.');
      setExpanded(true);
    }
    return () => { active = false; controller.current = null; };
  }, [sender.nodeInfo?.pubkey, receiver.nodeInfo?.pubkey, sender.nodeRef, receiver.nodeRef, sender.refresh, receiver.refresh]);

  const open = () => {
    const suggested = maximum === undefined || maximum >= 100_000_000n ? 100_000_000n : maximum;
    setAmount(hexToCkb(suggested));
    setError('');
    if (record?.phase === 'success') setRecord(null);
    setExpanded(true);
  };

  const send = async () => {
    if (!controller.current || !canReturn || validation) return;
    setWorking(true);
    setError('');
    try { await controller.current.send(amount); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to start the return payment.'); }
    finally { setWorking(false); }
  };

  const requirement = !channelsReady && !pending ? 'Open both channels before restoring receiving liquidity.' : '';

  return (
    <div className={multiHop.restorePanel}>
      {forwardPending && (
        <p className={lesson.prerequisiteHint}>
          <a href="#pay">Wait for the payment to Receiver C to finish before sending funds back.</a>
        </p>
      )}
      {!expanded ? (
        <>
          <div className={lesson.actions}>
            <button
              className={lesson.primary}
              type="button"
              disabled={!canReturn}
              onClick={open}
            >
              Restore receiving liquidity
            </button>
          </div>
          {requirement && <p className={lesson.prerequisiteHint}><a href="#channels">{requirement}</a></p>}
        </>
      ) : (
        <>
          <div className={multiHop.restoreHeader}>
            <strong>Restore receiving liquidity (C → B → A)</strong>
            {!blocked && (
              <button
                type="button"
                className={multiHop.restoreClose}
                onClick={() => setExpanded(false)}
                aria-label="Close liquidity restoration"
              >
                ×
              </button>
            )}
          </div>
          <p className={multiHop.restoreDescription}>
            Send funds back from Receiver C through Bottle B to Sender A so Bottle has more liquidity to forward future payments to C.
          </p>
          {pending || working ? (
            <div role="status" className={`${multiHop.restoreStatus} ${lesson.waitingBanner}`}>
              <strong>{record?.phase === 'pending' ? 'Return payment pending…' : 'Preparing return payment…'}</strong>
              <span>C → B → A · {record?.amount ?? amount} CKB</span>
              <p className={multiHop.restoreDescription}>
                Keep this page open while settlement is checked. If you reload, this payment will be checked again before another return is allowed.
              </p>
              {record?.detail && (
                <p>
                  Checking this payment’s status. No second payment will be sent.
                </p>
              )}
              <div className={lesson.actions}>
                <button type="button" onClick={() => void controller.current?.check()}>
                  Check return status
                </button>
              </div>
            </div>
          ) : record?.phase === 'success' ? (
            <div role="status" className={multiHop.restoreStatus}>
              <strong>Liquidity restored</strong>
              <span>{record.amount} CKB received by Sender A.</span>
              <span>
                Actual routing fee: {record.fee !== undefined ? `${hexToCkb(record.fee)} CKB` : 'Unavailable'} · Maximum: 1 CKB
              </span>
              <div className={lesson.actions}>
                <button
                  type="button"
                  className={lesson.primary}
                  disabled={settling}
                  onClick={() => { setRecord(null); setExpanded(false); }}
                >
                  {settling ? 'Refreshing channel liquidity…' : 'Done'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className={multiHop.amountField}>
                <label className={lesson.nodeCardLabel} htmlFor={inputId}>Amount to return to Sender A</label>
                <div className={multiHop.amountInputWrap}>
                  <input
                    id={inputId}
                    value={amount}
                    onChange={event => setAmount(event.target.value)}
                    inputMode="decimal"
                    aria-invalid={!waitingForLiquidity && Boolean(validation)}
                    aria-describedby="return-amount-help"
                  />
                  <span>CKB</span>
                </div>
              </div>
              <p className={multiHop.amountMeta} id="return-amount-help">
                Max. routing fee: <strong>1 CKB</strong> · Maximum return: <strong>{hexToCkb(maximum)} CKB</strong>
              </p>
              {validation && <p role={waitingForLiquidity ? 'status' : 'alert'} className={waitingForLiquidity ? lesson.waitingBanner : styles.paymentError}>{validation}</p>}
              {record?.phase === 'failed' && (
                <p role="alert" className={styles.paymentError}>
                  The return payment failed. {record.detail}
                </p>
              )}
              <div className={lesson.actions}>
                <button
                  type="button"
                  className={lesson.primary}
                  disabled={!canReturn || Boolean(validation)}
                  onClick={() => void send()}
                >
                  Send back to A
                </button>
              </div>
            </>
          )}
          {record && (
            <dl className={lesson.resultValue}>
              <div>
                <dt className={lesson.nodeCardLabel}>Return payment hash</dt>
                <dd className={lesson.copyableValue}>
                  <code>{record.hash}</code>
                  <CopyIconButton value={record.hash} label="Copy return payment hash" />
                </dd>
              </div>
            </dl>
          )}
          {error && <p role="alert" className={styles.paymentError}>{error}</p>}
        </>
      )}
    </div>
  );
}
