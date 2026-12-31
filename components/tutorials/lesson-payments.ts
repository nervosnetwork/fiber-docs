import type { Channel, CkbInvoiceStatus, FiberBrowserNode, SendPaymentResult } from '@fiber-pay/sdk/browser';

const sampleIds = ['within-limits', 'over-route-a'] as const;
export type VerificationSampleId = typeof sampleIds[number];

type StorageArea = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Hex = `0x${string}`;
const hashPattern = /^0x[0-9a-f]{64}$/i;
const amountPattern = /^\d+(\.\d{1,8})?$/;

export type HoldRecord = {
  invoice: string;
  amount: string;
  hash: Hex;
  submitted: boolean;
  sample?: VerificationSampleId;
  cancelledWithoutKey?: boolean;
};

export function holdProgress(
  invoiceStatus: CkbInvoiceStatus | undefined,
  paymentStatus: SendPaymentResult['status'] | undefined,
  submitted = false,
) {
  const canDecide = invoiceStatus === 'Received';
  const settled = invoiceStatus === 'Paid';
  const cancelled = invoiceStatus === 'Cancelled';
  const expired = invoiceStatus === 'Expired';
  const finalized = settled || cancelled;
  const paymentHeld = canDecide || finalized;
  // After cancellation the payer reports Failed, but the hold ended as intended.
  const paymentFailed = paymentStatus === 'Failed' && !paymentHeld;
  // A submitted payment may have no RPC status yet, especially after a reload.
  const paymentStarted = submitted || paymentStatus !== undefined;
  const paymentInFlight = !finalized && !expired && (canDecide || (paymentStarted && !paymentFailed));
  const invoiceTone = settled || canDecide ? 'success' : cancelled || expired ? 'error' : 'pending';
  const payerTone = paymentStatus === 'Success' || (canDecide && paymentStatus === 'Inflight')
    ? 'success' : paymentStatus === 'Failed' ? 'error' : 'pending';
  return {
    canDecide, settled, cancelled, expired, finalized, paymentHeld, paymentFailed, paymentInFlight,
    invoiceTone, payerTone, readyToPay: invoiceStatus === 'Open' && !paymentStarted,
  };
}

export function holdPaymentUpdate(
  hash: Hex,
  payment: Pick<SendPaymentResult, 'payment_hash' | 'status' | 'fee' | 'failed_error'>,
) {
  if (payment.payment_hash.toLowerCase() !== hash.toLowerCase()) return;
  return {
    status: payment.status,
    fee: payment.status === 'Success' ? payment.fee : undefined,
    failure: payment.status === 'Failed' ? payment.failed_error?.trim() : undefined,
  };
}

export function readHold(storage: StorageArea, key: string): HoldRecord | null {
  const raw = storage.getItem(key);
  if (raw === null) return null;
  const value = JSON.parse(raw);
  if (!value || !hashPattern.test(value.hash) || typeof value.invoice !== 'string' || !value.invoice ||
      typeof value.amount !== 'string' || !amountPattern.test(value.amount) || !/[1-9]/.test(value.amount) ||
      typeof value.submitted !== 'boolean' ||
      (value.sample !== undefined && !sampleIds.includes(value.sample))) {
    throw Error('Invalid saved Hold Invoice.');
  }
  return value;
}

export function saveHold(storage: StorageArea, key: string, record: HoldRecord) {
  // Persist only the public invoice and decision context. Never serialize an SDK response.
  const { invoice, amount, hash, submitted, sample, cancelledWithoutKey } = record;
  storage.setItem(key, JSON.stringify({ invoice, amount, hash, submitted, sample, cancelledWithoutKey }));
}

export function toHex(bytes: Uint8Array): Hex {
  return `0x${Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')}`;
}

export async function readReleaseKey(tab: StorageArea, key: string, hash: Hex): Promise<Hex | ''> {
  const value = tab.getItem(key);
  if (!value || !hashPattern.test(value)) return '';
  const bytes = Uint8Array.from(value.slice(2).match(/../g)!, pair => parseInt(pair, 16));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return toHex(new Uint8Array(digest)) === hash ? value as Hex : '';
}

