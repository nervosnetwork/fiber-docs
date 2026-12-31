import fs from 'node:fs';
import path from 'node:path';
import type { RoutingCodeFile } from '@/components/tutorials/routing-tutorial-frame';

export type SnippetSource = {
  starter: { path: string; symbol: string };
  id: string;
  label: string;
  filePath: string;
  language?: string;
  region?: string;
};

function dedent(source: string): string {
  const lines = source.replace(/^\n+|\n+$/g, '').split('\n');
  const indents = lines
    .filter((line) => line.trim().length > 0)
    .map((line) => line.match(/^(\s*)/)?.[1].length ?? 0);
  const minIndent = indents.length > 0 ? Math.min(...indents) : 0;
  return lines.map((line) => line.slice(minIndent)).join('\n');
}

function extractRegion(content: string, region: string, filePath: string): string {
  const lines = content.split('\n');
  const startPattern = new RegExp(`^\\s*//\\s*#region\\s+${region}\\s*$`);
  const endPattern = /^\s*\/\/\s*#endregion\b/;

  const startIndex = lines.findIndex((line) => startPattern.test(line));
  if (startIndex === -1) {
    throw new Error(`Snippet region "${region}" not found in ${filePath}.`);
  }

  let depth = 1;
  const collected: string[] = [];
  for (let i = startIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*\/\/\s*#region\b/.test(line)) {
      depth += 1;
      continue;
    }
    if (endPattern.test(line)) {
      depth -= 1;
      if (depth === 0) return dedent(collected.join('\n'));
      continue;
    }
    collected.push(line);
  }

  throw new Error(`Snippet region "${region}" in ${filePath} is missing // #endregion.`);
}

export function loadTutorialSnippets(sources: SnippetSource[]): RoutingCodeFile[] {
  return sources.map(({ id, label, starter, filePath, language = 'typescript', region }) => {
    const absolutePath = path.join(process.cwd(), filePath);
    const content = fs.readFileSync(absolutePath, 'utf8');
    const code = region ? extractRegion(content, region, filePath) : content.trim();
    return { id, label, starter, language, code };
  });
}

export function getMultiHopSnippets(): RoutingCodeFile[] {
  return loadTutorialSnippets([
    {
      id: 'nodes',
      label: 'Browser nodes',
      starter: { path: 'components/tutorials/fiber-routing-runtime.ts', symbol: 'useFiberRoutingNode' },
      filePath: 'components/tutorials/snippets/multi-hop-examples.ts',
      region: 'nodes',
    },
    {
      id: 'balance',
      label: 'On-chain balance',
      starter: { path: 'components/tutorials/fiber-routing-runtime.ts', symbol: 'queryCkbBalance' },
      filePath: 'components/tutorials/fiber-routing-runtime.ts',
      region: 'query-balance',
    },
    {
      id: 'channels',
      label: 'Open a channel',
      starter: { path: 'components/tutorials/fiber-multi-hop-invoice.tsx', symbol: 'openChannel' },
      filePath: 'components/tutorials/snippets/multi-hop-examples.ts',
      region: 'channels',
    },
    {
      id: 'liquidity',
      label: 'Available liquidity',
      starter: { path: 'components/tutorials/multi-hop-progress.ts', symbol: 'maximumInvoiceAmount' },
      filePath: 'components/tutorials/multi-hop-progress.ts',
      region: 'route-liquidity',
    },
    {
      id: 'invoice',
      label: 'Create an invoice',
      starter: { path: 'components/tutorials/fiber-multi-hop-invoice.tsx', symbol: 'createInvoice' },
      filePath: 'components/tutorials/snippets/multi-hop-examples.ts',
      region: 'invoice',
    },
    {
      id: 'route',
      label: 'Send payment',
      starter: { path: 'components/tutorials/multi-hop-payment.ts', symbol: 'createForwardPayment' },
      filePath: 'components/tutorials/multi-hop-payment.ts',
      region: 'send-payment',
    },
    {
      id: 'status',
      label: 'Confirm payment',
      starter: { path: 'components/tutorials/multi-hop-progress.ts', symbol: 'multiHopPaymentOutcome' },
      filePath: 'components/tutorials/multi-hop-progress.ts',
      region: 'payment-outcome',
    },
  ]);
}

