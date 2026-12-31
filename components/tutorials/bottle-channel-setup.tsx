import { Callout } from 'fumadocs-ui/components/callout';
import type { ChannelProgressStage } from './fiber-tutorial-utils';
import { channelOpeningDescriptions, channelOpeningStates } from './multi-hop-progress';
import lesson from './encrypted-data-lesson.module.css';

// Starting balances for the Testnet examples. The channel cards show live balances.
export const channelAmount = '500';
const bottleContribution = 250;
const settlementReserve = 100;
export const nodeSpendable = Number(channelAmount) - settlementReserve;
export const bottleSpendable = bottleContribution - settlementReserve;

type ChannelRoles = { payer: string; receiver: string };

export function NodeFundingInstructions({ payer, receiver }: ChannelRoles) {
  return (
    <p>
      Start {payer} and {receiver}. Each node has a <strong>pubkey</strong> that identifies it on Fiber and a <strong>funding address</strong> that receives Testnet CKB on the CKB blockchain. Copy the funding address into the faucet for each node that needs funds, then use the refresh icon next to <strong>On-chain CKB</strong> to check its balance.
    </p>
  );
}

export function ChannelFundingBreakdown() {
  return (
    <Callout type="info" title={`${channelAmount} CKB breakdown`} className={lesson.fundingTip}>
      <p>
        Each new channel uses <strong>{channelAmount} CKB from your node’s on-chain balance</strong>. Of that, <strong>{settlementReserve} CKB</strong> is reserved for settling the channel on-chain when it closes, and <strong>{nodeSpendable} CKB</strong> is available for payments. That spendable amount meets Bottle’s auto-accept minimum. Leave extra CKB in the funding address for the opening transaction fee.
      </p>
    </Callout>
  );
}

export function BottleChannelIntro({ payer, receiver, explainInbound = false }: ChannelRoles & { explainInbound?: boolean }) {
  return (
    <>
      <h3 id="channels-title">Open channels with Bottle</h3>
      <p>
        Browser nodes can start connections but cannot accept them, so {payer} and {receiver} each open a channel with Bottle B, the public node that forwards payments between them. Opening a channel locks CKB on-chain. Once it’s ready, payments shift the spendable balance between its two sides without a new on-chain transaction each time.
      </p>
      <p>
        In this Testnet setup, Bottle contributes <strong>{bottleContribution} CKB from its own wallet</strong> to each new channel. Its {settlementReserve} CKB settlement reserve leaves <strong>{bottleSpendable} CKB of spendable balance on Bottle’s side</strong>.
        {explainInbound && (
          <> For {receiver}, the balance on Bottle’s side of B–C is called <a className="underline underline-offset-4" href="/docs/concept/liquidity/overview" target="_blank" rel="noopener noreferrer">inbound liquidity</a>. It’s how much {receiver} can receive through that channel.</>
        )}
      </p>
    </>
  );
}

export function ChannelLiquidityIntro({ receiver }: { receiver: string }) {
  return (
    <>
      <h3 id="liquidity-title">Understanding channel liquidity</h3>
      <p>
        <strong>Outbound liquidity</strong> is what you can send from your side of a channel.{' '}
        <strong><a className="underline underline-offset-4" href="/docs/concept/liquidity/overview" target="_blank" rel="noopener noreferrer">Inbound liquidity</a></strong> is what you can receive from the other side. For {receiver}, that’s the balance on Bottle’s side of B–C.
      </p>
    </>
  );
}

export function FreshRouteExample({ payer, receiver }: ChannelRoles) {
  return (
    <figure className={lesson.routeExample}>
      <figcaption>Payment route with fresh channels, before fees</figcaption>
      <ol>
        <li><span className={lesson.nodeCardLabel}>{payer} → Bottle B</span><strong>{nodeSpendable} CKB</strong></li>
        <li><span className={lesson.nodeCardLabel}>Bottle B → {receiver}</span><strong>{bottleSpendable} CKB</strong></li>
      </ol>
      <p>Bottle receives on A–B and forwards from its own balance on B–C. The smaller balance limits the route to {Math.min(nodeSpendable, bottleSpendable)} CKB before fees.</p>
    </figure>
  );
}

export function ChannelOpeningGuide({ stages = [], summaryId = 'channel-stages-summary' }: {
  stages?: ChannelProgressStage[];
  summaryId?: string;
}) {
  const opening = stages.some(stage => stage === 'submitting' || stage === 'confirming');
  return (
    <>
      {opening && (
        <p className={lesson.waitingBanner} role="status">
          A channel can take 2–3 minutes to reach <code>CHANNEL_READY</code>. If it takes much longer, Testnet may be unstable. Try again later by restoring the same nodes.
        </p>
      )}
      <p>
        Both channels must reach <strong>CHANNEL_READY</strong> before you can use the route. The page checks every five seconds while the tab is visible, so quick stages may go straight to a checkmark.
      </p>
      <details className={`${lesson.supportingDetails} ${lesson.stageDetails}`}>
        <summary id={summaryId}>The six stages of opening a channel</summary>
        <div className={lesson.stageTableWrap}>
          <table className={lesson.stageTable} aria-labelledby={summaryId}>
            <thead>
              <tr>
                <th scope="col">Stage</th>
                <th scope="col">State</th>
                <th scope="col">What happens</th>
              </tr>
            </thead>
            <tbody>
              {channelOpeningStates.map((state, index) => (
                <tr key={state}>
                  <td>{index + 1}</td>
                  <th scope="row"><code>{state}</code></th>
                  <td>{channelOpeningDescriptions[state]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
