"use client";

import { useI18n } from "./i18n-provider";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import useSWR, { useSWRConfig } from "swr";
import { Check, LoaderCircle, X } from "lucide-react";
import { api } from "@/lib/api";
import type { CreateKind, Database, DetailSelection } from "@/lib/types";

export type WorkspaceModal =
  | {
      type: "appointment";
      id?: string;
      initial?: { customerId?: string; vehicleId?: string };
    }
  | {
      type: "edit-core";
      resource: "customers" | "vehicles" | "parts";
      id?: string;
      initial?: { customerId?: string };
    }
  | {
      type: "document";
      kind: "WorkOrder" | "Invoice" | "Estimate";
      id?: string;
      initial?: { customerId?: string; vehicleId?: string };
      draft?: import("@/lib/document-drafts").DocumentDraft;
    }
  | { type: "create"; kind: CreateKind }
  | { type: "detail"; selection: DetailSelection }
  | { type: "search" | "help" | "notifications" | "reset" }
  | null;

interface WorkspaceContextValue {
  db: Database;
  reload: () => Promise<unknown>;
  notify: (message: string) => void;
  create: (kind: CreateKind) => void;
  inspect: (kind: DetailSelection["kind"], id: string) => void;
  modal: WorkspaceModal;
  setModal: (modal: WorkspaceModal) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("Workspace provider is missing.");
  return context;
}

export function LoadingWorkspace({
  message = "Getting your workspace ready…",
  error = false,
}: {
  message?: string;
  error?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="boot-screen">
      <div className="boot-logo">
        ari<span>.</span>
      </div>
      <div className="boot-message">
        {!error && <LoaderCircle size={17} className="spin" />}
        <p>{t(message)}</p>
      </div>
      {error && (
        <button
          className="button primary"
          onClick={() => window.location.reload()}
        >
          {t("Try again")}
        </button>
      )}
      <span className="boot-caption">{t("YOUR SHOP. ALL TOGETHER.")}</span>
    </div>
  );
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const { data, error, mutate } = useSWR<Database>(
    "workspace",
    () => api<Database>("/workspace"),
    { revalidateOnFocus: false, errorRetryCount: 2 },
  );
  const { mutate: globalMutate } = useSWRConfig();
  const [modal, setModal] = useState<WorkspaceModal>(null);
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4200);
    return () => clearTimeout(timer);
  }, [toast]);
  const reload = useCallback(async () => {
    const result = await mutate();
    await globalMutate("demo-session");
    await globalMutate(
      (key) =>
        typeof key === "string" &&
        (key.startsWith("/dashboard?") ||
          key.startsWith("/reports?") ||
          key.startsWith("/time-tracking/") ||
          key.startsWith("/booking/availability?") ||
          key.startsWith("/leads/metrics?") ||
          key === "/activity/sessions"),
    );
    return result;
  }, [mutate, globalMutate]);
  useEffect(() => {
    if (
      data?.replica.preferences.liveSyncDisabled ||
      typeof BroadcastChannel === "undefined"
    )
      return;
    const channel = new BroadcastChannel("ari-demo-workspace");
    channel.onmessage = () => {
      void reload();
    };
    return () => channel.close();
  }, [data?.replica.preferences.liveSyncDisabled, reload]);
  if (error)
    return (
      <LoadingWorkspace
        error
        message={t(
          "We couldn’t load your workspace. Please reload to try again.",
        )}
      />
    );
  if (!data) return <LoadingWorkspace />;
  return (
    <WorkspaceContext
      value={{
        db: data,
        reload,
        notify: setToast,
        create: (kind) => {
          if (kind === "customer" || kind === "vehicle" || kind === "part") {
            const resource = {
              customer: "customers",
              vehicle: "vehicles",
              part: "parts",
            }[kind] as "customers" | "vehicles" | "parts";
            setModal({ type: "edit-core", resource });
          } else if (kind === "work-order" || kind === "estimate") {
            setModal({
              type: "document",
              kind: kind === "work-order" ? "WorkOrder" : "Estimate",
            });
          } else setModal({ type: "appointment" });
        },
        inspect: (kind, id) =>
          setModal({ type: "detail", selection: { kind, id } }),
        modal,
        setModal,
      }}
    >
      {children}
      {data.storageMode === "memory" && (
        <p className="storage-status" role="status">
          {t(
            "Browser storage is unavailable. This session uses temporary data. Export your templates before closing.",
          )}
        </p>
      )}
      {toast && (
        <div className="toast" role="status">
          <span className="toast-icon">
            <Check size={16} />
          </span>
          {t(toast)}
          <button
            className="icon-button"
            aria-label={t("Dismiss notification")}
            onClick={() => setToast("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </WorkspaceContext>
  );
}
