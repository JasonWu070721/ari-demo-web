"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { DraftFlowBanner, useDraftTransfer } from "./document-drafts";

import {
  CarMdWorkspace,
  ObdWorkspace,
  LaborDetails,
} from "./diagnostic-workspace";
export const Diagnose = CarMdWorkspace;
export const ObdScanner = ObdWorkspace;

import { useState } from "react";
import { Play, Wrench } from "lucide-react";
import { api } from "@/lib/api";
import type { WorkOrder } from "@/lib/types";
import { money } from "@/lib/format";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Badge, Field, PageHeading } from "./ui";

export function LaborGuides() {
  return (
    <Suspense>
      <LaborGuidesQuery />
    </Suspense>
  );
}
function LaborGuidesQuery() {
  const query = useSearchParams();
  return <LaborGuidesContent key={query.toString()} />;
}
function LaborGuidesContent() {
  const flow = useDraftTransfer();
  const { db, reload, inspect } = useWorkspace();
  const { t } = useI18n();
  const [vehicleId, setVehicleId] = useState(
    flow.vehicleId || db.vehicles[0]?.id || "",
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [resetRevision, setResetRevision] = useState(0);
  const [tab, setTab] = useState(
    flow.section === "ProDemand" ? "Parts" : flow.section || "Services",
  );
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState("");
  return (
    <div className="page-enter">
      <DraftFlowBanner draftId={flow.draftId} />
      <PageHeading title="Labor Guides" description="">
        <button
          className="button"
          onClick={() => {
            setSelected([]);
            setQuery("");
            setAnswer("");
            setError("");
            setResetRevision((revision) => revision + 1);
          }}
        >
          {t("Reset / Clear")}
        </button>
        <button
          className="button primary"
          disabled={busy || !vehicleId || !selected.length}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              if (flow.draftId) {
                await flow.transfer({ serviceIds: selected });
                return;
              }
              const order = await api<WorkOrder>("/labor-guides/work-order", {
                method: "POST",
                body: JSON.stringify({ vehicleId, serviceIds: selected }),
              });
              await reload();
              inspect("work-order", order.id);
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Could not save changes.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <Wrench size={16} />
          {t(
            flow.draftId ? "Add selected items to document" : "Create Job Card",
          )}
        </button>
      </PageHeading>
      <section className="panel diagnostic-selector">
        <Field label={t("Select Vehicle")}>
          <select
            value={vehicleId}
            disabled={Boolean(flow.draftId)}
            onChange={(event) => {
              setVehicleId(event.target.value);
              setSelected([]);
              setAnswer("");
              setError("");
              setResetRevision((revision) => revision + 1);
            }}
          >
            {db.vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.year} {v.make} {v.model} · {v.plate}
              </option>
            ))}
          </select>
        </Field>
        <span>{t("{count} selected", { count: selected.length })}</span>
      </section>
      <div className="module-tabs">
        {[
          "Services",
          "Parts",
          "Procedures",
          "Wiring",
          "AI Electrical Assistant",
        ].map((value) => (
          <button
            key={value}
            className={tab === value ? "active" : ""}
            onClick={() => setTab(value)}
          >
            {t(value)}
          </button>
        ))}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      {tab === "Services" ? (
        <div className="labor-service-list">
          {db.replica.records.services.map((service) => (
            <label className="panel" key={service.id}>
              <input
                type="checkbox"
                checked={selected.includes(service.id)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...selected, service.id]
                      : selected.filter((id) => id !== service.id),
                  )
                }
              />
              <span>
                <strong>{String(service.name)}</strong>
                <small>{String(service.description)}</small>
              </span>
              <span>
                {String(service.duration)} {t("Hours")}
              </span>
              <strong>{money(Number(service.price))}</strong>
            </label>
          ))}
        </div>
      ) : tab === "Parts" ? (
        <LaborDetails
          key={`${vehicleId}-${resetRevision}-parts`}
          vehicleId={vehicleId}
          tab={tab}
        />
      ) : tab === "AI Electrical Assistant" ? (
        <section className="panel assistant-panel">
          <form
            action="/api/v1/labor-guides/assist"
            method="post"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                const result = await api<{ answer: string }>(
                  "/labor-guides/assist",
                  {
                    method: "POST",
                    body: JSON.stringify({ vehicleId, question: query }),
                  },
                );
                setAnswer(result.answer);
              } catch {
                setError("Could not save changes.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label={t("Describe the electrical issue")}>
              <textarea
                name="question"
                rows={4}
                required
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </Field>
            <button className="button primary" disabled={busy} type="submit">
              <Play size={15} />
              {t("Run mock assistant")}
            </button>
          </form>
          {answer && (
            <div className="assistant-answer">
              <Badge status="Mock response" />
              <p>{answer}</p>
            </div>
          )}
        </section>
      ) : (
        <LaborDetails
          key={`${vehicleId}-${resetRevision}-${tab}`}
          vehicleId={vehicleId}
          tab={tab}
        />
      )}
    </div>
  );
}
