'use client';

import { createTestnetFiberFactory } from './fiber-testnet-runtime';

import { createBrowserNodeSession } from './browser-node-session';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BrowserNodeState,
  Channel,
  FiberBrowserNode,
  NodeInfoResult,
  UdtWhitelistEntry,
} from '@fiber-pay/sdk/browser';

export type PublicFiberPeer = {
  name: string;
  pubkey: `0x${string}`;
  address: string;
};

export const bottlePeer: PublicFiberPeer = {
  name: 'Bottle',
  pubkey:
    '0x02b6d4e3ab86a2ca2fad6fae0ecb2e1e559e0b911939872a90abdda6d20302be71',
  address:
    '/dns4/bottle.fiber.channel/tcp/443/wss/p2p/QmXen3eUHhywmutEzydCsW4hXBoeVmdET2FJvMX69XJ1Eo',
};

export const bracerPeer: PublicFiberPeer = {
  name: 'Bracer',
  pubkey:
    '0x0291a6576bd5a94bd74b27080a48340875338fff9f6d6361fe6b8db8d0d1912fcc',
  address:
    '/dns4/bracer.fiber.channel/tcp/443/wss/p2p/QmbKyzq9qUmymW2Gi8Zq7kKVpPiNA1XUJ6uMvsUC4F3p89',
};

const shannonsPerCkb = 100_000_000n;
const isolationReloadKey = 'fiber-docs:routing-isolation-reload-v1';

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(value: string) {
  return Uint8Array.from(value.match(/.{2}/g) ?? [], (part) =>
    Number.parseInt(part, 16),
  );
}

function getOrCreateProfile(profileKey: string, preserveSaved: boolean) {
  const stored = window.localStorage.getItem(profileKey);
  if (stored) {
    try {
      const saved = JSON.parse(stored);
      // Earlier Hold Invoice and Close Channel downloads used shorter field names for the same keys.
      const parsed = profileKey === 'hold-sender-v1' || profileKey === 'hold-receiver-v1' || profileKey === 'close-profile-v1'
        ? { fiberKey: saved.fiberKey ?? saved.fiber, ckbKey: saved.ckbKey ?? saved.ckb, identifier: saved.identifier ?? saved.id }
        : saved;
      if (
        /^[0-9a-f]{64}$/i.test(parsed.fiberKey) &&
        /^[0-9a-f]{64}$/i.test(parsed.ckbKey) &&
        (!preserveSaved || (typeof parsed.identifier === 'string' && parsed.identifier.length > 0))
      ) {
        return {
          fiberKey: hexToBytes(parsed.fiberKey),
          ckbKey: hexToBytes(parsed.ckbKey),
          identifier: parsed.identifier,
        };
      }
    } catch {
      // Leave the original record intact if it cannot be restored.
    }
    if (preserveSaved) throw new Error('Unable to read this saved node. Check the original tutorial in this browser.');
  }

  const profile = {
    fiberKey: bytesToHex(crypto.getRandomValues(new Uint8Array(32))),
    ckbKey: bytesToHex(crypto.getRandomValues(new Uint8Array(32))),
    identifier: `${profileKey}-${crypto.randomUUID()}`,
  };
  window.localStorage.setItem(profileKey, JSON.stringify(profile));
  return {
    fiberKey: hexToBytes(profile.fiberKey),
    ckbKey: hexToBytes(profile.ckbKey),
    identifier: profile.identifier,
  };
}

export function ckbToHex(value: string) {
  const amount = value.trim();
  if (!/^\d+(\.\d{1,8})?$/.test(amount)) {
    throw new Error('Enter a valid CKB amount with at most 8 decimals.');
  }
  const [whole, fraction = ''] = amount.split('.');
  const shannons =
    BigInt(whole) * shannonsPerCkb + BigInt(fraction.padEnd(8, '0'));
  if (shannons <= 0n) throw new Error('Amount must be positive.');
  return `0x${shannons.toString(16)}` as `0x${string}`;
}

