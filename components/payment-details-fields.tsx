"use client";

import type { Payment } from "@/lib/types";
import { useI18n } from "./i18n-provider";
import { Field } from "./ui";

export function PaymentDetailsFields({
  method,
  payment,
}: {
  method: Payment["method"];
  payment?: Payment;
}) {
  const { t } = useI18n();
  if (method === "Check")
    return (
      <Field label={t("Check number")}>
        <input
          name="checkNumber"
          maxLength={40}
          defaultValue={payment?.checkNumber || ""}
          autoComplete="off"
        />
      </Field>
    );
  if (method !== "Card") return null;
  return (
    <>
      <Field label={t("Card brand")}>
        <select name="cardBrand" defaultValue={payment?.cardBrand || ""}>
          <option value="">{t("Select…")}</option>
          {[
            "Visa",
            "Mastercard",
            "JCB",
            "American Express",
            "UnionPay",
            "Other",
          ].map((brand) => (
            <option key={brand} value={brand}>
              {t(brand)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("Card last four digits")}>
        <input
          name="cardLast4"
          inputMode="numeric"
          pattern="[0-9]{4}"
          minLength={4}
          maxLength={4}
          autoComplete="off"
          defaultValue={payment?.cardLast4 || ""}
        />
      </Field>
    </>
  );
}
