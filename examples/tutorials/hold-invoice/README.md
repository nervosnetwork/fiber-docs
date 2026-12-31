# Hold Invoice starter

A passenger puts a train fare on hold. The ticket seller collects it if a seat is available or cancels the payment when the train is full. Both nodes run in your browser.

[Read the Hold Invoice tutorial](https://www.fiber.world/docs/build/hold-invoice)

## Run locally

Use Node.js 22.18 or newer. Unzip the project, open the folder containing `package.json` and run

```sh
npm install
npm run dev
```

Open [localhost:3001](http://localhost:3001). Run one starter at a time on this port. The browser needs Web Locks and cross-origin isolation. Keep the headers in `next.config.mjs` if you move the demo to HTTPS.

## Try both outcomes

Start both nodes. For each new channel, copy the funding address into the linked faucet and request more than 500 Testnet CKB. Refresh the balances and open both channels. Wait for `CHANNEL_READY`. If Bottle B needs more balance to forward the payment, the app offers to transfer the difference.

Enter a fare and create the invoice. The passenger gets it automatically. Put the fare on hold and wait for the seller’s invoice to show `Received`. Choose **Seat available** to collect the fare or **Sold out** to cancel it.

## Build your own demo

Start in `lib/booking.ts`. Replace the sample seat counts and `canIssueTicket` with the condition for your service. For example, a shop could collect the payment only after reserving the requested quantity.

```ts
function canFulfillOrder(reserved: number, requested: number) {
  return requested > 0 && reserved >= requested;
}
```

In `app/page.tsx`, update the labels and call `payment.decide(canFulfillOrder(reserved, requested))` in place of the seat check. Use a trusted inventory response for a real order.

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
