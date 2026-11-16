import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { requestActor } from "./access";
import { getDatabase } from "./database";
import { hasAccess } from "@/lib/session";
import {
  customerAssistTools,
  vehicleAssistTools,
  type AssistSample,
  type AssistResource,
} from "@/lib/record-assists";
import type { RecordValue } from "@/lib/replica";
const base = "*/api/v1/crm-assists";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
const contacts: AssistSample[] = [
  {
    id: "contact-lin",
    label: "林怡萱 · 0912-345-678",
    values: {
      name: "林怡萱",
      phone: "0912345678",
      email: "yixuan@example.com, office@example.com",
      companyName: "怡萱設計工作室",
      taxId: "24567890",
      address: "臺北市信義區松仁路58號",
      city: "信義區",
      state: "臺北市",
      zip: "110",
      latitude: 25.0331,
      longitude: 121.5682,
      source: "示範聯絡人",
    },
  },
  {
    id: "contact-huang",
    label: "黃柏宇 · 0922-668-899",
    values: {
      name: "黃柏宇",
      phone: "0922668899",
      email: "boyu@example.com",
      address: "新北市板橋區文化路一段168號",
      city: "板橋區",
      state: "新北市",
      zip: "220",
      latitude: 25.0215,
      longitude: 121.4658,
      source: "示範聯絡人",
    },
  },
  {
    id: "contact-chen",
    label: "陳佳蓉 · 0933-778-811",
    values: {
      name: "陳佳蓉",
      phone: "0933778811",
      email: "jiarong@example.com",
      address: "桃園市桃園區中正路88號",
      city: "桃園區",
      state: "桃園市",
      zip: "330",
      latitude: 24.9915,
      longitude: 121.3139,
      source: "示範聯絡人",
    },
  },
];
const vehicles: AssistSample[] = [
  {
    id: "car-toyota",
    label: "2022 Toyota Corolla Altis · ABE-8822",
    values: {
      vin: "DEMO0000000001001",
      plate: "ABE-8822",
      type: "Passenger",
      year: 2022,
      make: "Toyota",
      model: "Corolla Altis",
      trim: "豪華型",
      transmission: "CVT",
      drivenWheels: "FWD",
      engine: "1.8L 汽油引擎",
      category: "四門轎車",
      doors: 4,
    },
  },
  {
    id: "car-honda",
    label: "2023 Honda CR-V · BKV-3388",
    values: {
      vin: "DEMO0000000001002",
      plate: "BKV-3388",
      type: "Passenger",
      year: 2023,
      make: "Honda",
      model: "CR-V",
      trim: "尊榮型",
      transmission: "CVT",
      drivenWheels: "AWD",
      engine: "1.5L 渦輪汽油引擎",
      category: "休旅車",
      doors: 5,
    },
  },
  {
    id: "car-ford",
    label: "2021 Ford Focus · BNV-5566",
    values: {
      vin: "DEMO0000000001003",
      plate: "BNV-5566",
      type: "Passenger",
      year: 2021,
      make: "Ford",
      model: "Focus",
      trim: "運動型",
      transmission: "Automatic",
      drivenWheels: "FWD",
      engine: "1.5L 汽油引擎",
      category: "五門掀背車",
      doors: 5,
    },
  },
];
function resourceAllowed(resource: string, tool = "") {
  const permissionModule = resource === "customers" ? "Customers" : "Vehicles";
  const actor = requestActor();
  return (
    ["customers", "vehicles"].includes(resource) &&
    (hasAccess(actor, permissionModule, "Create") ||
      hasAccess(actor, permissionModule, "Edit") ||
      (["navigate", "call"].includes(tool) &&
        hasAccess(actor, permissionModule, "View")))
  );
}
function samples(resource: AssistResource) {
  return resource === "customers" ? contacts : vehicles;
}
export const crmAssistHandlers = [
  http.get(`${base}/:resource/samples`, ({ params, request }) => {
    const resource = String(params.resource),
      tool = new URL(request.url).searchParams.get("tool") || "";
    if (!resourceAllowed(resource, tool))
      return fail("Your role does not allow this action.", 403);
    return HttpResponse.json(samples(resource as AssistResource));
  }),
  http.post(`${base}/:resource/lookup`, async ({ params, request }) => {
    const resource = String(params.resource);
    const body = (await request.json()) as {
      tool: string;
      sampleId?: string;
      input?: string;
      imageName?: string;
      values?: Record<string, RecordValue>;
    };
    if (!resourceAllowed(resource, body.tool))
      return fail("Your role does not allow this action.", 403);
    const allowed =
      resource === "customers" ? customerAssistTools : vehicleAssistTools;
    if (!(allowed as readonly string[]).includes(body.tool))
      return fail("Choose a valid lookup tool.");
    const sample =
      samples(resource as AssistResource).find(
        (row) => row.id === body.sampleId,
      ) || samples(resource as AssistResource)[0];
    let values: Record<string, RecordValue> = { ...sample.values };
    const input = String(body.input || "").trim();
    const details = ["本結果由本機示範資料產生，請確認後再套用。"];
    if (body.tool === "call") {
      if (!input) return fail("Enter a phone number first.");
      return HttpResponse.json({
        tool: body.tool,
        source: "Demo",
        values: {},
        details: [
          "模擬撥號至 " + input,
          "示範通話已接通，請與車主確認維修及交車時間。",
        ],
      });
    }
    if (body.tool === "navigate") {
      const address = String(body.values?.address || input);
      if (!address) return fail("Enter an address first.");
      return HttpResponse.json({
        tool: body.tool,
        source: "Demo",
        values: {},
        details: [
          "目的地 · " + address,
          "示範路線約 3.8 公里，預估 12 分鐘。",
          "從維修廠出發，沿主要道路前往目的地。",
          "抵達後請依車主指定位置停車。",
        ],
      });
    }
    if (body.tool === "address") {
      if (!input) return fail("Enter an address first.");
      values = {
        address: input,
        city: String(body.values?.city || sample.values.city),
        state: String(body.values?.state || sample.values.state),
        zip: String(body.values?.zip || sample.values.zip),
        latitude: sample.values.latitude,
        longitude: sample.values.longitude,
      };
      details.push("已取得示範地址與 GPS 座標。");
    }
    if (resource === "vehicles") {
      const vin = input.toUpperCase();
      if (body.tool === "decode-vin" && !/^[A-Z0-9]{8,17}$/.test(vin))
        return fail("Enter a VIN containing 8 to 17 letters or numbers.");
      if (body.tool === "decode-plate" && !input)
        return fail("Enter a license plate first.");
      const existing =
        body.tool === "decode-vin"
          ? getDatabase().vehicles.find((row) => row.vin.toUpperCase() === vin)
          : body.tool === "decode-plate"
            ? getDatabase().vehicles.find(
                (row) => row.plate.toUpperCase() === input.toUpperCase(),
              )
            : undefined;
      if (existing)
        values = Object.fromEntries(
          [
            "vin",
            "plate",
            "type",
            "year",
            "make",
            "model",
            "trim",
            "transmission",
            "drivenWheels",
            "engine",
            "category",
            "doors",
          ]
            .filter(
              (key) => existing[key as keyof typeof existing] !== undefined,
            )
            .map((key) => [key, existing[key as keyof typeof existing]]),
        ) as Record<string, RecordValue>;
      if (["scan-vin", "extract-vin"].includes(body.tool))
        values = { vin: sample.values.vin };
      else if (["scan-plate", "detect-plate"].includes(body.tool))
        values = { plate: sample.values.plate };
      else if (body.tool === "decode-vin") {
        values.vin = vin;
        delete values.plate;
      } else if (body.tool === "decode-plate")
        values.plate = input.toUpperCase();
      else if (body.tool === "selector") {
        delete values.vin;
        delete values.plate;
      }
      details.push("車輛規格已由示範車籍資料庫比對。");
    }
    if (body.imageName) details.push("參考圖片 · " + body.imageName);
    return HttpResponse.json({
      tool: body.tool,
      source: "Demo",
      values,
      details,
    });
  }),
];
