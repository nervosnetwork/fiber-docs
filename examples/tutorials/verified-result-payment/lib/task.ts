export type AllocationResult = {
  routeA: number;
  routeB: number;
  routeC: number;
};

export type VerificationCheck = { label: string; passed: boolean };
export const job = {
  amount: 300,
  limits: { routeA: 120, routeB: 100, routeC: 80 },
} as const;

export const verificationSamples = [
  {
    id: 'within-limits',
    label: 'Proposal 1',
    result: { routeA: 120, routeB: 100, routeC: 80 },
  },
  {
    id: 'over-route-a',
    label: 'Proposal 2',
    result: { routeA: 150, routeB: 100, routeC: 50 },
  },
] as const;

export type VerificationSampleId = typeof verificationSamples[number]['id'];

export function selectVerificationSample(
  currentId: VerificationSampleId,
  requestedId: string,
): VerificationSampleId {
  return verificationSamples.some((sample) => sample.id === requestedId)
    ? requestedId as VerificationSampleId
    : currentId;
}

// Replace these checks with the conditions for your own service.
export function verifyResult(result: AllocationResult): VerificationCheck[] {
  const { routeA, routeB, routeC } = result;
  const withinLimit = (value: number, limit: number) =>
    Number.isSafeInteger(value) && value >= 0 && value <= limit;
  return [
    { label: 'Result has exactly the required JSON fields', passed: Object.keys(result).sort().join(',') === 'routeA,routeB,routeC' },
    { label: `Route A stays within ${job.limits.routeA} CKB`, passed: withinLimit(routeA, job.limits.routeA) },
    { label: `Route B stays within ${job.limits.routeB} CKB`, passed: withinLimit(routeB, job.limits.routeB) },
    { label: `Route C stays within ${job.limits.routeC} CKB`, passed: withinLimit(routeC, job.limits.routeC) },
    { label: `The allocations total exactly ${job.amount} CKB`, passed: routeA + routeB + routeC === job.amount },
  ];
}
