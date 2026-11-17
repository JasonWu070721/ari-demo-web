import { validBookingDate } from "./booking";
import { dateOnly, localDate } from "./format";
import { vehicleOdometerUnit } from "./odometer";
import type { Database, Invoice, WorkOrder } from "./types";

export function documentSettings(
  db: Database,
  body: Record<string, unknown>,
  current?: WorkOrder | Invoice,
) {
  const number = String(body.number ?? current?.number ?? "").trim();
  if (current && !number) throw new Error("A document number is required.");
  if (
    number &&
    [...db.workOrders, ...db.invoices].some(
      (row) =>
        row.id !== current?.id &&
        row.number.toLocaleLowerCase() === number.toLocaleLowerCase(),
    )
  )
    throw new Error("This document number is already in use.");
  const invoiceDate = String(
    body.invoiceDate ??
      current?.invoiceDate ??
      dateOnly(current?.createdAt || localDate()),
  );
  const orderDate = String(body.orderDate ?? current?.orderDate ?? invoiceDate);
  const scheduledDate = String(
    body.scheduledDate ?? current?.scheduledDate ?? "",
  );
  if (
    ![invoiceDate, orderDate].every(validBookingDate) ||
    (scheduledDate && !validBookingDate(scheduledDate))
  )
    throw new Error("Choose valid document dates.");
  const timestamps: {
    createdAt?: string;
    wipAt?: string;
    completedAt?: string;
    paidAt?: string;
  } = {};
  for (const key of ["createdAt", "wipAt", "completedAt", "paidAt"] as const) {
    if (body[key] === undefined) continue;
    const value = String(body[key]);
    if (key === "createdAt" && !value)
      throw new Error("Choose valid document dates.");
    if (
      value &&
      (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(
        value,
      ) ||
        !validBookingDate(value.slice(0, 10)) ||
        !Number.isFinite(Date.parse(value)))
    )
      throw new Error("Choose valid document dates.");
    const stored = current && Reflect.get(current, key);
    timestamps[key] =
      typeof stored === "string" && dateTimeInput(stored) === value
        ? stored
        : value;
  }
  if (body.odoUnit && !["km", "Miles", "Hours"].includes(String(body.odoUnit)))
    throw new Error("Choose a valid odometer unit.");
  const vehicleId = String(body.vehicleId ?? current?.vehicleId ?? "");
  return {
    number,
    poNumber: String(body.poNumber ?? current?.poNumber ?? "").trim(),
    invoiceDate,
    orderDate,
    scheduledDate,
    odoUnit: body.odoUnit
      ? (body.odoUnit as import("./odometer").OdometerUnit)
      : current?.vehicleId === vehicleId && current.odoUnit
        ? current.odoUnit
        : vehicleOdometerUnit(
            db,
            db.vehicles.find((row) => row.id === vehicleId),
          ),
    ...timestamps,
  };
}

export function dateTimeInput(value?: string) {
  if (!value) return "";
  const date = new Date(value.length === 10 ? `${value}T09:00` : value);
  if (!Number.isFinite(date.getTime())) return "";
  return `${localDate(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}:${String(date.getSeconds()).padStart(2, "0")}.${String(date.getMilliseconds()).padStart(3, "0")}`;
}
