"use client";

import Link from "next/link";
import { useSession } from "./session-provider";
import { canVisit } from "@/lib/session";
import { useI18n } from "./i18n-provider";
import dynamic from "next/dynamic";
const InspectionsPage = dynamic(() =>
  import("./inspection-workspace").then((module) => module.InspectionsPage),
);
import type { Section } from "@/lib/types";
import type { ResourceKey } from "@/lib/replica";
import { MarketingWorkspace } from "./marketing-workspace";
import { FinancingWorkspace } from "./financing-workspace";
import { WorkOrders } from "./work-orders";
import { Customers, Inventory, Vehicles } from "./directories";
import { Invoices } from "./invoices";
import { Appointments } from "./appointments";
import { Dashboard } from "./dashboard";
import { ResourcePage } from "./resource-page";
import { Payments } from "./payments";
import { HomePage, ProTips, ShortcutsSettings } from "./home";
import { SettingsPage } from "./settings-page";
import { Diagnose, LaborGuides, ObdScanner } from "./diagnostic-pages";
import { ClientPortal } from "./client-portal";
import { BookingPage } from "./booking-page";
import { AccountingWorkspace } from "./accounting-workspace";
import { TimeTrackingWorkspace } from "./time-tracking-workspace";
import { ServiceRemindersWorkspace } from "./service-reminders-workspace";
import {
  ReviewsWorkspace,
  LeadsWorkspace,
  ActivityWorkspace,
} from "./engagement-workspaces";
import { ReportsHub } from "./reports-hub";

const resourceSections: Partial<Record<Section, ResourceKey>> = {
  vendors: "vendors",

  "portal-chats": "chats",
};

export function WorkspacePage({ section }: { section: Section }) {
  const { session } = useSession();
  const { t } = useI18n();
  if (!canVisit(session, section))
    return (
      <section className="panel access-denied">
        <h1>{t("Access restricted")}</h1>
        <p>{t("Your role does not allow this action.")}</p>
        <Link className="button" href="/">
          {t("Home")}
        </Link>
      </section>
    );
  const resource = resourceSections[section];
  if (resource) return <ResourcePage key={section} resource={resource} />;
  switch (section) {
    case "reviews":
      return <ReviewsWorkspace />;
    case "leads":
      return <LeadsWorkspace />;
    case "activity":
      return <ActivityWorkspace />;
    case "service-reminders":
      return <ServiceRemindersWorkspace />;
    case "accounting":
      return <AccountingWorkspace />;
    case "time-tracking":
      return <TimeTrackingWorkspace />;
    case "marketing":
      return <MarketingWorkspace />;
    case "financing":
      return <FinancingWorkspace />;
    case "home":
      return <HomePage />;
    case "dashboard":
      return <Dashboard />;
    case "work-orders":
      return <WorkOrders />;
    case "customers":
      return <Customers />;
    case "vehicles":
      return <Vehicles />;
    case "invoices":
      return <Invoices key="combined" />;
    case "invoice-list":
      return <Invoices key="invoices" invoicesOnly />;
    case "estimates":
      return <Invoices key="estimates" estimatesOnly />;
    case "inventory":
      return <Inventory />;
    case "appointments":
      return <Appointments />;
    case "reports":
      return <ReportsHub />;
    case "settings":
      return <SettingsPage key="settings" />;
    case "profile":
      return <SettingsPage key="profile" profile />;
    case "payments":
      return <Payments />;
    case "shortcuts":
      return <ShortcutsSettings />;
    case "pro-tips":
      return <ProTips />;
    case "diagnose":
      return <Diagnose />;
    case "obd-scanner":
      return <ObdScanner />;
    case "labor-guides":
      return <LaborGuides />;
    case "inspections":
      return <InspectionsPage />;
    case "client-portal":
      return <ClientPortal />;
    case "booking":
      return <BookingPage />;
    default:
      return null;
  }
}
