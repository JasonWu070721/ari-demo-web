import {
  inspectionAppearance,
  inspectionAppearanceSnapshot,
  inspectionFonts,
} from "@/lib/inspection-settings";
import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import {
  inspectionCategories,
  inspectionStatuses,
  legacyInspectionValues,
  type InspectionResult,
} from "@/lib/inspections";
import { localDate } from "@/lib/format";
import { safeTemplateUrl } from "@/lib/templates";
import { recordJobChange } from "@/lib/job-cards";
import type { DemoRecord } from "@/lib/replica";

const base = "*/api/v1";
const failure = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
function template(body: Record<string, unknown>, current?: DemoRecord) {
  const sections = JSON.stringify(body.categories);
  if (!String(body.name || "").trim() || !inspectionCategories(sections).length)
    throw new Error(
      "Add a name, a category and at least one check item per category.",
    );
  let appearance = body.appearance ?? current?.appearance;
  if (typeof appearance === "string") appearance = JSON.parse(appearance);
  if (appearance && typeof appearance === "object") {
    const fields = appearance as Record<string, unknown>;
    if (
      (fields.font !== undefined &&
        !inspectionFonts.includes(String(fields.font))) ||
      (fields.fontSize !== undefined &&
        (!Number.isFinite(Number(fields.fontSize)) ||
          Number(fields.fontSize) < 10 ||
          Number(fields.fontSize) > 24)) ||
      [
        fields.headerColor,
        fields.checklistColor,
        fields.textColor,
        fields.bannerColor,
      ].some(
        (color) =>
          color !== undefined && !/^#[0-9a-f]{6}$/i.test(String(color)),
      ) ||
      (
        [
          ["logoSize", 30, 220],
          ["companyFontSize", 14, 48],
        ] as const
      ).some(
        ([key, min, max]) =>
          fields[key] !== undefined &&
          (!Number.isFinite(Number(fields[key])) ||
            Number(fields[key]) < min ||
            Number(fields[key]) > max),
      )
    )
      throw new Error("Choose valid inspection font, size and colors.");
  }
  return {
    ...current,
    appearance: JSON.stringify(
      inspectionAppearance(appearance, getDatabase().replica.preferences),
    ),
    id: current?.id || `inspection-template-${crypto.randomUUID()}`,
    createdAt: current?.createdAt || localDate(),
    name: String(body.name).trim(),
    description: String(body.description || ""),
    active: body.active === true,
    sections,
    version: Number(current?.version || 0) + 1,
  };
}
function inspection(body: Record<string, unknown>, current?: DemoRecord) {
  const db = getDatabase();
  if (
    !db.customers.some((row) => row.id === body.customerId) ||
    !db.vehicles.some(
      (row) => row.id === body.vehicleId && row.customerId === body.customerId,
    )
  )
    throw new Error("Choose a vehicle that belongs to the selected customer.");
  if (
    body.templateId &&
    body.templateId !== current?.templateId &&
    !db.replica.records.inspectionTemplates.some(
      (row) => row.id === body.templateId,
    )
  )
    throw new Error("The linked record is unavailable.");
  if (
    !String(body.number || "").trim() ||
    !/^\d{4}-\d{2}-\d{2}$/.test(String(body.date)) ||
    Number.isNaN(Date.parse(String(body.date))) ||
    !["Draft", "In progress", "Completed", "Sent"].includes(String(body.status))
  )
    throw new Error("Complete all required fields.");
  if (
    body.workOrderId &&
    !db.workOrders.some(
      (order) =>
        order.id === body.workOrderId &&
        order.customerId === body.customerId &&
        order.vehicleId === body.vehicleId,
    )
  )
    throw new Error("Choose the job’s customer and vehicle.");
  const results = body.results as {
    id: string;
    category: string;
    name: string;
    status: string;
    notes: string;
  }[];
  if (
    !Array.isArray(results) ||
    !results.length ||
    !results.every(
      (row) =>
        row &&
        typeof row.id === "string" &&
        typeof row.name === "string" &&
        typeof row.category === "string" &&
        typeof row.notes === "string" &&
        inspectionStatuses.some((status) => row.status === status),
    ) ||
    new Set(results.map((row) => row.id)).size !== results.length
  )
    throw new Error("Complete the inspection checklist.");
  const images = body.images as { id: string; src: string; caption: string }[];
  if (
    !Array.isArray(images) ||
    images.length > 50 ||
    !images.every(
      (image) =>
        image &&
        typeof image.id === "string" &&
        typeof image.caption === "string" &&
        typeof image.src === "string" &&
        safeTemplateUrl(image.src, true),
    )
  )
    throw new Error("An inspection supports up to 50 images.");
  const selectedTemplate = db.replica.records.inspectionTemplates.find(
    (row) => row.id === body.templateId,
  );
  const appearanceSnapshot =
    current &&
    body.templateId === current.templateId &&
    current.appearanceSnapshot
      ? String(current.appearanceSnapshot)
      : inspectionAppearanceSnapshot(selectedTemplate, db.replica.preferences);
  return {
    ...current,
    id: current?.id || `inspection-${crypto.randomUUID()}`,
    createdAt: current?.createdAt || localDate(),
    number: String(body.number).trim(),
    workOrderId: String(body.workOrderId || current?.workOrderId || ""),
    customerId: String(body.customerId),
    vehicleId: String(body.vehicleId),
    date: String(body.date),
    technician: String(body.technician || ""),
    templateId: String(body.templateId || ""),
    appearanceSnapshot,
    templateVersion: Number(
      selectedTemplate?.version || current?.templateVersion || 0,
    ),
    status: String(body.status),
    damage: String(body.damage || ""),
    photos: String(body.photos || ""),
    notes: String(body.notes || ""),
    ...legacyInspectionValues(results as InspectionResult[]),
    results: JSON.stringify(results),
    images: JSON.stringify(images),
    version: Number(current?.version || 0) + 1,
  };
}

