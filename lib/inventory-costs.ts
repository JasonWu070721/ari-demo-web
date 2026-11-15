import type { Database } from "./types";
import type { DemoRecord } from "./replica";
import { accountingLines } from "./accounting";
import { roundMoney } from "./payments";

export interface InventoryCostEvent {
  id: string;
  partId: string;
  source: "Purchase" | "Manual";
  sourceId: string;
  number: string;
  cost: number;
  previousCost: number;
  createdAt: string;
  active: boolean;
}
export interface InventoryCosts {
  baseCosts: Record<string, number>;
  events: InventoryCostEvent[];
}
function costState(db: Database) {
  db.replica.inventoryCosts ??= { baseCosts: {}, events: [] };
  return db.replica.inventoryCosts;
}
function updateCost(
  db: Database,
  event: Omit<InventoryCostEvent, "id" | "createdAt" | "active">,
) {
  const part = db.parts.find((part) => part.id === event.partId);
  if (!part) return;
  const state = costState(db);
  state.baseCosts[part.id] ??= event.previousCost;
  state.events.push({
    ...event,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    active: true,
  });
  part.cost = event.cost;
}
export function recordManualInventoryCost(
  db: Database,
  partId: string,
  previousCost: number,
  cost: number,
) {
  if (cost === previousCost) return;
  updateCost(db, {
    partId,
    previousCost,
    cost,
    source: "Manual",
    sourceId: partId,
    number: "手動庫存成本",
  });
}
export function recordPurchaseCosts(
  db: Database,
  record: DemoRecord,
  previous?: DemoRecord,
) {
  if (record.status !== "Received") return;
  const lines = accountingLines(record, db);
  if (
    previous?.status === "Received" &&
    JSON.stringify(
      accountingLines(previous, db).map((line) => [
        line.partId,
        line.quantity,
        line.cost,
      ]),
    ) ===
      JSON.stringify(
        lines.map((line) => [line.partId, line.quantity, line.cost]),
      )
  )
    return;
  const grouped = new Map<string, { quantity: number; amount: number }>();
  for (const line of lines) {
    const group = grouped.get(line.partId) || { quantity: 0, amount: 0 };
    group.quantity += line.quantity;
    group.amount += line.quantity * line.cost;
    grouped.set(line.partId, group);
  }
  if (previous) deactivatePurchaseCosts(db, record.id);
  for (const [partId, group] of grouped) {
    const part = db.parts.find((part) => part.id === partId);
    if (!part) continue;
    updateCost(db, {
      partId,
      previousCost: part.cost,
      cost: roundMoney(group.amount / group.quantity),
      source: "Purchase",
      sourceId: record.id,
      number: String(record.number),
    });
  }
}
export function deactivatePurchaseCosts(db: Database, documentId: string) {
  const state = costState(db);
  const affected = new Set<string>();
  for (const event of state.events) {
    if (
      event.source === "Purchase" &&
      event.sourceId === documentId &&
      event.active
    ) {
      event.active = false;
      affected.add(event.partId);
    }
  }
  for (const partId of affected) {
    const part = db.parts.find((part) => part.id === partId);
    const latest = state.events.findLast(
      (event) => event.partId === partId && event.active,
    );
    if (part) part.cost = latest?.cost ?? state.baseCosts[partId] ?? part.cost;
  }
}
