import { defaultItemTax, laborServicePricing } from "./business-rules";
import type { DemoRecord } from "./replica";
import type { Database, LineItem } from "./types";

export function documentLineTax(
  db: Database,
  type: LineItem["type"],
  customerId: string,
) {
  const taxable =
    db.customers.find((row) => row.id === customerId)?.taxExempt !== true &&
    db.replica.preferences[
      type === "Part" ? "partsTaxable" : "laborTaxable"
    ] !== false;
  const individual = db.replica.preferences.useIndividualTaxRates === true;
  const rate = defaultItemTax(db, type, customerId);
  return {
    taxable,
    taxableSource: "Default" as const,
    taxRateSource: individual ? ("Custom" as const) : ("Document" as const),
    taxRate: taxable ? rate : 0,
    ...(individual ? { customTaxRate: defaultItemTax(db, type, "") } : {}),
  };
}

export function normalizeDocumentLine(
  item: LineItem,
  documentTaxRate: number,
): LineItem {
  const taxable = item.taxable ?? item.taxRate !== 0;
  const taxRateSource =
    item.taxRateSource ??
    (item.taxRate !== undefined &&
    item.taxRate !== 0 &&
    item.taxRate !== documentTaxRate
      ? "Custom"
      : "Document");
  const customTaxRate = item.customTaxRate ?? item.taxRate ?? documentTaxRate;
  const tax = {
    taxable,
    taxableSource:
      item.taxableSource ??
      (taxable ? ("Default" as const) : ("Manual" as const)),
    taxRateSource,
    taxRate: taxable
      ? taxRateSource === "Custom"
        ? customTaxRate
        : documentTaxRate
      : 0,
    ...(taxRateSource === "Custom" ? { customTaxRate } : {}),
  };
  if (item.type !== "Labor") return { ...item, ...tax };
  const pricingMode = item.pricingMode ?? "Hourly";
  const hours = pricingMode === "Hourly" ? item.quantity : (item.hours ?? 1);
  const rate =
    pricingMode === "Hourly" ? item.price : (item.rate ?? item.price);
  const fixedRate =
    pricingMode === "Fixed"
      ? item.quantity * item.price
      : (item.fixedRate ?? item.quantity * item.price);
  return {
    ...item,
    ...tax,
    pricingMode,
    hours,
    rate,
    fixedRate,
    quantity: pricingMode === "Fixed" ? 1 : hours,
    price: pricingMode === "Fixed" ? fixedRate : rate,
    unit: item.unit ?? (pricingMode === "Fixed" ? "次" : "小時"),
  };
}

export function inheritLineTaxSource(
  db: Database,
  item: LineItem,
  customerId: string,
): LineItem {
  const exempt =
    db.customers.find((customer) => customer.id === customerId)?.taxExempt ===
    true;
  const source =
    item.taxableSource ??
    (exempt || (item.taxable !== false && item.taxRate !== 0)
      ? "Default"
      : "Manual");
  return {
    ...item,
    taxableSource: source,
    ...(source === "Manual"
      ? {
          manualTaxable:
            item.manualTaxable ?? item.taxable ?? item.taxRate !== 0,
        }
      : {}),
    ...(exempt &&
    source === "Default" &&
    item.taxRateSource === "Custom" &&
    !item.customTaxRate
      ? { customTaxRate: defaultItemTax(db, item.type, "") }
      : {}),
  };
}

export function changeDocumentTax(
  items: LineItem[],
  previousRate: number,
  nextRate: number,
) {
  return items.map((item) => {
    const normalized = normalizeDocumentLine(item, previousRate);
    return normalizeDocumentLine(normalized, nextRate);
  });
}

export function changeLineTax(
  item: LineItem,
  change: Partial<
    Pick<LineItem, "taxable" | "taxRateSource" | "customTaxRate">
  >,
  documentTaxRate: number,
) {
  return normalizeDocumentLine(
    {
      ...normalizeDocumentLine(item, documentTaxRate),
      ...change,
      ...(change.taxable !== undefined
        ? { taxableSource: "Manual", manualTaxable: change.taxable }
        : {}),
    },
    documentTaxRate,
  );
}

