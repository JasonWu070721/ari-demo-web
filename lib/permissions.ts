export const permissionModules = [
  "Accounting",
  "Appointments",
  "Customers",
  "Estimates",
  "Inspections",
  "Inventory",
  "Invoices",
  "Work orders",
  "Payments",
  "Reminders",
  "Time Tracking",
  "Vehicles",
];
export const permissionActions = ["View", "Edit", "Create", "Delete"];
export const permissionOptions = [
  ...permissionModules.flatMap((module) =>
    permissionActions.map((action) => `${module}.${action}`),
  ),
  "Reports.View",
  "Reports.Create",
  "Diagnosis.Full",
  "Profile.Full",
  "Settings.Full",
  "Settings.Edit",
  "Time Tracking.Self",
  "Time Tracking.All",
];
