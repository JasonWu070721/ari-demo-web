"use client";
import Link from "next/link";
import { money } from "@/lib/format";
import { useI18n } from "./i18n-provider";
import { useWorkspace } from "./workspace-provider";
import { TableRegion } from "./ui";
export function InventoryCostHistory({
  partId,
  purchaseId,
}: {
  partId?: string;
  purchaseId?: string;
}) {
  const { db } = useWorkspace();
  const { t, dateLabel } = useI18n();
  const events = (db.replica.inventoryCosts?.events || [])
    .filter(
      (row) =>
        (!partId || row.partId === partId) &&
        (!purchaseId || row.sourceId === purchaseId),
    )
    .toReversed();
  if (!events.length) return null;
  return (
    <section className="detail-section">
      <h3>{t("Inventory cost history")}</h3>
      <TableRegion label="Inventory cost history">
        <table className="data-table">
          <thead>
            <tr>
              {[
                "Date",
                "Part",
                "Source",
                "Previous unit cost",
                "Confirmed unit cost",
                "Status",
              ].map((label) => (
                <th key={label}>{t(label)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {events.map((row) => (
              <tr key={row.id}>
                <td>
                  {dateLabel(row.createdAt, {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </td>
                <td>
                  {db.parts.find((part) => part.id === row.partId)?.name ||
                    row.partId}
                </td>
                <td>
                  {row.source === "Purchase" ? (
                    <Link
                      href={`/accounting/?document=${encodeURIComponent(row.sourceId)}`}
                    >
                      {row.number}
                    </Link>
                  ) : (
                    t("Manual inventory update")
                  )}
                </td>
                <td>{money(row.previousCost)}</td>
                <td>{money(row.cost)}</td>
                <td>{t(row.active ? "Active" : "Superseded")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableRegion>
    </section>
  );
}
