import type { Database } from "./types";
import { localDate } from "./format";

export const bookingVehicleTypes = [
  "Passenger Car",
  "MPV",
  "Low Speed Vehicle",
  "Incomplete Vehicle",
  "Off Road Vehicle",
  "Motorcycle",
  "Trailer",
  "Truck",
  "Bus",
  "Boat",
  "RV/Motorhome",
  "ATV",
  "UTV/Side-by-Side",
  "Snowmobile",
  "Personal Watercraft/Jet Ski",
  "Heavy Equipment",
  "Agricultural Tractor",
  "Golf Cart",
  "E-bike/Electric Scooter",
];
export const bookingWeekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
export interface BookingField {
  id: string;
  key: string;
  label: string;
  type: "text" | "email" | "tel" | "number" | "textarea";
  visible: boolean;
  required: boolean;
  custom: boolean;
}
export interface BookingDay {
  day: number;
  open: boolean;
  from: string;
  to: string;
  lunchFrom: string;
  lunchTo: string;
}
export interface BookingConfiguration {
  version: number;
  fields: BookingField[];
  vehicleTypes: string[];
  calendar: BookingDay[];
  daysOff: string[];
  capacity: number;
  slotMinutes: number;
  advanceHours: number;
  multiDayDisplay: boolean;
  smartDuration: boolean;
  allowCustomService: boolean;
  serviceHeadline: string;
  serviceIds: string[];
  contacts: { id: string; type: string; label: string; value: string }[];
  accentColor: string;
  fontColor: string;
  backgroundImage: string;
  oldBookingPage: boolean;
}
const standardFields: [string, string, BookingField["type"]][] = [
  ["name", "Name", "text"],
  ["phone", "Phone", "tel"],
  ["make", "Make", "text"],
  ["email", "Email", "email"],
  ["address", "Address", "text"],
  ["model", "Model", "text"],
  ["year", "Year", "number"],
  ["mileage", "Mileage", "number"],
  ["engine", "Engine", "text"],
  ["plate", "License plate", "text"],
  ["color", "Color", "text"],
  ["doors", "Doors", "number"],
  ["transmission", "Transmission", "text"],
  ["drivenWheels", "Driven wheels", "text"],
  ["vin", "VIN", "text"],
];
export function createBookingConfiguration(db: Database): BookingConfiguration {
  const p = db.replica.preferences;
  return {
    version: 1,
    fields: standardFields
      .map(([key, label, type]) => ({
        id: key,
        key,
        label,
        type,
        visible: ["name", "phone", "email", "make", "model", "plate"].includes(
          key,
        ),
        required:
          key === "name" ||
          (key === "phone" && p.bookingRequiredPhone !== false) ||
          (["make", "model", "plate"].includes(key) &&
            p.bookingRequiredVehicle !== false),
        custom: false,
      }))
      .concat([
        {
          id: "booking-notes",
          key: "notes",
          label: String(p.bookingCustomFields || "希望處理的問題"),
          type: "textarea",
          visible: true,
          required: false,
          custom: true,
        },
      ]),
    vehicleTypes: [...bookingVehicleTypes],
    calendar: bookingWeekdays.map((_, day) => ({
      day,
      open:
        day === 0 ? Boolean(p.sunday) : day === 6 ? Boolean(p.saturday) : true,
      from: String(p.workingFrom || "08:00"),
      to: String(p.workingTo || "17:00"),
      lunchFrom: String(p.lunchFrom || "12:00"),
      lunchTo: String(p.lunchTo || "13:00"),
    })),
    daysOff: String(p.daysOff || "")
      .split(/\s+/)
      .filter(Boolean),
    capacity: Number(p.maxAppointments || 2),
    slotMinutes: Number(p.slotMinutes || 30),
    advanceHours: Number(p.advanceHours || 0),
    multiDayDisplay: true,
    smartDuration: true,
    allowCustomService: false,
    serviceHeadline: "選擇保養與維修服務",
    serviceIds: db.replica.records.services
      .filter((row) => row.bookingEnabled !== false)
      .map((row) => row.id),
    contacts: [
      { id: "phone", type: "Phone", label: "Phone", value: db.settings.phone },
      { id: "email", type: "Email", label: "Email", value: db.settings.email },
      {
        id: "address",
        type: "Address",
        label: "Address",
        value: db.settings.address,
      },
    ],
    accentColor: "#c3f178",
    fontColor: "#1b2c24",
    backgroundImage: "",
    oldBookingPage: false,
  };
}
export function bookingConfiguration(db: Database) {
  return db.replica.booking || createBookingConfiguration(db);
}
export function validBookingDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value
  );
}
export function timeMinutes(value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}
export function validateBookingConfiguration(
  config: BookingConfiguration,
  db: Database,
) {
  if (
    !config ||
    !Array.isArray(config.fields) ||
    !Array.isArray(config.calendar) ||
    !Array.isArray(config.contacts) ||
    !Array.isArray(config.serviceIds) ||
    !Array.isArray(config.daysOff) ||
    !Array.isArray(config.vehicleTypes)
  )
    throw new Error("Choose valid booking settings.");
  const keys = config.fields.map((field) => field.key);
  if (
    new Set(keys).size !== keys.length ||
    config.fields.some(
      (field) =>
        !/^[\w-]+$/.test(field.key) ||
        !field.id ||
        !field.label.trim() ||
        !["text", "email", "tel", "number", "textarea"].includes(field.type) ||
        typeof field.visible !== "boolean" ||
        typeof field.required !== "boolean" ||
        (!field.custom && !standardFields.some(([key]) => key === field.key)),
    ) ||
    !config.fields.some(
      (field) => field.key === "name" && field.visible && field.required,
    ) ||
    standardFields.some(([key]) => !keys.includes(key))
  )
    throw new Error("Keep the name field required and use unique field names.");
  if (
    config.calendar.length !== 7 ||
    new Set(config.calendar.map((day) => day.day)).size !== 7 ||
    config.calendar.some(
      (day) =>
        !Number.isInteger(day.day) ||
        day.day < 0 ||
        day.day > 6 ||
        typeof day.open !== "boolean" ||
        !Number.isFinite(timeMinutes(day.from)) ||
        !Number.isFinite(timeMinutes(day.to)) ||
        timeMinutes(day.from) >= timeMinutes(day.to) ||
        Boolean(day.lunchFrom) !== Boolean(day.lunchTo) ||
        (day.lunchFrom &&
          (!Number.isFinite(timeMinutes(day.lunchFrom)) ||
            !Number.isFinite(timeMinutes(day.lunchTo)) ||
            timeMinutes(day.lunchFrom) < timeMinutes(day.from) ||
            timeMinutes(day.lunchTo) > timeMinutes(day.to) ||
            timeMinutes(day.lunchFrom) >= timeMinutes(day.lunchTo))),
    )
  )
    throw new Error("Enter valid daily working hours and lunch breaks.");
  if (
    !Number.isInteger(config.capacity) ||
    config.capacity < 1 ||
    !Number.isInteger(config.slotMinutes) ||
    config.slotMinutes < 15 ||
    config.slotMinutes > 1440 ||
    !Number.isFinite(config.advanceHours) ||
    config.advanceHours < 0 ||
    config.daysOff.some((day) => !validBookingDate(day)) ||
    new Set(config.daysOff).size !== config.daysOff.length
  )
    throw new Error("Choose valid booking capacity and dates.");
  if (
    !config.vehicleTypes.length ||
    config.vehicleTypes.some((type) => !bookingVehicleTypes.includes(type)) ||
    new Set(config.vehicleTypes).size !== config.vehicleTypes.length ||
    new Set(config.serviceIds).size !== config.serviceIds.length ||
    config.serviceIds.some(
      (id) => !db.replica.records.services.some((service) => service.id === id),
    )
  )
    throw new Error("Choose valid vehicle types and services.");
  if (
    config.contacts.some(
      (contact) =>
        !contact.id ||
        !contact.label.trim() ||
        !contact.value.trim() ||
        !["Phone", "Email", "Address", "Website"].includes(contact.type),
    ) ||
    new Set(config.contacts.map((contact) => contact.id)).size !==
      config.contacts.length ||
    !/^#[0-9a-f]{6}$/i.test(config.accentColor) ||
    !/^#[0-9a-f]{6}$/i.test(config.fontColor) ||
    typeof config.backgroundImage !== "string" ||
    (config.backgroundImage &&
      !/^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/.test(
        config.backgroundImage,
      ))
  )
    throw new Error("Enter valid contact methods and booking colors.");
  for (const key of [
    "multiDayDisplay",
    "smartDuration",
    "allowCustomService",
    "oldBookingPage",
  ] as const)
    if (typeof config[key] !== "boolean")
      throw new Error("Choose valid booking settings.");
}
export function bookingSelection(
  db: Database,
  serviceIds: string[],
  customService = "",
) {
  const config = bookingConfiguration(db);
  const ids = [...new Set(serviceIds)];
  const services = ids.map((id) =>
    db.replica.records.services.find(
      (row) => row.id === id && config.serviceIds.includes(id),
    ),
  );
  if (
    services.some((row) => !row) ||
    (!services.length &&
      !(config.allowCustomService && customService.trim())) ||
    (!config.allowCustomService && customService.trim())
  )
    throw new Error("Choose an available service.");
  return {
    services: services.filter((row) => row !== undefined),
    duration:
      config.smartDuration && services.length
        ? Math.max(
            config.slotMinutes,
            Math.ceil(
              services.reduce(
                (sum, row) => sum + Number(row!.duration || 0) * 60,
                0,
              ) / config.slotMinutes,
            ) * config.slotMinutes,
          )
        : config.slotMinutes,
    total: services.reduce((sum, row) => sum + Number(row!.price || 0), 0),
  };
}
export function bookingAvailability(
  db: Database,
  date: string,
  serviceIds: string[],
  customService = "",
) {
  if (!validBookingDate(date)) throw new Error("Choose a valid booking date.");
  const config = bookingConfiguration(db);
  const selection = bookingSelection(db, serviceIds, customService);
  const day = config.calendar.find(
    (row) => row.day === new Date(`${date}T12:00:00`).getDay(),
  )!;
  const slots: { time: string; remaining: number }[] = [];
  if (!day.open || config.daysOff.includes(date) || date < localDate())
    return { ...selection, slots };
  for (
    let start = timeMinutes(day.from);
    start + selection.duration <= timeMinutes(day.to);
    start += config.slotMinutes
  ) {
    const end = start + selection.duration;
    const time = `${String(Math.floor(start / 60)).padStart(2, "0")}:${String(start % 60).padStart(2, "0")}`;
    if (
      (day.lunchFrom &&
        start < timeMinutes(day.lunchTo) &&
        end > timeMinutes(day.lunchFrom)) ||
      new Date(`${date}T${time}`).getTime() <
        Date.now() + config.advanceHours * 3600000
    )
      continue;
    // Check every existing overlap boundary, so consecutive bookings do not consume capacity twice.
    const overlaps = db.appointments.filter(
      (appointment) =>
        appointment.date <= date &&
        (appointment.endDate || appointment.date) >= date &&
        appointment.status !== "Cancelled",
    );
    const intervals = overlaps
      .map((appointment) => ({
        start:
          appointment.date === date
            ? timeMinutes(appointment.time)
            : timeMinutes(day.from),
        end:
          (appointment.endDate || appointment.date) === date
            ? timeMinutes(appointment.time) + appointment.duration
            : timeMinutes(day.to),
      }))
      .filter(
        (appointment) => appointment.start < end && appointment.end > start,
      );
    const boundaries = [
      start,
      ...intervals.map((appointment) => Math.max(start, appointment.start)),
    ];
    const peak = Math.max(
      0,
      ...boundaries.map(
        (point) =>
          intervals.filter(
            (appointment) =>
              appointment.start <= point && appointment.end > point,
          ).length,
      ),
    );
    if (peak < config.capacity)
      slots.push({ time, remaining: config.capacity - peak });
  }
  return { ...selection, slots };
}
export function applyLegacyBookingPreferences(
  db: Database,
  body: Record<string, unknown>,
) {
  const keys = [
    "workingFrom",
    "workingTo",
    "lunchFrom",
    "lunchTo",
    "saturday",
    "sunday",
    "daysOff",
    "slotMinutes",
    "maxAppointments",
    "advanceHours",
    "bookingRequiredPhone",
    "bookingRequiredVehicle",
    "bookingCustomFields",
  ];
  if (!keys.some((key) => Object.hasOwn(body, key))) return;
  const config = structuredClone(bookingConfiguration(db));
  for (const day of config.calendar) {
    for (const [key, field] of [
      ["workingFrom", "from"],
      ["workingTo", "to"],
      ["lunchFrom", "lunchFrom"],
      ["lunchTo", "lunchTo"],
    ] as const)
      if (body[key] !== undefined) day[field] = String(body[key]);
    if (day.day === 6 && body.saturday !== undefined)
      day.open = body.saturday === true;
    if (day.day === 0 && body.sunday !== undefined)
      day.open = body.sunday === true;
  }
  if (body.daysOff !== undefined)
    config.daysOff = String(body.daysOff).split(/\s+/).filter(Boolean);
  for (const [key, field] of [
    ["slotMinutes", "slotMinutes"],
    ["maxAppointments", "capacity"],
    ["advanceHours", "advanceHours"],
  ] as const)
    if (body[key] !== undefined) config[field] = Number(body[key]);
  for (const field of config.fields) {
    if (field.key === "phone" && body.bookingRequiredPhone !== undefined)
      field.required = body.bookingRequiredPhone === true;
    if (
      ["make", "model", "plate"].includes(field.key) &&
      body.bookingRequiredVehicle !== undefined
    )
      field.required = body.bookingRequiredVehicle === true;
    if (field.key === "notes" && body.bookingCustomFields !== undefined)
      field.label = String(body.bookingCustomFields || "Notes");
  }
  validateBookingConfiguration(config, db);
  db.replica.booking = { ...config, version: config.version + 1 };
}
