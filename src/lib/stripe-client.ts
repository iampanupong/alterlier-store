import Stripe from "stripe";

// Shared by the app (src/lib/stripe.ts, server-only) and scripts like the order sweep,
// so the API version is pinned in one place.
export const STRIPE_API_VERSION = "2026-11-18.endive";

export function createStripe(key: string): Stripe {
  return new Stripe(key, { apiVersion: STRIPE_API_VERSION });
}
