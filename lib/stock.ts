import type { Database, Part } from "./types";

export interface StockSource extends Part {
  source: string;
  available: number;
  addedPartId?: string;
}
export interface InventoryState {
  version: number;
  catalog: StockSource[];
  imported: StockSource[];
  requests: { id: string; partIds: string[] }[];
}
export function applyStockMovements(db: Database, movements: { partId: string; quantity: number }[]) {
  const changes = new Map<string, number>();
  for (const movement of movements) {
    if (!movement.partId || !Number.isFinite(movement.quantity)) return false;
    changes.set(movement.partId, (changes.get(movement.partId) || 0) + movement.quantity);
  }
  for (const [partId, quantity] of changes) {
    const part = db.parts.find(part => part.id === partId);
    if (!part || part.stock + quantity < 0) return false;
  }
  for (const [partId, quantity] of changes) db.parts.find(part => part.id === partId)!.stock += quantity;
  return true;
}
export function createInventoryState(db: Database): InventoryState {
  const catalog: StockSource[] = [
    {
      id: "default-oil",
      sku: "ARI-OIL-001",
      name: "全合成機油 0W-20（1L）",
      category: "潤滑油",
      supplier: "永盛材料行",
      stock: 0,
      minimum: 6,
      cost: 250,
      price: 420,
      source: "Default",
      available: 60,
      unit: "瓶",
      barcode: "4710000001001",
      warehouse: "油品區",
      fitment: "日系汽油車",
    },
    {
      id: "default-filter",
      sku: "ARI-FIL-002",
      name: "高效空調濾網",
      category: "濾芯",
      supplier: "安達零件有限公司",
      stock: 0,
      minimum: 2,
      cost: 180,
      price: 350,
      source: "Default",
      available: 24,
      unit: "個",
      barcode: "4710000001002",
      fitment: "Toyota / Honda 示範車型",
    },
    {
      id: "default-brake",
      sku: "ARI-BRK-003",
      name: "陶瓷煞車來令片組",
      category: "煞車系統",
      supplier: "永盛材料行",
      stock: 0,
      minimum: 2,
      cost: 950,
      price: 1600,
      source: "Default",
      available: 12,
      unit: "組",
      barcode: "4710000001003",
    },
    {
      id: "default-battery",
      sku: "ARI-BAT-004",
      name: "免保養電瓶 55D23L",
      category: "電系",
      supplier: "信義電池商行",
      stock: 0,
      minimum: 1,
      cost: 2200,
      price: 3200,
      source: "Default",
      available: 8,
      unit: "顆",
      barcode: "4710000001004",
    },
  ];
  return {
    version: 1,
    catalog,
    imported: [
      {
        ...catalog[1],
        id: "imported-filter",
        sku: "EBAY-TW-101",
        name: "進口活性碳空調濾網",
        source: "Ebay",
        addedPartId: undefined,
      },
      ...db.parts
        .filter((part) => part.imported || part.origin === "Imported")
        .map((part) => ({
          ...part,
          source: part.source || "CSV",
          available: part.stock,
          addedPartId: part.id,
        })),
    ],
    requests: [],
  };
}
export function usedParts(db: Database) {
  const invoicedOrders = new Set(
    db.invoices
      .filter((row) => row.kind === "Invoice")
      .map((row) => row.workOrderId),
  );
  const documents = [
    ...db.invoices.filter((row) => row.kind === "Invoice"),
    ...db.workOrders.filter((row) => !invoicedOrders.has(row.id)),
  ];
  return documents.flatMap((document) =>
    document.items
      .filter((item) => item.type === "Part" && !item.declined)
      .map((item) => ({
        id: `${document.id}-${item.id}`,
        partId: item.partId || "",
        documentId: document.id,
        kind: "kind" in document ? "invoice" : "work-order",
        number: document.number,
        date: document.createdAt,
        name: item.name,
        sku: db.parts.find((part) => part.id === item.partId)?.sku || "",
        category:
          db.parts.find((part) => part.id === item.partId)?.category || "",
        quantity: item.quantity,
        price: item.price,
        cost: item.cost || 0,
        customer:
          db.customers.find((customer) => customer.id === document.customerId)
            ?.name || "",
        total: item.quantity * item.price,
      })),
  );
}

export function samePart(left: Part, right: Part) {
  if (!right || typeof right !== "object") return false;
  const fields = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...fields].every(
    (field) => left[field as keyof Part] === right[field as keyof Part],
  );
}
