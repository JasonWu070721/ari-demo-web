import { HttpResponse } from "msw";
import type { Database } from "@/lib/types";
import type { RenderTarget, RenderedTemplate } from "@/lib/templates";

interface SendRequest {
  expectedVersion?: number;
  requestId?: string;
  emailTemplateId?: string;
}

type Renderer = (
  db: Database,
  target: RenderTarget,
) => Promise<RenderedTemplate>;

export async function prepareDocumentSend(
  db: Database,
  id: string,
  input: unknown,
  render: Renderer,
) {
  const failure = (message: string, status = 422) => ({
    ok: false as const,
    response: HttpResponse.json({ message }, { status }),
  });
  if (!input || typeof input !== "object" || Array.isArray(input))
    return failure("Choose valid options.");
  const body = input as SendRequest;
  const original = db.invoices.find((row) => row.id === id);
  if (!original) return failure("Invoice not found.", 404);
  if (
    typeof body.requestId !== "string" ||
    !body.requestId.trim() ||
    body.requestId.length > 120
  )
    return failure("Choose a valid request ID.");
  const emailTemplateId = body.emailTemplateId || "";
  const replay = original.sendRequests?.find(
    (row) => row.id === body.requestId,
  );
  if (replay) {
    if (replay.emailTemplateId !== emailTemplateId)
      return failure(
        "This request ID has already been used for different changes.",
        409,
      );
    return {
      ok: true as const,
      database: db,
      invoice: original,
      replayed: true,
    };
  }
  if (body.expectedVersion !== (original.version || 1))
    return failure(
      "This document changed. Refresh its version before sending.",
      409,
    );
  if (original.signatureRequired && !original.signature)
    return failure("A customer signature is required.");
  if (
    original.disclosureAnswers?.some(
      (field) =>
        field.required &&
        (field.type === "Checkbox"
          ? field.value !== true
          : !String(field.value).trim()),
    )
  )
    return failure("Complete the required disclosure fields.");
  const email = db.replica.records.templates.find(
    (row) =>
      row.channel === "Email" &&
      row.type === original.kind &&
      (!emailTemplateId || row.id === emailTemplateId),
  );
  if (emailTemplateId && !email)
    return failure("Choose a valid email template.");

  const database = structuredClone(db);
  const invoice = database.invoices.find((row) => row.id === id)!;
  const now = new Date().toISOString();
  if (invoice.kind === "Estimate" && invoice.status === "Draft") {
    invoice.statusHistory ??= [];
    invoice.statusHistory.unshift({
      id: crypto.randomUUID(),
      from: "Draft",
      to: "Sent",
      date: now,
      actor: "示範寄送服務",
    });
    invoice.status = "Sent";
    invoice.statusChangedAt = now;
  }
  invoice.version = (invoice.version || 1) + 1;
  invoice.updatedAt = now;
  invoice.sentAt = now;
  invoice.renderedSnapshot = {
    ...(await render(database, { kind: "Invoice", id })),
    documentVersion: invoice.version,
  };
  invoice.emailSnapshot = await render(database, {
    kind: "Invoice",
    id,
    templateId: email?.id || "",
    channel: "Email",
  });
  invoice.sendRequests = [
    ...(invoice.sendRequests || []),
    { id: body.requestId, version: invoice.version, emailTemplateId },
  ];
  return { ok: true as const, database, invoice, replayed: false };
}
