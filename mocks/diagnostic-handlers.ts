import { documentLineTax } from "@/lib/document-lines";
import { workflow } from "@/lib/workflow";
import { vehicleOdometerUnit } from "@/lib/odometer";
import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import {
  carmdSections,
  sampleVehicleReport,
  obdDevices,
  obdMetrics,
  type CarmdSection,
  type VehicleReport,
  type ObdSession,
  type LaborGuide,
} from "@/lib/diagnostics";
import { localDate, orderTotal } from "@/lib/format";
import { nextDocumentNumber, documentBody } from "./replica-handlers";
import {
  defaultLaborPrice,
  markedPartPrice,
  recurringTotal,
  documentDueDate,
} from "@/lib/business-rules";
import type { WorkOrder, LineItem } from "@/lib/types";
const base = "*/api/v1";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
function obdSession(): ObdSession | null {
  return JSON.parse(
    String(getDatabase().replica.preferences.obdSession || "null"),
  );
}
export function laborCatalog(source = "ARI Labor Guides"): LaborGuide[] {
  const db = getDatabase();
  return db.replica.records.services.map((row, index) => ({
    id: row.id,
    source,
    name: String(row.name),
    description:
      (source === "ProDemand"
        ? "ProDemand 示範資料 · "
        : source === "Expert Support"
          ? "專家支援示範資料 · "
          : "") + String(row.description),
    category: String(row.category),
    hours: Number(row.duration),
    price: Number(row.price),
    parts: db.parts
      .filter((part) =>
        index % 2
          ? /煞車|電瓶|輪胎/.test(part.name)
          : /機油|濾|油/.test(part.name),
      )
      .slice(0, 3)
      .map((part) => ({
        id: part.id,
        name: part.name,
        sku: part.sku,
        quantity: 1,
        price: part.price,
        cost: part.cost,
      })),
    steps: [
      {
        title: "進廠確認與檢查紀錄",
        detail: `確認車型與「${row.name}」的施工範圍，記錄車主描述及車況。`,
        tools: "車況檢查表、診斷器",
      },
      {
        title: "施工前準備",
        detail: "確認所需料件與工具，依施工單安排工作區並完成前置檢查。",
        tools: "工作燈、工具車",
      },
      {
        title: "零件拆裝與確認",
        detail:
          String(row.description) +
          "完成後檢查料件固定與裝配位置，記錄更換零件。",
        tools: "套筒、扭力工具",
      },
      {
        title: "功能測試與交車",
        detail: "完成功能測試，填寫施工結果與後續保養建議，交由服務顧問確認。",
        tools: "診斷器、交車檢查表",
      },
    ],
  }));
}
export const diagnosticHandlers = [
  http.post(`${base}/carmd/report`, async ({ request }) => {
    const body = (await request.json()) as {
      vehicleId: string;
      vin?: string;
      section: CarmdSection;
      refresh: boolean;
      requestId: string;
    };
    const db = getDatabase();
    const vehicle = db.vehicles.find((row) => row.id === body.vehicleId);
    if (!vehicle || !carmdSections.includes(body.section) || !body.requestId)
      return fail("Choose an existing vehicle and report.");
    const vin =
      body.section === "VIN information"
        ? String(body.vin || vehicle.vin)
            .trim()
            .toUpperCase()
        : vehicle.vin;
    if (!/^[A-Z0-9]{17}$/.test(vin))
      return fail("Enter a valid 17-character VIN.");
    const key = `carmd.${body.vehicleId}.${body.section}.${vehicleOdometerUnit(db, vehicle)}.${vehicle.mileage}.${vin}`;
    const previous = db.replica.preferences[key];
    if (previous && !body.refresh)
      return HttpResponse.json({
        ...JSON.parse(String(previous)),
        cached: true,
      });
    const history = JSON.parse(
      String(db.replica.preferences.creditHistory || "[]"),
    ) as { id: string; amount: number; date: string; source: string }[];
    if (history.some((row) => row.id === body.requestId) && previous)
      return HttpResponse.json(JSON.parse(String(previous)));
    const credits = Number(db.replica.preferences.diagnosticCredits ?? 25);
    if (credits < 1)
      return fail(
        "No diagnostic credits remain. Add mock credits to continue.",
      );
    const report: VehicleReport = sampleVehicleReport(
      { ...vehicle, vin },
      body.section,
      db.today,
      vehicleOdometerUnit(db, vehicle),
    );
    db.replica.preferences[key] = JSON.stringify(report);
    db.replica.preferences.diagnosticCredits = credits - 1;
    history.unshift({
      id: body.requestId,
      amount: -1,
      date: report.generatedAt,
      source: `${vehicle.plate} · ${body.section} 示範報告`,
    });
    db.replica.preferences.creditHistory = JSON.stringify(history);
    saveDatabase(db);
    return HttpResponse.json(report);
  }),
  http.get(`${base}/obd/configuration`, () =>
    HttpResponse.json({
      devices: obdDevices,
      metrics: obdMetrics,
      session: obdSession(),
    }),
  ),
  http.post(`${base}/obd/session`, async ({ request }) => {
    const body = (await request.json()) as ObdSession;
    const db = getDatabase();
    if (
      !db.vehicles.some((row) => row.id === body.vehicleId) ||
      !obdDevices.some((row) => row.id === body.deviceId)
    )
      return fail("Select a vehicle and a mock OBD device.");
    const metrics = (
      body.metrics || ["rpm", "coolant", "voltage", "speed"]
    ).filter((id) => obdMetrics.some((row) => row.id === id));
    const session: ObdSession = {
      vehicleId: body.vehicleId,
      deviceId: body.deviceId,
      connected: body.connected === true,
      metrics: [...new Set(metrics)],
    };
    db.replica.preferences.obdSession = JSON.stringify(session);
    saveDatabase(db);
    return HttpResponse.json(session);
  }),
  http.get(`${base}/obd/live`, () => {
    const session = obdSession();
    if (!session?.connected)
      return fail("Connect demo device to read trouble codes.", 409);
    const tick = Math.floor(Date.now() / 2000) % 8;
    return HttpResponse.json({
      values: {
        rpm: 780 + tick * 12,
        coolant: 88 + (tick % 3),
        voltage: 14.1 + (tick % 3) / 10,
        speed: 0,
        intake: 29 + tick,
        throttle: 8 + tick / 2,
        load: 20 + tick,
        fuel: 63,
      },
      codes: getDatabase().replica.preferences[
        `obdCleared.${session.vehicleId}`
      ]
        ? []
        : ["P0300", "P0420"],
      sampledAt: new Date().toISOString(),
    });
  }),
  http.post(`${base}/obd/clear`, () => {
    const session = obdSession();
    if (!session?.connected)
      return fail("Connect demo device to read trouble codes.", 409);
    const db = getDatabase();
    db.replica.preferences[`obdCleared.${session.vehicleId}`] = true;
    saveDatabase(db);
    return HttpResponse.json({ cleared: true });
  }),
  http.get(`${base}/labor-guides/catalog`, ({ request }) => {
    const source =
      new URL(request.url).searchParams.get("source") || "ARI Labor Guides";
    if (!["ARI Labor Guides", "ProDemand", "Expert Support"].includes(source))
      return fail("Choose valid options.");
    if (
      source === "ProDemand" &&
      !getDatabase().replica.preferences["integration.ProDemand"]
    )
      return fail("Connect the mock ProDemand account first.", 409);
    return HttpResponse.json(laborCatalog(source));
  }),
  http.post(`${base}/labor-guides/transfer`, async ({ request }) => {
    const body = (await request.json()) as {
      vehicleId: string;
      serviceId: string;
      source?: string;
      partIds: string[];
      includeLabor: boolean;
      target: string;
      requestId: string;
    };
    const db = getDatabase();
    const vehicle = db.vehicles.find((row) => row.id === body.vehicleId);
    const source = body.source || "ARI Labor Guides";
    if (!["ARI Labor Guides", "ProDemand", "Expert Support"].includes(source))
      return fail("Choose valid options.");
    if (
      source === "ProDemand" &&
      !db.replica.preferences["integration.ProDemand"]
    )
      return fail("Connect the mock ProDemand account first.", 409);
    const guide = laborCatalog(source).find((row) => row.id === body.serviceId);
    if (
      !vehicle ||
      !guide ||
      !Array.isArray(body.partIds) ||
      body.partIds.some((id) => !guide.parts.some((part) => part.id === id)) ||
      (!body.includeLabor && !body.partIds.length) ||
      !["Job Card", "Estimate"].includes(body.target) ||
      !body.requestId
    )
      return fail("Select a vehicle and labor or parts to transfer.");
    const saved = db.replica.preferences[`laborTransfer.${body.requestId}`];
    if (saved) return HttpResponse.json(JSON.parse(String(saved)));
    const items: LineItem[] = guide.parts
      .filter((row) => body.partIds.includes(row.id))
      .map((row) => ({
        id: crypto.randomUUID(),
        name: row.name,
        description: db.parts.find((part) => part.id === row.id)?.description,
        unit: db.parts.find((part) => part.id === row.id)?.unit || "件",
        partId: row.id,
        type: "Part",
        quantity: row.quantity,
        price: markedPartPrice(db, row.cost, row.price, vehicle.customerId),
        cost: row.cost,
        ...documentLineTax(db, "Part", vehicle.customerId),
      }));
    if (body.includeLabor)
      items.unshift({
        id: crypto.randomUUID(),
        name: guide.name,
        description: guide.description,
        type: "Labor",
        pricingMode: "Hourly",
        hours: guide.hours,
        rate: defaultLaborPrice(db, vehicle.customerId),
        unit: "小時",
        quantity: guide.hours,
        price: defaultLaborPrice(db, vehicle.customerId),
        ...documentLineTax(db, "Labor", vehicle.customerId),
      });
    const customer = db.customers.find((row) => row.id === vehicle.customerId);
    const taxRate = Number(db.replica.preferences.taxRate || 0);
    const charges = recurringTotal(db, orderTotal(items), taxRate);
    const document = documentBody(
      db,
      {
        kind: body.target === "Estimate" ? "Estimate" : "WorkOrder",
        customerId: vehicle.customerId,
        vehicleId: vehicle.id,
        title: guide.name,
        notes: `${source} · 由示範工時指南轉入選取的工時與零件。`,
        dueAt: documentDueDate(
          customer?.paymentTerms ||
            String(db.replica.preferences.paymentTerms || "Net 7"),
          localDate(),
        ),
        items,
        taxRate,
        other: charges.total,
        otherTax: charges.tax,
      },
      undefined,
      { draft: true },
    );
    const base = {
      ...document,
      id: crypto.randomUUID(),
      number: nextDocumentNumber(
        db,
        body.target === "Estimate" ? "Estimate" : "WorkOrder",
      ),
      createdAt: localDate(),
    };
    if (body.target === "Estimate")
      db.invoices.unshift({
        ...base,
        kind: "Estimate",
        status: "Draft",
        total: orderTotal(items, base),
        paid: 0,
      });
    else
      db.workOrders.unshift({
        ...base,
        status:
          workflow(db).columns.find((column) => column.id === "created")
            ?.status ||
          workflow(db).columns[0]?.status ||
          "Scheduled",
        technician: "",
        priority: "Normal",
      } as WorkOrder);
    if (body.target === "Job Card") workflow(db).order.unshift(base.id);
    const result = { id: base.id, target: body.target };
    db.replica.preferences[`laborTransfer.${body.requestId}`] =
      JSON.stringify(result);
    saveDatabase(db);
    return HttpResponse.json(result, { status: 201 });
  }),
];
