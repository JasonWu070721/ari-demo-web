"use client";

import { useRef } from "react";
import { api } from "@/lib/api";
import { defaultLaborPrice } from "@/lib/business-rules";
import { coreFields, resources, type DemoRecord } from "@/lib/replica";
import type { LineItem } from "@/lib/types";
import { RecordForm } from "./record-form";
import { useWorkspace } from "./workspace-provider";

export function DocumentCatalogDialog({
  kind,
  line,
  customerId,
  onClose,
  onSaved,
}: {
  kind: "part" | "labor" | "save-part" | "save-labor";
  line?: LineItem;
  customerId: string;
  onClose: () => void;
  onSaved: (record: DemoRecord) => Promise<void>;
}) {
  const { db } = useWorkspace();
  const requestId = useRef(crypto.randomUUID());
  const resource =
    kind === "labor" || kind === "save-labor" ? "services" : "parts";
  const fields =
    resource === "parts" ? coreFields.parts : resources.services.fields;
  return (
    <RecordForm
      title={
        kind === "save-part" || kind === "save-labor"
          ? "Save to Inventory"
          : kind === "labor"
            ? "New labor"
            : "New part"
      }
      fields={fields}
      initial={
        resource === "parts"
          ? {
              name: line?.name || "",
              cost: line?.cost || 0,
              price: line?.price || 0,
              unit: line?.unit || "件",
              stock: 0,
              minimum: 0,
              category: "其他",
              description: line?.description || "",
            }
          : {
              name: line?.name || "",
              description: line?.description || "",
              duration: line?.hours ?? line?.quantity ?? 1,
              rate:
                line?.rate ?? line?.price ?? defaultLaborPrice(db, customerId),
              price:
                line?.fixedRate ??
                (line
                  ? line.quantity * line.price
                  : defaultLaborPrice(db, customerId)),
              category: "Maintenance",
              pricingMode:
                line?.pricingMode ??
                (db.replica.preferences.laborRateFixed ? "Fixed" : "Hourly"),
            }
      }
      onClose={onClose}
      onSave={async (values) => {
        const record = await api<DemoRecord>(`/document-catalog/${resource}`, {
          method: "POST",
          body: JSON.stringify({ ...values, requestId: requestId.current }),
        });
        await onSaved(record);
        onClose();
      }}
    />
  );
}
