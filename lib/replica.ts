import { permissionOptions } from "./permissions";
import { paymentTerms } from "./business-rules";
import type { TemplateJob, TemplateRevision } from "./templates";

export type RecordValue = string | number | boolean | string[];

export interface DemoRecord {
  id: string;
  createdAt: string;
  [key: string]: RecordValue;
}

export type Reference =
  | "customer"
  | "vehicle"
  | "vendor"
  | "invoice"
  | "employee"
  | "work-order"
  | "part"
  | "service"
  | "role"
  | "inspection-template";
export interface RecordField {
  key: string;
  label: string;
  type?:
    | "text"
    | "email"
    | "tel"
    | "password"
    | "number"
    | "money"
    | "date"
    | "time"
    | "datetime-local"
    | "textarea"
    | "select"
    | "checkbox"
    | "reference"
    | "multi"
    | "image";
  required?: boolean;
  options?: string[];
  reference?: Reference;
  min?: number;
  max?: number;
  multiple?: boolean;
  default?: RecordValue;
  group?: string;
  hidden?: boolean;
  disabled?: boolean;
}

export interface ResourceDefinition {
  title: string;
  singular: string;
  fields: RecordField[];
  columns: string[];
}

const name: RecordField = { key: "name", label: "Name", required: true };
const notes: RecordField = { key: "notes", label: "Notes", type: "textarea" };
const customer: RecordField = {
  key: "customerId",
  label: "Customer",
  type: "reference",
  reference: "customer",
  required: true,
};
const vehicle: RecordField = {
  key: "vehicleId",
  label: "Vehicle",
  type: "reference",
  reference: "vehicle",
  required: true,
};
const vendor: RecordField = {
  key: "vendorId",
  label: "Vendor",
  type: "reference",
  reference: "vendor",
};
const employee: RecordField = {
  key: "employeeId",
  label: "Employee",
  type: "reference",
  reference: "employee",
  required: true,
};
const active: RecordField = {
  key: "active",
  label: "Active",
  type: "checkbox",
  default: true,
};
const money = (key: string, label: string): RecordField => ({
  key,
  label,
  type: "money",
  min: 0,
  default: 0,
});
const status = (options: string[], initial = options[0]): RecordField => ({
  key: "status",
  label: "Status",
  type: "select",
  options,
  default: initial,
});

