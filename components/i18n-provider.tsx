"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import { usePathname } from "next/navigation";
import {
  dateLabel as formatDate,
  downloadCsv as exportCsv,
} from "@/lib/format";
import {
  defaultLocale,
  isLocale,
  translate,
  type Locale,
  type MessageValues,
} from "@/lib/i18n";

const storageKey = "ari-interface-locale";
const localeChanged = "ari:locale-changed";
let memoryLocale: Locale | undefined;

function readSavedLocale(): Locale {
  try {
    const stored = localStorage.getItem(storageKey);
    return isLocale(stored) ? stored : defaultLocale;
  } catch {
    return defaultLocale;
  }
}

function readLocale(): Locale {
  return memoryLocale ?? readSavedLocale();
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) {
      memoryLocale = readSavedLocale();
      onChange();
    }
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(localeChanged, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(localeChanged, onChange);
  };
}

function changeLocale(locale: Locale) {
  memoryLocale = locale;
  try {
    localStorage.setItem(storageKey, locale);
  } catch {
    // Language selection still works when browser storage is unavailable.
  }
  window.dispatchEvent(new Event(localeChanged));
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (message: string, values?: MessageValues) => string;
  dateLabel: (date: string, options?: Intl.DateTimeFormatOptions) => string;
  downloadCsv: typeof exportCsv;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const locale = useSyncExternalStore(
    subscribe,
    readLocale,
    () => defaultLocale,
  );
  const t = useCallback(
    (message: string, values?: MessageValues) =>
      translate(locale, message, values),
    [locale],
  );
  const dateLabel = useCallback(
    (date: string, options?: Intl.DateTimeFormatOptions) =>
      formatDate(date, options, locale),
    [locale],
  );
  const downloadCsv = useCallback<typeof exportCsv>(
    (filename, headers, rows) => {
      exportCsv(
        filename,
        headers.map((header) => t(header)),
        rows,
      );
    },
    [t],
  );

  useEffect(() => {
    document.documentElement.lang = locale === "zh-TW" ? "zh-Hant" : "en";
    document.title = t("ARI · Auto Repair Workspace");
  }, [locale, pathname, t]);

  const value = useMemo(
    () => ({ locale, setLocale: changeLocale, t, dateLabel, downloadCsv }),
    [locale, t, dateLabel, downloadCsv],
  );
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error("I18nProvider is missing.");
  return context;
}
