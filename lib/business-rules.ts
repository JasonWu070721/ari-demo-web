import type { DemoRecord } from "./replica";
import type { Database } from "./types";

export const paymentTerms = [
  "Due on receipt",
  "Net 7",
  "Net 10",
  "Net 15",
  "Net 30",
  "Net 45",
  "Net 60",
  "Net 90",
];
export const invoiceDisplayGroups = [
  { title: "Logo", options: { showLogo: "Show logo" } },
  {
    title: "Invoice Information",
    options: {
      showInvoiceNumber: "Show invoice number",
      showQrCode: "QR code to invoice",
      showDueDate: "Show due date",
      showOrderedDate: "Show ordered date",
      showScheduledDate: "Show scheduled date",
      taxInvoiceTitle: "Australian tax invoice title",
      showTechnician: "Show technician name",
    },
  },
  {
    title: "Vehicle Information",
    options: {
      showVehicle: "Show vehicle information",
      showPlate: "Show license plate",
      showVin: "Show VIN",
      showMileage: "Show odometer",
      showEngine: "Show engine",
    },
  },
  {
    title: "Service and Work Details",
    options: {
      showLaborHours: "Show labor hours",
      showLaborRates: "Show labor rates",
      showNotes: "Show notes",
      showUnits: "Show measurement units",
      hideDeclined: "Hide declined items",
    },
  },
  {
    title: "Pricing and Calculations",
    options: {
      showPartsPrice: "Show parts prices",
      showTax: "Show tax",
      showGroupNames: "Show group names",
      showGroupTotals: "Show group totals",
      showSignature: "Show customer signature",
      showPaymentDetails: "Show payment details",
      showProfit: "Show profit",
    },
  },
  {
    title: "Display and Formatting",
    options: {
      showAddress: "Show shop address",
      showItemNumbers: "Show item numbers",
      descriptionLeft: "Left-align descriptions",
    },
  },
];

export interface MarkupRule {
  id: string;
  from: number;
  to: number;
  percent: number;
}
export interface FixedMarkup {
  id: string;
  name: string;
  percent: number;
}
export interface LaborRate {
  id: string;
  name: string;
  rate: number;
}
export interface RecurringCharge {
  id: string;
  name: string;
  mode: "Fixed amount" | "Percentage";
  amount: number;
  maximum: number;
  taxable: boolean;
  active: boolean;
}
export interface DisclosureField {
  id: string;
  label: string;
  type: "Checkbox" | "Text";
  showOn: "Both" | "Invoice" | "Estimate";
  required: boolean;
}
export interface DisclosureAnswer {
  id: string;
  label: string;
  type: "Checkbox" | "Text";
  value: boolean | string;
  required: boolean;
}

export const businessDefaults = {
  ...Object.fromEntries(
    invoiceDisplayGroups.flatMap((group) =>
      Object.keys(group.options).map((key) => [
        key,
        ![
          "showQrCode",
          "showProfit",
          "taxInvoiceTitle",
          "showOrderedDate",
          "showScheduledDate",
        ].includes(key),
      ]),
    ),
  ),
  companyNameFontSize: 27,
  logoSize: 90,
  companyLogo: "",
  companySignature: "",
  partsMarkupAuto: false,
  partsMarkupMode: "Percentage",
  partsMarkupPercent: 20,
  fixedPartsMarkups: JSON.stringify([
    { id: "fixed-oem", name: "原廠零件", percent: 25 },
    { id: "fixed-aftermarket", name: "副廠零件", percent: 40 },
  ]),
  defaultPartsMarkup: "fixed-oem",
  partsMarkupMatrix: JSON.stringify([
    { id: "markup-1", from: 0, to: 1000, percent: 30 },
    { id: "markup-2", from: 1000, to: 1000000, percent: 20 },
  ]),
  laborRates: JSON.stringify([
    { id: "labor-standard", name: "標準維修工資", rate: 1200 },
    { id: "labor-diagnostic", name: "電腦診斷工資", rate: 1500 },
  ]),
  defaultLaborRate: "labor-standard",
  laborRateFixed: false,
  laborProfitMargin: 30,
  recurringCharges: JSON.stringify([
    {
      id: "charge-1",
      name: "耗材及環保處理費",
      mode: "Percentage",
      amount: 2,
      maximum: 300,
      taxable: true,
      active: false,
    },
  ]),
  estimateDisclaimer: "估價有效期限為七日，追加項目將先取得車主同意。",
  paymentDetails: "可使用現金、信用卡或銀行轉帳完成付款。",
  requireSignature: false,
  disclosureFields: JSON.stringify([
    {
      id: "disclosure-1",
      label: "已確認本次維修項目與金額",
      type: "Checkbox",
      showOn: "Both",
      required: false,
    },
  ]),
  inspectionBanner: true,
  inspectionLogo: true,
  inspectionFontSize: 13,
  inspectionHeaderColor: "#32583e",
  inspectionChecklistColor: "#f0f4ef",
  inspectionTextColor: "#26372c",
  inspectionBannerColor: "#f0f4ef",
  inspectionLogoSize: 90,
  inspectionCompanyFontSize: 27,
  inspectionDisclaimer: "檢查結果依本次車況紀錄，建議依技師說明安排維修。",
};

