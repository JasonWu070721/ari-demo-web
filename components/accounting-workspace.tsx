"use client";
import { InventoryCostHistory } from "./inventory-cost-history";

import Link from "next/link";
import { Suspense, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import {
  Check,
  FileCheck,
  Plus,
  Send,
  ShoppingCart,
  Truck,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  accountingAttachments,
  accountingLines,
  accountingBalance,
  accountingPaid,
  accountingTotal,
} from "@/lib/accounting";
import { hasAccess } from "@/lib/session";
import { localDate, money } from "@/lib/format";
import { readDateFilter, type DateFilter } from "@/lib/workspace-navigation";
import type { DemoRecord } from "@/lib/replica";
import { useI18n } from "./i18n-provider";
import { useSession } from "./session-provider";
import { useWorkspace } from "./workspace-provider";
import { PurchaseReceiving } from "./purchase-receiving";
import { AccountingEditor } from "./accounting-editor";
import { ProcurementDialog } from "./procurement-dialog";
import { TemplateFrame } from "./template-preview";
import { RecordGrid, type GridColumn } from "./record-grid";
import { Badge, Dialog, PageHeading, TableRegion } from "./ui";

function AccountingPreview({ record }: { record: DemoRecord }) {
  const { locale, t } = useI18n();
  const { data, error } = useSWR<{ html: string }>(
    `/accounting/${record.id}/preview?locale=${locale}&version=${record.version || 1}`,
    (path: string) => api<{ html: string }>(path),
  );
  if (error)
    return (
      <p className="form-error" role="alert">
        {t(error.message)}
      </p>
    );
  return data ? (
    <TemplateFrame html={data.html} controls title="Purchase preview" />
  ) : (
    <p role="status">{t("Loading preview…")}</p>
  );
}

export function AccountingWorkspace() {
  return (
    <Suspense>
      <AccountingQuery />
    </Suspense>
  );
}
function AccountingQuery() {
  const query = useSearchParams();
  return (
    <AccountingContent
      key={query.toString()}
      documentId={query.get("document") || ""}
      purchaseParts={query.get("purchase") === "1"}
      initialTab={query.get("tab") || "Expenses"}
      initialDateFilter={readDateFilter(query)}
    />
  );
}
function AccountingContent({
  documentId,
  purchaseParts,
  initialTab,
  initialDateFilter,
}: {
  documentId: string;
  purchaseParts: boolean;
  initialTab: string;
  initialDateFilter: DateFilter;
}) {
  const { db, reload, notify, inspect } = useWorkspace();
  const { session } = useSession();
  const { t } = useI18n();
  const initialRecord = db.replica.records.accounting.find(
    (record) => record.id === documentId,
  );
  const [tab, setTab] = useState(
    initialRecord?.kind === "Income"
      ? "Income"
      : initialRecord && initialRecord.kind !== "Expense"
        ? "Purchases"
        : ["Expenses", "Purchases", "Income"].includes(initialTab)
          ? initialTab
          : "Expenses",
  );
  const [dueOnly, setDueOnly] = useState(false);
  const [mode, setMode] = useState<{
    kind: "view" | "edit" | "new";
    id?: string;
    type?: string;
  } | null>(initialRecord ? { kind: "view", id: initialRecord.id } : null);
  const [procurement, setProcurement] = useState(purchaseParts);
  const [receivingId, setReceivingId] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const operation = useRef<{ key: string; id: string }>({ key: "", id: "" });
  const canCreate = hasAccess(session, "Accounting", "Create"),
    canEdit = hasAccess(session, "Accounting", "Edit");
  const rows = db.replica.records.accounting;
  const current = rows.find((row) => row.id === mode?.id);
  const visible = rows.filter(
    (row) =>
      (tab === "Expenses"
        ? row.kind === "Expense"
        : tab === "Income"
          ? row.kind === "Income"
          : ["Purchase", "Purchase order"].includes(String(row.kind))) &&
      (!dueOnly ||
        (accountingBalance(row) > 0 &&
          String(row.dueAt || row.date) <= localDate())),
  );
  const vendorName = (row: DemoRecord) =>
    String(
      db.replica.records.vendors.find((vendor) => vendor.id === row.vendorId)
        ?.name || "",
    );
  const columns: GridColumn<DemoRecord>[] = [
    {
      key: "number",
      label: "Document number",
      value: (row) => String(row.number),
    },
    { key: "kind", label: "Type", value: (row) => String(row.kind) },
    { key: "vendor", label: "Vendor", value: vendorName },
    {
      key: "date",
      label: "Date",
      value: (row) => String(row.date),
      kind: "date",
    },
    {
      key: "amount",
      label: "Amount",
      value: (row) => Number(row.amount),
      kind: "money",
    },
    {
      key: "tax",
      label: "Tax",
      value: (row) => Number(row.tax || 0),
      kind: "money",
    },
    { key: "total", label: "Total", value: accountingTotal, kind: "money" },
    { key: "paid", label: "Paid", value: accountingPaid, kind: "money" },
    {
      key: "balance",
      label: "Balance due",
      value: accountingBalance,
      kind: "money",
    },
    {
      key: "status",
      label: "Status",
      value: (row) => String(row.status),
      kind: "status",
    },
    {
      key: "paymentStatus",
      label: "Payment status",
      value: (row) => String(row.paymentStatus || row.status),
      kind: "status",
    },
    {
      key: "dueAt",
      label: "Due date",
      value: (row) => String(row.dueAt || row.date),
      kind: "date",
    },
    {
      key: "poNumber",
      label: "PO number",
      value: (row) => String(row.poNumber || ""),
    },
    {
      key: "invoiceNumber",
      label: "Invoice number",
      value: (row) => String(row.invoiceNumber || ""),
    },
    { key: "notes", label: "Notes", value: (row) => String(row.notes || "") },
  ];
  async function act(row: DemoRecord, action: string) {
    setBusy(true);
    setError("");
    const key = `${row.id}:${action}:${row.version || 1}`;
    if (operation.current.key !== key)
      operation.current = { key, id: crypto.randomUUID() };
    try {
      await api(`/accounting/${row.id}/actions`, {
        method: "POST",
        body: JSON.stringify({
          action,
          expectedVersion: Number(row.version || 1),
          requestId: operation.current.id,
        }),
      });
      await reload();
      notify(
        action === "send"
          ? "Purchase order sent to vendor in the mock workflow."
          : action === "receive"
            ? "Stock received and inventory updated."
            : "Changes saved.",
      );
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    } finally {
      setBusy(false);
    }
  }
  function actions(row: DemoRecord) {
    if (!canEdit) return null;
    return (
      <>
        {row.kind === "Purchase order" &&
          !["Reviewed", "Sent", "Receiving"].includes(String(row.status)) && (
            <button
              className="button small"
              disabled={busy}
              onClick={() => void act(row, "review")}
            >
              <FileCheck size={14} />
              {t("Review purchase order")}
            </button>
          )}
        {row.kind === "Purchase order" &&
          !["Sent", "Receiving"].includes(String(row.status)) && (
            <button
              className="button small"
              disabled={busy}
              onClick={() => void act(row, "send")}
            >
              <Send size={14} />
              {t("Send to vendor")}
            </button>
          )}
        {["Purchase", "Purchase order"].includes(String(row.kind)) &&
          row.status !== "Received" && (
            <button
              className="button small"
              disabled={busy}
              onClick={async () => {
                if (row.status === "Receiving") {
                  setReceivingId(row.id);
                  return;
                }
                setBusy(true);
                setError("");
                try {
                  await api(`/accounting/${row.id}/actions`, {
                    method: "POST",
                    body: JSON.stringify({
                      action: "start-receiving",
                      expectedVersion: Number(row.version || 1),
                      requestId: crypto.randomUUID(),
                    }),
                  });
                  await reload();
                  setReceivingId(row.id);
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
              <Truck size={14} />
              {t("Receive stock")}
            </button>
          )}
        {accountingBalance(row) > 0 && (
          <button
            className="button small"
            disabled={busy}
            onClick={() => void act(row, "pay")}
          >
            <Check size={14} />
            {t("Mark as paid")}
          </button>
        )}
      </>
    );
  }
  return (
    <div className="page-enter">
      <PageHeading title="Accounting" description="">
        {canCreate && hasAccess(session, "Inventory", "Create") && (
          <button className="button" onClick={() => setProcurement(true)}>
            <ShoppingCart size={16} />
            {t("Purchase Parts")}
          </button>
        )}
        {canCreate && (
          <button
            className="button primary"
            onClick={() => {
              setError("");
              setMode({
                kind: "new",
                type:
                  tab === "Income"
                    ? "Income"
                    : tab === "Purchases"
                      ? "Purchase order"
                      : "Expense",
              });
            }}
          >
            <Plus size={16} />
            {t(
              tab === "Purchases"
                ? "New purchase order"
                : tab === "Income"
                  ? "New income"
                  : "New expense",
            )}
          </button>
        )}
      </PageHeading>
      <div className="metric-strip">
        {[
          {
            label: "Expenses",
            value: rows
              .filter((row) => !row.archived && row.kind === "Expense")
              .reduce((sum, row) => sum + accountingTotal(row), 0),
          },
          {
            label: "Purchases",
            value: rows
              .filter((row) => !row.archived && row.kind === "Purchase")
              .reduce((sum, row) => sum + accountingTotal(row), 0),
          },
          {
            label: "Accounts payable",
            value: rows
              .filter(
                (row) =>
                  !row.archived &&
                  ["Expense", "Purchase"].includes(String(row.kind)),
              )
              .reduce((sum, row) => sum + accountingBalance(row), 0),
          },
        ].map((metric) => (
          <div key={metric.label}>
            <small>{t(metric.label)}</small>
            <strong>{money(metric.value)}</strong>
          </div>
        ))}
      </div>
      <div className="accounting-navigation">
        <div className="module-tabs">
          {["Expenses", "Purchases", "Income"].map((value) => (
            <button
              key={value}
              className={tab === value ? "active" : ""}
              onClick={() => setTab(value)}
            >
              {t(value)}
            </button>
          ))}
        </div>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={dueOnly}
            onChange={(event) => setDueOnly(event.target.checked)}
          />
          {t("Due Only")}
        </label>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      <RecordGrid
        key={tab}
        id={`accounting-${tab}`}
        title={tab}
        rows={visible}
        columns={columns}
        dateValue={(row) => String(row.date || row.createdAt)}
        initialInterval={initialDateFilter.interval}
        initialFrom={initialDateFilter.from}
        initialTo={initialDateFilter.to}
        initialColumns={[
          "number",
          "vendor",
          "date",
          "total",
          "paid",
          "balance",
          "status",
        ]}
        onOpen={(row) => {
          setError("");
          setMode({ kind: "view", id: row.id });
        }}
        onEdit={
          canEdit ? (row) => setMode({ kind: "edit", id: row.id }) : undefined
        }
        deleteResource={
          hasAccess(session, "Accounting", "Delete") ? "accounting" : undefined
        }
      />
      {mode?.kind === "new" && (
        <AccountingEditor
          initial={{ kind: mode.type || "Expense" }}
          onClose={() => setMode(null)}
          onSaved={(record) => {
            setTab(
              record.kind === "Expense"
                ? "Expenses"
                : record.kind === "Income"
                  ? "Income"
                  : "Purchases",
            );
            setMode({ kind: "view", id: record.id });
            notify("Changes saved.");
          }}
        />
      )}
      {mode?.kind === "edit" && current && (
        <AccountingEditor
          record={current}
          onClose={() => setMode({ kind: "view", id: current.id })}
          onSaved={(record) => {
            setMode({ kind: "view", id: record.id });
            notify("Changes saved.");
          }}
        />
      )}
      {mode?.kind === "view" && current && (
        <Dialog
          title={String(current.number)}
          wide
          onClose={() => setMode(null)}
        >
          <div className="dialog-body accounting-detail">
            <div className="record-detail-top">
              <span>
                {t(String(current.kind))} · {vendorName(current)}
              </span>
              <Badge status={String(current.status)} />
            </div>
            {["Purchase", "Purchase order"].includes(String(current.kind)) && (
              <ol className="purchase-progress">
                {["Created", "Receiving", "Received"].map((stage, index) => (
                  <li
                    key={stage}
                    className={
                      (current.status === "Received"
                        ? 2
                        : current.status === "Receiving"
                          ? 1
                          : 0) >= index
                        ? "complete"
                        : ""
                    }
                  >
                    {t(stage)}
                  </li>
                ))}
              </ol>
            )}
            <div className="record-actions">
              {canEdit && (
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => setMode({ kind: "edit", id: current.id })}
                >
                  {t("Edit document")}
                </button>
              )}
              {actions(current)}
            </div>
            {error && (
              <p className="form-error" role="alert">
                {t(error)}
              </p>
            )}
            <div className="accounting-totals">
              <span>
                {t("Total")} <strong>{money(accountingTotal(current))}</strong>
              </span>
              <span>
                {t("Paid")} <strong>{money(accountingPaid(current))}</strong>
              </span>
              <span>
                {t("Balance due")}{" "}
                <strong>{money(accountingBalance(current))}</strong>
              </span>
            </div>
            {current.workOrderId && (
              <button
                className="button small"
                onClick={() => {
                  setMode(null);
                  inspect("work-order", String(current.workOrderId));
                }}
              >
                {t("Open work order")}
              </button>
            )}
            {current.confidential === true && (
              <p className="accounting-confidential">
                {t("Confidential · Accounting/Delete permission required")}
              </p>
            )}
            {current.orderedItems && (
              <section className="detail-section">
                <h3>{t("Receiving comparison")}</h3>
                <TableRegion label="Receiving comparison">
                  <table className="data-table">
                    <thead>
                      <tr>
                        {[
                          "Part",
                          "Ordered quantity",
                          "Received quantity",
                          "Confirmed unit cost",
                        ].map((label) => (
                          <th key={label}>{t(label)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {accountingLines({ items: current.orderedItems }, db).map(
                        (line) => {
                          const received = accountingLines(current, db).find(
                            (row) => row.id === line.id,
                          );
                          return (
                            <tr key={line.id}>
                              <td>{line.name}</td>
                              <td>{line.quantity}</td>
                              <td>{received?.quantity || 0}</td>
                              <td>{received ? money(received.cost) : "—"}</td>
                            </tr>
                          );
                        },
                      )}
                    </tbody>
                  </table>
                </TableRegion>
              </section>
            )}
            <InventoryCostHistory purchaseId={current.id} />
            <AccountingPreview record={current} />
            {accountingAttachments(current).map((file) => (
              <a
                className="accounting-attachment"
                key={file.id}
                href={file.dataUrl}
                download={file.name}
              >
                {file.name}
              </a>
            ))}
            {current.sentAt && (
              <p>
                {t("Sent to vendor")} · {String(current.sentAt)}
              </p>
            )}
          </div>
          <div className="dialog-footer">
            <Link className="button" href="/vendors/">
              {t("Vendors")}
            </Link>
            <button className="button" onClick={() => setMode(null)}>
              {t("Close")}
            </button>
          </div>
        </Dialog>
      )}
      {receivingId && rows.find((row) => row.id === receivingId) && (
        <PurchaseReceiving
          record={rows.find((row) => row.id === receivingId)!}
          onClose={() => setReceivingId("")}
        />
      )}
      {procurement && (
        <ProcurementDialog
          onClose={() => setProcurement(false)}
          onComplete={(records) => {
            setTab("Purchases");
            if (records[0]) setMode({ kind: "view", id: records[0].id });
          }}
        />
      )}
    </div>
  );
}
