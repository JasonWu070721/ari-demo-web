import { readAppointmentSchedule } from "@/lib/appointment-time";
import { normalizeOdometerUnit } from "@/lib/odometer";
import { captureNotificationTemplates } from "@/lib/notifications";
import { recordLeadEvent } from "@/lib/leads";
import {
  reconcileAppointmentNotifications,
  reconcileNotifications,
} from "@/lib/notifications";
import { addActivity } from "@/lib/activity";
import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import {
  bookingAvailability,
  bookingConfiguration,
  validateBookingConfiguration,
  validBookingDate,
  type BookingConfiguration,
} from "@/lib/booking";
import { localDate } from "@/lib/format";
import type { Appointment, Customer, Vehicle } from "@/lib/types";
import type { RecordValue } from "@/lib/replica";

const base = "*/api/v1/booking";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
export const bookingHandlers = [
  http.get(`${base}/settings`, () =>
    HttpResponse.json(bookingConfiguration(getDatabase())),
  ),
  http.patch(`${base}/settings`, async ({ request }) => {
    const db = getDatabase();
    const body = (await request.json()) as {
      expectedVersion: number;
      configuration: BookingConfiguration;
      preferences?: Record<string, RecordValue>;
    };
    const current = bookingConfiguration(db);
    if (body.expectedVersion !== current.version)
      return fail(
        "These settings changed in another window. Reload before saving.",
        409,
      );
    try {
      validateBookingConfiguration(body.configuration, db);
      const allowed = new Set([
        "bookingEnabled",
        "bookingHeadline",
        "bookingSubtitle",
        "bookingPrimaryColor",
        "bookingLogoSize",
        "bookingLogo",
        "bookingPhone",
        "bookingEmail",
        "bookingAutoConfirm",
        "bookingConfirmationEmail",
        "bookingConfirmationSMS",
        "emailReminders",
        "smsReminders",
      ]);
      const preferences = body.preferences || {};
      if (Object.keys(preferences).some((key) => !allowed.has(key)))
        throw new Error("Choose valid booking settings.");
      for (const key of [
        "bookingEnabled",
        "bookingPhone",
        "bookingEmail",
        "bookingAutoConfirm",
        "bookingConfirmationEmail",
        "bookingConfirmationSMS",
        "emailReminders",
        "smsReminders",
      ])
        if (
          preferences[key] !== undefined &&
          typeof preferences[key] !== "boolean"
        )
          throw new Error("Choose valid booking settings.");
      if (
        preferences.bookingPrimaryColor !== undefined &&
        !/^#[0-9a-f]{6}$/i.test(String(preferences.bookingPrimaryColor))
      )
        throw new Error("Choose a valid brand color.");
      if (
        preferences.bookingLogoSize !== undefined &&
        (!Number.isFinite(preferences.bookingLogoSize) ||
          Number(preferences.bookingLogoSize) < 20 ||
          Number(preferences.bookingLogoSize) > 500)
      )
        throw new Error("Choose a logo size between 20 and 500.");
      if (
        preferences.bookingLogo &&
        !/^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/.test(
          String(preferences.bookingLogo),
        )
      )
        throw new Error("Choose a valid logo image.");
      if (
        preferences.bookingHeadline !== undefined &&
        !text(preferences.bookingHeadline)
      )
        throw new Error("A booking headline is required.");
      const next = structuredClone(body.configuration);
      next.version = current.version + 1;
      db.replica.booking = next;
      Object.assign(db.replica.preferences, preferences, {
        maxAppointments: next.capacity,
        slotMinutes: next.slotMinutes,
        advanceHours: next.advanceHours,
        daysOff: next.daysOff.join("\n"),
        saturday: next.calendar.find((day) => day.day === 6)!.open,
        sunday: next.calendar.find((day) => day.day === 0)!.open,
        bookingRequiredPhone: next.fields.some(
          (field) => field.key === "phone" && field.visible && field.required,
        ),
        bookingRequiredVehicle: next.fields.some(
          (field) => field.key === "make" && field.visible && field.required,
        ),
      });
      reconcileNotifications(db);
      await captureNotificationTemplates(db);
      saveDatabase(db);
      return HttpResponse.json(next);
    } catch (error) {
      return fail(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
  http.get(`${base}/availability`, ({ request }) => {
    const query = new URL(request.url).searchParams;
    try {
      const db = getDatabase();
      if (!db.replica.preferences.bookingEnabled)
        return fail("Online booking is currently disabled.");
      return HttpResponse.json(
        bookingAvailability(
          db,
          query.get("date") || "",
          query.getAll("serviceId"),
          query.get("customService") || "",
        ),
      );
    } catch (error) {
      return fail(
        error instanceof Error
          ? error.message
          : "Could not load available times.",
      );
    }
  }),
  http.post(base, async ({ request }) => {
    const db = getDatabase(),
      preferences = db.replica.preferences;
    const body = (await request.json()) as Record<string, unknown>;
    const requestId = text(body.requestId);
    const previous =
      requestId &&
      db.appointments.find(
        (appointment) => appointment.requestId === requestId,
      );
    if (previous) return HttpResponse.json(previous);
    if (body.listing === true && !preferences.publicListing)
      return fail("This shop listing is currently hidden.");
    if (!preferences.bookingEnabled)
      return fail("Online booking is currently disabled.");
    const config = bookingConfiguration(db);
    const serviceIds = Array.isArray(body.serviceIds)
      ? body.serviceIds.map(String)
      : [text(body.serviceId)].filter(Boolean);
    const date = text(body.date),
      time = text(body.time),
      customService = text(body.customService);
    try {
      if (!validBookingDate(date))
        throw new Error("Choose a valid booking date.");
      for (const field of config.fields.filter((field) => field.visible)) {
        const value =
          text(body[field.key]) ||
          (typeof body[field.key] === "number" ? String(body[field.key]) : "");
        if (field.required && !value)
          throw new Error("Complete all required fields.");
        if (
          value &&
          field.type === "email" &&
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
        )
          throw new Error("Enter a valid email address.");
        if (
          value &&
          field.type === "number" &&
          (!Number.isFinite(Number(value)) || Number(value) < 0)
        )
          throw new Error("Enter a valid non-negative number.");
      }
      const type = text(body.vehicleType) || "Passenger Car";
      if (!config.vehicleTypes.includes(type))
        throw new Error("Choose an allowed vehicle type.");
      const selection = bookingAvailability(
        db,
        date,
        serviceIds,
        customService,
      );
      if (!selection.slots.some((slot) => slot.time === time))
        return fail(
          "This time is unavailable. Choose another available time.",
          409,
        );
      const plate = text(body.plate).toUpperCase();
      const normalizedPhone = text(body.phone).replace(/\D/g, "");
      const existingCustomer = normalizedPhone
        ? db.customers.find(
            (customer) => customer.phone.replace(/\D/g, "") === normalizedPhone,
          )
        : undefined;
      const existingVehicle = plate
        ? db.vehicles.find((vehicle) => vehicle.plate.toUpperCase() === plate)
        : undefined;
      if (
        existingVehicle &&
        existingVehicle.customerId !== existingCustomer?.id
      )
        throw new Error(
          "This vehicle is already linked to another customer. Contact the shop to book.",
        );
      const customerId =
        existingCustomer?.id || `customer-${crypto.randomUUID()}`;
      const vehicleId = existingVehicle?.id || `vehicle-${crypto.randomUUID()}`;
      const customer: Customer = {
        id: customerId,
        name: text(body.name),
        phone: text(body.phone),
        email: text(body.email),
        address: text(body.address),
        notes: text(body.notes),
        tag: "New",
        source: "Online booking",
        createdAt: localDate(),
      };
      const vehicle: Vehicle = {
        id: vehicleId,
        customerId,
        make: text(body.make) || "待確認",
        model: text(body.model) || "待確認",
        plate: plate || `DEMO-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
        year: Number(body.year) || new Date().getFullYear(),
        mileage: Number(body.mileage) || 0,
        odoUnit: normalizeOdometerUnit(db.replica.preferences.odoUnit),
        vin: text(body.vin),
        type,
        engine: text(body.engine),
        color: text(body.color),
        doors: Number(body.doors) || undefined,
        transmission: text(body.transmission),
        drivenWheels: text(body.drivenWheels),
        notes: "線上預約建立，車輛資料待進廠確認。",
        createdAt: localDate(),
      };
      const extra = Object.fromEntries(
        config.fields
          .filter((field) => field.custom && field.visible)
          .map((field) => [field.label, text(body[field.key])]),
      );
      const appointment: Appointment = {
        id: `appointment-${crypto.randomUUID()}`,
        customerId,
        vehicleId,
        service: [
          ...selection.services.map((service) => String(service.name)),
          customService,
        ]
          .filter(Boolean)
          .join("、"),
        serviceIds,
        ...readAppointmentSchedule({
          date,
          time,
          duration: selection.duration,
        }),
        technician: "",
        status: preferences.bookingAutoConfirm ? "Confirmed" : "Unconfirmed",
        confirmed: preferences.bookingAutoConfirm === true,
        source: "Online",
        reminder:
          preferences.emailReminders === true ||
          preferences.smsReminders === true,
        bookingData: JSON.stringify(extra),
        notes: Object.entries(extra)
          .filter(([, value]) => value)
          .map(([label, value]) => `${label} · ${value}`)
          .join("\n"),
        requestId: requestId || crypto.randomUUID(),
        contactEmail: text(body.email),
        contactPhone: text(body.phone),
      };
      if (!existingCustomer) db.customers.unshift(customer);
      if (!existingVehicle) db.vehicles.unshift(vehicle);
      db.appointments.push(appointment);
      db.replica.records.leads.unshift({
        id: `lead-${crypto.randomUUID()}`,
        createdAt: new Date().toISOString(),
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        vehicle: `${vehicle.make} ${vehicle.model}`,
        appointmentAt: `${date}T${time}`,
        source: body.listing === true ? "ARI Shops" : "Online booking",
        status: "New",
        notes: appointment.notes,
        customerId,
        appointmentId: appointment.id,
      });
      if (body.listing === true)
        recordLeadEvent(db, {
          id: `appointment:${appointment.id}`,
          kind: "Appointment",
          date: new Date().toISOString(),
          source: "ARI Shops",
          appointmentId: appointment.id,
        });
      reconcileAppointmentNotifications(db, appointment);
      await captureNotificationTemplates(db);
      addActivity(db, {
        scope: "Client",
        user: customer.name,
        action: "已提交線上預約",
        resource: "Appointments",
        referenceId: appointment.id,
        details: appointment.service,
      });
      saveDatabase(db);
      return HttpResponse.json(appointment, { status: 201 });
    } catch (error) {
      return fail(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
];
