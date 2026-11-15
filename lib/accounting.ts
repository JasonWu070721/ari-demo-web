import type { Database } from "./types";
import type { DemoRecord } from "./replica";
import type { JobAttachment } from "./job-cards";
import { roundMoney } from "./payments";
import { hasAccess, type DemoSession } from "./session";
import { validBookingDate } from "./booking";
import { applyStockMovements } from "./stock";
import { recordPurchaseCosts } from "./inventory-costs";
import { localDate } from "./format";

export interface AccountingLine {
  id: string;
  name: string;
  partId: string;
  quantity: number;
  cost: number;
  taxRate: number;
}
export function accountingLines(
  record: Record<string, unknown>,
  db: Database,
): AccountingLine[] {
  try {
    const rows =
      typeof record.items === "string"
        ? JSON.parse(record.items)
        : record.items;
    if (Array.isArray(rows) && rows.length)
      return rows.map((row) => ({
        id: String(row.id),
        name: String(row.name || row.description || ""),
        partId: String(row.partId || ""),
        quantity: Number(row.quantity),
        cost: Number(row.cost ?? row.unitCost),
        taxRate: Number(row.taxRate || 0),
      }));
  } catch {
    /* Legacy records use their single-line fields. */
  }
  const part = db.parts.find((part) => part.id === record.partId);
  const quantity = Number(record.quantity) || 1;
  return [
    {
      id: String(record.id || "legacy-line"),
      name: part?.name || String(record.notes || record.category || "一般費用"),
      partId: String(record.partId || ""),
      quantity,
      cost: Number(record.amount || 0) / quantity,
      taxRate: Number(record.amount)
        ? (Number(record.tax || 0) / Number(record.amount)) * 100
        : 0,
    },
  ];
}
export function accountingAttachments(
  record: Record<string, unknown>,
): JobAttachment[] {
  try {
    const attachments = JSON.parse(String(record.attachments || "[]"));
    return Array.isArray(attachments) ? attachments : [];
  } catch {
    return [];
  }
}
export function accountingTotal(record: Record<string, unknown>) {
  return roundMoney(Number(record.amount || 0) + Number(record.tax || 0));
}
export function accountingPaid(record: Record<string, unknown>) {
  return Number(
    record.paidAmount ??
      ((record.paymentStatus || record.status) === "Paid"
        ? accountingTotal(record)
        : 0),
  );
}
export function accountingBalance(record: Record<string, unknown>) {
  return roundMoney(
    Math.max(0, accountingTotal(record) - accountingPaid(record)),
  );
}
export function visibleAccounting(
  records: DemoRecord[],
  session: DemoSession | null,
) {
  return records.filter(
    (record) =>
      !record.confidential || hasAccess(session, "Accounting", "Delete"),
  );
}
export function accountingView(
  db: Database,
  session: DemoSession | null,
): Database {
  return {
    ...db,
    replica: {
      ...db.replica,
      documentDrafts: (db.replica.documentDrafts || []).filter(
        (row) => row.userId === session?.userId,
      ),
      records: {
        ...db.replica.records,
        accounting: visibleAccounting(db.replica.records.accounting, session),
      },
    },
  };
}
export function nextAccountingNumber(db: Database, kind: string) {
  const prefix =
    kind === "Expense"
      ? "EXP"
      : kind === "Income"
        ? "INC"
        : kind === "Purchase order"
          ? "PO"
          : "PUR";
  const next =
    Math.max(
      1000,
      ...db.replica.records.accounting
        .filter((row) => String(row.number).startsWith(`${prefix}-`))
        .map((row) => Number(String(row.number).split("-").at(-1)) || 0),
    ) + 1;
  return `${prefix}-${new Date().getFullYear()}-${next}`;
}
export function normalizeAccountingDocument(
  db: Database,
  body: Record<string, unknown>,
  current?: DemoRecord,
): DemoRecord {
  const kind = String(body.kind ?? current?.kind ?? "Expense");
  if (!["Expense", "Income", "Purchase", "Purchase order"].includes(kind))
    throw new Error("Choose a valid accounting document type.");
  const source = { ...current, ...body };
  if (body.items !== undefined && body.items !== "") {
    let rows: unknown;
    try {
      rows =
        typeof body.items === "string" ? JSON.parse(body.items) : body.items;
    } catch {
      throw new Error(
        "Add valid line items with positive quantities and valid costs.",
      );
    }
    if (
      !Array.isArray(rows) ||
      !rows.length ||
      rows.some((row) => !row || typeof row !== "object")
    )
      throw new Error(
        "Add valid line items with positive quantities and valid costs.",
      );
  }
  const lines = accountingLines(source, db);
  if (
    !lines.length ||
    new Set(lines.map((line) => line.id)).size !== lines.length ||
    lines.some(
      (line) =>
        !line.id ||
        !line.name.trim() ||
        !Number.isFinite(line.quantity) ||
        line.quantity <= 0 ||
        !Number.isFinite(line.cost) ||
        line.cost < 0 ||
        !Number.isFinite(line.taxRate) ||
        line.taxRate < 0 ||
        line.taxRate > 100 ||
        (line.partId && !db.parts.some((part) => part.id === line.partId)) ||
        (["Purchase", "Purchase order"].includes(kind) && !line.partId),
    )
  )
    throw new Error(
      "Add valid line items with positive quantities and valid costs.",
    );
  const otherCosts = Number(source.otherCosts || 0);
  if (!Number.isFinite(otherCosts) || otherCosts < 0)
    throw new Error("Enter valid non-negative other costs.");
  const lineSubtotal = roundMoney(
    lines.reduce((sum, line) => sum + line.quantity * line.cost, 0),
  );
  const amount = roundMoney(lineSubtotal + otherCosts);
  const tax = roundMoney(
    lines.reduce(
      (sum, line) => sum + (line.quantity * line.cost * line.taxRate) / 100,
      0,
    ),
  );
  const paidAmount = Number(
    body.paidAmount ??
      (body.paymentStatus === "Paid" || body.status === "Paid"
        ? amount + tax
        : (current?.paidAmount ??
          ((source.paymentStatus || source.status) === "Paid"
            ? amount + tax
            : 0))),
  );
  if (
    !Number.isFinite(paidAmount) ||
    paidAmount < 0 ||
    paidAmount > roundMoney(amount + tax)
  )
    throw new Error("Paid amount must be between zero and the document total.");
  const date = String(source.date || localDate()),
    dueAt = String(source.dueAt || date),
    paidAt = paidAmount ? String(source.paidAt || localDate()) : "";
  if (
    !validBookingDate(date) ||
    !validBookingDate(dueAt) ||
    (paidAt && !validBookingDate(paidAt))
  )
    throw new Error("Enter a valid accounting date.");
  const vendorId = String(source.vendorId || "");
  if (
    (vendorId &&
      !db.replica.records.vendors.some((vendor) => vendor.id === vendorId)) ||
    (kind === "Purchase order" && !vendorId)
  )
    throw new Error("Choose a vendor for the purchase order.");
  if (
    source.workOrderId &&
    !db.workOrders.some((order) => order.id === source.workOrderId)
  )
    throw new Error("The linked record is unavailable.");
  if (
    source.employeeId &&
    !db.replica.records.employees.some(
      (employee) => employee.id === source.employeeId,
    )
  )
    throw new Error("Choose a valid employee.");
  const attachments = Array.isArray(body.attachments)
    ? body.attachments
    : accountingAttachments(source);
  if (
    new Set(attachments.map((file) => file.id)).size !== attachments.length ||
    attachments.some((file) => {
      const match =
        typeof file.dataUrl === "string" &&
        file.dataUrl.match(/^data:([\w.+\/-]+);base64,([A-Za-z0-9+/]*={0,2})$/);
      return (
        !file.id ||
        !file.name?.trim() ||
        !match ||
        !Number.isSafeInteger(file.size) ||
        file.size < 0 ||
        Math.floor((match[2].length * 3) / 4) -
          (match[2].endsWith("==") ? 2 : match[2].endsWith("=") ? 1 : 0) !==
          file.size
      );
    })
  )
    throw new Error("Choose valid accounting attachments.");
  const number = String(source.number || nextAccountingNumber(db, kind)).trim();
  if (
    db.replica.records.accounting.some(
      (record) =>
        record.id !== current?.id &&
        String(record.number).toLowerCase() === number.toLowerCase(),
    )
  )
    throw new Error("A document with this number already exists.");
  let status = String(
    body.status ??
      current?.status ??
      (kind === "Purchase order"
        ? "Draft"
        : paidAmount >= amount + tax
          ? "Paid"
          : "Unpaid"),
  );
  if (
    ![
      "Draft",
      "Reviewed",
      "Sent",
      "Ordered",
      "Receiving",
      "Received",
      "Unpaid",
      "Paid",
    ].includes(status)
  )
    throw new Error("Choose a valid accounting status.");
  if (current?.status === "Received" && kind !== "Purchase")
    throw new Error("A received purchase must stay a purchase.");
  if (!["Purchase", "Purchase order"].includes(kind) && status === "Received")
    throw new Error("Only purchases can be received into stock.");
  if (["Expense", "Income"].includes(kind))
    status = paidAmount >= amount + tax ? "Paid" : "Unpaid";
  return {
    ...current,
    id: current?.id || `accounting-${crypto.randomUUID()}`,
    createdAt: current?.createdAt || localDate(),
    updatedAt: new Date().toISOString(),
    version: Number(current?.version || 0) + 1,
    number,
    kind: status === "Received" ? "Purchase" : kind,
    vendorId,
    workOrderId: String(source.workOrderId || ""),
    employeeId: String(source.employeeId || ""),
    category: String(source.category || "Other"),
    date,
    dueAt,
    paidAt,
    amount,
    lineSubtotal,
    otherCosts,
    tax,
    paidAmount,
    paymentStatus:
      paidAmount >= amount + tax
        ? "Paid"
        : paidAmount > 0
          ? "Partially paid"
          : "Unpaid",
    status,
    items: JSON.stringify(lines),
    partId: lines[0].partId,
    quantity: lines[0].quantity,
    poNumber: String(source.poNumber || ""),
    invoiceNumber: String(source.invoiceNumber || ""),
    paymentMethod: String(source.paymentMethod || "Cash"),
    notes: String(source.notes || ""),
    confidential: source.confidential === true,
    attachments: JSON.stringify(attachments),
    operationRequestId: String(
      source.operationRequestId || body.requestId || "",
    ),
  };
}
export function accountingMovements(
  db: Database,
  record: DemoRecord,
  sign: number,
) {
  return record.status === "Received"
    ? accountingLines(record, db).map((line) => ({
        partId: line.partId,
        quantity: sign * line.quantity,
      }))
    : [];
}
export function applyAccountingAction(
  db: Database,
  record: DemoRecord,
  action: string,
) {
  if (action === "receive") {
    if (record.status === "Received") return;
    if (!["Purchase", "Purchase order"].includes(String(record.kind)))
      throw new Error("Only purchases can be received into stock.");
    const lines = accountingLines(record, db);
    if (
      !lines.length ||
      lines.some(
        (line) =>
          !line.partId || line.quantity <= 0 || !Number.isFinite(line.quantity),
      ) ||
      !applyStockMovements(
        db,
        lines.map((line) => ({ partId: line.partId, quantity: line.quantity })),
      )
    )
      throw new Error(
        "The inventory adjustment is invalid or would make stock negative.",
      );
    record.status = "Received";
    record.kind = "Purchase";
    record.receivedAt = new Date().toISOString();
    recordPurchaseCosts(db, record);
  } else if (action === "start-receiving") {
    if (
      !["Purchase", "Purchase order"].includes(String(record.kind)) ||
      record.status === "Received"
    )
      throw new Error("Choose an open purchase order.");
    if (record.status === "Receiving") return;
    record.receivingFrom = String(record.status);
    record.status = "Receiving";
    record.receivingAt = new Date().toISOString();
  } else if (action === "cancel-receiving") {
    if (record.status !== "Receiving") return;
    record.status = String(record.receivingFrom || "Draft");
  } else if (action === "pay") {
    if (accountingBalance(record) === 0) return;
    record.paidAmount = accountingTotal(record);
    record.paymentStatus = "Paid";
    record.paidAt = localDate();
    if (record.status !== "Received" && record.kind !== "Purchase order")
      record.status = "Paid";
  } else if (action === "review") {
    if (record.kind !== "Purchase order" || record.status === "Received")
      throw new Error("Choose an open purchase order.");
    if (record.status === "Reviewed" || record.status === "Sent") return;
    record.status = "Reviewed";
    record.reviewedAt = new Date().toISOString();
  } else if (action === "send") {
    if (record.kind !== "Purchase order" || record.status === "Received")
      throw new Error("Choose an open purchase order.");
    if (record.status === "Sent") return;
    if (!record.vendorId)
      throw new Error("Choose a vendor for the purchase order.");
    record.status = "Sent";
    record.sentAt = new Date().toISOString();
  } else throw new Error("Action unavailable.");
  record.version = Number(record.version || 1) + 1;
  record.updatedAt = new Date().toISOString();
}
