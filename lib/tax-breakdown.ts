import type { Database, DocumentOptions, LineItem } from "./types";
import { documentTax } from "./format";
import { roundMoney } from "./payments";

export function snapshotTaxBreakdown(
  db: Database,
  items: LineItem[],
  options: DocumentOptions,
) {
  const tax = documentTax(items, options);
  if (!tax) return [];
  const fallback = [
    {
      id: "recorded-tax",
      name: "單據稅額",
      rate: Number(options.taxRate || 0),
      amount: tax,
    },
  ];
  if (db.replica.preferences.useIndividualTaxRates !== true) return fallback;
  const rules = db.replica.records.taxes.filter(
    (rule) => rule.active && Number(rule.rate) > 0,
  );
  if (!rules.length) return fallback;
  const accepted = items.filter((item) => !item.declined);
  const subtotal = accepted.reduce(
    (sum, item) => sum + item.quantity * item.price,
    0,
  );
  const ratio = subtotal
    ? Math.max(0, subtotal - Number(options.discount || 0)) / subtotal
    : 0;
  const rows = rules.map((rule) => {
    let amount = 0;
    for (const item of accepted) {
      const applicable = rules.filter(
        (row) => row[item.type === "Part" ? "parts" : "labor"],
      );
      const rate = applicable.reduce((sum, row) => sum + Number(row.rate), 0);
      if (applicable.some((row) => row.id === rule.id) && rate)
        amount +=
          (((item.quantity *
            item.price *
            ratio *
            Number(item.taxRate ?? options.taxRate ?? 0)) /
            100) *
            Number(rule.rate)) /
          rate;
    }
    const combinedRate = rules.reduce((sum, row) => sum + Number(row.rate), 0);
    amount +=
      (Number(options.otherTax || 0) * Number(rule.rate)) / combinedRate;
    return {
      id: rule.id,
      name: String(rule.name),
      rate: Number(rule.rate),
      amount: roundMoney(amount),
    };
  });
  if (rows.length > 3) {
    rows[2].name += "（含其他稅項）";
    rows[2].amount = roundMoney(
      rows.slice(2).reduce((sum, row) => sum + row.amount, 0),
    );
    rows.splice(3);
  }
  const recorded = rows.reduce((sum, row) => sum + row.amount, 0);
  if (Math.abs(recorded - tax) > 0.05) return fallback;
  rows[rows.length - 1].amount = roundMoney(
    rows[rows.length - 1].amount + tax - recorded,
  );
  return rows;
}
