import type { Database, WorkOrder } from "./types";

export interface JobAttachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  dataUrl: string;
  createdAt: string;
}
export interface JobEvent {
  id: string;
  date: string;
  actor: string;
  label: string;
  details: string;
  from?: string;
  to?: string;
}
export interface JobDetails {
  attachments: JobAttachment[];
  history: JobEvent[];
}
export interface PurchaseLine {
  id: string;
  partId: string;
  name: string;
  quantity: number;
  cost: number;
}
export function jobDetails(db: Database, id: string): JobDetails {
  db.replica.jobDetails ??= {};
  db.replica.jobDetails[id] ??= { attachments: [], history: [] };
  return db.replica.jobDetails[id];
}
export function recordJobChange(
  db: Database,
  order: WorkOrder,
  label: string,
  details = "",
  actor = db.settings.owner,
  transition?: { from: string; to: string },
) {
  const date = new Date().toISOString();
  order.version = (order.version || 0) + 1;
  order.updatedAt = date;
  jobDetails(db, order.id).history.unshift({
    id: crypto.randomUUID(),
    date,
    actor,
    label,
    details,
    ...transition,
  });
}
export function setJobStatus(
  db: Database,
  order: WorkOrder,
  status: string,
  actor?: string,
) {
  if (order.status === status) return;
  const from = order.status;
  order.status = status;
  const now = new Date().toISOString();
  if (status === "In progress") order.wipAt = now;
  if (["Completed", "Ready for pickup"].includes(status))
    order.completedAt = now;
  recordJobChange(db, order, "工單狀態已更新", "", actor, { from, to: status });
}
export function purchaseLines(
  record: Record<string, unknown>,
  db: Database,
): PurchaseLine[] {
  if (record.items) {
    try {
      const parsed = JSON.parse(String(record.items));
      if (Array.isArray(parsed)) return parsed;
    } catch {
      /* Older purchase orders contain one part. */
    }
  }
  if (!record.partId) return [];
  const part = db.parts.find((part) => part.id === record.partId);
  const quantity = Number(record.quantity || 0);
  return [
    {
      id: String(record.partId),
      partId: String(record.partId),
      name: part?.name || "已移除的零件",
      quantity,
      cost: quantity ? Number(record.amount || 0) / quantity : 0,
    },
  ];
}
