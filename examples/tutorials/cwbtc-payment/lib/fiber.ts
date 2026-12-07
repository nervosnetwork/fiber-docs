import type { Channel, FiberBrowserNode } from '@fiber-pay/sdk/browser';
import { createBrowserNodeSession } from './node-session';
import { createTestnetFiberFactory } from './fiber-testnet-runtime';
import { cwbtcWhitelist, isCwbtcType } from './cwbtc';

export const bottle = {
  pubkey: '0x02b6d4e3ab86a2ca2fad6fae0ecb2e1e559e0b911939872a90abdda6d20302be71' as const,
  address: '/dns4/bottle.fiber.channel/tcp/443/wss/p2p/QmXen3eUHhywmutEzydCsW4hXBoeVmdET2FJvMX69XJ1Eo',
};

const profileKey = 'fiber-docs:cwbtc-starter-v1';
let session: ReturnType<typeof createBrowserNodeSession> | undefined;
let activeNode: FiberBrowserNode | undefined;
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const bytes = (value: string) => Uint8Array.from(value.match(/../g)!, b => parseInt(b, 16));
export const samePubkey = (a: string, b: string) => a.replace(/^0x/, '').toLowerCase() === b.replace(/^0x/, '').toLowerCase();
export const channelState = (state: string) => state.replace(/[^a-z]/gi, '').toLowerCase();

export async function startFiber(): Promise<FiberBrowserNode> {
  if (activeNode?.isRunning) return activeNode;
  let raw = localStorage.getItem(profileKey);
  if (!raw) {
    raw = JSON.stringify({
      fiber: hex(crypto.getRandomValues(new Uint8Array(32))),
      ckb: hex(crypto.getRandomValues(new Uint8Array(32))),
      id: `cwbtc-${crypto.randomUUID()}`,
    });
    localStorage.setItem(profileKey, raw);
  }
  const profile = JSON.parse(raw) as { fiber: string; ckb: string; id: string };
  if (!/^[\da-f]{64}$/i.test(profile.fiber) || !/^[\da-f]{64}$/i.test(profile.ckb) || !profile.id) {
    throw new Error('The saved cWBTC identity is invalid. Preserve its data before attempting recovery.');
  }
  session ??= createBrowserNodeSession();
  await session.start(profileKey, async track => {
    const { FiberBrowserNode, RawKeyCredentialProvider } = await import('@fiber-pay/sdk/browser');
    const node = new FiberBrowserNode({
      wasmFactory: await createTestnetFiberFactory(),
      network: 'testnet',
      credential: new RawKeyCredentialProvider(bytes(profile.fiber), bytes(profile.ckb), profile.id),
      nodeConfig: { bootnodes: [], logLevel: 'info', udtWhitelist: cwbtcWhitelist },
    });
    track(node);
    activeNode = node;
    await node.start();
  });
  return activeNode!;
}

export async function stopFiber() {
  await session?.stop();
  activeNode = undefined;
  session = undefined;
}

export function findCwbtc(channels: Channel[]) {
  return channels.find(channel => samePubkey(channel.pubkey, bottle.pubkey)
    && isCwbtcType(channel.funding_udt_type_script)
    && !['closed', 'shuttingdown', 'stale'].includes(channelState(channel.state.state_name))
    && !/failed|aborted/.test(channelState(channel.state.state_name)));
}
