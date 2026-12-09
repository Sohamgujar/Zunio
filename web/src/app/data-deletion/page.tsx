import type { Metadata } from "next";
import Link from "next/link";
import { TrustPage, TrustSection } from "@/components/TrustPage";
import { SITE, SUPPORT_CONTACT_TEXT } from "@/lib/site";

export const metadata: Metadata = { title: `User Data Deletion · ${SITE.productName}` };

export default function DataDeletionPage() {
  return (
    <TrustPage
      title="User Data Deletion"
      intro={
        <p>
          {SITE.productName} (operated by {SITE.legalName}) respects your right to control and
          delete your personal data. This page explains how customers who interacted with a
          business via WhatsApp or web chat, as well as business account owners, can request
          deletion of their data.
        </p>
      }
    >
      <TrustSection heading="How to request data deletion">
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            <strong>Send an email</strong> to{" "}
            {SITE.supportEmail ? (
              <a
                href={`mailto:${SITE.supportEmail}?subject=Data%20Deletion%20Request`}
                className="underline"
              >
                {SITE.supportEmail}
              </a>
            ) : (
              SUPPORT_CONTACT_TEXT
            )}{" "}
            with the subject line <strong>&quot;Data Deletion Request&quot;</strong>.
          </li>
          <li>
            <strong>Include your identifier:</strong> if you are an end customer, include the
            WhatsApp or mobile phone number (with country code, e.g. +91) you used to message the
            business and the business name. If you are a business owner, include your registered
            account email.
          </li>
          <li>
            <strong>Self-service &amp; direct options:</strong> business owners can also delete
            uploaded rate cards and documents directly from their dashboard at any time. End
            customers may also contact the business they interacted with directly.
          </li>
        </ol>
      </TrustSection>

      <TrustSection heading="What data is deleted">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>For end customers:</strong> chat and WhatsApp message history, customer name,
            mobile/WhatsApp phone number, and associated appointment records.
          </li>
          <li>
            <strong>For business accounts:</strong> business profile details, uploaded rate cards
            and documents, lead and message logs, and any encrypted WhatsApp or Google Calendar
            access tokens.
          </li>
        </ul>
      </TrustSection>

      <TrustSection heading="Processing time & confirmation">
        <p>
          Verified data deletion requests sent to our support email are fulfilled within{" "}
          <strong>7 days</strong>. When a business account is closed or deleted, associated records
          are deleted or anonymized within <strong>30 days</strong> unless longer retention is
          required by applicable law. You will receive an email confirmation once the deletion is
          complete.
        </p>
        <p>
          For more details on how we handle personal data, see our{" "}
          <Link href="/privacy" className="underline">
            Privacy Policy
          </Link>
          .
        </p>
      </TrustSection>

      <TrustSection heading="Contact & legal entity">
        <p>
          Legal entity: {SITE.legalName}
          <br />
          Udyam Registration No.: {SITE.udyamNumber}
          <br />
          Registered address: {SITE.address}
          <br />
          Email:{" "}
          {SITE.supportEmail ? (
            <a href={`mailto:${SITE.supportEmail}`} className="underline">
              {SITE.supportEmail}
            </a>
          ) : (
            SUPPORT_CONTACT_TEXT
          )}
          <br />
          Phone:{" "}
          <a href={`tel:${SITE.supportPhone.replace(/\s+/g, "")}`} className="underline">
            {SITE.supportPhone}
          </a>
          <br />
          Grievance officer: {SITE.grievanceOfficer}
        </p>
      </TrustSection>
    </TrustPage>
  );
}