export const resources = {
  taxes: {
    title: "Taxes",
    singular: "Tax",
    columns: ["name", "rate", "parts", "labor", "active"],
    fields: [
      name,
      {
        key: "rate",
        label: "Tax rate (%)",
        type: "number",
        min: 0,
        default: 5,
        required: true,
      },
      {
        key: "parts",
        label: "Apply to parts",
        type: "checkbox",
        default: true,
      },
      {
        key: "labor",
        label: "Apply to labor",
        type: "checkbox",
        default: true,
      },
      active,
    ],
  },
  terminals: {
    title: "Connected Terminals",
    singular: "Terminal",
    columns: ["name", "provider", "merchantId", "terminalId", "status"],
    fields: [
      name,
      {
        key: "provider",
        label: "Provider",
        type: "select",
        options: ["Square", "360Payments"],
        default: "Square",
      },
      { key: "merchantId", label: "Merchant ID", required: true },
      { key: "terminalId", label: "Terminal ID", required: true },
      status(["Connected", "Disconnected"]),
    ],
  },
  vendors: {
    title: "Vendors",
    singular: "Vendor",
    columns: ["name", "phone", "taxId", "email", "address"],
    fields: [
      name,
      { key: "phone", label: "Phone", type: "tel" },
      { key: "email", label: "Email", type: "email" },
      { key: "taxId", label: "Tax ID" },
      { key: "address", label: "Address" },
      {
        key: "paymentTerms",
        label: "Payment terms",
        type: "select",
        options: ["Due on receipt", "Net 7", "Net 15", "Net 30", "Net 60"],
      },
      notes,
    ],
  },
  accounting: {
    title: "Accounting",
    singular: "Accounting record",
    columns: ["number", "kind", "vendorId", "date", "amount", "status"],
    fields: [
      { key: "number", label: "Document number", required: true },
      { key: "items", label: "Purchase items", type: "textarea", hidden: true },
      {
        key: "employeeId",
        label: "Employee",
        type: "reference",
        reference: "employee",
      },
      {
        key: "kind",
        label: "Type",
        type: "select",
        options: ["Expense", "Purchase", "Purchase order", "Income"],
        default: "Expense",
      },
      vendor,
      {
        key: "category",
        label: "Category",
        type: "select",
        options: ["Parts", "Rent", "Utilities", "Equipment", "Salary", "Other"],
      },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "dueAt", label: "Due date", type: "date" },
      money("amount", "Amount"),
      money("tax", "Tax"),
      status([
        "Draft",
        "Reviewed",
        "Sent",
        "Ordered",
        "Received",
        "Unpaid",
        "Paid",
      ]),
      {
        key: "paymentStatus",
        label: "Payment status",
        type: "select",
        options: ["Unpaid", "Paid"],
        default: "Unpaid",
      },
      { key: "partId", label: "Part", type: "reference", reference: "part" },
      {
        key: "quantity",
        label: "Quantity",
        type: "number",
        min: 0,
        default: 1,
      },
      notes,
    ],
  },
  tires: {
    title: "Tires",
    singular: "Tire",
    columns: ["brand", "name", "size", "seasonality", "stock", "cost", "price"],
    fields: [
      name,
      { key: "brand", label: "Brand", required: true },
      { key: "size", label: "Size", required: true },
      {
        key: "seasonality",
        label: "Seasonality",
        type: "select",
        options: ["All season", "Summer", "Winter"],
      },
      vendor,
      { key: "stock", label: "Stock", type: "number", min: 0, default: 0 },
      money("cost", "Purchase cost"),
      money("price", "Sale price"),
      { key: "warehouse", label: "Warehouse / location" },
      notes,
    ],
  },
  services: {
    title: "Labor",
    singular: "Labor service",
    columns: ["code", "name", "duration", "rate", "price"],
    fields: [
      { ...name, label: "Service name" },
      { key: "image", label: "Service image", type: "image" },
      { key: "code", label: "Code", required: true },
      { key: "description", label: "Description", type: "textarea" },
      {
        key: "duration",
        label: "Duration (hours)",
        type: "number",
        min: 0,
        default: 1,
      },
      {
        key: "pricingMode",
        label: "Pricing type",
        type: "select",
        options: ["Hourly", "Fixed"],
        required: true,
        default: "Hourly",
      },
      money("rate", "Rate per hour"),
      money("price", "Fixed rate"),
      {
        key: "category",
        label: "Category",
        type: "select",
        options: [
          "Maintenance",
          "Brakes",
          "Engine",
          "Electrical",
          "Diagnostics",
        ],
      },
    ],
  },
  packages: {
    title: "Canned Jobs",
    singular: "Canned job",
    columns: ["name", "description", "price"],
    fields: [
      name,
      { key: "description", label: "Description", type: "textarea" },
      { key: "partIds", label: "Parts", type: "multi", reference: "part" },
      {
        key: "serviceIds",
        label: "Labor",
        type: "multi",
        reference: "service",
      },
      money("price", "Package price"),
      notes,
    ],
  },
  assets: {
    title: "Business Assets",
    singular: "Business asset",
    columns: ["name", "quantity", "value", "condition", "active"],
    fields: [
      name,
      { key: "description", label: "Description", type: "textarea" },
      {
        key: "quantity",
        label: "Quantity",
        type: "number",
        min: 0,
        default: 1,
      },
      money("value", "Item value"),
      {
        key: "condition",
        label: "Condition",
        type: "select",
        options: ["New", "Good", "Fair", "Needs repair"],
      },
      active,
      notes,
    ],
  },
  inspections: {
    title: "Inspections",
    singular: "Inspection",
    columns: ["number", "date", "customerId", "vehicleId", "status"],
    fields: [
      { key: "number", label: "Inspection number", required: true },
      customer,
      vehicle,
      { key: "date", label: "Date", type: "date", required: true },
      { key: "technician", label: "Technician" },
      {
        key: "templateId",
        label: "Inspection template",
        type: "reference",
        reference: "inspection-template",
      },
      status(["Draft", "In progress", "Completed", "Sent"]),
      ...[
        "Brakes",
        "Tires",
        "Engine",
        "Battery",
        "Lights",
        "Fluids",
        "Steering",
        "Exhaust",
      ].map((label): RecordField => ({
        key: label.toLowerCase(),
        label,
        type: "select",
        options: ["Not checked", "Good", "Attention", "Urgent"],
        default: "Not checked",
        group: "Inspection checklist",
      })),
      {
        key: "damage",
        label: "Damage report",
        type: "textarea",
        group: "Inspection checklist",
      },
      {
        key: "photos",
        label: "Photo notes",
        type: "textarea",
        group: "Inspection checklist",
      },
      { key: "photo1", label: "Inspection photo 1", type: "image" },
      { key: "photo2", label: "Inspection photo 2", type: "image" },
      notes,
    ],
  },
  inspectionTemplates: {
    title: "Inspection templates",
    singular: "Inspection template",
    columns: ["name", "description", "active"],
    fields: [
      name,
      { key: "description", label: "Description", type: "textarea" },
      {
        key: "sections",
        label: "Checklist sections",
        type: "textarea",
        required: true,
      },
      active,
    ],
  },
  reminders: {
    title: "Service Reminders",
    singular: "Service reminder",
    columns: ["name", "timeLeft", "customerId", "vehicleId", "dueAt", "status"],
    fields: [
      {
        key: "workOrderId",
        label: "Work order",
        reference: "work-order",
        type: "reference",
        hidden: true,
      },
      name,
      customer,
      vehicle,
      { key: "dueAt", label: "Due date", type: "date", required: true },
      {
        key: "dueMileage",
        label: "Due odometer",
        type: "number",
        min: 0,
        default: 0,
      },
      { key: "serviceDate", label: "Service date", type: "date" },
      {
        key: "serviceOdometer",
        label: "Current odometer",
        type: "number",
        min: 0,
      },
      {
        key: "recurrenceMonths",
        label: "Repeat every (months)",
        type: "number",
        min: 0,
        max: 120,
        default: 6,
      },
      {
        key: "recurrenceOdo",
        label: "Odometer interval",
        type: "number",
        min: 0,
        default: 5000,
      },
      {
        key: "notificationDays",
        label: "Notification lead time (days)",
        type: "number",
        min: 0,
        max: 90,
        default: 7,
      },
      {
        key: "unit",
        label: "Odometer unit",
        type: "select",
        options: ["km", "Miles", "Hours"],
        default: "km",
      },
      status(["Scheduled", "Sent", "Completed", "Overdue"]),
      {
        key: "email",
        label: "Email reminder",
        type: "checkbox",
        default: true,
      },
      { key: "sms", label: "SMS reminder", type: "checkbox" },
      notes,
    ],
  },
  timeEntries: {
    title: "Time Tracking",
    singular: "Time entry",
    columns: [
      "employeeId",
      "activity",
      "workOrderId",
      "startedAt",
      "hours",
      "status",
    ],
    fields: [
      { key: "invoiceId", label: "Invoice", hidden: true },
      { key: "laborItemId", label: "Current Service", hidden: true },
      { key: "customActivityId", label: "Custom activity", hidden: true },
      employee,
      { key: "activity", label: "Activity", required: true },
      {
        key: "workOrderId",
        label: "Work order",
        type: "reference",
        reference: "work-order",
      },
      {
        key: "startedAt",
        label: "Start time",
        type: "datetime-local",
        required: true,
      },
      { key: "endedAt", label: "End time", type: "datetime-local" },
      { key: "hours", label: "Hours", type: "number", min: 0, default: 0 },
      status(["Stopped", "Running"]),
      notes,
    ],
  },
  financing: {
    title: "Financing",
    singular: "Financing application",
    columns: [
      "customerId",
      "amount",
      "minimum",
      "maximum",
      "status",
      "createdAt",
    ],
    fields: [
      customer,
      money("amount", "Requested amount"),
      money("minimum", "Minimum amount"),
      money("maximum", "Maximum amount"),
      status(["Draft", "Pending", "Approved", "Declined"]),
      {
        key: "transactionsEnabled",
        label: "Transactions enabled",
        type: "checkbox",
      },
      notes,
    ],
  },
  campaigns: {
    title: "Marketing",
    singular: "Campaign",
    columns: ["name", "type", "status", "contacts", "sent", "sentAt"],
    fields: [
      name,
      {
        key: "type",
        label: "Type",
        type: "select",
        options: ["Email", "SMS"],
        default: "Email",
      },
      {
        key: "audience",
        label: "Audience",
        type: "select",
        options: ["All customers", "VIP", "New", "Regular"],
        default: "All customers",
      },
      { key: "subject", label: "Subject", required: true },
      { key: "message", label: "Message", type: "textarea", required: true },
      status(["Draft", "Scheduled", "Sent"]),
      {
        key: "contacts",
        label: "Contacts",
        type: "number",
        default: 0,
        hidden: true,
      },
      { key: "sent", label: "Sent", type: "number", default: 0, hidden: true },
      { key: "sentAt", label: "Date sent", hidden: true },
    ],
  },
  reviews: {
    title: "Reviews",
    singular: "Review",
    columns: [
      "date",
      "customerId",
      "invoiceId",
      "rating",
      "comment",
      "technician",
    ],
    fields: [
      customer,
      {
        key: "invoiceId",
        label: "Invoice",
        type: "reference",
        reference: "invoice",
      },
      { key: "date", label: "Date", type: "date", required: true },
      {
        key: "rating",
        label: "Rating",
        type: "select",
        options: ["1", "2", "3", "4", "5"],
        default: "5",
      },
      { key: "comment", label: "Comment", type: "textarea", required: true },
      { key: "technician", label: "Technician" },
      { key: "reply", label: "Reply", type: "textarea" },
      {
        key: "public",
        label: "Public review",
        type: "checkbox",
        default: true,
      },
    ],
  },
  leads: {
    title: "Leads",
    singular: "Lead",
    columns: ["name", "phone", "appointmentAt", "source", "status", "notes"],
    fields: [
      name,
      { key: "phone", label: "Phone", type: "tel", required: true },
      { key: "email", label: "Email", type: "email" },
      { key: "vehicle", label: "Vehicle" },
      {
        key: "appointmentAt",
        label: "Appointment date",
        type: "datetime-local",
      },
      {
        key: "source",
        label: "Source",
        type: "select",
        options: [
          "Online booking",
          "ARI Shops",
          "Phone",
          "Walk-in",
          "Referral",
        ],
        default: "Online booking",
      },
      status(["New", "Contacted", "Converted", "Closed"]),
      notes,
    ],
  },
  chats: {
    title: "Portal Chats",
    singular: "Conversation",
    columns: ["customerId", "subject", "status", "createdAt"],
    fields: [
      customer,
      { key: "subject", label: "Subject", required: true },
      status(["Open", "Closed"]),
    ],
  },
  messages: {
    title: "Messages",
    singular: "Message",
    columns: ["sender", "message", "createdAt"],
    fields: [
      { key: "chatId", label: "Conversation", required: true },
      {
        key: "sender",
        label: "Sender",
        type: "select",
        options: ["Shop", "Customer"],
        default: "Shop",
      },
      { key: "message", label: "Message", type: "textarea", required: true },
    ],
  },
  employees: {
    title: "Employees",
    singular: "Employee",
    columns: ["name", "phone", "jobTitle", "hourlyRate", "salary", "active"],
    fields: [
      name,
      { key: "phone", label: "Phone", type: "tel" },
      { key: "email", label: "Email", type: "email" },
      {
        key: "jobTitle",
        label: "Job title",
        type: "select",
        options: [
          "Technician",
          "Mechanic",
          "Driver",
          "Electrician",
          "AC Technician",
          "AC Mechanic",
          "Technical Engineer",
          "Mechanical Engineer",
          "Car Wash",
          "Alignment Specialist",
          "Dentor",
          "Painter",
          "Welder",
          "Manager",
          "Receptionist",
          "Accountant",
          "Workshop Supervisor",
          "Owner",
          "All Rounder",
          "Service advisor",
        ],
      },
      { key: "startDate", label: "Start date", type: "date" },
      { key: "taxNumber", label: "Tax number" },
      { key: "insuranceNumber", label: "Insurance number" },
      money("hourlyRate", "Hourly rate"),
      money("salary", "Monthly salary"),
      active,
      notes,
    ],
  },
  users: {
    title: "Users",
    singular: "User",
    columns: ["name", "username", "email", "roleId", "active"],
    fields: [
      name,
      { key: "username", label: "Username", required: true },
      { key: "email", label: "Email", type: "email", required: true },
      {
        key: "roleId",
        label: "Role",
        type: "reference",
        reference: "role",
        required: true,
      },
      {
        key: "employeeId",
        label: "Employee",
        type: "reference",
        reference: "employee",
      },
      { key: "pin", label: "PIN / passcode", type: "password", required: true },
      active,
    ],
  },
  roles: {
    title: "Roles",
    singular: "Role",
    columns: ["name", "description", "permissions"],
    fields: [
      name,
      { key: "description", label: "Description", type: "textarea" },
      {
        key: "permissions",
        label: "Permissions",
        type: "multi",
        options: permissionOptions,
      },
    ],
  },
  activity: {
    title: "Activity",
    singular: "Activity record",
    columns: ["user", "role", "action", "resource", "createdAt"],
    fields: [
      { key: "user", label: "User" },
      { key: "role", label: "Role" },
      { key: "action", label: "Activity" },
      { key: "resource", label: "Module" },
      { key: "status", label: "Status" },
    ],
  },
  notes: {
    title: "Quick Notes",
    singular: "Note",
    columns: ["name", "category", "content", "createdAt"],
    fields: [
      name,
      {
        key: "color",
        label: "Color",
        type: "select",
        options: ["Green", "Blue", "Amber", "Red", "Purple"],
        default: "Green",
      },
      {
        key: "category",
        label: "Category",
        type: "select",
        options: ["General", "Shop", "Customer", "Vehicle"],
        default: "General",
      },
      { key: "content", label: "Content", type: "textarea", required: true },
    ],
  },
  coupons: {
    title: "Discount coupons",
    singular: "Coupon",
    columns: ["name", "code", "type", "value", "expiresAt", "active"],
    fields: [
      name,
      { key: "code", label: "Code", required: true },
      {
        key: "type",
        label: "Type",
        type: "select",
        options: ["Percentage", "Fixed amount"],
        default: "Percentage",
      },
      money("value", "Value"),
      {
        key: "maxUsage",
        label: "Maximum usage (0 for unlimited)",
        type: "number",
        min: 0,
        default: 0,
      },
      { key: "used", label: "Used count", type: "number", min: 0, default: 0 },
      { key: "expiresAt", label: "Expiry date", type: "date" },
      active,
    ],
  },
  labels: {
    title: "Labels",
    singular: "Label",
    columns: ["name", "color", "description"],
    fields: [
      name,
      {
        key: "category",
        label: "Category",
        type: "select",
        options: ["All", "Work orders", "Customers", "Vehicles", "Purchases"],
        default: "All",
      },
      {
        key: "color",
        label: "Color",
        type: "select",
        options: ["Green", "Blue", "Amber", "Red", "Purple"],
      },
      { key: "description", label: "Description" },
    ],
  },
  templates: {
    title: "Custom templates",
    singular: "Document template",
    columns: ["name", "type", "style", "font"],
    fields: [
      name,
      {
        key: "channel",
        label: "Template category",
        type: "select",
        options: ["Document", "Email"],
        default: "Document",
      },
      {
        key: "type",
        label: "Document type",
        type: "select",
        options: [
          "Invoice",
          "Estimate",
          "Job Card",
          "Gate Pass",
          "Statement",
          "Vehicle History",
          "Payslip",
          "Job Completed",
          "Inspection",
          "Service Reminder",
          "Appointment Confirmation",
          "Client Portal",
          "Discount Coupons",
        ],
      },
      {
        key: "style",
        label: "Template",
        type: "select",
        options: [
          "Default",
          "Classic",
          "Italic",
          "Plain",
          "Heavy Top",
          "Ballance",
          "Lined",
          "Sectioned",
          "Modern",
        ],
      },
      {
        key: "font",
        label: "Font",
        type: "select",
        options: [
          "Geist",
          "Arial",
          "Georgia",
          "Courier New",
          "Times New Roman",
        ],
      },
      {
        key: "body",
        label: "Template content",
        type: "textarea",
        required: true,
      },
    ],
  },
  diagnostics: {
    title: "Diagnose",
    singular: "Diagnostic report",
    columns: ["vehicleId", "code", "description", "severity", "createdAt"],
    fields: [
      vehicle,
      { key: "code", label: "DTC code", required: true },
      { key: "description", label: "Description", type: "textarea" },
      {
        key: "severity",
        label: "Severity",
        type: "select",
        options: ["Information", "Attention", "Urgent"],
      },
      { key: "recommendation", label: "Recommendation", type: "textarea" },
    ],
  },
} satisfies Record<string, ResourceDefinition>;

