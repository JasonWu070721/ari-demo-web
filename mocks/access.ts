import { HttpResponse } from "msw";
import { hasAccess, safetyRole, type DemoSession } from "@/lib/session";
import { preferencePanels } from "@/lib/settings";
import { getDatabase } from "./database";

let actor: DemoSession | null = null;
export function requestActor() {
  return actor;
}
export function readSession(request: Request): DemoSession | null {
  const db = getDatabase();
  const token = request.headers.get("x-demo-session");
  const entry = db.replica.sessions?.find(
    (row) => row.token === token && !row.endedAt,
  );
  const user = db.replica.records.users.find(
    (row) => row.id === entry?.userId && row.active,
  );
  const role = db.replica.records.roles.find((row) => row.id === user?.roleId);
  if (!user || !role) return null;
  if (entry) entry.lastActiveAt = new Date().toISOString();
  return {
    userId: user.id,
    name: String(user.name),
    role: String(role.name),
    employeeId: String(user.employeeId || ""),
    fullAccess: safetyRole(role),
    permissions: Array.isArray(role.permissions) ? role.permissions : [],
  };
}
const modules: Record<string, string> = {
  customers: "Customers",
  vehicles: "Vehicles",
  parts: "Inventory",
  inventory: "Inventory",
  workflow: "Work orders",
  campaigns: "Settings",
  vendors: "Inventory",
  services: "Inventory",
  packages: "Inventory",
  tires: "Inventory",
  assets: "Inventory",
  workOrders: "Work orders",
  "work-orders": "Work orders",
  invoices: "Invoices",
  estimates: "Estimates",
  payments: "Payments",
  "payment-receipts": "Payments",
  pos: "Payments",
  terminals: "Payments",
  accounting: "Accounting",
  inspections: "Inspections",
  "inspection-workspace": "Inspections",
  "inspection-templates": "Inspections",
  appointments: "Appointments",
  reminders: "Reminders",
  timeEntries: "Time Tracking",
  diagnostics: "Diagnosis",
  "vehicle-info": "Diagnosis",
  "labor-guides": "Diagnosis",
  obd: "Diagnosis",
  carmd: "Diagnosis",
  reports: "Reports",
  financing: "Payments",
  dashboard: "Reports",
  chats: "Customers",
  messages: "Customers",
  leads: "Appointments",
  procurement: "Inventory",
  "time-tracking": "Time Tracking",
};
const forbidden = () =>
  HttpResponse.json(
    { message: "Your role does not allow this action." },
    { status: 403 },
  );
