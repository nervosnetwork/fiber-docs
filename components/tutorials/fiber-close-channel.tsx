'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Channel } from '@fiber-pay/sdk/browser';
import { RoutingTutorialFrame, type RoutingCodeFile, type RoutingCodeFocus } from './routing-tutorial-frame';
import { bottlePeer, hexToCkb, shorten } from './fiber-routing-runtime';
import { progressFromChannelState } from './channel-state';
import { useChannelClose, useBalanceBeforeClose } from './use-channel-close';
import { earlierSenderKey, hasProfile } from './multi-hop-setup';
import { fundingTransactionHash, oneWayProfileKey } from './channel-recovery';
import { ActionHint, ChannelDetails, ChannelTimeline, DemoSteps, PaymentStatusGrid, RefreshIcon } from './channel-demo';
import { CopyIconButton } from './copy-icon-button';
import styles from './fiber-wasm-quickstart.module.css';
import closeStyles from './close-channel.module.css';

const downloadHref = '/downloads/fiber-close-channel.zip';
const profiles = [
  { key: earlierSenderKey, name: 'Two-way channel', source: 'Open a Fiber Channel and Send a Payment' },
  { key: oneWayProfileKey, name: 'One-way channel', source: 'Open a Unidirectional Fiber Channel' },
];
type Profile = typeof profiles[number];

export function FiberCloseChannelTutorial() {
  const [saved, setSaved] = useState<Profile[]>();
  const [choice, setChoice] = useState<Profile>();
  useEffect(() => {
    const found = profiles.filter(profile => hasProfile(window.localStorage, profile.key));
    setSaved(found);
    const lastSource = localStorage.getItem('fiber-docs:close-source');
    setChoice(found.find(profile => profile.key === lastSource) ?? found[0]);
  }, []);
  const profile = choice ?? profiles[1];
  return (
    <RoutingTutorialFrame
      demoFirst
      tutorialId="close-channel"
      demoTitle="Close a Fiber Channel and Recover Funds"
      demoDescription="When you’re done making payments, close your channel with Bottle and see how much Testnet CKB returns to your funding address."
      continuation={<>Use the same browser you used for <Link href="/docs/build/open-channel-payment">Open a Fiber Channel and Send a Payment</Link> or <Link href="/docs/build/unidirectional-channel">Open a Unidirectional Fiber Channel</Link>.</>}
      liveDemo={<CloseDemo key={profile.key} profile={profile} saved={saved} onSelect={next => {
        setChoice(next);
        localStorage.setItem('fiber-docs:close-source', next.key);
      }} />}
      walkthroughDescription="Follow the SDK calls from finding a saved channel to checking the closing transaction on CKB."
      article={<Walkthrough />}
      codeFiles={codeFiles}
      sectionCode={sectionCode}
      defaultFile="restore"
      downloadHref={downloadHref}
    />
  );
}

