"use client";
import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Field } from "./ui";

export function ReviewRequest({
  id,
  kind,
  customerId,
}: {
  id: string;
  kind: "Invoice" | "Estimate" | "Inspection";
  customerId: string;
}) {
  const { db, reload } = useWorkspace();
  const { t } = useI18n();
  const [rating, setRating] = useState(5),
    [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const requestId = useRef("");
  if (db.replica.preferences[`reviewShow${kind}`] === false) return null;
  const existing = db.replica.records.reviews.find(
    (review) =>
      review.customerId === customerId &&
      (review.documentId === id || review.invoiceId === id),
  );
  return (
    <section className="review-request">
      <h3>
        {String(db.replica.preferences.reviewHeadline || "分享您的維修體驗")}
      </h3>
      <p>{String(db.replica.preferences.reviewMessage || "")}</p>
      {existing ? (
        <p role="status">
          {t("Thank you. Your review has been received.")} ·{" "}
          {Number(existing.rating)} / 5
        </p>
      ) : (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            requestId.current ||= crypto.randomUUID();
            try {
              await api(`/client-portal/${id}/review`, {
                method: "POST",
                body: JSON.stringify({
                  kind,
                  customerId,
                  rating,
                  comment,
                  requestId: requestId.current,
                }),
              });
              await reload();
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : "Could not save changes.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset className="review-rating">
            <legend>{t("Rating")}</legend>
            {[1, 2, 3, 4, 5].map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name="rating"
                  value={value}
                  checked={rating === value}
                  onChange={() => setRating(value)}
                />
                {value}
              </label>
            ))}
          </fieldset>
          <Field label={t("Comment")}>
            <textarea
              required
              rows={3}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
            />
          </Field>
          {error && (
            <p role="alert" className="form-error">
              {t(error)}
            </p>
          )}
          <button className="button primary" disabled={busy}>
            {t("Submit review")}
          </button>
        </form>
      )}
    </section>
  );
}