export async function authorizeRequest(request: Request) {
  const path = new URL(request.url).pathname.split("/api/v1/")[1] || "";
  actor = readSession(request);
  if (
    path.startsWith("session") ||
    (path === "workspace" && request.method === "GET")
  )
    return;
  const publicPath =
    path.startsWith("client-portal/") ||
    path === "booking" ||
    path === "leads/events" ||
    (path.startsWith("booking/") && request.method === "GET") ||
    /^invoices\/[^/]+\/payments$/.test(path) ||
    path === "templates/render";
  if (request.headers.get("x-demo-public") === "true" && publicPath) {
    if (/^invoices\/[^/]+\/payments$/.test(path)) {
      const body = await request.clone().json();
      if (body.method !== "Online Payment" || body.fullBalance)
        return forbidden();
    }
    if (path === "templates/render") {
      const body = await request.clone().json();
      if (body.draft || !["Invoice", "Inspection"].includes(body.target?.kind))
        return forbidden();
    }
    return;
  }
  if (!actor)
    return HttpResponse.json(
      { message: "Select a user and enter the PIN to continue." },
      { status: 401 },
    );
  if (
    /^invoices\/[^/]+\/(payments|deposit-request)$/.test(path) &&
    request.method === "POST"
  )
    return hasAccess(actor, "Payments", "Create") ? undefined : forbidden();
  if (path.startsWith("document-catalog/") || path.startsWith("crm-assists/"))
    return;
  if (path === "inventory/services/import")
    return hasAccess(actor, "Inventory", "Create") ? undefined : forbidden();
  if (/^trash(?:\/[^/]+)?$/.test(path) && request.method === "DELETE")
    return hasAccess(actor, "Settings", "Edit") ? undefined : forbidden();
  if (
    /^integrations\/QuickBooks\/sync$/.test(path) &&
    request.method === "POST"
  ) {
    const body = await request
      .clone()
      .json()
      .catch(() => ({}));
    if (["customers", "payments"].includes(body.resource))
      return hasAccess(
        actor,
        body.resource === "customers" ? "Customers" : "Payments",
        "Edit",
      )
        ? undefined
        : forbidden();
  }
  if (
    path.startsWith("view-preferences/") ||
    path.startsWith("document-drafts")
  )
    return;
  if (
    path === "reminders" &&
    request.method === "POST" &&
    !hasAccess(actor, "Reminders", "Create")
  )
    return forbidden();
  if (/^reminders\/[^/]+\/actions$/.test(path)) {
    const body = await request.clone().json();
    if (
      body.action === "work-order" &&
      !hasAccess(actor, "Work orders", "Create")
    )
      return forbidden();
  }
  if (path === "notifications/process") return;
  if (path === "activity/comments")
    return hasAccess(actor, "Settings", "Edit") ? undefined : forbidden();
  if (path.startsWith("notifications/")) {
    const row = getDatabase().replica.notifications?.find(
      (row) => row.id === path.split("/")[1],
    );
    const targetModule =
      row?.kind === "Service reminder"
        ? "Reminders"
        : row?.kind === "Review request"
          ? "Settings"
          : "Appointments";
    return hasAccess(
      actor,
      targetModule,
      path.endsWith("/deliver") ? "Edit" : "View",
    )
      ? undefined
      : forbidden();
  }
  if (path.startsWith("time-tracking/")) {
    const self =
      !actor.fullAccess &&
      !actor.permissions.includes("Time Tracking.All") &&
      actor.permissions.includes("Time Tracking.Self");
    if (self) {
      const body =
        request.method === "GET"
          ? {}
          : await request
              .clone()
              .json()
              .catch(() => ({}));
      const employee = getDatabase().replica.records.employees.find(
        (row) => row.id === actor?.employeeId,
      );
      if (String(employee?.name || "") !== actor.name) return forbidden();
      if (request.method === "GET") return;
      const entry = getDatabase().replica.records.timeEntries.find(
        (row) => row.id === path.split("/")[1],
      );
      if (
        path === "time-tracking/clock-in" &&
        body.employeeId === actor.employeeId
      )
        return;
      if (path.endsWith("/clock-out") && entry?.employeeId === actor.employeeId)
        return;
      return forbidden();
    }
    if (
      path === "time-tracking/clock-in" &&
      (hasAccess(actor, "Time Tracking", "Edit") ||
        hasAccess(actor, "Time Tracking", "Create"))
    )
      return;
  }
  if (path === "booking/settings")
    return hasAccess(
      actor,
      "Settings",
      request.method === "GET" ? "View" : "Edit",
    )
      ? undefined
      : forbidden();
  let [resource, id, operation] = path.split("/");
  if (["records", "editor"].includes(resource))
    [resource, id, operation] = path.split("/").slice(1);
  let action =
    request.method === "GET"
      ? "View"
      : request.method === "DELETE"
        ? "Delete"
        : request.method === "PATCH"
          ? "Edit"
          : "Create";
  if (
    (operation && request.method !== "GET") ||
    ["preferences", "settings", "email", "workflow", "account"].includes(
      resource,
    )
  )
    action = "Edit";
  if (resource === "delete-records") {
    const body = await request.clone().json();
    resource = String(body.resource);
    action = "Delete";
  }
  if (resource === "preferences") {
    const body = await request.clone().json();
    const profileKeys = new Set([
      ...preferencePanels.profile.fields.map((field) => field.key),
      "companySignature",
      "disclosure",
      "estimateDisclaimer",
      "paymentDetails",
      "showPaymentDetails",
      "partsMarkupAuto",
      "partsMarkupMode",
      "partsMarkupPercent",
      "partsMarkupMatrix",
      "fixedPartsMarkups",
      "defaultPartsMarkup",
      "laborRates",
      "defaultLaborRate",
      "laborRateFixed",
      "laborProfitMargin",
      "recurringCharges",
      "disclosureFields",
      "requireSignature",
      "paymentTerms",
    ]);
    if (
      Object.keys(body).length &&
      Object.keys(body).every((key) => profileKeys.has(key)) &&
      hasAccess(actor, "Profile", "Full")
    )
      return;
  }
  if (resource === "invoices") {
    const invoice = getDatabase().invoices.find((row) => row.id === id);
    const body =
      request.method === "GET"
        ? {}
        : await request
            .clone()
            .json()
            .catch(() => ({}));
    if (invoice ? invoice.kind === "Estimate" : body.kind === "Estimate")
      resource = "estimates";
    if (operation === "convert" && !hasAccess(actor, "Invoices", "Create"))
      return forbidden();
  }
  if (resource === "templates" && ["render", "assignment"].includes(id)) {
    const body = await request.clone().json();
    const kind = id === "render" ? body.target?.kind : operation;
    const targetId = id === "render" ? body.target?.id : path.split("/")[3];
    const targets: Record<string, string> = {
      Invoice: "Invoices",
      Payment: "Payments",
      WorkOrder: "Work orders",
      Inspection: "Inspections",
      Customer: "Customers",
      Vehicle: "Vehicles",
      Employee: "Settings",
      Reminder: "Reminders",
      Appointment: "Appointments",
    };
    let targetModule = targets[kind] || "Settings";
    if (
      kind === "Invoice" &&
      getDatabase().invoices.find((row) => row.id === targetId)?.kind ===
        "Estimate"
    )
      targetModule = "Estimates";
    if (body.draft && !hasAccess(actor, "Settings", "Full")) return forbidden();
    return hasAccess(actor, targetModule, id === "render" ? "View" : "Edit")
      ? undefined
      : forbidden();
  }
  if (resource === "labor-guides" && ["work-order", "transfer"].includes(id)) {
    const body = await request.clone().json();
    const targetModule =
      body.target === "Estimate" ? "Estimates" : "Work orders";
    if (!hasAccess(actor, targetModule, "Create")) return forbidden();
  }
  if (
    resource === "timeEntries" &&
    !actor.fullAccess &&
    !actor.permissions.includes("Time Tracking.All") &&
    actor.permissions.includes("Time Tracking.Self")
  ) {
    const body =
      request.method === "GET"
        ? {}
        : await request
            .clone()
            .json()
            .catch(() => ({}));
    const entry = getDatabase().replica.records.timeEntries.find(
      (row) => row.id === id,
    );
    const employeeId = body.employeeId || entry?.employeeId;
    const employee = getDatabase().replica.records.employees.find(
      (row) => row.id === actor?.employeeId,
    );
    if (String(employee?.name || "") !== actor.name) return forbidden();
    if (request.method === "GET") return;
    const ownClock = employeeId === actor.employeeId;
    if (
      ownClock &&
      request.method === "POST" &&
      ((operation === "actions" && ["start", "stop"].includes(body.action)) ||
        (!id && body.status === "Running"))
    )
      return;
    return forbidden();
  }
  const accessModule = modules[resource] || "Settings";
  if (accessModule === "Diagnosis") action = "Full";
  if (
    accessModule === "Time Tracking" &&
    actor.permissions.includes("Time Tracking.All")
  )
    return;
  if (!hasAccess(actor, accessModule, action)) return forbidden();
}
