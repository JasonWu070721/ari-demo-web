import type { Database } from "./types";
import type { RecordField } from "./replica";

export const maxImportRecords = 500;
export const partsImportHeaders = [
  "id",
  "name",
  "price",
  "stock_qty",
  "cost",
  "category",
  "unit",
  "warehouse",
  "ymm",
  "notes",
];
export const partsImportExample = [
  "示範-001",
  "全合成機油 0W-20（1L）",
  "420",
  "8",
  "250",
  "油品",
  "瓶",
  "一樓油品架",
  "Toyota Corolla 2020",
  "定期保養示範用",
];

export function importExample(
  db: Database,
  resource: string,
  fields: RecordField[],
) {
  const values: Record<string, string | number | boolean> = {
    name: resource === "vendors" ? "安心汽材行" : "林怡君",
    phone: "0912345678",
    email: "demo.import@example.com",
    address: "臺北市信義區松仁路168號",
    customerId: db.customers[0]?.id || "",
    plate: "示範-5678",
    year: 2023,
    make: "Toyota",
    model: "Corolla",
    mileage: 18000,
    odoUnit: String(db.replica.preferences.odoUnit || "km"),
    notes: "匯入格式示範資料",
  };
  return fields.map((field) =>
    String(
      values[field.key] ??
        field.default ??
        (field.type === "checkbox"
          ? false
          : field.type === "number" || field.type === "money"
            ? 0
            : field.type === "select"
              ? field.options?.[0] || ""
              : ""),
    ),
  );
}
export function importCsvRecords(resource: string, parsed: string[][]) {
  const headers = parsed[0] || [];
  const ariParts =
    resource === "parts" && !headers.includes("sku") && headers.includes("id");
  if (
    ariParts &&
    (headers.length !== partsImportHeaders.length ||
      headers.some((header, index) => header !== partsImportHeaders[index]))
  )
    throw new Error("Use the Parts CSV column order shown above.");
  return parsed.slice(1).map((values) => {
    const row = Object.fromEntries(
      headers.map((key, index) => [key, values[index] || ""]),
    );
    if (!ariParts) return row;
    const { id, stock_qty, ymm, ...fields } = row;
    return { ...fields, sku: id, stock: stock_qty, fitment: ymm };
  });
}
