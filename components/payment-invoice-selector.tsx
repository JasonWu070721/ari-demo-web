"use client";

import { useState } from "react";
import { publicInvoiceStatus } from "@/lib/invoice-status";
import { canReceivePayment, roundMoney } from "@/lib/payments";
import { money } from "@/lib/format";
import type { Invoice } from "@/lib/types";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { RecordGrid, type GridColumn } from "./record-grid";
import { Dialog } from "./ui";
import styles from "./operations.module.css";

export function PaymentInvoiceSelector({
  customerId,
  multiple,
  allocations,
  onSelect,
  onClose,
}: {
  customerId: string;
  multiple: boolean;
  allocations: Record<string, number>;
  onSelect: (allocations: Record<string, number>) => void;
  onClose: () => void;
}) {
  const { db } = useWorkspace();
  const { t } = useI18n();
  const [tab, setTab] = useState("All");
  const [selected, setSelected] = useState(allocations);
  const invoices = db.invoices.filter(
    (row) => row.kind === "Invoice" && row.customerId === customerId,
  );
  const statuses = [
    ...new Set([
      "All",
      "Open",
      "Sent",
      "Not Paid",
      "Paid",
      ...invoices.map(publicInvoiceStatus),
    ]),
  ];
  const columns: GridColumn<Invoice>[] = [
    {
      key: "select",
      label: "Select",
      value: (row) => (selected[row.id] ? "Selected" : ""),
      render: (row) => (
        <input
          type={multiple ? "checkbox" : "radio"}
          name="invoiceAllocation"
          aria-label={`${t("Select")} ${row.number}`}
          checked={Object.hasOwn(selected, row.id)}
          disabled={!canReceivePayment(row)}
          title={
            !canReceivePayment(row)
              ? t("This invoice cannot receive a new payment.")
              : undefined
          }
          onChange={(event) =>
            setSelected((previous) => {
              const next = multiple ? { ...previous } : {};
              if (event.target.checked)
                next[row.id] =
                  previous[row.id] || roundMoney(row.total - row.paid);
              else delete next[row.id];
              return next;
            })
          }
        />
      ),
    },
    { key: "number", label: "Invoice", value: (row) => row.number },
    {
      key: "customer",
      label: "Customer",
      value: (row) =>
        db.customers.find((customer) => customer.id === row.customerId)?.name ||
        "",
    },
    {
      key: "vehicle",
      label: "Vehicle",
      value: (row) =>
        db.vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.plate ||
        "",
    },
    { key: "title", label: "Description", value: (row) => row.title || "" },
    {
      key: "status",
      label: "Status",
      value: publicInvoiceStatus,
      kind: "status",
    },
    { key: "date", label: "Date", value: (row) => row.createdAt, kind: "date" },
    { key: "total", label: "Total", value: (row) => row.total, kind: "money" },
    { key: "paid", label: "Paid", value: (row) => row.paid, kind: "money" },
    {
      key: "balance",
      label: "Balance due",
      value: (row) => roundMoney(row.total - row.paid),
      kind: "money",
    },
  ];
  const validSelection = Object.fromEntries(
    Object.entries(selected).filter(([id]) =>
      invoices.some((row) => row.id === id && canReceivePayment(row)),
    ),
  );
  return (
    <Dialog title="Select invoices" wide onClose={onClose}>
      <div className="dialog-body">
        <div
          className={styles.statusTabs}
          role="group"
          aria-label={t("Invoice status")}
        >
          {statuses.map((status) => (
            <button
              key={status}
              type="button"
              aria-pressed={tab === status}
              className={`button small ${tab === status ? "primary" : ""}`}
              onClick={() => setTab(status)}
            >
              {t(status)}
            </button>
          ))}
        </div>
        <RecordGrid
          id="payment-invoice-selector"
          title="Invoices"
          rows={invoices.filter(
            (row) => tab === "All" || publicInvoiceStatus(row) === tab,
          )}
          columns={columns}
          initialColumns={[
            "select",
            "number",
            "vehicle",
            "status",
            "date",
            "total",
            "paid",
            "balance",
          ]}
          dateValue={(row) => row.createdAt}
        />
        <p>
          {t("Selected invoices")} {Object.keys(validSelection).length} ·{" "}
          {money(
            Object.values(validSelection).reduce(
              (sum, amount) => sum + amount,
              0,
            ),
          )}
        </p>
      </div>
      <div className="dialog-footer">
        <button className="button" type="button" onClick={onClose}>
          {t("Cancel")}
        </button>
        <button
          className="button primary"
          type="button"
          onClick={() => {
            onSelect(validSelection);
            onClose();
          }}
        >
          {t("Use selected invoices")}
        </button>
      </div>
    </Dialog>
  );
}
