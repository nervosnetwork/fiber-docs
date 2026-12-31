# Verified result payment starter

A customer puts a 1 CKB fee on hold. Your app checks a proposed split of 300 CKB across three simulated routes. Only the service fee and routing costs move on Testnet.

[Read the verified result tutorial](https://www.fiber.world/docs/build/verified-result-payment)

## Run locally

Use Node.js 22.18 or newer. Unzip the project, open the folder containing `package.json` and run

```sh
npm install
npm run dev
```

Open [localhost:3001](http://localhost:3001). Run one starter at a time on this port. The browser needs Web Locks and cross-origin isolation. Keep the headers in `next.config.mjs` if you move the demo to HTTPS.

## Try both outcomes

Start both nodes. For each new channel, copy the funding address into the linked faucet and request more than 500 Testnet CKB. Refresh the balances and open both channels. Wait for `CHANNEL_READY`. If Bottle B needs more balance to forward the payment, the app offers to transfer the difference.

Create the invoice, put 1 CKB on hold and wait for Solver C’s invoice to show `Received`. Select either proposal to see each check. The first passes. The second exceeds Route A’s limit, so the app offers to cancel the payment.

## Build your own demo

Start in `lib/task.ts`. Change the proposal labels, sample data and checks in `verifyResult`. Keep the two sample IDs so the app can restore your selection after a refresh. For example, a video conversion service could check the output format and dimensions before releasing the fee.

```ts
function verifyResult(file: { format: string; width: number; height: number }) {
  return [
    { label: 'MP4 file', passed: file.format === 'mp4' },
    { label: 'Full HD', passed: file.width === 1920 && file.height === 1080 },
  ];
}
```

Update the proposal display in `app/page.tsx` to show the file details. Keep `applyVerdict` to release the fee only when every check passes. In a real service, inspect the delivered file yourself.

The two node cards and invoice exchange live in `lib/demo.tsx`. The Fiber calls live in `lib/use-held-payment.ts`. This sample runs both roles in one browser. Keep it on Testnet while you experiment.

## Resume a payment

Keep the tab open until you finish. If you refresh, start both saved nodes again on the same origin. The app checks the existing payment automatically. The release key lives in this tab’s session storage. If the key is gone, you can still cancel a held payment.

Choose **Start another payment** after settlement or cancellation to try the other outcome. Avoid clearing browser storage while you have funded channels.

## Check your changes

Update `payment.test.mjs` with passing and failing examples for your new rules. These checks run without Testnet funds.

```sh
npm run typecheck
npm test
npm run build
```
