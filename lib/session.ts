import type { DemoRecord } from "./replica";
import type { Section } from "./types";

export interface DemoSession {
  userId: string;
  name: string;
  role: string;
  employeeId: string;
  fullAccess: boolean;
  permissions: string[];
}

export function safetyRole(role?: DemoRecord) {
  return role?.systemRole === "Owner" || role?.systemRole === "Admin";
}

export function hasAccess(
  session: DemoSession | null,
  module: string,
  action = "View",
) {
  if (
    session &&
    module === "Settings" &&
    action === "View" &&
    session.permissions.includes("Settings.Edit")
  )
    return true;
  if (
    session &&
    module === "Reports" &&
    session.permissions.includes("Reports.Export") &&
    ["View", "Create", "Export"].includes(action)
  )
    return true;
  const permissionAction =
    module === "Reports" && action === "Export" ? "Create" : action;
  return Boolean(
    session &&
    (session.fullAccess ||
      session.permissions.includes(`${module}.${permissionAction}`) ||
      session.permissions.includes(`${module}.Full`)),
  );
}

export const sectionModules: Partial<Record<Section, string>> = {
  customers: "Customers",
  vehicles: "Vehicles",
  inventory: "Inventory",
  vendors: "Inventory",
  accounting: "Accounting",
  "work-orders": "Work orders",
  invoices: "Invoices",
  "invoice-list": "Invoices",
  estimates: "Estimates",
  payments: "Payments",
  inspections: "Inspections",
  appointments: "Appointments",
  "service-reminders": "Reminders",
  "time-tracking": "Time Tracking",
  diagnose: "Diagnosis",
  "obd-scanner": "Diagnosis",
  "labor-guides": "Diagnosis",
  reports: "Reports",
  dashboard: "Reports",
  settings: "Settings",
  profile: "Profile",
  financing: "Payments",
  marketing: "Settings",
  reviews: "Settings",
  leads: "Appointments",
  activity: "Settings",
  "portal-chats": "Customers",
  shortcuts: "Settings",
};

export function canVisit(session: DemoSession | null, section: Section) {
  if (
    section === "time-tracking" &&
    (session?.permissions.includes("Time Tracking.Self") ||
      session?.permissions.includes("Time Tracking.All"))
  )
    return true;
  return (
    !sectionModules[section] || hasAccess(session, sectionModules[section]!)
  );
}

let memoryToken = "";
export function sessionToken() {
  try {
    return sessionStorage.getItem("ari-demo-session") || memoryToken;
  } catch {
    return memoryToken;
  }
}
export function setSessionToken(token: string) {
  memoryToken = token;
  try {
    if (token) sessionStorage.setItem("ari-demo-session", token);
    else sessionStorage.removeItem("ari-demo-session");
  } catch {
    /* A temporary browser session remains usable without storage. */
  }
}
