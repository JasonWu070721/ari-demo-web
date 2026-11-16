import {
  vehicleOdometerUnit,
  serviceDistanceInterval,
  normalizeOdometerUnit,
} from "./odometer";
import type { Database } from "./types";
import type { DemoRecord } from "./replica";
import { localDate } from "./format";
import { validBookingDate } from "./booking";

export const reminderServices = [
  "定期保養",
  "機油更換",
  "機油濾芯",
  "空氣濾芯",
  "冷氣濾網",
  "煞車油更換",
  "煞車系統檢查",
  "變速箱油更換",
  "冷卻液更換",
  "火星塞更換",
  "輪胎更換",
  "輪胎對調",
  "四輪定位",
  "電瓶檢查",
  "正時皮帶",
  "雨刷更換",
  "車輛定期檢驗",
  "冷氣保養",
  "其他服務",
];
export function nextServiceDate(date: string, months: number) {
  if (
    !validBookingDate(date) ||
    !Number.isInteger(months) ||
    months < 0 ||
    months > 120
  )
    throw new Error("Choose a valid service date and interval.");
  const [year, month, day] = date.split("-").map(Number);
  const target = new Date(year, month - 1 + months, 1, 12);
  const finalDay = new Date(
    target.getFullYear(),
    target.getMonth() + 1,
    0,
  ).getDate();
  target.setDate(Math.min(day, finalDay));
  return localDate(target);
}
export function normalizeReminder(
  db: Database,
  body: Record<string, unknown>,
  current?: DemoRecord,
): DemoRecord {
  const vehicle = db.vehicles.find(
    (row) => row.id === (body.vehicleId ?? current?.vehicleId),
  );
  if (!vehicle) throw new Error("Choose a vehicle first.");
  const workOrderId = String(body.workOrderId ?? current?.workOrderId ?? "");
  if (workOrderId) {
    const order = db.workOrders.find((row) => row.id === workOrderId);
    if (
      !order ||
      order.vehicleId !== vehicle.id ||
      order.customerId !== vehicle.customerId
    )
      throw new Error("Choose the job’s customer and vehicle.");
  }
  const serviceDate = String(
    body.serviceDate || current?.serviceDate || localDate(),
  );
  const months = Number(
    body.recurrenceMonths ?? current?.recurrenceMonths ?? 6,
  );
  const unit = normalizeOdometerUnit(
    body.unit || current?.unit,
    vehicleOdometerUnit(db, vehicle),
  );
  const odoInterval = Number(
    body.recurrenceOdo ??
      current?.recurrenceOdo ??
      serviceDistanceInterval(unit),
  );
  const odometer = Number(
    body.serviceOdometer ?? current?.serviceOdometer ?? vehicle.mileage,
  );
  const recurrenceChanged = ["serviceOdometer", "recurrenceOdo"].some((key) =>
    Object.hasOwn(body, key),
  );
  const dateChanged = ["serviceDate", "recurrenceMonths"].some((key) =>
    Object.hasOwn(body, key),
  );
  const dueMileage = Number(
    body.dueMileage ??
      (recurrenceChanged
        ? odometer + odoInterval
        : (current?.dueMileage ?? odometer + odoInterval)),
  );
  const dueAt = String(
    body.dueAt ||
      (!dateChanged && current?.dueAt) ||
      nextServiceDate(serviceDate, months),
  );
  const days = Number(body.notificationDays ?? current?.notificationDays ?? 7);
  if (
    ![odoInterval, odometer, dueMileage].every(
      (value) => Number.isFinite(value) && value >= 0,
    ) ||
    !validBookingDate(dueAt) ||
    dueAt < serviceDate ||
    !Number.isInteger(days) ||
    days < 0 ||
    days > 90
  )
    throw new Error("Choose valid reminder dates, odometer and lead time.");
  nextServiceDate(serviceDate, months);
  if (
    body.unit &&
    !["km", "KM", "Miles", "miles", "Hours", "hours"].includes(
      String(body.unit),
    )
  )
    throw new Error("Choose a valid odometer unit.");
  const name = String(body.name ?? current?.name ?? "").trim();
  if (!name) throw new Error("A service name is required.");
  return {
    ...current,
    id: current?.id || `reminder-${crypto.randomUUID()}`,
    createdAt: current?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    version: Number(current?.version || 0) + 1,
    customerId: vehicle.customerId,
    vehicleId: vehicle.id,
    workOrderId,
    name,
    serviceDate,
    serviceOdometer: odometer,
    recurrenceMonths: months,
    recurrenceOdo: odoInterval,
    interval: odoInterval,
    unit,
    dueAt,
    dueMileage,
    notificationDays: days,
    email: (body.email ?? current?.email) !== false,
    sms: (body.sms ?? current?.sms) === true,
    notify: (body.notify ?? current?.notify) !== false,
    status: String(current?.status || "Scheduled"),
    notes: String(body.notes ?? current?.notes ?? ""),
  };
}
