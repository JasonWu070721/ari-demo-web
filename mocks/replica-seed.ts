import { businessDefaults } from "@/lib/business-rules";
import { localDate, shiftDate } from "@/lib/format";
import {
  modules,
  resources,
  type DemoRecord,
  type ReplicaDatabase,
  type ResourceKey,
} from "@/lib/replica";
import type { Database } from "@/lib/types";

export function createReplicaSeed(
  core: Pick<Database, "customers" | "vehicles" | "invoices" | "workOrders">,
  today = localDate(),
): ReplicaDatabase {
  const records = Object.fromEntries(
    Object.keys(resources).map((key) => [key, [] as DemoRecord[]]),
  ) as ReplicaDatabase["records"];
  function add(
    resource: ResourceKey,
    rows: Omit<DemoRecord, "id" | "createdAt">[],
  ) {
    records[resource] = rows.map((row, index) => ({
      id: `${resource}-${index + 1}`,
      createdAt: shiftDate(today, -index),
      ...row,
    }));
  }
  const customers = core.customers.slice(0, 6);
  const vehicleFor = (customerId: string) =>
    core.vehicles.find((v) => v.customerId === customerId)?.id ?? "";
  add("taxes", [
    { name: "營業稅", rate: 5, parts: true, labor: true, active: true },
  ]);
  add("terminals", [
    {
      name: "櫃檯示範刷卡機",
      provider: "Square",
      merchantId: "DEMO-MERCHANT-01",
      terminalId: "DEMO-TERMINAL-01",
      status: "Disconnected",
    },
  ]);
  add("vendors", [
    {
      name: "和泰汽車材料",
      phone: "02-2658-1100",
      email: "parts@example.com",
      taxId: "12345678",
      address: "臺北市內湖區新湖一路88號",
      paymentTerms: "Net 30",
      notes: "每週二、四配送，機油與原廠濾芯主要供應商。",
    },
    {
      name: "台灣車材供應商",
      phone: "02-2218-2233",
      email: "supplier@example.com",
      taxId: "23456789",
      address: "新北市新店區中正路268號",
      paymentTerms: "Net 30",
      notes: "急件可安排當日配送。",
    },
    {
      name: "信義汽材行",
      phone: "02-2720-3355",
      email: "xinyi@example.com",
      taxId: "34567890",
      address: "臺北市信義區松信路66號",
      paymentTerms: "Net 15",
      notes: "煞車、底盤及電系耗材供應商。",
    },
  ]);
  add("accounting", [
    {
      number: "EXP-1001",
      kind: "Expense",
      vendorId: "",
      category: "Rent",
      date: shiftDate(today, -10),
      dueAt: today,
      amount: 48000,
      tax: 0,
      status: "Paid",
      notes: "本月店面租金。",
    },
    {
      number: "PUR-1002",
      kind: "Purchase",
      vendorId: "vendors-1",
      category: "Parts",
      date: shiftDate(today, -5),
      dueAt: shiftDate(today, 15),
      amount: 16800,
      tax: 840,
      status: "Unpaid",
      partId: "part-1",
      quantity: 60,
      notes: "全合成機油進貨。",
    },
    {
      number: "PO-1003",
      kind: "Purchase order",
      vendorId: "vendors-3",
      category: "Parts",
      date: today,
      dueAt: shiftDate(today, 3),
      amount: 12000,
      tax: 600,
      status: "Ordered",
      partId: "part-3",
      quantity: 10,
      notes: "前煞車來令片補貨，等待供應商送達。",
    },
    {
      number: "EXP-1004",
      kind: "Expense",
      vendorId: "",
      category: "Utilities",
      date: shiftDate(today, -3),
      dueAt: today,
      amount: 6800,
      tax: 340,
      status: "Paid",
      notes: "水電及網路費。",
    },
    {
      number: "PUR-1005",
      kind: "Purchase",
      vendorId: "vendors-2",
      category: "Parts",
      date: shiftDate(today, -2),
      dueAt: shiftDate(today, 20),
      amount: 8800,
      tax: 440,
      status: "Unpaid",
      partId: "part-8",
      quantity: 4,
      notes: "免保養電瓶採購。",
    },
  ]);
  add("tires", [
    {
      name: "Primacy 4",
      brand: "Michelin",
      size: "205/55 R16",
      seasonality: "All season",
      vendorId: "vendors-2",
      stock: 12,
      cost: 2700,
      price: 3600,
      warehouse: "輪胎區 A1",
      notes: "適合都會通勤車款。",
    },
    {
      name: "Turanza T005",
      brand: "Bridgestone",
      size: "215/55 R17",
      seasonality: "Summer",
      vendorId: "vendors-3",
      stock: 8,
      cost: 3100,
      price: 4200,
      warehouse: "輪胎區 A2",
      notes: "舒適取向，低噪音。",
    },
    {
      name: "EfficientGrip SUV",
      brand: "Goodyear",
      size: "225/65 R17",
      seasonality: "All season",
      vendorId: "vendors-2",
      stock: 4,
      cost: 3500,
      price: 4800,
      warehouse: "輪胎區 B1",
      notes: "休旅車適用。",
    },
  ]);
  add("services", [
    {
      name: "定期保養工資",
      code: "LAB-001",
      description: "更換機油、濾芯，檢查油水與底盤。",
      duration: 1,
      rate: 1200,
      price: 1200,
      category: "Maintenance",
    },
    {
      name: "煞車來令片更換",
      code: "LAB-002",
      description: "拆裝、清潔與煞車系統路試。",
      duration: 1.5,
      rate: 1200,
      price: 1800,
      category: "Brakes",
    },
    {
      name: "電腦診斷與故障排除",
      code: "LAB-003",
      description: "讀取故障碼、資料分析與基本檢測。",
      duration: 0.5,
      rate: 1200,
      price: 600,
      category: "Diagnostics",
    },
    {
      name: "輪胎拆裝與平衡",
      code: "LAB-004",
      description: "單輪拆裝及動態平衡。",
      duration: 0.25,
      rate: 1200,
      price: 300,
      category: "Maintenance",
    },
    {
      name: "電瓶更換與系統檢測",
      code: "LAB-005",
      description: "更換電瓶、檢查充電電壓與漏電。",
      duration: 0.5,
      rate: 1200,
      price: 600,
      category: "Electrical",
    },
  ]);
  add("packages", [
    {
      name: "小保養套餐",
      description: "全合成機油、機油濾芯與定期保養工資。",
      partIds: ["part-1", "part-2"],
      serviceIds: ["services-1"],
      price: 3370,
      notes: "依車型確認機油用量。",
    },
    {
      name: "煞車安全檢查套餐",
      description: "前煞車來令片更換與煞車油檢查。",
      partIds: ["part-3"],
      serviceIds: ["services-2"],
      price: 4200,
      notes: "包含完工路試。",
    },
  ]);
  add("assets", [
    {
      name: "雙柱頂車機",
      description: "3.5 噸雙柱頂車機",
      quantity: 2,
      value: 98000,
      condition: "Good",
      active: true,
      notes: "每半年保養一次。",
    },
    {
      name: "電腦診斷儀",
      description: "多品牌診斷與即時數據讀取",
      quantity: 1,
      value: 58000,
      condition: "Good",
      active: true,
      notes: "診斷區保管。",
    },
    {
      name: "輪胎平衡機",
      description: "數位輪胎平衡機",
      quantity: 1,
      value: 42000,
      condition: "Fair",
      active: true,
      notes: "下月安排校正。",
    },
  ]);
  add("inspectionTemplates", [
    {
      name: "全車安全檢查",
      description: "進廠標準八大系統檢查。",
      sections: "煞車\n輪胎\n引擎\n電瓶\n燈光\n油水\n轉向\n排氣",
      active: true,
    },
    {
      name: "交車前檢查",
      description: "維修完成後的安全確認。",
      sections: "維修項目複查\n油水確認\n路試\n車內清潔",
      active: true,
    },
  ]);
  add(
    "inspections",
    customers.slice(0, 4).map((c, index) => ({
      number: `INSP-${1001 + index}`,
      customerId: c.id,
      vehicleId: vehicleFor(c.id),
      date: shiftDate(today, -index),
      technician: ["陳大偉", "李明哲"][index % 2],
      templateId: "inspectionTemplates-1",
      status: index ? "Completed" : "In progress",
      brakes: index === 1 ? "Urgent" : "Good",
      tires: index === 0 ? "Attention" : "Good",
      engine: "Good",
      battery: "Good",
      lights: "Good",
      fluids: "Attention",
      steering: "Good",
      exhaust: "Not checked",
      damage: "右後保桿輕微擦痕，已與車主確認。",
      photos: "左前輪胎胎紋偏淺，建議下次保養更換。",
      notes: "已說明檢查結果，待車主確認追加項目。",
    })),
  );
  add(
    "reminders",
    customers.map((c, index) => ({
      name: [
        "定期更換機油",
        "煞車系統複檢",
        "輪胎換位",
        "冷卻液更換",
        "電瓶健康檢查",
        "年度安全檢查",
      ][index],
      customerId: c.id,
      vehicleId: vehicleFor(c.id),
      dueAt: shiftDate(today, index * 8 - 3),
      dueMileage: 50000 + index * 10000,
      interval: 6,
      unit: "Months",
      status: index === 0 ? "Overdue" : "Scheduled",
      email: true,
      sms: index % 2 === 0,
      notes: "請提前來電預約，方便安排施工時間。",
    })),
  );
  add(
    "employees",
    ["陳大偉", "李明哲", "黃柏翰", "吳俊傑"].map((n, index) => ({
      name: n,
      phone: `0912-345-00${index}`,
      email: `tech${index + 1}@example.com`,
      jobTitle: index === 0 ? "Manager" : "Technician",
      hourlyRate: 250 + index * 20,
      salary: 42000 + index * 3000,
      active: true,
      notes: "汽車修護技術士。",
    })),
  );
  add(
    "timeEntries",
    [0, 1, 2, 3, 4, 5].map((index) => ({
      employeeId: `employees-${(index % 4) + 1}`,
      activity: ["定期保養", "煞車更換", "電腦診斷"][index % 3],
      workOrderId: core.workOrders[index % core.workOrders.length]?.id ?? "",
      startedAt: `${shiftDate(today, -Math.floor(index / 2))}T09:00`,
      endedAt: `${shiftDate(today, -Math.floor(index / 2))}T10:30`,
      hours: 1.5,
      status: "Stopped",
      notes: "已完成施工及檢查。",
    })),
  );
  add(
    "financing",
    customers.slice(0, 3).map((c, index) => ({
      customerId: c.id,
      amount: 18000 + index * 12000,
      minimum: 5000,
      maximum: 100000,
      status: ["Approved", "Pending", "Draft"][index],
      transactionsEnabled: index === 0,
      notes: "維修費用分期付款示範申請。",
    })),
  );
  add("campaigns", [
    {
      name: "冬季行車安全檢查",
      type: "Email",
      audience: "All customers",
      subject: "換季保養，安心出發",
      message:
        "親愛的車主您好，邀請您回廠檢查電瓶、輪胎與油水，預約可享免費安全檢查。",
      status: "Draft",
      contacts: core.customers.length,
      sent: 0,
      sentAt: "",
    },
    {
      name: "老客戶保養回饋",
      type: "SMS",
      audience: "VIP",
      subject: "感謝長期支持",
      message: "感謝您的支持，憑此訊息回廠保養可享工資九折，歡迎來電預約。",
      status: "Sent",
      contacts: 3,
      sent: 3,
      sentAt: shiftDate(today, -4),
    },
  ]);
  add(
    "reviews",
    customers.slice(0, 4).map((c, index) => ({
      customerId: c.id,
      invoiceId:
        core.invoices.find((i) => i.customerId === c.id && i.kind === "Invoice")
          ?.id ?? "",
      date: shiftDate(today, -index),
      rating: String(index === 2 ? 4 : 5),
      comment: [
        "師傅說明很仔細，費用透明，會再回來保養。",
        "預約方便，準時交車，服務親切。",
        "檢查仔細，建議增加等候區座位。",
        "異音問題終於解決，謝謝技師的耐心。 ",
      ][index],
      technician: "陳大偉",
      reply: index === 0 ? "謝謝您的肯定，期待再次為您服務！" : "",
      public: true,
    })),
  );
  add("leads", [
    {
      name: "周育誠",
      phone: "0933-123-456",
      email: "lead1@example.com",
      vehicle: "Toyota Yaris 2020",
      appointmentAt: `${shiftDate(today, 1)}T10:00`,
      source: "Online booking",
      status: "New",
      notes: "引擎怠速抖動，想預約檢查。",
    },
    {
      name: "林心怡",
      phone: "0922-222-333",
      email: "lead2@example.com",
      vehicle: "Honda Fit 2022",
      appointmentAt: `${shiftDate(today, 2)}T14:00`,
      source: "Referral",
      status: "Contacted",
      notes: "朋友介紹，詢問定期保養報價。",
    },
  ]);
  add(
    "chats",
    customers.slice(0, 3).map((c, index) => ({
      customerId: c.id,
      subject: ["保養進度確認", "輪胎報價詢問", "下次回廠預約"][index],
      status: index === 2 ? "Closed" : "Open",
    })),
  );
  add("messages", [
    {
      chatId: "chats-1",
      sender: "Customer",
      message: "您好，請問今天大約幾點可以取車？",
    },
    {
      chatId: "chats-1",
      sender: "Shop",
      message: "您好，車輛預計下午四點完成，完工後會再通知您。",
    },
    {
      chatId: "chats-2",
      sender: "Customer",
      message: "想了解目前適合的輪胎品牌與價格，謝謝。",
    },
  ]);
  add("roles", [
    {
      name: "店長",
      description: "管理全部示範模組。",
      permissions: [
        "Customers.View",
        "Customers.Edit",
        "Vehicles.View",
        "Vehicles.Edit",
        "Inventory.View",
        "Inventory.Edit",
        "Work orders.View",
        "Work orders.Edit",
        "Invoices.View",
        "Invoices.Edit",
        "Payments.View",
        "Payments.Edit",
        "Reports.View",
        "Settings.Edit",
        "Time Tracking.All",
      ],
    },
    {
      name: "維修技師",
      description: "檢視客戶車輛、更新工單與個人工時。",
      permissions: [
        "Customers.View",
        "Vehicles.View",
        "Inventory.View",
        "Work orders.View",
        "Work orders.Edit",
        "Time Tracking.Self",
      ],
    },
    {
      name: "服務顧問",
      description: "接待、估價與收款。",
      permissions: [
        "Customers.View",
        "Customers.Edit",
        "Vehicles.View",
        "Vehicles.Edit",
        "Work orders.View",
        "Invoices.View",
        "Invoices.Edit",
        "Payments.View",
        "Payments.Edit",
      ],
    },
  ]);
  add("users", [
    {
      name: "林志明",
      email: "owner@example.com",
      roleId: "roles-1",
      employeeId: "employees-1",
      pin: "1234",
      active: true,
    },
    {
      name: "李明哲",
      email: "tech@example.com",
      roleId: "roles-2",
      employeeId: "employees-2",
      pin: "5678",
      active: true,
    },
  ]);
  add("activity", [
    {
      user: "林志明",
      role: "店長",
      action: "建立示範工作區",
      resource: "Home",
      status: "Completed",
    },
    {
      user: "陳大偉",
      role: "維修技師",
      action: "完成車輛安全檢查",
      resource: "Inspections",
      status: "Completed",
    },
  ]);
  add("notes", [
    {
      name: "今日交車提醒",
      category: "Shop",
      content: "下午四點交車前，再次確認輪胎胎壓與保養貼紙。",
    },
    {
      name: "供應商配送",
      category: "General",
      content: "本週四上午材料到貨，請協助點收。",
    },
  ]);
  add("coupons", [
    {
      name: "回廠保養優惠",
      code: "WELCOME10",
      type: "Percentage",
      value: 10,
      expiresAt: shiftDate(today, 60),
      active: true,
    },
    {
      name: "老客戶回饋",
      code: "VIP300",
      type: "Fixed amount",
      value: 300,
      expiresAt: shiftDate(today, 30),
      active: true,
    },
  ]);
  add("labels", [
    { name: "重要客戶", color: "Purple", description: "優先安排聯繫與交車。" },
    {
      name: "待確認追加",
      color: "Amber",
      description: "追加維修項目等待車主確認。",
    },
    { name: "公司車隊", color: "Blue", description: "集中對帳的企業車輛。" },
  ]);
  add("templates", [
    {
      name: "標準維修發票",
      channel: "Document",
      type: "Invoice",
      style: "Default",
      font: "Geist",
      body: "${shop.name}\n${document.number}\n客戶 ${client.name}\n車輛 ${vehicle.plate}\n維修項目\n${document.items}\n合計 ${document.total}\n感謝您的支持，祝您行車平安。",
    },
    {
      name: "估價通知郵件",
      channel: "Email",
      type: "Estimate",
      style: "Classic",
      font: "Geist",
      body: "${client.name} 您好\n您的 ${vehicle.plate} 維修估價已完成，總額 ${document.total}。\n請與我們聯絡確認施工項目。\n${shop.name}",
    },
  ]);
  const emailEvents = [
    "Invoice",
    "Job Completed",
    "Inspection",
    "Service Reminder",
    "Appointment Confirmation",
    "Discount Coupons",
    "Client Portal",
  ];
  for (const event of emailEvents)
    records.templates.push({
      id: `template-email-${event.replaceAll(" ", "-")}`,
      createdAt: today,
      name: `${({ Invoice: "發票", "Job Completed": "完工", Inspection: "檢查", "Service Reminder": "保養提醒", "Appointment Confirmation": "預約確認", "Discount Coupons": "優惠券", "Client Portal": "客戶入口" } as Record<string, string>)[event]}通知郵件`,
      channel: "Email",
      type: event,
      style: "Default",
      font: "Geist",
      body: "${client.name} 您好\n感謝您選擇 ${shop.name}。\n車輛 ${vehicle.plate}\n${document.number}\n請與我們聯繫確認詳細內容。",
    });
  add("diagnostics", [
    {
      vehicleId: core.vehicles[0]?.id ?? "",
      code: "P0300",
      description: "引擎偵測到隨機或多缸失火。",
      severity: "Attention",
      recommendation: "檢查火星塞、點火線圈、進氣漏氣與燃油壓力。",
    },
  ]);
  for (const record of records.accounting)
    record.paymentStatus = record.status === "Paid" ? "Paid" : "Unpaid";
  return {
    schemaVersion: 2,
    records,
    trash: [],
    preferences: {
      ...businessDefaults,
      homeModules: modules
        .filter((m) => ["Work", "Track", "Report"].includes(m.group))
        .map((m) => m.key),
      shortcuts: [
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
      ],
      menuIcons: true,
      currency: "TWD",
      dateFormat: "YYYY-MM-DD",
      odoUnit: "km",
      taxRate: 5,
      bookingEnabled: true,
      bookingHeadline: "預約您的下一次保養",
      bookingSubtitle: "選擇服務與時間，由專業技師照顧您的愛車。",
      bookingPhone: true,
      bookingEmail: true,
      bookingAutoConfirm: true,
      workingFrom: "09:00",
      workingTo: "18:00",
      lunchFrom: "12:00",
      lunchTo: "13:00",
      saturday: true,
      sunday: false,
      maxAppointments: 3,
      advanceHours: 12,
      slotMinutes: 30,
      bookingRequiredPhone: true,
      bookingRequiredVehicle: true,
      bookingCustomFields: "希望處理的問題",
      daysOff: "",
      bookingPrimaryColor: "#476b45",
      bookingBackground: "",
      bookingLogoSize: 100,
      emailReminders: true,
      smsReminders: false,
      reviewRequests: true,
      publicReviews: true,
      publicListing: false,
      invoicePrefix: "INV",
      estimatePrefix: "EST",
      nextInvoiceNumber: 1001,
      paymentTerms: "Net 7",
      showSignature: true,
      showProfit: false,
      showVehicle: true,
      showTax: true,
      invoiceFooter: "感謝您的支持，維修保固依各項施工內容約定。",
      disclosure: "追加維修項目將先取得車主同意。",
      primaryProcessor: "",
      "integration.Stripe": false,
      "integration.Square": false,
      "integration.PayPal": false,
      "integration.Helcim": false,
      "integration.360Payments": false,
      "integration.QuickBooks": false,
      "integration.PartsTech": false,
      "integration.Nexpart": false,
      "integration.ProDemand": false,
      "integration.Wisetack": false,
      "integration.CarMD": false,
      providerCountry: "Taiwan",
      smtpHost: "smtp.example.com",
      smtpPort: 587,
      smtpEmail: "service@example.com",
      smtpConnected: false,
      businessType: "Auto repair",
      taxId: "12345678",
      website: "",
      profileNotes: "專業保養、電腦診斷與底盤維修。",
      currentUserId: "users-1",
      plan: "Pro",
      proTipsHidden: false,
    },
  };
}
