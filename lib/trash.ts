import type { Database } from "./types";

export const trashRetentionDays = 7;

export function trashExpiresAt(deletedAt: string) {
  const timestamp = Date.parse(deletedAt);
  return Number.isFinite(timestamp)
    ? new Date(timestamp + trashRetentionDays * 86400000).toISOString()
    : "";
}

export function purgeExpiredTrash(db: Database, now = Date.now()) {
  db.replica.trash = db.replica.trash.filter((entry) => {
    const expiry = trashExpiresAt(entry.deletedAt);
    return !expiry || Date.parse(expiry) > now;
  });
}
