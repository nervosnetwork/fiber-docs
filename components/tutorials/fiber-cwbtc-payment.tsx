'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { type RoutingCodeFile, type RoutingCodeFocus, RoutingTutorialFrame } from './routing-tutorial-frame';
import { bottlePeer, hexToCkb, samePubkey, shorten, useFiberRoutingNode } from './fiber-routing-runtime';
import { ChannelProgress, findMatchingChannel, isChannelReady, progressFromChannelState, type ChannelProgressStage } from './fiber-tutorial-utils';
import styles from './fiber-wasm-quickstart.module.css';
import { cwbtcTypeScript, cwbtcWhitelist, isCwbtcType, cwbtcUnit, cwbtcReserveCkb, cwbtcToHex, formatCwbtc, queryCwbtcBalance } from './fiber-cwbtc-asset';
import cwbtcSource from './cwbtc-code.generated.json';

const codeFiles: RoutingCodeFile[] = cwbtcSource.codeFiles;
const sectionCode: Record<string, RoutingCodeFocus> = cwbtcSource.sectionCode;
function fileReference(section: string) {
  const focus = sectionCode[section];
  const file = codeFiles.find(item => item.id === focus.file)!;
  return `${file.label} · lines ${focus.start}–${focus.end}`;
}

export function FiberCwbtcPaymentTutorial() {
  const runtime = useFiberRoutingNode('fiber-docs:cwbtc-payment-v1', undefined, cwbtcWhitelist);
  const [walletCwbtc, setWalletCwbtc] = useState<bigint | null>(null);
  const [amount, setAmount] = useState('1');
  const [paymentStatus, setPaymentStatus] = useState('Not sent');
  const [paymentHash, setPaymentHash] = useState('');
  const [stage, setStage] = useState<ChannelProgressStage>('idle');
  const [events, setEvents] = useState<string[]>([]);
  const channel = useMemo(() => findMatchingChannel(runtime.channels, bottlePeer.pubkey, (item) => isCwbtcType(item.funding_udt_type_script)), [runtime.channels]);
  const ready = isChannelReady(channel);
  const connected = runtime.peers.some((key) => samePubkey(key, bottlePeer.pubkey));
  const addEvent = useCallback((message: string) => setEvents((items) => [...items.slice(-10), message]), []);
  const fundingLock = runtime.nodeInfo?.default_funding_lock_script;
  const refreshCwbtc = useCallback(async () => {
    if (!fundingLock) return;
    try { setWalletCwbtc(await queryCwbtcBalance(fundingLock)); }
    catch (error) { runtime.setError(error instanceof Error ? error.message : 'Unable to query cWBTC.'); }
  }, [fundingLock, runtime.setError]);
  useEffect(() => { if (runtime.nodeInfo) void refreshCwbtc(); }, [refreshCwbtc, runtime.nodeInfo]);
  useEffect(() => { if (channel) setStage(progressFromChannelState(channel)); }, [channel]);

  const open = useCallback(async () => {
    const node = runtime.nodeRef.current; if (!node) return;
    setStage('connecting');
    const online = connected || await runtime.connect(bottlePeer); if (!online) return setStage('error');
    const existing = findMatchingChannel((await node.listChannels()).channels, bottlePeer.pubkey, (item) => isCwbtcType(item.funding_udt_type_script));
    if (existing) { setStage(progressFromChannelState(existing)); addEvent(`Reused ${existing.state.state_name}`); return void runtime.refresh(); }
    setStage('submitting');
    const result = await runtime.run('open cWBTC channel', (current) => current.openChannel({ pubkey: bottlePeer.pubkey, funding_amount: cwbtcToHex('10'), funding_udt_type_script: cwbtcTypeScript, public: true }));
    if (!result) return setStage('error');
    setStage('confirming'); addEvent(`10 cWBTC channel submitted · ${shorten(result.temporary_channel_id)}`); await runtime.refresh(); await refreshCwbtc();
  }, [addEvent, connected, refreshCwbtc, runtime]);
  const pay = useCallback(async () => {
    setPaymentStatus('Sending');
    const submitted = await runtime.run('send cWBTC', (node) => node.sendPayment({ target_pubkey: bottlePeer.pubkey, amount: cwbtcToHex(amount), udt_type_script: cwbtcTypeScript, keysend: true }));
    if (!submitted) return setPaymentStatus('Failed');
    setPaymentHash(submitted.payment_hash);
    const result = submitted.status === 'Success' || submitted.status === 'Failed' ? submitted : await runtime.nodeRef.current!.waitForPayment(submitted.payment_hash, { timeout: 60_000, interval: 1_000 });
    setPaymentStatus(result.status); addEvent(`${result.status} · ${amount} cWBTC · ${shorten(result.payment_hash)}`); await runtime.refresh(); await refreshCwbtc();
  }, [addEvent, amount, refreshCwbtc, runtime]);

  const article = <>
    <header className={styles.hero} data-tutorial-section="intro"><div className={styles.eyebrow}><span>Test token</span><span className={styles.eyebrowRule}/><span>25 minute tutorial</span></div><h1>Pay with cWBTC over Fiber</h1><p className={styles.lead}>Fund a Fiber channel with Testnet cWBTC, inspect token balances, and send a UDT payment to Bottle.</p><div className={styles.heroMeta}><span>cWBTC</span><span>UDT channel</span><span>Keysend</span></div></header>
    <div className={styles.note}><strong>Testnet UDT experiments</strong><p>cWBTC is a UDT for experiments on Testnet. Stablecoin experiments are currently recommended on Testnet only.</p></div>
    <section className={styles.section} data-tutorial-section="asset"><div className={styles.stepLabel}><span>1</span> Identify the asset</div><h2>A Fiber UDT is defined by its type script</h2><p>CKB and cWBTC use the same channel APIs, but a cWBTC request includes the Testnet cWBTC type script. The script—not a ticker string—identifies the asset.</p><small className={styles.fileReference}>{fileReference('asset')}</small></section>
    <section className={styles.section} data-tutorial-section="fund"><div className={styles.stepLabel}><span>2</span> Fund the browser identity</div><h2>Provide both CKB capacity and Testnet cWBTC</h2><p>CKB pays for cells and transaction fees. cWBTC supplies channel liquidity. The demo queries matching UDT cells and decodes each little-endian amount. Its browser configuration explicitly supplies the cWBTC whitelist and code dependency.</p><div className={styles.note}><strong>Testnet assets only</strong><p>Use the Nervos faucet for CKB and the cWBTC faucet for test tokens. Enter the public address directly to receive 100 cWBTC. A standard V2 cWBTC channel reserves 185 CKB per side; 500 Testnet CKB is a practical starting balance for reserves, change cells, and fees.</p></div><small className={styles.fileReference}>{fileReference('fund')}</small></section>
    <section className={styles.section} data-tutorial-section="channel"><div className={styles.stepLabel}><span>3</span> Open the cWBTC channel</div><h2>Pass the asset type script when funding</h2><p>The 10 cWBTC amount is expressed in its smallest unit and paired with <code>funding_udt_type_script</code>. The browser reuses an existing compatible channel after refresh.</p><small className={styles.fileReference}>{fileReference('channel')}</small></section>
    <section className={styles.section} data-tutorial-section="payment"><div className={styles.stepLabel}><span>4</span> Send cWBTC</div><h2>Keep the same asset on the payment</h2><p>The payment includes <code>udt_type_script</code> so routing selects cWBTC liquidity rather than a CKB channel.</p><small className={styles.fileReference}>{fileReference('payment')}</small></section>
    <section className={styles.section} data-tutorial-section="react"><div className={styles.stepLabel}><span>5</span> Reconcile balances</div><h2>Show wallet and channel liquidity separately</h2><p>On-chain cWBTC decreases when it enters the channel; the channel local balance decreases as payments are sent. The interface keeps both layers visible.</p><small className={styles.fileReference}>{fileReference('react')}</small></section>
  </>;
  const liveDemo = <><div className={styles.panelHeader}><span><i className={styles.liveDot}/> cWBTC Testnet flow</span><button className={styles.headerAction} disabled={!runtime.nodeInfo} onClick={() => { void runtime.refresh(); void refreshCwbtc(); }}>Refresh</button></div><div className={`${styles.previewStage} ${styles.paymentPreviewStage}`}><div className={styles.paymentCard}>
    <div className={styles.routeStatusGrid}><div><span>Node</span><strong>{runtime.nodeState}</strong></div><div><span>Wallet cWBTC</span><strong>{formatCwbtc(walletCwbtc)}</strong></div><div><span>Channel</span><strong>{channel?.state.state_name ?? 'Not opened'}</strong></div><div><span>Payment</span><strong>{paymentStatus}</strong></div></div>
    <div className={styles.paymentFlow}><div className={styles.paymentFlowNumber}>1</div><div><strong>Start and fund the browser identity</strong><span>{runtime.address ? `${hexToCkb(runtime.balance)} CKB · ${formatCwbtc(walletCwbtc)} cWBTC` : 'Start to derive the funding address.'}</span><span>Faucet CKB may take up to 30s to confirm on-chain.</span></div><div className={styles.compactActions}><button className={styles.startButton} disabled={Boolean(runtime.nodeInfo) || Boolean(runtime.busy)} onClick={runtime.start}>Start</button><a className={styles.faucetButton} href="https://faucet.nervos.org" rel="noreferrer" target="_blank">CKB ↗</a><a className={styles.faucetButton} href="https://faucet-cwbtc.ckb.dev/" rel="noreferrer" target="_blank">cWBTC ↗</a></div></div>
    {runtime.address && <div className={styles.rebalanceAddress}><code>{runtime.address}</code><button onClick={() => void navigator.clipboard.writeText(runtime.address)}>Copy</button></div>}
    <div className={styles.paymentFlow}><div className={styles.paymentFlowNumber}>2</div><div><strong>Open a 10 cWBTC channel</strong><span>Public channel · Bottle acceptor</span></div><button className={styles.paymentButton} disabled={!runtime.nodeInfo || (runtime.balance ?? 0n) <= cwbtcReserveCkb * cwbtcUnit || (walletCwbtc ?? 0n) < 10n * cwbtcUnit || Boolean(channel) || Boolean(runtime.busy)} onClick={() => void open()}>{stage === 'connecting' ? 'Connecting…' : stage === 'submitting' ? 'Opening…' : stage === 'confirming' ? 'Confirming…' : ready ? 'Ready' : 'Connect & open'}</button></div>
    <ChannelProgress label="cWBTC channel progress" stage={stage}/>
    <div className={styles.oneWayChannelFacts}><div><span>Wallet balance</span><strong>{formatCwbtc(walletCwbtc)} cWBTC</strong></div><div><span>Channel local</span><strong>{formatCwbtc(channel ? BigInt(channel.local_balance) : null)} cWBTC</strong></div><div><span>Channel remote</span><strong>{formatCwbtc(channel ? BigInt(channel.remote_balance) : null)} cWBTC</strong></div><div><span>Asset</span><strong>Testnet cWBTC</strong></div></div>
    <div className={styles.paymentFlow}><div className={styles.paymentFlowNumber}>3</div><div className={styles.paymentFlowBody}><strong>Send UDT liquidity</strong><label><input disabled={!ready} inputMode="decimal" onChange={(e) => setAmount(e.target.value)} value={amount}/><span>cWBTC</span></label></div><button className={styles.paymentButton} disabled={!ready || Boolean(runtime.busy)} onClick={() => void pay()}>{runtime.busy === 'send cWBTC' ? 'Sending…' : 'Send cWBTC'}</button></div>
    {paymentHash && <div className={styles.rebalanceAddress}><code>{paymentHash}</code></div>}
    {runtime.error && <div className={styles.paymentError}>{runtime.error}</div>}
  </div><div className={styles.eventPanel}><div className={styles.eventPanelHeader}><span>Asset events and results</span><i className={styles.liveDot}/></div><div className={styles.eventList}>{events.map((event, index) => <div key={`${event}-${index}`}><time>{String(index + 1).padStart(2, '0')}</time><code>cwbtc</code><span>{event}</span></div>)}</div></div></div></>;
  return <RoutingTutorialFrame article={article} codeFiles={codeFiles} tutorialId="cwbtc-payment" defaultFile="asset" demoDescription="Fund a real cWBTC channel on Testnet and send UDT liquidity through Fiber." demoTitle="Run the cWBTC Payment Demo" downloadHref="/downloads/fiber-cwbtc-payment.zip" liveDemo={liveDemo} sectionCode={sectionCode}/>;
}
