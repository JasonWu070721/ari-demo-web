"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AccountingEditor } from "./accounting-editor";
import { Barcode, Plus, Save, Search } from "lucide-react";
import { api } from "@/lib/api";
import { coreFields } from "@/lib/replica";
import { usedParts, type StockSource } from "@/lib/stock";
import type { Part } from "@/lib/types";
import { hasAccess } from "@/lib/session";
import { useSession } from "./session-provider";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Badge, Dialog, Field } from "./ui";
import { RecordGrid, type GridColumn } from "./record-grid";

export function InventoryParts() {
  return (
    <Suspense>
      <InventoryPartsQuery />
    </Suspense>
  );
}
function InventoryPartsQuery() {
  const query = useSearchParams();
  return (
    <InventoryPartsContent
      key={query.get("orderPart") || "inventory"}
      orderPartId={query.get("orderPart") || ""}
    />
  );
}
function InventoryPartsContent({ orderPartId }: { orderPartId: string }) {
  const { db, create, inspect, setModal, reload, notify } = useWorkspace();
  const { session } = useSession();
  const { t } = useI18n();
  const [tab, setTab] = useState("My Inventory");
  const [category, setCategory] = useState("");
  const [low, setLow] = useState(false);
  const [editing, setEditing] = useState(false);
  const [changes, setChanges] = useState<
    Record<string, { expected: Part; changes: Partial<Part> }>
  >({});
  const [selected, setSelected] = useState<string[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [supplier, setSupplier] = useState(false);
  const [source, setSource] = useState("Ebay");
  const [results, setResults] = useState<StockSource[]>([]);
  const [supplierIds, setSupplierIds] = useState<string[]>([]);
  const [scanner, setScanner] = useState(false);
  const [scanResult, setScanResult] = useState<Part | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inventory = db.replica.inventory!;
  const orderPart = db.parts.find((part) => part.id === orderPartId);
  const [ordering, setOrdering] = useState(Boolean(orderPart));
  const canEdit = hasAccess(session, "Inventory", "Edit"),
    canCreate = hasAccess(session, "Inventory", "Create");
  const own = db.parts.map((part) => ({
    ...part,
    ...changes[part.id]?.changes,
  }));
  const catalog = (
    tab === "Default"
      ? inventory.catalog
      : [
          ...inventory.imported,
          ...db.parts
            .filter(
              (part) =>
                (part.imported || part.origin === "Imported") &&
                !inventory.imported.some((row) => row.addedPartId === part.id),
            )
            .map((part) => ({
              ...part,
              source: part.source || "CSV",
              available: part.stock,
              addedPartId: part.id,
            })),
        ]
  ).map((row) =>
    row.addedPartId && !db.parts.some((part) => part.id === row.addedPartId)
      ? { ...row, addedPartId: undefined }
      : row,
  );
  const usage = usedParts(db);
  const categories = [
    ...new Set(
      (tab === "My Inventory" ? own : tab === "Used" ? usage : catalog)
        .map((row) => row.category)
        .filter(Boolean),
    ),
  ];
  function edit(part: Part, key: keyof Part, value: string | number) {
    setChanges((current) => ({
      ...current,
      [part.id]: {
        expected:
          current[part.id]?.expected ||
          db.parts.find((row) => row.id === part.id)!,
        changes: { ...current[part.id]?.changes, [key]: value },
      },
    }));
  }
  async function perform(action: () => Promise<unknown>, success?: string) {
    setBusy(true);
    setError("");
    try {
      await action();
      await reload();
      if (success) notify(success);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  const fields = [
    "sku",
    "name",
    "category",
    "stock",
    "cost",
    "price",
    "minimum",
    "warehouse",
    "status",
  ] as const;
  const ownColumns: GridColumn<Part>[] = fields.map((key) => ({
    key,
    label:
      key === "name"
        ? "Part name"
        : coreFields.parts.find((field) => field.key === key)?.label || key,
    value: (part) => part[key] ?? "",
    kind: key === "cost" || key === "price" ? "money" : undefined,
    render: editing
      ? (part) =>
          key === "status" ? (
            <select
              aria-label={`${part.sku} ${t("Status")}`}
              value={part.status || "In stock"}
              onChange={(event) => edit(part, key, event.target.value)}
            >
              {[
                ...new Set([
                  part.status || "In stock",
                  "In stock",
                  "Need to order",
                  "Ordered",
                  "Out of stock",
                  "Other",
                ]),
              ].map((value) => (
                <option key={value} value={value}>
                  {t(value)}
                </option>
              ))}
            </select>
          ) : (
            <input
              aria-label={`${part.sku} ${t(key === "name" ? "Part name" : coreFields.parts.find((field) => field.key === key)?.label || key)}`}
              type={
                ["stock", "cost", "price", "minimum"].includes(key)
                  ? "number"
                  : "text"
              }
              min="0"
              step="any"
              value={part[key] ?? ""}
              onChange={(event) =>
                edit(
                  part,
                  key,
                  ["stock", "cost", "price", "minimum"].includes(key)
                    ? Number(event.target.value)
                    : event.target.value,
                )
              }
            />
          )
      : undefined,
  }));
  const sourceColumns: GridColumn<StockSource>[] = [
    {
      key: "selected",
      label: "Select",
      value: (row) => selected.includes(row.id),
      render: (row) => (
        <input
          type="checkbox"
          aria-label={`${t("Select")} ${row.name}`}
          checked={selected.includes(row.id)}
          disabled={Boolean(row.addedPartId) || !canCreate}
          onChange={(event) =>
            setSelected(
              event.target.checked
                ? [...selected, row.id]
                : selected.filter((id) => id !== row.id),
            )
          }
        />
      ),
    },
    { key: "sku", label: "Item number", value: (row) => row.sku },
    { key: "name", label: "Part name", value: (row) => row.name },
    { key: "category", label: "Category", value: (row) => row.category },
    { key: "source", label: "Source", value: (row) => row.source },
    {
      key: "cost",
      label: "Purchase cost",
      value: (row) => row.cost,
      kind: "money",
    },
    {
      key: "price",
      label: "Sale price",
      value: (row) => row.price,
      kind: "money",
    },
    {
      key: "available",
      label: "Supplier stock",
      value: (row) => row.available,
    },
    {
      key: "opening",
      label: "Opening stock",
      value: (row) => quantities[row.id] || 0,
      render: (row) =>
        row.addedPartId ? (
          <Badge status="Already in inventory" />
        ) : (
          <input
            className="stock-quantity"
            type="number"
            min="0"
            step="any"
            aria-label={`${row.sku} ${t("Opening stock")}`}
            value={quantities[row.id] || 0}
            onChange={(event) =>
              setQuantities({
                ...quantities,
                [row.id]: Number(event.target.value),
              })
            }
          />
        ),
    },
  ];
  return (
    <section className="inventory-parts">
      <div className="section-heading">
        <h2>{t("Parts")}</h2>
        <div className="record-actions">
          <button
            className="button"
            onClick={() => {
              setScanner(true);
              setError("");
              setScanResult(null);
            }}
          >
            <Barcode size={16} />
            {t("Scan barcode")}
          </button>
          {canCreate && (
            <>
              <button
                className="button"
                onClick={() => {
                  setSupplier(true);
                  setError("");
                }}
              >
                {t("Order Parts / Import")}
              </button>
              <button className="button primary" onClick={() => create("part")}>
                <Plus size={16} />
                {t("New Part")}
              </button>
            </>
          )}
        </div>
      </div>
      <div className="module-tabs" aria-label={t("Parts sources")}>
        {["My Inventory", "Used", "Default", "Imported"].map((value) => (
          <button
            key={value}
            aria-pressed={tab === value}
            className={tab === value ? "active" : ""}
            onClick={() => {
              setTab(value);
              setSelected([]);
              setCategory("");
              setError("");
            }}
          >
            {t(value)}
          </button>
        ))}
      </div>
      <div className="inventory-controls">
        <Field label={t("Category")}>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">{t("All categories")}</option>
            {categories.map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </Field>
        {tab === "My Inventory" && (
          <>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={low}
                onChange={(event) => setLow(event.target.checked)}
              />
              {t("Low stock")}
            </label>
            {canEdit && (
              <button className="button" onClick={() => setEditing(!editing)}>
                {t(editing ? "Finish inline editing" : "Edit inventory inline")}
              </button>
            )}
          </>
        )}
        {Object.keys(changes).length > 0 && (
          <>
            <span role="status">
              {t("{count} unsaved rows", {
                count: Object.keys(changes).length,
              })}
            </span>
            <button
              className="button primary"
              disabled={busy}
              onClick={() =>
                void perform(async () => {
                  await api("/inventory/batch", {
                    method: "PATCH",
                    body: JSON.stringify({
                      rows: Object.entries(changes).map(([id, value]) => ({
                        id,
                        ...value,
                      })),
                    }),
                  });
                  setChanges({});
                }, "Inventory changes saved.")
              }
            >
              <Save size={15} />
              {t("Save changes")}
            </button>
            <button className="button" onClick={() => setChanges({})}>
              {t("Discard edits")}
            </button>
          </>
        )}
        {["Default", "Imported"].includes(tab) && canCreate && (
          <button
            className="button primary"
            disabled={busy || !selected.length}
            onClick={() =>
              void perform(async () => {
                await api("/inventory/add", {
                  method: "POST",
                  body: JSON.stringify({
                    source: tab,
                    rows: selected.map((id) => ({
                      id,
                      quantity: quantities[id] || 0,
                    })),
                    requestId: crypto.randomUUID(),
                  }),
                });
                setSelected([]);
              }, "Selected parts added to inventory.")
            }
          >
            {t("Add selected to My Inventory")}
          </button>
        )}
      </div>
      {error && !supplier && !scanner && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      {tab === "My Inventory" ? (
        <RecordGrid
          id="my-inventory"
          title="My Inventory"
          rows={own.filter(
            (part) =>
              (!category || part.category === category) &&
              (!low || part.stock <= part.minimum),
          )}
          initialColumns={[...fields]}
          columns={ownColumns}
          onOpen={editing ? undefined : (part) => inspect("part", part.id)}
          onEdit={
            canEdit && !editing
              ? (part) =>
                  setModal({
                    type: "edit-core",
                    resource: "parts",
                    id: part.id,
                  })
              : undefined
          }
          deleteResource={
            hasAccess(session, "Inventory", "Delete") && !editing
              ? "parts"
              : undefined
          }
        />
      ) : tab === "Used" ? (
        <RecordGrid
          id="used-parts"
          title="Used"
          rows={usage.filter((row) => !category || row.category === category)}
          columns={[
            { key: "name", label: "Part", value: (row) => row.name },
            {
              key: "number",
              label: "Document number",
              value: (row) => row.number,
            },
            {
              key: "customer",
              label: "Customer",
              value: (row) => row.customer,
            },
            {
              key: "date",
              label: "Date",
              value: (row) => row.date,
              kind: "date",
            },
            {
              key: "quantity",
              label: "Quantity",
              value: (row) => row.quantity,
            },
            {
              key: "total",
              label: "Total",
              value: (row) => row.total,
              kind: "money",
            },
          ]}
          onOpen={(row) =>
            inspect(row.kind as "invoice" | "work-order", row.documentId)
          }
        />
      ) : (
        <RecordGrid
          key={tab}
          id={`stock-${tab}`}
          title={tab}
          rows={catalog.filter((row) => !category || row.category === category)}
          initialColumns={[
            "selected",
            "sku",
            "name",
            "source",
            "price",
            "available",
            "opening",
          ]}
          columns={sourceColumns}
        />
      )}
      {scanner && (
        <Dialog title="Scan barcode" onClose={() => setScanner(false)}>
          <form
            method="get"
            action="/api/v1/inventory/barcode"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void perform(async () =>
                setScanResult(
                  await api<Part>(
                    `/inventory/barcode?code=${encodeURIComponent(String(form.get("code")))}`,
                  ),
                ),
              );
            }}
          >
            <div className="dialog-body">
              <Field label={t("Barcode / item number")}>
                <input
                  name="code"
                  required
                  defaultValue={
                    db.parts[0]?.barcode ||
                    db.parts[0]?.sku ||
                    inventory.catalog[0].barcode
                  }
                />
              </Field>
              <p className="muted">
                {t("Enter a sample barcode to simulate scanning.")}
              </p>
              {scanResult && (
                <article className="scan-result">
                  <strong>{scanResult.name}</strong>
                  <p>
                    {scanResult.sku} · {t(scanResult.category)}
                  </p>
                  {db.parts.some((row) => row.id === scanResult.id) && (
                    <button
                      type="button"
                      className="button"
                      onClick={() => {
                        setScanner(false);
                        inspect("part", scanResult.id);
                      }}
                    >
                      {t("View inventory item")}
                    </button>
                  )}
                </article>
              )}
              {error && (
                <p role="alert" className="form-error">
                  {t(error)}
                </p>
              )}
            </div>
            <div className="dialog-footer">
              <button type="submit" className="button primary" disabled={busy}>
                <Search size={15} />
                {t("Look up barcode")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {supplier && (
        <Dialog
          title="Order Parts / Import"
          wide
          onClose={() => setSupplier(false)}
        >
          <div className="dialog-body">
            <form
              className="supplier-search"
              method="get"
              action="/api/v1/inventory/supplier-search"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void perform(async () => {
                  setResults(
                    await api<StockSource[]>(
                      `/inventory/supplier-search?source=${encodeURIComponent(source)}&q=${encodeURIComponent(String(form.get("q") || ""))}`,
                    ),
                  );
                  setSupplierIds([]);
                });
              }}
            >
              <Field label={t("Supplier source")}>
                <select
                  value={source}
                  onChange={(event) => {
                    setSource(event.target.value);
                    setResults([]);
                    setSupplierIds([]);
                  }}
                >
                  {["Ebay", "PartsTech", "Nexpart"].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </Field>
              <Field label={t("Search parts")}>
                <input name="q" />
              </Field>
              <button type="submit" className="button" disabled={busy}>
                {t("Search")}
              </button>
            </form>
            <p className="muted">
              {t(
                "Supplier results are sample records. Selected parts go to Imported for review.",
              )}
            </p>
            {["PartsTech", "Nexpart"].includes(source) &&
              !db.replica.preferences[`integration.${source}`] && (
                <p className="form-error">
                  {t(
                    "Connect this supplier in Settings before searching parts.",
                  )}{" "}
                  <Link
                    href={`/settings/?panel=integrations&provider=${source}`}
                  >
                    {t("Open supplier setup")}
                  </Link>
                </p>
              )}
            {results.map((row) => (
              <label className="supplier-result" key={row.id}>
                <input
                  type="checkbox"
                  checked={supplierIds.includes(row.id)}
                  onChange={(event) =>
                    setSupplierIds(
                      event.target.checked
                        ? [...supplierIds, row.id]
                        : supplierIds.filter((id) => id !== row.id),
                    )
                  }
                />
                <strong>{row.name}</strong>
                <span>
                  {row.sku} · {row.available} {row.unit}
                </span>
              </label>
            ))}
            {error && (
              <p role="alert" className="form-error">
                {t(error)}
              </p>
            )}
          </div>
          <div className="dialog-footer">
            <button
              className="button primary"
              disabled={busy || !supplierIds.length}
              onClick={() =>
                void perform(async () => {
                  await api("/inventory/stage", {
                    method: "POST",
                    body: JSON.stringify({ source, ids: supplierIds }),
                  });
                  setSupplier(false);
                  setTab("Imported");
                }, "Supplier parts imported for review.")
              }
            >
              {t("Import selected parts")}
            </button>
          </div>
        </Dialog>
      )}
      {ordering && orderPart && hasAccess(session, "Accounting", "Create") && (
        <AccountingEditor
          initial={{
            kind: "Purchase order",
            partId: orderPart.id,
            quantity: Math.max(1, orderPart.minimum - orderPart.stock),
            vendorId: String(
              db.replica.records.vendors.find(
                (vendor) => vendor.name === orderPart.supplier,
              )?.id || "",
            ),
            notes: `${orderPart.name} 庫存補貨`,
          }}
          onClose={() => setOrdering(false)}
          onSaved={() => {
            setOrdering(false);
            notify("Purchase order created.");
          }}
        />
      )}
    </section>
  );
}
