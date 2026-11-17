import {
  normalizeDocumentLine,
  validateLineMetadata,
} from "@/lib/document-lines";
import type { LineItem } from "@/lib/types";

const lineError = "Add at least one valid line item.";
function optionalText(value: unknown, maximum: number) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || value.length > maximum)
    throw new Error(lineError);
  return value.trim();
}
function optionalNumber(value: unknown, maximum = Number.MAX_VALUE) {
  if (value === undefined) return undefined;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > maximum
  )
    throw new Error(lineError);
  return value;
}
export function readDocumentItems(
  value: unknown,
  documentTaxRate: number,
): LineItem[] {
  if (!Array.isArray(value) || !value.length || value.length > 200)
    throw new Error(lineError);
  const items = value.map((raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      throw new Error(lineError);
    validateLineMetadata(raw);
    const name = optionalText(raw.name, 1000);
    if (
      !name ||
      !["Labor", "Part"].includes(raw.type) ||
      !Number.isFinite(raw.quantity) ||
      raw.quantity <= 0 ||
      !Number.isFinite(raw.price) ||
      raw.price < 0
    )
      throw new Error(lineError);
    const id =
      raw.id === undefined || raw.id === ""
        ? `item-${crypto.randomUUID()}`
        : optionalText(
            typeof raw.id === "number" ? String(raw.id) : raw.id,
            200,
          );
    const item: LineItem = {
      id: id || `item-${crypto.randomUUID()}`,
      name,
      type: raw.type,
      quantity: raw.quantity,
      price: raw.price,
      description: optionalText(raw.description, 10000),
      partId: optionalText(raw.partId, 200),
      serviceId: optionalText(raw.serviceId, 200),
      cost: optionalNumber(raw.cost) ?? 0,
      declined: raw.declined === true,
      unit: optionalText(raw.unit, 100),
      packageId: optionalText(raw.packageId, 200),
      packageInstanceId: optionalText(raw.packageInstanceId, 200),
      packageName: optionalText(raw.packageName, 1000),
      packagePrice: optionalNumber(raw.packagePrice),
      taxRate: optionalNumber(raw.taxRate, 100),
      taxable: raw.taxable,
      taxableSource: raw.taxableSource,
      manualTaxable: raw.manualTaxable,
      taxRateSource: raw.taxRateSource,
      customTaxRate: optionalNumber(raw.customTaxRate, 100),
      ...(raw.type === "Labor"
        ? {
            pricingMode: raw.pricingMode,
            hours: optionalNumber(raw.hours),
            rate: optionalNumber(raw.rate),
            fixedRate: optionalNumber(raw.fixedRate),
          }
        : {}),
    };
    return normalizeDocumentLine(item, documentTaxRate);
  });
  if (new Set(items.map((item) => item.id)).size !== items.length)
    throw new Error("Line item identifiers must be unique.");
  return items;
}
