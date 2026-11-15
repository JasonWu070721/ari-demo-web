import { stickerPresets } from "./sticker-presets";
import { paymentTerms } from "./business-rules";
import type { RecordField } from "./replica";

export const preferencePanels: Record<
  string,
  { title: string; fields: RecordField[] }
> = {
  onlinePayments: {
    title: "Online Payment Processing Fees",
    fields: [
      {
        key: "onlineFeePaidByClient",
        label: "Fee paid by client",
        type: "checkbox",
      },
      { key: "onlineFeeLabel", label: "Fee label", required: true },
      {
        key: "onlineFeeType",
        label: "Fee type",
        type: "select",
        options: ["Percent", "Fixed"],
      },
      { key: "onlineFeeValue", label: "Fee value", type: "number", min: 0 },
    ],
  },
  preferences: {
    title: "Preferences",
    fields: [
      {
        key: "currency",
        label: "Currency",
        type: "select",
        options: ["TWD", "USD", "CAD", "GBP", "EUR", "AUD"],
      },
      {
        key: "dateFormat",
        label: "Date format",
        type: "select",
        options: [
          "dd-MMM-yyyy",
          "MMM-dd-yyyy",
          "yyyy-MMM-dd",
          "dd-MM-yyyy",
          "MM-dd-yyyy",
          "yyyy-MM-dd",
          "yyyy-dd-MM",
          "dd-MM-yy",
          "MM-dd-yy",
          "YYYY-MM-DD",
          "MM/DD/YYYY",
          "DD/MM/YYYY",
        ],
      },
      {
        key: "odoUnit",
        label: "Odometer unit",
        type: "select",
        options: ["km", "Miles", "Hours"],
      },
      { key: "taxRate", label: "Default tax rate (%)", type: "number", min: 0 },
    ],
  },
  invoice: {
    title: "Invoice settings",
    fields: [
      { key: "invoicePrefix", label: "Invoice prefix", required: true },
      { key: "estimatePrefix", label: "Estimate prefix", required: true },
      {
        key: "nextInvoiceNumber",
        label: "Next invoice number",
        type: "number",
        min: 1,
      },
      {
        key: "paymentTerms",
        label: "Payment terms",
        type: "select",
        options: paymentTerms,
      },
      {
        key: "showSignature",
        label: "Show customer signature",
        type: "checkbox",
      },
      { key: "showProfit", label: "Show profit", type: "checkbox" },
      {
        key: "showVehicle",
        label: "Show vehicle information",
        type: "checkbox",
      },
      { key: "showTax", label: "Show tax", type: "checkbox" },
      { key: "invoiceFooter", label: "Invoice footer", type: "textarea" },
      { key: "disclosure", label: "Shop disclosure", type: "textarea" },
    ],
  },
  booking: {
    title: "Online booking",
    fields: [
      {
        key: "bookingEnabled",
        label: "Enable online booking",
        type: "checkbox",
      },
      { key: "bookingHeadline", label: "Headline", required: true },
      { key: "bookingSubtitle", label: "Subtitle", type: "textarea" },
      { key: "bookingPrimaryColor", label: "Brand color" },
      { key: "bookingLogoSize", label: "Logo size", type: "number", min: 20 },
      { key: "bookingPhone", label: "Show phone", type: "checkbox" },
      { key: "bookingEmail", label: "Show email", type: "checkbox" },
    ],
  },
  calendar: {
    title: "Calendar Settings",
    fields: [
      { key: "workingFrom", label: "Working hours from", required: true },
      { key: "workingTo", label: "Working hours to", required: true },
      { key: "lunchFrom", label: "Lunch break from" },
      { key: "lunchTo", label: "Lunch break to" },
      { key: "saturday", label: "Open Saturday", type: "checkbox" },
      { key: "sunday", label: "Open Sunday", type: "checkbox" },
      {
        key: "maxAppointments",
        label: "Maximum appointments per slot",
        type: "number",
        min: 1,
      },
      {
        key: "slotMinutes",
        label: "Slot duration (minutes)",
        type: "number",
        min: 15,
      },
      {
        key: "advanceHours",
        label: "Advance notice (hours)",
        type: "number",
        min: 0,
      },
      {
        key: "daysOff",
        label: "Days off (YYYY-MM-DD, one per line)",
        type: "textarea",
      },
    ],
  },
  bookingForm: {
    title: "Booking Form",
    fields: [
      { key: "bookingRequiredPhone", label: "Require phone", type: "checkbox" },
      {
        key: "bookingRequiredVehicle",
        label: "Require vehicle",
        type: "checkbox",
      },
      {
        key: "bookingCustomFields",
        label: "Custom field labels",
        type: "textarea",
      },
    ],
  },
  confirmations: {
    title: "Appointment Confirmations",
    fields: [
      {
        key: "bookingAutoConfirm",
        label: "Auto-confirm online appointments",
        type: "checkbox",
      },
      {
        key: "emailReminders",
        label: "Automatic email reminder",
        type: "checkbox",
      },
      {
        key: "smsReminders",
        label: "Automatic SMS reminder",
        type: "checkbox",
      },
    ],
  },
  reminders: {
    title: "Reminder settings",
    fields: [
      {
        key: "stickerPreset",
        label: "Sticker size",
        type: "select",
        options: [...stickerPresets.map((row) => row.name), "Custom"],
        default: "Custom",
      },
      {
        key: "stickerShowQr",
        label: "Show reminder QR code",
        type: "checkbox",
        default: true,
      },
      {
        key: "stickerShowLogo",
        label: "Show logo",
        type: "checkbox",
        default: true,
      },
      {
        key: "stickerLogoSize",
        label: "Sticker logo size (mm)",
        type: "number",
        min: 5,
        default: 15,
      },
      { key: "stickerTitle", label: "Sticker title", default: "下次保養提醒" },
      {
        key: "stickerWidth",
        label: "Sticker width (mm)",
        type: "number",
        min: 15,
        default: 70,
      },
      {
        key: "stickerHeight",
        label: "Sticker height (mm)",
        type: "number",
        min: 15,
        default: 50,
      },
      {
        key: "stickerShowDate",
        label: "Show due date",
        type: "checkbox",
        default: true,
      },
      {
        key: "stickerShowMileage",
        label: "Show due odometer",
        type: "checkbox",
        default: true,
      },
      {
        key: "stickerShowPhone",
        label: "Show phone",
        type: "checkbox",
        default: true,
      },
      { key: "emailReminders", label: "Email reminder", type: "checkbox" },
      { key: "smsReminders", label: "SMS reminder", type: "checkbox" },
      { key: "reminderSubject", label: "Subject", default: "車輛保養提醒" },
      {
        key: "reminderMessage",
        label: "Message",
        type: "textarea",
        default: "您好，您的愛車即將到達保養里程，歡迎與我們預約。",
      },
    ],
  },
  reviews: {
    title: "Review settings",
    fields: [
      {
        key: "reviewShowInvoice",
        label: "Show review banner on invoices",
        type: "checkbox",
      },
      {
        key: "reviewShowEstimate",
        label: "Show review banner on estimates",
        type: "checkbox",
      },
      {
        key: "reviewShowInspection",
        label: "Show review banner on inspections",
        type: "checkbox",
      },

      {
        key: "reviewRequests",
        label: "Automatically request reviews",
        type: "checkbox",
      },
      { key: "publicReviews", label: "Show public reviews", type: "checkbox" },
      { key: "reviewHeadline", label: "Headline", default: "分享您的維修體驗" },
      {
        key: "reviewMessage",
        label: "Message",
        type: "textarea",
        default: "感謝您選擇我們，歡迎留下您的意見。",
      },
    ],
  },
  listing: {
    title: "Public listing",
    fields: [
      {
        key: "publicListing",
        label: "Show shop in public directory",
        type: "checkbox",
      },
      { key: "profileNotes", label: "Shop description", type: "textarea" },
      { key: "website", label: "Website" },
    ],
  },
  profile: {
    title: "My profile",
    fields: [
      {
        key: "businessType",
        label: "Business type",
        type: "select",
        options: ["Auto repair", "Mobile mechanic", "Tire shop", "Body shop"],
      },
      { key: "taxId", label: "Tax ID" },
      { key: "website", label: "Website" },
      { key: "profileNotes", label: "Shop description", type: "textarea" },
      { key: "disclosure", label: "Shop disclosure", type: "textarea" },
    ],
  },
  email: {
    title: "Email Setup",
    fields: [
      { key: "smtpHost", label: "SMTP host", required: true },
      { key: "smtpPort", label: "SMTP port", type: "number", min: 1 },
      {
        key: "smtpEmail",
        label: "Sender email",
        type: "email",
        required: true,
      },
    ],
  },
};

