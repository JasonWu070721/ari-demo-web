import { purgeExpiredTrash } from "@/lib/trash";
import {
  appointmentReminderChoices,
  isAppointmentConfirmed,
} from "@/lib/appointment-options";
import { serviceDistanceInterval, vehicleOdometerUnit } from "@/lib/odometer";
import { ensurePaymentReceipts } from "@/lib/payment-receipts";
import { normalizeOdometerUnit } from "@/lib/odometer";
import { recordLeadEvent } from "@/lib/leads";
import { createBookingConfiguration } from "@/lib/booking";
import { jobDetails } from "@/lib/job-cards";
import { localDate, shiftDate } from "@/lib/format";
import { createInventoryState } from "@/lib/stock";
import { createWorkflow } from "@/lib/workflow";
import { upgradeCampaign } from "@/lib/campaigns";
import type { Appointment, Database } from "@/lib/types";
import { createSeed, DATABASE_VERSION } from "./seed";
import { createReplicaSeed } from "./replica-seed";
import {
  asTemplate,
  defaultDocumentHtml,
  defaultEmailDesign,
  documentTypes,
  emailDesignHtml,
  type TemplateRecord,
} from "@/lib/templates";
import { readRules, type LaborRate } from "@/lib/business-rules";
import { configureFormatting } from "@/lib/format";
import { inheritLineTaxSource } from "@/lib/document-lines";

const STORAGE_KEY = "ari-demo-workspace-v1";
let memory: Database | undefined;
let initialized: Promise<void> | undefined;
let storage: IDBDatabase | undefined;
let memoryOnly = false;
export function getStorageMode() {
  return storage ? "indexeddb" : memoryOnly ? "memory" : "localStorage";
}
let pending: Promise<void> = Promise.resolve();

function withoutDocumentDetails(html: string) {
  return html
    .replace(
      '<p>${part.Description == part.Name ? "" : part.Description}</p>',
      "",
    )
    .replace(
      '<p>${labor.Description == labor.Name ? "" : labor.Description}</p>',
      "",
    )
    .replace("<p>${receipt.FeeLabel} ${currency(receipt.Fee)}</p>", "");
}

