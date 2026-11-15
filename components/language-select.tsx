"use client";

import { isLocale } from "@/lib/i18n";
import { useI18n } from "./i18n-provider";

export function LanguageSelect({
  label = "Interface language",
  "aria-labelledby": labelledBy,
}: {
  label?: string;
  "aria-labelledby"?: string;
}) {
  const { locale, setLocale, t } = useI18n();

  return (
    <select
      aria-label={t(label)}
      aria-labelledby={labelledBy}
      value={locale}
      onChange={(event) => {
        if (isLocale(event.target.value)) setLocale(event.target.value);
      }}
    >
      <option value="zh-TW" lang="zh-Hant">
        繁體中文
      </option>
      <option value="en" lang="en">
        English
      </option>
    </select>
  );
}
