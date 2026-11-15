import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { readFields } from "./replica-handlers";
import { coreFields } from "@/lib/replica";
import type { Part } from "@/lib/types";
import { recordManualInventoryCost } from "@/lib/inventory-costs";
import { samePart } from "@/lib/stock";

const base = "*/api/v1/inventory";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
export const inventoryHandlers = [
  http.get(base, () => HttpResponse.json(getDatabase().replica.inventory)),
  http.patch(`${base}/batch`, async ({ request }) => {
    const body = (await request.json()) as {
      rows: { id: string; expected: Part; changes: Record<string, unknown> }[];
    };
    const db = getDatabase();
    if (
      !Array.isArray(body.rows) ||
      !body.rows.length ||
      new Set(body.rows.map((row) => row.id)).size !== body.rows.length
    )
      return fail("Select inventory rows to save.");
    try {
      const changes = body.rows.map((row) => {
        const current = db.parts.find((part) => part.id === row.id);
        if (!current || !samePart(current, row.expected))
          throw new Error(
            "Inventory changed in another window. Reload before saving.",
          );
        return {
          ...current,
          ...readFields(
            db,
            coreFields.parts,
            row.changes,
            current as unknown as import("@/lib/replica").DemoRecord,
          ),
        } as Part;
      });
      const all = db.parts.map(
        (part) => changes.find((row) => row.id === part.id) || part,
      );
      if (
        new Set(all.map((part) => part.sku.trim().toLowerCase())).size !==
        all.length
      )
        return fail("Item numbers must be unique.");
      for (const part of changes)
        recordManualInventoryCost(
          db,
          part.id,
          db.parts.find((row) => row.id === part.id)!.cost,
          part.cost,
        );
      db.parts = all;
      db.replica.inventory!.version++;
      saveDatabase(db);
      return HttpResponse.json({ saved: changes.length });
    } catch (e) {
      return fail(
        e instanceof Error ? e.message : "Could not save changes.",
        409,
      );
    }
  }),
  http.get(`${base}/barcode`, ({ request }) => {
    const db = getDatabase(),
      code = new URL(request.url).searchParams.get("code")?.trim();
    const row = [
      ...db.parts,
      ...db.replica.inventory!.catalog,
      ...db.replica.inventory!.imported,
    ].find((part) => part.barcode === code || part.sku === code);
    return row
      ? HttpResponse.json(row)
      : fail("No part matches that barcode or item number.", 404);
  }),
  http.get(`${base}/supplier-search`, ({ request }) => {
    const url = new URL(request.url);
    const source = url.searchParams.get("source") || "Ebay",
      query = (url.searchParams.get("q") || "").toLowerCase();
    if (!["Ebay", "PartsTech", "Nexpart"].includes(source))
      return fail("Choose valid options.");
    if (
      ["PartsTech", "Nexpart"].includes(source) &&
      !getDatabase().replica.preferences[`integration.${source}`]
    )
      return fail(
        "Connect this supplier in Settings before searching parts.",
        409,
      );
    return HttpResponse.json(
      getDatabase()
        .replica.inventory!.catalog.map((row, index) => ({
          ...row,
          id: `${source}-${index + 1}`,
          sku: `${source.toUpperCase()}-TW-${101 + index}`,
          source,
          name: `${row.name}（供應商示範）`,
        }))
        .filter(
          (row) =>
            !query ||
            `${row.name} ${row.sku} ${row.category}`
              .toLowerCase()
              .includes(query),
        ),
    );
  }),
  http.post(`${base}/stage`, async ({ request }) => {
    const body = (await request.json()) as { source: string; ids: string[] };
    if (
      !["Ebay", "PartsTech", "Nexpart"].includes(body.source) ||
      !Array.isArray(body.ids) ||
      !body.ids.length
    )
      return fail("Select supplier parts first.");
    const db = getDatabase(),
      inventory = db.replica.inventory!;
    if (
      ["PartsTech", "Nexpart"].includes(body.source) &&
      !db.replica.preferences[`integration.${body.source}`]
    )
      return fail(
        "Connect this supplier in Settings before importing parts.",
        409,
      );
    const rows = inventory.catalog
      .map((row, index) => ({
        ...row,
        id: `${body.source}-${index + 1}`,
        sku: `${body.source.toUpperCase()}-TW-${101 + index}`,
        source: body.source,
        name: `${row.name}（供應商示範）`,
      }))
      .filter((row) => body.ids.includes(row.id));
    if (rows.length !== new Set(body.ids).size)
      return fail("The linked record is unavailable.");
    for (const row of rows)
      if (!inventory.imported.some((part) => part.id === row.id))
        inventory.imported.push(row);
    inventory.version++;
    saveDatabase(db);
    return HttpResponse.json(rows, { status: 201 });
  }),
  http.post(`${base}/add`, async ({ request }) => {
    const body = (await request.json()) as {
      source: string;
      rows: { id: string; quantity: number }[];
      requestId: string;
    };
    const db = getDatabase(),
      inventory = db.replica.inventory!;
    if (
      !body.requestId ||
      !Array.isArray(body.rows) ||
      !body.rows.length ||
      !["Default", "Imported"].includes(body.source)
    )
      return fail("Select catalog parts first.");
    const previous = inventory.requests.find(
      (row) => row.id === body.requestId,
    );
    if (previous) return HttpResponse.json(previous);
    const source =
      body.source === "Default" ? inventory.catalog : inventory.imported;
    const selected = body.rows.map((entry) => ({
      ...entry,
      part: source.find((row) => row.id === entry.id),
    }));
    if (
      new Set(body.rows.map((row) => row.id)).size !== body.rows.length ||
      selected.some(
        (row) =>
          !row.part || !Number.isFinite(row.quantity) || row.quantity < 0,
      )
    )
      return fail("Enter valid opening stock quantities.");
    const partIds: string[] = [];
    for (const entry of selected) {
      const row = entry.part!;
      const existing = db.parts.find(
        (part) =>
          part.id === row.addedPartId ||
          part.sku.toLowerCase() === row.sku.toLowerCase(),
      );
      if (existing) {
        row.addedPartId = existing.id;
        partIds.push(existing.id);
        continue;
      }
      const data = { ...row };
      delete data.addedPartId;
      const provider = data.source;
      const part: Part = {
        ...data,
        id: `part-${crypto.randomUUID()}`,
        stock: entry.quantity,
        source: provider,
        origin: body.source as "Default" | "Imported",
        imported: body.source === "Imported",
        status: entry.quantity ? "In stock" : "Need to order",
      };
      db.parts.unshift(part);
      row.addedPartId = part.id;
      partIds.push(part.id);
    }
    const result = { id: body.requestId, partIds };
    inventory.requests.push(result);
    inventory.version++;
    saveDatabase(db);
    return HttpResponse.json(result, { status: 201 });
  }),
];
