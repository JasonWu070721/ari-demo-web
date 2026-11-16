"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { DraftFlowBanner, useDraftTransfer } from "./document-drafts";

import { vehicleOdometerUnit } from "@/lib/odometer";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import { defaultLaborPrice, markedPartPrice } from "@/lib/business-rules";
import { localDate, money, shiftDate } from "@/lib/format";
import {
  carmdSections,
  type VehicleReport,
  type ObdSession,
  type ObdReading,
  type LaborGuide,
  type obdDevices,
  type obdMetrics,
} from "@/lib/diagnostics";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Badge, Field, PageHeading } from "./ui";

export function CarMdWorkspace() {
  return (
    <Suspense>
      <CarMdWorkspaceQuery />
    </Suspense>
  );
}
function CarMdWorkspaceQuery() {
  const query = useSearchParams();
  return <CarMdWorkspaceContent key={query.toString()} />;
}
function CarMdWorkspaceContent() {
  const flow = useDraftTransfer();
  const { db, reload, notify } = useWorkspace();
  const { t, dateLabel } = useI18n();
  const [vehicleId, setVehicleId] = useState(
    flow.vehicleId || db.vehicles[0]?.id || "",
  );
  const [tab, setTab] = useState<string>(flow.section || "Diagnostics");
  const [report, setReport] = useState<VehicleReport | null>(null);
  const [vin, setVin] = useState(
    db.vehicles.find((row) => row.id === (flow.vehicleId || db.vehicles[0]?.id))
      ?.vin || "",
  );
  const reportSequence = useRef(0);
  const reportRequest = useRef<AbortController | null>(null);
  useEffect(() => () => reportRequest.current?.abort(), []);
  function clearReport() {
    reportSequence.current += 1;
    reportRequest.current?.abort();
    setReport(null);
    setError("");
    setBusy(false);
  }
  const [code, setCode] = useState("P0300");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const vehicle = db.vehicles.find((row) => row.id === vehicleId);
  const results = db.replica.records.diagnostics.filter(
    (row) => row.vehicleId === vehicleId,
  );
  const visibleReport =
    report?.vehicleId === vehicleId &&
    report.section === tab &&
    report.odometer === vehicle?.mileage &&
    report.unit === vehicleOdometerUnit(db, vehicle) &&
    (tab !== "VIN information" || report.vin === vin.trim().toUpperCase())
      ? report
      : null;
  async function loadReport(refresh = false, section = tab) {
    reportRequest.current?.abort();
    const controller = new AbortController();
    reportRequest.current = controller;
    const sequence = ++reportSequence.current;
    setBusy(true);
    setError("");
    try {
      const result = await api<VehicleReport>("/carmd/report", {
        method: "POST",
        signal: controller.signal,
        body: JSON.stringify({
          vehicleId,
          vin,
          section,
          refresh,
          requestId: crypto.randomUUID(),
        }),
      });
      if (sequence !== reportSequence.current || controller.signal.aborted)
        return;
      setReport(result);
      await reload();
    } catch (error) {
      if (sequence === reportSequence.current && !controller.signal.aborted)
        setError(
          error instanceof Error ? error.message : "Could not load the report.",
        );
    } finally {
      if (sequence === reportSequence.current) setBusy(false);
    }
  }
  return (
    <div className="page-enter">
      <DraftFlowBanner draftId={flow.draftId} />
      <PageHeading title="Diagnostics and Maintenance" description="">
        <Badge status="Mock response" />
        <Link className="button" href="/settings/?panel=account">
          {t("Credits")} ·{" "}
          {Number(db.replica.preferences.diagnosticCredits ?? 25)}
        </Link>
      </PageHeading>
      <section className="panel diagnostic-selector">
        <Field label={t("Select Vehicle")}>
          <select
            value={vehicleId}
            disabled={Boolean(flow.draftId)}
            onChange={(event) => {
              setVehicleId(event.target.value);
              setVin(
                db.vehicles.find((row) => row.id === event.target.value)?.vin ||
                  "",
              );
              clearReport();
            }}
          >
            {db.vehicles.map((row) => (
              <option key={row.id} value={row.id}>
                {row.plate} · {row.year} {row.make} {row.model}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("VIN / serial number")}>
          <input
            value={vin}
            maxLength={17}
            onChange={(event) => {
              setVin(event.target.value.toUpperCase());
              clearReport();
            }}
          />
        </Field>
        <button
          className="button"
          onClick={() => {
            clearReport();
            setTab("VIN information");
            void loadReport(false, "VIN information");
          }}
        >
          {t("Decode VIN")}
        </button>
      </section>
      <div className="module-tabs">
        {["Diagnostics", ...carmdSections, "Credits"].map((value) => (
          <button
            key={value}
            className={tab === value ? "active" : ""}
            onClick={() => {
              setTab(value);
              clearReport();
            }}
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
      {tab === "Diagnostics" ? (
        <>
          <form
            className="panel dtc-form"
            method="post"
            action="/api/v1/diagnostics/lookup"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError("");
              try {
                await api("/diagnostics/lookup", {
                  method: "POST",
                  body: JSON.stringify({ vehicleId, code }),
                });
                await reload();
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Could not load the report.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label={t("DTC code")}>
              <input
                value={code}
                name="code"
                pattern="P[0-9]{4}"
                required
                onChange={(event) => setCode(event.target.value.toUpperCase())}
              />
            </Field>
            <button
              type="submit"
              className="button primary"
              disabled={busy || !vehicle}
            >
              {t(busy ? "Analyzing…" : "Diagnose")}
            </button>
            <button
              type="button"
              className="button"
              disabled={busy || !vehicle}
              onClick={async () => {
                setBusy(true);
                setError("");
                const sequence = reportSequence.current;
                try {
                  const configuration =
                    await api<ObdConfiguration>("/obd/configuration");
                  if (
                    !configuration.session?.connected ||
                    configuration.session.vehicleId !== vehicleId
                  )
                    throw new Error(
                      "Connect this vehicle to a mock OBD device first.",
                    );
                  const reading = await api<ObdReading>("/obd/live");
                  if (sequence !== reportSequence.current) return;
                  if (!reading.codes.length)
                    throw new Error("No trouble codes found.");
                  setCode(reading.codes[0]);
                  notify("Trouble codes loaded.");
                } catch (error) {
                  if (sequence === reportSequence.current)
                    setError((error as Error).message);
                } finally {
                  if (sequence === reportSequence.current) setBusy(false);
                }
              }}
            >
              {t("Read DTC from OBD")}
            </button>
            <span>{t("Demo codes")} P0300 · P0420 · P0171 · P0128 · P0562</span>
          </form>
          <div className="diagnostic-report-list">
            {results.map((row) => (
              <details className="panel diagnostic-report-card" key={row.id}>
                <summary>
                  <strong>
                    {String(row.code)} · {String(row.description)}
                  </strong>
                  <Badge status={String(row.severity)} />
                </summary>
                <p>{String(row.recommendation)}</p>
                <small>{dateLabel(row.createdAt)}</small>
                {flow.draft && (
                  <button
                    className="button small"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setError("");
                      try {
                        await flow.transfer({
                          notes: `${String(row.code)} · ${String(row.description)}\n${String(row.recommendation)}`,
                        });
                      } catch (error) {
                        setError((error as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {t("Add results to document")}
                  </button>
                )}
              </details>
            ))}
          </div>
        </>
      ) : tab === "Credits" ? (
        <section className="panel diagnostic-information">
          <h2>
            {t("Available diagnostic credits")} ·{" "}
            {Number(db.replica.preferences.diagnosticCredits ?? 25)}
          </h2>
          <p className="muted">
            {t(
              "A new report uses one mock credit. Cached reports can be reopened.",
            )}
          </p>
          <div className="record-actions">
            {[25, 100, 250].map((amount) => (
              <button
                className="button"
                disabled={busy}
                key={amount}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await api("/account/credits", {
                      method: "POST",
                      body: JSON.stringify({
                        amount,
                        requestId: crypto.randomUUID(),
                      }),
                    });
                    await reload();
                    notify("Mock credits added.");
                  } catch (e) {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Could not save changes.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t("Add {count} mock credits", { count: amount })}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section className="panel diagnostic-information">
          <div className="section-heading">
            <h2>{t(tab)}</h2>
            <div className="record-actions">
              <button
                className="button primary"
                disabled={busy || !vehicle}
                onClick={() => void loadReport(false)}
              >
                {t(busy ? "Loading…" : "Get Data")}
              </button>
              {visibleReport && (
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => void loadReport(true)}
                >
                  {t("Refresh Data")} · 1 {t("Credit")}
                </button>
              )}
            </div>
          </div>
          {visibleReport ? (
            <>
              <p className="muted">
                {t(
                  visibleReport.cached
                    ? "Loaded from cache"
                    : "New mock report",
                )}{" "}
                · {dateLabel(visibleReport.generatedAt)}
              </p>
              {tab === "OBD Location" && (
                <div
                  className="obd-port-diagram"
                  role="img"
                  aria-label={t(
                    "Mock OBD port location below the steering wheel",
                  )}
                >
                  <div className="steering-wheel">◉</div>
                  <div className="obd-port-marker">
                    OBD-II
                    <br />
                    ▰▰▰▰
                  </div>
                </div>
              )}
              {visibleReport.entries.map((entry) => (
                <details open className="diagnostic-report-card" key={entry.id}>
                  <summary>
                    <strong>{entry.title}</strong>
                  </summary>
                  <dl className="record-detail-grid">
                    {entry.fields.map(([label, value]) => (
                      <div key={label}>
                        <dt>{t(label)}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <p>{entry.notes}</p>
                  {flow.draft && (
                    <button
                      className="button small"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setError("");
                        try {
                          await flow.transfer({
                            notes: [
                              entry.title,
                              ...entry.fields.map(
                                ([label, value]) => `${t(label)} · ${value}`,
                              ),
                              entry.notes,
                            ].join("\n"),
                          });
                        } catch (error) {
                          setError((error as Error).message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {t("Add results to document")}
                    </button>
                  )}
                  {tab === "Upcoming maintenance" && (
                    <button
                      className="button small"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setError("");
                        try {
                          if (
                            visibleReport.vehicleId !== vehicleId ||
                            visibleReport.section !== "Upcoming maintenance"
                          )
                            return;
                          await api("/reminders", {
                            method: "POST",
                            body: JSON.stringify({
                              name: entry.title,
                              vehicleId: visibleReport.vehicleId,
                              serviceDate: localDate(),
                              serviceOdometer: visibleReport.odometer,
                              recurrenceMonths: 6,
                              requestId: `carmd-reminder:${visibleReport.vehicleId}:${visibleReport.generatedAt}:${entry.id}`,
                              dueAt:
                                entry.fields.find(
                                  ([key]) => key === "Due date",
                                )?.[1] || shiftDate(db.today, 90),
                              dueMileage: Number(
                                entry.fields
                                  .find(([key]) => key === "Due mileage")?.[1]
                                  .replace(/[^0-9]/g, "") || 0,
                              ),
                              unit: visibleReport.unit,
                              status: "Scheduled",
                              notes: entry.notes,
                            }),
                          });
                          await reload();
                          notify("Reminder created.");
                        } catch (e) {
                          setError(
                            e instanceof Error
                              ? e.message
                              : "Could not save changes.",
                          );
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {t("Create service reminder")}
                    </button>
                  )}
                </details>
              ))}
            </>
          ) : (
            <p className="empty-hint">
              {t("Load this vehicle's mock report to view the details.")}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

interface ObdConfiguration {
  devices: typeof obdDevices;
  metrics: typeof obdMetrics;
  session: ObdSession | null;
}
export function ObdWorkspace() {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const saved = JSON.parse(
    String(db.replica.preferences.obdSession || "null"),
  ) as ObdSession | null;
  const [vehicleId, setVehicleId] = useState(
    saved?.vehicleId || db.vehicles[0]?.id || "",
  );
  const [deviceId, setDeviceId] = useState(saved?.deviceId || "elm327-bt");
  const [selected, setSelected] = useState(
    saved?.metrics || ["rpm", "coolant", "voltage", "speed"],
  );
  const [category, setCategory] = useState("All");
  const [tab, setTab] = useState("Devices");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: config, mutate } = useSWR<ObdConfiguration>(
    "obd-configuration",
    () => api<ObdConfiguration>("/obd/configuration"),
  );
  const connected = Boolean(
    config?.session?.connected &&
    config.session.vehicleId === vehicleId &&
    config.session.deviceId === deviceId,
  );
  const {
    data: live,
    error: liveError,
    mutate: refreshLive,
  } = useSWR<ObdReading>(
    connected ? `obd-live-${vehicleId}-${deviceId}` : null,
    () => api<ObdReading>("/obd/live"),
    { refreshInterval: 2000, shouldRetryOnError: false },
  );
  async function updateSession(connect: boolean) {
    setBusy(true);
    setError("");
    try {
      await api("/obd/session", {
        method: "POST",
        body: JSON.stringify({
          vehicleId,
          deviceId,
          connected: connect,
          metrics: selected,
        }),
      });
      await mutate();
      await reload();
      if (connect) setTab("Live data");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page-enter">
      <PageHeading title="OBD Scanner" description="">
        <Badge status={connected ? "Connected" : "Disconnected"} />
        <button
          className="button primary"
          disabled={busy || !config || !selected.length}
          onClick={() => void updateSession(!connected)}
        >
          {t(connected ? "Disconnect demo device" : "Connect demo device")}
        </button>
      </PageHeading>
      <section className="panel diagnostic-selector">
        <Field label={t("Vehicle")}>
          <select
            value={vehicleId}
            onChange={(event) => setVehicleId(event.target.value)}
          >
            {db.vehicles.map((row) => (
              <option key={row.id} value={row.id}>
                {row.plate} · {row.make} {row.model}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("Device")}>
          <select
            value={deviceId}
            onChange={(event) => setDeviceId(event.target.value)}
          >
            {config?.devices.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </Field>
      </section>
      <div className="module-tabs">
        {["Devices", "Categories", "PIDs", "Live data", "Trouble codes"].map(
          (value) => (
            <button
              key={value}
              className={tab === value ? "active" : ""}
              onClick={() => setTab(value)}
            >
              {t(value)}
            </button>
          ),
        )}
      </div>
      {(error || liveError) && (
        <p className="form-error" role="alert">
          {t(error || "Could not load live data.")}
        </p>
      )}
      {tab === "Devices" && (
        <div className="device-grid">
          {config?.devices.map((row) => (
            <label key={row.id} className="panel device-card">
              <input
                type="radio"
                name="device"
                checked={deviceId === row.id}
                onChange={() => setDeviceId(row.id)}
              />
              <strong>{row.name}</strong>
              <span>
                {row.transport} · {row.protocol}
              </span>
              <small>{row.address}</small>
            </label>
          ))}
        </div>
      )}
      {tab === "Categories" && (
        <div className="device-grid">
          {["Engine", "Electrical", "Vehicle"].map((value) => (
            <button
              className="panel category-card"
              key={value}
              onClick={() => {
                setCategory(value);
                setTab("PIDs");
              }}
            >
              <strong>{t(value)}</strong>
              <span>
                {config?.metrics.filter((row) => row.category === value).length}{" "}
                {t("Supported metrics")}
              </span>
            </button>
          ))}
        </div>
      )}
      {tab === "PIDs" && (
        <section className="panel diagnostic-information">
          <div className="section-heading">
            <h2>{t("Select metrics to poll")}</h2>
            <select
              aria-label={t("Category")}
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              {["All", "Engine", "Electrical", "Vehicle"].map((value) => (
                <option value={value} key={value}>
                  {t(value)}
                </option>
              ))}
            </select>
          </div>
          <div className="pid-list">
            {config?.metrics
              .filter((row) => category === "All" || row.category === category)
              .map((row) => (
                <label className="pid-row" key={row.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(row.id)}
                    onChange={(event) =>
                      setSelected(
                        event.target.checked
                          ? [...selected, row.id]
                          : selected.filter((id) => id !== row.id),
                      )
                    }
                  />
                  <strong>{row.pid}</strong>
                  <span>{row.name}</span>
                  <small>{row.unit}</small>
                </label>
              ))}
          </div>
          <div className="record-actions">
            <button
              className="button"
              onClick={() => {
                setCategory("All");
                setSelected(config?.metrics.map((row) => row.id) || []);
              }}
            >
              {t("Show Supported Metrics for this Vehicle")}
            </button>
            <button
              className="button primary"
              disabled={!selected.length || busy}
              onClick={() => void updateSession(true)}
            >
              {t("Continue")}
            </button>
          </div>
        </section>
      )}
      {tab === "Live data" &&
        (connected ? (
          <div className="obd-readings">
            {config?.metrics
              .filter((row) => config.session?.metrics.includes(row.id))
              .map((row) => (
                <section className="panel" key={row.id}>
                  <span>
                    {row.name} · {row.pid}
                  </span>
                  <strong>
                    {live
                      ? Number(live.values[row.id]).toFixed(
                          row.unit === "V" ? 1 : 0,
                        )
                      : "—"}
                    <small>{row.unit}</small>
                  </strong>
                  <meter
                    min="0"
                    max={row.max}
                    value={live?.values[row.id] || 0}
                  />
                  <small>
                    {t("Mock PID stream · updates every 2 seconds")}
                  </small>
                </section>
              ))}
          </div>
        ) : (
          <p className="panel diagnostic-information">
            {t("Connect demo device to read trouble codes.")}
          </p>
        ))}
      {tab === "Trouble codes" && (
        <section className="panel diagnostic-information">
          <h2>{t("Trouble codes")}</h2>
          {connected ? (
            <>
              {live?.codes.length ? (
                live.codes.map((code) => (
                  <div className="pid-row" key={code}>
                    <strong>{code}</strong>
                    <Link className="text-link" href="/diagnose/">
                      {t("Diagnose")}
                    </Link>
                  </div>
                ))
              ) : (
                <p>{t("No trouble codes stored.")}</p>
              )}
              <button
                className="button"
                disabled={busy || !live?.codes.length}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await api("/obd/clear", { method: "POST" });
                    await refreshLive();
                    notify("Demo trouble codes cleared.");
                  } catch (e) {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Could not save changes.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t("Clear trouble codes")}
              </button>
            </>
          ) : (
            <p>{t("Connect demo device to read trouble codes.")}</p>
          )}
        </section>
      )}
    </div>
  );
}

function WiringDiagram({ circuit }: { circuit: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { t } = useI18n();
  const [zoom, setZoom] = useState(1);
  const labels: Record<string, string> = {
    Engine: "引擎控制模組",
    Lighting: "車燈控制模組",
    Charging: "充電控制模組",
  };
  const label = labels[circuit] || labels.Engine;
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, 900, 420);
    ctx.fillStyle = "#fbfcfb";
    ctx.fillRect(0, 0, 900, 420);
    ctx.font = "15px sans-serif";
    ctx.textAlign = "center";
    function box(x: number, y: number, w: number, title: string) {
      ctx!.fillStyle = "#ffffff";
      ctx!.strokeStyle = "#344d3c";
      ctx!.lineWidth = 2;
      ctx!.fillRect(x, y, w, 64);
      ctx!.strokeRect(x, y, w, 64);
      ctx!.fillStyle = "#233c2c";
      ctx!.fillText(title, x + w / 2, y + 37);
    }
    box(40, 160, 130, "電瓶 12V");
    box(260, 160, 150, "保險絲 / 繼電器");
    box(520, 160, 180, label);
    box(750, 50, 120, "示範感知器");
    box(750, 300, 120, "車身接地");
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#bb4a42";
    ctx.beginPath();
    ctx.moveTo(170, 180);
    ctx.lineTo(260, 180);
    ctx.moveTo(410, 180);
    ctx.lineTo(520, 180);
    ctx.stroke();
    ctx.strokeStyle = "#5181a4";
    ctx.beginPath();
    ctx.moveTo(700, 180);
    ctx.lineTo(730, 180);
    ctx.lineTo(730, 82);
    ctx.lineTo(750, 82);
    ctx.stroke();
    ctx.strokeStyle = "#344d3c";
    ctx.beginPath();
    ctx.moveTo(700, 204);
    ctx.lineTo(730, 204);
    ctx.lineTo(730, 332);
    ctx.lineTo(750, 332);
    ctx.moveTo(105, 224);
    ctx.lineTo(105, 375);
    ctx.lineTo(810, 375);
    ctx.lineTo(810, 364);
    ctx.stroke();
    ctx.fillStyle = "#495a50";
    ctx.fillText("B+ · 紅線", 215, 152);
    ctx.fillText("供電 · 接腳 A1", 463, 152);
    ctx.fillText("訊號 B3", 787, 154);
    ctx.fillText("GND · A2", 803, 250);
    ctx.font = "13px sans-serif";
    ctx.fillText("示範線路圖 · " + label, 450, 30);
  }, [label]);
  return (
    <div className="wiring-diagram">
      <div className="record-actions">
        <button
          className="button small"
          onClick={() => setZoom(Math.max(0.75, zoom - 0.25))}
        >
          {t("Zoom out")}
        </button>
        <span>{Math.round(zoom * 100)}%</span>
        <button
          className="button small"
          onClick={() => setZoom(Math.min(2, zoom + 0.25))}
        >
          {t("Zoom in")}
        </button>
        <button
          className="button small"
          onClick={() => {
            const link = document.createElement("a");
            link.download = `ari-demo-wiring-${circuit}.png`;
            link.href = ref.current!.toDataURL("image/png");
            link.click();
          }}
        >
          {t("Download diagram")}
        </button>
      </div>
      <div className="wiring-scroll">
        <canvas
          ref={ref}
          width={900}
          height={420}
          style={{ width: `${900 * zoom}px` }}
          aria-label={t("Mock wiring diagram")}
        />
      </div>
      <dl className="record-detail-grid">
        <div>
          <dt>A1 · B+</dt>
          <dd>電瓶 → 保險絲 → {label}</dd>
        </div>
        <div>
          <dt>B3 · Signal</dt>
          <dd>示範感知器 → {label}</dd>
        </div>
        <div>
          <dt>A2 · GND</dt>
          <dd>{label} → 車身接地</dd>
        </div>
      </dl>
    </div>
  );
}

export function LaborDetails({
  vehicleId,
  tab,
}: {
  vehicleId: string;
  tab: string;
}) {
  const { db, reload, inspect } = useWorkspace();
  const { t } = useI18n();
  const flow = useDraftTransfer();
  const [source, setSource] = useState(
    flow.section === "ProDemand" ? "ProDemand" : "ARI Labor Guides",
  );
  const { data: guides, error: loadError } = useSWR<LaborGuide[]>(
    ["labor-catalog", source, vehicleId],
    () =>
      api<LaborGuide[]>(
        `/labor-guides/catalog?source=${encodeURIComponent(source)}&vehicleId=${encodeURIComponent(vehicleId)}`,
      ),
  );
  const [guideId, setGuideId] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [includeLabor, setIncludeLabor] = useState(true);
  const [target, setTarget] = useState("Job Card");
  const [circuit, setCircuit] = useState("Engine");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const guide = guides?.find((row) => row.id === guideId) || guides?.[0];
  const customerId =
    db.vehicles.find((row) => row.id === vehicleId)?.customerId || "";
  return (
    <section className="panel diagnostic-information">
      <div className="form-grid">
        <Field label={t("Guide source")}>
          <select
            value={source}
            onChange={(event) => {
              setSource(event.target.value);
              setSelected([]);
              setRequestId(crypto.randomUUID());
            }}
          >
            {["ARI Labor Guides", "ProDemand", "Expert Support"].map(
              (value) => (
                <option key={value} value={value}>
                  {t(value)}
                </option>
              ),
            )}
          </select>
        </Field>
        <Field label={t("Service")}>
          <select
            value={guide?.id || ""}
            onChange={(event) => {
              setGuideId(event.target.value);
              setSelected([]);
              setRequestId(crypto.randomUUID());
            }}
          >
            {guides?.map((row) => (
              <option value={row.id} key={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Badge status="Mock response" />
      {loadError && (
        <div className="form-error" role="alert">
          <p>
            {t(
              loadError instanceof Error
                ? loadError.message
                : "Could not load the report.",
            )}
          </p>
          {source === "ProDemand" && (
            <Link className="button" href="/settings/?panel=integrations">
              {t("Connect ProDemand")}
            </Link>
          )}
        </div>
      )}
      {guide && tab === "Parts" && (
        <>
          <h2>
            {t("Parts & labor")} · {guide.name}
          </h2>
          <p>{guide.description}</p>
          <div className="pid-list">
            <label className="pid-row">
              <input
                type="checkbox"
                checked={includeLabor}
                onChange={(event) => setIncludeLabor(event.target.checked)}
              />
              <strong>{t("Labor")}</strong>
              <span>
                {guide.hours} {t("Hours")}
              </span>
              <span>
                {money(guide.hours * defaultLaborPrice(db, customerId))}
              </span>
            </label>
            {guide.parts.map((part) => (
              <label className="pid-row" key={part.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(part.id)}
                  onChange={(event) =>
                    setSelected(
                      event.target.checked
                        ? [...selected, part.id]
                        : selected.filter((id) => id !== part.id),
                    )
                  }
                />
                <strong>{part.name}</strong>
                <span>{part.sku}</span>
                <span>
                  {part.quantity} ×{" "}
                  {money(
                    markedPartPrice(db, part.cost, part.price, customerId),
                  )}
                </span>
              </label>
            ))}
          </div>
          <Field label={t("Transfer to")}>
            <select
              value={flow.draftId ? "Current document" : target}
              disabled={Boolean(flow.draftId)}
              onChange={(event) => setTarget(event.target.value)}
            >
              {flow.draftId && (
                <option value="Current document">
                  {t("Current document")}
                </option>
              )}
              <option value="Job Card">{t("Job Card")}</option>
              <option value="Estimate">{t("Estimate")}</option>
            </select>
          </Field>
          <button
            className="button primary"
            disabled={busy || !guide || (!includeLabor && !selected.length)}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                if (flow.draftId) {
                  await flow.transfer({
                    guideId: guide.id,
                    source,
                    partIds: selected,
                    includeLabor,
                  });
                  return;
                }
                const result = await api<{ id: string; target: string }>(
                  "/labor-guides/transfer",
                  {
                    method: "POST",
                    body: JSON.stringify({
                      vehicleId,
                      serviceId: guide.id,
                      source,
                      partIds: selected,
                      includeLabor,
                      target,
                      requestId,
                    }),
                  },
                );
                await reload();
                setRequestId(crypto.randomUUID());
                inspect(
                  result.target === "Estimate" ? "invoice" : "work-order",
                  result.id,
                );
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Could not save changes.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {t(busy ? "Saving…" : "Transfer Selected Items")}
          </button>
        </>
      )}
      {guide && tab === "Procedures" && (
        <>
          <h2>
            {guide.name} · {t("Guides & Procedures")}
          </h2>
          <ol className="procedure-list">
            {guide.steps.map((step) => (
              <li key={step.title}>
                <h3>{step.title}</h3>
                <p>{step.detail}</p>
                <small>
                  {t("Tools")} · {step.tools}
                </small>
              </li>
            ))}
          </ol>
        </>
      )}
      {tab === "Wiring" && (
        <>
          <Field label={t("Electrical system")}>
            <select
              value={circuit}
              onChange={(event) => setCircuit(event.target.value)}
            >
              {["Engine", "Lighting", "Charging"].map((value) => (
                <option key={value} value={value}>
                  {t(value)}
                </option>
              ))}
            </select>
          </Field>
          <WiringDiagram circuit={circuit} />
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
    </section>
  );
}
