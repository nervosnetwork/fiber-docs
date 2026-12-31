import type { ReactNode } from 'react';
import { CopyIconButton } from './copy-icon-button';
import { ExplainedTerm } from './explained-term';
import { channelOpeningDescriptions, channelOpeningProgress } from './multi-hop-progress';
import styles from './fiber-wasm-quickstart.module.css';

export function ActionHint({
  children,
  id,
  label,
  reason,
}: {
  children: ReactNode;
  id: string;
  label: string;
  reason: string | null;
}) {
  if (!reason) return <>{children}</>;

  return (
    <ExplainedTerm
      ariaLabel={label}
      className={styles.disabledActionHint}
      explanation={reason}
      id={id}
    >
      {children}
    </ExplainedTerm>
  );
}

export function RefreshIcon() {
  return (
    <svg
      aria-hidden="true"
      className={styles.refreshIcon}
      fill="none"
      viewBox="0 0 16 16"
    >
      <path d="M13 5V2m0 0h-3m3 0-2.1 2.1A5 5 0 1 0 13 9" />
    </svg>
  );
}

export function DemoSteps({ steps }: { steps: [string, string][] }) {
  return (
    <div className={styles.demoSteps}>
      {steps.map(([title, detail], index) => (
        <div key={title}>
          <span>{index + 1}</span>
          <p><strong>{title}.</strong> {detail}</p>
        </div>
      ))}
    </div>
  );
}

type Status = [label: string, tone: string];

export function PaymentStatusGrid({ node, peer, channel, payment, resultLabel = 'Payment' }: {
  node: Status;
  peer: Status;
  channel: Status;
  payment: Status;
  resultLabel?: string;
}) {
  return (
    <div className={styles.paymentStatusGrid} aria-live="polite">
      {Object.entries({ Node: node, Peer: peer, Channel: channel, [resultLabel]: payment }).map(([name, [label, tone]]) => (
        <div key={name}>
          <span>{name}</span>
          <strong><i className={`${styles.statusDot} ${tone}`} />{label}</strong>
        </div>
      ))}
    </div>
  );
}

export function ChannelTimeline({ state }: { state?: string }) {
  return (
    <div className={`${styles.channelTimeline} ${styles.multiHopLifecycle}`}>
      <span>Channel opening stages <small>(Confirmation can take several minutes)</small></span>
      <div>
        {channelOpeningProgress(state).map(({ state, status }, index) => (
          <span aria-current={status === 'current' ? 'step' : undefined} aria-label={`${state}: ${status}`} data-state={status} key={state}>
            {index > 0 && <i aria-hidden="true">→</i>}
            <b title={channelOpeningDescriptions[state]}>{status === 'complete' && <i aria-hidden="true">✓ </i>}{state}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

export function ChannelDetails({ channelId, fundingTxHash }: { channelId: string; fundingTxHash?: string }) {
  const url = fundingTxHash && `https://testnet.explorer.nervos.org/transaction/${fundingTxHash}`;
  return (
    <div className={`${styles.paymentReceipt} ${styles.channelDetails}`}>
      <span>Channel details</span>
      <dl>
        <div>
          <dt>Channel ID</dt>
          <dd className={styles.copyableValue}>
            <span title={channelId}>{channelId.slice(0, 14)}…{channelId.slice(-10)}</span>
            <CopyIconButton value={channelId} label="Copy full channel ID" />
          </dd>
        </div>
        <div>
          <dt>Funding transaction</dt>
          <dd className={styles.copyableValue}>
            {url ? <>
              <a href={url} rel="noreferrer" target="_blank" title={fundingTxHash}>View in explorer ↗</a>
              <CopyIconButton value={url} label="Copy funding transaction explorer link" />
            </> : <span>Waiting for funding transaction…</span>}
          </dd>
        </div>
      </dl>
    </div>
  );
}
