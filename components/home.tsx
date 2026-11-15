"use client";

import { useSession } from "./session-provider";
import { columnForOrder } from "@/lib/workflow";
import { canVisit } from "@/lib/session";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  GripVertical,
  Plus,
  Settings2,
} from "lucide-react";
import { api } from "@/lib/api";
import { modules } from "@/lib/replica";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { ModuleIcon } from "./module-icon";
import { Badge, PageHeading } from "./ui";

export function HomePage() {
  const { db, inspect } = useWorkspace();
  const { session } = useSession();
  const { t } = useI18n();
  const [tab, setTab] = useState("All");
  const custom = Array.isArray(db.replica.preferences.homeModules)
    ? db.replica.preferences.homeModules
    : [];
  const available = modules.filter(
    (m) =>
      canVisit(session, m.key) &&
      ["Work", "Track", "Report"].includes(m.group) &&
      !["estimates", "invoice-list", "activity", "portal-chats"].includes(
        m.key,
      ),
  );
  const shown =
    tab === "Custom"
      ? custom
          .map((key) => available.find((m) => m.key === key))
          .filter((m) => m !== undefined)
      : available.filter((m) => tab === "All" || m.group === tab);
  const activeOrders = db.workOrders.filter(
    (o) => !o.archived && columnForOrder(db, o).id !== "completed",
  );
  return (
    <div className="page-enter home-page">
      <PageHeading title="Home" description="">
        <Link className="button" href="/pro-tips/">
          {t("Pro Tips")}
        </Link>
        <Link className="button" href="/shortcuts/">
          <Settings2 size={15} />
          {t("Shortcuts Settings")}
        </Link>
      </PageHeading>
      <div className="home-top-links">
        <Link href="/settings/?panel=notes">
          {t("Quick Notes")}
          <span>{db.replica.records.notes.length}</span>
        </Link>
        <Link href="/activity/">
          {t("Activity")}
          <span>{db.replica.records.activity.length}</span>
        </Link>
        <Link href="/portal-chats/">
          {t("Portal Chats")}
          <span>
            {db.replica.records.chats.filter((r) => r.status === "Open").length}
          </span>
        </Link>
      </div>
      <div className="home-category-bar">
        <div className="module-tabs">
          {["All", "Work", "Track", "Report", "Custom"].map((value) => (
            <button
              key={value}
              aria-pressed={tab === value}
              className={tab === value ? "active" : ""}
              onClick={() => setTab(value)}
            >
              {t(value)}
            </button>
          ))}
        </div>
        {tab === "Custom" && (
          <Link className="text-link" href="/shortcuts/?layout=home">
            {t("Edit Layout")}
          </Link>
        )}
      </div>
      <div className="home-module-grid">
        {shown.map((module) => (
          <Link
            key={module.key}
            href={module.href}
            className={`home-module group-${module.group.toLowerCase()}`}
          >
            <span className="module-symbol">
              <ModuleIcon name={module.icon} size={30} />
            </span>
            <strong>{t(module.title)}</strong>
            <ArrowRight size={16} className="module-arrow" />
          </Link>
        ))}
      </div>
      {shown.length === 0 && (
        <p className="empty-hint">
          {t("Choose modules in Edit Layout to customize your home.")}
        </p>
      )}
      <div className="home-work-layout">
        <section className="panel">
          <div className="panel-heading">
            <h2>{t("Active Job Cards")}</h2>
            <Link className="text-link" href="/work-orders/">
              {t("View all")}
              <ArrowRight size={14} />
            </Link>
          </div>
          <div className="home-order-list">
            {activeOrders.slice(0, 5).map((order) => (
              <button
                key={order.id}
                onClick={() => inspect("work-order", order.id)}
              >
                <span>
                  <strong>
                    {order.number} · {order.title}
                  </strong>
                  <small>
                    {db.customers.find((c) => c.id === order.customerId)?.name}{" "}
                    · {db.vehicles.find((v) => v.id === order.vehicleId)?.plate}
                  </small>
                </span>
                <Badge status={order.status} />
              </button>
            ))}
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <h2>{t("Quick Notes")}</h2>
            <Link className="text-link" href="/settings/?panel=notes">
              <Plus size={15} />
              {t("New note")}
            </Link>
          </div>
          <div className="home-notes">
            {db.replica.records.notes.slice(0, 3).map((note) => (
              <article key={note.id}>
                <strong>{String(note.name)}</strong>
                <p>{String(note.content)}</p>
              </article>
            ))}
          </div>
        </section>
      </div>
      {!db.replica.preferences.proTipsHidden && (
        <div className="home-onboarding">
          <span>
            <strong>{t("Set up your workshop")}</strong>
            <small>{t("Booking, payments, reminders and labor guides")}</small>
          </span>
          <Link className="button" href="/pro-tips/">
            {t("Pro Tips")}
            <ArrowRight size={15} />
          </Link>
        </div>
      )}
    </div>
  );
}

