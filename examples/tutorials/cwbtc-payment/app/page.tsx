'use client';

import { useEffect, useRef, useState } from 'react';
import type { FiberBrowserNode } from '@fiber-pay/sdk/browser';
import { channelState, findCwbtc, startFiber, stopFiber } from '../lib/fiber';
import { cwbtcToHex, formatCwbtc, queryCwbtcBalance } from '../lib/cwbtc';
import { ensureCwbtcChannel, sendCwbtc } from '../lib/payment';

export default function Page() {
  const node = useRef<FiberBrowserNode | null>(null);
  const [status, setStatus] = useState('Stopped');
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState('1');
  const [address, setAddress] = useState('');
  const [wallet, setWallet] = useState<bigint | null>(null);
  const [local, setLocal] = useState<bigint | null>(null);
  const [ready, setReady] = useState(false);
  const [hasChannel, setHasChannel] = useState(false);
  const [payment, setPayment] = useState('Not sent');
  const [paymentHash, setPaymentHash] = useState('');
  const [error, setError] = useState('');
  let amountValid = true;
  try { cwbtcToHex(amount); } catch { amountValid = false; }

  async function refresh() {
    if (!node.current) return;
    const info = await node.current.nodeInfo();
    const channel = findCwbtc((await node.current.listChannels()).channels);
    setWallet(await queryCwbtcBalance(info.default_funding_lock_script));
    setLocal(channel ? BigInt(channel.local_balance) : null);
    setHasChannel(Boolean(channel));
    setReady(Boolean(channel && channelState(channel.state.state_name) === 'channelready'));
  }

  useEffect(() => {
    const timer = setInterval(() => { void refresh().catch(() => {}); }, 5_000);
    return () => { clearInterval(timer); void stopFiber(); };
  }, []);

  async function start() {
    setBusy(true); setError('');
    try {
      const sdk = await import('@fiber-pay/sdk/browser');
      node.current = await startFiber();
      const info = await node.current.nodeInfo();
      setAddress(sdk.scriptToAddress(info.default_funding_lock_script, 'testnet'));
      setStatus('Running');
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to start.'); }
    finally { setBusy(false); }
  }

  async function open() {
    if (!node.current) return;
    setBusy(true); setError('');
    try { await ensureCwbtcChannel(node.current); setStatus('Waiting for ChannelReady'); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to open channel.'); }
    finally { setBusy(false); }
  }

  async function pay() {
    if (!node.current) return;
    setBusy(true); setError(''); setPayment('Sending');
    try {
      const result = await sendCwbtc(node.current, amount, submitted => setPaymentHash(submitted.payment_hash));
      setPayment(result.status);
      try { await refresh(); } catch { setError('The payment result is confirmed; refresh the balances separately.'); }
    } catch (cause) {
      setPayment('Unconfirmed');
      setError(cause instanceof Error ? cause.message : 'Check payment status before retrying.');
    } finally { setBusy(false); }
  }

  async function checkPayment() {
    if (!node.current || !paymentHash) return;
    try { setPayment((await node.current.getPayment({ payment_hash: paymentHash as `0x${string}` })).status); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to check payment.'); }
  }

  return <main>
    <h1>Pay with cWBTC over Fiber</h1>
    <p>cWBTC is a UDT for experiments on Testnet. Stablecoin experiments are currently recommended on Testnet only.</p>
    <p className="status">{status}</p>
    <button disabled={busy || Boolean(address)} onClick={() => void start()}>Start</button>
    <section className="card">
      <code>{address || 'Start to derive the Testnet address.'}</code>
      <p>Fund this address with cWBTC and Testnet CKB. A standard V2 cWBTC channel reserves 185 CKB per side; 500 CKB is a practical starting balance for reserves, change cells, and fees.</p>
      <p>Wallet: {formatCwbtc(wallet)} cWBTC · Channel local: {formatCwbtc(local)} cWBTC</p>
      <div className="row"><a href="https://faucet.nervos.org/" target="_blank" rel="noreferrer">CKB faucet ↗</a><a href="https://faucet-cwbtc.ckb.dev/" target="_blank" rel="noreferrer">cWBTC faucet ↗</a></div>
      <button disabled={!address || busy} onClick={() => void refresh().catch(cause => setError(String(cause)))}>Refresh balances</button>
    </section>
    <button disabled={!address || busy || hasChannel || (wallet ?? 0n) < 1_000_000_000n} onClick={() => void open()}>Connect & open 10 cWBTC</button>
    <section className="card">
      <input aria-label="cWBTC amount" disabled={!ready || busy} value={amount} onChange={event => setAmount(event.target.value)} inputMode="decimal" />
      <button disabled={!ready || busy || !amountValid || payment === 'Unconfirmed'} onClick={() => void pay()}>Send cWBTC</button>
      <p>Payment: {payment}</p><code>{paymentHash}</code>
      {paymentHash && <button disabled={busy} onClick={() => void checkPayment()}>Check payment status</button>}
    </section>
    {error && <p role="alert">{error}</p>}
  </main>;
}
