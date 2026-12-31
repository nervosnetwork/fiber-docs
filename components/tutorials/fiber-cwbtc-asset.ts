import type { Script, UdtWhitelistEntry } from '@fiber-pay/sdk/browser';

// #region asset
// Public token reference: https://faucet-cwbtc.ckb.dev/guide.html
export const cwbtcTypeScript: Script = {
  code_hash: '0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb',
  hash_type: 'type',
  args: '0x9a1086531ed6dc69e0bd44cef5278e03faf3015b31aff60b08fb87663ce8507100000000',
};

export const cwbtcWhitelist: UdtWhitelistEntry[] = [{
  name: 'cWBTC',
  // Fiber whitelist args are regexes; SDK 0.3.1 reuses Script's hex-only type.
  script: { ...cwbtcTypeScript, args: `^${cwbtcTypeScript.args}$` as Script['args'] },
  cellDeps: [{ cellDep: {
    outPoint: {
      txHash: '0xbf6fb538763efec2a70a6a3dcb7242787087e1030c4e7d86585bc63a9d337f5f',
      index: '0x0',
    },
    depType: 'code',
  } }],
  autoAcceptAmount: '1000000000',
}];
// #endregion

export function isCwbtcType(script: Script | null | undefined) {
  return Boolean(script
    && script.code_hash === cwbtcTypeScript.code_hash
    && script.hash_type === cwbtcTypeScript.hash_type
    && script.args === cwbtcTypeScript.args);
}

export const cwbtcUnit = 100_000_000n;
export const cwbtcReserveCkb = 185n;

export function cwbtcToHex(value: string): `0x${string}` {
  if (!/^\d+(\.\d{1,8})?$/.test(value.trim())) {
    throw new Error('Enter a positive cWBTC amount with at most 8 decimals.');
  }
  const [whole, fraction = ''] = value.trim().split('.');
  const amount = BigInt(whole) * cwbtcUnit + BigInt(fraction.padEnd(8, '0'));
  if (amount <= 0n || amount > (1n << 128n) - 1n) {
    throw new Error('The cWBTC amount must fit a positive 128-bit token quantity.');
  }
  return `0x${amount.toString(16)}`;
}

export function formatCwbtc(value: bigint | null | undefined) {
  if (value === null || value === undefined) return '—';
  const fraction = (value % cwbtcUnit).toString().padStart(8, '0').replace(/0+$/, '');
  return `${value / cwbtcUnit}${fraction ? `.${fraction}` : ''}`;
}

// #region query-cwbtc
export async function queryCwbtcBalance(lock: Script): Promise<bigint> {
  let cursor: string | undefined;
  let balance = 0n;
  for (;;) {
    const response = await fetch('https://testnet.ckbapp.dev/', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'get_cells',
        params: [{ script: lock, script_type: 'lock', script_search_mode: 'exact', filter: { script: cwbtcTypeScript } }, 'asc', '0x64', ...(cursor ? [cursor] : [])],
      }),
    });
    if (!response.ok) throw new Error('Unable to reach the Testnet cWBTC indexer.');
    const payload = await response.json() as {
      result?: { objects: Array<{ output_data: string }>; last_cursor: string };
      error?: { message?: string };
    };
    if (!payload.result?.objects) throw new Error(payload.error?.message ?? 'Unable to query cWBTC balance.');
    for (const cell of payload.result.objects) {
      if (!/^0x[\da-f]{32}/i.test(cell.output_data)) throw new Error('Invalid cWBTC cell amount.');
      const bytes = cell.output_data.slice(2, 34).match(/../g)!;
      balance += BigInt(`0x${bytes.reverse().join('')}`);
    }
    if (payload.result.objects.length < 100) return balance;
    if (!payload.result.last_cursor || payload.result.last_cursor === cursor) throw new Error('Unable to advance the cWBTC indexer cursor.');
    cursor = payload.result.last_cursor;
  }
}
// #endregion
