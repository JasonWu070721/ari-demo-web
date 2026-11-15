"use client";
import { normalizeOdometerUnit } from "@/lib/odometer";

import { useI18n } from "./i18n-provider";

import { useState, type FormEvent } from "react";
import { CircleAlert, LoaderCircle, Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { localDate, money, orderTotal } from "@/lib/format";
import type { CreateKind, LineItem } from "@/lib/types";
import { Dialog, Field } from "./ui";
import { useWorkspace } from "./workspace-provider";

const titles: Record<CreateKind, string> = {
  "work-order": "New work order",
  customer: "New customer",
  vehicle: "Add a vehicle",
  appointment: "Schedule an appointment",
  part: "Add an inventory item",
  estimate: "New estimate",
};
const endpoints: Record<CreateKind, string> = {
  "work-order": "/work-orders",
  customer: "/customers",
  vehicle: "/vehicles",
  appointment: "/appointments",
  part: "/parts",
  estimate: "/estimates",
};
const team = ["陳大偉", "李明哲", "黃柏翰", "吳俊傑"];

export function CreateDialog({ kind }: { kind: CreateKind }) {
  const { t } = useI18n();
  const { db, setModal, reload, notify, inspect } = useWorkspace();
  const [customerId, setCustomerId] = useState(db.customers[0]?.id ?? "");
  const [vehicleId, setVehicleId] = useState(
    db.vehicles.find((v) => v.customerId === db.customers[0]?.id)?.id ?? "",
  );
  const [items, setItems] = useState<LineItem[]>([
    {
      id: "draft-1",
      name: "維修檢查工資",
      type: "Labor",
      quantity: 1,
      price: db.settings.laborRate,
    },
    {
      id: "draft-2",
      name: "保養零件與耗材",
      type: "Part",
      quantity: 1,
      price: 2600,
    },
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const related = ["work-order", "appointment", "estimate"].includes(kind);
  const hasItems = kind === "work-order" || kind === "estimate";
  const vehicles = db.vehicles.filter((v) => v.customerId === customerId);

  const updateItem = (index: number, patch: Partial<LineItem>) =>
    setItems((values) =>
      values.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form);
    for (const field of [
      "year",
      "mileage",
      "duration",
      "stock",
      "minimum",
      "cost",
      "price",
    ])
      if (form.has(field)) body[field] = Number(form.get(field));
    if (related || kind === "vehicle") body.customerId = customerId;
    if (related) body.vehicleId = vehicleId;
    if (hasItems) body.items = items;
    setBusy(true);
    setError("");
    try {
      const record = await api<{ id: string }>(endpoints[kind], {
        method: "POST",
        body: JSON.stringify(body),
      });
      await reload();
      notify(
        kind === "appointment"
          ? "Appointment scheduled successfully."
          : `${kind === "work-order" ? "Work order" : kind === "part" ? "Inventory item" : kind[0].toUpperCase() + kind.slice(1)} created successfully.`,
      );
      inspect(kind === "estimate" ? "invoice" : kind, record.id);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not save. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={titles[kind]}
      subtitle={
        related
          ? t("Bring the customer, vehicle and service together.")
          : t("Keep the details that make your shop run smoothly.")
      }
      onClose={() => setModal(null)}
      wide={hasItems}
    >
      <form
        className="record-form"
        method="post"
        action={`/api/v1${endpoints[kind]}`}
        onSubmit={submit}
      >
        <div className="dialog-body">
          {(related || kind === "vehicle") && (
            <>
              <h3 className="form-section-title">
                {related ? t("Customer & vehicle") : t("Vehicle owner")}
              </h3>
              <div className="form-grid">
                <Field label={t("Customer *")}>
                  <select
                    name="customerId"
                    required
                    value={customerId}
                    onChange={(event) => {
                      setCustomerId(event.target.value);
                      setVehicleId(
                        db.vehicles.find(
                          (v) => v.customerId === event.target.value,
                        )?.id ?? "",
                      );
                    }}
                  >
                    {db.customers.map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.name} · {customer.phone}
                      </option>
                    ))}
                  </select>
                </Field>
                {related && (
                  <Field
                    label={t("Vehicle *")}
                    hint={
                      vehicles.length === 0
                        ? t("Add a vehicle for this customer first.")
                        : undefined
                    }
                  >
                    <select
                      name="vehicleId"
                      required
                      value={vehicleId}
                      onChange={(e) => setVehicleId(e.target.value)}
                    >
                      <option value="">{t("Select a vehicle")}</option>
                      {vehicles.map((vehicle) => (
                        <option key={vehicle.id} value={vehicle.id}>
                          {vehicle.make} {vehicle.model} · {vehicle.plate}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
              </div>
            </>
          )}
          {kind === "customer" && (
            <div className="form-grid">
              <Field label={t("Full name *")}>
                <input
                  name="name"
                  required
                  autoComplete="name"
                  placeholder={t("e.g. 林建宏")}
                  autoFocus
                />
              </Field>
              <Field label={t("Phone *")}>
                <input
                  name="phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  placeholder="0912-345-678"
                />
              </Field>
              <Field label={t("Email")}>
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="customer@example.com"
                />
              </Field>
              <Field label={t("Address")}>
                <input
                  name="address"
                  autoComplete="street-address"
                  placeholder={t("e.g. 臺北市信義區…")}
                />
              </Field>
            </div>
          )}
          {kind === "vehicle" && (
            <div className="form-grid">
              <Field label={t("Make *")}>
                <input name="make" required placeholder="Toyota" autoFocus />
              </Field>
              <Field label={t("Model *")}>
                <input name="model" required placeholder="Corolla Altis" />
              </Field>
              <Field label={t("License plate *")}>
                <input name="plate" required placeholder="ABC-1234" />
              </Field>
              <Field label={t("Year *")}>
                <input
                  name="year"
                  type="number"
                  required
                  min="1950"
                  max={new Date().getFullYear() + 1}
                  defaultValue="2023"
                />
              </Field>
              <Field
                label={`${t("Odometer")} (${t(normalizeOdometerUnit(db.replica.preferences.odoUnit))}) *`}
              >
                <input
                  name="mileage"
                  type="number"
                  required
                  min="0"
                  step="1"
                  defaultValue="30000"
                />
              </Field>
              <Field label={t("VIN")}>
                <input
                  name="vin"
                  maxLength={17}
                  placeholder={t("17-character vehicle identification")}
                />
              </Field>
            </div>
          )}
          {(hasItems || kind === "appointment") && (
            <>
              <h3 className="form-section-title">{t("Service details")}</h3>
              <Field label={t("Service title *")}>
                <input
                  name={kind === "appointment" ? "service" : "title"}
                  required
                  placeholder={t("e.g. 定期保養與機油更換")}
                  autoFocus
                />
              </Field>
              <div className="form-grid">
                <Field label={t("Technician")}>
                  <select name="technician">
                    {team.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </Field>
                {kind === "work-order" && (
                  <Field label={t("Priority")}>
                    <select name="priority">
                      <option value="Normal">{t("Normal")}</option>
                      <option value="High">{t("High")}</option>
                    </select>
                  </Field>
                )}
                {kind === "work-order" && (
                  <Field label={t("Due date *")}>
                    <input
                      name="dueAt"
                      type="date"
                      required
                      defaultValue={localDate()}
                    />
                  </Field>
                )}
                {kind === "appointment" && (
                  <>
                    <Field label={t("Date *")}>
                      <input
                        name="date"
                        type="date"
                        required
                        defaultValue={localDate()}
                      />
                    </Field>
                    <Field label={t("Time *")}>
                      <input
                        name="time"
                        type="time"
                        required
                        defaultValue="09:00"
                      />
                    </Field>
                    <Field label={t("Duration")}>
                      <select name="duration" defaultValue="60">
                        <option value="30">{t("30 minutes")}</option>
                        <option value="60">{t("1 hour")}</option>
                        <option value="90">{t("1.5 hours")}</option>
                        <option value="120">{t("2 hours")}</option>
                      </select>
                    </Field>
                  </>
                )}
              </div>
            </>
          )}
          {kind === "part" && (
            <div className="form-grid">
              <Field label={t("Part name *")}>
                <input
                  name="name"
                  required
                  placeholder={t("e.g. 全合成機油 5W-30")}
                  autoFocus
                />
              </Field>
              <Field label={t("SKU *")}>
                <input name="sku" required placeholder="PT-1013" />
              </Field>
              <Field label={t("Category")}>
                <select name="category">
                  {[
                    "Fluids",
                    "Filters",
                    "Brakes",
                    "Electrical",
                    "Engine",
                    "Accessories",
                    "Tires",
                  ].map((value) => (
                    <option key={value} value={value}>
                      {t(value)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("Supplier")}>
                <input name="supplier" placeholder={t("e.g. 信義汽材行")} />
              </Field>
              <Field label={t("Quantity in stock *")}>
                <input
                  name="stock"
                  type="number"
                  min="0"
                  step="1"
                  required
                  defaultValue="10"
                />
              </Field>
              <Field label={t("Low-stock threshold *")}>
                <input
                  name="minimum"
                  type="number"
                  min="0"
                  step="1"
                  required
                  defaultValue="5"
                />
              </Field>
              <Field label={t("Unit cost (NT$) *")}>
                <input
                  name="cost"
                  type="number"
                  min="0"
                  step="1"
                  required
                  defaultValue="200"
                />
              </Field>
              <Field label={t("Selling price (NT$) *")}>
                <input
                  name="price"
                  type="number"
                  min="0"
                  step="1"
                  required
                  defaultValue="400"
                />
              </Field>
            </div>
          )}
          {hasItems && (
            <>
              <div className="line-items-heading">
                <h3 className="form-section-title">{t("Parts & labor")}</h3>
                <button
                  type="button"
                  className="text-link"
                  onClick={() =>
                    setItems((old) => [
                      ...old,
                      {
                        id: crypto.randomUUID(),
                        name: "",
                        type: "Part",
                        quantity: 1,
                        price: 0,
                      },
                    ])
                  }
                >
                  <Plus size={14} />
                  {t("Add line item")}
                </button>
              </div>
              <div className="line-items-editor">
                {items.map((item, i) => (
                  <div className="line-item-edit" key={item.id}>
                    <label>
                      <span className="sr-only">
                        {t("Item {number} description", { number: i + 1 })}
                      </span>
                      <input
                        required
                        value={item.name}
                        placeholder={t("Description")}
                        onChange={(e) =>
                          updateItem(i, { name: e.target.value })
                        }
                        aria-label={t("Item {number} description", {
                          number: i + 1,
                        })}
                      />
                    </label>
                    <label>
                      <span className="sr-only">
                        {t("Item {number} type", { number: i + 1 })}
                      </span>
                      <select
                        value={item.type}
                        onChange={(e) =>
                          updateItem(i, {
                            type: e.target.value as LineItem["type"],
                          })
                        }
                        aria-label={t("Item {number} type", { number: i + 1 })}
                      >
                        <option value="Labor">{t("Labor")}</option>
                        <option value="Part">{t("Part")}</option>
                      </select>
                    </label>
                    <label>
                      <span className="sr-only">
                        {t("Item {number} quantity", { number: i + 1 })}
                      </span>
                      <input
                        required
                        type="number"
                        min="1"
                        step="1"
                        value={item.quantity}
                        onChange={(e) =>
                          updateItem(i, { quantity: Number(e.target.value) })
                        }
                        aria-label={t("Item {number} quantity", {
                          number: i + 1,
                        })}
                      />
                    </label>
                    <label>
                      <span className="sr-only">
                        {t("Item {number} price", { number: i + 1 })}
                      </span>
                      <input
                        required
                        type="number"
                        min="0"
                        value={item.price}
                        onChange={(e) =>
                          updateItem(i, { price: Number(e.target.value) })
                        }
                        aria-label={t("Item {number} price", { number: i + 1 })}
                      />
                    </label>
                    <button
                      className="icon-button"
                      type="button"
                      disabled={items.length === 1}
                      aria-label={t("Remove item {number}", { number: i + 1 })}
                      onClick={() =>
                        setItems((old) => old.filter((_, index) => index !== i))
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="form-total">
                <span>
                  {t("Total")} <small>{t("TWD · tax inclusive")}</small>
                </span>
                <strong>{money(orderTotal(items))}</strong>
              </div>
            </>
          )}
          {kind !== "part" && (
            <Field label={t("Notes")}>
              <textarea
                name="notes"
                rows={3}
                placeholder={t("e.g. 完工後請電話通知，客戶預計下午取車。")}
              />
            </Field>
          )}
          {error && (
            <div className="form-error" role="alert">
              <CircleAlert size={17} />
              {t(error)}
            </div>
          )}
        </div>
        <div className="dialog-footer">
          <span className="required-note">{t("* Required fields")}</span>
          <button
            type="button"
            className="button"
            onClick={() => setModal(null)}
          >
            {t("Cancel")}
          </button>
          <button className="button primary" type="submit" disabled={busy}>
            {busy && <LoaderCircle className="spin" size={16} />}
            {busy
              ? t("Saving…")
              : kind === "appointment"
                ? t("Schedule appointment")
                : kind === "vehicle"
                  ? t("Add vehicle")
                  : kind === "part"
                    ? t("Add item")
                    : t(`Create ${kind.replaceAll("-", " ")}`)}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
