"use client";
import { workOrderStatuses } from "@/lib/workflow";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import {
  defaultLaborPrice,
  defaultItemTax,
  documentDueDate,
  markedPartPrice,
  readRules,
  recurringTotal,
  type DisclosureAnswer,
  type DisclosureField,
} from "@/lib/business-rules";
import { localDate, money, orderTotal } from "@/lib/format";
import { type Invoice, type LineItem, type WorkOrder } from "@/lib/types";
import { Dialog, Field } from "./ui";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";

export function DocumentEditor({
  kind,
  id,
}: {
  kind: "WorkOrder" | "Invoice" | "Estimate";
  id?: string;
}) {
  const { db, setModal, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const current =
    kind === "WorkOrder"
      ? db.workOrders.find((o) => o.id === id)
      : db.invoices.find((i) => i.id === id);
  const [customerId, setCustomerId] = useState(current?.customerId ?? "");
  const [vehicleId, setVehicleId] = useState(current?.vehicleId ?? "");
  const [items, setItems] = useState<LineItem[]>(
    current?.items.map((i) => ({ ...i })) ?? [
      {
        id: "new-1",
        name: "",
        type: "Labor",
        quantity: 1,
        price: defaultLaborPrice(db, current?.customerId || ""),
        cost:
          defaultLaborPrice(db, current?.customerId || "") *
          (1 - Number(db.replica.preferences.laborProfitMargin || 0) / 100),
        taxRate: defaultItemTax(db, "Labor", current?.customerId || ""),
      },
    ],
  );
  const [taxRate, setTaxRate] = useState(
    current?.taxRate ?? Number(db.replica.preferences.taxRate ?? 0),
  );
  const [discount, setDiscount] = useState(current?.discount ?? 0);
  const [otherOverride, setOther] = useState<number | undefined>(
    current?.other,
  );
  const [couponCode, setCouponCode] = useState(current?.couponCode || "");
  const [answers, setAnswers] = useState<DisclosureAnswer[]>(
    () =>
      current?.disclosureAnswers ??
      readRules<DisclosureField>(db.replica.preferences.disclosureFields)
        .filter(
          (field) =>
            kind !== "WorkOrder" &&
            (field.showOn === "Both" || field.showOn === kind),
        )
        .map((field) => ({
          ...field,
          value: field.type === "Checkbox" ? false : "",
        })),
  );
  const [dueDate, setDueDate] = useState(
    current?.dueAt ||
      documentDueDate(
        String(db.replica.preferences.paymentTerms || "Net 30"),
        localDate(),
      ),
  );
  const [display, setDisplay] = useState("Detailed");
  const [openedVersion] = useState((current as WorkOrder | undefined)?.version);
  const [catalog, setCatalog] = useState("");
  const [selectedPart, setSelectedPart] = useState("");
  const [selectedService, setSelectedService] = useState("");
  const [selectedPackage, setSelectedPackage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const label = kind === "WorkOrder" ? "Job Card" : kind;
  const subtotal = items.reduce(
    (sum, item) => sum + (item.declined ? 0 : item.quantity * item.price),
    0,
  );
  const recurring = recurringTotal(db, subtotal, taxRate);
  const other = otherOverride ?? recurring.total;
  const otherTax =
    otherOverride === undefined ? recurring.tax : current?.otherTax || 0;
  const total = orderTotal(items, { taxRate, discount, other, otherTax });
  const paid = current && "paid" in current ? current.paid : 0;
  const profit =
    subtotal -
    items
      .filter((item) => !item.declined)
      .reduce((sum, item) => sum + (item.cost ?? 0) * item.quantity, 0) -
    discount;
  function updateItem(
    id: string,
    key: string,
    value: string | number | boolean,
  ) {
    setItems((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, [key]: value } : item,
      ),
    );
  }
  const selectableParts = [
    ...db.parts,
    ...(db.replica.preferences.includeDefaultParts
      ? (db.replica.inventory?.catalog || []).filter(
          (part) =>
            !db.parts.some(
              (own) => own.sku.toLowerCase() === part.sku.toLowerCase(),
            ),
        )
      : []),
  ];
  function addPart(partId: string) {
    const part = selectableParts.find((p) => p.id === partId);
    if (part)
      setItems((previous) => [
        ...previous,
        {
          id: crypto.randomUUID(),
          name: part.name,
          type: "Part",
          quantity: 1,
          price: markedPartPrice(db, part.cost, part.price, customerId),
          cost: part.cost,
          partId: db.parts.some((row) => row.id === part.id)
            ? part.id
            : undefined,
          unit: part.unit,
          taxRate: defaultItemTax(db, "Part", customerId),
        },
      ]);
  }
  function addService(serviceId: string) {
    const service = db.replica.records.services.find((s) => s.id === serviceId);
    if (service)
      setItems((previous) => [
        ...previous,
        {
          id: crypto.randomUUID(),
          name: String(service.name),
          type: "Labor",
          taxRate: defaultItemTax(db, "Labor", customerId),
          quantity: db.replica.preferences.laborRateFixed
            ? 1
            : Number(service.duration) || 1,
          price: db.replica.preferences.laborRateFixed
            ? Number(service.price) || defaultLaborPrice(db, customerId)
            : Number(service.rate) || defaultLaborPrice(db, customerId),
          cost:
            defaultLaborPrice(db, customerId) *
            (1 - Number(db.replica.preferences.laborProfitMargin || 0) / 100),
        },
      ]);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const resource = kind === "WorkOrder" ? "workOrders" : "invoices";
    try {
      const record = await api<WorkOrder | Invoice>(
        `/editor/${resource}${id ? `/${id}` : ""}`,
        {
          method: id ? "PATCH" : "POST",
          body: JSON.stringify({
            ...form,
            kind,
            expectedVersion: kind === "WorkOrder" ? openedVersion : undefined,
            customerId,
            vehicleId,
            taxRate,
            discount,
            other,
            otherTax,
            couponCode,
            disclosureAnswers: answers,
            items,
          }),
        },
      );
      await reload();
      notify("Document saved.");
      setModal({
        type: "detail",
        selection: {
          kind: kind === "WorkOrder" ? "work-order" : "invoice",
          id: record.id,
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={
        id
          ? t("Edit {name}", { name: t(label) })
          : t("New {name}", { name: t(label) })
      }
      subtitle={current?.number}
      wide
      onClose={() => setModal(null)}
    >
      <form
        className="document-editor-form"
        action="/api/v1/editor"
        method="post"
        onSubmit={save}
      >
        <div className="document-editor">
          <div className="document-editor-main">
            <div className="form-grid">
              <Field label={t("Select Client")}>
                <select
                  name="customerId"
                  required
                  value={customerId}
                  onChange={(e) => {
                    const client = db.customers.find(
                      (row) => row.id === e.target.value,
                    );
                    setCustomerId(e.target.value);
                    setVehicleId("");
                    if (!current) {
                      setDueDate(
                        documentDueDate(
                          client?.paymentTerms ||
                            String(
                              db.replica.preferences.paymentTerms || "Net 30",
                            ),
                          localDate(),
                        ),
                      );
                    }
                    const customer = client;
                    setItems((rows) =>
                      rows.map((row) => ({
                        ...row,
                        taxRate: defaultItemTax(db, row.type, client?.id || ""),
                      })),
                    );
                    setTaxRate(
                      customer?.taxExempt
                        ? 0
                        : Number(db.replica.preferences.taxRate ?? 0),
                    );
                    setDiscount(
                      customer?.discount
                        ? (subtotal * customer.discount) / 100
                        : 0,
                    );
                  }}
                >
                  <option value="">{t("Select…")}</option>
                  {db.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("Select Vehicle")}>
                <select
                  name="vehicleId"
                  required
                  value={vehicleId}
                  onChange={(e) => setVehicleId(e.target.value)}
                >
                  <option value="">{t("Select…")}</option>
                  {db.vehicles
                    .filter((v) => v.customerId === customerId)
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate} · {v.make} {v.model}
                      </option>
                    ))}
                </select>
              </Field>
              <div className="full-width">
                <Field label={t("Service title *")}>
                  <input name="title" required defaultValue={current?.title} />
                </Field>
              </div>
            </div>
            <div className="editor-chip-row">
              <details>
                <summary className="button">{t("Inspect & Diagnose")}</summary>
                <div className="editor-link-menu">
                  <Link href="/inspections/" onClick={() => setModal(null)}>
                    {t("Vehicle Inspection")}
                  </Link>
                  <Link href="/diagnose/" onClick={() => setModal(null)}>
                    {t("Issues Found or Reported")}
                  </Link>
                  <Link href="/labor-guides/" onClick={() => setModal(null)}>
                    {t("Labor Guides")}
                  </Link>
                </div>
              </details>
              <details>
                <summary className="button">{t("Integrations")}</summary>
                <div className="editor-link-menu">
                  <Link href="/diagnose/" onClick={() => setModal(null)}>
                    {t("AI Diagnose & Maintenance")}
                  </Link>
                  <Link
                    href="/settings/?panel=integrations"
                    onClick={() => setModal(null)}
                  >
                    {t("ProDemand Application")}
                  </Link>
                </div>
              </details>
            </div>
            <div className="editor-section-heading">
              <h3>{t("Parts and Labor")}</h3>
              <div className="segmented">
                {["Detailed", "Compact", "Grouped"].map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={display === value ? "active" : ""}
                    onClick={() => setDisplay(value)}
                  >
                    {t(value)}
                  </button>
                ))}
              </div>
            </div>
            <div className="editor-catalog-buttons">
              {[
                "Select from Inventory",
                "Select from Services",
                "Canned Jobs",
              ].map((value) => (
                <button
                  key={value}
                  className="button small"
                  type="button"
                  onClick={() => setCatalog(catalog === value ? "" : value)}
                >
                  {t(value)}
                </button>
              ))}
            </div>
            {catalog && (
              <div className="catalog-picker">
                {catalog === "Select from Inventory" && (
                  <>
                    <select
                      aria-label={t("Part")}
                      value={selectedPart}
                      onChange={(e) => setSelectedPart(e.target.value)}
                    >
                      <option value="">{t("Select…")}</option>
                      {selectableParts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} · {money(p.price)} ·{" "}
                          {db.parts.some((part) => part.id === p.id)
                            ? `${p.stock} ${t("in stock")}`
                            : t("Default catalog")}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="button"
                      disabled={!selectedPart}
                      onClick={() => addPart(selectedPart)}
                    >
                      {t("Add part")}
                    </button>
                  </>
                )}
                {catalog === "Select from Services" && (
                  <>
                    <select
                      aria-label={t("Labor service")}
                      value={selectedService}
                      onChange={(e) => setSelectedService(e.target.value)}
                    >
                      <option value="">{t("Select…")}</option>
                      {db.replica.records.services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {String(s.name)} · {money(Number(s.price))}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="button"
                      disabled={!selectedService}
                      onClick={() => addService(selectedService)}
                    >
                      {t("Add labor")}
                    </button>
                  </>
                )}
                {catalog === "Canned Jobs" && (
                  <>
                    <select
                      aria-label={t("Canned job")}
                      value={selectedPackage}
                      onChange={(e) => setSelectedPackage(e.target.value)}
                    >
                      <option value="">{t("Select…")}</option>
                      {db.replica.records.packages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {String(p.name)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="button"
                      disabled={!selectedPackage}
                      onClick={() => {
                        const pack = db.replica.records.packages.find(
                          (p) => p.id === selectedPackage,
                        );
                        if (!pack) return;
                        if (Array.isArray(pack.partIds))
                          pack.partIds.forEach(addPart);
                        if (Array.isArray(pack.serviceIds))
                          pack.serviceIds.forEach(addService);
                      }}
                    >
                      {t("Add package")}
                    </button>
                  </>
                )}
              </div>
            )}
            <div className={`editor-items editor-${display.toLowerCase()}`}>
              {(display === "Grouped" ? ["Labor", "Part"] : ["All"]).map(
                (group) => (
                  <section key={group}>
                    {group !== "All" && <h4>{t(group)}</h4>}
                    {items
                      .filter((item) => group === "All" || item.type === group)
                      .map((item, index) => (
                        <div key={item.id} className="editor-line">
                          <label>
                            <span>{t("Type")}</span>
                            <select
                              value={item.type}
                              aria-label={t("Line type {number}", {
                                number: index + 1,
                              })}
                              onChange={(e) =>
                                updateItem(item.id, "type", e.target.value)
                              }
                            >
                              <option value="Labor">{t("Labor")}</option>
                              <option value="Part">{t("Part")}</option>
                            </select>
                          </label>
                          <label className="line-description">
                            <span>{t("Description")}</span>
                            <input
                              required
                              value={item.name}
                              aria-label={t("Line description {number}", {
                                number: index + 1,
                              })}
                              onChange={(e) =>
                                updateItem(item.id, "name", e.target.value)
                              }
                            />
                          </label>
                          <label>
                            <span>{t("Quantity")}</span>
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              required
                              value={item.quantity}
                              aria-label={t("Line quantity {number}", {
                                number: index + 1,
                              })}
                              onChange={(e) =>
                                updateItem(
                                  item.id,
                                  "quantity",
                                  Number(e.target.value),
                                )
                              }
                            />
                          </label>
                          <label>
                            <span>{t("Price")}</span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              required
                              value={item.price}
                              aria-label={t("Line price {number}", {
                                number: index + 1,
                              })}
                              onChange={(e) =>
                                updateItem(
                                  item.id,
                                  "price",
                                  Number(e.target.value),
                                )
                              }
                            />
                          </label>
                          {display !== "Compact" && (
                            <label>
                              <span>{t("Cost")}</span>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={item.cost ?? 0}
                                aria-label={t("Line cost {number}", {
                                  number: index + 1,
                                })}
                                onChange={(e) =>
                                  updateItem(
                                    item.id,
                                    "cost",
                                    Number(e.target.value),
                                  )
                                }
                              />
                            </label>
                          )}
                          <label className="line-declined">
                            <input
                              type="checkbox"
                              checked={item.declined === true}
                              onChange={(event) =>
                                updateItem(
                                  item.id,
                                  "declined",
                                  event.target.checked,
                                )
                              }
                            />
                            {t("Declined")}
                          </label>
                          <strong>
                            {money(
                              item.declined ? 0 : item.price * item.quantity,
                            )}
                          </strong>
                          <button
                            type="button"
                            className="icon-button"
                            disabled={items.length === 1}
                            aria-label={t("Remove line {number}", {
                              number: index + 1,
                            })}
                            onClick={() =>
                              setItems(items.filter((i) => i.id !== item.id))
                            }
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ))}
                  </section>
                ),
              )}
            </div>
            <button
              className="button small"
              type="button"
              onClick={() =>
                setItems([
                  ...items,
                  {
                    id: crypto.randomUUID(),
                    name: "",
                    type: "Labor",
                    quantity: 1,
                    price: defaultLaborPrice(db, customerId),
                    taxRate: defaultItemTax(db, "Labor", customerId),
                    cost:
                      defaultLaborPrice(db, customerId) *
                      (1 -
                        Number(db.replica.preferences.laborProfitMargin || 0) /
                          100),
                  },
                ])
              }
            >
              <Plus size={15} />
              {t("Add line item")}
            </button>
            <div className="form-grid editor-extra-fields">
              <Field label={t("ODO in")}>
                <input
                  name="odoIn"
                  type="number"
                  min="0"
                  defaultValue={
                    current?.odoIn ??
                    db.vehicles.find((v) => v.id === vehicleId)?.mileage ??
                    0
                  }
                />
              </Field>
              <Field label={t("ODO out")}>
                <input
                  name="odoOut"
                  type="number"
                  min="0"
                  defaultValue={current?.odoOut ?? 0}
                />
              </Field>
              <Field label={t("Labels")}>
                <input
                  name="labels"
                  defaultValue={current?.labels}
                  list="document-labels"
                />
                <datalist id="document-labels">
                  {db.replica.records.labels.map((label) => (
                    <option key={label.id}>{String(label.name)}</option>
                  ))}
                </datalist>
              </Field>
              <Field label={t("Customer Signature")}>
                <input
                  name="signature"
                  required={
                    current?.signatureRequired ??
                    (kind !== "WorkOrder" &&
                      db.replica.preferences.requireSignature === true)
                  }
                  defaultValue={current?.signature}
                  placeholder={t("Type customer name")}
                />
              </Field>
              <div className="full-width">
                <Field label={t("Notes")}>
                  <textarea
                    name="notes"
                    rows={3}
                    defaultValue={current?.notes}
                  />
                </Field>
              </div>
            </div>
          </div>
          <aside className="document-editor-summary">
            <div className="editor-company">
              <strong>{db.settings.name}</strong>
              <small>{db.settings.phone}</small>
              <small>{db.settings.address}</small>
            </div>
            <Field label={t("Due date")}>
              <input
                name="dueAt"
                type="date"
                required
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </Field>
            {kind === "WorkOrder" ? (
              <>
                <Field label={t("Job Status")}>
                  <select
                    name="status"
                    defaultValue={current?.status ?? "Scheduled"}
                  >
                    {workOrderStatuses(db).map((status) => (
                      <option key={status} value={status}>
                        {t(status)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Technician")}>
                  <select
                    name="technician"
                    defaultValue={(current as WorkOrder)?.technician ?? ""}
                  >
                    <option value="">{t("Unassigned")}</option>
                    {db.replica.records.employees.map((e) => (
                      <option key={e.id} value={String(e.name)}>
                        {String(e.name)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Priority")}>
                  <select
                    name="priority"
                    defaultValue={(current as WorkOrder)?.priority ?? "Normal"}
                  >
                    <option value="Normal">{t("Normal")}</option>
                    <option value="High">{t("High")}</option>
                  </select>
                </Field>
              </>
            ) : kind === "Estimate" ? (
              <Field label={t("Status")}>
                <select name="status" defaultValue={current?.status ?? "Draft"}>
                  {["Draft", "Sent", "Approved"].map((status) => (
                    <option key={status} value={status}>
                      {t(status)}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
            <dl>
              <div>
                <dt>{t("Subtotal")}</dt>
                <dd>{money(subtotal)}</dd>
              </div>
              <div>
                <dt>{t("Profit from parts / labor")}</dt>
                <dd>{money(profit)}</dd>
              </div>
            </dl>
            <Field label={t("Tax rate (%)")}>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={taxRate}
                onChange={(event) => {
                  const rate = Number(event.target.value);
                  setTaxRate(rate);
                  setItems((rows) =>
                    rows.map((row) => ({ ...row, taxRate: rate })),
                  );
                }}
              />
            </Field>
            <Field label={t("Discount amount")}>
              <input
                type="number"
                min="0"
                max={subtotal}
                step="any"
                value={discount}
                onChange={(e) => setDiscount(Number(e.target.value))}
              />
            </Field>
            <Field label={t("Discount coupon")}>
              <select
                value={
                  db.replica.records.coupons.find(
                    (row) => row.code === couponCode,
                  )?.id || ""
                }
                onChange={(e) => {
                  const coupon = db.replica.records.coupons.find(
                    (c) => c.id === e.target.value,
                  );
                  setCouponCode(String(coupon?.code || ""));
                  setDiscount(
                    coupon
                      ? coupon.type === "Percentage"
                        ? (subtotal * Number(coupon.value)) / 100
                        : Number(coupon.value)
                      : 0,
                  );
                }}
              >
                <option value="">{t("Select…")}</option>
                {db.replica.records.coupons
                  .filter(
                    (c) =>
                      c.active &&
                      (!c.expiresAt || String(c.expiresAt) >= localDate()) &&
                      (!Number(c.maxUsage) ||
                        Number(c.used || 0) < Number(c.maxUsage) ||
                        c.code === couponCode),
                  )
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {String(c.code)} · {String(c.name)}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label={t("Other charges")}>
              <input
                type="number"
                min="0"
                step="any"
                value={other}
                onChange={(e) => setOther(Number(e.target.value))}
              />
            </Field>
            <Field label={t("Template")}>
              <select
                name="templateId"
                defaultValue={current?.templateId ?? ""}
              >
                <option value="">{t("Default")}</option>
                {current?.templateId &&
                  !db.replica.records.templates.some(
                    (template) => template.id === current.templateId,
                  ) && (
                    <option value={current.templateId}>
                      {current.templateSnapshot?.name || t("Deleted template")}
                    </option>
                  )}
                {db.replica.records.templates
                  .filter(
                    (template) =>
                      template.id === current?.templateId ||
                      ((template.channel || "Document") === "Document" &&
                        template.type === label),
                  )
                  .map((template) => (
                    <option key={template.id} value={template.id}>
                      {String(template.name)}
                    </option>
                  ))}
              </select>
            </Field>
            {answers.length > 0 && (
              <fieldset className="document-disclosures">
                <legend>{t("Custom disclosures")}</legend>
                {answers.map((field) => (
                  <Field key={field.id} label={field.label}>
                    {field.type === "Checkbox" ? (
                      <input
                        type="checkbox"
                        required={field.required}
                        checked={field.value === true}
                        onChange={(event) =>
                          setAnswers(
                            answers.map((row) =>
                              row.id === field.id
                                ? { ...row, value: event.target.checked }
                                : row,
                            ),
                          )
                        }
                      />
                    ) : (
                      <input
                        required={field.required}
                        value={String(field.value)}
                        onChange={(event) =>
                          setAnswers(
                            answers.map((row) =>
                              row.id === field.id
                                ? { ...row, value: event.target.value }
                                : row,
                            ),
                          )
                        }
                      />
                    )}
                  </Field>
                ))}
              </fieldset>
            )}
            <dl className="editor-totals">
              <div>
                <dt>{t("Total")}</dt>
                <dd>{money(total)}</dd>
              </div>
              <div>
                <dt>{t("Payments / deposits")}</dt>
                <dd>{money(paid)}</dd>
              </div>
              <div>
                <dt>{t("Balance due")}</dt>
                <dd>{money(total - paid)}</dd>
              </div>
            </dl>
          </aside>
        </div>
        {error && (
          <p className="form-error editor-error" role="alert">
            {t(error)}
          </p>
        )}
        <div className="dialog-footer">
          <button
            type="button"
            className="button"
            onClick={() => setModal(null)}
          >
            {t("Cancel")}
          </button>
          <button type="submit" className="button primary" disabled={busy}>
            <Save size={16} />
            {t(busy ? "Saving…" : "Save & Preview")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
