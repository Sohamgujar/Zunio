"use client";

import Audience from "./Audience";
import FaqAccordion from "./FaqAccordion";
import FeatureGrid from "./FeatureGrid";
import FinalCta from "./FinalCta";
import Hero from "./Hero";
import HowItWorks from "./HowItWorks";
import PricingSection from "./PricingSection";
import StickyCta from "./StickyCta";
import TrustSection from "./TrustSection";

export default function MarketingHome() {
  return (
    <main className="overflow-x-clip">
      <StickyCta />
      <Hero />
      <Audience />
      <HowItWorks />
      <FeatureGrid />
      <TrustSection />
      <PricingSection />
      <FaqAccordion />
      <FinalCta />
    </main>
  );
}