function migrate(database: Database) {
  database.replica.templateHistory ??= [];
  database.replica.templateJobs ??= [];
  if ((database.replica.schemaVersion ?? 0) < 3) {
    const defaults = createReplicaSeed(database, database.today).records
      .templates;
    for (const record of database.replica.records.templates) {
      const template = asTemplate(record);
      const design = defaultEmailDesign(template.type);
      const seeded =
        !record.html &&
        defaults.some(
          (row) => row.id === record.id && row.body === record.body,
        );
      const content: TemplateRecord = {
        ...template,
        html:
          template.channel === "Email" && seeded
            ? emailDesignHtml(design)
            : seeded
              ? defaultDocumentHtml(template.type, template.style)
              : template.html,
        design:
          template.channel === "Email" && seeded
            ? JSON.stringify(design)
            : template.design,
      };
      Object.assign(record, content);
    }
    for (const record of [...database.invoices, ...database.workOrders]) {
      record.policySnapshot ??= {
        disclaimer: String(database.replica.preferences.disclosure || ""),
        estimateDisclaimer: String(
          database.replica.preferences.estimateDisclaimer ||
            database.replica.preferences.disclosure ||
            "",
        ),
        paymentDetails: String(
          database.replica.preferences.paymentDetails || "",
        ),
      };
      record.disclosureAnswers ??= [];
      record.signatureRequired ??= false;
    }
    const laborRates = readRules<LaborRate>(
      database.replica.preferences.laborRates,
    );
    const standard = laborRates.find((row) => row.id === "labor-standard");
    if (standard) {
      standard.rate = database.settings.laborRate;
      database.replica.preferences.laborRates = JSON.stringify(laborRates);
    }
    const labels: Record<string, string> = {
      Invoice: "維修發票",
      Estimate: "維修估價",
      "Job Card": "施工單",
      "Gate Pass": "放行單",
      Statement: "客戶對帳單",
      "Vehicle History": "車輛維修紀錄",
      Payslip: "員工薪資單",
      Inspection: "車輛檢查報告",
      "Service Reminder": "保養提醒",
    };
    for (const type of documentTypes) {
      if (
        database.replica.records.templates.some(
          (row) => row.channel === "Document" && row.type === type,
        )
      )
        continue;
      database.replica.records.templates.push({
        id: `template-document-${type.replaceAll(" ", "-")}`,
        name: `${labels[type]}模板`,
        channel: "Document",
        type,
        style: "Default",
        font: "Arial",
        html: defaultDocumentHtml(type),
        body: "",
        design: "",
        version: 1,
        createdAt: database.today,
        updatedAt: database.today,
      });
    }
    database.replica.schemaVersion = 3;
  }
  if ((database.replica.schemaVersion ?? 0) < 4) {
    const roles = database.replica.records.roles;
    let owner = roles.find((row) => row.id === "roles-1") || roles[0];
    if (!owner) {
      owner = {
        id: "role-system-owner",
        createdAt: database.today,
        name: "店家擁有者",
        description: "完整管理示範工作區。",
        permissions: [],
      };
      roles.push(owner);
    }
    owner.systemRole = "Owner";
    for (const user of database.replica.records.users)
      if (!String(user.pin || "").trim()) {
        user.pin = "1234";
        user.demoPinHint = "1234";
      }
    if (
      !database.replica.records.users.some(
        (row) => row.active && row.roleId === owner.id,
      )
    )
      database.replica.records.users.push({
        id: "user-owner-recovery",
        createdAt: database.today,
        name: database.settings.owner,
        email: database.settings.email || "owner@example.com",
        username: "owner",
        roleId: owner.id,
        pin: "1234",
        demoPinHint: "1234",
        active: true,
        employeeId: "",
      });
    if (!roles.some((row) => row.systemRole === "Admin"))
      roles.push({
        id: "role-system-admin",
        createdAt: database.today,
        name: "系統管理員",
        description: "完整管理權限的安全角色。",
        systemRole: "Admin",
        permissions: [],
      });
    database.replica.schemaVersion = 4;
  }
  const ownerRole = database.replica.records.roles.find(
    (row) => row.systemRole === "Owner",
  );
  if (!database.replica.records.users.length && ownerRole)
    database.replica.records.users.push({
      id: "users-1",
      createdAt: database.today,
      name: database.settings.owner,
      email: database.settings.email || "owner@example.com",
      username: "owner",
      roleId: ownerRole.id,
      pin: "1234",
      active: true,
      employeeId: "",
    });
  for (const user of database.replica.records.users)
    user.username ??= String(user.email || user.name);
  database.replica.inventory ??= createInventoryState(database);
  database.replica.workflow ??= createWorkflow(database);
  database.replica.marketing ??= { contacts: [], sends: [] };
  database.replica.merchant ??= {
    status: database.replica.preferences["integration.Wisetack"]
      ? "Approved"
      : "Not started",
    merchantId: "DEMO-WISETACK-TW",
    minimum: 5000,
    maximum: 100000,
    transactionsEnabled:
      database.replica.preferences["integration.Wisetack"] === true,
    version: 1,
    startedAt: database.today,
    updatedAt: database.today,
  };
  for (const record of database.replica.records.campaigns)
    upgradeCampaign(database, record);
  for (const record of database.replica.records.financing) {
    record.version ??= 1;
    record.kind ??= "Prequalification";
    record.currency ??= String(database.replica.preferences.currency || "TWD");
    record.phone ??=
      database.customers.find((row) => row.id === record.customerId)?.phone ||
      "";
  }
  if (database.replica.schemaVersion < 6) {
    const defaults = {
      liveSyncDisabled: false,
      hidePayNow: false,
      shortcutsDisabled: false,
      includeDefaultParts: false,
      hideLocalActivityNotifications: false,
      hideClientActivityNotifications: false,
      onlineFeePaidByClient: false,
      onlineFeeLabel: "線上付款手續費",
      onlineFeeType: "Percent",
      onlineFeeValue: 0,
    };
    for (const [key, value] of Object.entries(defaults))
      database.replica.preferences[key] ??= value;
    database.replica.viewPreferences ??= {};
    for (const order of database.workOrders) {
      order.version ??= 1;
      order.updatedAt ??= order.createdAt;
      const details = jobDetails(database, order.id);
      if (!details.history.length)
        details.history.push({
          id: `initial-${order.id}`,
          date: order.createdAt,
          actor: database.settings.owner,
          label: "已載入既有工單",
          details: order.number,
        });
      if (
        [
          "In progress",
          "Waiting for parts",
          "Completed",
          "Ready for pickup",
        ].includes(order.status)
      )
        order.wipAt ??= order.createdAt;
      if (["Completed", "Ready for pickup"].includes(order.status))
        order.completedAt ??= order.createdAt;
    }
    for (const invoice of database.invoices)
      invoice.updatedAt ??= invoice.createdAt;
    for (const entry of database.replica.records.accounting) {
      entry.updatedAt ??= String(entry.date || entry.createdAt);
      if ((entry.paymentStatus || entry.status) === "Paid")
        entry.paidAt ??= String(entry.date || entry.createdAt);
    }
    const today = localDate();
    for (const [
      index,
      employee,
    ] of database.replica.records.employees.entries()) {
      const id = `demo-salary-${employee.id}`;
      if (database.replica.records.accounting.some((entry) => entry.id === id))
        continue;
      const date =
        index === 0
          ? shiftDate(today, -1)
          : localDate(
              new Date(
                Number(today.slice(0, 4)),
                Number(today.slice(5, 7)) - 1,
                0,
              ),
            );
      database.replica.records.accounting.push({
        id,
        createdAt: date,
        updatedAt: date,
        number: `SAL-${date.slice(0, 7)}-${index + 1}`,
        kind: "Expense",
        category: "Salary",
        employeeId: employee.id,
        date,
        paidAt: date,
        dueAt: date,
        amount: Number(employee.salary || 42000),
        tax: 0,
        paymentStatus: "Paid",
        status: "Paid",
        vendorId: "",
        notes: `${String(employee.name)} ${date.slice(0, 7)} 示範薪資支出。`,
      });
    }
  }
  if (database.replica.schemaVersion < 7) {
    database.replica.booking ??= createBookingConfiguration(database);
    database.replica.customTimeActivities ??= [
      {
        id: "activity-shop-clean",
        name: "工位整理與工具點檢",
        description: "每日交班前確認工位與扭力工具。",
        employeeId: "",
      },
      {
        id: "activity-road-test",
        name: "交車前道路試車",
        description: "完成維修後確認煞車、異音與故障燈。",
        employeeId: "employees-1",
      },
    ];
    for (const record of database.replica.records.accounting) {
      record.version ??= 1;
      record.paidAmount ??=
        (record.paymentStatus || record.status) === "Paid"
          ? Number(record.amount || 0) + Number(record.tax || 0)
          : 0;
      record.attachments ??= "[]";
      record.confidential ??= false;
    }
    for (const record of database.replica.records.timeEntries) {
      record.version ??= 1;
      record.updatedAt ??= record.createdAt;
    }
    for (const key of [
      "reviewShowInvoice",
      "reviewShowEstimate",
      "reviewShowInspection",
    ])
      database.replica.preferences[key] ??= true;
    database.replica.preferences.bookingLogo ??=
      database.replica.preferences.companyLogo || "";
    database.replica.preferences.bookingBackground ??= "";
    database.replica.preferences.reviewRequests ??= true;
    database.replica.preferences.publicReviews ??= true;
    database.replica.preferences.reviewHeadline ??= "分享您的維修體驗";
    database.replica.preferences.reviewMessage ??=
      "感謝您選擇我們，歡迎留下您的意見。";
  }
  if (database.replica.schemaVersion < 8) {
    database.replica.notifications ??= [];
    database.replica.inventoryCosts ??= {
      baseCosts: Object.fromEntries(
        database.parts.map((part) => [part.id, part.cost]),
      ),
      events: [],
    };
    const defaults = {
      bookingConfirmationEmail: true,
      bookingConfirmationSMS: false,
      stickerPreset: "Custom",
      stickerShowQr: true,
      stickerShowLogo: true,
      stickerLogoSize: 15,
    };
    for (const [key, value] of Object.entries(defaults))
      database.replica.preferences[key] ??= value;
    for (const invoice of database.invoices) {
      invoice.version ??= 1;
      invoice.statusChangedAt ??= invoice.updatedAt || invoice.createdAt;
      invoice.statusHistory ??= [];
    }
    for (const reminder of database.replica.records.reminders) {
      const vehicle = database.vehicles.find(
        (vehicle) => vehicle.id === reminder.vehicleId,
      );
      const originalUnit = String(reminder.unit);
      const unit = normalizeOdometerUnit(
        reminder.unit,
        vehicleOdometerUnit(database, vehicle),
      );
      reminder.version ??= 1;
      reminder.serviceDate ??= shiftDate(
        String(reminder.dueAt || localDate()),
        -180,
      );
      reminder.serviceOdometer ??= vehicle?.mileage || 0;
      reminder.recurrenceMonths ??=
        originalUnit === "Months" ? Number(reminder.interval || 6) : 6;
      reminder.recurrenceOdo ??= [
        "km",
        "KM",
        "Miles",
        "miles",
        "Hours",
        "hours",
      ].includes(originalUnit)
        ? Number(reminder.interval || serviceDistanceInterval(unit))
        : serviceDistanceInterval(unit);
      reminder.unit = unit;
      if (
        ["Months", "Days", "Weeks", "Years"].includes(originalUnit) &&
        !Number(reminder.dueMileage)
      )
        reminder.dueMileage =
          Number(reminder.serviceOdometer) + Number(reminder.recurrenceOdo);
      reminder.notificationDays ??= 7;
    }
    for (const row of database.replica.sessions || []) {
      row.id ??= crypto.randomUUID();
      row.createdAt ??= new Date().toISOString();
      row.lastActiveAt ??= row.createdAt;
    }
    for (const row of database.replica.records.activity) row.scope ??= "Team";
    database.replica.leadEvents ??= [];
    const today = localDate();
    for (let day = 89; day >= 0; day--) {
      const date = shiftDate(today, -day);
      for (let index = 0; index < 5 + (day % 8); index++)
        recordLeadEvent(database, {
          id: `demo-view-${date}-${index}`,
          kind: "View",
          date: `${date}T09:00:00+08:00`,
          source: "ARI Shops",
        });
      for (let index = 0; index < day % 4; index++)
        recordLeadEvent(database, {
          id: `demo-click-${date}-${index}`,
          kind: "Click",
          date: `${date}T10:00:00+08:00`,
          source: "ARI Shops",
        });
      if (day % 3 === 0)
        recordLeadEvent(database, {
          id: `demo-directions-${date}`,
          kind: "Directions",
          date: `${date}T11:00:00+08:00`,
          source: "ARI Shops",
        });
    }
    for (const [index, customer] of database.customers.slice(0, 3).entries()) {
      const vehicle = database.vehicles.find(
        (row) => row.customerId === customer.id,
      );
      if (!vehicle) continue;
      const id = `demo-listing-appointment-${index}`;
      const created = shiftDate(today, -index * 5);
      if (!database.appointments.some((row) => row.id === id))
        database.appointments.push({
          id,
          customerId: customer.id,
          vehicleId: vehicle.id,
          service: ["定期保養與安全檢查", "煞車異音複檢", "冷氣效能檢查"][
            index
          ],
          date: shiftDate(today, index + 1),
          time: "10:00",
          duration: 60,
          technician: "",
          status: "Confirmed",
          confirmed: true,
          notes: "透過 ARI Shops 店家頁面預約。",
          source: "Online",
          reminder: true,
        });
      if (
        !database.replica.records.leads.some((row) => row.appointmentId === id)
      )
        database.replica.records.leads.push({
          id: `demo-listing-lead-${index}`,
          createdAt: created,
          name: customer.name,
          phone: customer.phone,
          email: customer.email,
          vehicle: `${vehicle.make} ${vehicle.model}`,
          appointmentAt: `${shiftDate(today, index + 1)}T10:00`,
          source: "ARI Shops",
          status: index === 0 ? "Converted" : "New",
          customerId: customer.id,
          appointmentId: id,
          notes: "已由店家確認預約需求。",
        });
      recordLeadEvent(database, {
        id: `appointment:${id}`,
        kind: "Appointment",
        date: `${created}T12:00:00+08:00`,
        source: "ARI Shops",
        appointmentId: id,
      });
    }
    database.replica.records.activity.push({
      id: "demo-client-activity-1",
      createdAt: new Date().toISOString(),
      user: database.customers[0]?.name || "示範車主",
      role: "車主",
      scope: "Client",
      action: "已提交線上預約",
      resource: "Appointments",
      status: "Completed",
      details: "定期保養與安全檢查",
      referenceId: "demo-listing-appointment-0",
    });
  }
  if (database.replica.schemaVersion < 9) {
    const upgradeDefaultTemplate = (template: TemplateRecord) => {
      const html = defaultDocumentHtml(template.type, template.style);
      const previous = html.replace(
        "里程 ${vehicle.milage} ${vehicle.OdoUnit}</p>",
        "里程 ${vehicle.milage}</p>",
      );
      return template.channel === "Document" &&
        (template.html === previous ||
          template.html === withoutDocumentDetails(previous)) &&
        html !== previous
        ? { ...template, html }
        : template;
    };
    for (const row of database.replica.records.templates) {
      const template = asTemplate(row),
        upgraded = upgradeDefaultTemplate(template);
      if (upgraded !== template)
        Object.assign(row, upgraded, { version: template.version + 1 });
    }
    for (const row of [...database.workOrders, ...database.invoices]) {
      if (row.templateSnapshot)
        row.templateSnapshot = upgradeDefaultTemplate(row.templateSnapshot);
    }
    database.replica.documentDrafts ??= [];
    database.replica.customerCredits ??= [];
    for (const [index, vehicle] of database.vehicles.entries())
      vehicle.deferredNotes ??=
        index === 0 ? "車主希望下次保養時檢查冷氣濾網與後煞車來令片。" : "";
    for (const vehicle of database.vehicles)
      vehicle.odoUnit = normalizeOdometerUnit(
        vehicle.odoUnit,
        normalizeOdometerUnit(database.replica.preferences.odoUnit),
      );
  }
  if (database.replica.schemaVersion < 10) {
    for (const document of [...database.workOrders, ...database.invoices]) {
      document.discountRule ??= {
        type: "Fixed",
        value: document.discount || 0,
        source: "Manual",
      };
      document.invoiceDate ??= document.createdAt.slice(0, 10);
      document.orderDate ??= document.invoiceDate;
      document.odoIn ??=
        database.vehicles.find((vehicle) => vehicle.id === document.vehicleId)
          ?.mileage || 0;
      document.odoUnit ??= normalizeOdometerUnit(
        database.vehicles.find((vehicle) => vehicle.id === document.vehicleId)
          ?.odoUnit,
        normalizeOdometerUnit(database.replica.preferences.odoUnit),
      );
    }
    const upgradeDocumentDates = (template: TemplateRecord) => {
      const html = defaultDocumentHtml(template.type, template.style);
      const previous = html
        .replace(
          "開單日期 ${date(selectedItem.OrderDate)}",
          "開單日期 ${date(selectedItem.Date)}",
        )
        .replace(
          "預定日期 ${date(selectedItem.ScheduledDate)}",
          "預定日期 ${date(selectedItem.DueDate)}",
        )
        .replace("<p>採購編號 ${selectedItem.PONumber}</p>", "");
      return template.channel === "Document" &&
        html !== previous &&
        (template.html === previous ||
          template.html === withoutDocumentDetails(previous))
        ? { ...template, html, version: template.version + 1 }
        : template;
    };
    for (const row of database.replica.records.templates)
      Object.assign(row, upgradeDocumentDates(asTemplate(row)));
    for (const document of [...database.workOrders, ...database.invoices])
      if (document.templateSnapshot)
        document.templateSnapshot = upgradeDocumentDates(
          document.templateSnapshot,
        );
    database.replica.documentRecoveryRequests ??= [];
    ensurePaymentReceipts(database);
    if (
      !database.replica.records.templates.some(
        (row) => row.channel === "Document" && row.type === "Payment Receipt",
      )
    )
      database.replica.records.templates.push({
        id: "template-payment-receipt",
        createdAt: localDate(),
        name: "付款收據模板",
        channel: "Document",
        type: "Payment Receipt",
        style: "Default",
        font: "Arial",
        html: defaultDocumentHtml("Payment Receipt"),
        version: 1,
        updatedAt: new Date().toISOString(),
      });
  }
  if (database.replica.schemaVersion < 11) {
    for (const row of database.replica.records.reminders) {
      const vehicle = database.vehicles.find(
        (vehicle) => vehicle.id === row.vehicleId,
      );
      const legacyTime = ["Months", "Days", "Weeks", "Years"].includes(
        String(row.unit),
      );
      const originalUnit = String(row.unit);
      row.unit = normalizeOdometerUnit(
        legacyTime ? vehicleOdometerUnit(database, vehicle) : row.unit,
        vehicleOdometerUnit(database, vehicle),
      );
      row.recurrenceMonths ??=
        originalUnit === "Months"
          ? Number(row.interval || 6)
          : originalUnit === "Years"
            ? Number(row.interval || 1) * 12
            : 6;
      row.serviceDate ??= shiftDate(
        String(row.dueAt || localDate()),
        -Number(row.recurrenceMonths) * 30,
      );
      row.serviceOdometer ??= vehicle?.mileage || 0;
      row.recurrenceOdo ??= legacyTime
        ? serviceDistanceInterval(normalizeOdometerUnit(row.unit))
        : Number(
            row.interval ||
              serviceDistanceInterval(normalizeOdometerUnit(row.unit)),
          );
      row.interval = Number(row.recurrenceOdo);
      if (legacyTime && !Number(row.dueMileage))
        row.dueMileage =
          Number(row.serviceOdometer) + Number(row.recurrenceOdo);
      row.version ??= 1;
      row.notificationDays ??= 7;
      row.updatedAt ??= String(row.createdAt || new Date().toISOString());
    }
    for (const payment of database.payments) payment.version ??= 1;
  }
  if (database.replica.schemaVersion < 12) {
    const upgradeDetails = (template: TemplateRecord) => {
      const html = defaultDocumentHtml(template.type, template.style);
      return template.channel === "Document" &&
        !template.customLayout &&
        template.html !== html &&
        template.html === withoutDocumentDetails(html)
        ? { ...template, html, version: template.version + 1 }
        : template;
    };
    for (const row of database.replica.records.templates)
      Object.assign(row, upgradeDetails(asTemplate(row)));
    for (const document of [...database.workOrders, ...database.invoices])
      if (document.templateSnapshot)
        document.templateSnapshot = upgradeDetails(document.templateSnapshot);
  }
  if (database.replica.schemaVersion < 13) {
    for (const document of [...database.workOrders, ...database.invoices])
      document.items = document.items.map((item) =>
        inheritLineTaxSource(database, item, document.customerId),
      );
    for (const draft of database.replica.documentDrafts || [])
      draft.values.items = draft.values.items.map((item) =>
        inheritLineTaxSource(database, item, draft.values.customerId),
      );
  }
  if (database.replica.schemaVersion < 14) {
    const trashed = database.replica.trash
      .filter((entry) => entry.resource === "appointments")
      .map((entry) => entry.record as unknown as Appointment);
    for (const appointment of [...database.appointments, ...trashed]) {
      const choices = appointmentReminderChoices(appointment);
      Object.assign(appointment, choices, {
        confirmed: isAppointmentConfirmed(appointment.status),
        reminder: choices.emailReminder || choices.smsReminder,
      });
    }
  }
  purgeExpiredTrash(database);
  for (const role of database.replica.records.roles) {
    if (
      Array.isArray(role.permissions) &&
      role.permissions.includes("Reports.Export")
    )
      role.permissions = [
        ...new Set(
          role.permissions.flatMap((permission) =>
            permission === "Reports.Export"
              ? ["Reports.View", "Reports.Create"]
              : [permission],
          ),
        ),
      ];
  }
  database.replica.schemaVersion = 14;
  return database;
}