export function getHoldInvoiceSnippets(): RoutingCodeFile[] {
  return loadTutorialSnippets([
    {
      id: 'nodes',
      label: 'Browser nodes',
      starter: { path: 'lib/fiber-routing-runtime.ts', symbol: 'useFiberRoutingNode' },
      filePath: 'components/tutorials/snippets/multi-hop-examples.ts',
      region: 'nodes',
    },
    {
      id: 'balance',
      label: 'On-chain balance',
      starter: { path: 'lib/fiber-routing-runtime.ts', symbol: 'queryCkbBalance' },
      filePath: 'components/tutorials/fiber-routing-runtime.ts',
      region: 'query-balance',
    },
    {
      id: 'channels',
      label: 'Open a channel',
      starter: { path: 'lib/demo.tsx', symbol: 'openChannel' },
      filePath: 'components/tutorials/snippets/multi-hop-examples.ts',
      region: 'channels',
    },
    {
      id: 'inbound',
      label: 'Inbound liquidity',
      starter: { path: 'lib/demo.tsx', symbol: 'prepareInbound' },
      filePath: 'components/tutorials/snippets/hold-invoice-examples.ts',
      region: 'inbound',
    },
    {
      id: 'hold',
      label: 'Create a hold',
      starter: { path: 'lib/use-held-payment.ts', symbol: 'create' },
      filePath: 'components/tutorials/snippets/hold-invoice-examples.ts',
      region: 'hold',
    },
    {
      id: 'payment',
      label: 'Submit payment',
      starter: { path: 'lib/use-held-payment.ts', symbol: 'submit' },
      filePath: 'components/tutorials/snippets/hold-invoice-examples.ts',
      region: 'payment',
    },
    {
      id: 'decide',
      label: 'Settle or cancel',
      starter: { path: 'lib/use-held-payment.ts', symbol: 'decide' },
      filePath: 'components/tutorials/snippets/hold-invoice-examples.ts',
      region: 'decide',
    },
  ]);
}

export function getVerifiedResultSnippets(): RoutingCodeFile[] {
  return loadTutorialSnippets([
    {
      id: 'nodes',
      label: 'Browser nodes',
      starter: { path: 'lib/fiber-routing-runtime.ts', symbol: 'useFiberRoutingNode' },
      filePath: 'components/tutorials/snippets/multi-hop-examples.ts',
      region: 'nodes',
    },
    {
      id: 'balance',
      label: 'On-chain balance',
      starter: { path: 'lib/fiber-routing-runtime.ts', symbol: 'queryCkbBalance' },
      filePath: 'components/tutorials/fiber-routing-runtime.ts',
      region: 'query-balance',
    },
    {
      id: 'channels',
      label: 'Open a channel',
      starter: { path: 'lib/demo.tsx', symbol: 'openChannel' },
      filePath: 'components/tutorials/snippets/multi-hop-examples.ts',
      region: 'channels',
    },
    {
      id: 'contract',
      label: 'Verification rules',
      starter: { path: 'lib/task.ts', symbol: 'verifyResult' },
      filePath: 'components/tutorials/snippets/verified-result-examples.ts',
      region: 'contract',
    },
    {
      id: 'hold',
      label: 'Create a hold',
      starter: { path: 'lib/use-held-payment.ts', symbol: 'create' },
      filePath: 'components/tutorials/snippets/verified-result-examples.ts',
      region: 'hold',
    },
    {
      id: 'payment',
      label: 'Submit payment',
      starter: { path: 'lib/use-held-payment.ts', symbol: 'submit' },
      filePath: 'components/tutorials/snippets/hold-invoice-examples.ts',
      region: 'payment',
    },
    {
      id: 'decide',
      label: 'Apply the verdict',
      starter: { path: 'app/page.tsx', symbol: 'applyVerdict' },
      filePath: 'components/tutorials/snippets/verified-result-examples.ts',
      region: 'decide',
    },
  ]);
}

export function getCwbtcSnippets(): RoutingCodeFile[] {
  return loadTutorialSnippets([
    {
      id: 'asset',
      label: 'Token',
      starter: { path: 'lib/cwbtc.ts', symbol: 'cwbtcWhitelist' },
      filePath: 'components/tutorials/fiber-cwbtc-asset.ts',
      region: 'asset',
    },
    {
      id: 'balance',
      label: 'Balance',
      starter: { path: 'lib/cwbtc.ts', symbol: 'queryCwbtcBalance' },
      filePath: 'components/tutorials/fiber-cwbtc-asset.ts',
      region: 'query-cwbtc',
    },
    {
      id: 'channel',
      label: 'Channel',
      starter: { path: 'lib/payment.ts', symbol: 'ensureCwbtcChannel' },
      filePath: 'components/tutorials/snippets/cwbtc-examples.ts',
      region: 'channel',
    },
    {
      id: 'payment',
      label: 'Payment',
      starter: { path: 'lib/payment.ts', symbol: 'sendCwbtc' },
      filePath: 'components/tutorials/snippets/cwbtc-examples.ts',
      region: 'payment',
    },
  ]);
}
