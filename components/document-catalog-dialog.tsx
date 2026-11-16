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
  kind: "part" | "labor" | "save-part";
  line?: LineItem;
  customerId: string;
  onClose: () => void;
  onSaved: (record: DemoRecord) => Promise<void>;
}) {
  const { db } = useWorkspace();
  const requestId = useRef(crypto.randomUUID());
  const resource = kind === "labor" ? "services" : "parts";
  const fields =
    resource === "parts" ? coreFields.parts : resources.services.fields;
  return (
    <RecordForm
      title={
        kind === "save-part"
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
            }
          : {
              duration: 1,
              rate: defaultLaborPrice(db, customerId),
              price: defaultLaborPrice(db, customerId),
              category: "Maintenance",
              pricingMode: db.replica.preferences.laborRateFixed
                ? "Fixed"
                : "Hourly",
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