export function initializeDatabase() {
  initialized ??= (async () => {
    const run = async () => {
      try {
        storage = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open("ari-demo-workspace", 1);
          request.onupgradeneeded = () =>
            request.result.createObjectStore("workspace");
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const stored = await new Promise<Database | undefined>(
          (resolve, reject) => {
            const request = storage!
              .transaction("workspace")
              .objectStore("workspace")
              .get("current");
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          },
        );
        if (stored?.version === DATABASE_VERSION) memory = undefined;
        if (stored?.version === DATABASE_VERSION) {
          const defaults = createReplicaSeed(stored, stored.today);
          stored.replica ??= defaults;
          stored.replica.records = {
            ...defaults.records,
            ...stored.replica.records,
          };
          stored.replica.preferences = {
            ...defaults.preferences,
            ...stored.replica.preferences,
          };
          memory = migrate(stored);
        }
      } catch {
        storage = undefined;
        try {
          localStorage.setItem("ari-demo-storage-check", "1");
          localStorage.removeItem("ari-demo-storage-check");
        } catch {
          memoryOnly = true;
        }
      }
      saveDatabase(migrate(getDatabase()));
      await flushDatabase();
    };
    if (navigator.locks)
      await navigator.locks.request("ari-demo-workspace-write", run);
    else await run();
  })();
  return initialized;
}

