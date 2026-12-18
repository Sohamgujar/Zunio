// Business details shown on the trust pages (/privacy, /terms, /pricing) and footer.
// PLACEHOLDERS: the owner must fill these in (or set the env vars) before launch.
// Nothing here is a real legal entity, address or contact.
export const SITE = {
  productName: "ZeroLeak",
  legalName: process.env.NEXT_PUBLIC_LEGAL_NAME ?? "[Your registered business name]",
  address: process.env.NEXT_PUBLIC_BUSINESS_ADDRESS ?? "[Your registered business address]",
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "",
  grievanceOfficer: process.env.NEXT_PUBLIC_GRIEVANCE_OFFICER ?? "[Name of grievance officer]",
  jurisdiction: process.env.NEXT_PUBLIC_JURISDICTION ?? "[City, State], India",
  lastUpdated: "6 December 2026",
  // Our own social channels, shown as WhatsApp / Instagram logos in the footer, home page and
  // contact sections. Leave unset to hide them.
  // WhatsApp: full number with country code, digits only (e.g. 919876543210).
  whatsappNumber: (process.env.NEXT_PUBLIC_CONTACT_WHATSAPP ?? "").replace(/\D/g, ""),
  // Instagram: handle without the @ (e.g. zeroleak.ai).
  instagramHandle: (process.env.NEXT_PUBLIC_CONTACT_INSTAGRAM ?? "").trim().replace(/^@/, ""),
};

export const WHATSAPP_URL = SITE.whatsappNumber
  ? `https://wa.me/${SITE.whatsappNumber}?text=${encodeURIComponent(`Hi ${SITE.productName}, I have a question.`)}`
  : "";
export const INSTAGRAM_URL = SITE.instagramHandle
  ? `https://www.instagram.com/${encodeURIComponent(SITE.instagramHandle)}/`
  : "";
export const HAS_SOCIAL = Boolean(WHATSAPP_URL || INSTAGRAM_URL);

export const SUPPORT_CONTACT_TEXT = SITE.supportEmail || "[support email — to be added]";

export const SITE_IS_DRAFT =
  [SITE.legalName, SITE.address, SITE.grievanceOfficer, SITE.jurisdiction].some((v) =>
    v.trim().startsWith("[")
  ) || !SITE.supportEmail.trim();
