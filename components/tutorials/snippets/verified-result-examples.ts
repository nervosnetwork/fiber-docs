import type { FiberBrowserNode } from '@fiber-pay/sdk/browser';
import { ckbToHex } from '../fiber-routing-runtime';

function toHex(bytes: Uint8Array) {
  return `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}` as `0x${string}`;
}

// #region contract
export type AllocationResult = {
  routeA: number;
  routeB: number;
  routeC: number;
};

export const job = {
  amount: 300,
  limits: { routeA: 120, routeB: 100, routeC: 80 },
};

export function verifyResult(result: AllocationResult) {
  return [
    { label: 'Exact result shape', passed: Object.keys(result).sort().join(',') === 'routeA,routeB,routeC' },
    { label: 'Route A within 120', passed: result.routeA <= job.limits.routeA },
    { label: 'Route B within 100', passed: result.routeB <= job.limits.routeB },
    { label: 'Route C within 80', passed: result.routeC <= job.limits.routeC },
    { label: 'Total equals 300', passed: result.routeA + result.routeB + result.routeC === job.amount },
  ];
}
// #endregion

// #region hold
export async function createVerifierLock() {
  // Keep K outside the Invoice; publish only SHA256(K).
  const preimage = crypto.getRandomValues(new Uint8Array(32));
  const digest = await crypto.subtle.digest('SHA-256', preimage);
  return { preimage: toHex(preimage), paymentHash: toHex(new Uint8Array(digest)) };
}

export async function createResultInvoice(
  solver: FiberBrowserNode,
  paymentHash: `0x${string}`,
) {
  return solver.newInvoice({
    amount: ckbToHex('1'),
    currency: 'Fibt',
    payment_hash: paymentHash,
    hash_algorithm: 'sha256',
    allow_trampoline_routing: true,
    description: 'Verified route allocation',
    expiry: '0xe10',
  });
}
// #endregion

// #region decide
export async function completeFromVerdict(
  solver: FiberBrowserNode,
  paymentHash: `0x${string}`,
  preimage: `0x${string}`,
  result: AllocationResult,
) {
  const passed = verifyResult(result).every((check) => check.passed);
  if (passed) {
    await solver.settleInvoice({ payment_hash: paymentHash, payment_preimage: preimage });
    return solver.waitForInvoiceStatus(paymentHash, 'Paid', { timeout: 30_000, interval: 500 });
  }
  return solver.cancelInvoice({ payment_hash: paymentHash });
}
// #endregion
