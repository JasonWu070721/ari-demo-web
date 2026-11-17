import type { Database } from "./types";

export interface DemoUserSession {
  token: string;
  userId: string;
  id?: string;
  createdAt?: string;
  lastActiveAt?: string;
  endedAt?: string;
  endedBy?: string;
  activityOn?: string;
}
export function addActivity(
  db: Database,
  values: {
    action: string;
    resource: string;
    scope?: "Team" | "Client" | "System";
    user?: string;
    role?: string;
    status?: string;
    referenceId?: string;
    referenceKind?: string;
    details?: string;
  },
) {
  const row = {
    id: `activity-${crypto.randomUUID()}`,
    createdAt: new Date().toISOString(),
    user: values.user || db.settings.owner,
    role:
      values.role ||
      (values.scope === "Client"
        ? "車主"
        : values.scope === "System"
          ? "系統"
          : "Owner"),
    scope: values.scope || "Team",
    action: values.action,
    resource: values.resource,
    status: values.status || "Completed",
    referenceId: values.referenceId || "",
    referenceKind: values.referenceKind || "",
    details: values.details || "",
  };
  db.replica.records.activity.unshift(row);
  return row;
}
