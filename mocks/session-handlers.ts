import { addActivity } from "@/lib/activity";
import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { readSession } from "./access";

export const sessionHandlers = [
  http.get("*/api/v1/session", ({ request }) => {
    const session = readSession(request);
    if (session) saveDatabase(getDatabase());
    return HttpResponse.json(session);
  }),
  http.get("*/api/v1/session/users", () =>
    HttpResponse.json(
      getDatabase()
        .replica.records.users.filter((row) => row.active)
        .map((row) => ({
          id: row.id,
          name: row.name,
          role:
            getDatabase().replica.records.roles.find(
              (role) => role.id === row.roleId,
            )?.name || "",
          demoPin:
            row.demoPinHint && row.demoPinHint === row.pin
              ? String(row.demoPinHint)
              : row.id === "users-1" && row.pin === "1234"
                ? "1234"
                : row.id === "users-2" && row.pin === "5678"
                  ? "5678"
                  : "",
        })),
    ),
  ),
  http.post("*/api/v1/session/login", async ({ request }) => {
    const body = (await request.json()) as { userId: string; pin: string };
    const db = getDatabase();
    const user = db.replica.records.users.find(
      (row) => row.id === body.userId && row.active && row.pin === body.pin,
    );
    if (!user)
      return HttpResponse.json(
        { message: "The PIN is incorrect or the user is inactive." },
        { status: 422 },
      );
    const token = crypto.randomUUID();
    db.replica.sessions ??= [];
    db.replica.sessions.push({
      token,
      userId: user.id,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      activityOn: "Web",
    });
    db.replica.sessions = db.replica.sessions.slice(-100);
    db.replica.records.activity.unshift({
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      user: String(user.name),
      role: String(
        db.replica.records.roles.find((row) => row.id === user.roleId)?.name ||
          "",
      ),
      action: "使用者已登入",
      scope: "Team",
      resource: "Users",
      status: "Completed",
    });
    saveDatabase(db);
    return HttpResponse.json({ token });
  }),
  http.post("*/api/v1/session/logout", ({ request }) => {
    const db = getDatabase();
    const row = db.replica.sessions?.find(
      (row) => row.token === request.headers.get("x-demo-session"),
    );
    if (row && !row.endedAt) {
      row.endedAt = new Date().toISOString();
      row.endedBy = String(
        db.replica.records.users.find((user) => user.id === row.userId)?.name ||
          "",
      );
      addActivity(db, {
        user: row.endedBy,
        action: "使用者已登出",
        resource: "Users",
      });
    }
    saveDatabase(db);
    return HttpResponse.json({ signedOut: true });
  }),
];
