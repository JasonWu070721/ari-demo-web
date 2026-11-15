"use client";

import dynamic from "next/dynamic";
import { LoadingWorkspace } from "./workspace-provider";
import { I18nProvider } from "./i18n-provider";

// MSW's browser entry intentionally excludes Node. Keep the entire bootstrap
// outside the server graph rather than overriding package export conditions.
const BrowserWorkspace = dynamic(() => import("./browser-workspace"), {
  ssr: false,
  loading: () => <LoadingWorkspace />,
});

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <I18nProvider>
      <BrowserWorkspace>{children}</BrowserWorkspace>
    </I18nProvider>
  );
}
