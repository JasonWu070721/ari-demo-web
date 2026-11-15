import type { DemoRecord } from "./replica";

export const inspectionStatuses = [
  "Not checked",
  "Good",
  "Attention",
  "Urgent",
] as const;
export type InspectionStatus = (typeof inspectionStatuses)[number];
export interface InspectionItem {
  id: string;
  name: string;
  description: string;
}
export interface InspectionCategory {
  id: string;
  name: string;
  items: InspectionItem[];
}
export interface InspectionResult {
  id: string;
  category: string;
  name: string;
  status: InspectionStatus;
  notes: string;
}
export interface InspectionPhoto {
  id: string;
  src: string;
  caption: string;
}

export const legacyInspectionNames: Record<string, string> = {
  brakes: "煞車",
  tires: "輪胎",
  engine: "引擎",
  battery: "電瓶",
  lights: "燈光",
  fluids: "油水",
  steering: "轉向",
  exhaust: "排氣",
};

export function inspectionCategories(value: unknown): InspectionCategory[] {
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    const ids = new Set<string>();
    for (const category of parsed) {
      if (
        !category ||
        typeof category.id !== "string" ||
        !category.id ||
        ids.has(category.id) ||
        typeof category.name !== "string" ||
        !category.name.trim() ||
        !Array.isArray(category.items) ||
        !category.items.length
      )
        return [];
      ids.add(category.id);
      for (const item of category.items) {
        if (
          !item ||
          typeof item.id !== "string" ||
          !item.id ||
          ids.has(item.id) ||
          typeof item.name !== "string" ||
          !item.name.trim() ||
          typeof item.description !== "string"
        )
          return [];
        ids.add(item.id);
      }
    }
    return parsed;
  } catch {
    return value
      .split(/\n/)
      .filter((name) => name.trim())
      .map((name, index) => ({
        id: `legacy-category-${index}`,
        name: name.trim(),
        items: [
          { id: `legacy-item-${index}`, name: name.trim(), description: "" },
        ],
      }));
  }
}

export function inspectionResults(
  record?: Partial<DemoRecord>,
): InspectionResult[] {
  try {
    const rows = JSON.parse(String(record?.results || "[]"));
    if (
      Array.isArray(rows) &&
      rows.length &&
      rows.every(
        (row) =>
          row &&
          typeof row.id === "string" &&
          typeof row.category === "string" &&
          typeof row.name === "string" &&
          typeof row.notes === "string" &&
          inspectionStatuses.includes(row.status),
      )
    )
      return rows;
  } catch {
    /* Older inspections use the eight fixed condition fields. */
  }
  return Object.entries(legacyInspectionNames).map(([id, name]) => ({
    id,
    name,
    category: "車輛安全檢查",
    status: inspectionStatuses.includes(record?.[id] as InspectionStatus)
      ? (record![id] as InspectionStatus)
      : "Not checked",
    notes: "",
  }));
}

export function inspectionPhotos(
  record?: Partial<DemoRecord>,
): InspectionPhoto[] {
  try {
    const rows = JSON.parse(String(record?.images || "[]"));
    if (
      Array.isArray(rows) &&
      rows.every(
        (row) =>
          row &&
          typeof row.id === "string" &&
          typeof row.src === "string" &&
          typeof row.caption === "string",
      )
    )
      return rows;
  } catch {
    /* Older records contain two photo fields. */
  }
  return ["photo1", "photo2"]
    .filter((key) => record?.[key])
    .map((key) => ({
      id: key,
      src: String(record![key]),
      caption: "檢查紀錄照片",
    }));
}

export function applyInspectionTemplate(
  categories: InspectionCategory[],
  current: InspectionResult[] = [],
): InspectionResult[] {
  return categories.flatMap((category) =>
    category.items.map((item) => ({
      id: item.id,
      name: item.name,
      category: category.name,
      status:
        current.find((row) => row.id === item.id || row.name === item.name)
          ?.status || "Not checked",
      notes:
        current.find((row) => row.id === item.id || row.name === item.name)
          ?.notes || "",
    })),
  );
}

export function legacyInspectionValues(results: InspectionResult[]) {
  return Object.fromEntries(
    Object.entries(legacyInspectionNames).flatMap(([key, name]) => {
      const result = results.find((row) => row.id === key || row.name === name);
      return result ? [[key, result.status]] : [];
    }),
  );
}
