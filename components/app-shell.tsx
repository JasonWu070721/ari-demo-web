"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  Bell,
  ChevronRight,
  Command,
  Menu,
  Search,
  Settings2,
  Store,
  X,
} from "lucide-react";
import { useSession } from "./session-provider";
import { columnForOrder } from "@/lib/workflow";
import { canVisit } from "@/lib/session";
import type { Section } from "@/lib/types";
import { modules } from "@/lib/replica";
import { useI18n } from "./i18n-provider";
import { useWorkspace } from "./workspace-provider";
import { WorkspaceDialogs } from "./workspace-dialogs";
import { LanguageSelect } from "./language-select";
import { ModuleIcon } from "./module-icon";
import { DocumentDrafts } from "./document-drafts";
import { Avatar } from "./ui";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const { db, setModal } = useWorkspace();
  const pathname = usePathname();
  const { session, switchUser } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const current = modules.find(
    (module) => module.href.replace(/\/$/, "") === pathname.replace(/\/$/, ""),
  );
  const keys = Array.isArray(db.replica.preferences.shortcuts)
    ? db.replica.preferences.shortcuts
    : [];
  const shortcuts = (db.replica.preferences.shortcutsDisabled ? [] : keys)
    .map((key) => modules.find((m) => m.key === key))
    .filter((m) => m !== undefined)
    .filter((m) => canVisit(session, m.key as Section));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "k") {
        event.preventDefault();
        setModal({ type: "search" });
      }
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setModal]);
  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        {t("Skip to content")}
      </a>
      {menuOpen && (
        <button
          className="sidebar-backdrop"
          aria-label={t("Close menu")}
          onClick={() => setMenuOpen(false)}
        />
      )}
      <aside className={`sidebar ${menuOpen ? "is-open" : ""}`}>
        <div className="brand-row">
          <Link
            className="brand"
            href="/"
            aria-label="ARI Home"
            onClick={() => setMenuOpen(false)}
          >
            ari<span>.</span>
          </Link>
          <button
            className="icon-button mobile-only"
            aria-label={t("Close menu")}
            onClick={() => setMenuOpen(false)}
          >
            <X size={20} />
          </button>
        </div>
        <Link
          href="/settings/"
          className="shop-switcher"
          onClick={() => setMenuOpen(false)}
        >
          <Store size={19} />
          <span>
            {db.settings.name}
            <small>{t("Auto Repair Workspace")}</small>
          </span>
          <ChevronRight size={15} />
        </Link>
        <nav aria-label={t("Main navigation")}>
          <div
            className="nav-label-row"
            hidden={db.replica.preferences.shortcutsDisabled === true}
          >
            <span className="nav-label">{t("Shortcuts")}</span>
            <Link href="/shortcuts/" aria-label={t("Shortcuts Settings")}>
              <Settings2 size={15} />
            </Link>
          </div>
          {shortcuts.map((module) => (
            <Link
              key={module.key}
              href={module.href}
              className="nav-item"
              aria-current={current?.key === module.key ? "page" : undefined}
              onClick={() => setMenuOpen(false)}
            >
              {db.replica.preferences.menuIcons !== false && (
                <ModuleIcon name={module.icon} size={18} />
              )}
              <span>{t(module.title)}</span>
              {module.key === "work-orders" && (
                <span className="nav-count">
                  {
                    db.workOrders.filter(
                      (o) =>
                        !o.archived && columnForOrder(db, o).id !== "completed",
                    ).length
                  }
                </span>
              )}
            </Link>
          ))}
          <details className="all-modules-nav">
            <summary>{t("All modules")}</summary>
            {modules
              .filter(
                (m) =>
                  !keys.includes(m.key) && canVisit(session, m.key as Section),
              )
              .map((module) => (
                <Link
                  key={module.key}
                  href={module.href}
                  className="nav-item"
                  aria-current={
                    current?.key === module.key ? "page" : undefined
                  }
                  onClick={() => setMenuOpen(false)}
                >
                  <ModuleIcon name={module.icon} size={17} />
                  {t(module.title)}
                </Link>
              ))}
          </details>
        </nav>
        <div className="sidebar-bottom">
          <Link href="/pro-tips/" className="nav-item">
            <ModuleIcon name="Lightbulb" size={18} />
            {t("Pro Tips")}
          </Link>
          <button
            type="button"
            className="user-profile"
            onClick={() => {
              setMenuOpen(false);
              void switchUser();
            }}
          >
            <Avatar name={session?.name || db.settings.owner} />
            <span>
              {session?.name || db.settings.owner}
              <small>
                {session?.role || t("Shop owner")} · {t("Switch user")}
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-only"
              aria-label={t("Open menu")}
              onClick={() => setMenuOpen(true)}
            >
              <Menu size={22} />
            </button>
            <Link href="/">{t("Home")}</Link>
            {current?.key !== "home" && (
              <>
                <ChevronRight size={14} />
                <strong>{t(current?.title ?? "Home")}</strong>
              </>
            )}
          </div>
          <div className="topbar-actions">
            <span className="mock-indicator">{t("Demo · Mock API")}</span>
            <button
              className="global-search"
              onClick={() => setModal({ type: "search" })}
            >
              <Search size={16} />
              <span>{t("Search workspace…")}</span>
              <kbd>
                <Command size={11} /> K
              </kbd>
            </button>
            <LanguageSelect />
            <button
              className="icon-button notification-button"
              aria-label={t("Notifications")}
              onClick={() => setModal({ type: "notifications" })}
            >
              <Bell size={19} />
              {!(
                db.replica.preferences.hideLocalActivityNotifications &&
                db.replica.preferences.hideClientActivityNotifications
              ) && <i />}
            </button>
          </div>
        </header>
        <main id="main-content" className="main-content">
          <Suspense>
            <DocumentDrafts />
          </Suspense>
          {children}
        </main>
        <footer className="workspace-footer">
          <span>{db.settings.name}</span>
          <span>{t("Demo data saved in this browser")}</span>
        </footer>
      </div>
      <WorkspaceDialogs />
    </div>
  );
}
