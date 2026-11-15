import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { requestActor } from "./access";

const base = "*/api/v1";
const failure = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
export const workspaceSettingsHandlers = [
  http.patch(`${base}/view-preferences/:id`, async ({ params, request }) => {
    const body = (await request.json()) as { columns: string[] };
    if (
      !Array.isArray(body.columns) ||
      !body.columns.length ||
      body.columns.length > 100 ||
      body.columns.some(
        (key) => typeof key !== "string" || !/^[\w-]+$/.test(key),
      )
    )
      return failure("Choose at least one valid column.");
    const db = getDatabase(),
      user = requestActor()!.userId;
    db.replica.viewPreferences ??= {};
    db.replica.viewPreferences[user] ??= {};
    db.replica.viewPreferences[user][String(params.id)] = [
      ...new Set(body.columns),
    ];
    saveDatabase(db);
    return HttpResponse.json({ columns: body.columns });
  }),
  http.post(`${base}/account/reset-columns`, () => {
    const db = getDatabase();
    for (const preferences of Object.values(db.replica.viewPreferences || {}))
      for (const key of ["customers", "vehicles", "work-orders"])
        delete preferences[key];
    saveDatabase(db);
    return HttpResponse.json({ restored: true });
  }),
  http.post(`${base}/account/password-reset`, async ({ request }) => {
    const body = (await request.json()) as { email: string };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email)))
      return failure("Enter a valid email address.");
    const db = getDatabase();
    db.replica.preferences.passwordResetAt = new Date().toISOString();
    saveDatabase(db);
    return HttpResponse.json({ status: "Sent" });
  }),
  http.post(`${base}/account/delete-request`, async ({ request }) => {
    const body = (await request.json()) as { confirmation: string };
    if (body.confirmation !== "DELETE")
      return failure("Type DELETE to confirm the mock deletion request.");
    const db = getDatabase();
    db.replica.preferences.accountDeletionRequestedAt =
      new Date().toISOString();
    saveDatabase(db);
    return HttpResponse.json({ status: "Deletion requested" });
  }),
];
