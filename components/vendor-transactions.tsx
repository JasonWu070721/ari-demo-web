"use client";

import Link from "next/link";
import { useState } from "react";
import {
  accountingBalance,
  accountingPaid,
  accountingTotal,
} from "@/lib/accounting";
import { downloadExcel } from "@/lib/report-export";
import { money } from "@/lib/format";
import type { DemoRecord } from "@/lib/replica";
import { hasAccess } from "@/lib/session";
import { AccountingEditor } from "./accounting-editor";
import { RecordGrid, type GridColumn } from "./record-grid";
import { useWorkspace } from "./workspace-provider";
import { useSession } from "./session-provider";
import { useI18n } from "./i18n-provider";

export function VendorTransactions({ vendor }: { vendor: DemoRecord }) {
  const { db } = useWorkspace(),
    { session } = useSession(),
    { t } = useI18n();
  const [tab, setTab] = useState("Expenses"),
    [creating, setCreating] = useState(false),
    [exporting, setExporting] = useState(false),
    [error, setError] = useState("");
  if (!hasAccess(session, "Accounting")) return null;
  const transactions = db.replica.records.accounting.filter(
    (row) => !row.archived && row.vendorId === vendor.id,
  );
  const rows = transactions.filter((row) =>
    tab === "Expenses"
      ? row.kind === "Expense"
      : ["Purchase", "Purchase order"].includes(String(row.kind)),
  );
  const columns: GridColumn<DemoRecord>[] = [
    {
      key: "number",
      label: "Document number",
      value: (row) => String(row.number),
      render: (row) => (
        <Link href={`/accounting/?document=${row.id}`}>
          {String(row.number)}
        </Link>
      ),
    },
    { key: "kind", label: "Type", value: (row) => String(row.kind) },
    {
      key: "date",
      label: "Date",
      value: (row) => String(row.date),
      kind: "date",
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
  ];
  return (
    <section className="vendor-transactions">
      <div className="metric-strip">
        {["Expense", "Purchase"].map((kind) => (
          <div key={kind}>
            <small>{t(kind === "Expense" ? "Expenses" : "Purchases")}</small>
            <strong>
              {money(
                transactions
                  .filter((row) => row.kind === kind)
                  .reduce((sum, row) => sum + accountingTotal(row), 0),
              )}
            </strong>
          </div>
        ))}
      </div>
      <div className="section-heading">
        <div className="module-tabs">
          {["Expenses", "Purchases"].map((value) => (
            <button
              key={value}
              className={tab === value ? "active" : ""}
              onClick={() => setTab(value)}
            >
              {t(value)}
            </button>
          ))}
        </div>
        <button
          className="button small"
          disabled={exporting}
          onClick={async () => {
            setExporting(true);
            setError("");
            try {
              await downloadExcel(
                {
                  title: `${vendor.name} · ${t(tab)}`,
                  subtitle: t("Vendor transactions"),
                  shop: db.settings.name,
                  fields: columns.map((column) => ({
                    key: column.key,
                    label: t(column.label),
                    money: column.kind === "money",
                  })),
                  rows: rows.map((row) =>
                    Object.fromEntries(
                      columns.map((column) => [
                        column.key,
                        typeof column.value(row) === "string"
                          ? t(String(column.value(row)))
                          : column.value(row),
                      ]),
                    ),
                  ),
                },
                `ari-vendor-${vendor.id}.xlsx`,
              );
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : "Could not export report.",
              );
            } finally {
              setExporting(false);
            }
          }}
        >
          {t("Export to Excel")}
        </button>
        {hasAccess(session, "Accounting", "Create") && (
          <button className="button small" onClick={() => setCreating(true)}>
            {t(tab === "Expenses" ? "New expense" : "New purchase order")}
          </button>
        )}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      <RecordGrid
        key={tab}
        id={`vendor-${tab}`}
        title="Vendor transactions"
        rows={rows}
        columns={columns}
        initialColumns={columns.map((column) => column.key)}
        dateValue={(row) => String(row.date)}
      />
      {creating && (
        <AccountingEditor
          initial={{
            kind: tab === "Expenses" ? "Expense" : "Purchase order",
            vendorId: vendor.id,
          }}
          onClose={() => setCreating(false)}
          onSaved={() => setCreating(false)}
        />
      )}
    </section>
  );
}
