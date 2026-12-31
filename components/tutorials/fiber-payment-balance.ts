import type { Channel, FiberBrowserNode } from '@fiber-pay/sdk/browser';

// A 0.10.1 payment may succeed before its final channel update is visible.
export async function waitForChannelBalance(
  node: Pick<FiberBrowserNode, 'listChannels'>,
  channelId: string,
  expectedMaximum: bigint,
  timeoutMs = 10_000,
): Promise<Channel | undefined> {
  const deadline = Date.now() + timeoutMs;
  do {
    const { channels } = await node.listChannels();
    const channel = channels.find((item) => item.channel_id === channelId);
    if (channel && BigInt(channel.local_balance) <= expectedMaximum) return channel;
    if (Date.now() >= deadline) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  } while (Date.now() <= deadline);
  return undefined;
}

type ChannelSnapshot = Pick<Channel, 'channel_id' | 'local_balance' | 'remote_balance'>;

export function matchesDirectTransfer(
  before: ChannelSnapshot | null,
  current: ChannelSnapshot | undefined,
  amount: bigint | undefined,
): boolean {
  if (!before || !current || before.channel_id !== current.channel_id || amount === undefined || amount <= 0n) return false;
  return BigInt(before.local_balance) - BigInt(current.local_balance) === amount &&
    BigInt(current.remote_balance) - BigInt(before.remote_balance) === amount;
}
