import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import {
  campaignHtml,
  readValidation,
  upgradeCampaign,
  validateContacts,
} from "@/lib/campaigns";
import {
  sanitizeTemplateHtml,
  templatePlainText,
} from "@/lib/template-renderer";
import type { DemoRecord } from "@/lib/replica";

const base = "*/api/v1/campaigns";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
export function saveCampaign(
  body: Record<string, unknown>,
  current?: DemoRecord,
) {
  const db = getDatabase();
  if (current?.status === "Sent")
    throw new Error(
      "Sent campaigns are read-only. Duplicate this campaign to send again.",
    );
  if (current && Number(body.expectedVersion) !== Number(current.version))
    throw new Error(
      "This campaign changed in another window. Reload before saving.",
    );
  const type = String(body.type || current?.type || "Email"),
    name = String(body.name ?? current?.name ?? "").trim();
  if (!name || !["Email", "SMS"].includes(type))
    throw new Error("Enter a campaign name and type.");
  if (current && current.type !== type)
    throw new Error("Campaign type cannot be changed after creation.");
  const ids = body.contactIds ?? current?.contactIds ?? [];
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string"))
    throw new Error("Choose valid contacts.");
  const message = String(body.message ?? current?.message ?? ""),
    html =
      type === "Email"
        ? sanitizeTemplateHtml(
            String(
              body.html ??
                (current
                  ? campaignHtml(current)
                  : campaignHtml({ id: "", createdAt: "", message })),
            ),
          )
        : "";
  if (type === "SMS" && Array.from(message).length > 160)
    throw new Error("SMS messages can contain up to 160 characters.");
  const record: DemoRecord = {
    ...(current || {}),
    id: current?.id || `campaign-${crypto.randomUUID()}`,
    createdAt: current?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    name,
    type,
    audience: String(body.audience || current?.audience || "All customers"),
    from: String(body.from ?? current?.from ?? db.settings.email).trim(),
    subject: String(body.subject ?? current?.subject ?? "").trim(),
    message: type === "Email" ? templatePlainText(html) : message,
    html,
    contactIds: [...new Set(ids as string[])],
    status: "Draft",
    contacts: ids.length,
    sent: 0,
    sentAt: "",
    version: Number(current?.version || 0) + 1,
  };
  if (current) Object.assign(current, record);
  else db.replica.records.campaigns.unshift(record);
  saveDatabase(db);
  return record;
}
export function sendCampaign(
  record: DemoRecord,
  expectedVersion: number,
  requestId: string,
) {
  const db = getDatabase(),
    marketing = db.replica.marketing!;
  if (
    marketing.sends.some(
      (row) => row.requestId === requestId && row.campaignId === record.id,
    ) ||
    record.status === "Sent"
  )
    return record;
  if (!requestId || Number(record.version) !== expectedVersion)
    throw new Error(
      "This campaign changed in another window. Reload before sending.",
    );
  const validation = readValidation(record),
    next = validateContacts(db, record);
  if (!validation || validation.fingerprint !== next.fingerprint)
    throw new Error("Validate the selected contacts before sending.");
  if (!next.valid.length) throw new Error("Select at least one valid contact.");
  if (
    record.type === "Email" &&
    (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(record.from)) ||
      !String(record.subject).trim() ||
      !templatePlainText(campaignHtml(record)).trim())
  )
    throw new Error("Complete sender, subject and email body before sending.");
  if (
    record.type === "SMS" &&
    (!String(record.message).trim() ||
      Array.from(String(record.message)).length > 160)
  )
    throw new Error("Enter a text message of 1 to 160 characters.");
  const credits = Number(db.replica.preferences.diagnosticCredits ?? 25);
  if (credits < 1)
    throw new Error("Add mock credits before sending this campaign.");
  const sentAt = new Date().toISOString();
  record.deliverySnapshot = JSON.stringify({
    from: record.from,
    subject: record.subject,
    html: record.type === "Email" ? campaignHtml(record) : "",
    message: record.message,
    contacts: next.valid,
    excluded: next.invalid,
    type: record.type,
    sentAt,
  });
  record.status = "Sent";
  record.sentAt = sentAt;
  record.sent = next.valid.length;
  record.contacts = next.valid.length;
  record.version = Number(record.version) + 1;
  db.replica.preferences.diagnosticCredits = credits - 1;
  let history: unknown[] = [];
  try {
    const parsed = JSON.parse(
      String(db.replica.preferences.creditHistory || "[]"),
    );
    history = Array.isArray(parsed) ? parsed : [];
  } catch {
    /* Older workspaces may have no credit history. */
  }
  db.replica.preferences.creditHistory = JSON.stringify([
    {
      id: requestId,
      amount: -1,
      date: sentAt,
      source: `行銷活動「${record.name}」模擬發送`,
    },
    ...history,
  ]);
  marketing.sends.push({ requestId, campaignId: record.id });
  saveDatabase(db);
  return record;
}
export const campaignHandlers = [
  http.post(base, async ({ request }) => {
    try {
      return HttpResponse.json(
        saveCampaign((await request.json()) as Record<string, unknown>),
        { status: 201 },
      );
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Could not save changes.");
    }
  }),
  http.patch(`${base}/:id`, async ({ params, request }) => {
    const record = getDatabase().replica.records.campaigns.find(
      (row) => row.id === params.id,
    );
    if (!record) return fail("Record not found.", 404);
    try {
      return HttpResponse.json(
        saveCampaign((await request.json()) as Record<string, unknown>, record),
      );
    } catch (e) {
      return fail(
        e instanceof Error ? e.message : "Could not save changes.",
        409,
      );
    }
  }),
  http.post(`${base}/contacts`, async ({ request }) => {
    const body = (await request.json()) as {
      name: string;
      email: string;
      phone: string;
    };
    if (!body.name?.trim() || (!body.email?.trim() && !body.phone?.trim()))
      return fail("Enter a contact name and an email address or phone number.");
    const db = getDatabase(),
      contact = {
        id: `contact-${crypto.randomUUID()}`,
        name: body.name.trim(),
        email: String(body.email || "").trim(),
        phone: String(body.phone || "").trim(),
      };
    db.replica.marketing!.contacts.push(contact);
    saveDatabase(db);
    return HttpResponse.json(contact, { status: 201 });
  }),
  http.post(`${base}/:id/validate`, async ({ params, request }) => {
    const db = getDatabase(),
      record = db.replica.records.campaigns.find((row) => row.id === params.id);
    if (!record) return fail("Record not found.", 404);
    const body = (await request.json()) as { expectedVersion: number };
    if (
      Number(record.version) !== body.expectedVersion ||
      record.status === "Sent"
    )
      return fail(
        "This campaign changed in another window. Reload before saving.",
        409,
      );
    record.validation = JSON.stringify(validateContacts(db, record));
    record.version = Number(record.version) + 1;
    saveDatabase(db);
    return HttpResponse.json(record);
  }),
  http.post(`${base}/:id/send`, async ({ params, request }) => {
    const record = getDatabase().replica.records.campaigns.find(
      (row) => row.id === params.id,
    );
    if (!record) return fail("Record not found.", 404);
    const body = (await request.json()) as {
      expectedVersion: number;
      requestId: string;
    };
    try {
      return HttpResponse.json(
        sendCampaign(record, body.expectedVersion, body.requestId),
      );
    } catch (e) {
      return fail(
        e instanceof Error ? e.message : "Could not send campaign.",
        409,
      );
    }
  }),
  http.post(`${base}/:id/duplicate`, ({ params }) => {
    const db = getDatabase(),
      current = db.replica.records.campaigns.find(
        (row) => row.id === params.id,
      );
    if (!current) return fail("Record not found.", 404);
    const copy: DemoRecord = {
      ...current,
      id: `campaign-${crypto.randomUUID()}`,
      name: `${current.name}（副本）`,
      createdAt: new Date().toISOString(),
      version: 1,
      status: "Draft",
      sent: 0,
      sentAt: "",
      validation: "",
      deliverySnapshot: "",
    };
    upgradeCampaign(db, copy);
    db.replica.records.campaigns.unshift(copy);
    saveDatabase(db);
    return HttpResponse.json(copy, { status: 201 });
  }),
];
