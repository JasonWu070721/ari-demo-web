"use client";

import { AccountSettings, EmailSetup, PosSettings } from "./extended-settings";
import { BookingSettings } from "./booking-settings";
import { useSession } from "./session-provider";
import { hasAccess } from "@/lib/session";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
const IntegrationSetup = dynamic(() =>
  import("./integration-setup").then((module) => module.IntegrationSetup),
);
const TaxSettings = dynamic(() =>
  import("./tax-settings").then((module) => module.TaxSettings),
);
const InvoiceSettings = dynamic(() =>
  import("./business-settings").then((module) => module.InvoiceSettings),
);
const ShopRulesSettings = dynamic(() =>
  import("./business-settings").then((module) => module.ShopRulesSettings),
);
const InspectionTemplateManager = dynamic(() =>
  import("./inspection-workspace").then(
    (module) => module.InspectionTemplateManager,
  ),
);
const TemplateManager = dynamic(() =>
  import("./template-studio").then((module) => module.TemplateManager),
);
import { Suspense, useState, type FormEvent } from "react";
import {
  ChevronRight,
  Download,
  ExternalLink,
  Plug,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  coreFields,
  resources,
  type DemoRecord,
  type RecordField,
  type RecordValue,
  type ResourceKey,
} from "@/lib/replica";
import { preferencePanels, settingsNavigation } from "@/lib/settings";
import {
  importCsvRecords,
  importExample,
  maxImportRecords,
  partsImportExample,
  partsImportHeaders,
} from "@/lib/import-format";
import { trashExpiresAt } from "@/lib/trash";
import { parseCsv } from "@/lib/csv";
import { useI18n } from "./i18n-provider";
import { useWorkspace } from "./workspace-provider";
import { RecordFields } from "./record-form";
import { ResourcePage } from "./resource-page";
import { Settings as ShopSettings } from "./reports-settings";
import { RecordGrid, type GridColumn } from "./record-grid";
import { Badge, Dialog, Field, PageHeading } from "./ui";
import { LanguageSelect } from "./language-select";

