import { validBookingDate } from "@/lib/booking";
import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import {
  customerCreditLedger,
  type CustomerCreditEntry,
} from "@/lib/customer-credit";
import { roundMoney } from "@/lib/payments";
import { localDate, shiftDate } from "@/lib/format";
import { vehicleOdometerUnit, serviceDistanceInterval } from "@/lib/odometer";
const base = "*/api/v1";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
export const detailHubHandlers = [
  http.get(`${base}/customers/:id/credit`, ({ params }) => {
    const db = getDatabase(),
      customer = db.customers.find((row) => row.id === params.id);
    return customer
      ? HttpResponse.json({
          balance: Number(customer.credit || 0),
          entries: customerCreditLedger(db, customer.id),
        })
      : fail("Record not found.", 404);
  }),
  http.post(`${base}/customers/:id/credit`, async ({ params, request }) => {
    const db = getDatabase(),
      customer = db.customers.find((row) => row.id === params.id);
    if (!customer) return fail("Record not found.", 404);
    const body = (await request.json()) as CustomerCreditEntry;
    const entries = (db.replica.customerCredits ??= []);
    const previous = entries.find(
      (row) =>
        row.requestId === body.requestId && row.customerId === customer.id,
    );
    if (previous) return HttpResponse.json(previous);
    const balance = roundMoney(
      Number(customer.credit || 0) + Number(body.amount),
    );
    if (
      !body.requestId ||
      !Number.isFinite(body.amount) ||
      !roundMoney(body.amount) ||
      balance < 0 ||
      !body.reason?.trim() ||
      !validBookingDate(body.date)
    )
      return fail("Enter a valid credit adjustment, date and reason.");
    const entry: CustomerCreditEntry = {
      id: crypto.randomUUID(),
      customerId: customer.id,
      amount: roundMoney(body.amount),
      source: "Adjustment",
      date: body.date,
      reason: body.reason.trim(),
      requestId: body.requestId,
    };
    entries.push(entry);
    customer.credit = balance;
    saveDatabase(db);
    return HttpResponse.json(entry, { status: 201 });
  }),
  http.get(`${base}/vehicles/:id/nhtsa`, ({ params }) => {
    const db = getDatabase(),
      vehicle = db.vehicles.find((row) => row.id === params.id);
    if (!vehicle) return fail("Record not found.", 404);
    return HttpResponse.json({
      source: "NHTSA",
      mock: true,
      vehicleId: vehicle.id,
      vin: vehicle.vin,
      make: vehicle.make,
      model: vehicle.model,
      year: vehicle.year,
      engine: vehicle.engine || "2.0L 直列四缸（示範）",
      transmission: vehicle.transmission || "Automatic",
      drivenWheels: vehicle.drivenWheels || "FWD",
      category: vehicle.category || "示範乘用車",
      doors: vehicle.doors || 4,
    });
  }),
  http.get(`${base}/vehicles/:id/history`, ({ params }) => {
    const db = getDatabase(),
      vehicle = db.vehicles.find((row) => row.id === params.id);
    if (!vehicle) return fail("Record not found.", 404);
    const history = db.workOrders
      .filter((row) => row.vehicleId === vehicle.id)
      .map((row) => ({
        id: row.id,
        date: row.createdAt,
        title: row.title,
        mileage: row.odoIn ?? vehicle.mileage,
        unit: vehicleOdometerUnit(db, vehicle),
        shop: db.settings.name,
        workOrderId: row.id,
      }));
    history.push({
      id: `carfax-${vehicle.id}`,
      date: shiftDate(vehicle.createdAt || localDate(), -180),
      title: "定期保養與車況檢查（示範紀錄）",
      mileage: Math.max(
        0,
        vehicle.mileage -
          serviceDistanceInterval(vehicleOdometerUnit(db, vehicle)),
      ),
      unit: vehicleOdometerUnit(db, vehicle),
      shop: "安心汽車保修廠（示範）",
      workOrderId: "",
    });
    return HttpResponse.json({
      source: "Carfax",
      mock: true,
      vehicleId: vehicle.id,
      history: history.sort((a, b) => b.date.localeCompare(a.date)),
    });
  }),
];