function CloseDemo({ profile, saved, onSelect }: {
  profile: Profile;
  saved?: Profile[];
  onSelect: (profile: Profile) => void;
}) {
  const {
    runtime, started, starting, nodeLabel, connected, channels, channel, stateLabel,
    ready, closing, closed, pending, opening, needChannel, funded, needsPeer,
    reviewing, blocked, recovered, recovery, setChosenId, setReview, open, close,
  } = useChannelClose(profile.key, profile.key === oneWayProfileKey);
  const { busy, address, balance, error } = runtime;

  return (
    <>
      <DemoSteps steps={[
        ['Start the node', 'Load saved channels.'],
        ['Review the channel', 'Check your balance and address.'],
        ['Close with Bottle', 'Confirm the shutdown request.'],
        ['Verify recovery', 'Check the on-chain payment.'],
      ]} />
      <div className={styles.channelDemoSurface}>
        <div className={styles.paymentPreviewStage}>
          <div className={styles.paymentCard}>
            <PaymentStatusGrid
              node={[nodeLabel, starting ? styles.statusWaiting : started ? styles.statusSuccess : styles.statusIdle]}
              peer={[connected ? 'Connected' : 'Offline', connected ? styles.statusSuccess : styles.statusIdle]}
              channel={[stateLabel, ready || closed ? styles.statusSuccess : closing || pending ? styles.statusWaiting : styles.statusIdle]}
              resultLabel="Recovery"
              payment={recovered ? ['Confirmed', styles.statusSuccess] : closed || closing ? ['Pending', styles.statusWaiting] : ['Not started', styles.statusIdle]}
            />
            <div className={styles.paymentFlow}>
              <div className={styles.paymentFlowNumber}>1</div>
              <div className={styles.paymentFlowBody}>
                <strong>{saved?.length ? 'Restore your browser node' : 'Prepare a browser node'}</strong>
                {saved && saved.length > 1 && (
                  <select className={closeStyles.select} aria-label="Saved browser node" value={profile.key}
                    disabled={Boolean(busy) || opening || closing || reviewing} onChange={event => onSelect(saved[event.target.selectedIndex])}>
                    {saved.map(item => <option key={item.key} value={item.key}>{item.name}</option>)}
                  </select>
                )}
                <span>{!saved ? 'Checking this browser…' : saved.length ? profile.source : 'No saved node found. You can open a one-way channel here to try the full process.'}</span>
              </div>
              <button type="button" className={styles.startButton + ' ' + styles.demoAction + ' ' + styles.demoPrimaryAction}
                disabled={!saved || started || Boolean(busy)}
                onClick={runtime.isolationReady === false ? () => window.location.reload() : runtime.start}>
                {runtime.isolationReady === false ? 'Reload to enable WASM' : starting ? 'Starting…' : started ? 'Node running' : saved?.length ? 'Restore node' : 'Start node'}
              </button>
            </div>
            {started && (
              <div className={styles.paymentFlow}>
                <div className={styles.paymentFlowNumber}><RefreshIcon /></div>
                <div className={styles.paymentFlowBody}>
                  <strong>Funding address</strong>
                  <div className={styles.addressLine}><code title={address}>{shorten(address, 14, 10)}</code><CopyIconButton value={address} label="Copy funding address" /></div>
                  <span>On-chain balance · <b>{balance === null ? 'Checking…' : hexToCkb(balance) + ' CKB'}</b></span>
                  {needChannel && !funded && <span>Copy this address to the faucet and request more than 500 Testnet CKB to cover funding and fees.</span>}
                </div>
                <div className={styles.fundingActions}>
                  {needChannel && !funded && <a className={styles.demoAction + ' ' + styles.demoPrimaryAction} href="https://faucet.nervos.org" target="_blank" rel="noreferrer">Get CKB ↗</a>}
                  <button className={styles.demoAction} disabled={Boolean(busy)} onClick={() => void runtime.run('refresh', runtime.refresh)}><RefreshIcon /> Refresh</button>
                </div>
              </div>
            )}
            <div className={styles.paymentFlow}>
              <div className={styles.paymentFlowNumber}>2</div>
              <div className={styles.paymentFlowBody}>
                <strong>{needChannel ? 'Open a channel with Bottle' : 'Review your channel'}</strong>
                {channels.length > 1 && (
                  <select className={closeStyles.select} aria-label="Channel with Bottle" value={channel?.channel_id ?? ''}
                    disabled={Boolean(busy) || reviewing || closing || pending} onChange={event => setChosenId(event.target.value)}>
                    {channels.map(item => <option key={item.channel_id} value={item.channel_id}>{shorten(item.channel_id)} · {item.state.state_name}</option>)}
                  </select>
                )}
                <span>{channel ? profile.name + ' · Bottle' : pending ? 'Opening a new channel…' : needChannel ? 'No matching channel found. You can open a ' + profile.name.toLowerCase() + ' with 500 Testnet CKB.' : started ? 'Checking the selected channel…' : 'Start your node to check for channels with Bottle.'}</span>
                {channel && !closed && <span>Your balance · <b>{hexToCkb(channel.local_balance)} CKB</b></span>}
              </div>
              {needChannel && <button className={styles.channelButton + ' ' + styles.demoAction + ' ' + styles.demoPrimaryAction} disabled={!!busy || !funded} onClick={open}>Open 500 CKB channel</button>}
              {needsPeer && <button className={styles.demoAction} disabled={!!busy} onClick={() => void runtime.connect(bottlePeer)}>Reconnect to Bottle</button>}
            </div>
            {pending && <ChannelTimeline state={channel?.state.state_name} />}
            {channel && <ChannelDetails channelId={channel.channel_id} fundingTxHash={fundingTransactionHash(channel.channel_outpoint)} />}
            <div className={styles.paymentFlow}>
              <div className={styles.paymentFlowNumber}>3</div>
              <div className={styles.paymentFlowBody}>
                <strong>Close the channel</strong>
                <span>{closed ? 'This channel is closed.' : closing ? 'Waiting for on-chain confirmation. Keep the node running.'
                  : ready && blocked ? blocked : reviewing ? 'Confirm only if you’re done using this channel. You can’t reopen it.'
                  : 'You and Bottle agree on the final balances. Once closed, this channel can no longer send payments.'}</span>
              </div>
              {reviewing && !blocked ? (
                <div className={styles.compactActions}>
                  <button className={styles.demoAction} disabled={!!busy} onClick={() => setReview(undefined)}>Go back</button>
                  <button className={styles.demoAction + ' ' + styles.demoPrimaryAction} disabled={!!busy} onClick={close}>Confirm close</button>
                </div>
              ) : (
                <ActionHint id="close-channel-requirement" label="Close channel" reason={closed || closing ? null : blocked}>
                  <button className={styles.paymentButton + ' ' + styles.demoAction + ' ' + styles.demoPrimaryAction} disabled={Boolean(blocked || busy)}
                    onClick={() => setReview(channel)}>
                    {closed ? 'Closed' : closing ? 'Closing…' : busy === 'close channel' ? 'Submitting…' : 'Close channel'}
                  </button>
                </ActionHint>
              )}
            </div>
            {error && <div role="alert" className={styles.paymentError}>{error}</div>}
          </div>
          <RecoveryPanel key={channel?.channel_id} channel={channel} closing={closing} closed={closed}
            balance={balance} recovery={recovery} />
        </div>
      </div>
    </>
  );
}

