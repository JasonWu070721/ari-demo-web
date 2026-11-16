import {
  normalizeOdometerUnit,
  serviceDistanceInterval,
  odometerUnitText,
  type OdometerUnit,
} from "./odometer";
import type { Vehicle } from "./types";
import { shiftDate } from "./format";

export const carmdSections = [
  "VIN information",
  "Maintenance",
  "Upcoming maintenance",
  "Full maintenance",
  "Recalls",
  "Repair",
  "TSB",
  "Warranty",
  "OBD Location",
] as const;
export type CarmdSection = (typeof carmdSections)[number];
export interface VehicleReport {
  vehicleId: string;
  vin: string;
  odometer: number;
  unit: OdometerUnit;
  section: CarmdSection;
  generatedAt: string;
  cached: boolean;
  entries: {
    id: string;
    title: string;
    fields: [string, string][];
    notes: string;
  }[];
}
export function sampleVehicleReport(
  vehicle: Vehicle,
  section: CarmdSection,
  today: string,
  unit: OdometerUnit = normalizeOdometerUnit(vehicle.odoUnit),
): VehicleReport {
  const interval = serviceDistanceInterval(unit);
  const unitText = odometerUnitText(unit);
  const nextMileage = Math.ceil((vehicle.mileage + 1) / interval) * interval;
  const entries: Record<CarmdSection, VehicleReport["entries"]> = {
    "VIN information": [
      {
        id: "vin",
        title: `${vehicle.year} ${vehicle.make} ${vehicle.model}`,
        fields: [
          ["VIN", vehicle.vin],
          ["Engine", vehicle.engine || "2.0L 直列四缸（示範）"],
          ["Transmission", vehicle.transmission || "自動排檔"],
          ["Driven wheels", vehicle.drivenWheels || "前輪驅動"],
          ["Plate", vehicle.plate],
        ],
        notes: "車輛識別資訊由本地示範車籍資料產生。",
      },
    ],
    Maintenance: [
      {
        id: "service-oil",
        title: "機油與濾芯定期保養",
        fields: [
          ["Interval", `每 ${interval.toLocaleString()} ${unitText} / 6 個月`],
          [
            "Current mileage",
            `${vehicle.mileage.toLocaleString()} ${unitText}`,
          ],
          ["Estimated labor", "1.0 小時"],
        ],
        notes: "檢查油水、外觀滲漏、胎壓與底盤，完成後記錄保養里程。",
      },
      {
        id: "service-brakes",
        title: "煞車與輪胎檢查",
        fields: [
          ["Interval", `每 ${(interval * 2).toLocaleString()} ${unitText}`],
          ["Estimated labor", "0.5 小時"],
        ],
        notes: "記錄煞車片厚度、輪胎磨耗與車主描述的異音。",
      },
    ],
    "Full maintenance": [
      ...Array.from({ length: 6 }, (_, index) => ({
        id: `full-maintenance-${index}`,
        title: index % 2 ? "油水、濾芯與輪胎檢查" : "定期保養與安全檢查",
        fields: [
          [
            "Interval",
            `${((index + 1) * interval).toLocaleString()} ${unitText}`,
          ],
          ["Estimated labor", index % 2 ? "1.5 小時" : "1.0 小時"],
        ] as [string, string][],
        notes: "依示範保養週期檢查油水、胎紋、煞車及底盤並記錄檢查結果。",
      })),
    ],
    "Upcoming maintenance": [
      {
        id: "upcoming-oil",
        title: "下次定期保養",
        fields: [
          ["Due mileage", `${nextMileage.toLocaleString()} ${unitText}`],
          [
            "Distance remaining",
            `${(nextMileage - vehicle.mileage).toLocaleString()} ${unitText}`,
          ],
          ["Due date", shiftDate(today, 90)],
        ],
        notes: "建議項目包含機油、濾芯與油水檢查，可轉入服務提醒。",
      },
      {
        id: "upcoming-coolant",
        title: "冷卻系統檢查",
        fields: [
          [
            "Due mileage",
            `${(nextMileage + interval * 2).toLocaleString()} ${unitText}`,
          ],
          ["Due date", shiftDate(today, 180)],
        ],
        notes: "檢查冷卻液液位、軟管外觀及維修紀錄。",
      },
    ],
    Recalls: [
      {
        id: "recall-demo-2026-01",
        title: "示範召回 R-2026-01 · 安全帶預縮器檢查",
        fields: [
          ["Campaign", "R-2026-01"],
          ["Status", "待確認完成狀態"],
          ["Published", shiftDate(today, -45)],
        ],
        notes: "示範車輛須確認零件批號，服務顧問會記錄車主通知與回廠時間。",
      },
    ],
    Repair: [
      {
        id: "repair-misfire",
        title: "引擎怠速不穩診斷",
        fields: [
          ["DTC code", "P0300"],
          ["Estimated labor", "1.5 小時"],
          ["Parts estimate", "NT$1,200–3,600（示範）"],
        ],
        notes: "建立初始故障碼與凍結畫格紀錄，再依逐項檢查結果建立維修報價。",
      },
      {
        id: "repair-battery",
        title: "電瓶與充電系統檢查",
        fields: [
          ["DTC code", "P0562"],
          ["Estimated labor", "0.5 小時"],
        ],
        notes: "記錄靜態電壓、起動壓降與充電電壓，將檢測數據附於施工單。",
      },
    ],
    TSB: [
      {
        id: "tsb-demo-001",
        title: "TSB-DEMO-001 · 冷車怠速震動",
        fields: [
          ["System", "引擎控制"],
          ["Published", shiftDate(today, -30)],
          ["Reference", "ARI-DEMO-TSB-001"],
        ],
        notes:
          "保留冷車與暖車的故障條件、轉速及燃油修正比較結果，再安排後續檢查。",
      },
      {
        id: "tsb-demo-002",
        title: "TSB-DEMO-002 · 電瓶更換後設定",
        fields: [
          ["System", "車身電系"],
          ["Published", shiftDate(today, -15)],
        ],
        notes: "記錄電瓶規格、車輛設定與完成檢查的技師。",
      },
    ],
    Warranty: [
      {
        id: "warranty-basic",
        title: "基本車輛保固（示範）",
        fields: [
          ["Coverage", "3 年 / 100,000 公里"],
          [
            "Status",
            vehicle.mileage > 100000
              ? "里程已超過示範保固範圍"
              : "待確認起始日期",
          ],
          [
            "Current mileage",
            `${vehicle.mileage.toLocaleString()} ${unitText}`,
          ],
        ],
        notes: "此頁提供示範保固欄位與查閱流程。",
      },
      {
        id: "warranty-repair",
        title: "本店維修保固（示範）",
        fields: [["Coverage", "施工項目 6 個月 / 10,000 公里"]],
        notes: "保固項目與施工單維修內容一併保存。",
      },
    ],
    "OBD Location": [
      {
        id: "obd-port",
        title: "OBD-II 診斷接頭位置",
        fields: [
          ["Location", "駕駛座左下方儀表板內側"],
          ["Access", "移開接頭保護蓋即可操作"],
          ["Connector", "16-pin SAE J1962（示範車型）"],
        ],
        notes: "接頭位於方向盤下方、駕駛座膝部附近的示範位置。",
      },
    ],
  };
  return {
    vehicleId: vehicle.id,
    vin: vehicle.vin,
    odometer: vehicle.mileage,
    unit,
    section,
    generatedAt: new Date().toISOString(),
    cached: false,
    entries: entries[section],
  };
}

