import type { ReplicaDatabase, modules, paymentMethods } from "./replica";

export const orderStatuses = [
  "Scheduled",
  "In progress",
  "Waiting for parts",
  "Ready for pickup",
  "Completed",
] as const;
export type OrderStatus = string;

export interface Customer {
  operationRequestId?: string;
  latitude?: number;
  longitude?: number;
  updatedAt?: string;
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  tag: "VIP" | "Regular" | "New";
  createdAt: string;
  companyName?: string;
  taxId?: string;
  city?: string;
  state?: string;
  zip?: string;
  source?: string;
  billingName?: string;
  billingAddress?: string;
  labels?: string;
  taxExempt?: boolean;
  discount?: number;
  laborRate?: number;
  partsMarkup?: number;
  paymentTerms?: string;
  credit?: number;
  fleet?: boolean;
}

export interface Vehicle {
  operationRequestId?: string;
  updatedAt?: string;
  doors?: number;
  category?: string;
  transmissionModel?: string;
  fleet?: boolean;
  createdAt?: string;
  id: string;
  customerId: string;
  make: string;
  model: string;
  year: number;
  plate: string;
  vin: string;
  mileage: number;
  notes: string;
  type?: string;
  trim?: string;
  transmission?: string;
  engine?: string;
  drivenWheels?: string;
  odoUnit?: string;
  deferredNotes?: string;
  color?: string;
  unit?: string;
  labels?: string;
}

export interface LineItem {
  description?: string;
  serviceId?: string;
  pricingMode?: "Hourly" | "Fixed";
  hours?: number;
  rate?: number;
  fixedRate?: number;
  taxable?: boolean;
  taxableSource?: "Default" | "Manual";
  manualTaxable?: boolean;
  taxRateSource?: "Document" | "Custom";
  customTaxRate?: number;
  packageId?: string;
  packageInstanceId?: string;
  packageName?: string;
  packagePrice?: number;
  id: string;
  name: string;
  type: "Labor" | "Part";
  quantity: number;
  price: number;
  partId?: string;
  cost?: number;
  declined?: boolean;
  unit?: string;
  taxRate?: number;
}

export interface DocumentOptions {
  discountRule?: import("./document-pricing").DiscountRule;
  invoiceDate?: string;
  orderDate?: string;
  scheduledDate?: string;
  poNumber?: string;
  odoUnit?: import("./odometer").OdometerUnit;
  inspectionIds?: string[];
  updatedAt?: string;
  taxBreakdown?: { id: string; name: string; rate: number; amount: number }[];
  taxRate?: number;
  discount?: number;
  other?: number;
  otherTax?: number;
  disclosureAnswers?: import("./business-rules").DisclosureAnswer[];
  signatureRequired?: boolean;
  signature?: string;
  labels?: string;
  templateId?: string;
  templateSnapshot?: import("./templates").TemplateRecord;
  archived?: boolean;
  odoIn?: number;
  odoOut?: number;
  couponCode?: string;
  policySnapshot?: {
    disclaimer: string;
    estimateDisclaimer: string;
    paymentDetails: string;
  };
  emailSnapshot?: import("./templates").RenderedTemplate;
  sentAt?: string;
  sendRequests?: { id: string; version: number; emailTemplateId: string }[];
  renderedSnapshot?: {
    html: string;
    templateId: string;
    templateVersion: number;
    generatedAt: string;
    documentVersion?: number;
    unresolved: string[];
  };
}

export interface WorkOrder extends DocumentOptions {
  version?: number;
  warranty?: string;
  wipAt?: string;
  completedAt?: string;
  duplicateRequestId?: string;
  tasks?: import("./workflow").JobTask[];
  taskVersion?: number;
  id: string;
  number: string;
  customerId: string;
  vehicleId: string;
  title: string;
  notes: string;
  status: OrderStatus;
  technician: string;
  priority: "Normal" | "High";
  createdAt: string;
  dueAt: string;
  items: LineItem[];
}