function RecoveryPanel({ channel, closing, closed, balance, recovery }: {
  channel?: Channel;
  closing: boolean;
  closed: boolean;
  balance: bigint | null;
  recovery: ReturnType<typeof useChannelClose>['recovery'];
}) {
  const before = useBalanceBeforeClose(channel?.channel_id, closing || closed);
  const hash = recovery.hash;
  const { amount, error } = recovery;
  return (
    <div className={styles.eventPanel}>
      <div className={styles.eventPanelHeader}>
        <span>4 · Verify recovery</span>
        <i className={styles.liveDot + ' ' + (amount !== null ? styles.statusSuccess : closing || closed ? styles.statusWaiting : styles.statusIdle)} />
      </div>
      <div className={closeStyles.summary} aria-live="polite">
        <span>Recovered to your address</span>
        <strong>{amount !== null ? hexToCkb(amount) + ' CKB' : closed ? 'Checking transaction…' : closing ? 'Closing channel…' : 'Awaiting closure'}</strong>
        <p>{error ?? (amount !== null ? progressFromChannelState(channel) === 'closing'
          ? 'CKB confirmed the payout. Your Fiber node is still updating its channel status.'
          : 'The closing transaction confirms this amount after fees.'
          : closed ? 'The channel is closed. The transaction and wallet balance can take a little longer to appear.'
          : closing ? 'Bottle and your node are settling the final balances on CKB.'
          : 'Your share of the channel, including any unused reserve, returns to your funding address after fees.')}</p>
      </div>
      <div className={styles.eventList}>
        <div><time>FIBER</time><code>Channel</code><span>{channel?.state.state_name ?? 'Waiting for node'}</span></div>
        <div><time>CKB</time><code>Before close</code><span>{before !== null ? hexToCkb(before) + ' CKB' : closed || closing ? 'Unavailable' : channel && balance !== null ? hexToCkb(balance) + ' CKB' : 'Pending'}</span></div>
        <div><time>CKB</time><code>After close</code><span>{closed && balance !== null && (before === null || balance !== before) ? hexToCkb(balance) + ' CKB' : 'Pending'}</span></div>
      </div>
      {hash && (
        <div className={styles.paymentReceipt}>
          <span>Closing transaction</span>
          <div className={styles.copyableValue}>
            <a href={'https://testnet.explorer.nervos.org/transaction/' + hash} target="_blank" rel="noreferrer" title={hash}>{shorten(hash, 14, 10)} ↗</a>
            <CopyIconButton value={hash} label="Copy closing transaction hash" />
          </div>
        </div>
      )}
    </div>
  );
}

