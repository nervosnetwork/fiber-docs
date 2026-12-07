# cWBTC payment on Fiber Testnet

Use Node.js 20.9 or newer, then run `npm install` and `npm run dev`. Open http://localhost:3000.

The browser runs Fiber JS 0.10.1 with SDK 0.3.1. Keep the dependency override and `fiber-testnet-runtime.ts`, which corrects the SDK's obsolete Testnet CKB Auth dependency. `cwbtc.ts` supplies the cWBTC whitelist, exact type-script match, cell dependency, and 8-decimal amount conversion.

Start the node, then fund its displayed public Testnet address at https://faucet.nervos.org/ and https://faucet-cwbtc.ckb.dev/. The cWBTC faucet sends 100 tokens directly to the address. A standard V2 cWBTC channel reserves 185 CKB per side; 500 Testnet CKB is a practical starting balance for reserves, change cells, and transaction fees.

Open a 10 cWBTC channel with Bottle, wait for ChannelReady, and send 1 cWBTC. Check the terminal payment status and the channel balance. If submission or confirmation is uncertain, use Check payment status before attempting another payment.

cWBTC is a UDT for experiments on Testnet. Stablecoin experiments are currently recommended on Testnet only.

Keep one active browser tab for a saved identity. Profiles and channel state persist in this browser origin; retain the same hostname and port to restore them. Tutorial keys are stored locally for testing. The node session stops when this page is closed.
