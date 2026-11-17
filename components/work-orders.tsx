"use client";

import { WorkflowBoard, WorkflowControls } from "./workflow-board";
import { workflow, columnForOrder } from "@/lib/workflow";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Archive, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { orderTotal } from "@/lib/format";
import { invoiceBalanceDue } from "@/lib/payments";
import { documentProfit } from "@/lib/document-pricing";
import type { WorkOrder } from "@/lib/types";
import { PageHeading } from "./ui";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { RecordGrid, type GridColumn } from "./record-grid";

function WorkOrdersContent({ initialStatus = "" }: { initialStatus?: string }) {
  const { db, create, inspect, setModal, reload } = useWorkspace();
  const { t } = useI18n();
  const lanes = workflow(db).columns;
  const [view, setView] = useState("Grid View");
  const [technician, setTechnician] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [advanced, setAdvanced] = useState(false);
  const [query, setQuery] = useState("");
  const [searchIn, setSearchIn] = useState([
    "Parts",
    "Services",
    "Clients",
    "Vehicles",
  ]);
  const [archivedOnly, setArchivedOnly] = useState(false);
  const [error, setError] = useState("");
  const orders = db.workOrders.filter((order) => {
    if (technician && !order.technician.split("、").includes(technician))
      return false;
    if (status && columnForOrder(db, order).status !== status) return false;
    if (archivedOnly && !order.archived) return false;
    const values = [order.number, order.title, order.labels];
    if (searchIn.includes("Clients"))
      values.push(db.customers.find((c) => c.id === order.customerId)?.name);
    if (searchIn.includes("Vehicles")) {
      const vehicle = db.vehicles.find((v) => v.id === order.vehicleId);
      values.push(vehicle?.plate, vehicle?.make, vehicle?.model);
    }
    if (searchIn.includes("Parts"))
      values.push(
        ...order.items.filter((i) => i.type === "Part").map((i) => i.name),
      );
    if (searchIn.includes("Services"))
      values.push(
        ...order.items.filter((i) => i.type === "Labor").map((i) => i.name),
      );
    return values.join(" ").toLowerCase().includes(query.trim().toLowerCase());
  });
  const invoiceFor = (order: WorkOrder) =>
    db.invoices.find((i) => i.workOrderId === order.id && i.kind === "Invoice");
  const columns: GridColumn<WorkOrder>[] = [
    { key: "number", label: "ID", value: (o) => o.number },
    {
      key: "name",
      label: "Name",
      value: (o) => db.customers.find((c) => c.id === o.customerId)?.name ?? "",
    },
    {
      key: "invoiceStatus",
      label: "Inv. Status",
      value: (o) => invoiceFor(o)?.status ?? "Draft",
      kind: "status",
    },
    {
      key: "status",
      label: "Job Status",
      value: (o) => o.status,
      kind: "status",
    },
    {
      key: "date",
      label: "Invoice Date",
      value: (o) => o.createdAt,
      kind: "date",
    },
    {
      key: "vehicle",
      label: "Vehicle",
      value: (o) => {
        const v = db.vehicles.find((v) => v.id === o.vehicleId);
        return v ? `${v.make} ${v.model}` : "";
      },
    },
    {
      key: "plate",
      label: "Plate",
      value: (o) => db.vehicles.find((v) => v.id === o.vehicleId)?.plate ?? "",
    },
    {
      key: "total",
      label: "Total",
      value: (o) => orderTotal(o.items, o),
      kind: "money",
    },
    {
      key: "paid",
      label: "Paid amount",
      value: (o) => invoiceFor(o)?.paid ?? 0,
      kind: "money",
    },
    {
      key: "balance",
      label: "Balance due",
      value: (order) => {
        const invoice = invoiceFor(order);
        return invoice
          ? invoiceBalanceDue(invoice)
          : orderTotal(order.items, order);
      },
      kind: "money",
    },
    {
      key: "profit",
      label: "Profit",
      value: documentProfit,
      kind: "money",
    },
    { key: "service", label: "Service", value: (o) => o.title },
    { key: "technician", label: "Technician", value: (o) => o.technician },
    { key: "labels", label: "Labels", value: (o) => o.labels ?? "" },
    { key: "dueAt", label: "Due date", value: (o) => o.dueAt, kind: "date" },
  ];
  return (
    <div className="page-enter">
      <PageHeading title="Job Cards" description="">
        <WorkflowControls />
        <button
          className="button"
          aria-expanded={advanced}
          onClick={() => setAdvanced(!advanced)}
        >
          {t("Advanced search")}
        </button>
        <button className="button primary" onClick={() => create("work-order")}>
          <Plus size={16} />
          {t("New Job Card")}
        </button>
      </PageHeading>
      <div className="order-status-summary">
        {lanes.map((lane) => (
          <button
            key={lane.status}
            className={status === lane.status ? "selected" : ""}
            onClick={() => setStatus(status === lane.status ? "" : lane.status)}
          >
            <span
              className={`status-color status-${lane.status.split(" ")[0].toLowerCase()}`}
            />
            <span>{t(lane.label)}</span>
            <strong>
              {
                db.workOrders.filter(
                  (o) =>
                    Boolean(o.archived) === archivedOnly &&
                    columnForOrder(db, o).id === lane.id,
                ).length
              }
            </strong>
          </button>
        ))}
      </div>
      <div className="work-order-viewbar">
        <div className="module-tabs">
          {["Grid View", "Work Flow"].map((value) => (
            <button
              key={value}
              className={view === value ? "active" : ""}
              onClick={() => setView(value)}
            >
              {t(value)}
            </button>
          ))}
        </div>
        <select
          aria-label={t("Technician")}
          value={technician}
          onChange={(e) => setTechnician(e.target.value)}
        >
          <option value="">{t("All technicians")}</option>
          {[
            ...new Set(db.workOrders.flatMap((o) => o.technician.split("、"))),
          ].map((name) => (
            <option key={name} value={name}>
              {name || t("Unassigned")}
            </option>
          ))}
        </select>
      </div>
      {advanced && (
        <section className="panel advanced-search">
          <label className="field">
            <span>{t("Search parts, services, clients or vehicles")}</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div>
            {["Parts", "Services", "Clients", "Vehicles"].map((value) => (
              <label className="check-field" key={value}>
                <input
                  type="checkbox"
                  checked={searchIn.includes(value)}
                  onChange={(e) =>
                    setSearchIn(
                      e.target.checked
                        ? [...searchIn, value]
                        : searchIn.filter((v) => v !== value),
                    )
                  }
                />
                {t(value)}
              </label>
            ))}
            <label className="check-field">
              <input
                type="checkbox"
                checked={archivedOnly}
                onChange={(e) => setArchivedOnly(e.target.checked)}
              />
              {t("Archived Only")}
            </label>
          </div>
        </section>
      )}
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      {view === "Grid View" ? (
        <RecordGrid
          key={archivedOnly ? "archived" : "orders"}
          id="work-orders"
          title="Job Cards"
          rows={orders}
          initialArchived={archivedOnly}
          columns={columns}
          initialColumns={[
            "number",
            "name",
            "invoiceStatus",
            "status",
            "vehicle",
            "plate",
            "total",
            "balance",
          ]}
          dateValue={(o) => o.createdAt}
          deleteResource="workOrders"
          onOpen={(o) => inspect("work-order", o.id)}
          onEdit={(o) =>
            setModal({ type: "document", kind: "WorkOrder", id: o.id })
          }
          actions={(o) => (
            <button
              className="icon-button"
              aria-label={t(o.archived ? "Unarchive" : "Archive")}
              onClick={async () => {
                try {
                  await api(`/editor/workOrders/${o.id}`, {
                    method: "PATCH",
                    body: JSON.stringify({ archived: !o.archived }),
                  });
                  await reload();
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "Could not save changes.",
                  );
                }
              }}
            >
              <Archive size={15} />
            </button>
          )}
        />
      ) : (
        <WorkflowBoard orders={orders} includeArchived={archivedOnly} />
      )}
      <button
        className="floating-add"
        aria-label={t("New Job Card")}
        onClick={() => create("work-order")}
      >
        <Plus size={24} />
      </button>
    </div>
  );
}

function WorkOrdersQuery() {
  const params = useSearchParams();
  return (
    <WorkOrdersContent
      key={params.toString()}
      initialStatus={params.get("status") || ""}
    />
  );
}
export function WorkOrders() {
  return (
    <Suspense fallback={null}>
      <WorkOrdersQuery />
    </Suspense>
  );
}