const codeFiles: RoutingCodeFile[] = [
  { id: 'restore', label: 'Find a channel', language: 'typescript', code: `const { channels } = await node.listChannels({
  include_closed: true,
});

const matches = channels.filter(channel =>
  samePubkey(channel.pubkey, bottlePeer.pubkey) &&
  !channel.funding_udt_type_script &&
  Boolean(channel.is_one_way) === oneWay
);` },
  { id: 'close', label: 'Cooperative close', language: 'typescript', code: `const { default_funding_lock_script } = await node.nodeInfo();
const before = await queryCkbBalance(default_funding_lock_script);

// After the user reviews the channel and confirms:
if (isChannelReady(channel) && !hasPendingPayments(channel)) {
  await node.shutdownChannel({
    channel_id: channel.channel_id,
    force: false,
  });
}` },
  { id: 'confirm', label: 'Track shutdown', language: 'typescript', code: `// Run on each refresh until the channel is closed.
const { channels } = await node.listChannels({
  include_closed: true,
});
const current = channels.find(item =>
  item.channel_id === selectedId
);
if (current?.state.state_name === 'CLOSED') {
  return current.shutdown_transaction_hash;
}` },
  { id: 'recover', label: 'Verify funds', language: 'typescript', code: `// Read the closing transaction with CKB get_transaction.
if (tx?.tx_status.status !== 'committed') return null;
const outputs = tx.transaction.outputs.filter(({ lock }) =>
  lock.code_hash === fundingLock.code_hash &&
  lock.hash_type === fundingLock.hash_type &&
  lock.args === fundingLock.args
);
if (!outputs.length) return null;
const recovered = outputs.reduce(
  (sum, output) => sum + BigInt(output.capacity), 0n
);` },
];

const sectionCode: Record<string, RoutingCodeFocus> = Object.fromEntries(
  codeFiles.map(({ id, code }) => [id, { file: id, start: 1, end: code.split('\n').length }]),
);

function Walkthrough() {
  return (
    <>
      <section className={styles.section} data-tutorial-section="restore">
        <div className={styles.stepLabel}><span>1</span> Restore the node</div>
        <h2>Find the channel you opened</h2>
        <p>Each browser node keeps its own keys and channel history. Start the node you used to open the channel. If you have both saved nodes, pick the tutorial you used and check the channel ID before you continue.</p>
        <p className={styles.followupParagraph}>The demo looks for CKB channels with Bottle. It skips token channels, including cWBTC. If another tab is using your node, close that tab and try again.</p>
      </section>
      <section className={styles.section} data-tutorial-section="close">
        <div className={styles.stepLabel}><span>2</span> Request a cooperative close</div>
        <h2>Agree on the final balances</h2>
        <p>Wait for pending payments to finish. Your node and Bottle then agree on how much each side gets back and sign a closing transaction. After you close this channel, you’ll need another channel to send more payments.</p>
        <p className={styles.followupParagraph}>The demo uses <code>force: false</code>, so both peers need to be online. A force close lets one side begin closing on its own and can involve a waiting period before funds become spendable.</p>
      </section>
      <section className={styles.section} data-tutorial-section="confirm">
        <div className={styles.stepLabel}><span>3</span> Track the shutdown</div>
        <h2>Follow the same channel until it closes</h2>
        <p>During <code>SHUTTING_DOWN</code>, keep the node running. If Bottle disconnects, reconnect to continue. The demo checks the same channel ID every five seconds while this tab is visible.</p>
        <p className={styles.followupParagraph}>Once the state reaches <code>CLOSED</code>, the channel disappears from the active list. Pass <code>include_closed: true</code> to keep the record and find the closing transaction.</p>
      </section>
      <section className={styles.section} data-tutorial-section="recover">
        <div className={styles.stepLabel}><span>4</span> Check the payout</div>
        <h2>Verify what came back to your wallet</h2>
        <p>Your channel balance shows what you could spend on Fiber. When the channel closes, the unused settlement reserve also comes back to you, minus fees. Bottle receives its own share separately.</p>
        <p className={styles.followupParagraph}>The demo checks the confirmed transaction for outputs locked to your funding address. That tells you how much this channel returned even if another deposit changed your wallet balance. The CKB indexer may take a little longer to show the updated total.</p>
      </section>
      <section className={styles.section} data-tutorial-section="starter">
        <div className={styles.stepLabel}>Optional local setup</div>
        <h2>Build your own channel manager</h2>
        <p><a href={downloadHref} className={styles.inlineDownloadLink} download>Download the starter project</a>, unzip it and run <code>npm install</code> followed by <code>npm run dev</code>. Open the local URL shown in your terminal.</p>
        <p className={styles.followupParagraph}>If you opened a channel in an earlier starter, run this one in the same browser at the same local address and port. Channels you opened on fiber.world stay on that site. You can also open a new Testnet channel locally.</p>
      </section>
    </>
  );
}