type DirectPayment = {
  tag: Hex;
  hash?: Hex;
  amount: string;
  before: Pick<Channel, 'channel_id' | 'local_balance' | 'remote_balance'>;
  status: SendPaymentResult['status'] | 'Unconfirmed';
  fee?: Hex;
  error?: string;
};

export function pendingTransfer(record: DirectPayment | null) {
  return Boolean(record && record.status !== 'Success' && record.status !== 'Failed');
}

// A restored channel can report a balance before Fiber can route a payment.
export async function previewInboundRoute(
  node: Pick<FiberBrowserNode, 'sendPayment'>,
  params: Parameters<typeof node.sendPayment>[0],
) {
  const preview = await node.sendPayment({ ...params, dry_run: true });
  if (preview.status === 'Failed') throw Error(preview.failed_error || 'Failed to build route');
}

// Keysend generates its hash inside the node. Tag the request so a reload before
// sendPayment returns can recover that specific payment from the node's history.
export function createDirectPayment(
  node: Pick<FiberBrowserNode, 'sendPayment' | 'getPayment' | 'listPayments'>,
  storage: StorageArea,
  key: string,
  onChange: (record: DirectPayment) => void,
) {
  const read = (): DirectPayment | null => {
    const raw = storage.getItem(key);
    if (raw === null) return null;
    const saved = JSON.parse(raw);
    if (!saved || !/^0x[0-9a-f]{32}$/.test(saved.tag) ||
        (saved.hash !== undefined && !hashPattern.test(saved.hash)) ||
        typeof saved.amount !== 'string' || !amountPattern.test(saved.amount) || !/[1-9]/.test(saved.amount) ||
        !['Unconfirmed', 'Created', 'Inflight', 'Success', 'Failed'].includes(saved.status) ||
        !saved.before?.channel_id || ![saved.before.local_balance, saved.before.remote_balance]
          .every(value => typeof value === 'string' && /^(0x[\da-f]+|\d+)$/i.test(value))) {
      throw Error('Invalid saved payment.');
    }
    return saved;
  };
  let record = read();
  let checking = false;
  let sending = false;
  let disposed = false;
  const save = (next: DirectPayment) => {
    storage.setItem(key, JSON.stringify(next));
    record = next;
    if (!disposed) onChange(next);
  };
  const update = (attempt: DirectPayment, payment: SendPaymentResult) => {
    const latest = read();
    if (latest?.tag !== attempt.tag || !pendingTransfer(latest)) return;
    save({ ...attempt, hash: payment.payment_hash, status: payment.status,
      fee: payment.status === 'Success' ? payment.fee : undefined, error: payment.failed_error });
  };
  return {
    current: () => record,
    dispose: () => { disposed = true; },
    async send(amount: string, channel: Channel, params: Parameters<typeof node.sendPayment>[0]) {
      if (disposed || sending || checking || pendingTransfer(read())) return;
      const { channel_id, local_balance, remote_balance } = channel;
      const attempt: DirectPayment = {
        amount, before: { channel_id, local_balance, remote_balance },
        tag: toHex(crypto.getRandomValues(new Uint8Array(16))), status: 'Unconfirmed',
      };
      save(attempt);
      sending = true;
      try {
        const result = await node.sendPayment({ ...params, custom_records: { '0x1': attempt.tag } });
        update(attempt, result);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (/Send payment error: Failed to build route/i.test(message) && read()?.tag === attempt.tag) {
          save({ ...attempt, status: 'Failed', error: message });
        } else {
          throw error;
        }
      } finally { sending = false; }
    },
    async check() {
      if (disposed || sending || checking || !record || !pendingTransfer(record)) return;
      const attempt = record;
      checking = true;
      try {
        const payment = attempt.hash
          ? await node.getPayment({ payment_hash: attempt.hash })
          : (await node.listPayments({ limit: '0x64' })).payments.find(
            item => (item.custom_records?.['0x1'] ?? item.custom_records?.['1']) === attempt.tag,
          );
        if (payment && !disposed) update(attempt, payment);
      } finally { checking = false; }
    },
  };
}
