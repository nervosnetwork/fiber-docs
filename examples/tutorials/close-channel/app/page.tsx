'use client';

import { useEffect, useState } from 'react';
import { nodeChoices, type NodeChoice } from '../lib/profiles';
import { useBalanceBeforeClose, useChannelClose } from '../../../../components/tutorials/use-channel-close';
import { bottlePeer, hexToCkb, shorten } from '../../../../components/tutorials/fiber-routing-runtime';
import { fundingTransactionHash } from '../../../../components/tutorials/channel-recovery';
import { CopyIconButton } from '../../../../components/tutorials/copy-icon-button';

function Transaction({ hash, label }: { hash: string; label: string }) {
  return (
    <div className="value">
      <a href={'https://testnet.explorer.nervos.org/transaction/' + hash} target="_blank" rel="noreferrer">
        {label} ↗
      </a>
      <CopyIconButton value={hash} label={'Copy ' + label.toLowerCase() + ' hash'} />
    </div>
  );
}

export default function Page() {
  const [choices, setChoices] = useState<NodeChoice[]>([]);
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const profile = choices.find(item => item.key === key) ?? choices[0];

  useEffect(() => {
    try {
      setChoices(nodeChoices(localStorage));
      setKey(localStorage.getItem('close-channel:last-node') ?? '');
    } catch {
      setError('Allow this site to save browser data, then reload to access your node.');
    }
  }, []);

  function selectNode(next: string) {
    localStorage.setItem('close-channel:last-node', next);
    setChoices(nodeChoices(localStorage));
    setKey(next);
  }

  return (
    <main>
      <header>
        <p className="eyebrow">Fiber Testnet</p>
        <h1>Close a channel</h1>
        <p>Review your channel with Bottle and track the CKB that returns to your wallet.</p>
      </header>
      {error ? <p role="alert">{error}</p> : profile ? (
        <Manager key={profile.key} profile={profile} choices={choices} selectNode={selectNode} />
      ) : <p>Looking for saved nodes…</p>}
    </main>
  );
}