export function readRules<T>(value: unknown, fallback: T[] = []): T[] {
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function documentDueDate(terms: string, today: string) {
  const date = new Date(`${today}T12:00:00`);
  date.setDate(date.getDate() + (Number(terms.match(/Net (\d+)/)?.[1]) || 0));
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function markedPartPrice(
  db: Database,
  cost: number,
  price: number,
  customerId: string,
) {
  const customer = db.customers.find((row) => row.id === customerId);
  if (customer?.partsMarkup)
    return Math.round(cost * (1 + customer.partsMarkup / 100) * 100) / 100;
  const pref = db.replica.preferences;
  if (!pref.partsMarkupAuto) return price;
  const fixedRate =
    readRules<FixedMarkup>(pref.fixedPartsMarkups).find(
      (row) => row.id === pref.defaultPartsMarkup,
    )?.percent || 0;
  const rate =
    pref.partsMarkupMode === "Fixed markup"
      ? fixedRate
      : pref.partsMarkupMode === "Matrix"
        ? (readRules<MarkupRule>(pref.partsMarkupMatrix).find(
            (row) => cost >= row.from && cost < row.to,
          )?.percent ?? 0)
        : Number(pref.partsMarkupPercent || 0);
  return Math.round(cost * (1 + rate / 100) * 100) / 100;
}

export function defaultLaborPrice(db: Database, customerId: string) {
  const client = db.customers.find((row) => row.id === customerId);
  return (
    client?.laborRate ||
    readRules<LaborRate>(db.replica.preferences.laborRates).find(
      (row) => row.id === db.replica.preferences.defaultLaborRate,
    )?.rate ||
    db.settings.laborRate
  );
}

export function laborServicePricing(
  db: Database,
  service: DemoRecord,
  customerId: string,
) {
  const fixed = service.pricingMode
    ? service.pricingMode === "Fixed"
    : db.replica.preferences.laborRateFixed === true;
  return {
    quantity: fixed ? 1 : Number(service.duration) || 1,
    price: Number(
      (fixed ? service.price : service.rate) ??
        defaultLaborPrice(db, customerId),
    ),
    cost:
      defaultLaborPrice(db, customerId) *
      (1 - Number(db.replica.preferences.laborProfitMargin || 0) / 100),
    unit: fixed ? "次" : "小時",
  };
}

export function defaultItemTax(
  db: Database,
  type: "Part" | "Labor",
  customerId: string,
) {
  if (db.customers.find((row) => row.id === customerId)?.taxExempt) return 0;
  if (
    db.replica.preferences[
      type === "Part" ? "partsTaxable" : "laborTaxable"
    ] === false
  )
    return 0;
  if (db.replica.preferences.useIndividualTaxRates !== true)
    return Number(db.replica.preferences.taxRate || 0);
  const taxes = db.replica.records.taxes.filter(
    (row) => row.active && row[type === "Part" ? "parts" : "labor"],
  );
  return db.replica.records.taxes.length
    ? taxes.reduce((sum, row) => sum + Number(row.rate || 0), 0)
    : Number(db.replica.preferences.taxRate || 0);
}

export function recurringTotal(
  db: Database,
  subtotal: number,
  taxRate: number,
) {
  const charges = readRules<RecurringCharge>(
    db.replica.preferences.recurringCharges,
  )
    .filter((row) => row.active)
    .map((row) => ({
      ...row,
      total:
        Math.round(
          Math.min(
            row.maximum || Infinity,
            row.mode === "Percentage"
              ? (subtotal * row.amount) / 100
              : row.amount,
          ) * 100,
        ) / 100,
    }));
  return {
    total: charges.reduce((sum, row) => sum + row.total, 0),
    tax:
      Math.round(
        charges
          .filter((row) => row.taxable)
          .reduce((sum, row) => sum + row.total, 0) * taxRate,
      ) / 100,
    charges,
  };
}

export function validateBusinessPreferences(body: Record<string, unknown>) {
  const finite = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0;
  for (const key of [
    "partsMarkupPercent",
    "laborProfitMargin",
    "logoSize",
    "companyNameFontSize",
    "inspectionFontSize",
    "inspectionLogoSize",
    "inspectionCompanyFontSize",
  ])
    if (body[key] !== undefined && !finite(body[key]))
      throw new Error("Enter a valid non-negative number.");
  for (const key of [
    "inspectionHeaderColor",
    "inspectionChecklistColor",
    "inspectionTextColor",
    "inspectionBannerColor",
  ])
    if (body[key] !== undefined && !/^#[0-9a-f]{6}$/i.test(String(body[key])))
      throw new Error("Choose a valid color.");
  for (const [key, min, max] of [
    ["inspectionLogoSize", 30, 220],
    ["inspectionCompanyFontSize", 14, 48],
  ] as const)
    if (
      body[key] !== undefined &&
      (Number(body[key]) < min || Number(body[key]) > max)
    )
      throw new Error("Choose a valid appearance size.");
  if (
    body.laborProfitMargin !== undefined &&
    Number(body.laborProfitMargin) > 100
  )
    throw new Error("Enter a percentage between 0 and 100.");
  for (const key of [
    "partsMarkupMatrix",
    "fixedPartsMarkups",
    "laborRates",
    "recurringCharges",
    "disclosureFields",
  ]) {
    if (body[key] === undefined) continue;
    let rows: unknown;
    try {
      rows = JSON.parse(String(body[key]));
    } catch {
      throw new Error("The rule configuration is invalid.");
    }
    if (
      !Array.isArray(rows) ||
      rows.some((row) => !row || typeof row.id !== "string") ||
      new Set(rows.map((row) => row.id)).size !== rows.length
    )
      throw new Error("The rule configuration is invalid.");
    if (
      key === "fixedPartsMarkups" &&
      rows.some(
        (row) =>
          typeof row.name !== "string" ||
          !row.name.trim() ||
          !finite(row.percent),
      )
    )
      throw new Error("Enter a name and a valid markup percentage.");
    if (key === "partsMarkupMatrix") {
      const sorted = [...(rows as MarkupRule[])].sort(
        (a, b) => a.from - b.from,
      );
      if (
        sorted.some(
          (row, index) =>
            !finite(row.from) ||
            !finite(row.to) ||
            !finite(row.percent) ||
            row.to <= row.from ||
            (index > 0 && row.from < sorted[index - 1].to),
        )
      )
        throw new Error("Markup ranges must be valid and must not overlap.");
    }
    if (
      key === "laborRates" &&
      rows.some(
        (row) =>
          typeof row.name !== "string" || !row.name.trim() || !finite(row.rate),
      )
    )
      throw new Error("Enter a name and a valid labor rate.");
    if (
      key === "recurringCharges" &&
      rows.some(
        (row) =>
          typeof row.name !== "string" ||
          !row.name.trim() ||
          !["Fixed amount", "Percentage"].includes(row.mode) ||
          !finite(row.amount) ||
          !finite(row.maximum) ||
          typeof row.taxable !== "boolean" ||
          typeof row.active !== "boolean",
      )
    )
      throw new Error("The recurring charge is invalid.");
    if (
      key === "disclosureFields" &&
      (rows.length > 10 ||
        rows.some(
          (row) =>
            typeof row.label !== "string" ||
            !row.label.trim() ||
            !["Checkbox", "Text"].includes(row.type) ||
            !["Both", "Invoice", "Estimate"].includes(row.showOn) ||
            typeof row.required !== "boolean",
        ))
    )
      throw new Error("Add up to 10 valid disclosure fields.");
  }
}
