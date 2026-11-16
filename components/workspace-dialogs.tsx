"use client";
import { normalizeOdometerUnit } from "@/lib/odometer";

import { useI18n } from "./i18n-provider";

import { useState } from "react";
import {
  ArrowRight,
  Bell,
  BookOpen,
  CarFront,
  CircleAlert,
  FileText,
  LoaderCircle,
  Package,
  RotateCcw,
  Search,
  Users,
  Wrench,
} from "lucide-react";
import { api } from "@/lib/api";
import { localDate, money } from "@/lib/format";
import { useSession } from "./session-provider";
import { hasAccess } from "@/lib/session";
import { outstandingInvoices } from "@/lib/selectors";
import type { DetailSelection } from "@/lib/types";
import { Dialog, EmptyState } from "./ui";
import { useWorkspace } from "./workspace-provider";
import { CreateDialog } from "./create-dialog";
import { DetailDialog } from "./detail-dialog";
import { DocumentEditor } from "./document-editor";
import { RecordForm } from "./record-form";
import { appointmentFields, coreFields, type DemoRecord } from "@/lib/replica";

function SearchDialog() {
  const { t } = useI18n();
  const { db, inspect, setModal } = useWorkspace();
  const { session } = useSession();
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const results: {
    kind: DetailSelection["kind"];
    id: string;
    title: string;
    subtitle: string;
    icon: typeof Wrench;
  }[] = [
    ...db.workOrders.map((o) => ({
      kind: "work-order" as const,
      id: o.id,
      title: o.title,
      subtitle: `${o.number} · ${db.customers.find((c) => c.id === o.customerId)?.name} · ${db.vehicles.find((v) => v.id === o.vehicleId)?.plate}`,
      icon: Wrench,
    })),
    ...db.customers.map((c) => ({
      kind: "customer" as const,
      id: c.id,
      title: c.name,
      subtitle: `${c.phone} · ${c.email}`,
      icon: Users,
    })),
    ...db.vehicles.map((v) => ({
      kind: "vehicle" as const,
      id: v.id,
      title: `${v.make} ${v.model}`,
      subtitle: `${v.plate} · ${db.customers.find((c) => c.id === v.customerId)?.name}`,
      icon: CarFront,
    })),
    ...db.invoices.map((i) => ({
      kind: "invoice" as const,
      id: i.id,
      title: i.title,
      subtitle: `${i.number} · ${money(i.total)} · ${db.customers.find((c) => c.id === i.customerId)?.name}`,
      icon: FileText,
    })),
    ...db.parts.map((p) => ({
      kind: "part" as const,
      id: p.id,
      title: p.name,
      subtitle: `${p.sku} · ${t("{count} in stock", { count: p.stock })}`,
      icon: Package,
    })),
  ]
    .filter((r) =>
      hasAccess(
        session,
        r.kind === "invoice" &&
          db.invoices.find((row) => row.id === r.id)?.kind === "Estimate"
          ? "Estimates"
          : {
              "work-order": "Work orders",
              customer: "Customers",
              vehicle: "Vehicles",
              invoice: "Invoices",
              part: "Inventory",
              appointment: "Appointments",
            }[r.kind],
      ),
    )
    .filter((r) => `${r.title} ${r.subtitle}`.toLowerCase().includes(term))
    .slice(0, term ? 16 : 5);
  return (
    <Dialog title={t("Search your workspace")} onClose={() => setModal(null)}>
      <search className="command-search">
        <Search size={20} />
        <input
          type="text"
          inputMode="search"
          autoFocus
          placeholder={t("Search orders, customers, plates, parts…")}
          aria-label={t("Search your workspace")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <kbd>esc</kbd>
      </search>
      <div className="search-results">
        <span className="search-results-label">
          {term
            ? t("{count} matching records", { count: results.length })
            : t("Recent work orders")}
        </span>
        {results.map((r) => (
          <button
            key={`${r.kind}-${r.id}`}
            className="search-result"
            onClick={() => inspect(r.kind, r.id)}
          >
            <span className="search-result-icon">
              <r.icon size={18} />
            </span>
            <span>
              <strong lang="zh-Hant">{r.title}</strong>
              <small>{r.subtitle}</small>
            </span>
            <ArrowRight size={16} />
          </button>
        ))}
        {results.length === 0 && <EmptyState />}
      </div>
      <div className="search-dialog-footer">
        {t("One search. Your whole workshop.")}
        <span>Ctrl / ⌘ K</span>
      </div>
    </Dialog>
  );
}

function NotificationsDialog() {
  const { t } = useI18n();
  const { db, inspect, setModal } = useWorkspace();
  const notifications = [
    ...outstandingInvoices(db)
      .filter((i) => i.dueAt < localDate())
      .map((i) => ({
        id: i.id,
        kind: "invoice" as const,
        title: t("{number} is overdue", { number: i.number }),
        description: t("{customer} · {amount} outstanding", {
          customer: db.customers.find((c) => c.id === i.customerId)?.name ?? "",
          amount: money(i.total - i.paid),
        }),
        icon: FileText,
      })),
    ...db.parts
      .filter((p) => p.stock <= p.minimum)
      .map((p) => ({
        id: p.id,
        kind: "part" as const,
        title: `${p.name}`,
        description: t("Low stock · {stock} remaining (minimum {minimum})", {
          stock: p.stock,
          minimum: p.minimum,
        }),
        icon: Package,
      })),
    ...db.workOrders
      .filter((o) => o.status === "Ready for pickup")
      .map((o) => ({
        id: o.id,
        kind: "work-order" as const,
        title: t("{number} is ready for pickup", { number: o.number }),
        description: `${db.customers.find((c) => c.id === o.customerId)?.name} · ${o.title}`,
        icon: Wrench,
      })),
    ...db.appointments
      .filter(
        (row) =>
          row.source === "Online" &&
          !row.confirmed &&
          row.status !== "Cancelled",
      )
      .map((row) => ({
        id: row.id,
        kind: "appointment" as const,
        title: t("New online appointment"),
        description: `${db.customers.find((customer) => customer.id === row.customerId)?.name} · ${row.service}`,
        icon: Bell,
      })),
    ...db.replica.records.chats
      .filter((chat) =>
        db.replica.records.messages.some(
          (message) =>
            message.chatId === chat.id && message.sender === "Customer",
        ),
      )
      .map((chat) => ({
        id: chat.id,
        kind: "customer" as const,
        title: t("Client Portal message"),
        description: String(chat.subject),
        icon: Users,
        customerId: String(chat.customerId),
      })),
  ].filter((row) =>
    row.kind === "appointment" || row.kind === "customer"
      ? !db.replica.preferences.hideClientActivityNotifications
      : !db.replica.preferences.hideLocalActivityNotifications,
  );
  return (
    <Dialog
      title={t("Your shop, at a glance")}
      subtitle={t("A few things that could use your attention.")}
      onClose={() => setModal(null)}
    >
      <div className="notifications-list">
        {notifications.map((n) => (
          <button
            key={n.id}
            className="notification-row"
            onClick={() =>
              inspect(n.kind, "customerId" in n ? String(n.customerId) : n.id)
            }
          >
            <span className="notification-icon">
              <n.icon size={19} />
            </span>
            <span>
              <strong>{n.title}</strong>
              <small>{n.description}</small>
            </span>
            <ArrowRight size={15} />
          </button>
        ))}
        {notifications.length === 0 && (
          <EmptyState
            title={t("You’re all caught up")}
            description={t("Your workshop is looking good.")}
          />
        )}
      </div>
    </Dialog>
  );
}

function ResetDialog() {
  const { t } = useI18n();
  const { setModal, reload, notify } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog
      title={t("Start fresh?")}
      subtitle={t("Restore the original sample workspace.")}
      onClose={() => setModal(null)}
    >
      <div className="dialog-body">
        <p className="muted">
          {t(
            "This replaces all records and settings saved in this browser with the original demo data. Your changes in this browser will be removed.",
          )}
        </p>
        {error && (
          <div className="form-error" role="alert">
            <CircleAlert size={16} />
            {t(error)}
          </div>
        )}
      </div>
      <div className="dialog-footer">
        <button className="button" autoFocus onClick={() => setModal(null)}>
          {t("Keep my changes")}
        </button>
        <button
          className="button danger"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await api("/reset", { method: "POST" });
              await reload();
              setModal(null);
              notify("Demo workspace restored. A fresh start awaits.");
            } catch {
              setError("Could not reset the workspace. Please try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? (
            <LoaderCircle size={16} className="spin" />
          ) : (
            <RotateCcw size={16} />
          )}
          {t("Reset demo data")}
        </button>
      </div>
    </Dialog>
  );
}

