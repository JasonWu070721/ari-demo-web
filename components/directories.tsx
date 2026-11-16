"use client";
import { vehicleOdometerUnit } from "@/lib/odometer";

import { ProcurementDialog } from "./procurement-dialog";
import { InventoryParts } from "./inventory-parts";
import { InventoryLabor } from "./inventory-labor";
import { CannedJobs } from "./canned-jobs";
import Link from "next/link";

import { useState } from "react";
import { Plus } from "lucide-react";
import { coreFields, type DemoRecord } from "@/lib/replica";
import { displayField } from "@/lib/record-utils";
import { money } from "@/lib/format";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { PageHeading } from "./ui";
import { RecordGrid, type GridColumn } from "./record-grid";
import { ResourcePage } from "./resource-page";

function CoreDirectory({
  resource,
  embedded = false,
}: {
  resource: "customers" | "vehicles" | "parts";
  embedded?: boolean;
}) {
  const { db, create, inspect, setModal } = useWorkspace();
  const { t } = useI18n();
  const [filter, setFilter] = useState("All");
  const [category, setCategory] = useState("");
  const [partTab, setPartTab] = useState("My Inventory");
  const title = { customers: "Clients", vehicles: "Vehicles", parts: "Parts" }[
    resource
  ];
  const kind = { customers: "customer", vehicles: "vehicle", parts: "part" }[
    resource
  ] as "customer" | "vehicle" | "part";
  const fields = coreFields[resource];
  const source = db[resource] as unknown as DemoRecord[];
  const rows = source.filter((row) => {
    if (resource === "customers") return filter === "All" || row.tag === filter;
    if (resource === "vehicles") return !category || row.make === category;
    if (category && row.category !== category) return false;
    if (filter === "Low stock" && Number(row.stock) > Number(row.minimum))
      return false;
    if (partTab === "Used")
      return db.workOrders.some((order) =>
        order.items.some((item) => item.partId === row.id),
      );
    if (partTab === "Imported") return row.imported === true;
    if (partTab === "Default")
      return row.id.startsWith("part-") && !row.id.includes("-", 5);
    return true;
  });
  const columns: GridColumn<DemoRecord>[] = fields.map((field) => ({
    key: field.key,
    label: field.label,
    value: (row) => displayField(db, row, field),
    render:
      resource === "vehicles" && field.key === "mileage"
        ? (row) =>
            `${Number(row.mileage).toLocaleString()} ${t(
              vehicleOdometerUnit(
                db,
                db.vehicles.find((vehicle) => vehicle.id === row.id),
              ),
            )}`
        : undefined,
    kind:
      field.type === "money"
        ? "money"
        : field.key === "tag" || field.key === "status"
          ? "status"
          : undefined,
  }));
  const initialColumns =
    resource === "customers"
      ? ["name", "address", "city", "phone", "email", "notes", "labels"]
      : resource === "vehicles"
        ? [
            "type",
            "make",
            "model",
            "year",
            "transmission",
            "engine",
            "mileage",
            "plate",
          ]
        : ["sku", "name", "category", "stock", "cost", "price", "supplier"];
  return (
    <div className={embedded ? "embedded-resource" : "page-enter"}>
      <PageHeading title={title} description="">
        <button className="button primary" onClick={() => create(kind)}>
          <Plus size={16} />
          {t("New {name}", {
            name: t(
              kind === "customer"
                ? "Customer"
                : kind === "vehicle"
                  ? "Vehicle"
                  : "Part",
            ),
          })}
        </button>
      </PageHeading>
      <div className="directory-filters">
        {resource === "customers" && (
          <select
            aria-label={t("Customer type")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {["All", "VIP", "Regular", "New"].map((v) => (
              <option key={v} value={v}>
                {t(v)}
              </option>
            ))}
          </select>
        )}
        {resource !== "customers" && (
          <select
            aria-label={t(resource === "vehicles" ? "Make" : "Category")}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">
              {t(resource === "vehicles" ? "All makes" : "All categories")}
            </option>
            {[
              ...new Set(
                source.map((row) =>
                  String(row[resource === "vehicles" ? "make" : "category"]),
                ),
              ),
            ].map((v) => (
              <option key={v} value={v}>
                {t(v)}
              </option>
            ))}
          </select>
        )}
        {resource === "parts" && (
          <label className="check-field">
            <input
              type="checkbox"
              checked={filter === "Low stock"}
              onChange={(e) =>
                setFilter(e.target.checked ? "Low stock" : "All")
              }
            />
            {t("Low stock")}
          </label>
        )}
      </div>
      {resource === "parts" && (
        <div className="module-tabs">
          {["My Inventory", "Used", "Default", "Imported"].map((tab) => (
            <button
              key={tab}
              className={partTab === tab ? "active" : ""}
              onClick={() => setPartTab(tab)}
            >
              {t(tab)}
            </button>
          ))}
        </div>
      )}
      <RecordGrid
        id={resource}
        title={title}
        rows={rows}
        columns={columns}
        initialColumns={initialColumns}
        deleteResource={resource}
        quickBooksResource={resource === "customers" ? "customers" : undefined}
        dateValue={resource === "customers" ? (r) => r.createdAt : undefined}
        onOpen={(row) => inspect(kind, row.id)}
        onEdit={(row) => setModal({ type: "edit-core", resource, id: row.id })}
      />
      {!embedded && (
        <button
          className="floating-add"
          aria-label={t("Add record")}
          onClick={() => create(kind)}
        >
          <Plus size={24} />
        </button>
      )}
    </div>
  );
}

export function Customers() {
  return <CoreDirectory resource="customers" />;
}
export function Vehicles() {
  return <CoreDirectory resource="vehicles" />;
}

export function Inventory() {
  const { db } = useWorkspace();
  const { t } = useI18n();
  const [tab, setTab] = useState("Parts");
  const [procurement, setProcurement] = useState(false);
  return (
    <div className="page-enter">
      {procurement && (
        <ProcurementDialog onClose={() => setProcurement(false)} />
      )}
      <PageHeading title="Inventory" description="">
        <button className="button" onClick={() => setProcurement(true)}>
          {t("Purchase Parts")}
        </button>
        <Link className="button" href="/accounting/">
          {t("View All Purchases")}
        </Link>
      </PageHeading>
      <div className="metric-strip">
        <div>
          <small>{t("Items in Stock")}</small>
          <strong>{db.parts.reduce((sum, part) => sum + part.stock, 0)}</strong>
        </div>
        <div>
          <small>{t("Inventory value")}</small>
          <strong>
            {money(
              db.parts.reduce((sum, part) => sum + part.cost * part.stock, 0),
            )}
          </strong>
        </div>
        <div>
          <small>{t("Low-stock items")}</small>
          <strong>
            {db.parts.filter((part) => part.stock <= part.minimum).length}
          </strong>
        </div>
      </div>
      <div className="inventory-sections">
        {["Parts", "Tires", "Labor", "Canned Jobs", "Business Assets"].map(
          (value) => (
            <button
              key={value}
              className={value === tab ? "active" : ""}
              onClick={() => setTab(value)}
            >
              <strong>{t(value)}</strong>
              <span>
                {value === "Parts"
                  ? db.parts.length
                  : db.replica.records[
                      value === "Tires"
                        ? "tires"
                        : value === "Labor"
                          ? "services"
                          : value === "Canned Jobs"
                            ? "packages"
                            : "assets"
                    ].length}{" "}
                {t("records")}
              </span>
            </button>
          ),
        )}
      </div>
      {tab === "Parts" ? (
        <InventoryParts />
      ) : tab === "Labor" ? (
        <InventoryLabor />
      ) : tab === "Canned Jobs" ? (
        <CannedJobs />
      ) : (
        <ResourcePage
          key={tab}
          resource={
            tab === "Tires"
              ? "tires"
              : tab === "Labor"
                ? "services"
                : tab === "Canned Jobs"
                  ? "packages"
                  : "assets"
          }
          embedded
        />
      )}
    </div>
  );
}