export function hexToCkb(value: string | bigint | null | undefined) {
  if (value === null || value === undefined) return '—';
  const shannons = typeof value === 'bigint' ? value : BigInt(value);
  const whole = shannons / shannonsPerCkb;
  const fraction = (shannons % shannonsPerCkb)
    .toString()
    .padStart(8, '0')
    .replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function shorten(value: string, head = 8, tail = 7) {
  if (!value) return '—';
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function samePubkey(left: string, right: string) {
  return left.replace(/^0x/i, '').toLowerCase() ===
    right.replace(/^0x/i, '').toLowerCase();
}

function normalizedChannelState(state: string) {
  return state.replace(/[^a-z0-9]/gi, '').toLowerCase();
}

export function isReusableChannel(channel: Channel) {
  const state = normalizedChannelState(channel.state.state_name);
  return (
    state !== 'closed' &&
    state !== 'shuttingdown' &&
    state !== 'stale' &&
    !state.includes('failed') &&
    !state.includes('aborted')
  );
}

export function findReusableChannel(channels: Channel[], pubkey: string) {
  const matches = channels.filter(
    (channel) =>
      samePubkey(channel.pubkey, pubkey) && isReusableChannel(channel),
  );
  return (
    matches.find((channel) =>
      normalizedChannelState(channel.state.state_name) === 'channelready',
    ) ?? matches[0]
  );
}

// #region query-balance
export async function queryCkbBalance(script: NodeInfoResult['default_funding_lock_script']) {
  const response = await fetch('https://testnet.ckbapp.dev/', {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'get_cells_capacity',
      params: [{ script, script_type: 'lock' }],
    }),
  });
  if (!response.ok) throw new Error('Unable to reach the Testnet indexer.');
  const payload = (await response.json()) as {
    result?: { capacity?: `0x${string}` };
    error?: { message?: string };
  };
  if (!payload.result?.capacity) {
    throw new Error(payload.error?.message ?? 'Unable to read the Testnet balance.');
  }
  return BigInt(payload.result.capacity);
}
// #endregion

export type RoutingNodeRuntime = ReturnType<typeof useFiberRoutingNode>;

// connectPeer can return before the WebSocket handshake shows up in listPeers.
async function waitForPeers(node: FiberBrowserNode, expected: PublicFiberPeer[]) {
  let { peers } = await node.listPeers();
  for (let attempt = 0; attempt < 10; attempt++) {
    if (expected.every(peer => peers.some(item => samePubkey(item.pubkey, peer.pubkey)))) break;
    await new Promise(resolve => window.setTimeout(resolve, 800));
    peers = (await node.listPeers()).peers;
  }
  return peers.map(peer => peer.pubkey);
}

