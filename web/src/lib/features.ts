// "Coming soon" switches. Set NEXT_PUBLIC_WHATSAPP_ENABLED=1 / NEXT_PUBLIC_GCAL_ENABLED=1 to turn on.
export const WHATSAPP_COMING_SOON = process.env.NEXT_PUBLIC_WHATSAPP_ENABLED !== "1";
export const GCAL_COMING_SOON = process.env.NEXT_PUBLIC_GCAL_ENABLED !== "1";
export const BILLING_LIVE = process.env.NEXT_PUBLIC_BILLING_LIVE === "true";
// Public plan prices are hidden behind a placeholder until final pricing is set.
// Set NEXT_PUBLIC_PRICING_PUBLISHED=1 to show the plans from lib/plans.ts again.
export const PRICING_PUBLISHED = process.env.NEXT_PUBLIC_PRICING_PUBLISHED === "1";
