import type { Database, Invoice } from "./types";
import type { DemoRecord } from "./replica";
import { orderTotal, documentTax } from "./format";
import { invoiceBalanceDue, roundMoney } from "./payments";
import {
  accountingBalance,
  accountingLines,
  accountingPaid,
  accountingTotal,
} from "./accounting";

export function invoiceReportRow(db: Database, invoice: Invoice): DemoRecord {
  const customer = db.customers.find(
    (customer) => customer.id === invoice.customerId,
  );
  const vehicle = db.vehicles.find(
    (vehicle) => vehicle.id === invoice.vehicleId,
  );
  const job = db.workOrders.find((job) => job.id === invoice.workOrderId);
  const items = invoice.items.filter((item) => !item.declined);
  const subtotal =
    Math.max(0, orderTotal(items) - Number(invoice.discount || 0)) +
    Number(invoice.other || 0);
  const taxes = invoice.taxBreakdown;
  return {
    id: invoice.id,
    createdAt: invoice.createdAt,
    date: invoice.invoiceDate || invoice.createdAt,
    invoiceDate: invoice.invoiceDate || invoice.createdAt,
    orderDate: invoice.orderDate || invoice.createdAt,
    scheduledDate: invoice.scheduledDate || "",
    poNumber: invoice.poNumber || "",
    number: invoice.number,
    customer: customer?.name || "",
    vehicle: vehicle ? `${vehicle.make} ${vehicle.model}` : "",
    plate: vehicle?.plate || "",
    vin: vehicle?.vin || "",
    type: invoice.kind,
    status: invoice.status,
    parts: roundMoney(
      items
        .filter((item) => item.type === "Part")
        .reduce((sum, item) => sum + item.price * item.quantity, 0),
    ),
    services: roundMoney(
      items
        .filter((item) => item.type === "Labor")
        .reduce((sum, item) => sum + item.price * item.quantity, 0),
    ),
    tax1: taxes?.[0]?.amount ?? documentTax(invoice.items, invoice),
    tax2: taxes?.[1]?.amount || 0,
    tax3: taxes?.[2]?.amount || 0,
    discount: Number(invoice.discount || 0),
    other: Number(invoice.other || 0),
    subtotal: roundMoney(subtotal),
    total: invoice.total,
    amount: invoice.total,
    paid: invoice.paid,
    paidAt: invoice.paidAt || "",
    dueAt: invoice.dueAt,
    balance: invoiceBalanceDue(invoice),
    wipAt: job?.wipAt || "",
    completedAt: job?.completedAt || "",
    referenceId: invoice.id,
    referenceKind: "invoice",
  };
}
export function accountingReportRow(
  db: Database,
  record: DemoRecord,
): DemoRecord {
  const vendor = db.replica.records.vendors.find(
    (vendor) => vendor.id === record.vendorId,
  );
  return {
    ...record,
    date: String(record.date || record.createdAt),
    customer: String(vendor?.name || ""),
    vendor: String(vendor?.name || ""),
    vehicle: "",
    plate: "",
    vin: "",
    type: String(record.kind),
    parts: record.kind === "Purchase" ? Number(record.amount) : 0,
    services: 0,
    tax1: Number(record.tax || 0),
    tax2: 0,
    tax3: 0,
    discount: 0,
    other: Number(record.otherCosts || 0),
    subtotal: Number(record.amount || 0),
    total: accountingTotal(record),
    paid: accountingPaid(record),
    balance: accountingBalance(record),
    paidAt: String(record.paidAt || ""),
    wipAt: "",
    completedAt: "",
    referenceId: record.id,
    referenceKind: "accounting",
  };
}
export function invoiceTransactionRows(
  db: Database,
  invoice: Invoice,
): DemoRecord[] {
  const base = invoiceReportRow(db, invoice);
  const items = invoice.items.filter((item) => !item.declined);
  const subtotal = orderTotal(items);
  const discountRatio = subtotal
    ? Math.max(0, subtotal - Number(invoice.discount || 0)) / subtotal
    : 0;
  return items.map((item) => {
    const part = db.parts.find((part) => part.id === item.partId);
    const vendor = db.replica.records.vendors.find(
      (vendor) => vendor.id === part?.supplier,
    );
    const amount = roundMoney(item.quantity * item.price * discountRatio),
      cost = roundMoney(item.quantity * Number(item.cost || 0));
    const taxRate = Number(item.taxRate ?? invoice.taxRate ?? 0);
    return {
      ...base,
      id: `${invoice.id}-${item.id}`,
      partId: item.partId || item.id,
      partNumber: part?.sku || "",
      name: item.name,
      description: item.description ?? item.name,
      type: item.type,
      quantity: item.quantity,
      price: item.price,
      amount,
      sales: amount,
      cost,
      profit: roundMoney(amount - cost),
      taxRate,
      taxable: item.taxable ?? taxRate > 0,
      tax: roundMoney((amount * taxRate) / 100),
      vendor: String(vendor?.name || part?.supplier || ""),
      unit: item.unit || part?.unit || "",
    };
  });
}
export function purchaseTransactionRows(
  db: Database,
  record: DemoRecord,
): DemoRecord[] {
  const base = accountingReportRow(db, record);
  return accountingLines(record, db).map((line) => ({
    ...base,
    id: `${record.id}-${line.id}`,
    partId: line.partId,
    partNumber: db.parts.find((part) => part.id === line.partId)?.sku || "",
    name: line.name,
    description: line.name,
    quantity: line.quantity,
    price: line.cost,
    amount: roundMoney(line.quantity * line.cost),
    taxable: line.taxRate > 0,
    tax: roundMoney((line.quantity * line.cost * line.taxRate) / 100),
    taxRate: line.taxRate,
  }));
}
