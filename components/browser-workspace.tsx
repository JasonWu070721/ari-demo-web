"use client";

import { SessionProvider } from "./session-provider";

import { useI18n } from "./i18n-provider";

import { useEffect, useState } from "react";
import { LoadingWorkspace, WorkspaceProvider } from "./workspace-provider";

export default function BrowserWorkspace({
  children,
}: {
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let mounted = true;
    const boot = async () => {
      const { startMockWorker } = await import("@/mocks/browser");
      const controlled = await startMockWorker();
      if (mounted && controlled) setReady(true);
    };
    boot().catch(() => {
      if (mounted) setError(true);
    });
    return () => {
      mounted = false;
    };
  }, []);
  if (error)
    return (
      <LoadingWorkspace
        error
        message={t(
          "The demo could not start. Open over HTTPS or localhost and allow service workers.",
        )}
      />
    );
  if (!ready) return <LoadingWorkspace />;
  return (
    <WorkspaceProvider>
      <SessionProvider>{children}</SessionProvider>
    </WorkspaceProvider>
  );
}