export function WorkspaceDialogs() {
  const { t } = useI18n();
  const { modal, setModal, create, db, reload, notify } = useWorkspace();
  const { session } = useSession();
  if (!modal) return null;
  const kindModules: Record<string, string> = {
    "work-order": "Work orders",
    WorkOrder: "Work orders",
    customer: "Customers",
    customers: "Customers",
    vehicle: "Vehicles",
    vehicles: "Vehicles",
    invoice: "Invoices",
    Invoice: "Invoices",
    estimate: "Estimates",
    Estimate: "Estimates",
    part: "Inventory",
    parts: "Inventory",
    appointment: "Appointments",
  };
  let requiredModule = "",
    action = "View";
  if (modal.type === "detail")
    requiredModule =
      modal.selection.kind === "invoice" &&
      db.invoices.find((row) => row.id === modal.selection.id)?.kind ===
        "Estimate"
        ? "Estimates"
        : kindModules[modal.selection.kind];
  if (modal.type === "document") {
    requiredModule = kindModules[modal.kind];
    action = modal.id ? "Edit" : "Create";
  }
  if (modal.type === "edit-core") {
    requiredModule = kindModules[modal.resource];
    action = modal.id ? "Edit" : "Create";
  }
  if (modal.type === "create") {
    requiredModule = kindModules[modal.kind];
    action = "Create";
  }
  if (modal.type === "appointment") {
    requiredModule = "Appointments";
    action = modal.id ? "Edit" : "Create";
  }
  if (modal.type === "reset") {
    requiredModule = "Settings";
    action = "Full";
  }
  if (requiredModule && !hasAccess(session, requiredModule, action))
    return (
      <Dialog title="Access restricted" onClose={() => setModal(null)}>
        <div className="dialog-body">
          <p>{t("Your role does not allow this action.")}</p>
        </div>
      </Dialog>
    );
  if (modal.type === "appointment")
    return (
      <RecordForm
        key={modal.id ?? "new-appointment"}
        title={t(modal.id ? "Edit appointment" : "New appointment")}
        fields={appointmentFields}
        initial={
          (db.appointments.find(
            (a) => a.id === modal.id,
          ) as unknown as DemoRecord) ||
          (modal.initial ? { id: "", ...modal.initial } : undefined)
        }
        onClose={() => setModal(null)}
        onSave={async (values) => {
          const record = await api<{ id: string }>(
            `/editor/appointments${modal.id ? `/${modal.id}` : ""}`,
            {
              method: modal.id ? "PATCH" : "POST",
              body: JSON.stringify(values),
            },
          );
          await reload();
          notify("Changes saved.");
          setModal({
            type: "detail",
            selection: { kind: "appointment", id: record.id },
          });
        }}
      />
    );
  if (modal.type === "document")
    return (
      <DocumentEditor
        key={`${modal.kind}-${modal.id}-${modal.draft?.id || ""}-${modal.draft?.version || ""}`}
        kind={modal.kind}
        id={modal.id}
        initial={modal.initial}
        draft={modal.draft}
      />
    );
  if (modal.type === "edit-core")
    return (
      <RecordForm
        resource={modal.resource}
        key={`${modal.resource}-${modal.id}`}
        title={t(modal.id ? "Edit record" : "New record")}
        fields={coreFields[modal.resource].map((field) =>
          field.key === "odoUnit"
            ? {
                ...field,
                default: normalizeOdometerUnit(db.replica.preferences.odoUnit),
              }
            : field,
        )}
        initial={
          (db[modal.resource].find(
            (row) => row.id === modal.id,
          ) as unknown as DemoRecord) ||
          (modal.initial ? { id: "", ...modal.initial } : undefined)
        }
        onClose={() => setModal(null)}
        onSave={async (values) => {
          await api(
            `/editor/${modal.resource}${modal.id ? `/${modal.id}` : ""}`,
            {
              method: modal.id ? "PATCH" : "POST",
              body: JSON.stringify(values),
            },
          );
          await reload();
          setModal(null);
          notify("Changes saved.");
        }}
      />
    );
  if (modal.type === "create")
    return <CreateDialog key={modal.kind} kind={modal.kind} />;
  if (modal.type === "detail")
    return (
      <DetailDialog
        key={`${modal.selection.kind}-${modal.selection.id}`}
        selection={modal.selection}
      />
    );
  if (modal.type === "search") return <SearchDialog />;
  if (modal.type === "notifications") return <NotificationsDialog />;
  if (modal.type === "reset") return <ResetDialog />;
  return (
    <Dialog
      title={t("Welcome to your workshop")}
      subtitle={t("Explore the everyday workflow of an auto repair business.")}
      onClose={() => setModal(null)}
    >
      <div className="dialog-body help-content">
        <span className="help-icon">
          <BookOpen size={30} strokeWidth={1.4} />
        </span>
        <h3>{t("One workspace. Every step of the job.")}</h3>
        <p>
          {t(
            "Start with a customer and their vehicle, plan a visit, then follow the work through to a paid invoice.",
          )}
        </p>
        <ol>
          <li>
            <strong>{t("Meet your customers")}</strong>
            <span>
              {t("Explore customer profiles, vehicles and service history.")}
            </span>
          </li>
          <li>
            <strong>{t("Keep work moving")}</strong>
            <span>
              {t(
                "Create a work order, add parts and labor, and update its status.",
              )}
            </span>
          </li>
          <li>
            <strong>{t("Bring the job full circle")}</strong>
            <span>
              {t(
                "Create an invoice from a work order and record a payment. Your dashboard updates automatically.",
              )}
            </span>
          </li>
        </ol>
        <div className="help-note">
          <Bell size={17} />
          <span>
            {t(
              "This is a demo with sample records. Payments are simulated, and no messages are sent. Your changes stay in this browser. Reset anytime in Settings.",
            )}
          </span>
        </div>
      </div>
      <div className="dialog-footer">
        <button className="button primary" onClick={() => create("work-order")}>
          <Wrench size={16} />
          {t("Create your first work order")}
          <ArrowRight size={16} />
        </button>
      </div>
    </Dialog>
  );
}
