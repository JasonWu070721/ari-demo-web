"use client";
import type { Invoice, WorkOrder } from "@/lib/types";
import { useI18n } from "./i18n-provider";
export function DocumentMetadata({
  document,
}: {
  document: WorkOrder | Invoice;
}) {
  const { t, dateLabel } = useI18n();
  const lifecycle =
    "kind" in document
      ? [["Paid date & time override", document.paidAt]]
      : [
          ["WIP date & time", document.wipAt],
          ["Completed date & time", document.completedAt],
        ];
  const dates = [
    ["Invoice date", document.invoiceDate],
    ["Order date", document.orderDate],
    ["Scheduled date", document.scheduledDate],
    ["Created date & time", document.createdAt],
    ...lifecycle,
  ].filter(([, value]) => Boolean(value));
  return (
    <dl className="record-detail-grid document-metadata">
      {document.poNumber && (
        <div>
          <dt>{t("PO number")}</dt>
          <dd>{document.poNumber}</dd>
        </div>
      )}
      {dates.map(([label, value]) => (
        <div key={label}>
          <dt>{t(label || "")}</dt>
          <dd>
            {dateLabel(
              value!,
              value!.includes("T")
                ? { dateStyle: "short", timeStyle: "short" }
                : undefined,
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