function PreferenceForm({ panel }: { panel: string }) {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const definition = preferencePanels[panel];
  const [values, setValues] = useState<Record<string, RecordValue>>(() =>
    Object.fromEntries(
      definition.fields.map((field) => [
        field.key,
        db.replica.preferences[field.key] ??
          field.default ??
          (field.type === "checkbox" ? false : ""),
      ]),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/preferences", {
        method: "PATCH",
        body: JSON.stringify(values),
      });
      await reload();
      notify("Changes saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel preference-panel">
      <h2>{t(definition.title)}</h2>
      {panel === "reviews" && (
        <div className="review-setting-preview">
          <h3>{String(values.reviewHeadline || "")}</h3>
          <p>{String(values.reviewMessage || "")}</p>
          <p>{t("Rating")} · 5 / 5</p>
        </div>
      )}
      {panel === "listing" && (
        <Link className="button" href="/booking/?listing=1">
          {t("Preview public listing")}
        </Link>
      )}
      {panel === "preferences" && (
        <div className="preference-language">
          <Field label={t("Interface language")}>
            <LanguageSelect />
          </Field>
        </div>
      )}
      {panel === "booking" && (
        <div className="booking-links">
          <Link className="button" href="/booking/">
            <ExternalLink size={15} />
            {t("Preview booking page")}
          </Link>
          <button
            className="button"
            onClick={() => {
              void navigator.clipboard
                .writeText(`${window.location.origin}/booking/`)
                .then(() => notify("Booking link copied."))
                .catch(() => notify("Could not copy the link."));
            }}
          >
            {t("Copy Link")}
          </button>
          <details>
            <summary className="button">{t("Embed on Website")}</summary>
            <code>
              {'<iframe src="/booking/" title="Online booking"></iframe>'}
            </code>
          </details>
        </div>
      )}
      <form method="post" action="/api/v1/preferences" onSubmit={submit}>
        <RecordFields
          fields={definition.fields}
          values={values}
          onChange={(key, value) => setValues({ ...values, [key]: value })}
        />
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <div className="preference-actions">
          <button className="button primary" disabled={busy} type="submit">
            <Save size={15} />
            {t(busy ? "Saving…" : "Save changes")}
          </button>
          {panel === "email" && (
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await api("/email/test", {
                    method: "POST",
                    body: JSON.stringify(values),
                  });
                  await reload();
                  notify("Mock email test completed.");
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "Could not save changes.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("Test mock email setup")}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

function IntegrationsPanel({ payments = false }: { payments?: boolean }) {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [configure, setConfigure] = useState(() =>
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("provider") || ""
      : "",
  );
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const providers = payments
    ? ["Square", "Stripe", "PayPal", "360Payments", "Helcim", "Wisetack"]
    : ["QuickBooks", "PartsTech", "Nexpart", "ProDemand", "CarMD"];
  async function save(provider: string, value: Record<string, RecordValue>) {
    setBusy(provider);
    setError("");
    try {
      await api("/preferences", {
        method: "PATCH",
        body: JSON.stringify(value),
      });
      await reload();
      notify("Mock integration updated.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy("");
    }
  }
  return (
    <section className="integrations-panel">
      <PageHeading
        title={payments ? "Online Payments" : "Integrations"}
        description=""
      />
      {payments && (
        <p className="integration-primary">
          {t("Primary processor")}{" "}
          <strong>
            {String(db.replica.preferences.primaryProcessor) ||
              t("No Active Processor Selected Yet")}
          </strong>
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      {payments && <PreferenceForm panel="onlinePayments" />}
      <div className="integration-cards">
        {providers.map((provider) => {
          const connected =
            db.replica.preferences[`integration.${provider}`] === true;
          return (
            <article key={provider} className="panel integration-card">
              <span className="provider-mark">{provider.slice(0, 1)}</span>
              <div>
                <h3>{provider}</h3>
                <Badge status={connected ? "Mock connected" : "Disconnected"} />
              </div>
              <p>
                {t(
                  provider === "QuickBooks"
                    ? "Simulate syncing clients, parts, services and invoices to QuickBooks."
                    : payments
                      ? "Simulate online payment and account setup."
                      : "Simulate provider connection and data lookup.",
                )}
              </p>
              <div className="integration-country">
                <Field label={t("Country")}>
                  <select
                    defaultValue={String(
                      db.replica.preferences.providerCountry ?? "Taiwan",
                    )}
                    onChange={(e) =>
                      void save(provider, { providerCountry: e.target.value })
                    }
                  >
                    {[
                      "Taiwan",
                      "United States",
                      "Canada",
                      "Australia",
                      "United Kingdom",
                      "Ireland",
                    ].map((value) => (
                      <option key={value} value={value}>
                        {t(value)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="record-actions">
                <button
                  className="button"
                  onClick={() => setConfigure(provider)}
                >
                  {t("Configure")}
                </button>
                <button
                  className={`button ${connected ? "" : "primary"}`}
                  disabled={busy === provider}
                  onClick={() =>
                    connected
                      ? void save(provider, {
                          [`integration.${provider}`]: false,
                          ...(connected &&
                          db.replica.preferences.primaryProcessor === provider
                            ? { primaryProcessor: "" }
                            : {}),
                        })
                      : setConfigure(provider)
                  }
                >
                  <Plug size={14} />
                  {t(connected ? "Disconnect" : "Connect mock account")}
                </button>
                {payments && connected && (
                  <button
                    className="button"
                    disabled={
                      busy === provider ||
                      db.replica.preferences.primaryProcessor === provider
                    }
                    onClick={() =>
                      void save(provider, { primaryProcessor: provider })
                    }
                  >
                    {t("Mark primary")}
                  </button>
                )}
                {!payments && connected && (
                  <button
                    className="button"
                    disabled={busy === provider}
                    onClick={async () => {
                      setBusy(provider);
                      try {
                        const result = await api<{ records: number }>(
                          `/integrations/${provider}/sync`,
                          { method: "POST" },
                        );
                        await reload();
                        notify(
                          t("{count} mock records synchronized", {
                            count: result.records,
                          }),
                        );
                      } catch {
                        setError("Could not save changes.");
                      } finally {
                        setBusy("");
                      }
                    }}
                  >
                    <RefreshCw size={14} />
                    {t("Simulate sync")}
                  </button>
                )}
              </div>
              {db.replica.preferences[`sync.${provider}`] && (
                <small>
                  {t("Last mock sync")}{" "}
                  {String(db.replica.preferences[`sync.${provider}`])}
                </small>
              )}
            </article>
          );
        })}
      </div>
      {configure && (
        <IntegrationSetup
          key={configure}
          provider={configure}
          onClose={() => setConfigure("")}
        />
      )}
    </section>
  );
}

function ImportPanel() {
  const { db, reload, notify } = useWorkspace();
  const { t, downloadCsv } = useI18n();
  const [resource, setResource] = useState("customers");
  const [source, setSource] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fields =
    resource === "vendors"
      ? (resources.vendors.fields as RecordField[])
      : coreFields[resource as keyof typeof coreFields];
  let parsed: string[][] = [];
  let parseError = "";
  try {
    parsed = source ? parseCsv(source) : [];
  } catch (e) {
    parseError = e instanceof Error ? e.message : "Invalid CSV.";
  }
  const headers = parsed[0] ?? [];
  const templateHeaders =
    resource === "parts"
      ? partsImportHeaders
      : fields.map((field) => field.key);
  const example =
    resource === "parts"
      ? partsImportExample
      : importExample(db, resource, fields);
  let records: Record<string, string>[] = [];
  try {
    records = importCsvRecords(resource, parsed);
  } catch (error) {
    parseError = (error as Error).message;
  }
  const importedHeaders =
    resource === "parts" && headers.includes("id") && !headers.includes("sku")
      ? partsImportHeaders
      : fields.filter((field) => field.required).map((field) => field.key);
  const missing = importedHeaders.filter((key) => !headers.includes(key));
  const tooMany = records.length > maxImportRecords;
  return (
    <section className="panel import-panel">
      <h2>{t("Import data")}</h2>
      <div className="import-controls">
        <Field label={t("Import source")}>
          <select
            value={resource}
            onChange={(e) => {
              setResource(e.target.value);
              setSource("");
              setFileName("");
              setError("");
            }}
          >
            {["customers", "vehicles", "parts", "vendors"].map((key) => (
              <option key={key} value={key}>
                {t(
                  {
                    customers: "Clients",
                    vehicles: "Vehicles",
                    parts: "Parts",
                    vendors: "Vendors",
                  }[key] ?? key,
                )}
              </option>
            ))}
          </select>
        </Field>
        <button
          className="button"
          onClick={() =>
            downloadCsv(
              `ari-${resource}-import-template.csv`,
              templateHeaders,
              [example],
            )
          }
        >
          <Download size={15} />
          {t("Download CSV template")}
        </button>
      </div>
      <section className="import-format-help" aria-label={t("CSV format")}>
        <p>
          {t(
            "Use UTF-8 CSV, comma-separated columns and double quotes around text containing commas. Use decimal numbers without thousands separators. Maximum 500 records per file.",
          )}
        </p>
        <p>{t("Column order")}</p>
        <code>{templateHeaders.join(",")}</code>
        <details>
          <summary>{t("Example row")}</summary>
          <pre>
            {example
              .map((value) => `"${String(value).replaceAll('"', '""')}"`)
              .join(",")}
          </pre>
        </details>
      </section>
      <label className="file-drop">
        <Upload size={24} />
        <strong>{t("Choose a CSV file")}</strong>
        <small>{fileName || t("UTF-8 CSV with the template headers")}</small>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setFileName(file.name);
            try {
              setSource(await file.text());
              setError("");
            } catch {
              setError("Could not read the file.");
            }
          }}
        />
      </label>
      {source && missing.length > 0 && (
        <p role="alert" className="form-error">
          {t("Missing required columns")} {missing.join(", ")}
        </p>
      )}
      {tooMany && (
        <p role="alert" className="form-error">
          {t("A CSV file can contain at most 500 records.")}
        </p>
      )}
      {(error || parseError) && (
        <p role="alert" className="form-error">
          {t(error || parseError)}
        </p>
      )}
      {parsed.length > 0 && (
        <div className="table-region">
          <table className="data-table">
            <thead>
              <tr>
                {headers.map((header, index) => (
                  <th key={index} scope="col">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {parsed.slice(1, 6).map((row, index) => (
                <tr key={index}>
                  {row.map((value, col) => (
                    <td key={col}>{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="preference-actions">
        <span>
          {t("{count} records", { count: Math.max(0, parsed.length - 1) })}
        </span>
        <button
          className="button primary"
          disabled={
            busy ||
            parsed.length < 2 ||
            missing.length > 0 ||
            Boolean(parseError) ||
            tooMany
          }
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              if (records.length > maxImportRecords)
                throw new Error("A CSV file can contain at most 500 records.");
              const result = await api<{ imported: number }>("/import", {
                method: "POST",
                body: JSON.stringify({
                  resource,
                  rows: records,
                }),
              });
              await reload();
              setSource("");
              setFileName("");
              notify(t("{count} records imported", { count: result.imported }));
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Could not save changes.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <Upload size={15} />
          {t(busy ? "Importing…" : "Import records")}
        </button>
      </div>
    </section>
  );
}

function RecycleBin() {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const { session } = useSession();
  const canDelete = hasAccess(session, "Settings", "Edit");
  const [removeId, setRemoveId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const rows: DemoRecord[] = db.replica.trash.map((entry) => ({
    id: entry.id,
    createdAt: entry.deletedAt,
    resource: entry.resource,
    expiresAt: trashExpiresAt(entry.deletedAt),
    name: String(
      entry.record.name ??
        entry.record.title ??
        entry.record.number ??
        entry.record.plate ??
        entry.record.id,
    ),
  }));
  const columns: GridColumn<DemoRecord>[] = [
    { key: "name", label: "Name", value: (r) => String(r.name) },
    { key: "resource", label: "Module", value: (r) => String(r.resource) },
    {
      key: "createdAt",
      label: "Deleted at",
      value: (r) => r.createdAt,
      kind: "date",
    },
    {
      key: "expiresAt",
      label: "Expires",
      value: (row) => String(row.expiresAt),
      kind: "date",
    },
  ];
  return (
    <div>
      <PageHeading
        title="Recycle Bin"
        description="Records remain in the recycle bin for 7 days."
      >
        {canDelete && (
          <button
            className="button danger-outline"
            disabled={busy || !rows.length}
            onClick={() => {
              setError("");
              setRemoveId("all");
            }}
          >
            {t("Empty Trash")}
          </button>
        )}
      </PageHeading>
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      <RecordGrid
        id="recycle"
        title="Recycle Bin"
        rows={rows}
        columns={columns}
        actions={(row) => (
          <>
            <button
              className="button small"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await api(`/trash/${row.id}/restore`, { method: "POST" });
                  await reload();
                  notify("Record restored.");
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "Could not save changes.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <RotateCcw size={14} />
              {t("Restore")}
            </button>
            <button
              className="icon-button"
              disabled={busy || !canDelete}
              aria-label={t("Delete permanently")}
              onClick={() => {
                setError("");
                setRemoveId(row.id);
              }}
            >
              <Trash2 size={14} />
            </button>
          </>
        )}
      />
      {removeId && (
        <Dialog
          title={
            removeId === "all" ? "Empty recycle bin?" : "Delete permanently?"
          }
          onClose={() => setRemoveId("")}
        >
          <div className="dialog-body">
            {error && (
              <p role="alert" className="form-error">
                {t(error)}
              </p>
            )}
            <p>
              {t(
                removeId === "all"
                  ? "Permanently remove all records from the recycle bin?"
                  : "This removes the selected record from the demo recycle bin.",
              )}
            </p>
          </div>
          <div className="dialog-footer">
            <button
              className="button"
              autoFocus
              onClick={() => setRemoveId("")}
            >
              {t("Cancel")}
            </button>
            <button
              className="button danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api(
                    removeId === "all" ? "/trash" : `/trash/${removeId}`,
                    { method: "DELETE" },
                  );
                  await reload();
                  setRemoveId("");
                  notify(
                    removeId === "all"
                      ? "Recycle bin emptied."
                      : "Record deleted.",
                  );
                } catch {
                  setError("Could not save changes.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t(removeId === "all" ? "Empty Trash" : "Delete permanently")}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

const resourcePanels: Record<string, ResourceKey> = {
  taxes: "taxes",
  templates: "templates",
  emailTemplates: "templates",
  inspectionTemplates: "inspectionTemplates",
  coupons: "coupons",
  labels: "labels",
  services: "services",
  employees: "employees",
  users: "users",
  roles: "roles",
  notes: "notes",
  pos: "terminals",
};

export function SettingsPage({ profile = false }: { profile?: boolean }) {
  return (
    <Suspense fallback={null}>
      <SettingsPageContent profile={profile} />
    </Suspense>
  );
}

function SettingsPageContent({ profile }: { profile: boolean }) {
  const { t } = useI18n();
  const { session } = useSession();
  const searchParams = useSearchParams();
  const panel = searchParams.get("panel") || (profile ? "profile" : "shop");
  const known = settingsNavigation
    .flatMap((group) => group.items)
    .some((item) => item.key === panel);
  const selected = known ? panel : "shop";
  const allowed = hasAccess(
    session,
    selected === "profile" ? "Profile" : "Settings",
    "View",
  );
  const navigation = settingsNavigation
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        hasAccess(
          session,
          item.key === "profile" ? "Profile" : "Settings",
          "View",
        ),
      ),
    }))
    .filter((group) => group.items.length);
  function choose(key: string) {
    window.history.pushState(
      null,
      "",
      `${window.location.pathname}?panel=${key}`,
    );
  }
  return (
    <div className="page-enter">
      <PageHeading title={profile ? "Profile" : "Settings"} description="" />
      <div className="settings-workspace">
        <nav
          className="settings-navigation"
          aria-label={t("Settings navigation")}
        >
          {navigation.map((group) => (
            <div key={group.title}>
              <h3>{t(group.title)}</h3>
              {group.items.map((item) => (
                <button
                  key={item.key}
                  aria-current={selected === item.key ? "page" : undefined}
                  onClick={() => choose(item.key)}
                >
                  {t(item.title)}
                  <ChevronRight size={13} />
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="settings-content">
          {!allowed ? (
            <section className="panel access-denied">
              <h2>{t("Access restricted")}</h2>
              <p>{t("Your role does not allow this action.")}</p>
            </section>
          ) : selected === "pos" ? (
            <PosSettings />
          ) : selected === "email" ? (
            <EmailSetup />
          ) : selected === "templates" || selected === "emailTemplates" ? (
            <TemplateManager
              channel={selected === "emailTemplates" ? "Email" : "Document"}
            />
          ) : selected === "taxes" ? (
            <TaxSettings />
          ) : selected === "invoice" ? (
            <InvoiceSettings />
          ) : selected === "profile" ? (
            <div className="profile-settings-stack">
              <PreferenceForm panel="profile" />
              <ShopRulesSettings />
            </div>
          ) : selected === "inspectionTemplates" ? (
            <InspectionTemplateManager />
          ) : selected === "shop" ? (
            <ShopSettings embedded />
          ) : [
              "booking",
              "calendar",
              "services",
              "bookingForm",
              "confirmations",
            ].includes(selected) ? (
            <BookingSettings key={selected} panel={selected} />
          ) : resourcePanels[selected] ? (
            <ResourcePage
              key={selected}
              resource={resourcePanels[selected]}
              channel={
                selected === "emailTemplates"
                  ? "Email"
                  : selected === "templates"
                    ? "Document"
                    : undefined
              }
              embedded
            />
          ) : preferencePanels[selected] ? (
            <PreferenceForm key={selected} panel={selected} />
          ) : selected === "payments" || selected === "integrations" ? (
            <IntegrationsPanel
              key={selected}
              payments={selected === "payments"}
            />
          ) : selected === "import" ? (
            <ImportPanel />
          ) : selected === "recycle" ? (
            <RecycleBin />
          ) : (
            <AccountSettings />
          )}
        </div>
      </div>
    </div>
  );
}
