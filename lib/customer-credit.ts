import type { Database } from "./types";
import { netPaymentAmount, roundMoney } from "./payments";
export interface CustomerCreditEntry {
  id: string;
  customerId: string;
  source: string;
  amount: number;
  date: string;
  reason: string;
  requestId?: string;
}
export function customerCreditLedger(
  db: Database,
  customerId: string,
): CustomerCreditEntry[] {
  const customer = db.customers.find((row) => row.id === customerId);
  const entries = (db.replica.customerCredits || []).filter(
    (row) => row.customerId === customerId,
  );
  const payments = db.payments
    .filter(
      (row) =>
        row.method === "Account Credit" &&
        db.invoices.some(
          (invoice) =>
            invoice.id === row.invoiceId && invoice.customerId === customerId,
        ),
    )
    .map((row) => ({
      id: row.id,
      customerId,
      source: "Payment",
      amount: -netPaymentAmount(row),
      date: row.createdAt,
      reason: [
        db.invoices.find((invoice) => invoice.id === row.invoiceId)?.number,
        row.notes,
      ]
        .filter(Boolean)
        .join(" · "),
    }));
  const opening = roundMoney(
    Number(customer?.credit || 0) -
      [...entries, ...payments].reduce((sum, row) => sum + row.amount, 0),
  );
  return [
    {
      id: `opening-${customerId}`,
      customerId,
      source: "Opening balance",
      amount: opening,
      date: customer?.createdAt || db.today,
      reason: "示範帳戶期初餘額",
    },
    ...entries,
    ...payments,
  ].sort((a, b) => b.date.localeCompare(a.date));
}
