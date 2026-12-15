import type { Metadata } from "next";
import Link from "next/link";
import { ContactCard, TrustPage, TrustSection } from "@/components/TrustPage";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `User Data Deletion · ${SITE.productName}` };

const SECTIONS = ["How to request deletion", "What is deleted", "Processing time & confirmation", "Contact"];

const linkCls = "font-medium text-[#1B4332] underline underline-offset-4";

export default function DataDeletionPage() {
  return (
    <TrustPage
      title="User Data Deletion"
      current="/data-deletion"
      toc={SECTIONS}
      intro={
        <p>
          {SITE.productName} (operated by {SITE.legalName}) respects your right to control and delete
          your personal data. This page explains how customers who chatted with a business on
          WhatsApp or web chat, and business account owners, can have their data deleted.
        </p>
      }
    >
      <TrustSection heading="How to request deletion">
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Email{" "}
            <a href={`mailto:${SITE.supportEmail}?subject=${encodeURIComponent("Data Deletion Request")}`} className={linkCls}>
              {SITE.supportEmail}
            </a>{" "}
            with the subject &quot;Data Deletion Request&quot;.
          </li>
          <li>
            Tell us who you are. <strong>Customers:</strong> the WhatsApp or mobile number you used
            (with country code, for example +91) and the name of the business you messaged.{" "}
            <strong>Business owners:</strong> your registered account email.
          </li>
        </ol>
        <p>
          Business owners can also delete uploaded rate cards and documents from their dashboard at
          any time. Customers can also contact the
          business they interacted with directly.
        </p>
      </TrustSection>

      <TrustSection heading="What is deleted">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Customers:</strong> chat and WhatsApp message history, your name, mobile or
            WhatsApp number, and related appointment records.
          </li>
          <li>
            <strong>Businesses:</strong> business profile, uploaded rate cards and documents, lead and
            message logs, and any encrypted WhatsApp or Google Calendar access tokens.
          </li>
        </ul>
      </TrustSection>

      <TrustSection heading="Processing time & confirmation">
        <p>
          Verified requests are fulfilled within 7 days, and we email you once deletion is complete.
          When a business account is closed, its records are deleted or anonymized within 30 days
          unless the law requires us to keep them longer.
        </p>
        <p>
          For more on how we handle personal data, see our{" "}
          <Link href="/privacy" className={linkCls}>
            Privacy Policy
          </Link>
          .
        </p>
      </TrustSection>

      <TrustSection heading="Contact">
        <ContactCard />
      </TrustSection>
    </TrustPage>
  );
}
