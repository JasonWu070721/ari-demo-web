import { emailAddresses } from "./email-addresses";
import type { Database } from "./types";
import type { DemoRecord } from "./replica";
import { escapeHtml } from "./templates";

export interface CampaignContact {
  id: string;
  name: string;
  email: string;
  phone: string;
  customerId?: string;
}
export interface MarketingState {
  contacts: CampaignContact[];
  sends: { requestId: string; campaignId: string }[];
}
export interface ContactValidation {
  valid: (CampaignContact & { address: string })[];
  invalid: { id: string; name: string; address: string; reason: string }[];
  fingerprint: string;
  validatedAt: string;
}
export function campaignContacts(db: Database): CampaignContact[] {
  return [
    ...db.customers.map((row) => ({
      id: row.id,
      customerId: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
    })),
    ...(db.replica.marketing?.contacts || []),
  ];
}
export function readValidation(record: DemoRecord): ContactValidation | null {
  try {
    return JSON.parse(String(record.validation || "null"));
  } catch {
    return null;
  }
}
export function campaignHtml(record: DemoRecord) {
  return String(
    record.html ||
      `<p>${escapeHtml(String(record.message || "")).replaceAll("\n", "<br>")}</p>`,
  );
}
export function validateContacts(
  db: Database,
  record: DemoRecord,
): ContactValidation {
  const contacts = campaignContacts(db);
  const ids = Array.isArray(record.contactIds) ? record.contactIds : [];
  const valid: ContactValidation["valid"] = [],
    invalid: ContactValidation["invalid"] = [];
  const seen = new Set<string>();
  const selected = ids.map(
    (id) =>
      contacts.find((row) => row.id === id) || {
        id,
        name: "已移除的聯絡人",
        email: "",
        phone: "",
      },
  );
  const deliveries = selected.flatMap((contact) =>
    record.type === "SMS"
      ? [contact]
      : (emailAddresses(contact.email).length
          ? emailAddresses(contact.email)
          : [""]
        ).map((email) => ({ ...contact, email })),
  );
  for (const contact of deliveries) {
    let address =
      record.type === "SMS"
        ? contact.phone.replace(/[\s()-]/g, "")
        : contact.email.trim().toLowerCase();
    if (record.type === "SMS" && /^09\d{8}$/.test(address))
      address = `+886${address.slice(1)}`;
    const correct =
      record.type === "SMS"
        ? /^\+?\d{8,15}$/.test(address)
        : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address);
    if (!correct || seen.has(address))
      invalid.push({
        id: contact.id,
        name: contact.name,
        address,
        reason: correct
          ? "Duplicate contact address"
          : "Invalid contact format",
      });
    else {
      valid.push({ ...contact, address });
      seen.add(address);
    }
  }
  return {
    valid,
    invalid,
    fingerprint: JSON.stringify([
      record.type,
      selected.map((row) => [row.id, row.email, row.phone]),
    ]),
    validatedAt: new Date().toISOString(),
  };
}
export function upgradeCampaign(db: Database, record: DemoRecord) {
  record.version ??= 1;
  record.contactIds ??= campaignContacts(db)
    .filter(
      (row) =>
        !row.customerId ||
        record.audience === "All customers" ||
        db.customers.find((customer) => customer.id === row.customerId)?.tag ===
          record.audience,
    )
    .map((row) => row.id);
  record.from ??= db.settings.email;
  record.html ??= campaignHtml(record);
  return record;
}
