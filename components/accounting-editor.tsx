"use client";
import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import {
  accountingAttachments,
  accountingLines,
  accountingPaid,
  nextAccountingNumber,
  type AccountingLine,
} from "@/lib/accounting";
import { localDate, money } from "@/lib/format";
import { roundMoney } from "@/lib/payments";
import { coreFields, paymentMethods, type DemoRecord } from "@/lib/replica";
import type { Part } from "@/lib/types";
import { hasAccess } from "@/lib/session";
import { useSession } from "./session-provider";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Dialog, Field, TableRegion } from "./ui";
import { RecordForm } from "./record-form";
import { ProcurementDialog } from "./procurement-dialog";

export function AccountingEditor({
  record,
  initial,
  onClose,
  onSaved,
}: {
  record?: DemoRecord;
  initial?: Partial<DemoRecord>;
  onClose: () => void;
  onSaved: (record: DemoRecord) => void;
}) {
  const { db, reload } = useWorkspace();
  const { session } = useSession();
  const { t } = useI18n();
  const openedVersion = useRef(Number(record?.version || 1));
  const [fields, setFields] = useState(() => ({
    kind: String(record?.kind || initial?.kind || "Expense"),
    number: String(
      record?.number ||
        initial?.number ||
        nextAccountingNumber(db, String(initial?.kind || "Expense")),
    ),
    vendorId: String(record?.vendorId || initial?.vendorId || ""),
    employeeId: String(record?.employeeId || ""),
    category: String(
      record?.category ||
        initial?.category ||
        (["Purchase", "Purchase order"].includes(String(initial?.kind))
          ? "Parts"
          : "Other"),
    ),
    date: String(record?.date || localDate()),
    dueAt: String(record?.dueAt || localDate()),
    paidAt: String(record?.paidAt || localDate()),
    paymentMethod: String(record?.paymentMethod || "Cash"),
    poNumber: String(record?.poNumber || ""),
    invoiceNumber: String(record?.invoiceNumber || ""),
    notes: String(record?.notes || initial?.notes || ""),
    status: String(record?.status || "Draft"),
    confidential: record?.confidential === true,
    paidAmount: record ? accountingPaid(record) : 0,
    otherCosts: Number(record?.otherCosts || 0),
  }));
  const [lines, setLines] = useState<AccountingLine[]>(() => {
    if (record) return accountingLines(record, db);
    const part = db.parts.find((part) => part.id === initial?.partId);
    return [
      {
        id: crypto.randomUUID(),
        name: part?.name || "",
        partId: part?.id || "",
        quantity: Number(initial?.quantity || 1),
        cost: part?.cost || 0,
        taxRate: Number(db.replica.preferences.taxRate || 0),
      },
    ];
  });
  const [attachments, setAttachments] = useState(() =>
    record ? accountingAttachments(record) : [],
  );
  const [busy, setBusy] = useState(false),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState("");
  const [manualPart, setManualPart] = useState(false),
    [catalog, setCatalog] = useState(false);
  const [extracted, setExtracted] = useState<{
    vendorId: string;
    invoiceNumber: string;
    notes: string;
    items: AccountingLine[];
  }>();
  const requestId = useRef("");
  const isPurchase = ["Purchase", "Purchase order"].includes(fields.kind);
  const amount = roundMoney(
    lines.reduce((sum, line) => sum + line.quantity * line.cost, 0) +
      fields.otherCosts,
  );
  const tax = roundMoney(
    lines.reduce(
      (sum, line) => sum + (line.quantity * line.cost * line.taxRate) / 100,
      0,
    ),
  );
  function lineChange(id: string, change: Partial<AccountingLine>) {
    setLines((current) =>
      current.map((line) => (line.id === id ? { ...line, ...change } : line)),
    );
  }
  function addPart(part: Part) {
    setLines((current) => [
      ...current.filter((line) => line.partId || line.name),
      {
        id: crypto.randomUUID(),
        name: part.name,
        partId: part.id,
        quantity: 1,
        cost: part.cost,
        taxRate: Number(db.replica.preferences.taxRate || 0),
      },
    ]);
  }
  async function upload(files: FileList | null) {
    if (!files) return;
    setUploading(true);
    setError("");
    try {
      const results = await Promise.all(
        Array.from(files).map(async (file) => {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () =>
              reject(new Error("Could not read the file."));
            reader.readAsDataURL(file);
          });
          return {
            id: crypto.randomUUID(),
            name: file.name,
            size: file.size,
            mime: file.type || "application/octet-stream",
            dataUrl,
            createdAt: new Date().toISOString(),
          };
        }),
      );
      setAttachments((current) => [...current, ...results]);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not read the file.",
      );
    } finally {
      setUploading(false);
    }
  }
  return (
    <Dialog
      title={record ? "Edit accounting document" : "New accounting document"}
      wide
      onClose={onClose}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          requestId.current ||= crypto.randomUUID();
          try {
            const saved = await api<DemoRecord>(
              record
                ? `/accounting/documents/${record.id}`
                : "/accounting/documents",
              {
                method: record ? "PATCH" : "POST",
                body: JSON.stringify({
                  ...fields,
                  items: lines,
                  attachments,
                  workOrderId:
                    record?.workOrderId || initial?.workOrderId || "",
                  requestId: requestId.current,
                  expectedVersion: openedVersion.current,
                }),
              },
            );
            await reload();
            onSaved(saved);
          } catch (error) {
            setError(
              error instanceof Error
                ? error.message
                : "Could not save changes.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dialog-body accounting-editor">
          <div className="form-grid">
            <Field label={t("Type")}>
              <select
                disabled={record?.status === "Received"}
                value={fields.kind}
                onChange={(event) => {
                  const kind = event.target.value;
                  setFields({
                    ...fields,
                    kind,
                    number: record
                      ? fields.number
                      : nextAccountingNumber(db, kind),
                    status: kind === "Purchase order" ? "Draft" : "Unpaid",
                  });
                }}
              >
                {["Expense", "Purchase", "Purchase order", "Income"].map(
                  (kind) => (
                    <option key={kind} value={kind}>
                      {t(kind)}
                    </option>
                  ),
                )}
              </select>
            </Field>
            <Field label={`${t("Document number")} *`}>
              <input
                required
                value={fields.number}
                onChange={(event) =>
                  setFields({ ...fields, number: event.target.value })
                }
              />
            </Field>
            <Field
              label={`${t("Vendor")}${fields.kind === "Purchase order" ? " *" : ""}`}
            >
              <select
                required={fields.kind === "Purchase order"}
                value={fields.vendorId}
                onChange={(event) =>
                  setFields({ ...fields, vendorId: event.target.value })
                }
              >
                <option value="">{t("Select…")}</option>
                {db.replica.records.vendors.map((vendor) => (
                  <option key={vendor.id} value={vendor.id}>
                    {String(vendor.name)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Category")}>
              <select
                value={fields.category}
                onChange={(event) =>
                  setFields({ ...fields, category: event.target.value })
                }
              >
                {[
                  "Parts",
                  "Rent",
                  "Utilities",
                  "Equipment",
                  "Salary",
                  "Other",
                ].map((value) => (
                  <option key={value} value={value}>
                    {t(value)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={`${t("Date")} *`}>
              <input
                type="date"
                required
                value={fields.date}
                onChange={(event) =>
                  setFields({ ...fields, date: event.target.value })
                }
              />
            </Field>
            <Field label={t("Due date")}>
              <input
                type="date"
                required
                value={fields.dueAt}
                onChange={(event) =>
                  setFields({ ...fields, dueAt: event.target.value })
                }
              />
            </Field>
            <Field label={t("PO number")}>
              <input
                value={fields.poNumber}
                onChange={(event) =>
                  setFields({ ...fields, poNumber: event.target.value })
                }
              />
            </Field>
            <Field label={t("Invoice number")}>
              <input
                value={fields.invoiceNumber}
                onChange={(event) =>
                  setFields({ ...fields, invoiceNumber: event.target.value })
                }
              />
            </Field>
            {fields.category === "Salary" && (
              <Field label={t("Employee")}>
                <select
                  value={fields.employeeId}
                  onChange={(event) =>
                    setFields({ ...fields, employeeId: event.target.value })
                  }
                >
                  <option value="">{t("Select…")}</option>
                  {db.replica.records.employees.map((employee) => (
                    <option value={employee.id} key={employee.id}>
                      {String(employee.name)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          <h3>{t("Line items")}</h3>
          <TableRegion label="Accounting line items">
            <table className="data-table accounting-lines">
              <thead>
                <tr>
                  {[
                    isPurchase ? "Part" : "Description",
                    "Quantity",
                    "Unit cost",
                    "Tax rate (%)",
                    "Amount",
                    "Actions",
                  ].map((label) => (
                    <th key={label} scope="col">
                      {t(label)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => (
                  <tr key={line.id}>
                    <td>
                      {isPurchase ? (
                        <select
                          required
                          aria-label={`${t("Part")} ${index + 1}`}
                          value={line.partId}
                          onChange={(event) => {
                            const part = db.parts.find(
                              (part) => part.id === event.target.value,
                            );
                            if (part)
                              lineChange(line.id, {
                                partId: part.id,
                                name: part.name,
                                cost: part.cost,
                              });
                          }}
                        >
                          <option value="">{t("Select…")}</option>
                          {db.parts.map((part) => (
                            <option key={part.id} value={part.id}>
                              {part.sku} · {part.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          required
                          aria-label={`${t("Description")} ${index + 1}`}
                          value={line.name}
                          onChange={(event) =>
                            lineChange(line.id, { name: event.target.value })
                          }
                        />
                      )}
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        required
                        aria-label={`${t("Quantity")} ${index + 1}`}
                        value={line.quantity}
                        onChange={(event) =>
                          lineChange(line.id, {
                            quantity: Number(event.target.value),
                          })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        required
                        aria-label={`${t("Unit cost")} ${index + 1}`}
                        value={line.cost}
                        onChange={(event) =>
                          lineChange(line.id, {
                            cost: Number(event.target.value),
                          })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="any"
                        required
                        aria-label={`${t("Tax rate (%)")} ${index + 1}`}
                        value={line.taxRate}
                        onChange={(event) =>
                          lineChange(line.id, {
                            taxRate: Number(event.target.value),
                          })
                        }
                      />
                    </td>
                    <td>{money(line.quantity * line.cost)}</td>
                    <td>
                      <button
                        className="icon-button"
                        type="button"
                        disabled={lines.length === 1}
                        aria-label={`${t("Delete line")} ${index + 1}`}
                        onClick={() =>
                          setLines(lines.filter((row) => row.id !== line.id))
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableRegion>
          <div className="record-actions">
            <button
              type="button"
              className="button"
              onClick={() =>
                setLines([
                  ...lines,
                  {
                    id: crypto.randomUUID(),
                    name: "",
                    partId: "",
                    quantity: 1,
                    cost: 0,
                    taxRate: Number(db.replica.preferences.taxRate || 0),
                  },
                ])
              }
            >
              <Plus size={15} />
              {t(isPurchase ? "Add from inventory" : "Add line item")}
            </button>
            {isPurchase && hasAccess(session, "Inventory", "Create") && (
              <>
                <button
                  type="button"
                  className="button"
                  onClick={() => setManualPart(true)}
                >
                  {t("Add Part Manually")}
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() => setCatalog(true)}
                >
                  {t("Order Parts")}
                </button>
              </>
            )}
          </div>
          {isPurchase && (
            <Field label={t("Other costs (shipping)")}>
              <input
                type="number"
                min="0"
                step="any"
                value={fields.otherCosts}
                onChange={(event) =>
                  setFields({
                    ...fields,
                    otherCosts: Number(event.target.value),
                  })
                }
              />
            </Field>
          )}
          <div className="accounting-totals">
            <span>
              {t("Subtotal")} <strong>{money(amount)}</strong>
            </span>
            <span>
              {t("Tax")} <strong>{money(tax)}</strong>
            </span>
            <span>
              {t("Total")} <strong>{money(amount + tax)}</strong>
            </span>
            <span>
              {t("Balance due")}{" "}
              <strong>
                {money(Math.max(0, amount + tax - fields.paidAmount))}
              </strong>
            </span>
          </div>
          <div className="form-grid">
            <Field label={t("Paid amount")}>
              <input
                type="number"
                min="0"
                max={amount + tax}
                step="any"
                value={fields.paidAmount}
                onChange={(event) =>
                  setFields({
                    ...fields,
                    paidAmount: Number(event.target.value),
                  })
                }
              />
            </Field>
            <Field label={t("Payment method")}>
              <select
                value={fields.paymentMethod}
                onChange={(event) =>
                  setFields({ ...fields, paymentMethod: event.target.value })
                }
              >
                {paymentMethods.map((value) => (
                  <option value={value} key={value}>
                    {t(value)}
                  </option>
                ))}
              </select>
            </Field>
            {fields.paidAmount > 0 && (
              <Field label={t("Paid Date")}>
                <input
                  type="date"
                  required
                  value={fields.paidAt}
                  onChange={(event) =>
                    setFields({ ...fields, paidAt: event.target.value })
                  }
                />
              </Field>
            )}
          </div>
          {hasAccess(session, "Accounting", "Delete") && (
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={fields.confidential}
                onChange={(event) =>
                  setFields({ ...fields, confidential: event.target.checked })
                }
              />
              {t("Mark as Confidential")}
            </label>
          )}
          <Field label={t("Notes")}>
            <textarea
              rows={3}
              value={fields.notes}
              onChange={(event) =>
                setFields({ ...fields, notes: event.target.value })
              }
            />
          </Field>
          <Field label={t("Attach Image/File")}>
            <span className="button accounting-file-picker">
              <input
                aria-label={t("Attach Image/File")}
                type="file"
                multiple
                disabled={busy || uploading}
                onChange={(event) => {
                  void upload(event.target.files);
                  event.target.value = "";
                }}
              />
              <span aria-hidden="true">{t("Choose files")}</span>
            </span>
          </Field>
          {uploading && <p role="status">{t("Reading attachments…")}</p>}
          {attachments.map((file) => (
            <div className="accounting-attachment" key={file.id}>
              <a href={file.dataUrl} download={file.name}>
                {file.name}
              </a>
              <span>{Math.ceil(file.size / 1024)} KB</span>
              <button
                type="button"
                className="icon-button"
                aria-label={`${t("Remove")} ${file.name}`}
                onClick={() =>
                  setAttachments(
                    attachments.filter((row) => row.id !== file.id),
                  )
                }
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          {!isPurchase && (
            <button
              className="button"
              type="button"
              disabled={busy || uploading || !attachments.length}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  setExtracted(
                    await api("/accounting/extract", {
                      method: "POST",
                      body: JSON.stringify({
                        name: attachments[0].name,
                        dataUrl: attachments[0].dataUrl,
                      }),
                    }),
                  );
                } catch (error) {
                  setError(
                    error instanceof Error
                      ? error.message
                      : "Could not read the receipt.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("Extract receipt with mock AI")}
            </button>
          )}
          {error && (
            <p className="form-error" role="alert">
              {t(error)}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          <button className="button" type="button" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button className="button primary" disabled={busy || uploading}>
            {t(busy ? "Saving…" : "Save changes")}
          </button>
        </div>
      </form>
      {manualPart && (
        <RecordForm
          title="Add Part Manually"
          fields={coreFields.parts}
          initial={{
            stock: 0,
            minimum: 0,
            notes: "採購單新增零件，待到貨驗收入庫。",
          }}
          onClose={() => setManualPart(false)}
          onSave={async (values) => {
            const part = await api<Part>("/editor/parts", {
              method: "POST",
              body: JSON.stringify(values),
            });
            await reload();
            addPart(part);
            setManualPart(false);
          }}
        />
      )}
      {catalog && (
        <ProcurementDialog
          vendorId={fields.vendorId}
          onClose={() => setCatalog(false)}
          onSelect={(vendorId, items) => {
            setFields({ ...fields, vendorId });
            setLines((current) => [
              ...current.filter((line) => line.partId || line.name),
              ...items,
            ]);
          }}
        />
      )}
      {extracted && (
        <Dialog
          title="Review extracted receipt"
          onClose={() => setExtracted(undefined)}
        >
          <div className="dialog-body">
            <p>{extracted.notes}</p>
            {extracted.items.map((line) => (
              <p key={line.id}>
                {line.name} · {line.quantity} × {money(line.cost)}
              </p>
            ))}
          </div>
          <div className="dialog-footer">
            <button
              type="button"
              className="button"
              onClick={() => setExtracted(undefined)}
            >
              {t("Cancel")}
            </button>
            <button
              type="button"
              className="button primary"
              onClick={() => {
                setLines(extracted.items);
                setFields({
                  ...fields,
                  vendorId: extracted.vendorId,
                  invoiceNumber: extracted.invoiceNumber,
                  notes: extracted.notes,
                });
                setExtracted(undefined);
              }}
            >
              {t("Apply extracted items")}
            </button>
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}
