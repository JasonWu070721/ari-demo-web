"use client";

import { useRef, useState } from "react";
import useSWR from "swr";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { resources, type DemoRecord } from "@/lib/replica";
import { hasAccess } from "@/lib/session";
import { useI18n } from "./i18n-provider";
import { useSession } from "./session-provider";
import { useWorkspace } from "./workspace-provider";
import { RecordForm } from "./record-form";
import { RecordGrid, type GridColumn } from "./record-grid";
import styles from "./operations.module.css";

function ServiceEditor({
  record,
  onClose,
}: {
  record?: DemoRecord;
  onClose: () => void;
}) {
  const { db, reload, notify } = useWorkspace();
  const requestId = useRef(crypto.randomUUID());
  return (
    <RecordForm
      title={record ? "Edit labor service" : "New labor service"}
      fields={resources.services.fields.map((field) =>
        field.key === "category" ? { ...field, label: "Type" } : field,
      )}
      initial={
        record
          ? {
              ...record,
              pricingMode:
                record.pricingMode ||
                (db.replica.preferences.laborRateFixed ? "Fixed" : "Hourly"),
            }
          : {
              pricingMode: db.replica.preferences.laborRateFixed
                ? "Fixed"
                : "Hourly",
            }
      }
      onClose={onClose}
      onSave={async (values) => {
        await api(`/inventory/services${record ? `/${record.id}` : ""}`, {
          method: record ? "PATCH" : "POST",
          body: JSON.stringify({
            ...values,
            expectedVersion: Number(record?.version || 1),
            requestId: requestId.current,
          }),
        });
        await reload();
        notify("Labor service saved.");
        onClose();
      }}
    />
  );
}

export function InventoryLabor() {
  const { db, reload, notify } = useWorkspace();
  const { session } = useSession();
  const { t } = useI18n();
  const [tab, setTab] = useState("My Services");
  const [editor, setEditor] = useState<DemoRecord | "new" | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const {
    data: catalog,
    error: loadError,
    mutate,
  } = useSWR<DemoRecord[]>(
    tab === "Default Services" ? "/inventory/services/catalog" : null,
    (path: string) => api<DemoRecord[]>(path),
  );
  const canCreate = hasAccess(session, "Inventory", "Create");
  const columns: GridColumn<DemoRecord>[] = [
    {
      key: "select",
      label: "Add to My Services",
      value: (row) => (row.addedId ? "Already added" : ""),
      render: (row) =>
        row.addedId ? (
          <span>{t("Already added")}</span>
        ) : (
          <input
            type="checkbox"
            aria-label={`${t("Add to My Services")} ${row.name}`}
            disabled={!canCreate || busy}
            checked={selected.includes(row.id)}
            onChange={(event) =>
              setSelected((previous) =>
                event.target.checked
                  ? [...previous, row.id]
                  : previous.filter((id) => id !== row.id),
              )
            }
          />
        ),
    },
    { key: "code", label: "Code", value: (row) => String(row.code || "") },
    {
      key: "category",
      label: "Type",
      value: (row) => String(row.category || ""),
    },
    { key: "name", label: "Name", value: (row) => String(row.name || "") },
    {
      key: "description",
      label: "Description",
      value: (row) => String(row.description || ""),
    },
    {
      key: "pricingMode",
      label: "Pricing type",
      value: (row) =>
        String(
          row.pricingMode ||
            (db.replica.preferences.laborRateFixed ? "Fixed" : "Hourly"),
        ),
    },
    {
      key: "duration",
      label: "Duration (hours)",
      value: (row) => Number(row.duration || 0),
    },
    {
      key: "rate",
      label: "Rate per hour",
      value: (row) => Number(row.rate || 0),
      kind: "money",
    },
    {
      key: "price",
      label: "Fixed rate",
      value: (row) => Number(row.price || 0),
      kind: "money",
    },
  ];
  return (
    <section className="embedded-resource">
      <div className={styles.toolbar}>
        <div
          className="module-tabs"
          role="group"
          aria-label={t("Labor services")}
        >
          {["My Services", "Default Services"].map((value) => (
            <button
              key={value}
              aria-pressed={tab === value}
              className={tab === value ? "active" : ""}
              onClick={() => {
                setTab(value);
                setError("");
              }}
            >
              {t(value)}
            </button>
          ))}
        </div>
        {canCreate &&
          (tab === "My Services" ? (
            <button className="button primary" onClick={() => setEditor("new")}>
              <Plus size={16} />
              {t("New labor service")}
            </button>
          ) : (
            <button
              className="button primary"
              disabled={busy || !selected.length}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await api("/inventory/services/import", {
                    method: "POST",
                    body: JSON.stringify({ ids: selected }),
                  });
                  await reload();
                  await mutate();
                  setSelected([]);
                  notify("Selected labor services added.");
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t(busy ? "Saving…" : "Add selected services")}
              {selected.length ? ` (${selected.length})` : ""}
            </button>
          ))}
      </div>
      {(error || loadError) && (
        <p role="alert" className="form-error">
          {t(error || loadError.message)}
        </p>
      )}
      {tab === "Default Services" && !catalog && !loadError ? (
        <p role="status">{t("Loading…")}</p>
      ) : (
        <RecordGrid
          id={`inventory-labor-${tab}`}
          title="Labor"
          rows={
            tab === "My Services" ? db.replica.records.services : catalog || []
          }
          columns={
            tab === "My Services"
              ? columns.filter((column) => column.key !== "select")
              : columns
          }
          initialColumns={
            tab === "My Services"
              ? [
                  "code",
                  "category",
                  "name",
                  "description",
                  "pricingMode",
                  "duration",
                  "rate",
                  "price",
                ]
              : [
                  "select",
                  "code",
                  "category",
                  "name",
                  "pricingMode",
                  "duration",
                  "rate",
                  "price",
                ]
          }
          deleteResource={
            tab === "My Services" && hasAccess(session, "Inventory", "Delete")
              ? "services"
              : undefined
          }
          onEdit={
            tab === "My Services" && hasAccess(session, "Inventory", "Edit")
              ? (row) => setEditor(row)
              : undefined
          }
        />
      )}
      {editor && (
        <ServiceEditor
          record={editor === "new" ? undefined : editor}
          onClose={() => setEditor(null)}
        />
      )}
    </section>
  );
}
