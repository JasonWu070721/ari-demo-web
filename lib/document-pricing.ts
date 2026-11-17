import { packageLines } from "./canned-jobs";
import { documentLineTax, normalizeDocumentLine } from "./document-lines";
import { defaultLaborPrice, markedPartPrice } from "./business-rules";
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
export function documentProfit(document: {
  items: LineItem[];
  discount?: number;
}) {
  return roundMoney(
    document.items
      .filter((item) => !item.declined)
      .reduce(
        (sum, item) => sum + item.quantity * (item.price - (item.cost ?? 0)),
        0,
      ) - (document.discount ?? 0),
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
  documentTaxRate = Number(db.replica.preferences.taxRate || 0),
): LineItem[] {
  const bundle = db.replica.records.packages.find(
    (row) => row.id === packageId,
  );
  if (!bundle) throw new Error("The selected package is unavailable.");
  const instanceId = crypto.randomUUID();
  const explicitLines =
    typeof bundle.items === "string" && Boolean(bundle.items.trim());
  const items: LineItem[] = packageLines(db, bundle).map((line) => {
    const part =
      line.type === "Part"
        ? db.parts.find((row) => row.id === line.referenceId)
        : undefined;
    const service =
      line.type === "Labor"
        ? db.replica.records.services.find((row) => row.id === line.referenceId)
        : undefined;
    if (line.referenceId && !(part || service))
      throw new Error(
        "A package item is unavailable. Update the package before adding it.",
      );
    const fixed =
      service?.pricingMode === "Fixed" ||
      (service?.pricingMode !== "Hourly" &&
        db.replica.preferences.laborRateFixed === true);
    const price = explicitLines
      ? line.price
      : part
        ? markedPartPrice(db, part.cost, part.price, customerId)
        : Number(
            (fixed ? service?.price : service?.rate) ??
              defaultLaborPrice(db, customerId),
          );
    return {
      id: crypto.randomUUID(),
      name: line.name,
      description: line.description,
      type: line.type,
      serviceId: service?.id,
      ...(line.type === "Labor"
        ? {
            pricingMode:
              line.pricingMode ||
              (fixed ? ("Fixed" as const) : ("Hourly" as const)),
            hours: line.hours ?? line.quantity,
            rate: line.rate ?? price,
            fixedRate: line.fixedRate ?? line.quantity * price,
          }
        : {}),
      quantity: line.quantity,
      price,
      partId: part?.id,
      cost:
        part?.cost ??
        (explicitLines
          ? line.cost
          : defaultLaborPrice(db, customerId) *
            (1 - Number(db.replica.preferences.laborProfitMargin || 0) / 100)),
      unit:
        line.unit ||
        part?.unit ||
        (line.type === "Labor" ? (fixed ? "次" : "小時") : "件"),
      ...documentLineTax(db, line.type, customerId),
    };
  });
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
    return normalizeDocumentLine(
      {
        ...item,
        price: amount / item.quantity,
        packageId,
        packageInstanceId: instanceId,
        packageName: String(bundle.name),
        packagePrice: price,
      },
      documentTaxRate,
    );
  });
}
