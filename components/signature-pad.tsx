"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useI18n } from "./i18n-provider";
import { Field } from "./ui";

export function SignaturePad({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const changed = useRef(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    context.clearRect(0, 0, element.width, element.height);
    if (/^data:image\/(png|jpeg|webp);base64,/.test(value)) {
      const image = new Image();
      image.onload = () => {
        context.drawImage(image, 0, 0, element.width, element.height);
      };
      image.src = value;
      return () => {
        image.onload = null;
      };
    }
    if (value) {
      context.font = "28px sans-serif";
      context.fillStyle = "#1f2937";
      context.fillText(value, 24, 100);
    }
  }, [value]);
  function point(event: PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x:
        ((event.clientX - bounds.left) * event.currentTarget.width) /
        bounds.width,
      y:
        ((event.clientY - bounds.top) * event.currentTarget.height) /
        bounds.height,
    };
  }
  function finish(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    drawing.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (changed.current) onChange(event.currentTarget.toDataURL("image/png"));
  }
  return (
    <div className="signature-field">
      <span>{t("Company signature")}</span>
      <p className="muted">{t("Sign below or upload a signature image.")}</p>
      <canvas
        ref={canvas}
        width={800}
        height={240}
        aria-label={t("Signature drawing area")}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          drawing.current = true;
          changed.current = false;
          event.currentTarget.setPointerCapture(event.pointerId);
          const context = event.currentTarget.getContext("2d");
          if (!context) return;
          const { x, y } = point(event);
          context.beginPath();
          context.moveTo(x, y);
          context.lineWidth = 3;
          context.lineCap = "round";
          context.strokeStyle = "#1f2937";
          context.lineTo(x + 0.1, y + 0.1);
          context.stroke();
          changed.current = true;
        }}
        onPointerMove={(event) => {
          if (!drawing.current) return;
          const context = event.currentTarget.getContext("2d");
          const { x, y } = point(event);
          context?.lineTo(x, y);
          context?.stroke();
          changed.current = true;
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
      />
      <div className="record-actions">
        <button
          type="button"
          className="button small"
          onClick={() => onChange("")}
        >
          {t("Retake / delete signature")}
        </button>
        <Field label={t("Upload signature")}>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              setError("");
              if (
                !/^image\/(png|jpeg|webp)$/.test(file.type) ||
                file.size > 2 * 1024 * 1024
              ) {
                setError("Choose a PNG, JPEG or WebP image under 2 MB.");
                return;
              }
              try {
                const data = await new Promise<string>((resolve, reject) => {
                  const reader = new FileReader();
                  reader.onload = () => resolve(String(reader.result));
                  reader.onerror = reject;
                  reader.readAsDataURL(file);
                });
                onChange(data);
              } catch {
                setError("Could not load the image.");
              }
            }}
          />
        </Field>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
    </div>
  );
}
