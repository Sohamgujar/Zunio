import type { Metadata } from "next";
import Link from "next/link";
import { ContactCard, DraftNotice, TrustPage, TrustSection } from "@/components/TrustPage";
import { SITE, SITE_IS_DRAFT } from "@/lib/site";

export const metadata: Metadata = { title: `Privacy Policy · ${SITE.productName}` };

const isDraft = SITE_IS_DRAFT;

const SECTIONS = [
  "Who this covers",
  "What we collect",
  "Data we receive from Meta",
  "How we use it",
  "Service providers we share data with",
  "How long we keep it",
  "Your rights",
  "Deleting your data",
  "Contact & grievances",
];

export default function PrivacyPage() {
  return (
    <TrustPage
      title="Privacy Policy"
      current="/privacy"
      toc={SECTIONS}
      intro={
        <>
          <p>
            {SITE.productName} is operated by {SITE.legalName} (&quot;we&quot;, &quot;us&quot;).
            This policy explains what information we handle when a business uses{" "}
            {SITE.productName}, and when that business&apos;s customers chat with it or book an
            appointment.
          </p>
          {isDraft && (
            <div className="mt-4">
              <DraftNotice />
            </div>
          )}
        </>
      }
    >
      <TrustSection heading="Who this covers">
        <p>
          <strong>Businesses</strong> (clinics, salons, consultants and similar) that sign up to
          use {SITE.productName}. <strong>Their customers</strong>, who message the business
          through its booking link, website chat or WhatsApp number. For customer data, the
          business decides why it is collected; we process it on the business&apos;s behalf.
        </p>
      </TrustSection>

      <TrustSection heading="What we collect">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Business account details: business name, owner name, email, password (stored hashed),
            timezone, working hours and services.
          </li>
          <li>Documents and price lists the business uploads so the assistant can answer.</li>
          <li>
            Customer details given when booking: name and mobile number, plus the appointment
            time and service.
          </li>
          <li>Chat messages exchanged with the assistant, to reply and to show the business.</li>
          <li>
            WhatsApp connection details, if the business connects WhatsApp (see the next section).
            Access tokens are stored encrypted.
          </li>
          <li>Billing status. Card and UPI details are handled by the payment provider, not us.</li>
        </ul>
      </TrustSection>

      <TrustSection heading="Data we receive from Meta">
        <p>
          When a business connects its WhatsApp Business account to {SITE.productName} through
          Meta&apos;s sign-up flow, Meta shares the following with us, with the business&apos;s
          permission:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            The name and ID of the Facebook or Meta account used to connect, and the Meta business
            account ID.
          </li>
          <li>
            The WhatsApp Business Account (WABA) ID, the phone number ID, and the business&apos;s
            display name and phone number.
          </li>
          <li>An access token that lets us send and receive messages for that number, stored encrypted.</li>
          <li>
            Messages sent to and from that number, including the customer&apos;s WhatsApp name and
            phone number, and delivery and read statuses.
          </li>
          <li>Message template names, categories and their approval status.</li>
        </ul>
        <p>
          We use this data only to provide {SITE.productName} to that business: to reply to its
          customers, book appointments, and show conversations in its inbox. We do not sell it, use
          it for advertising, or share it with anyone other than the service providers listed
          below.
        </p>
        <p>
          A business can remove {SITE.productName}&apos;s access at any time from its Meta Business
          settings (Business integrations), or by asking us to disconnect it. Once access is
          removed, the access token stops working and we can no longer send or receive messages for
          that number. We delete the stored token and connection details on request, or when the
          account is closed.
        </p>
      </TrustSection>

      <TrustSection heading="How we use it">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>To answer customer questions from the business&apos;s own price list and documents.</li>
          <li>To book, remind and manage appointments.</li>
          <li>To notify the business owner about new bookings and conversations that need them.</li>
          <li>To run billing, keep the service secure and fix problems.</li>
        </ul>
        <p>We do not sell personal data or use it for advertising.</p>
      </TrustSection>

      <TrustSection heading="Service providers we share data with">
        <p>
          Only as needed to run the service: cloud hosting and database providers, third-party AI
          language-model API providers that generate replies, Meta (for WhatsApp messages when
          connected), transactional email providers (for owner notifications and password resets),
          and payment processors (for subscriptions). Some providers may process data outside India
          under appropriate contractual and security safeguards.
        </p>
      </TrustSection>

      <TrustSection heading="How long we keep it">
        <p>
          We keep account, chat, and appointment records while your account is active so your team
          can view history and manage bookings. A business can delete uploaded documents from its
          dashboard at any time. When an account is closed or deleted, associated records are
          deleted or anonymized within 30 days unless longer retention is required by law.
        </p>
      </TrustSection>

      <TrustSection heading="Your rights">
        <p>
          You can ask to access, correct or delete your personal data, or withdraw consent, as
          provided under India&apos;s Digital Personal Data Protection Act, 2023. If you are a
          customer of a business using {SITE.productName}, you can also contact that business
          directly.
        </p>
      </TrustSection>

      <TrustSection heading="Deleting your data">
        <p>
          Email us with the subject &quot;Data Deletion Request&quot;. Verified requests are
          fulfilled within 7 days. Our{" "}
          <Link href="/data-deletion" className="font-medium text-[#1B4332] underline underline-offset-4">
            data deletion page
          </Link>{" "}
          explains what to include and what is deleted.
        </p>
      </TrustSection>

      <TrustSection heading="Contact & grievances">
        <ContactCard />
      </TrustSection>
    </TrustPage>
  );
}