export type ResourceKey = keyof typeof resources;
export type Preferences = Record<string, RecordValue>;
export interface TrashEntry {
  id: string;
  resource: string;
  record: Record<string, unknown>;
  deletedAt: string;
}
export interface ReplicaDatabase {
  customerCredits?: import("./customer-credit").CustomerCreditEntry[];
  paymentReceipts?: import("./payment-receipts").PaymentReceipt[];
  documentRecoveryRequests?: {
    requestId: string;
    userId: string;
    sourceId: string;
    action: string;
    draftId: string;
  }[];
  documentDrafts?: import("./document-drafts").DocumentDraft[];
  leadEvents?: import("./leads").LeadEvent[];
  notifications?: import("./notifications").DemoNotification[];
  inventoryCosts?: import("./inventory-costs").InventoryCosts;
  booking?: import("./booking").BookingConfiguration;
  procurementRequests?: { id: string; recordIds: string[] }[];
  invoiceTimeAssignments?: {
    invoiceId: string;
    laborItemId: string;
    employeeId: string;
    version: number;
  }[];
  customTimeActivities?: {
    id: string;
    name: string;
    description: string;
    employeeId: string;
    version?: number;
    requestId?: string;
  }[];
  estimateConversions?: {
    id: string;
    number: string;
    createdAt: string;
    convertedAt: string;
    invoiceId: string;
  }[];
  jobRequests?: {
    id: string;
    orderId: string;
    action: string;
    resultId: string;
  }[];
  jobDetails?: Record<string, import("./job-cards").JobDetails>;
  viewPreferences?: Record<string, Record<string, string[]>>;
  inventory?: import("./stock").InventoryState;
  workflow?: import("./workflow").WorkflowState;
  marketing?: import("./campaigns").MarketingState;
  merchant?: {
    status: string;
    merchantId: string;
    minimum: number;
    maximum: number;
    transactionsEnabled: boolean;
    version: number;
    startedAt: string;
    updatedAt: string;
  };
  schemaVersion: number;
  records: Record<ResourceKey, DemoRecord[]>;
  preferences: Preferences;
  trash: TrashEntry[];
  templateHistory?: TemplateRevision[];
  templateBackups?: Record<string, import("./templates").TemplateRecord>;
  templateJobs?: TemplateJob[];
  sessions?: import("./activity").DemoUserSession[];
}