export function ShortcutsSettings() {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [tab, setTab] = useState(() =>
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("layout") === "home"
      ? "Home layout"
      : "Shortcuts",
  );
  const [shortcuts, setShortcuts] = useState<string[]>(
    Array.isArray(db.replica.preferences.shortcuts)
      ? db.replica.preferences.shortcuts
      : [],
  );
  const [home, setHome] = useState<string[]>(
    Array.isArray(db.replica.preferences.homeModules)
      ? db.replica.preferences.homeModules
      : [],
  );
  const [icons, setIcons] = useState(
    db.replica.preferences.menuIcons !== false,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const chosen = tab === "Shortcuts" ? shortcuts : home;
  const setChosen = tab === "Shortcuts" ? setShortcuts : setHome;
  const rows = [
    ...chosen
      .map((key) => modules.find((m) => m.key === key))
      .filter((m) => m !== undefined),
    ...modules.filter((m) => !chosen.includes(m.key)),
  ];
  function move(key: string, offset: number) {
    const index = chosen.indexOf(key);
    const target = index + offset;
    if (index < 0 || target < 0 || target >= chosen.length) return;
    const next = [...chosen];
    [next[index], next[target]] = [next[target], next[index]];
    setChosen(next);
  }
  return (
    <div className="page-enter">
      <PageHeading title="Shortcuts Settings" description="">
        <button
          className="button"
          onClick={() => {
            setShortcuts([
              "home",
              "customers",
              "vehicles",
              "inventory",
              "work-orders",
              "invoices",
              "appointments",
              "payments",
              "reports",
              "settings",
            ]);
            setHome(
              modules
                .filter((m) => ["Work", "Track", "Report"].includes(m.group))
                .map((m) => m.key),
            );
          }}
        >
          {t("Reset to default")}
        </button>
        <button
          className="button primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await api("/preferences", {
                method: "PATCH",
                body: JSON.stringify({
                  shortcuts,
                  homeModules: home,
                  menuIcons: icons,
                }),
              });
              await reload();
              notify("Changes saved.");
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Could not save changes.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {t(busy ? "Saving…" : "Save changes")}
        </button>
      </PageHeading>
      <div className="module-tabs">
        {["Shortcuts", "Home layout"].map((value) => (
          <button
            key={value}
            className={tab === value ? "active" : ""}
            onClick={() => setTab(value)}
          >
            {t(value)}
          </button>
        ))}
      </div>
      <section className="panel customization-panel">
        <label className="check-field">
          <input
            type="checkbox"
            checked={icons}
            onChange={(e) => setIcons(e.target.checked)}
          />
          {t("Show menu icons")}
        </label>
        <p className="muted">
          {t("Choose visible modules and adjust their order.")}
        </p>
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <div className="customization-list">
          {rows.map((module) => (
            <div
              key={module.key}
              draggable={chosen.includes(module.key)}
              onDragStart={(e) =>
                e.dataTransfer.setData("text/plain", module.key)
              }
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const key = e.dataTransfer.getData("text/plain");
                if (!chosen.includes(key) || !chosen.includes(module.key))
                  return;
                const next = chosen.filter((v) => v !== key);
                next.splice(next.indexOf(module.key), 0, key);
                setChosen(next);
              }}
            >
              <GripVertical size={16} />
              <label>
                <input
                  type="checkbox"
                  checked={chosen.includes(module.key)}
                  onChange={(e) =>
                    setChosen(
                      e.target.checked
                        ? [...chosen, module.key]
                        : chosen.filter((key) => key !== module.key),
                    )
                  }
                />
                <ModuleIcon name={module.icon} size={18} />
                {t(module.title)}
              </label>
              <button
                className="icon-button"
                aria-label={t("Move up")}
                disabled={chosen.indexOf(module.key) <= 0}
                onClick={() => move(module.key, -1)}
              >
                <ArrowUp size={15} />
              </button>
              <button
                className="icon-button"
                aria-label={t("Move down")}
                disabled={
                  !chosen.includes(module.key) ||
                  chosen.indexOf(module.key) === chosen.length - 1
                }
                onClick={() => move(module.key, 1)}
              >
                <ArrowDown size={15} />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function ProTips() {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const steps = [
    {
      title: "Basic settings completed",
      href: "/settings/",
      done: Boolean(db.settings.name && db.settings.phone),
    },
    {
      title: "Set up Online Booking",
      href: "/settings/?panel=booking",
      done: db.replica.preferences.bookingEnabled === true,
    },
    {
      title: "Connect a Payment Processor",
      href: "/settings/?panel=payments",
      done: Boolean(db.replica.preferences.primaryProcessor),
    },
    {
      title: "Automate Service Reminders",
      href: "/settings/?panel=reminders",
      done: db.replica.preferences.emailReminders === true,
    },
    {
      title: "Try AI Labor Guides",
      href: "/labor-guides/",
      done: db.workOrders.some((o) => o.notes === "由工時指南建立。"),
    },
  ];
  return (
    <div className="page-enter">
      <PageHeading title="Pro Tips" description="" />
      <section className="panel tips-panel">
        <h2>{t("Set up your workshop")}</h2>
        <p>
          {t("{completed} of {total} completed", {
            completed: steps.filter((s) => s.done).length,
            total: steps.length,
          })}
        </p>
        <progress
          max={steps.length}
          value={steps.filter((s) => s.done).length}
        />
        {steps.map((step) => (
          <Link key={step.title} href={step.href}>
            <span className={step.done ? "step-complete" : "step-pending"}>
              {step.done ? <Check size={18} /> : <ArrowRight size={18} />}
            </span>
            {t(step.title)}
            <ArrowRight size={16} />
          </Link>
        ))}
        <button
          className="button"
          onClick={async () => {
            try {
              await api("/preferences", {
                method: "PATCH",
                body: JSON.stringify({
                  proTipsHidden: !db.replica.preferences.proTipsHidden,
                }),
              });
              await reload();
              notify("Changes saved.");
            } catch {
              notify("Could not save changes.");
            }
          }}
        >
          {t(
            db.replica.preferences.proTipsHidden
              ? "Show on Home"
              : "Don't show this again",
          )}
        </button>
      </section>
    </div>
  );
}
