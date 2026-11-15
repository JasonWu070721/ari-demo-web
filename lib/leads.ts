import type { Database } from "./types";
export type LeadEventKind = "View" | "Click" | "Directions" | "Appointment";
export interface LeadEvent {
  id: string;
  kind: LeadEventKind;
  date: string;
  source: "ARI Shops";
  appointmentId?: string;
}
export function recordLeadEvent(db: Database, input: LeadEvent) {
  db.replica.leadEvents ??= [];
  if (!db.replica.leadEvents.some((row) => row.id === input.id))
    db.replica.leadEvents.push(input);
}
