export type TutorialLevel = 'Beginner' | 'Intermediate' | 'Hard';
export type TutorialMode = 'Simulation' | 'Testnet';

export type Tutorial = {
  id: string;
  level: TutorialLevel;
  mode: TutorialMode;
  duration: string;
  title: string;
  shortTitle: string;
  description: string;
  tags: string[];
  href: string;
};

export const conceptTutorials: Tutorial[] = [
  {
    id: 'directional-liquidity',
    level: 'Beginner',
    mode: 'Simulation',
    duration: '~5 min',
    title: 'Explore Directional Channel Liquidity',
    shortTitle: 'Explore directional liquidity',
    description:
      'Move balance across a channel, switch perspectives, and predict whether a payment can flow.',
    tags: ['Liquidity', 'Channels', 'Simulation'],
    href: '/docs/concept/liquidity/directional-liquidity',
  },
  {
    id: 'route-liquidity',
    level: 'Intermediate',
    mode: 'Simulation',
    duration: '~10 min',
    title: 'Find a Route\'s Liquidity Bottleneck',
    shortTitle: 'Find a route bottleneck',
    description:
      'Compare single-path and multi-path payments, inspect fees, and diagnose the limiting hop.',
    tags: ['Routing', 'MPP', 'Fees'],
    href: '/docs/concept/liquidity/route-liquidity',
  },
  {
    id: 'rebalance-liquidity',
    level: 'Hard',
    mode: 'Simulation',
    duration: '~12 min',
    title: 'Rebalance a Fiber Routing Node',
    shortTitle: 'Rebalance a routing node',
    description:
      'Preview a circular payment, move local balance between channels, and account for routing fees.',
    tags: ['Rebalancing', 'Operators', 'Dry run'],
    href: '/docs/concept/liquidity/rebalance-liquidity',
  },
];

export const liveTutorials: Tutorial[] = [
  {
    id: 'connect-wasm-node',
    level: 'Beginner',
    mode: 'Testnet',
    duration: '~10 min',
    title: 'Connect to Fiber with a WASM Node',
    shortTitle: 'Connect a WASM node',
    description:
      'Start a browser-based Fiber node, create a Testnet identity, and connect to a public peer.',
    tags: ['Browser node', 'Peer connection', 'WSS'],
    href: '/docs/build/connect-wasm-node',
  },
  {
    id: 'open-channel-payment',
    level: 'Intermediate',
    mode: 'Testnet',
    duration: '~15 min',
    title: 'Open a Fiber Channel and Send a Payment',
    shortTitle: 'Open a channel and send a payment',
    description:
      'Fund a Testnet channel and send your first off-chain payment through the Fiber network.',
    tags: ['Channel funding', 'Keysend'],
    href: '/docs/build/open-channel-payment',
  },
  {
    id: 'cwbtc-payment',
    level: 'Intermediate',
    mode: 'Testnet',
    duration: '~25 min',
    title: 'Pay with cWBTC over Fiber',
    shortTitle: 'Pay with cWBTC',
    description:
      'Open a token channel and send cWBTC, a stand-in for wrapped Bitcoin on CKB Testnet.',
    tags: ['UDT funding', 'Token liquidity', 'Testnet token payment'],
    href: '/docs/build/cwbtc-payment',
  },
  {
    id: 'unidirectional-channel',
    level: 'Intermediate',
    mode: 'Testnet',
    duration: '~20 min',
    title: 'Open a Unidirectional Fiber Channel',
    shortTitle: 'Open a unidirectional channel',
    description:
      'Open a private one-way channel, inspect the payer and acceptor roles, and send a forward payment.',
    tags: ['Private channel', 'One-way payments', 'Channel roles'],
    href: '/docs/build/unidirectional-channel',
  },
  {
    id: 'close-channel',
    level: 'Intermediate',
    mode: 'Testnet',
    duration: '~20 min',
    title: 'Close a Fiber Channel and Recover Funds',
    shortTitle: 'Close a channel and recover funds',
    description:
      'Cooperatively close a channel and follow its final balance back on-chain.',
    tags: ['Channel restore', 'Cooperative close', 'On-chain recovery'],
    href: '/docs/build/close-channel',
  },
  {
    id: 'multi-hop-invoice',
    level: 'Hard',
    mode: 'Testnet',
    duration: '~25 min',
    title: 'Send a Multi-Hop Invoice Payment',
    shortTitle: 'Send a multi-hop invoice payment',
    description:
      'Create an invoice on a receiver node and pay it through one public Fiber intermediary.',
    tags: ['Invoice creation', 'Multi-hop routing', 'Route liquidity'],
    href: '/docs/build/multi-hop-invoice',
  },
  {
    id: 'hold-invoice',
    level: 'Hard',
    mode: 'Testnet',
    duration: '~20 min',
    title: 'Build a Conditional Payment with a Hold Invoice',
    shortTitle: 'Build a Hold Invoice payment',
    description:
      'Put a train fare on hold, then collect it if the seat is available or cancel the payment if it’s sold out.',
    tags: ['Hold invoice', 'Manual settlement'],
    href: '/docs/build/hold-invoice',
  },
  {
    id: 'encrypted-data-payment',
    level: 'Hard',
    mode: 'Testnet',
    duration: '~30 min',
    title: 'Unlock Encrypted Data with a Fiber Payment',
    shortTitle: 'Unlock encrypted data with a payment',
    description:
      'Encrypt a result in one browser node, pay its Invoice from another, and decrypt with the revealed preimage.',
    tags: ['Payment preimage', 'AES-GCM', 'Data decryption'],
    href: '/docs/build/encrypted-data-payment',
  },
  {
    id: 'verified-result-payment',
    level: 'Hard',
    mode: 'Testnet',
    duration: '~25 min',
    title: 'Pay for a Verified Result',
    shortTitle: 'Pay for a verified result',
    description:
      'Put a service fee on hold and release it only if the proposed payment fits within each route’s limit.',
    tags: ['Result verification', 'Conditional release'],
    href: '/docs/build/verified-result-payment',
  },
];