export interface Invoice extends DocumentOptions {
  id: string;
  number: string;
  kind: "Invoice" | "Estimate";
  customerId: string;
  vehicleId: string;
  workOrderId?: string;
  appointmentId?: string;
  title: string;
  version?: number;
  statusChangedAt?: string;
  manualStatus?: boolean;
  statusHistory?: {
    id: string;
    from: string;
    to: string;
    date: string;
    actor: string;
  }[];
  status:
    | "Draft"
    | "Open"
    | "Sent"
    | "Approved"
    | "Unpaid"
    | "Not Paid"
    | "Paid"
    | "Past Due"
    | "Overdue"
    | "Warranty"
    | "Special Order"
    | "Refunded"
    | "Written Off"
    | "Written off"
    | "Voided";
  total: number;
  paid: number;
  createdAt: string;
  dueAt: string;
  paidAt?: string;
  items: LineItem[];
  notes?: string;
}

export interface Appointment {
  operationRequestId?: string;
  contactEmail?: string;
  contactPhone?: string;
  id: string;
  customerId: string;
  vehicleId: string;
  service: string;
  date: string;
  time: string;
  duration: number;
  endDate?: string;
  endTime?: string;
  serviceIds?: string[];
  bookingData?: string;
  requestId?: string;
  technician: string;
  status:
    "Unconfirmed" | "Confirmed" | "Checked in" | "Completed" | "Cancelled";
  notes: string;
  workOrderId?: string;
  source?: "Offline" | "Online";
  confirmed?: boolean;
  color?: string;
  reminder?: boolean;
  emailReminder?: boolean;
  smsReminder?: boolean;
}

export interface Part {
  imported?: boolean;
  origin?: "Manual" | "Default" | "Imported";
  source?: string;
  id: string;
  sku: string;
  name: string;
  category: string;
  supplier: string;
  stock: number;
  minimum: number;
  cost: number;
  price: number;
  barcode?: string;
  description?: string;
  unit?: string;
  markup?: number;
  warehouse?: string;
  fitment?: string;
  status?: string;
  notes?: string;
}

export interface Payment {
  depositRequest?: { amount: number; description: string; requestedAt: string };
  version?: number;
  checkNumber?: string;
  cardLast4?: string;
  cardBrand?: string;
  feePolicy?: import("./payment-operations").PaymentFeePolicy;
  editRequests?: string[];
  actionRequests?: string[];
  quickBooksSyncedAt?: string;
  smsSentAt?: string;
  statusCheckedAt?: string;
  receiptId?: string;
  id: string;
  invoiceId: string;
  amount: number;
  method: (typeof paymentMethods)[number];
  createdAt: string;
  notes?: string;
  status?:
    "Received" | "Pending" | "Voided" | "Refunded" | "Partially refunded";
  refundedAmount?: number;
  refunds?: {
    id: string;
    amount: number;
    reason: string;
    createdAt: string;
    requestId: string;
  }[];
  transactionId?: string;
  terminalId?: string;
  provider?: string;
  processingFee?: number;
  chargedAmount?: number;
  settledAmount?: number;
  voidRequestId?: string;
  voidReason?: string;
  requestId?: string;
}

export interface ShopSettings {
  name: string;
  owner: string;
  email: string;
  phone: string;
  address: string;
  laborRate: number;
}

export interface Database {
  storageMode?: "indexeddb" | "localStorage" | "memory";
  version: number;
  today: string;
  customers: Customer[];
  vehicles: Vehicle[];
  workOrders: WorkOrder[];
  invoices: Invoice[];
  appointments: Appointment[];
  parts: Part[];
  payments: Payment[];
  settings: ShopSettings;
  replica: ReplicaDatabase;
}

export type Section =
  (typeof modules)[number]["key"] | "booking" | "client-portal";
export type CreateKind =
  "work-order" | "customer" | "vehicle" | "appointment" | "part" | "estimate";
export type DetailSelection = {
  kind:
    "work-order" | "customer" | "vehicle" | "invoice" | "appointment" | "part";
  id: string;
};
