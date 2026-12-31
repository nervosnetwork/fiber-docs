import {
  FiberBrowserNode,
  RawKeyCredentialProvider,
  scriptToAddress,
} from '@fiber-pay/sdk/browser';
import { createTestnetFiberFactory } from '../fiber-testnet-runtime';
import { bottlePeer, ckbToHex, findReusableChannel } from '../fiber-routing-runtime';
import { isChannelReady } from '../fiber-tutorial-utils';

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
}

function fromHex(value: string) {
  return Uint8Array.from(value.match(/.{2}/g) ?? [], (part) => Number.parseInt(part, 16));
}

// #region nodes
// Use a separate storage key for Sender A and Receiver C.
export function loadProfile(storageKey: string) {
  const saved = localStorage.getItem(storageKey);
  if (saved) return JSON.parse(saved) as { fiberKey: string; ckbKey: string; identifier: string };

  const profile = {
    fiberKey: toHex(crypto.getRandomValues(new Uint8Array(32))),
    ckbKey: toHex(crypto.getRandomValues(new Uint8Array(32))),
    identifier: crypto.randomUUID(),
  };
  localStorage.setItem(storageKey, JSON.stringify(profile));
  return profile;
}

export async function startBrowserNode(profile: {
  fiberKey: string;
  ckbKey: string;
  identifier: string;
}) {
  const node = new FiberBrowserNode({
    wasmFactory: await createTestnetFiberFactory(),
    network: 'testnet',
    credential: new RawKeyCredentialProvider(
      fromHex(profile.fiberKey),
      fromHex(profile.ckbKey),
      profile.identifier,
    ),
    nodeConfig: { bootnodes: [], logLevel: 'info' },
  });
  const info = await node.start();
  const fundingAddress = scriptToAddress(info.default_funding_lock_script, 'testnet');
  return { node, pubkey: info.pubkey, fundingAddress };
}
// #endregion

// #region channels
export async function openBottleChannel(node: FiberBrowserNode) {
  // Connect to Bottle before requesting a channel.
  await node.connectPeer({
    address: bottlePeer.address,
    pubkey: bottlePeer.pubkey,
  });

  // Reuse an existing channel instead of funding a replacement.
  const existing = findReusableChannel(
    (await node.listChannels()).channels,
    bottlePeer.pubkey,
  );
  if (!existing) {
    await node.openChannel({
      pubkey: bottlePeer.pubkey,
      funding_amount: ckbToHex('500'),
      public: true,
    });
  }

  // Poll listChannels() until both channels reach CHANNEL_READY.
  const channel = findReusableChannel(
    (await node.listChannels()).channels,
    bottlePeer.pubkey,
  );
  return { channel, ready: isChannelReady(channel) };
}
// #endregion

// #region invoice
// Receiver C creates a 1-hour Testnet invoice that permits trampoline routing.
export async function createMultiHopInvoice(receiver: FiberBrowserNode, amount: string) {
  const result = await receiver.newInvoice({
    amount: ckbToHex(amount),
    currency: 'Fibt',
    description: 'Browser multi-hop tutorial',
    expiry: '0xe10',
    allow_trampoline_routing: true,
  });

  return {
    invoiceString: result.invoice_address, // fibt...
    paymentHash: result.invoice.data.payment_hash,
  };
}
// #endregion
