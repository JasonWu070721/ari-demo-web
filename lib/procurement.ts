import type { Database } from "./types";
import { roundMoney } from "./payments";

export interface SupplierOffer {
  id: string;
  source: string;
  sourcePartId: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  fitment: string;
  vendorId: string;
  vendor: string;
  available: number;
  cost: number;
  price: number;
  leadTime: string;
}
export function supplierOffers(db: Database, source: string): SupplierOffer[] {
  const catalog = [
    ...db.replica.inventory!.catalog,
    ...db.parts
      .filter(
        (part) =>
          !db.replica.inventory!.catalog.some((row) => row.sku === part.sku),
      )
      .map((part) => ({
        ...part,
        available: Math.max(12, part.minimum * 3, part.stock * 2),
      })),
  ];
  return catalog.flatMap((part) =>
    db.replica.records.vendors.map((vendor, index) => ({
      id: `${source}:${part.id}:${vendor.id}`,
      source,
      sourcePartId: part.id,
      sku: part.sku,
      name: part.name,
      category: part.category,
      unit: part.unit || "個",
      fitment: part.fitment || "依車型確認規格",
      vendorId: vendor.id,
      vendor: String(vendor.name),
      available: Math.max(0, part.available - index),
      cost: roundMoney(part.cost * (1 + index * 0.03)),
      price: part.price,
      leadTime:
        index === 0 ? "當日送達" : index === 1 ? "一個工作天" : "兩個工作天",
    })),
  );
}