export const obdDevices = [
  {
    id: "elm327-bt",
    name: "一號診斷器 ELM327",
    transport: "Bluetooth",
    protocol: "ISO 15765-4 CAN",
    address: "DE:MO:00:01",
  },
  {
    id: "obd-wifi",
    name: "二號診斷器 Wi-Fi",
    transport: "Wi-Fi",
    protocol: "ISO 9141-2",
    address: "192.0.2.10",
  },
  {
    id: "obd-usb",
    name: "工作站 USB 診斷器",
    transport: "USB",
    protocol: "ISO 15765-4 CAN",
    address: "DEMO-USB-03",
  },
];
export const obdMetrics = [
  {
    id: "rpm",
    pid: "010C",
    name: "引擎轉速",
    category: "Engine",
    unit: "rpm",
    max: 6000,
  },
  {
    id: "coolant",
    pid: "0105",
    name: "冷卻液溫度",
    category: "Engine",
    unit: "°C",
    max: 120,
  },
  {
    id: "intake",
    pid: "010F",
    name: "進氣溫度",
    category: "Engine",
    unit: "°C",
    max: 90,
  },
  {
    id: "throttle",
    pid: "0111",
    name: "節氣門開度",
    category: "Engine",
    unit: "%",
    max: 100,
  },
  {
    id: "voltage",
    pid: "0142",
    name: "控制模組電壓",
    category: "Electrical",
    unit: "V",
    max: 16,
  },
  {
    id: "speed",
    pid: "010D",
    name: "車輛速度",
    category: "Vehicle",
    unit: "km/h",
    max: 180,
  },
  {
    id: "load",
    pid: "0104",
    name: "計算引擎負載",
    category: "Engine",
    unit: "%",
    max: 100,
  },
  {
    id: "fuel",
    pid: "012F",
    name: "油箱存量",
    category: "Vehicle",
    unit: "%",
    max: 100,
  },
];
export interface ObdSession {
  vehicleId: string;
  deviceId: string;
  connected: boolean;
  metrics: string[];
}
export interface ObdReading {
  values: Record<string, number>;
  codes: string[];
  sampledAt: string;
}
export interface LaborGuide {
  source?: string;
  id: string;
  name: string;
  description: string;
  category: string;
  hours: number;
  price: number;
  parts: {
    id: string;
    name: string;
    sku: string;
    quantity: number;
    price: number;
    cost: number;
  }[];
  steps: { title: string; detail: string; tools: string }[];
}
