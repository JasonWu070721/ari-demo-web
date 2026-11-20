"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import type { AssistResource } from "@/lib/record-assists";
import { coreFields } from "@/lib/replica";
import { hasAccess } from "@/lib/session";
import { useI18n } from "./i18n-provider";
import { RecordForm } from "./record-form";
import { useSession } from "./session-provider";
import { Dialog, SearchInput } from "./ui";
import { useWorkspace } from "./workspace-provider";

export type ContactSelection = { customerId: string; vehicleId?: string };

const customerFields = coreFields.customers.filter((field) =>
  ["name", "phone", "email"].includes(field.key),
);
const vehicleFields = coreFields.vehicles
  .filter((field) =>
    ["customerId", "plate", "vin", "year", "make", "model"].includes(field.key),
  )
  .map((field) =>
    field.key === "customerId" ? { ...field, disabled: true } : field,
  );

function searchKey(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s()-]/g, "");
}

export function AppointmentContactPicker({
  resource,
  customerId,
  onSelect,
  onClose,
}: {
  resource: AssistResource;
  customerId: string;
  onSelect: (selection: ContactSelection) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { db, reload } = useWorkspace();
  const { session } = useSession();
  const customer = resource === "customers";
  const area = customer ? "Customers" : "Vehicles";
  const canView = hasAccess(session, area);
  const canCreate = hasAccess(session, area, "Create");
  const canAddHere = canCreate && (customer || Boolean(customerId));
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const [requestId] = useState(() => crypto.randomUUID());
  const createLabel = customer ? "New customer" : "Add vehicle";

  if (canAddHere && (creating || !canView)) {
    const term = query.trim();
    const phone = /^\+?[\d\s().-]+$/.test(term) && /\d/.test(term) ? term : "";
    const vin = /^[A-HJ-NPR-Z0-9]{17}$/i.test(term) ? term.toUpperCase() : "";
    return (
      <RecordForm
        title={createLabel}
        fields={customer ? customerFields : vehicleFields}
        initial={customer ? { phone } : { customerId, vin }}
        onClose={onClose}
        onSave={async (values) => {
          const record = await api<{ id: string }>(`/editor/${resource}`, {
            method: "POST",
            body: JSON.stringify({ ...values, requestId }),
          });
          await reload();
          onSelect(
            customer
              ? { customerId: record.id }
              : { customerId, vehicleId: record.id },
          );
        }}
      />
    );
  }

  const term = searchKey(query);
  const customers =
    customer && canView
      ? db.customers.filter((row) =>
          [row.name, row.phone, row.address, row.labels].some((value) =>
            searchKey(value || "").includes(term),
          ),
        )
      : [];
  const vehicles =
    !customer && canView
      ? db.vehicles.filter(
          (row) =>
            (!customerId || row.customerId === customerId) &&
            [row.plate, row.vin, row.make, row.model, row.unit].some((value) =>
              searchKey(value || "").includes(term),
            ),
        )
      : [];
  return (
    <Dialog
      title={customer ? "Find a customer" : "Find a vehicle"}
      onClose={onClose}
    >
      <div className="dialog-body appointment-picker">
        {canView && (
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={
              customer ? "Search by name or phone" : "Search by plate or VIN"
            }
          />
        )}
        <ul className="appointment-picker-list">
          {customers.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => onSelect({ customerId: row.id })}
              >
                <strong lang="zh-Hant">{row.name}</strong>
                <span>{row.phone}</span>
              </button>
            </li>
          ))}
          {vehicles.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() =>
                  onSelect({ customerId: row.customerId, vehicleId: row.id })
                }
              >
                <strong>{row.plate}</strong>
                <span>
                  {[row.make, row.model, row.vin].filter(Boolean).join(" · ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {canView && !customers.length && !vehicles.length && (
          <p role="status" className="muted">
            {t("No results found")}
          </p>
        )}
        {!customer && !customerId && canCreate && (
          <p className="muted">
            {t("Choose a customer before adding a vehicle.")}
          </p>
        )}
      </div>
      <div className="dialog-footer">
        <button type="button" className="button" onClick={onClose}>
          {t("Cancel")}
        </button>
        {canCreate && (
          <button
            type="button"
            className="button primary"
            disabled={!canAddHere}
            onClick={() => setCreating(true)}
          >
            <Plus size={16} />
            {t(createLabel)}
          </button>
        )}
      </div>
    </Dialog>
  );
}
