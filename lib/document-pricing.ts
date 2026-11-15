import {
  defaultItemTax,
  defaultLaborPrice,
  markedPartPrice,
} from "./business-rules";
import { roundMoney } from "./payments";
import type { Database, LineItem } from "./types";

export interface DiscountRule {
  type: "Fixed" | "Percentage";
  value: number;
  source: "Manual" | "Customer" | "Coupon";
}
export function lineSubtotal(items: LineItem[]) {
  return roundMoney(
    items
      .filter((item) => !item.declined)
      .reduce((sum, item) => sum + item.quantity * item.price, 0),
  );
}
export function discountAmount(items: LineItem[], rule: DiscountRule) {
  if (
    !["Fixed", "Percentage"].includes(rule.type) ||
    !["Manual", "Customer", "Coupon"].includes(rule.source) ||
    !Number.isFinite(rule.value) ||
    rule.value < 0 ||
    (rule.type === "Percentage" && rule.value > 100)
  )
    throw new Error("Choose a valid discount type and value.");
  const subtotal = lineSubtotal(items);
  return roundMoney(
    Math.min(
      subtotal,
      rule.type === "Percentage" ? (subtotal * rule.value) / 100 : rule.value,
    ),
  );
}
export function packageItems(
  db: Database,
  packageId: string,
  customerId: string,
): LineItem[] {
  const bundle = db.replica.records.packages.find(
    (row) => row.id === packageId,
  );
  if (!bundle) throw new Error("The selected package is unavailable.");
  const instanceId = crypto.randomUUID();
  const items: LineItem[] = [];
  for (const id of Array.isArray(bundle.partIds) ? bundle.partIds : []) {
    const part = db.parts.find((row) => row.id === id);
    if (!part)
      throw new Error(
        "A package item is unavailable. Update the package before adding it.",
      );
    items.push({
      id: crypto.randomUUID(),
      name: part.name,
      type: "Part",
      partId: part.id,
      quantity: 1,
      price: markedPartPrice(db, part.cost, part.price, customerId),
      cost: part.cost,
      unit: part.unit,
      taxRate: defaultItemTax(db, "Part", customerId),
    });
  }
  for (const id of Array.isArray(bundle.serviceIds) ? bundle.serviceIds : []) {
    const service = db.replica.records.services.find((row) => row.id === id);
    if (!service)
      throw new Error(
        "A package item is unavailable. Update the package before adding it.",
      );
    items.push({
      id: crypto.randomUUID(),
      name: String(service.name),
      type: "Labor",
      quantity: db.replica.preferences.laborRateFixed
        ? 1
        : Number(service.duration) || 1,
      price: db.replica.preferences.laborRateFixed
        ? Number(service.price) || defaultLaborPrice(db, customerId)
        : Number(service.rate) || defaultLaborPrice(db, customerId),
      cost:
        defaultLaborPrice(db, customerId) *
        (1 - Number(db.replica.preferences.laborProfitMargin || 0) / 100),
      taxRate: defaultItemTax(db, "Labor", customerId),
    });
  }
  if (!items.length)
    throw new Error("Add parts or labor to the package first.");
  const listTotal = lineSubtotal(items),
    price = roundMoney(
      bundle.price === undefined ? listTotal : Number(bundle.price),
    );
  if (!Number.isFinite(price) || price < 0)
    throw new Error("Enter a valid package price.");
  let allocated = 0;
  return items.map((item, index) => {
    const amount =
      index === items.length - 1
        ? roundMoney(price - allocated)
        : Math.min(
            roundMoney(price - allocated),
            roundMoney(
              price *
                (listTotal
                  ? (item.quantity * item.price) / listTotal
                  : 1 / items.length),
            ),
          );
    allocated = roundMoney(allocated + amount);
    return {
      ...item,
      price: amount / item.quantity,
      packageId,
      packageInstanceId: instanceId,
      packageName: String(bundle.name),
      packagePrice: price,
    };
  });
}