export const modules = [
  { key: "home", title: "Home", group: "All", icon: "Home", href: "/" },
  {
    key: "customers",
    title: "Clients",
    group: "Work",
    icon: "Users",
    href: "/customers/",
  },
  {
    key: "vehicles",
    title: "Vehicles",
    group: "Work",
    icon: "CarFront",
    href: "/vehicles/",
  },
  {
    key: "inventory",
    title: "Inventory",
    group: "Work",
    icon: "Package",
    href: "/inventory/",
  },
  {
    key: "vendors",
    title: "Vendors",
    group: "Work",
    icon: "Truck",
    href: "/vendors/",
  },
  {
    key: "work-orders",
    title: "Job Cards",
    group: "Work",
    icon: "Wrench",
    href: "/work-orders/",
  },
  {
    key: "inspections",
    title: "Inspections",
    group: "Work",
    icon: "ClipboardCheck",
    href: "/inspections/",
  },
  {
    key: "appointments",
    title: "Appointments",
    group: "Work",
    icon: "CalendarDays",
    href: "/appointments/",
  },
  {
    key: "service-reminders",
    title: "Service Reminders",
    group: "Work",
    icon: "BellRing",
    href: "/service-reminders/",
  },
  {
    key: "obd-scanner",
    title: "OBD Scanner",
    group: "Work",
    icon: "Cable",
    href: "/obd-scanner/",
  },
  {
    key: "diagnose",
    title: "Diagnose",
    group: "Work",
    icon: "ScanLine",
    href: "/diagnose/",
  },
  {
    key: "labor-guides",
    title: "Labor Guides",
    group: "Work",
    icon: "BookOpen",
    href: "/labor-guides/",
  },
  {
    key: "accounting",
    title: "Accounting",
    group: "Track",
    icon: "Calculator",
    href: "/accounting/",
  },
  {
    key: "invoices",
    title: "Inv & Est",
    group: "Track",
    icon: "Files",
    href: "/invoices/",
  },
  {
    key: "invoice-list",
    title: "Invoices",
    group: "Track",
    icon: "FileText",
    href: "/invoice-list/",
  },
  {
    key: "estimates",
    title: "Estimates",
    group: "Track",
    icon: "FileText",
    href: "/estimates/",
  },
  {
    key: "payments",
    title: "Payments",
    group: "Track",
    icon: "CreditCard",
    href: "/payments/",
  },
  {
    key: "time-tracking",
    title: "Time Tracking",
    group: "Track",
    icon: "Timer",
    href: "/time-tracking/",
  },
  {
    key: "financing",
    title: "Financing",
    group: "Track",
    icon: "Wallet",
    href: "/financing/",
  },
  {
    key: "marketing",
    title: "Marketing",
    group: "Report",
    icon: "Megaphone",
    href: "/marketing/",
  },
  {
    key: "reviews",
    title: "Reviews",
    group: "Report",
    icon: "Star",
    href: "/reviews/",
  },
  {
    key: "leads",
    title: "Leads",
    group: "Report",
    icon: "Contact",
    href: "/leads/",
  },
  {
    key: "dashboard",
    title: "Dashboard",
    group: "Report",
    icon: "ChartNoAxesCombined",
    href: "/dashboard/",
  },
  {
    key: "reports",
    title: "Reports",
    group: "Report",
    icon: "ChartColumn",
    href: "/reports/",
  },
  {
    key: "activity",
    title: "Activity",
    group: "Report",
    icon: "History",
    href: "/activity/",
  },
  {
    key: "portal-chats",
    title: "Portal Chats",
    group: "Report",
    icon: "MessagesSquare",
    href: "/portal-chats/",
  },
  {
    key: "settings",
    title: "Settings",
    group: "Settings",
    icon: "Settings",
    href: "/settings/",
  },
  {
    key: "profile",
    title: "Profile",
    group: "Settings",
    icon: "UserRound",
    href: "/profile/",
  },
  {
    key: "shortcuts",
    title: "Shortcuts Settings",
    group: "Settings",
    icon: "PanelLeft",
    href: "/shortcuts/",
  },
  {
    key: "pro-tips",
    title: "Pro Tips",
    group: "Settings",
    icon: "Lightbulb",
    href: "/pro-tips/",
  },
] as const;

