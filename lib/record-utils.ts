import type { Database } from "./types";
import {
  resources,
  type DemoRecord,
  type RecordField,
  type Reference,
  type ResourceKey,
} from "./replica";

export function referenceOptions(
  db: Database,
  reference?: Reference,
): { value: string; label: string }[] {
  switch (reference) {
    case "customer":
      return db.customers.map((c) => ({ value: c.id, label: c.name }));
    case "vehicle":
      return db.vehicles.map((v) => ({
        value: v.id,
        label: `${v.plate} · ${v.make} ${v.model}`,
      }));
    case "invoice":
      return db.invoices
        .filter((i) => i.kind === "Invoice")
        .map((i) => ({
          value: i.id,
          label: `${i.number} · ${db.customers.find((c) => c.id === i.customerId)?.name ?? ""}`,
        }));
    case "work-order":
      return db.workOrders.map((o) => ({
        value: o.id,
        label: `${o.number} · ${o.title}`,
      }));
    case "part":
      return db.parts.map((p) => ({
        value: p.id,
        label: `${p.sku} · ${p.name}`,
      }));
    case "vendor":
      return db.replica.records.vendors.map((v) => ({
        value: v.id,
        label: String(v.name),
      }));
    case "service":
      return db.replica.records.services.map((v) => ({
        value: v.id,
        label: String(v.name),
      }));
    case "employee":
      return db.replica.records.employees.map((v) => ({
        value: v.id,
        label: String(v.name),
      }));
    case "role":
      return db.replica.records.roles.map((v) => ({
        value: v.id,
        label: String(v.name),
      }));
    case "inspection-template":
      return db.replica.records.inspectionTemplates.map((v) => ({
        value: v.id,
        label: String(v.name),
      }));
    default:
      return [];
  }
}

export function displayField(
  db: Database,
  row: DemoRecord,
  field: RecordField,
) {
  if (field.reference) {
    const options = referenceOptions(db, field.reference);
    const values = Array.isArray(row[field.key])
      ? (row[field.key] as string[])
      : [String(row[field.key] ?? "")];
    return values
      .map((value) => options.find((o) => o.value === value)?.label ?? value)
      .filter(Boolean)
      .join(", ");
  }
  const value = row[field.key];
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return value ?? "";
}

export function isResource(value: string): value is ResourceKey {
  return Object.hasOwn(resources, value);
}