export function useFiberRoutingNode(
  profileKey: string,
  transport?: {
    p2pListeningAddr: string;
    rpcListeningAddr: string;
  },
  udtWhitelist?: UdtWhitelistEntry[],
  { includeClosed = false } = {},
) {
  const nodeRef = useRef<FiberBrowserNode | null>(null);
  const nodeSessionRef = useRef<ReturnType<typeof createBrowserNodeSession> | null>(null);
  const [nodeState, setNodeState] = useState<BrowserNodeState>('idle');
  const [nodeInfo, setNodeInfo] = useState<NodeInfoResult | null>(null);
  const [address, setAddress] = useState('');
  const [balance, setBalance] = useState<bigint | null>(null);
  const [peers, setPeers] = useState<string[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [isolationReady, setIsolationReady] = useState<boolean | null>(null);

  const refreshChannels = useCallback(async () => {
    const node = nodeRef.current;
    if (!node) return;
    const { channels } = await node.listChannels(includeClosed ? { include_closed: true } : undefined);
    if (nodeRef.current === node) setChannels(channels);
  }, [includeClosed]);

  const refresh = useCallback(async () => {
    const node = nodeRef.current;
    if (!node) return;
    await Promise.all([
      refreshChannels(),
      node.listPeers().then(({ peers }) => {
        if (nodeRef.current === node) setPeers(peers.map((peer) => peer.pubkey));
      }),
      node.nodeInfo().then(async (info) => {
        if (nodeRef.current !== node) return;
        setNodeInfo(info);
        const capacity = await queryCkbBalance(info.default_funding_lock_script);
        if (nodeRef.current === node) setBalance(capacity);
      }),
    ]);
  }, [refreshChannels]);

  const start = useCallback(async () => {
    if (Boolean(nodeRef.current) || busy) return;
    setBusy('start');
    setError('');
    try {
      if (!window.crossOriginIsolated) {
        throw new Error('Cross-origin isolation is required. Reload this page once.');
      }
      const session = nodeSessionRef.current ??= createBrowserNodeSession();
      await session.start(profileKey, async (trackNode) => {
        const {
          FiberBrowserNode,
          RawKeyCredentialProvider,
          scriptToAddress,
        } = await import('@fiber-pay/sdk/browser');
        const profile = getOrCreateProfile(profileKey, includeClosed);
        const node = new FiberBrowserNode({
          wasmFactory: await createTestnetFiberFactory(),
          network: 'testnet',
          credential: new RawKeyCredentialProvider(
            profile.fiberKey,
            profile.ckbKey,
            profile.identifier,
          ),
          nodeConfig: { bootnodes: [], logLevel: 'info', ...transport, ...(udtWhitelist ? { udtWhitelist } : {}) },
        });
        node.on('stateChange', setNodeState);
        node.on('error', (nodeError) => setError(nodeError.message));
        trackNode(node);
        nodeRef.current = node;
        const info = await node.start();
        setNodeInfo(info);
        setAddress(scriptToAddress(info.default_funding_lock_script, 'testnet'));
        const [{ peers: initialPeers }, { channels: currentChannels }, currentBalance] =
          await Promise.all([
            node.listPeers(),
            node.listChannels(includeClosed ? { include_closed: true } : undefined),
            queryCkbBalance(info.default_funding_lock_script),
          ]);

        // Channel state survives a reload, but WebSocket peer connections do not.
        // Reconnect known public peers so a persisted CHANNEL_READY channel is
        // immediately usable for invoices and trampoline payments.
        const knownPeers = [bottlePeer, bracerPeer].filter((peer) =>
          currentChannels.some((channel) => samePubkey(channel.pubkey, peer.pubkey) &&
            normalizedChannelState(channel.state.state_name) !== 'closed'),
        );
        await Promise.allSettled(
          knownPeers
            .filter((peer) =>
              !initialPeers.some((connected) => samePubkey(connected.pubkey, peer.pubkey)),
            )
            .map((peer) => node.connectPeer({ address: peer.address, pubkey: peer.pubkey })),
        );
        setChannels(currentChannels);
        setBalance(currentBalance);
        setPeers(await waitForPeers(node, knownPeers));
      });
    } catch (startError) {
      setError(
        startError instanceof Error ? startError.message : 'Unable to start the node.',
      );
      if (!nodeRef.current?.isRunning) nodeRef.current = null;
    } finally {
      setBusy('');
    }
  }, [busy, profileKey, transport?.p2pListeningAddr, transport?.rpcListeningAddr, udtWhitelist, includeClosed]);

  const connect = useCallback(
    async (peer: PublicFiberPeer) => {
      const node = nodeRef.current;
      if (!node || busy) return false;
      if (peers.some((pubkey) => samePubkey(pubkey, peer.pubkey))) return true;
      setBusy(`connect:${peer.name}`);
      setError('');
      try {
        await node.connectPeer({
          address: peer.address,
          pubkey: peer.pubkey,
        });
        const nextPeers = await waitForPeers(node, [peer]);
        setPeers(nextPeers);
        if (!nextPeers.some(key => samePubkey(key, peer.pubkey))) {
          throw new Error(
            `${peer.name} did not appear in the connected peer list. Try again.`,
          );
        }
        return true;
      } catch (connectError) {
        setError(
          connectError instanceof Error
            ? connectError.message
            : `Unable to connect to ${peer.name}.`,
        );
        return false;
      } finally {
        setBusy('');
      }
    },
    [busy, peers],
  );

  const run = useCallback(
    async <T,>(label: string, action: (node: FiberBrowserNode) => Promise<T>) => {
      const node = nodeRef.current;
      if (!node || busy) return undefined;
      setBusy(label);
      setError('');
      try {
        return await action(node);
      } catch (actionError) {
        setError(
          actionError instanceof Error ? actionError.message : `Unable to ${label}.`,
        );
        return undefined;
      } finally {
        setBusy('');
      }
    },
    [busy],
  );

  useEffect(() => {
    const supported =
      window.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';

    if (!supported) {
      const reloadedPath = window.sessionStorage.getItem(isolationReloadKey);
      if (reloadedPath !== window.location.pathname) {
        window.sessionStorage.setItem(
          isolationReloadKey,
          window.location.pathname,
        );
        window.location.reload();
        return;
      }
    } else {
      window.sessionStorage.removeItem(isolationReloadKey);
    }

    setIsolationReady(supported);
    return () => {
      const session = nodeSessionRef.current;
      nodeSessionRef.current = null;
      nodeRef.current = null;
      void session?.stop().catch(() => { /* Keep the lease if shutdown fails. */ });
    };
  }, []);

  const nodeStarted = Boolean(nodeInfo) && busy !== 'start';
  useEffect(() => {
    if (!nodeStarted) return;
    let checking = false;
    const check = async () => {
      if (checking || document.visibilityState !== 'visible') return;
      checking = true;
      try {
        await refresh();
      } catch {
        // Keep the last successful snapshot; explicit actions surface errors.
      } finally {
        checking = false;
      }
    };
    const timer = window.setInterval(() => void check(), 5_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [nodeStarted, refresh]);

  return {
    nodeRef,
    nodeState,
    nodeInfo,
    address,
    balance,
    peers,
    channels,
    busy,
    error,
    setError,
    isolationReady,
    start,
    connect,
    refresh,
    refreshChannels,
    run,
  };
}