export function flushDatabase() {
  return pending;
}

export async function refreshDatabase() {
  if (!storage) return;
  await pending.catch(() => {});
  const stored = await new Promise<Database | undefined>((resolve, reject) => {
    const request = storage!
      .transaction("workspace")
      .objectStore("workspace")
      .get("current");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  if (stored?.version === DATABASE_VERSION) {
    memory = migrate(stored);
    configureFormatting(memory.replica.preferences);
  }
}

export function getDatabase(): Database {
  if (memory) {
    purgeExpiredTrash(memory);
    return memory;
  }
  try {
    const stored =
      typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    if (stored) {
      const parsed = JSON.parse(stored) as Database;
      if (
        parsed.version === DATABASE_VERSION &&
        Array.isArray(parsed.workOrders) &&
        Array.isArray(parsed.customers)
      ) {
        const defaults = createReplicaSeed(parsed, parsed.today);
        if (!parsed.replica) parsed.replica = defaults;
        parsed.replica.records = {
          ...defaults.records,
          ...parsed.replica.records,
        };
        parsed.replica.preferences = {
          ...defaults.preferences,
          ...parsed.replica.preferences,
        };
        if (!parsed.replica.schemaVersion) {
          for (const template of parsed.replica.records.templates)
            template.channel ??= String(template.name).includes("郵件")
              ? "Email"
              : "Document";
          parsed.replica.records.templates.push(
            ...defaults.records.templates.filter(
              (template) =>
                !parsed.replica.records.templates.some(
                  (row) => row.id === template.id,
                ),
            ),
          );
          parsed.replica.schemaVersion = defaults.schemaVersion;
        }
        for (const record of parsed.replica.records.accounting)
          record.paymentStatus ??= record.status === "Paid" ? "Paid" : "Unpaid";
        memory = migrate(parsed);
        saveDatabase(memory);
        return parsed;
      }
    }
  } catch {
    /* Private browsing or stale data: use an in-memory workspace. */
  }
  memory = migrate(createSeed());
  saveDatabase(memory);
  return memory;
}

export function saveDatabase(database: Database) {
  purgeExpiredTrash(database);
  ensurePaymentReceipts(database);
  memory = database;
  configureFormatting(database.replica.preferences);
  const snapshot = structuredClone(database);
  pending = pending
    .catch(() => {})
    .then(async () => {
      if (storage) {
        await new Promise<void>((resolve, reject) => {
          const transaction = storage!.transaction("workspace", "readwrite");
          transaction.objectStore("workspace").put(snapshot, "current");
          transaction.oncomplete = () => resolve();
          transaction.onabort = () =>
            reject(
              new Error(
                "Browser storage is full. Export your template and free space before saving again.",
              ),
            );
          transaction.onerror = () =>
            reject(
              new Error(
                "Could not save browser data. Export your template before closing.",
              ),
            );
        });
        return;
      }
      if (!memoryOnly)
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    });
  // Attach a handler immediately while the request wrapper awaits the same promise.
  void pending.catch(() => {});
}

export function resetDatabase() {
  memory = migrate(createSeed());
  saveDatabase(memory);
  return memory;
}
