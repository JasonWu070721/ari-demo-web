import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { requestActor } from "./access";
import { hasAccess } from "@/lib/session";
import { coreFields, resources } from "@/lib/replica";
import { readFields } from "./replica-handlers";
import { localDate } from "@/lib/format";
const base = "*/api/v1/document-catalog";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
export const documentCatalogHandlers = [
  http.post(`${base}/:resource`, async ({ params, request }) => {
    const resource = String(params.resource);
    if (!["parts", "services"].includes(resource))
      return fail("Module not found.", 404);
    if (!hasAccess(requestActor(), "Inventory", "Create"))
      return fail("Your role does not allow this action.", 403);
    const db = getDatabase(),
      actor = requestActor()!;
    const body = (await request.json()) as Record<string, unknown>;
    if (!body.requestId || typeof body.requestId !== "string")
      return fail("A request identifier is required.");
    const key = "catalogCreate." + actor.userId + "." + body.requestId;
    const prior = db.replica.preferences[key];
    if (prior) {
      const saved = JSON.parse(String(prior)) as {
        resource: string;
        id: string;
      };
      if (saved.resource !== resource)
        return fail("Choose valid options.", 409);
      const record =
        resource === "parts"
          ? db.parts.find((row) => row.id === saved.id)
          : db.replica.records.services.find((row) => row.id === saved.id);
      return record
        ? HttpResponse.json(record)
        : fail("The linked record is unavailable.", 404);
    }
    try {
      const fields =
        resource === "parts" ? coreFields.parts : resources.services.fields;
      const values = readFields(db, fields, body);
      if (
        resource === "parts" &&
        db.parts.some(
          (row) => row.sku.toLowerCase() === String(values.sku).toLowerCase(),
        )
      )
        return fail("An item with this SKU already exists.");
      if (
        resource === "services" &&
        db.replica.records.services.some(
          (row) =>
            String(row.code).toLowerCase() ===
            String(values.code).toLowerCase(),
        )
      )
        return fail("A labor service with this code already exists.");
      const record = {
        ...values,
        id: resource + "-" + crypto.randomUUID(),
        createdAt: localDate(),
      };
      if (resource === "parts")
        db.parts.unshift(record as unknown as (typeof db.parts)[number]);
      else db.replica.records.services.unshift(record);
      db.replica.preferences[key] = JSON.stringify({ resource, id: record.id });
      saveDatabase(db);
      return HttpResponse.json(record, { status: 201 });
    } catch (error) {
      return fail((error as Error).message);
    }
  }),
];
