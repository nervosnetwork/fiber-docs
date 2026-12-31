import type { Channel, NodeInfoResult } from '@fiber-pay/sdk/browser';

export const oneWayProfileKey = 'fiber-docs:unidirectional-channel-v1';

type FundingLock = NodeInfoResult['default_funding_lock_script'];
type ClosingTransaction = {
  tx_status: { status: string };
  transaction: { inputs: { previous_output: Outpoint }[]; outputs: { lock: FundingLock; capacity: string }[] } | null;
};

// A wallet balance change alone could be an unrelated deposit.
export function recoveredCapacity(tx: ClosingTransaction | null, lock: FundingLock) {
  if (tx?.tx_status.status !== 'committed' || !tx.transaction) return null;
  const outputs = tx.transaction.outputs.filter(output =>
    output.lock.code_hash === lock.code_hash &&
    output.lock.hash_type === lock.hash_type &&
    output.lock.args === lock.args,
  );
  if (!outputs.length) throw new Error('Check the closing transaction in the explorer. No output matches this funding address.');
  return outputs.reduce((sum, output) => sum + BigInt(output.capacity), 0n);
}

type Outpoint = { tx_hash: string; index: string };

async function queryTestnet<T>(method: string, params: unknown[], signal: AbortSignal): Promise<T> {
  const response = await fetch('https://testnet.ckbapp.dev/', {
    method: 'POST',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }),
  });
  if (!response.ok) throw new Error('Could not reach the Testnet node.');
  const payload = await response.json();
  if (payload.error) throw new Error('Could not read the closing transaction.');
  return payload.result;
}

// A restarted browser node may still report SHUTTING_DOWN after settlement.
// Look for the transaction spending this exact channel cell, never just a wallet deposit.
export async function findClosingHash(funding: Outpoint, signal: AbortSignal) {
  const tx = await queryTestnet<ClosingTransaction>('get_transaction', [funding.tx_hash], signal);
  const script = tx?.transaction?.outputs[Number(funding.index)]?.lock;
  if (!script) return;
  const history = await queryTestnet<{ objects: { io_type: string; tx_hash: string }[] }>(
    'get_transactions', [{ script, script_type: 'lock', script_search_mode: 'exact' }, 'desc', '0x10'], signal,
  );
  return history.objects.find(entry => entry.io_type === 'input')?.tx_hash;
}

export function spendsFundingOutput(tx: ClosingTransaction, funding: Outpoint) {
  return tx.transaction?.inputs.some(({ previous_output }) =>
    previous_output.tx_hash === funding.tx_hash && BigInt(previous_output.index) === BigInt(funding.index),
  );
}

export async function checkRecovery(hash: string, lock: FundingLock, funding: Outpoint | undefined, signal: AbortSignal) {
  const tx = await queryTestnet<ClosingTransaction | null>('get_transaction', [hash], signal);
  if (tx && funding && !spendsFundingOutput(tx, funding)) return null;
  return recoveredCapacity(tx, lock);
}

export function recoveryChannels(channels: Channel[], pubkey: string, oneWay: boolean) {
  const normalize = (key: string) => key.replace(/^0x/i, '').toLowerCase();
  return channels.filter(channel =>
    normalize(channel.pubkey) === normalize(pubkey) && !channel.funding_udt_type_script &&
    Boolean(channel.is_one_way) === oneWay && !/stale|failed|aborted/i.test(channel.state.state_name),
  ).sort((a, b) => {
    const closed = (channel: Channel) => Number(channel.state.state_name.toLowerCase() === 'closed');
    return closed(a) - closed(b) || Number(BigInt(b.created_at) - BigInt(a.created_at));
  });
}

export function hasPendingPayments(channel: Channel) {
  return Boolean(channel.pending_tlcs?.length) || BigInt(channel.offered_tlc_balance ?? 0) > 0n ||
    BigInt(channel.received_tlc_balance ?? 0) > 0n;
}

// WASM packs the 32-byte transaction hash and 4-byte output index together.
export function fundingOutpoint(outpoint: Channel['channel_outpoint'] | string | undefined): Outpoint | undefined {
  if (typeof outpoint !== 'string') return outpoint ?? undefined;
  if (!/^0x[0-9a-f]{72}$/i.test(outpoint)) return;
  const index = outpoint.slice(66).match(/../g)!.reverse().join('');
  return { tx_hash: outpoint.slice(0, 66), index: '0x' + index };
}

export function fundingTransactionHash(outpoint: Channel['channel_outpoint'] | string | undefined) {
  return fundingOutpoint(outpoint)?.tx_hash;
}
