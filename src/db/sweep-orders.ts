// Safety net for missed expiry webhooks. Finds pending orders whose checkout window
// closed more than GRACE ago and asks Stripe what happened to each session: expired
// ones release their stock, any still open are expired, and completed ones are applied
// from the session retrieved here with the secret key (as trustworthy as a signed
// webhook event), so a paid order never stays pending because its webhook was missed.
// Safe to re-run; every write is a conditional transition.
// Run with `pnpm orders:sweep` (by hand or from a cron job).
// Product pages are cached for hours, so stock released here shows on them on the next
// catalogue revalidation; the cart and checkout always read live stock.

import "dotenv/config";
import Stripe from "stripe";
import { endCheckout } from "@/lib/checkout";
import { applyCheckoutSession, releaseOrder, stalePendingOrders } from "@/lib/orders";

const GRACE_MS = 15 * 60 * 1000;

async function main() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  const stripe = new Stripe(key, { apiVersion: "2026-11-18.endive" });

  const stale = await stalePendingOrders(new Date(Date.now() - GRACE_MS));
  console.log(`${stale.length} stale pending order(s)`);

  for (const order of stale) {
    let result: string;
    if (!order.stripeCheckoutSessionId) {
      result = (await releaseOrder(order.id, "canceled")) ? "canceled, stock released" : "unchanged";
    } else {
      const session = await stripe.checkout.sessions.retrieve(order.stripeCheckoutSessionId);
      if (session.status === "complete") {
        const applied = await applyCheckoutSession(session);
        result = `complete at Stripe (${session.payment_status}); applied: ${applied.outcome}, now ${applied.order?.status ?? "unmatched"}`;
      } else if (session.status === "expired") {
        result = (await releaseOrder(order.id, "expired")) ? "expired, stock released" : "unchanged";
      } else {
        result = (await endCheckout(stripe, order, "expired")) ? "expired now, stock released" : "unchanged";
      }
    }
    console.log(`  ${order.id}: ${result}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