export const settingsNavigation = [
  {
    title: "Account",
    items: [
      { key: "shop", title: "Shop profile" },
      { key: "profile", title: "My profile" },
      { key: "account", title: "Subscription & account" },
      { key: "preferences", title: "Preferences" },
    ],
  },
  {
    title: "Documents",
    items: [
      { key: "invoice", title: "Invoice settings" },
      { key: "taxes", title: "Taxes" },
      { key: "templates", title: "Custom templates" },
      { key: "emailTemplates", title: "Email Templates" },
      { key: "inspectionTemplates", title: "Inspection templates" },
      { key: "coupons", title: "Discount coupons" },
      { key: "labels", title: "Labels" },
    ],
  },
  {
    title: "Appointments",
    items: [
      { key: "booking", title: "Online booking" },
      { key: "calendar", title: "Calendar Settings" },
      { key: "services", title: "Services Offered" },
      { key: "bookingForm", title: "Booking Form" },
      { key: "confirmations", title: "Appointment Confirmations" },
      { key: "reminders", title: "Service Reminders" },
      { key: "reviews", title: "Review settings" },
      { key: "listing", title: "Public listing" },
    ],
  },
  {
    title: "Team",
    items: [
      { key: "employees", title: "Employees" },
      { key: "users", title: "Users" },
      { key: "roles", title: "Roles" },
      { key: "notes", title: "Quick Notes" },
    ],
  },
  {
    title: "Integrations",
    items: [
      { key: "payments", title: "Online Payments" },
      { key: "pos", title: "POS setup" },
      { key: "integrations", title: "Integrations" },
      { key: "email", title: "Email Setup" },
    ],
  },
  {
    title: "Data management",
    items: [
      { key: "import", title: "Import data" },
      { key: "recycle", title: "Recycle Bin" },
    ],
  },
];
