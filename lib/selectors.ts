import { excludedInvoiceStatuses } from "./invoice-status";
import { netPaymentAmount } from "./payments";
import { localDate, shiftDate } from "./format";
import type { Database } from "./types";

export type Period = "This month" | "Last month" | "Last 7 days";

export function dateRange(period: Period, today = localDate()) {
  if (period === "Last 7 days") return { start: shiftDate(today, -6), end: today };
  if (period === "This month") return { start: `${today.slice(0, 7)}-01`, end: today };
  const date = new Date(`${today}T12:00:00`);
  date.setDate(0);
  const end = localDate(date);
  return { start: `${end.slice(0, 7)}-01`, end };
}

export function periodStats(db: Database, period: Period) {
  const range = dateRange(period);
  const payments = db.payments.filter((payment) => payment.createdAt >= range.start && payment.createdAt <= range.end);
  const revenue = payments.reduce((sum, payment) => sum + netPaymentAmount(payment), 0);
  const orders = db.workOrders.filter((order) => order.createdAt >= range.start && order.createdAt <= range.end);
  const invoices = db.invoices.filter((i) => i.kind === "Invoice" && i.createdAt >= range.start && i.createdAt <= range.end);
  const days: { date: string; revenue: number; orders: number }[] = [];
  for (let date = range.start; date <= range.end; date = shiftDate(date, 1)) {
    days.push({ date, revenue: payments.filter((p) => p.createdAt === date).reduce((sum, p) => sum + netPaymentAmount(p), 0), orders: orders.filter((o) => o.createdAt === date).length });
  }
  return { range, revenue, payments, orders, invoices, days };
}

export function outstandingInvoices(db: Database) {
  return db.invoices.filter((invoice) => invoice.kind === "Invoice" && !excludedInvoiceStatuses.includes(invoice.status) && invoice.total > invoice.paid);
}
