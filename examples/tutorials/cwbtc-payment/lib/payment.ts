import type { FiberBrowserNode, SendPaymentResult } from '@fiber-pay/sdk/browser';
import { bottle, findCwbtc, samePubkey } from './fiber';
import { cwbtcToHex, cwbtcTypeScript } from './cwbtc';

export async function ensureCwbtcChannel(node: FiberBrowserNode) {
  const existing = findCwbtc((await node.listChannels()).channels);
  await node.connectPeer(bottle);
  let connected = false;
  for (let i = 0; i < 25; i += 1) {
    connected = (await node.listPeers()).peers.some(peer => samePubkey(peer.pubkey, bottle.pubkey));
    if (connected) break;
    await new Promise(resolve => setTimeout(resolve, 800));
  }
  if (!connected) throw new Error('Bottle did not finish connecting. Retry when the public peer is reachable.');
  if (existing) return existing;
  return node.openChannel({
    pubkey: bottle.pubkey,
    funding_amount: cwbtcToHex('10'),
    funding_udt_type_script: cwbtcTypeScript,
    public: true,
  });
}

export async function sendCwbtc(
  node: FiberBrowserNode,
  amount: string,
  onSubmitted?: (payment: SendPaymentResult) => void,
) {
  const submitted = await node.sendPayment({
    target_pubkey: bottle.pubkey,
    amount: cwbtcToHex(amount),
    udt_type_script: cwbtcTypeScript,
    keysend: true,
  });
  onSubmitted?.(submitted);
  return submitted.status === 'Success' || submitted.status === 'Failed'
    ? submitted
    : node.waitForPayment(submitted.payment_hash, { timeout: 60_000, interval: 1_000 });
}
