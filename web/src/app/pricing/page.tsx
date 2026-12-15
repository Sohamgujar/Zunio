import type { Metadata } from "next";
import PricingPlaceholder from "@/components/home/marketing/PricingPlaceholder";
import { PricingContent } from "@/components/PricingContent";
import { TrustPage } from "@/components/TrustPage";
import { PRICING_PUBLISHED } from "@/lib/features";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `Pricing · ${SITE.productName}` };

export default function PricingPage() {
  return (
    <TrustPage
      title="Pricing"
      eyebrow="Plans"
      maxWidthClass="max-w-6xl"
      showLastUpdated={false}
      intro={
        PRICING_PUBLISHED ? (
          <p>
            Simple monthly plans, priced by how many AI replies your business needs. India: start
            with a ₹1 trial for 7 days via UPI AutoPay. Outside India: a 7-day trial, billed in USD.
          </p>
        ) : (
          <p>
            Simple monthly plans, priced by how many AI replies your business needs. Every plan starts
            with a 7-day trial, and you can cancel any time.
          </p>
        )
      }
    >
      {PRICING_PUBLISHED ? <PricingContent /> : <PricingPlaceholder showHeader={false} />}
    </TrustPage>
  );
}