export function changeLineCustomer(
  db: Database,
  item: LineItem,
  customerId: string,
  documentTaxRate: number,
) {
  const line = normalizeDocumentLine(item, documentTaxRate);
  const exempt =
    db.customers.find((customer) => customer.id === customerId)?.taxExempt ===
    true;
  return normalizeDocumentLine(
    {
      ...line,
      taxable:
        !exempt &&
        (line.taxableSource === "Default"
          ? documentLineTax(db, line.type, customerId).taxable
          : (line.manualTaxable ?? line.taxable)),
    },
    documentTaxRate,
  );
}

export function laborHours(item: LineItem) {
  return item.hours ?? item.quantity;
}

export function changeLaborPricing(
  item: LineItem,
  change: Partial<
    Pick<LineItem, "pricingMode" | "hours" | "rate" | "fixedRate">
  >,
): LineItem {
  const normalized = normalizeDocumentLine(item, item.taxRate ?? 0);
  const next = { ...normalized, ...change };
  const fixed = next.pricingMode === "Fixed";
  const modeChanged =
    change.pricingMode && change.pricingMode !== normalized.pricingMode;
  const standardUnit =
    !normalized.unit ||
    ["小時", "次", "hrs", "hours", "h"].includes(normalized.unit);
  return {
    ...next,
    quantity: fixed ? 1 : (next.hours ?? item.quantity),
    price: fixed ? (next.fixedRate ?? item.price) : (next.rate ?? item.price),
    unit: modeChanged && standardUnit ? (fixed ? "次" : "小時") : next.unit,
  };
}

export function serviceDocumentLine(
  db: Database,
  service: DemoRecord,
  customerId: string,
  id = crypto.randomUUID(),
): LineItem {
  const pricing = laborServicePricing(db, service, customerId);
  return {
    id,
    type: "Labor",
    name: String(service.name),
    description: String(service.description || ""),
    serviceId: service.id,
    ...pricing,
    pricingMode:
      service.pricingMode === "Fixed" ||
      (!service.pricingMode && db.replica.preferences.laborRateFixed === true)
        ? "Fixed"
        : "Hourly",
    hours: Number(service.duration) > 0 ? Number(service.duration) : 1,
    rate: Number(service.rate ?? pricing.price),
    fixedRate: Number(service.price ?? pricing.price),
    ...documentLineTax(db, "Labor", customerId),
  };
}

export function validateLineMetadata(item: LineItem) {
  for (const [key, maximum] of [
    ["description", 10000],
    ["unit", 100],
    ["serviceId", 200],
    ["partId", 200],
    ["packageId", 200],
    ["packageInstanceId", 200],
    ["packageName", 1000],
  ] as const) {
    const value = item[key];
    if (
      value !== undefined &&
      (typeof value !== "string" || value.length > maximum)
    )
      throw new Error("Enter valid line item details.");
  }
  for (const key of [
    "hours",
    "rate",
    "fixedRate",
    "customTaxRate",
    "taxRate",
    "packagePrice",
    "cost",
  ] as const) {
    const value = item[key];
    if (
      value !== undefined &&
      (!Number.isFinite(value) ||
        value < 0 ||
        ((key === "taxRate" || key === "customTaxRate") && value > 100))
    )
      throw new Error("Enter valid line item details.");
  }
  if (item.taxable !== undefined && typeof item.taxable !== "boolean")
    throw new Error("Enter valid line item details.");
  if (
    item.manualTaxable !== undefined &&
    typeof item.manualTaxable !== "boolean"
  )
    throw new Error("Enter valid line item details.");
  if (
    item.taxableSource !== undefined &&
    !["Default", "Manual"].includes(item.taxableSource)
  )
    throw new Error("Enter valid line item details.");
  if (
    item.taxRateSource !== undefined &&
    !["Document", "Custom"].includes(item.taxRateSource)
  )
    throw new Error("Enter valid line item details.");
  if (
    item.pricingMode !== undefined &&
    !["Hourly", "Fixed"].includes(item.pricingMode)
  )
    throw new Error("Choose a valid labor pricing mode.");
}
