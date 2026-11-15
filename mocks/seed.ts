import { localDate, shiftDate } from "@/lib/format";
import type { Database, LineItem, OrderStatus } from "@/lib/types";
import { createReplicaSeed } from "./replica-seed";

export const DATABASE_VERSION = 1;
export const technicians = ["陳大偉", "李明哲", "黃柏翰", "吳俊傑"];

/** Deterministic relational fixtures. Dates follow the day the demo is seeded. */
export function createSeed(today = localDate()): Database {
  const names = [
    "林建宏",
    "陳美玲",
    "王志豪",
    "張雅婷",
    "吳俊傑",
    "黃國華",
    "李佳穎",
    "劉文彬",
    "蔡淑芬",
    "楊宗翰",
    "許家豪",
    "鄭怡君",
  ];
  const models = [
    ["Toyota", "Corolla Altis", "ABE-1234"],
    ["Honda", "CR-V", "BKC-5678"],
    ["BMW", "320i", "BZT-8899"],
    ["Mazda", "CX-5", "AVL-3366"],
    ["Toyota", "RAV4", "BNM-7722"],
    ["Nissan", "X-Trail", "BQY-1055"],
    ["Mercedes-Benz", "C200", "BTD-6688"],
    ["Ford", "Focus", "AKP-2390"],
    ["Lexus", "NX200", "BNA-5566"],
    ["Volkswagen", "Golf", "ATX-7891"],
    ["Hyundai", "Tucson", "BHU-0987"],
    ["Suzuki", "Swift", "BCS-4321"],
    ["Toyota", "Yaris Cross", "BXA-2208"],
    ["Honda", "Fit", "BSD-8801"],
    ["BMW", "X3", "BLK-7789"],
    ["Tesla", "Model 3", "EAY-1206"],
  ];
  const titles = [
    "定期保養與機油更換",
    "煞車系統檢修",
    "引擎故障診斷與維修",
    "輪胎更換與四輪定位",
    "冷氣系統檢修",
    "電瓶更換",
    "變速箱油更換",
    "避震器異音檢查",
    "雨刷與燈具更換",
    "年度全車健康檢查",
    "火星塞更換",
    "冷卻系統保養",
    "底盤異音檢修",
    "車輛交付前檢查",
  ];
  const totals = [
    3800, 7600, 28000, 12800, 4200, 3600, 6400, 9800, 5200, 23500, 12600, 5800,
    16000, 18800,
  ];
  const statuses: OrderStatus[] = [
    "In progress",
    "In progress",
    "Waiting for parts",
    "Ready for pickup",
    "In progress",
    "Scheduled",
    "Waiting for parts",
    "Scheduled",
    "Completed",
    "Completed",
    "Completed",
    "Completed",
    "Completed",
    "Completed",
  ];
  const itemsFor = (
    i: number,
    total = totals[i % totals.length],
  ): LineItem[] => [
    {
      id: `labor-${i}`,
      name: titles[i % titles.length],
      type: "Labor",
      quantity: 1,
      price: Math.round(total * 0.4),
      cost: Math.round(total * 0.12),
    },
    {
      id: `part-${i}`,
      name: [
        "原廠規格耗材組",
        "煞車來令片組",
        "引擎維修零件組",
        "輪胎與平衡耗材",
      ][i % 4],
      type: "Part",
      quantity: 1,
      price: total - Math.round(total * 0.4),
      cost: Math.round(total * 0.36),
    },
  ];
  const customers = names.map((name, i) => ({
    id: `customer-${i + 1}`,
    name,
    phone: `09${String(12000000 + i * 736219).padStart(8, "0")}`,
    email: `customer${i + 1}@example.com`,
    address:
      ["臺北市信義區松仁路", "臺北市大安區和平東路", "新北市板橋區文化路"][
        i % 3
      ] + `${28 + i * 7}號`,
    notes: [
      "固定每半年回廠保養，請於完工後電話通知。",
      "平日以簡訊聯繫，交車前請確認所有維修項目。",
      "重視原廠規格零件，報價後再安排施工。",
    ][i % 3],
    tag: (i < 3 ? "VIP" : i > 9 ? "New" : "Regular") as
      "VIP" | "Regular" | "New",
    createdAt: shiftDate(today, i > 9 ? -i + 9 : -150 - i * 13),
    companyName: i === 0 ? "建宏設計工作室" : "",
    taxId: i === 0 ? "12345678" : "",
    city: i % 3 === 2 ? "板橋區" : i % 3 === 1 ? "大安區" : "信義區",
    state: i % 3 === 2 ? "新北市" : "臺北市",
    zip: i % 3 === 2 ? "220" : "110",
    paymentTerms: "Net 7",
    credit: i === 0 ? 3000 : 0,
    labels: i < 3 ? "重要客戶" : "",
    taxExempt: false,
  }));
  const vehicles = models.map(([make, model, plate], i) => ({
    id: `vehicle-${i + 1}`,
    customerId: customers[i % 12].id,
    make,
    model,
    plate,
    year: 2020 + (i % 5),
    vin: `DEMO${String(i + 1).padStart(13, "0")}`,
    mileage: 18200 + i * 6840,
    notes: [
      "車主反映低速時偶有異音。",
      "日常通勤用車，依原廠週期保養。",
      "車況良好，請留意輪胎磨耗。",
    ][i % 3],
    type: "Passenger",
    transmission: i % 3 === 0 ? "CVT" : "Automatic",
    engine: i % 2 ? "2.0L 汽油引擎" : "1.8L 汽油引擎",
    odoUnit: "km",
    color: ["白色", "銀色", "黑色"][i % 3],
    unit: `CAR-${String(i + 1).padStart(3, "0")}`,
  }));
  const workOrders = titles.map((title, i) => ({
    id: `order-${142 - i}`,
    number: `WO-${today.slice(0, 4)}-${String(142 - i).padStart(4, "0")}`,
    customerId: customers[i % 12].id,
    vehicleId: vehicles[i].id,
    title,
    notes: [
      "客戶希望下午五點前取車，完工後請通知。",
      "請先確認零件庫存，再與客戶確認施工時間。",
      "已完成初步檢查，待技師進一步確認。",
    ][i % 3],
    status: statuses[i],
    technician: technicians[i % 4],
    priority: (i === 2 || i === 4 ? "High" : "Normal") as "Normal" | "High",
    createdAt: shiftDate(today, -Math.floor(i / 2)),
    dueAt: shiftDate(today, i < 4 ? 0 : 1),
    items: itemsFor(i),
  }));
  const invoices: Database["invoices"] = Array.from({ length: 14 }, (_, i) => ({
    id: `invoice-paid-${i}`,
    number: `INV-${today.slice(0, 4)}-${String(100 + i).padStart(4, "0")}`,
    kind: "Invoice",
    customerId: customers[i % 12].id,
    vehicleId: vehicles[i].id,
    title: titles[i],
    status: "Paid",
    total: totals[i],
    paid: totals[i],
    createdAt: shiftDate(today, -13 + i),
    dueAt: shiftDate(today, -6 + i),
    paidAt: shiftDate(today, -13 + i),
    items: itemsFor(i),
  }));
  for (let i = 0; i < 4; i++)
    invoices.unshift({
      id: `invoice-open-${i}`,
      number: `INV-${today.slice(0, 4)}-${String(114 + i).padStart(4, "0")}`,
      kind: "Invoice",
      customerId: customers[i].id,
      vehicleId: vehicles[i].id,
      workOrderId: workOrders[i].id,
      title: titles[i],
      status: "Unpaid",
      total: totals[i],
      paid: i === 2 ? 10000 : 0,
      createdAt: shiftDate(today, -5 + i),
      dueAt: shiftDate(today, -2 + i * 2),
      items: itemsFor(i),
    });
  for (let i = 0; i < 3; i++)
    invoices.push({
      id: `estimate-${i}`,
      number: `EST-${today.slice(0, 4)}-00${41 + i}`,
      kind: "Estimate",
      customerId: customers[i + 5].id,
      vehicleId: vehicles[i + 5].id,
      title: titles[i + 5],
      status: i === 0 ? "Approved" : "Sent",
      total: totals[i + 5],
      paid: 0,
      createdAt: shiftDate(today, -i),
      dueAt: shiftDate(today, 7),
      items: itemsFor(i + 5),
    });
  const prev = new Date(`${today}T12:00:00`);
  prev.setMonth(prev.getMonth() - 1, 1);
  for (let i = 0; i < 10; i++) {
    const date = shiftDate(localDate(prev), i * 2);
    invoices.push({
      id: `invoice-previous-${i}`,
      number: `INV-${prev.getFullYear()}-${String(70 + i).padStart(4, "0")}`,
      kind: "Invoice",
      customerId: customers[i].id,
      vehicleId: vehicles[i].id,
      title: titles[i],
      status: "Paid",
      total: totals[i],
      paid: totals[i],
      createdAt: date,
      dueAt: date,
      paidAt: date,
      items: itemsFor(i),
    });
  }
  const partNames = [
    "全合成機油 5W-30（1L）",
    "原廠規格機油濾芯",
    "前輪煞車來令片組",
    "後輪煞車來令片組",
    "空氣濾芯",
    "冷氣濾網",
    "長效型水箱精（1L）",
    "免保養電瓶 55D23L",
    "銥合金火星塞",
    "自動變速箱油（1L）",
    "雨刷組 26 / 16 吋",
    "煞車油 DOT4（1L）",
  ];
  const appointments: Database["appointments"] = Array.from(
    { length: 13 },
    (_, i) => ({
      id: `appointment-${i + 1}`,
      customerId: customers[i % 12].id,
      vehicleId: vehicles[i % 12].id,
      service: titles[i % 14],
      date: shiftDate(today, i < 5 ? 0 : Math.floor((i - 3) / 2)),
      time: ["09:00", "10:30", "13:30", "14:30", "16:00"][i % 5],
      duration: i === 2 ? 120 : 60,
      technician: technicians[i % 4],
      status: i === 1 ? "Checked in" : "Confirmed",
      notes: "請於預約時間前十分鐘到場。",
    }),
  );
  return {
    version: DATABASE_VERSION,
    today,
    customers,
    vehicles,
    workOrders,
    invoices,
    appointments,
    replica: createReplicaSeed(
      { customers, vehicles, invoices, workOrders },
      today,
    ),
    parts: partNames.map((name, i) => ({
      id: `part-${i + 1}`,
      sku: `PT-${String(1001 + i)}`,
      name,
      category: [
        "Fluids",
        "Filters",
        "Brakes",
        "Brakes",
        "Filters",
        "Filters",
        "Fluids",
        "Electrical",
        "Engine",
        "Fluids",
        "Accessories",
        "Fluids",
      ][i],
      supplier: ["和泰汽車材料", "台灣車材供應商", "信義汽材行"][i % 3],
      stock: [42, 18, 3, 12, 8, 2, 24, 3, 32, 16, 9, 14][i],
      minimum: i === 7 ? 5 : 6,
      cost: [280, 120, 1200, 950, 180, 220, 160, 2200, 280, 320, 350, 180][i],
      price: [480, 250, 2400, 1900, 450, 550, 350, 3600, 650, 640, 750, 380][i],
    })),
    payments: invoices
      .filter((i) => i.paid > 0)
      .map((i, index) => ({
        id: `payment-${index}`,
        invoiceId: i.id,
        amount: i.paid,
        method: index % 2 ? "Credit card" : "Bank transfer",
        createdAt: i.paidAt ?? i.createdAt,
      })),
    settings: {
      name: "台北信義汽車",
      owner: "林志明",
      email: "service@example.com",
      phone: "02-2720-6688",
      address: "臺北市信義區松仁路168號",
      laborRate: 1200,
    },
  };
}