export const coreFields: Record<
  "customers" | "vehicles" | "parts",
  RecordField[]
> = {
  customers: [
    name,
    { key: "phone", label: "Phone", type: "tel", required: true },
    { key: "email", label: "Email", type: "email", multiple: true },
    { key: "companyName", label: "Company name" },
    { key: "fleet", label: "Fleet customer", type: "checkbox" },
    { key: "taxId", label: "Tax ID" },
    { key: "address", label: "Street address" },
    { key: "city", label: "City" },
    { key: "state", label: "State / county" },
    { key: "zip", label: "ZIP / postal code" },
    { key: "latitude", label: "Latitude", type: "number", min: -90, max: 90 },
    {
      key: "longitude",
      label: "Longitude",
      type: "number",
      min: -180,
      max: 180,
    },
    { key: "source", label: "Source" },
    { key: "billingName", label: "Billing name" },
    { key: "billingAddress", label: "Billing address" },
    {
      key: "tag",
      label: "Customer type",
      type: "select",
      options: ["New", "Regular", "VIP"],
      default: "New",
    },
    { key: "labels", label: "Labels" },
    {
      key: "taxExempt",
      label: "Tax exempt",
      type: "checkbox",
      group: "Pricing & tax",
    },
    {
      key: "discount",
      label: "Default discount (%)",
      type: "number",
      min: 0,
      max: 100,
      default: 0,
    },
    money("laborRate", "Labor rate override"),
    {
      key: "partsMarkup",
      label: "Parts markup override (%)",
      type: "number",
      min: 0,
      default: 0,
    },
    {
      key: "paymentTerms",
      label: "Payment terms",
      type: "select",
      options: paymentTerms,
    },
    money("credit", "Account credit"),
    notes,
  ],
  vehicles: [
    { ...customer },
    {
      key: "type",
      label: "Vehicle type",
      type: "select",
      options: ["Passenger", "Truck", "Motorcycle", "Trailer", "Other"],
      default: "Passenger",
    },
    { key: "vin", label: "VIN / serial number" },
    { key: "plate", label: "License plate", required: true },
    {
      key: "year",
      label: "Year",
      type: "number",
      min: 1900,
      required: true,
      default: 2021,
    },
    { key: "make", label: "Make", required: true },
    { key: "model", label: "Model", required: true },
    { key: "trim", label: "Trim" },
    {
      key: "transmission",
      label: "Transmission",
      type: "select",
      options: ["Automatic", "Manual", "CVT", "DCT"],
    },
    {
      key: "drivenWheels",
      label: "Driven wheels",
      type: "select",
      options: ["FWD", "RWD", "AWD", "4WD"],
    },
    { key: "engine", label: "Engine" },
    { key: "mileage", label: "Odometer", type: "number", min: 0, default: 0 },
    {
      key: "odoUnit",
      label: "Odometer unit",
      type: "select",
      options: ["km", "Miles", "Hours"],
      default: "km",
    },
    { key: "color", label: "Color" },
    { key: "unit", label: "Unit number" },
    { key: "deferredNotes", label: "Deferred work", type: "textarea" },
    { key: "labels", label: "Labels" },
    { key: "doors", label: "Doors", type: "number", min: 0 },
    { key: "category", label: "Category" },
    { key: "transmissionModel", label: "Trans Model" },
    { key: "fleet", label: "Fleet vehicle", type: "checkbox" },
    notes,
  ],
  parts: [
    { ...name, label: "Part name" },
    { key: "sku", label: "Item number", required: true },
    { key: "barcode", label: "Barcode" },
    { key: "category", label: "Category", required: true },
    { key: "description", label: "Description", type: "textarea" },
    { key: "stock", label: "Stock", type: "number", min: 0, default: 0 },
    { key: "unit", label: "Unit", default: "pcs" },
    money("cost", "Purchase cost"),
    money("price", "Sale price"),
    money("markup", "Markup (%)"),
    {
      key: "minimum",
      label: "Minimum critical quantity",
      type: "number",
      min: 0,
      default: 0,
    },
    { key: "supplier", label: "Supplier" },
    { key: "warehouse", label: "Warehouse / location" },
    { key: "fitment", label: "Suitable vehicles" },
    status(["In stock", "Need to order", "Ordered", "Out of stock", "Other"]),
    notes,
  ],
};

