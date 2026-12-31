# Close a Fiber channel

Build a browser wallet that closes a Testnet CKB channel with Bottle and shows how much CKB came back. The app supports both one-way and two-way channels.

[Read the Close a Fiber Channel tutorial](https://www.fiber.world/docs/build/close-channel)

## Run locally

Use Node.js 22.18 or newer and a browser with Web Locks support. Open the extracted folder containing `package.json` and run

```sh
npm install
npm run dev
```

Open [localhost:3000](http://localhost:3000). Keep the isolation headers in `next.config.mjs` so Fiber can run in the browser.

## Reuse a channel

If you used the Open Channel and Send a Payment or Unidirectional Channel starter, close its tab and stop its server. Start this project in the same browser profile and use the same protocol, hostname and port. For example, if you used port 3001, run `npm run dev -- -p 3001`. Select the saved node and choose **Restore node**.

A local app can’t read channels opened on fiber.world. To close one of those channels, return to the linked tutorial in the original browser. Keep your saved browser data until you finish. The starter stores keys locally for Testnet use only.

## Try a new channel

1. Select a new node and choose **Start node**. Copy the funding address into the linked faucet and request more than 500 Testnet CKB to cover funding and fees.
2. Open a 500 CKB channel and wait for it to become ready. This can take a few minutes.
3. Review the channel ID, spendable balance and funding address. Wait for any pending payments to finish. Choose **Close channel**, then **Confirm close** only when you are finished using the channel.
4. Leave the node running while Bottle and your node sign the transaction. If you reload, restore the same node and select the same channel. Reconnect to Bottle if prompted.

The app verifies the payout from the closing transaction. Your unused reserve comes back along with the remaining balance, minus fees. The wallet total can also include unrelated deposits.

## Build your own channel manager

Start with the controls in `app/page.tsx`. For example, add a history view that groups closed channels by funding address. The node choices live in `lib/profiles.ts`. The close flow in `lib/use-channel-close.ts` rechecks the selected channel before requesting a cooperative shutdown. The checks in `lib/channel-recovery.ts` identify the funding output and count only the confirmed payout to your address.

Run `npm test` for the offline checks, `npm run typecheck` for TypeScript and `npm run build` for a production build.