function Manager({ profile, choices, selectNode }: {
  profile: NodeChoice;
  choices: NodeChoice[];
  selectNode: (key: string) => void;
}) {
  const {
    runtime, started, starting, connected, channels, channel, stateLabel, closing, closed,
    pending, opening, needChannel, funded, needsPeer, reviewing, blocked, recovery,
    setChosenId, setReview, open, close,
  } = useChannelClose(profile.key, profile.oneWay);
  const { busy, address, balance, error } = runtime;
  const before = useBalanceBeforeClose(channel?.channel_id, closing || closed);
  const funding = fundingTransactionHash(channel?.channel_outpoint);
  const locked = Boolean(busy) || opening || reviewing || closing;

  return (
    <>
      <section>
        <h2><span>1</span> Browser node</h2>
        <div className="actions">
          <select aria-label="Browser node" value={profile.key} disabled={locked}
            onChange={event => selectNode(event.target.value)}>
            {choices.map(item => (
              <option key={item.key} value={item.key}>
                {item.name} · {item.saved || (started && item.key === profile.key) ? 'Saved' : 'New'}
              </option>
            ))}
          </select>
          {started ? (
            <button disabled={!!busy} onClick={() => runtime.run('refresh', runtime.refresh)}>Refresh</button>
          ) : (
            <button className="primary" disabled={!!busy} onClick={runtime.start}>
              {starting ? 'Starting…' : profile.saved ? 'Restore node' : 'Start node'}
            </button>
          )}
        </div>
        {!started && <p>To reuse a channel, open this app in the same browser at the same local address and port as the earlier starter.</p>}
        {started && (
          <>
            <div className="metrics">
              <div><small>Wallet balance</small>{balance === null ? 'Checking…' : hexToCkb(balance) + ' CKB'}</div>
              <div><small>Bottle</small>{connected ? 'Connected' : 'Offline'}</div>
            </div>
            <div>
              <small>Funding address</small>
              <div className="value"><code>{address}</code><CopyIconButton value={address} label="Copy funding address" /></div>
            </div>
          </>
        )}
      </section>

      {started && (
        <section>
          <h2><span>2</span> {needChannel ? 'Open a channel with Bottle' : 'Review your channel'}</h2>
          {needChannel && (
            <>
              <p>This node has no matching CKB channel. You can open a {profile.oneWay ? 'one-way' : 'two-way'} channel to try the demo.</p>
              {!funded && <p>Copy your funding address into the <a href="https://faucet.nervos.org" target="_blank" rel="noreferrer">Testnet faucet ↗</a>. Request more than 500 CKB to cover the channel and fees. The balance updates automatically.</p>}
              <button className="primary" disabled={!funded || !!busy} onClick={open}>Open 500 CKB channel</button>
            </>
          )}
          {channels.length > 1 && (
            <select aria-label="Channel with Bottle" value={channel?.channel_id ?? ''} disabled={locked}
              onChange={event => setChosenId(event.target.value)}>
              {channels.map(item => (
                <option key={item.channel_id} value={item.channel_id}>{shorten(item.channel_id)} · {item.state.state_name}</option>
              ))}
            </select>
          )}
          {channel && (
            <>
              <div className="metrics">
                <div><small>Channel</small>{stateLabel}</div>
                {!closed && <div><small>Your spendable balance</small>{hexToCkb(channel.local_balance)} CKB</div>}
              </div>
              <div>
                <small>Channel ID</small>
                <div className="value"><code>{channel.channel_id}</code><CopyIconButton value={channel.channel_id} label="Copy channel ID" /></div>
              </div>
              {funding && <Transaction label="Funding transaction" hash={funding} />}
            </>
          )}
          {pending && <p className="waiting" role="status">Opening the channel can take a few minutes. {channel?.state.state_name}</p>}
          {needsPeer && <button disabled={!!busy} onClick={() => runtime.connect(bottlePeer)}>Reconnect to Bottle</button>}
        </section>
      )}

      {channel && !pending && !closing && !closed && (
        <section>
          <h2><span>3</span> Close with Bottle</h2>
          {reviewing && !blocked ? (
            <>
              <p className="waiting">Confirm the channel ID and funding address above. Once this channel closes, you can’t reopen it.</p>
              <div className="actions">
                <button onClick={() => setReview(undefined)}>Go back</button>
                <button className="primary" disabled={!!busy} onClick={close}>Confirm close</button>
              </div>
            </>
          ) : (
            <>
              <p>{blocked ?? 'You and Bottle agree on the final balances. Your unused reserve returns to your funding address along with your balance, minus fees.'}</p>
              <button className="primary" disabled={!!blocked || !!busy} onClick={() => setReview(channel)}>
                {busy === 'close channel' ? 'Submitting…' : 'Close channel'}
              </button>
            </>
          )}
        </section>
      )}
      {error && <p role="alert">{error}</p>}

      {channel && (closing || closed) && (
        <section aria-live="polite">
          <h2><span>4</span> Verify recovery</h2>
          {recovery.amount === null ? (
            <p className="waiting">{recovery.error ?? 'Waiting for the closing transaction to confirm on CKB. Keep the node running.'}</p>
          ) : (
            <>
              <div><small>Returned to your address after fees</small><strong>{hexToCkb(recovery.amount)} CKB</strong></div>
              <div className="metrics">
                <div><small>Before close</small>{before === null ? 'Unavailable' : hexToCkb(before) + ' CKB'}</div>
                <div><small>Current wallet balance</small>{balance === null ? 'Checking…' : hexToCkb(balance) + ' CKB'}</div>
              </div>
              <p>CKB confirmed the payout to your funding address. Your wallet balance and Fiber status may take a moment to update.</p>
            </>
          )}
          <p>Fiber status · <code>{channel.state.state_name}</code></p>
          {recovery.hash && <Transaction label="Closing transaction" hash={recovery.hash} />}
        </section>
      )}
    </>
  );
}