export const paymentMethods = [
  "Online Payment",
  "Cash",
  "Check",
  "Credit card",
  "Card",
  "PayPal",
  "Bank transfer",
  "Wire Transfer",
  "Consumer Financing",
  "Other",
  "Deposit",
  "Tip",
  "Phone Transfer",
  "Account Credit",
] as const;

export const appointmentFields: RecordField[] = [
  {
    key: "workOrderId",
    label: "Work order",
    type: "reference",
    reference: "work-order",
    hidden: true,
  },
  customer,
  vehicle,
  { key: "service", label: "Service", required: true },
  { key: "date", label: "Date", type: "date", required: true },
  { key: "endDate", label: "End date (multi-day)", type: "date" },
  {
    key: "time",
    label: "Time",
    type: "time",
    required: true,
    default: "09:00",
  },
  {
    key: "duration",
    label: "Duration (minutes)",
    type: "number",
    min: 15,
    default: 60,
    required: true,
  },
  { key: "technician", label: "Technician" },
  status(["Unconfirmed", "Confirmed", "Checked in", "Completed", "Cancelled"]),
  {
    key: "source",
    label: "Source",
    type: "select",
    options: ["Offline", "Online"],
    default: "Offline",
  },
  {
    key: "confirmed",
    label: "Appointment confirmed",
    type: "checkbox",
    default: true,
  },
  { key: "reminder", label: "Automatic email reminder", type: "checkbox" },
  {
    key: "color",
    label: "Color",
    type: "select",
    options: ["Green", "Blue", "Amber", "Purple"],
    default: "Green",
  },
  notes,
];
