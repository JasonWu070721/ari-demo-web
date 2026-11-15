import type { Database, Vehicle } from "./types";
export type OdometerUnit = "km" | "Miles" | "Hours";
export function normalizeOdometerUnit(
  value: unknown,
  fallback: OdometerUnit = "km",
): OdometerUnit {
  const unit = String(value || "").toLowerCase();
  if (["km", "kilometers", "kilometres"].includes(unit)) return "km";
  if (["miles", "mile"].includes(unit)) return "Miles";
  if (["hours", "hour"].includes(unit)) return "Hours";
  return fallback;
}
export function vehicleOdometerUnit(db: Database, vehicle?: Vehicle) {
  return normalizeOdometerUnit(
    vehicle?.odoUnit,
    normalizeOdometerUnit(db.replica.preferences.odoUnit),
  );
}
export function serviceDistanceInterval(unit: OdometerUnit) {
  return unit === "Hours" ? 250 : unit === "Miles" ? 3000 : 5000;
}
export function odometerUnitText(unit: OdometerUnit) {
  return unit === "Hours" ? "小時" : unit === "Miles" ? "英里" : "公里";
}
