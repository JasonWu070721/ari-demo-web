"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { localDate, money } from "@/lib/format";
import {
  excludedInvoiceStatuses,
  invoiceStatuses,
  publicInvoiceStatus,
} from "@/lib/invoice-status";
import type { Invoice } from "@/lib/types";
import { useI18n } from "./i18n-provider";
import { useWorkspace } from "./workspace-provider";
import { PageHeading } from "./ui";
import { RecordGrid, type GridColumn } from "./record-grid";

function InvoicesContent({
  estimatesOnly = false,
  invoicesOnly = false,
  initialScope = "",
}: {
  estimatesOnly?: boolean;
  invoicesOnly?: boolean;
  initialScope?: string;
}) {
  const { db, inspect, setModal } = useWorkspace();
  const { t } = useI18n();
  const [kind, setKind] = useState(
    estimatesOnly ? "Estimate" : invoicesOnly ? "Invoice" : "All",
  );
  const [status, setStatus] = useState(
    initialScope === "due" ? "Balance due" : "All",
  );
  const rows = db.invoices.filter(
    (invoice) =>
      (kind === "All" || invoice.kind === kind) &&
      (status === "All" ||
        (status === "Balance due"
          ? invoice.kind === "Invoice" &&
            invoice.total > invoice.paid &&
            !excludedInvoiceStatuses.includes(invoice.status)
          : status === "Past Due"
            ? publicInvoiceStatus(invoice) === status ||
              (!invoice.manualStatus &&
                invoice.kind === "Invoice" &&
                invoice.paid < invoice.total &&
                invoice.dueAt < localDate() &&
                !excludedInvoiceStatuses.includes(invoice.status))
            : publicInvoiceStatus(invoice) === status ||
              (status === "Draft" && invoice.status === "Draft"))),
  );
  const columns: GridColumn<Invoice>[] = [
    { key: "number", label: "ID", value: (i) => i.number },
    {
      key: "name",
      label: "Name",
      value: (i) => db.customers.find((c) => c.id === i.customerId)?.name ?? "",
    },
    { key: "kind", label: "Type", value: (i) => i.kind },
    {
      key: "status",
      label: "Status",
      value: (i) => publicInvoiceStatus(i),
      kind: "status",
    },
    {
      key: "date",
      label: "Date",
      value: (i) => i.invoiceDate || i.createdAt,
      kind: "date",
    },
    {
      key: "vehicle",
      label: "Vehicle",
      value: (i) => {
        const v = db.vehicles.find((v) => v.id === i.vehicleId);
        return v ? `${v.make} ${v.model}` : "";
      },
    },
    {
      key: "plate",
      label: "Plate",
      value: (i) => db.vehicles.find((v) => v.id === i.vehicleId)?.plate ?? "",
    },
    { key: "total", label: "Total", value: (i) => i.total, kind: "money" },
    { key: "paid", label: "Paid amount", value: (i) => i.paid, kind: "money" },
    {
      key: "paidAt",
      label: "Paid Date",
      value: (i) => i.paidAt ?? "",
      kind: "date",
    },
    {
      key: "balance",
      label: "Balance due",
      value: (i) => i.total - i.paid,
      kind: "money",
    },
    {
      key: "profit",
      label: "Profit",
      value: (i) =>
        i.items.reduce(
          (s, item) => s + item.quantity * (item.price - (item.cost ?? 0)),
          0,
        ) - (i.discount ?? 0),
      kind: "money",
    },
    { key: "dueAt", label: "Due date", value: (i) => i.dueAt, kind: "date" },
    { key: "service", label: "Service", value: (i) => i.title },
    { key: "labels", label: "Labels", value: (i) => i.labels ?? "" },
  ];
  return (
    <div className="page-enter">
      <PageHeading
        title={
          estimatesOnly ? "Estimates" : invoicesOnly ? "Invoices" : "Inv & Est"
        }
        description=""
      >
        <button
          className="button"
          onClick={() => setModal({ type: "document", kind: "Estimate" })}
        >
          <Plus size={16} />
          {t("New estimate")}
        </button>
        {!estimatesOnly && (
          <button
            className="button primary"
            onClick={() => setModal({ type: "document", kind: "Invoice" })}
          >
            <Plus size={16} />
            {t("New invoice")}
          </button>
        )}
      </PageHeading>
      <div className="metric-strip">
        <div>
          <small>{t("Invoices")}</small>
          <strong>
            {db.invoices.filter((i) => i.kind === "Invoice").length}
          </strong>
        </div>
        <div>
          <small>{t("Estimates")}</small>
          <strong>
            {db.invoices.filter((i) => i.kind === "Estimate").length}
          </strong>
        </div>
        <div>
          <small>{t("Balance due")}</small>
          <strong>
            {money(
              db.invoices
                .filter((i) => i.kind === "Invoice")
                .reduce((sum, i) => sum + i.total - i.paid, 0),
            )}
          </strong>
        </div>
      </div>
      <div className="document-filters">
        {!estimatesOnly && !invoicesOnly && (
          <select
            aria-label={t("Document type")}
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            {["All", "Invoice", "Estimate"].map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        )}
        <div className="module-tabs">
          {(estimatesOnly
            ? ["All", "Draft", "Sent", "Approved", "Voided"]
            : [
                "All",
                ...invoiceStatuses,
                ...(initialScope === "due" ? ["Balance due"] : []),
              ]
          ).map((value) => (
            <button
              key={value}
              className={status === value ? "active" : ""}
              onClick={() => setStatus(value)}
            >
              {t(value)}
            </button>
          ))}
        </div>
      </div>
      <RecordGrid
        id="invoices"
        title="Invoices & Estimates"
        rows={rows}
        columns={columns}
        initialColumns={[
          "number",
          "name",
          "status",
          "date",
          "vehicle",
          "total",
          "paid",
          "balance",
        ]}
        dateValue={(i) => i.invoiceDate || i.createdAt}
        deleteResource="invoices"
        onOpen={(i) => inspect("invoice", i.id)}
        onEdit={(i) => setModal({ type: "document", kind: i.kind, id: i.id })}
      />
      <button
        className="floating-add"
        aria-label={t(estimatesOnly ? "New estimate" : "New invoice")}
        onClick={() =>
          setModal({
            type: "document",
            kind: estimatesOnly ? "Estimate" : "Invoice",
          })
        }
      >
        <Plus size={24} />
      </button>
    </div>
  );
}

function InvoicesQuery(props: {
  estimatesOnly?: boolean;
  invoicesOnly?: boolean;
}) {
  const params = useSearchParams();
  return (
    <InvoicesContent
      key={params.toString()}
      {...props}
      initialScope={params.get("scope") || ""}
    />
  );
}
export function Invoices(props: {
  estimatesOnly?: boolean;
  invoicesOnly?: boolean;
}) {
  return (
    <Suspense fallback={null}>
      <InvoicesQuery {...props} />
    </Suspense>
  );
}
