"use client";

import { useI18n } from "./i18n-provider";

import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  type ReactNode,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Inbox,
  Search,
  X,
  type LucideIcon,
} from "lucide-react";

export function Dialog({
  title,
  subtitle,
  children,
  onClose,
  onRequestClose,
  wide = false,
  drawer = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  onRequestClose?: () => void;
  wide?: boolean;
  drawer?: boolean;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ${wide ? "wide" : ""} ${drawer ? "drawer" : ""}`}
      aria-labelledby={titleId}
      onClose={(event) => {
        event.stopPropagation();
        onClose();
      }}
      onCancel={(event) => {
        event.stopPropagation();
        if (onRequestClose) {
          event.preventDefault();
          onRequestClose();
        }
      }}
    >
      <div className="dialog-heading">
        <div>
          <h2 id={titleId}>{t(title)}</h2>
          {subtitle && <p>{t(subtitle)}</p>}
        </div>
        <button
          className="icon-button"
          aria-label={t("Close dialog")}
          onClick={() =>
            onRequestClose ? onRequestClose() : ref.current?.close()
          }
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function Badge({ status }: { status: string }) {
  const { t } = useI18n();
  const className = [
    "Completed",
    "Paid",
    "Approved",
    "Confirmed",
    "In stock",
    "VIP",
    "Good",
    "Connected",
    "Mock connected",
    "Received",
  ].includes(status)
    ? "green"
    : ["In progress", "Checked in", "Regular", "Running", "Open"].includes(
          status,
        )
      ? "blue"
      : [
            "Waiting for parts",
            "Low stock",
            "Sent",
            "Unpaid",
            "Attention",
            "Pending",
          ].includes(status)
        ? "amber"
        : [
              "Overdue",
              "Out of stock",
              "Cancelled",
              "High",
              "Urgent",
              "Declined",
            ].includes(status)
          ? "red"
          : status === "Ready for pickup"
            ? "purple"
            : "gray";
  return (
    <span className={`badge ${className}`}>
      <span className="badge-dot" />
      {t(status)}
    </span>
  );
}

export function PageHeading({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="page-heading">
      <div>
        <h1>{t(title)}</h1>
        {description && <p>{t(description)}</p>}
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  );
}

export function StatCard({
  label,
  value,
  detail,
  icon: Icon,
  direction,
  onClick,
}: {
  label: string;
  value: string | number;
  detail: string;
  icon: LucideIcon;
  direction?: "up" | "down";
  onClick?: () => void;
}) {
  const { t } = useI18n();
  const content = (
    <>
      <div className="stat-top">
        <span>{t(label)}</span>
        <span className="stat-icon">
          <Icon size={19} strokeWidth={1.6} />
        </span>
      </div>
      <strong>{value}</strong>
      <div className="stat-detail">
        {direction &&
          (direction === "up" ? (
            <ArrowUp size={13} />
          ) : (
            <ArrowDown size={13} />
          ))}
        <span>{t(detail)}</span>
        {onClick && <ArrowUpRight className="stat-link" size={14} />}
      </div>
    </>
  );
  return onClick ? (
    <button className="stat-card" onClick={onClick}>
      {content}
    </button>
  ) : (
    <div className="stat-card">{content}</div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Search…",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const { t } = useI18n();
  return (
    <search className="search-input">
      <Search size={17} />
      <input
        aria-label={t(placeholder)}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t(placeholder)}
      />
    </search>
  );
}

export function EmptyState({
  title = "No results found",
  description = "Try a different search or filter.",
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="empty-state">
      <span>
        <Inbox size={26} strokeWidth={1.4} />
      </span>
      <h3>{t(title)}</h3>
      <p>{t(description)}</p>
      {action}
    </div>
  );
}

export function Avatar({
  name,
  tone = 0,
  small = false,
}: {
  name: string;
  tone?: number;
  small?: boolean;
}) {
  return (
    <span
      className={`avatar tone-${tone % 5} ${small ? "small" : ""}`}
      aria-hidden="true"
    >
      {name.slice(0, 1)}
    </span>
  );
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  const { t } = useI18n();
  const labelId = useId();
  const control = isValidElement<{ "aria-labelledby"?: string }>(children)
    ? cloneElement(children, { "aria-labelledby": labelId })
    : children;
  return (
    <label className="field">
      <span id={labelId}>{t(label)}</span>
      {control}
      {hint && <small>{t(hint)}</small>}
    </label>
  );
}

export function TableRegion({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  const { t } = useI18n();
  return (
    <div
      className="table-region"
      role="region"
      aria-label={t(label)}
      tabIndex={0}
    >
      {children}
    </div>
  );
}