export const inspectionHandlers = [
  http.post(`${base}/inspection-templates`, async ({ request }) => {
    try {
      const row = template((await request.json()) as Record<string, unknown>);
      const db = getDatabase();
      db.replica.records.inspectionTemplates.unshift(row);
      saveDatabase(db);
      return HttpResponse.json(row, { status: 201 });
    } catch (error) {
      return failure(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
  http.patch(
    `${base}/inspection-templates/:id`,
    async ({ request, params }) => {
      const db = getDatabase();
      const index = db.replica.records.inspectionTemplates.findIndex(
        (row) => row.id === params.id,
      );
      if (index < 0) return failure("Record not found.", 404);
      const body = (await request.json()) as Record<string, unknown>;
      if (
        body.expectedVersion !==
        Number(db.replica.records.inspectionTemplates[index].version || 0)
      )
        return failure(
          "This record has changed. Reopen it to load the latest version.",
          409,
        );
      try {
        const row = template(
          body,
          db.replica.records.inspectionTemplates[index],
        );
        db.replica.records.inspectionTemplates[index] = row;
        saveDatabase(db);
        return HttpResponse.json(row);
      } catch (error) {
        return failure(
          error instanceof Error ? error.message : "Could not save changes.",
        );
      }
    },
  ),
  http.post(`${base}/inspection-workspace`, async ({ request }) => {
    try {
      const row = inspection((await request.json()) as Record<string, unknown>);
      const db = getDatabase();
      db.replica.records.inspections.unshift(row);
      const order = db.workOrders.find((order) => order.id === row.workOrderId);
      if (order) recordJobChange(db, order, "新增車輛檢查", row.number);
      saveDatabase(db);
      return HttpResponse.json(row, { status: 201 });
    } catch (error) {
      return failure(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
  http.patch(
    `${base}/inspection-workspace/:id`,
    async ({ request, params }) => {
      const db = getDatabase();
      const index = db.replica.records.inspections.findIndex(
        (row) => row.id === params.id,
      );
      if (index < 0) return failure("Record not found.", 404);
      const body = (await request.json()) as Record<string, unknown>;
      if (
        body.expectedVersion !==
        Number(db.replica.records.inspections[index].version || 0)
      )
        return failure(
          "This record has changed. Reopen it to load the latest version.",
          409,
        );
      try {
        const row = inspection(body, db.replica.records.inspections[index]);
        db.replica.records.inspections[index] = row;
        const order = db.workOrders.find(
          (order) => order.id === row.workOrderId,
        );
        if (order) recordJobChange(db, order, "更新車輛檢查", row.number);
        saveDatabase(db);
        return HttpResponse.json(row);
      } catch (error) {
        return failure(
          error instanceof Error ? error.message : "Could not save changes.",
        );
      }
    },
  ),
];
