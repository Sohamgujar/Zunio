import { PRICING_PUBLISHED } from "@/lib/features";
import PricingPlaceholder from "./PricingPlaceholder";
import PricingPreview from "./PricingPreview";

export default function PricingSection() {
  return (
    <section id="pricing" className="scroll-mt-24 mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
      {PRICING_PUBLISHED ? <PricingPreview /> : <PricingPlaceholder />}
    </section>
  );
}
