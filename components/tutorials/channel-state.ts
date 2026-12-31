import type { Channel } from '@fiber-pay/sdk/browser';

export type ChannelProgressStage =
  | 'idle'
  | 'connecting'
  | 'submitting'
  | 'confirming'
  | 'ready'
  | 'closing'
  | 'closed'
  | 'error';

export function normalizedChannelState(state: string) {
  return state.replace(/[^a-z0-9]/gi, '').toLowerCase();
}

export function isChannelReady(channel: Channel | undefined) {
  return Boolean(
    channel && normalizedChannelState(channel.state.state_name) === 'channelready',
  );
}

export function progressFromChannelState(
  channel: Channel | undefined,
): ChannelProgressStage {
  if (!channel) return 'idle';
  const state = normalizedChannelState(channel.state.state_name);
  if (state === 'channelready') return 'ready';
  if (state === 'shuttingdown') return 'closing';
  if (state === 'closed') return 'closed';
  if (state === 'stale') return 'error';
  if (state.includes('failed') || state.includes('aborted')) return 'error';
  if (state === 'awaitingchannelready') return 'confirming';
  return 'submitting';
}
