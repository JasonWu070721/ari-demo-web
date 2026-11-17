"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { DraftFlowBanner, useDraftTransfer } from "./document-drafts";

/* eslint-disable @next/next/no-img-element -- Editor previews display browser-local image data URLs. */

import Link from "next/link";
import { useRef, useState, type DragEvent, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import {
  defaultInspectionAppearance,
  inspectionAppearance,
  inspectionFonts,
} from "@/lib/inspection-settings";
import { api } from "@/lib/api";
import { localDate } from "@/lib/format";
import {
  applyInspectionTemplate,
  inspectionCategories,
  inspectionPhotos,
  inspectionResults,
  inspectionStatuses,
  type InspectionCategory,
  type InspectionPhoto,
  type InspectionResult,
} from "@/lib/inspections";
import type { DemoRecord } from "@/lib/replica";
import { RecordGrid, type GridColumn } from "./record-grid";
import { Badge, Dialog, Field, PageHeading } from "./ui";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { readImage } from "./rich-text-editor";
import { DocumentOutput } from "./document-output";

function reordered<T>(rows: T[], from: number, to: number) {
  const next = [...rows];
  const [row] = next.splice(from, 1);
  next.splice(to, 0, row);
  return next;
}

function InspectionTemplateEditor({
  record,
  onClose,
  onUse,
}: {
  record?: DemoRecord;
  onClose: () => void;
  onUse: (id: string) => void;
}) {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [name, setName] = useState(String(record?.name || "全車安全檢查模板"));
  const [description, setDescription] = useState(
    String(record?.description || ""),
  );
  const [active, setActive] = useState(record?.active !== false);
  const [appearance, setAppearance] = useState(() =>
    inspectionAppearance(record?.appearance, db.replica.preferences),
  );
  const [categories, setCategories] = useState<InspectionCategory[]>(() =>
    inspectionCategories(record?.sections || "車輛安全檢查"),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  function changeCategory(id: string, changes: Partial<InspectionCategory>) {
    setCategories((rows) =>
      rows.map((row) => (row.id === id ? { ...row, ...changes } : row)),
    );
  }
  async function save(use = false) {
    setBusy(true);
    setError("");
    try {
      const row = await api<DemoRecord>(
        `/inspection-templates${record ? `/${record.id}` : ""}`,
        {
          method: record ? "PATCH" : "POST",
          body: JSON.stringify({
            name,
            description,
            active,
            appearance,
            categories,
            expectedVersion: Number(record?.version || 0),
          }),
        },
      );
      await reload();
      notify("Changes saved.");
      if (use) onUse(row.id);
      else onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  function drag(event: DragEvent, kind: string, id: string, categoryId = "") {
    event.stopPropagation();
    event.dataTransfer.setData(
      "text/plain",
      JSON.stringify({ kind, id, categoryId }),
    );
    event.dataTransfer.effectAllowed = "move";
  }
  function drop(event: DragEvent, categoryId: string, itemId = "") {
    event.preventDefault();
    event.stopPropagation();
    try {
      const source = JSON.parse(event.dataTransfer.getData("text/plain"));
      if (source.kind === "category" && !itemId)
        setCategories((rows) =>
          reordered(
            rows,
            rows.findIndex((row) => row.id === source.id),
            rows.findIndex((row) => row.id === categoryId),
          ),
        );
      if (source.kind === "item") {
        const item = categories
          .find((row) => row.id === source.categoryId)
          ?.items.find((row) => row.id === source.id);
        if (!item || source.id === itemId) return;
        setCategories((rows) =>
          rows.map((row) => {
            const items = row.items.filter((value) => value.id !== item.id);
            if (row.id !== categoryId) return { ...row, items };
            const index = itemId
              ? items.findIndex((value) => value.id === itemId)
              : items.length;
            items.splice(index < 0 ? items.length : index, 0, item);
            return { ...row, items };
          }),
        );
      }
      setStatus(t("Checklist order updated."));
    } catch {
      setError("Could not reorder the checklist.");
    }
  }
  return (
    <Dialog
      title={record ? "Edit inspection template" : "New inspection template"}
      wide
      onClose={onClose}
    >
      <div className="dialog-body inspection-template-editor">
        <div className="form-grid">
          <Field label={t("Inspection Name")}>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </Field>
          <Field label={t("Description")}>
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
        </div>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
          />
          {t("Active")}
        </label>
        <details className="inspection-appearance-settings">
          <summary>{t("Inspection Template Settings")}</summary>
          <div className="form-grid">
            <Field label={t("Font family")}>
              <select
                value={appearance.font}
                onChange={(event) =>
                  setAppearance({ ...appearance, font: event.target.value })
                }
              >
                {inspectionFonts.map((font) => (
                  <option key={font}>{font}</option>
                ))}
              </select>
            </Field>
            <Field label={t("Font size")}>
              <input
                type="number"
                min="10"
                max="24"
                value={appearance.fontSize}
                onChange={(event) =>
                  setAppearance({
                    ...appearance,
                    fontSize: Number(event.target.value),
                  })
                }
              />
            </Field>
            {(
              [
                ["headerColor", "Header color"],
                ["checklistColor", "Checklist color"],
                ["textColor", "Text color"],
                ["bannerColor", "Banner color"],
              ] as const
            ).map(([key, label]) => (
              <Field key={key} label={t(label)}>
                <input
                  name={key}
                  type="color"
                  value={appearance[key]}
                  onChange={(event) =>
                    setAppearance({ ...appearance, [key]: event.target.value })
                  }
                />
              </Field>
            ))}
            {(
              [
                ["logoSize", "Logo size", 30, 220],
                ["companyFontSize", "Company name font size", 14, 48],
              ] as const
            ).map(([key, label, min, max]) => (
              <Field key={key} label={t(label)}>
                <input
                  name={key}
                  type="range"
                  min={min}
                  max={max}
                  value={appearance[key]}
                  onChange={(event) =>
                    setAppearance({
                      ...appearance,
                      [key]: Number(event.target.value),
                    })
                  }
                />
                <output>{appearance[key]}px</output>
              </Field>
            ))}
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={appearance.showLogo}
                onChange={(event) =>
                  setAppearance({
                    ...appearance,
                    showLogo: event.target.checked,
                  })
                }
              />
              {t("Show logo")}
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={appearance.showBanner}
                onChange={(event) =>
                  setAppearance({
                    ...appearance,
                    showBanner: event.target.checked,
                  })
                }
              />
              {t("Show inspection banner")}
            </label>
          </div>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={appearance.disclaimerOverride}
              onChange={(event) =>
                setAppearance({
                  ...appearance,
                  disclaimerOverride: event.target.checked,
                })
              }
            />
            {t("Override inspection disclaimer")}
          </label>
          <Field label={t("Inspection disclaimer")}>
            <textarea
              rows={3}
              disabled={!appearance.disclaimerOverride}
              value={appearance.disclaimer}
              onChange={(event) =>
                setAppearance({ ...appearance, disclaimer: event.target.value })
              }
            />
          </Field>
          <button
            type="button"
            className="button small"
            onClick={() =>
              setAppearance(
                inspectionAppearance(
                  defaultInspectionAppearance,
                  db.replica.preferences,
                ),
              )
            }
          >
            {t("Reset appearance to default")}
          </button>
        </details>
        <div className="inspection-category-list">
          {categories.map((category, index) => (
            <section
              key={category.id}
              className="inspection-category"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => drop(event, category.id)}
            >
              <div className="inspection-category-heading">
                <button
                  className="icon-button"
                  type="button"
                  draggable
                  aria-label={t("Drag category")}
                  onDragStart={(event) => drag(event, "category", category.id)}
                >
                  <GripVertical size={16} />
                </button>
                <input
                  aria-label={t("Category name")}
                  value={category.name}
                  onChange={(event) =>
                    changeCategory(category.id, { name: event.target.value })
                  }
                />
                <button
                  className="icon-button"
                  type="button"
                  disabled={index === 0}
                  aria-label={t("Move category up")}
                  onClick={() =>
                    setCategories(reordered(categories, index, index - 1))
                  }
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  className="icon-button"
                  type="button"
                  disabled={index === categories.length - 1}
                  aria-label={t("Move category down")}
                  onClick={() =>
                    setCategories(reordered(categories, index, index + 1))
                  }
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  className="icon-button"
                  type="button"
                  aria-label={t("Delete category")}
                  onClick={() =>
                    setCategories(
                      categories.filter((row) => row.id !== category.id),
                    )
                  }
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <div className="inspection-template-items">
                {category.items.map((item, itemIndex) => (
                  <div
                    key={item.id}
                    className="inspection-template-item"
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => drop(event, category.id, item.id)}
                  >
                    <button
                      type="button"
                      className="icon-button"
                      draggable
                      aria-label={t("Drag check item")}
                      onDragStart={(event) =>
                        drag(event, "item", item.id, category.id)
                      }
                    >
                      <GripVertical size={14} />
                    </button>
                    <div>
                      <input
                        aria-label={t("Check item name")}
                        value={item.name}
                        onChange={(event) =>
                          changeCategory(category.id, {
                            items: category.items.map((row) =>
                              row.id === item.id
                                ? { ...row, name: event.target.value }
                                : row,
                            ),
                          })
                        }
                      />
                      <input
                        aria-label={t("Check item description")}
                        placeholder={t("Check item description")}
                        value={item.description}
                        onChange={(event) =>
                          changeCategory(category.id, {
                            items: category.items.map((row) =>
                              row.id === item.id
                                ? { ...row, description: event.target.value }
                                : row,
                            ),
                          })
                        }
                      />
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      disabled={itemIndex === 0}
                      aria-label={t("Move check item up")}
                      onClick={() =>
                        changeCategory(category.id, {
                          items: reordered(
                            category.items,
                            itemIndex,
                            itemIndex - 1,
                          ),
                        })
                      }
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      disabled={itemIndex === category.items.length - 1}
                      aria-label={t("Move check item down")}
                      onClick={() =>
                        changeCategory(category.id, {
                          items: reordered(
                            category.items,
                            itemIndex,
                            itemIndex + 1,
                          ),
                        })
                      }
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={t("Delete check item")}
                      onClick={() =>
                        changeCategory(category.id, {
                          items: category.items.filter(
                            (row) => row.id !== item.id,
                          ),
                        })
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
                <button
                  className="button small"
                  type="button"
                  onClick={() =>
                    changeCategory(category.id, {
                      items: [
                        ...category.items,
                        {
                          id: crypto.randomUUID(),
                          name: "新增檢查項目",
                          description: "",
                        },
                      ],
                    })
                  }
                >
                  <Plus size={13} />
                  {t("Add Check Item")}
                </button>
              </div>
            </section>
          ))}
        </div>
        <button
          className="button"
          type="button"
          onClick={() =>
            setCategories([
              ...categories,
              {
                id: crypto.randomUUID(),
                name: "新增分類",
                items: [
                  {
                    id: crypto.randomUUID(),
                    name: "新增檢查項目",
                    description: "",
                  },
                ],
              },
            ])
          }
        >
          <Plus size={15} />
          {t("Add Category")}
        </button>
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <span className="sr-only" role="status">
          {status}
        </span>
      </div>
      <div className="dialog-footer">
        <button className="button" disabled={busy} onClick={() => void save()}>
          <Save size={15} />
          {t("Save changes")}
        </button>
        <button
          className="button primary"
          disabled={busy}
          onClick={() => void save(true)}
        >
          {t("Save & Use Template")}
        </button>
      </div>
    </Dialog>
  );
}

export function InspectionTemplateManager() {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [editing, setEditing] = useState<DemoRecord | "new" | null>(null);
  const [using, setUsing] = useState("");
  const [remove, setRemove] = useState<DemoRecord>();
  const [error, setError] = useState("");
  return (
    <div>
      <PageHeading title="Inspection templates" description="">
        <button className="button primary" onClick={() => setEditing("new")}>
          <Plus size={16} />
          {t("New inspection template")}
        </button>
      </PageHeading>
      <div className="inspection-template-cards">
        {db.replica.records.inspectionTemplates.map((row) => {
          const categories = inspectionCategories(row.sections);
          return (
            <article className="panel inspection-template-card" key={row.id}>
              <h3>{String(row.name)}</h3>
              <p>{String(row.description)}</p>
              <div>
                <Badge status={row.active ? "Active" : "Inactive"} />
                <small>
                  {t("{count} categories", { count: categories.length })} ·{" "}
                  {t("{count} check items", {
                    count: categories.reduce(
                      (sum, category) => sum + category.items.length,
                      0,
                    ),
                  })}
                </small>
              </div>
              <div className="record-actions">
                <button
                  className="button small primary"
                  onClick={() => setEditing(row)}
                >
                  {t("Edit")}
                </button>
                <button
                  className="button small"
                  onClick={() => setUsing(row.id)}
                >
                  {t("Use Template")}
                </button>
                <button
                  className="icon-button"
                  aria-label={t("Duplicate {name}", { name: String(row.name) })}
                  onClick={async () => {
                    try {
                      await api("/inspection-templates", {
                        method: "POST",
                        body: JSON.stringify({
                          ...row,
                          name: `${row.name}（副本）`,
                          categories: categories.map((category) => ({
                            ...category,
                            id: crypto.randomUUID(),
                            items: category.items.map((item) => ({
                              ...item,
                              id: crypto.randomUUID(),
                            })),
                          })),
                        }),
                      });
                      await reload();
                      notify("Template duplicated.");
                    } catch (e) {
                      setError(
                        e instanceof Error
                          ? e.message
                          : "Could not save changes.",
                      );
                    }
                  }}
                >
                  <Copy size={14} />
                </button>
                <button
                  className="icon-button"
                  aria-label={t("Delete {name}", { name: String(row.name) })}
                  onClick={() => setRemove(row)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      {editing && (
        <InspectionTemplateEditor
          record={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onUse={(id) => {
            setEditing(null);
            setUsing(id);
          }}
        />
      )}
      {using && (
        <InspectionEditor
          initialTemplate={using}
          onClose={() => setUsing("")}
        />
      )}
      {remove && (
        <Dialog
          title="Delete inspection template?"
          onClose={() => setRemove(undefined)}
        >
          <div className="dialog-body">
            <p>{String(remove.name)}</p>
            <p>{t("Existing inspection results remain available.")}</p>
          </div>
          <div className="dialog-footer">
            <button className="button" onClick={() => setRemove(undefined)}>
              {t("Cancel")}
            </button>
            <button
              className="button danger-outline"
              onClick={async () => {
                try {
                  await api("/delete-records", {
                    method: "POST",
                    body: JSON.stringify({
                      resource: "inspectionTemplates",
                      ids: [remove.id],
                    }),
                  });
                  await reload();
                  setRemove(undefined);
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "Could not save changes.",
                  );
                  setRemove(undefined);
                }
              }}
            >
              {t("Delete")}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

export function InspectionEditor({
  record,
  initialTemplate = "",
  initialOrder,
  initialContext,
  lockVehicle = false,
  onClose,
}: {
  record?: DemoRecord;
  initialTemplate?: string;
  initialOrder?: import("@/lib/types").WorkOrder;
  initialContext?: { customerId: string; vehicleId: string };
  lockVehicle?: boolean;
  onClose: () => void;
}) {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [saved, setSaved] = useState(record);
  const [tab, setTab] = useState("Checklist");
  const [filter, setFilter] = useState("All");
  const [template, setTemplate] = useState(
    String(record?.templateId || initialTemplate),
  );
  const [customer, setCustomer] = useState(
    String(
      record?.customerId ||
        initialOrder?.customerId ||
        initialContext?.customerId ||
        "",
    ),
  );
  const [vehicle, setVehicle] = useState(
    String(
      record?.vehicleId ||
        initialOrder?.vehicleId ||
        initialContext?.vehicleId ||
        "",
    ),
  );
  const [results, setResults] = useState<InspectionResult[]>(() =>
    initialTemplate && !record
      ? applyInspectionTemplate(
          inspectionCategories(
            db.replica.records.inspectionTemplates.find(
              (row) => row.id === initialTemplate,
            )?.sections,
          ),
        )
      : inspectionResults(record),
  );
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [photoSource, setPhotoSource] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState("");
  const [images, setImages] = useState<InspectionPhoto[]>(() =>
    inspectionPhotos(record),
  );
  const [damage, setDamage] = useState(String(record?.damage || ""));
  const [notes, setNotes] = useState(String(record?.notes || ""));
  const [state, setState] = useState(String(record?.status || "Draft"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [discard, setDiscard] = useState(false);
  const [baseline, setBaseline] = useState(() =>
    JSON.stringify({
      template,
      customer,
      vehicle,
      results,
      images,
      damage,
      notes,
      state,
    }),
  );
  const contentDirty =
    JSON.stringify({
      template,
      customer,
      vehicle,
      results,
      images,
      damage,
      notes,
      state,
    }) !== baseline;
  const [number, setNumber] = useState(
    String(
      record?.number ||
        `INSP-${new Date().getFullYear()}-${String(db.replica.records.inspections.length + 1001)}`,
    ),
  );
  const [date, setDate] = useState(String(record?.date || localDate()));
  const [technician, setTechnician] = useState(
    String(record?.technician || db.settings.owner),
  );
  const dirty =
    contentDirty ||
    number !==
      String(
        saved?.number ||
          `INSP-${new Date().getFullYear()}-${String(db.replica.records.inspections.length + 1001)}`,
      ) ||
    date !== String(saved?.date || localDate()) ||
    technician !== String(saved?.technician || db.settings.owner);
  const categories = [...new Set(results.map((row) => row.category))];
  async function addPhotos(files: File[]) {
    if (files.length > 10 || files.length + images.length > 50) {
      setError(
        "Upload up to 10 images at a time, with at most 50 per inspection.",
      );
      return;
    }
    setBusy(true);
    try {
      const next = await Promise.all(
        files.map(async (file) => ({
          id: crypto.randomUUID(),
          src: await readImage(file),
          caption: "檢查紀錄照片",
        })),
      );
      setImages((rows) => [...rows, ...next]);
      setPhotoSource(false);
      setError("");
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function updateResult(id: string, changes: Partial<InspectionResult>) {
    setResults((rows) =>
      rows.map((row) => (row.id === id ? { ...row, ...changes } : row)),
    );
  }
  async function save(event: FormEvent, send = false) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const row = await api<DemoRecord>(
        `/inspection-workspace${saved ? `/${saved.id}` : ""}`,
        {
          method: saved ? "PATCH" : "POST",
          body: JSON.stringify({
            number,
            date,
            workOrderId: initialOrder?.id || saved?.workOrderId || "",
            technician,
            templateId: template,
            customerId: customer,
            vehicleId: vehicle,
            results,
            images,
            damage,
            notes,
            status: state,
            expectedVersion: Number(saved?.version || 0),
          }),
        },
      );
      if (send) {
        await api(`/records/inspections/${row.id}/actions`, {
          method: "POST",
          body: JSON.stringify({ action: "send" }),
        });
        row.status = "Sent";
        setState("Sent");
      }
      setSaved(row);
      setBaseline(
        JSON.stringify({
          template,
          customer,
          vehicle,
          results,
          images,
          damage,
          notes,
          state: send ? "Sent" : state,
        }),
      );
      await reload();
      notify(send ? "Mock message sent" : "Inspection saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={record ? "Inspection" : "New Inspection"}
      wide
      onClose={onClose}
      onRequestClose={() => (dirty ? setDiscard(true) : onClose())}
    >
      <form onSubmit={(event) => void save(event)} className="inspection-form">
        <div className="dialog-body">
          <div className="form-grid inspection-meta">
            <Field label={t("Inspection number")}>
              <input
                required
                value={number}
                onChange={(event) => setNumber(event.target.value)}
              />
            </Field>
            <Field label={t("Date")}>
              <input
                required
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </Field>
            <Field label={t("Client")}>
              <select
                required
                disabled={lockVehicle}
                value={customer}
                onChange={(event) => {
                  setCustomer(event.target.value);
                  setVehicle("");
                }}
              >
                <option value="">{t("Select…")}</option>
                {db.customers.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Vehicle")}>
              <select
                required
                disabled={lockVehicle}
                value={vehicle}
                onChange={(event) => setVehicle(event.target.value)}
              >
                <option value="">{t("Select…")}</option>
                {db.vehicles
                  .filter((row) => row.customerId === customer)
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.plate} · {row.make} {row.model}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label={t("Technician")}>
              <input
                value={technician}
                onChange={(event) => setTechnician(event.target.value)}
              />
            </Field>
            <Field label={t("Status")}>
              <select
                value={state}
                onChange={(event) => setState(event.target.value)}
              >
                {["Draft", "In progress", "Completed", "Sent"].map((value) => (
                  <option value={value} key={value}>
                    {t(value)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Inspection template")}>
              <select
                value={template}
                onChange={(event) => {
                  const id = event.target.value;
                  setTemplate(id);
                  if (id)
                    setResults(
                      applyInspectionTemplate(
                        inspectionCategories(
                          db.replica.records.inspectionTemplates.find(
                            (row) => row.id === id,
                          )?.sections,
                        ),
                        results,
                      ),
                    );
                }}
              >
                <option value="">{t("Custom checklist")}</option>
                {db.replica.records.inspectionTemplates
                  .filter((row) => row.active || row.id === template)
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {String(row.name)}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
          <div className="module-tabs inspection-tabs">
            {["Checklist", "Damage", "Pictures", "Summary"].map((value) => (
              <button
                type="button"
                key={value}
                className={value === tab ? "active" : ""}
                onClick={() => setTab(value)}
              >
                {t(value)}
                {value === "Pictures" && ` (${images.length})`}
              </button>
            ))}
          </div>
          {tab === "Checklist" && (
            <div className="inspection-checklist">
              <div className="inspection-condition-filters">
                {["All", ...inspectionStatuses].map((value) => (
                  <button
                    className={filter === value ? "active" : ""}
                    type="button"
                    key={value}
                    onClick={() => setFilter(value)}
                  >
                    {t(value)}
                    <span>
                      {
                        results.filter(
                          (row) => value === "All" || row.status === value,
                        ).length
                      }
                    </span>
                  </button>
                ))}
              </div>
              {categories.map((category) => (
                <section key={category} className="inspection-check-group">
                  <h3>{category}</h3>
                  {results
                    .filter(
                      (row) =>
                        row.category === category &&
                        (filter === "All" || row.status === filter),
                    )
                    .map((row) => (
                      <div className="inspection-check-row" key={row.id}>
                        <div>
                          <strong>{row.name}</strong>
                          <small>
                            {
                              inspectionCategories(
                                db.replica.records.inspectionTemplates.find(
                                  (value) => value.id === template,
                                )?.sections,
                              )
                                .flatMap((value) => value.items)
                                .find((item) => item.id === row.id)?.description
                            }
                          </small>
                        </div>
                        <div className="inspection-check-statuses">
                          {inspectionStatuses.map((value) => (
                            <button
                              type="button"
                              className={`condition-${value.toLowerCase().replaceAll(" ", "-")} ${row.status === value ? "active" : ""}`}
                              key={value}
                              aria-label={`${row.name} · ${t(value)}`}
                              aria-pressed={row.status === value}
                              onClick={() =>
                                updateResult(row.id, { status: value })
                              }
                            >
                              {t(value)}
                            </button>
                          ))}
                        </div>
                        <input
                          aria-label={`${row.name} · ${t("Notes")}`}
                          placeholder={t("Notes")}
                          value={row.notes}
                          onChange={(event) =>
                            updateResult(row.id, { notes: event.target.value })
                          }
                        />
                      </div>
                    ))}
                </section>
              ))}
            </div>
          )}
          {tab === "Damage" && (
            <div className="inspection-damage">
              <div className="damage-areas">
                {[
                  ["Front", "前方"],
                  ["Left side", "左側"],
                  ["Roof", "車頂"],
                  ["Right side", "右側"],
                  ["Rear", "後方"],
                ].map(([label, value]) => (
                  <button
                    className="button"
                    type="button"
                    key={label}
                    onClick={() =>
                      setDamage(`${damage}${damage ? "\n" : ""}${value}－`)
                    }
                  >
                    {t(label)}
                  </button>
                ))}
              </div>
              <Field label={t("Damage report")}>
                <textarea
                  rows={9}
                  value={damage}
                  onChange={(event) => setDamage(event.target.value)}
                />
              </Field>
            </div>
          )}
          {tab === "Pictures" && (
            <div className="inspection-pictures">
              <button
                type="button"
                className="file-drop"
                disabled={busy || images.length >= 50}
                onClick={() => {
                  setSelectedPhoto("");
                  setPhotoSource(true);
                }}
              >
                <Plus size={23} />
                <strong>{t("Add inspection photos")}</strong>
                <small>
                  {t("Up to 10 images per upload, 50 images per inspection")}
                </small>
              </button>
              <input
                ref={cameraInput}
                hidden
                type="file"
                accept="image/png,image/jpeg,image/webp"
                capture="environment"
                onChange={(event) => {
                  void addPhotos(Array.from(event.target.files || []));
                  event.target.value = "";
                }}
              />
              <input
                ref={galleryInput}
                hidden
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={(event) => {
                  void addPhotos(Array.from(event.target.files || []));
                  event.target.value = "";
                }}
              />
              {photoSource && (
                <Dialog
                  title="Photo source"
                  onClose={() => setPhotoSource(false)}
                >
                  <div className="dialog-body form-stack">
                    <button
                      type="button"
                      className="button"
                      disabled={busy}
                      onClick={() => cameraInput.current?.click()}
                    >
                      {t("Camera")}
                    </button>
                    <button
                      type="button"
                      className="button"
                      disabled={busy}
                      onClick={() => galleryInput.current?.click()}
                    >
                      {t("Gallery")}
                    </button>
                    {selectedPhoto && (
                      <button
                        type="button"
                        className="button danger-outline"
                        onClick={() => {
                          setImages((rows) =>
                            rows.filter((row) => row.id !== selectedPhoto),
                          );
                          setPhotoSource(false);
                        }}
                      >
                        {t("Delete image")}
                      </button>
                    )}
                  </div>
                </Dialog>
              )}
              <div className="inspection-photo-grid">
                {images.map((image, index) => (
                  <article key={image.id}>
                    <button
                      type="button"
                      className="inspection-photo-source-button"
                      aria-label={t("Photo source")}
                      onClick={() => {
                        setSelectedPhoto(image.id);
                        setPhotoSource(true);
                      }}
                    >
                      <img src={image.src} alt={image.caption} />
                    </button>
                    <input
                      aria-label={t("Photo caption")}
                      value={image.caption}
                      onChange={(event) =>
                        setImages(
                          images.map((row) =>
                            row.id === image.id
                              ? { ...row, caption: event.target.value }
                              : row,
                          ),
                        )
                      }
                    />
                    <div className="record-actions">
                      <button
                        className="icon-button"
                        type="button"
                        aria-label={t("Move photo up")}
                        disabled={!index}
                        onClick={() =>
                          setImages(reordered(images, index, index - 1))
                        }
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        className="icon-button"
                        type="button"
                        aria-label={t("Move photo down")}
                        disabled={index === images.length - 1}
                        onClick={() =>
                          setImages(reordered(images, index, index + 1))
                        }
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        className="icon-button"
                        type="button"
                        aria-label={t("Delete photo")}
                        onClick={() =>
                          setImages(images.filter((row) => row.id !== image.id))
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
          {tab === "Summary" && (
            <div className="inspection-summary">
              <div className="metric-strip">
                {inspectionStatuses.map((value) => (
                  <div key={value}>
                    <small>{t(value)}</small>
                    <strong>
                      {results.filter((row) => row.status === value).length}
                    </strong>
                  </div>
                ))}
              </div>
              <Field label={t("Inspection summary")}>
                <textarea
                  rows={6}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                />
              </Field>
              {saved && (
                <DocumentOutput
                  target={{
                    kind: "Inspection",
                    id: saved.id,
                    formType: "Inspection",
                  }}
                  label="Preview saved inspection"
                />
              )}
            </div>
          )}
          {error && (
            <p className="form-error" role="alert">
              {t(error)}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          <button
            className="button"
            type="button"
            onClick={() => (dirty ? setDiscard(true) : onClose())}
          >
            {t("Close")}
          </button>
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={(event) => {
              if (event.currentTarget.form?.reportValidity())
                void save(event, true);
            }}
          >
            {t("Save and send mock report")}
          </button>
          <button className="button primary" type="submit" disabled={busy}>
            <Save size={15} />
            {t(busy ? "Saving…" : "Save inspection")}
          </button>
        </div>
      </form>
      {discard && (
        <Dialog
          title="Discard unsaved changes?"
          onClose={() => setDiscard(false)}
        >
          <div className="dialog-body">
            <p>{t("Your unsaved inspection edits will be discarded.")}</p>
          </div>
          <div className="dialog-footer">
            <button className="button" onClick={() => setDiscard(false)}>
              {t("Keep editing")}
            </button>
            <button className="button danger-outline" onClick={onClose}>
              {t("Discard and close")}
            </button>
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}

export function InspectionsPage() {
  return (
    <Suspense>
      <InspectionsPageQuery />
    </Suspense>
  );
}
function InspectionsPageQuery() {
  const query = useSearchParams();
  return <InspectionsPageContent key={query.toString()} />;
}
function InspectionsPageContent() {
  const flow = useDraftTransfer();
  const { db } = useWorkspace();
  const { t } = useI18n();
  const query = useSearchParams();
  const initialVehicle = db.vehicles.find((row) => row.id === flow.vehicleId);
  const [editing, setEditing] = useState<DemoRecord | "new" | null>(
    query.get("new") === "1"
      ? "new"
      : db.replica.records.inspections.find(
          (row) => row.id === query.get("inspectionId"),
        ) || null,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const columns: GridColumn<DemoRecord>[] = [
    {
      key: "number",
      label: "Inspection number",
      value: (row) => String(row.number),
    },
    {
      key: "date",
      label: "Date",
      kind: "date",
      value: (row) => String(row.date),
    },
    {
      key: "customerId",
      label: "Client",
      value: (row) =>
        db.customers.find((customer) => customer.id === row.customerId)?.name ||
        "",
    },
    {
      key: "vehicleId",
      label: "Vehicle",
      value: (row) =>
        db.vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.plate ||
        "",
    },
    {
      key: "status",
      label: "Status",
      kind: "status",
      value: (row) => String(row.status),
    },
    {
      key: "attention",
      label: "Needs attention",
      value: (row) =>
        inspectionResults(row).filter((result) =>
          ["Attention", "Urgent"].includes(result.status),
        ).length,
    },
  ];
  return (
    <div className="page-enter">
      <DraftFlowBanner draftId={flow.draftId} />
      <PageHeading title="Inspections" description="">
        <Link className="button" href="/settings/?panel=inspectionTemplates">
          {t("Inspection templates")}
        </Link>
        <button className="button primary" onClick={() => setEditing("new")}>
          <Plus size={16} />
          {t("New Inspection")}
        </button>
      </PageHeading>
      <RecordGrid
        id="inspections"
        title="Inspections"
        rows={db.replica.records.inspections.filter(
          (row) => !flow.vehicleId || row.vehicleId === flow.vehicleId,
        )}
        columns={columns}
        initialColumns={[
          "number",
          "date",
          "customerId",
          "vehicleId",
          "status",
          "attention",
        ]}
        dateValue={(row) => String(row.date)}
        onOpen={(row) => setEditing(row)}
        onEdit={(row) => setEditing(row)}
        deleteResource="inspections"
      />
      {error && (
        <p role="alert" className="form-error">
          {t(error)}
        </p>
      )}
      {flow.draft && (
        <section className="panel inspection-transfer-list">
          <h2>{t("Attach an inspection")}</h2>
          {db.replica.records.inspections
            .filter((row) => row.vehicleId === flow.vehicleId)
            .map((row) => (
              <div className="related-list-row" key={row.id}>
                <span>
                  {String(row.number)} · {t(String(row.status))}
                </span>
                <button
                  className="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError("");
                    try {
                      await flow.transfer({ inspectionId: row.id });
                    } catch (error) {
                      setError((error as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {t("Attach and return")}
                </button>
              </div>
            ))}
        </section>
      )}
      {editing && (
        <InspectionEditor
          lockVehicle={Boolean(flow.draftId)}
          initialContext={
            initialVehicle
              ? {
                  vehicleId: initialVehicle.id,
                  customerId: initialVehicle.customerId,
                }
              : undefined
          }
          record={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
