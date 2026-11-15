"use client";

import { createContext, useContext, useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import useSWR from "swr";
import { LockKeyhole, LogIn } from "lucide-react";
import { api } from "@/lib/api";
import { setSessionToken, type DemoSession } from "@/lib/session";
import { Field } from "./ui";
import { useI18n } from "./i18n-provider";
import { LoadingWorkspace, useWorkspace } from "./workspace-provider";
import { LanguageSelect } from "./language-select";

interface SessionContextValue {
  session: DemoSession | null;
  switchUser: () => Promise<void>;
}
const SessionContext = createContext<SessionContextValue>({
  session: null,
  switchUser: async () => {},
});
export const useSession = () => useContext(SessionContext);

function PinLogin({ onLogin }: { onLogin: () => Promise<unknown> }) {
  const { t } = useI18n();
  const { db, reload } = useWorkspace();
  const { data: users, error: loadError } = useSWR<
    { id: string; name: string; role: string; demoPin: string }[]
  >("login-users", () =>
    api<{ id: string; name: string; role: string; demoPin: string }[]>(
      "/session/users",
    ),
  );
  const [userId, setUserId] = useState("");
  const [pin, setPin] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = users?.find((row) => row.id === userId);
  return (
    <main className="pin-screen">
      <section className="panel pin-card">
        <div className="pin-brand">
          <span className="brand">
            ari<span>.</span>
          </span>
          <LanguageSelect />
        </div>
        <LockKeyhole size={28} />
        <h1>{t("Select your user")}</h1>
        <p className="muted">{db.settings.name}</p>
        <form
          action="/api/v1/session/login"
          method="post"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            try {
              const result = await api<{ token: string }>("/session/login", {
                method: "POST",
                body: JSON.stringify({ userId, pin }),
              });
              setSessionToken(result.token);
              await reload();
              await onLogin();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Could not sign in.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label={t("User")}>
            <select
              name="userId"
              required
              value={userId}
              onChange={(event) => {
                setUserId(event.target.value);
                setPin("");
                setError("");
              }}
            >
              <option value="">{t("Select…")}</option>
              {users?.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} · {row.role}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("PIN / passcode")}>
            <input
              name="pin"
              type={visible ? "text" : "password"}
              autoComplete="current-password"
              inputMode="numeric"
              required
              value={pin}
              onChange={(event) => setPin(event.target.value)}
            />
          </Field>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={visible}
              onChange={(event) => setVisible(event.target.checked)}
            />
            {t("Show PIN")}
          </label>
          {selected?.demoPin && (
            <p className="empty-hint">
              {t("Demo PIN is {pin}", { pin: selected.demoPin })}
            </p>
          )}
          {(error || loadError) && (
            <p className="form-error" role="alert">
              {t(error || "Could not load users.")}
            </p>
          )}
          <button
            type="submit"
            className="button primary"
            disabled={busy || !users}
          >
            <LogIn size={16} />
            {t(busy ? "Signing in…" : "Sign in")}
          </button>
        </form>
      </section>
    </main>
  );
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    data: session,
    error,
    mutate,
  } = useSWR<DemoSession | null>("demo-session", () => api("/session"), {
    revalidateOnFocus: true,
    errorRetryCount: 1,
  });
  useEffect(() => {
    const expire = () => {
      setSessionToken("");
      void mutate(null, { revalidate: false });
    };
    window.addEventListener("ari-session-expired", expire);
    return () => window.removeEventListener("ari-session-expired", expire);
  }, [mutate]);
  const { reload } = useWorkspace();
  useEffect(() => {
    if (!session?.userId) return;
    const process = () => {
      void api<{ processed: number }>("/notifications/process", {
        method: "POST",
        body: "{}",
      })
        .then((result) => {
          if (result.processed) void reload();
        })
        .catch(() => {});
    };
    process();
    const timer = setInterval(process, 60000);
    return () => clearInterval(timer);
  }, [session?.userId, reload]);
  const publicPage = /^\/(booking|client-portal)\//.test(pathname);
  if (!publicPage && session === undefined && !error)
    return <LoadingWorkspace />;
  const switchUser = async () => {
    await api("/session/logout", { method: "POST" });
    setSessionToken("");
    await mutate(null);
  };
  return (
    <SessionContext value={{ session: session || null, switchUser }}>
      {!publicPage && !session ? (
        <PinLogin onLogin={() => mutate()} />
      ) : (
        children
      )}
    </SessionContext>
  );
}
