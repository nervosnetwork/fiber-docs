import type { FiberBrowserNode, SendPaymentResult } from '@fiber-pay/sdk/browser';
import { bottlePeer } from '../fiber-routing-runtime';
import { findMatchingChannel } from '../fiber-tutorial-utils';
import { cwbtcToHex, cwbtcTypeScript, isCwbtcType } from '../fiber-cwbtc-asset';

// #region channel
export async function ensureCwbtcChannel(node: FiberBrowserNode) {
  await node.connectPeer({
    address: bottlePeer.address,
    pubkey: bottlePeer.pubkey,
  });

  // Reuse an existing cWBTC channel instead of funding a replacement.
  const existing = findMatchingChannel(
    (await node.listChannels()).channels,
    bottlePeer.pubkey,
    (channel) => isCwbtcType(channel.funding_udt_type_script),
  );
  if (existing) return existing;

  return node.openChannel({
    pubkey: bottlePeer.pubkey,
    funding_amount: cwbtcToHex('10'),
    funding_udt_type_script: cwbtcTypeScript,
    public: true,
  });
}
// #endregion

// #region payment
export async function sendCwbtcPayment(
  node: FiberBrowserNode,
  amount: string,
  onSubmitted?: (payment: SendPaymentResult) => void,
) {
  const submitted = await node.sendPayment({
    target_pubkey: bottlePeer.pubkey,
    amount: cwbtcToHex(amount),
    udt_type_script: cwbtcTypeScript,
    keysend: true,
  });
  onSubmitted?.(submitted);

  return submitted.status === 'Success' || submitted.status === 'Failed'
    ? submitted
    : node.waitForPayment(submitted.payment_hash, {
        timeout: 60_000,
        interval: 1_000,
      });
}
// #endregion
