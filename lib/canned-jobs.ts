import type { Database } from "./types";
import type { DemoRecord } from "./replica";
import { roundMoney } from "./payments";

export interface PackageLine {
  id: string;
  type: "Part" | "Labor";
  referenceId: string;
  name: string;
  description: string;
  quantity: number;
  price: number;
  cost: number;
  pricingMode?: "Hourly" | "Fixed";
  hours?: number;
  rate?: number;
  fixedRate?: number;
  unit?: string;
}
export function packageLine(
  db: Database,
  type: PackageLine["type"],
  referenceId = "",
): PackageLine {
  const part =
    type === "Part"
      ? db.parts.find((row) => row.id === referenceId)
      : undefined;
  const service =
    type === "Labor"
      ? db.replica.records.services.find((row) => row.id === referenceId)
      : undefined;
  const reference = part || service;
  const fixed =
    service?.pricingMode === "Fixed" ||
    (service?.pricingMode !== "Hourly" &&
      db.replica.preferences.laborRateFixed === true);
  return {
    id: crypto.randomUUID(),
    type,
    referenceId,
    name: String(reference?.name || ""),
    description: String(reference?.description || ""),
    quantity: type === "Part" || fixed ? 1 : Number(service?.duration) || 1,
    price:
      Number(type === "Part" || fixed ? reference?.price : service?.rate) || 0,
    ...(type === "Labor"
      ? {
          pricingMode: fixed ? ("Fixed" as const) : ("Hourly" as const),
          hours: Number(service?.duration) || 1,
          rate: Number(service?.rate ?? 0),
          fixedRate: Number(service?.price ?? 0),
          unit: fixed ? "次" : "小時",
        }
      : { unit: part?.unit }),
    cost:
      type === "Part"
        ? Number(reference?.cost) || 0
        : db.settings.laborRate *
          (1 - Number(db.replica.preferences.laborProfitMargin || 0) / 100),
  };
}
export function packageLines(db: Database, record?: DemoRecord): PackageLine[] {
  if (!record) return [];
  if (typeof record.items === "string" && record.items.trim()) {
    try {
      const rows = JSON.parse(record.items);
      if (Array.isArray(rows)) return rows as PackageLine[];
    } catch {
      /* Legacy bundles use reference lists. */
    }
  }
  return [
    ...(Array.isArray(record.partIds)
      ? record.partIds.map((id) => packageLine(db, "Part", id))
      : []),
    ...(Array.isArray(record.serviceIds)
      ? record.serviceIds.map((id) => packageLine(db, "Labor", id))
      : []),
  ];
}
export function packageSubtotal(lines: PackageLine[]) {
  return roundMoney(
    lines.reduce((sum, line) => sum + line.quantity * line.price, 0),
  );
}
export function normalizePackage(
  db: Database,
  body: Record<string, unknown>,
  current?: DemoRecord,
): DemoRecord {
  const name = String(body.name ?? current?.name ?? "").trim();
  const rows =
    body.items === undefined ? packageLines(db, current) : body.items;
  if (!name || !Array.isArray(rows) || !rows.length || rows.length > 200)
    throw new Error("Add a package name and at least one line item.");
  const items = rows.map((row: PackageLine) => {
    if (
      !row ||
      !["Part", "Labor"].includes(row.type) ||
      !String(row.name || "").trim() ||
      ![row.quantity, row.price, row.cost].every(Number.isFinite) ||
      row.quantity <= 0 ||
      row.price < 0 ||
      row.cost < 0
    )
      throw new Error(
        "Enter valid package quantities, hours, prices and costs.",
      );
    if (
      row.pricingMode !== undefined &&
      !["Hourly", "Fixed"].includes(row.pricingMode)
    )
      throw new Error("Choose a valid labor pricing mode.");
    if (
      [row.hours, row.rate, row.fixedRate].some(
        (value) =>
          value !== undefined && (!Number.isFinite(value) || value < 0),
      )
    )
      throw new Error(
        "Enter valid package quantities, hours, prices and costs.",
      );
    const referenceId = String(row.referenceId || "");
    if (
      referenceId &&
      !(row.type === "Part" ? db.parts : db.replica.records.services).some(
        (reference) => reference.id === referenceId,
      )
    )
      throw new Error(
        "A package item is unavailable. Update the package before adding it.",
      );
    return {
      id: String(row.id || crypto.randomUUID()),
      type: row.type,
      referenceId,
      name: String(row.name).trim(),
      description: String(row.description || "").trim(),
      quantity: row.quantity,
      price: row.price,
      cost: row.cost,
      unit: String(row.unit || ""),
      ...(row.type === "Labor"
        ? {
            pricingMode: row.pricingMode || "Hourly",
            hours:
              row.pricingMode === "Fixed" ? (row.hours ?? 1) : row.quantity,
            rate:
              row.pricingMode === "Fixed" ? (row.rate ?? row.price) : row.price,
            fixedRate:
              row.pricingMode === "Fixed"
                ? row.quantity * row.price
                : (row.fixedRate ?? row.quantity * row.price),
          }
        : {}),
    };
  });
  if (new Set(items.map((row) => row.id)).size !== items.length)
    throw new Error("Package line identifiers must be unique.");
  const priceMode = String(
    body.priceMode ?? current?.priceMode ?? (current ? "Fixed" : "Calculated"),
  );
  const price =
    priceMode === "Calculated"
      ? packageSubtotal(items)
      : Number(body.price ?? current?.price ?? packageSubtotal(items));
  if (
    !["Calculated", "Fixed"].includes(priceMode) ||
    !Number.isFinite(price) ||
    price < 0
  )
    throw new Error("Enter a valid package price.");
  return {
    ...current,
    id: current?.id || `package-${crypto.randomUUID()}`,
    createdAt: current?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    version: Number(current?.version || 1) + (current ? 1 : 0),
    name,
    description: String(body.description ?? current?.description ?? "").trim(),
    notes: String(body.notes ?? current?.notes ?? "").trim(),
    items: JSON.stringify(items),
    price: roundMoney(price),
    priceMode,
    partIds: [
      ...new Set(
        items
          .filter((row) => row.type === "Part" && row.referenceId)
          .map((row) => row.referenceId),
      ),
    ],
    serviceIds: [
      ...new Set(
        items
          .filter((row) => row.type === "Labor" && row.referenceId)
          .map((row) => row.referenceId),
      ),
    ],
  };
}
