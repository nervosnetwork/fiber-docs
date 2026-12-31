import type { Channel, FiberBrowserNode, SendPaymentParams } from '@fiber-pay/sdk/browser';
import { bottlePeer, ckbToHex } from '../fiber-routing-runtime';

function toHex(bytes: Uint8Array) {
  return `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}` as `0x${string}`;
}

function lastHopHint(channel: Channel) {
  return {
    pubkey: bottlePeer.pubkey,
    channel_outpoint: channel.channel_outpoint,
    fee_rate: channel.tlc_fee_proportional_millionths,
    tlc_expiry_delta: channel.tlc_expiry_delta,
  } as unknown as NonNullable<SendPaymentParams['hop_hints']>[number];
}

// #region hold
export async function createHoldInvoice(node: FiberBrowserNode, amount: string) {
  // Generate the preimage locally and publish only its SHA-256 hash.
  const preimage = crypto.getRandomValues(new Uint8Array(32));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', preimage));
  const result = await node.newInvoice({
    amount: ckbToHex(amount),
    currency: 'Fibt',
    payment_hash: toHex(hash),
    hash_algorithm: 'sha256',
    allow_trampoline_routing: true,
    description: 'Browser hold invoice',
    expiry: '0xe10',
  });
  return { ...result, paymentPreimage: toHex(preimage) };
}
// #endregion

// #region payment
export async function submitHeldPayment(
  node: FiberBrowserNode,
  invoice: string,
  receiverChannel: Channel,
) {
  // Do not waitForPayment before the receiver settles or cancels;
  // poll both getPayment() and getInvoice() instead.
  return node.sendPayment({
    invoice,
    hop_hints: [lastHopHint(receiverChannel)],
    max_fee_amount: ckbToHex('1'),
    max_parts: '0x1',
  });
}
// #endregion

// #region inbound
export async function prepareReceiverInbound(
  node: FiberBrowserNode,
  channel: Channel,
  invoiceAmount: string,
) {
  // On Receiver C, Bottle's spendable balance is the inbound liquidity.
  const available = BigInt(channel.remote_balance) - BigInt(channel.received_tlc_balance);
  const shortfall = BigInt(ckbToHex(invoiceAmount)) - (available > 0n ? available : 0n);
  if (shortfall <= 0n) return;
  const params: SendPaymentParams = {
    target_pubkey: bottlePeer.pubkey,
    amount: `0x${shortfall.toString(16)}`,
    keysend: true,
  };
  const preview = await node.sendPayment({ ...params, dry_run: true });
  if (preview.status === 'Failed') throw Error(preview.failed_error || 'No route to Bottle');
  const submitted = await node.sendPayment(params);
  if (submitted.status === 'Success' || submitted.status === 'Failed') return submitted;
  return node.waitForPayment(submitted.payment_hash, { timeout: 60_000, interval: 1_000 });
}
// #endregion

// #region decide
export async function settleHoldInvoice(
  node: FiberBrowserNode,
  paymentHash: `0x${string}`,
  preimage: `0x${string}`,
) {
  await node.settleInvoice({ payment_hash: paymentHash, payment_preimage: preimage });
  return node.waitForInvoiceStatus(paymentHash, 'Paid', { timeout: 30_000, interval: 500 });
}

export async function cancelHoldInvoice(
  node: FiberBrowserNode,
  paymentHash: `0x${string}`,
) {
  return node.cancelInvoice({ payment_hash: paymentHash });
}
// #endregion
