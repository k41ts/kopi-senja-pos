"use client";

import { useEffect } from "react";
import { useMediaQuery } from "@/lib/use-media";

/**
 * Daftar + panel detail. Layar ≥1280px: panel menempel di kanan daftar.
 * Lebih sempit: panel jadi laci layar penuh (dialog), tutup dengan Escape atau ketuk latar.
 */
export function ListWithPanel({
  list,
  panel,
  labelledBy,
  onClose,
  width = 400,
}: {
  list: React.ReactNode;
  panel: React.ReactNode | null;
  labelledBy: string;
  onClose: () => void;
  width?: number;
}) {
  const wide = useMediaQuery("(min-width: 1280px)");
  const open = !!panel;

  useEffect(() => {
    if (!open || wide) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, wide, onClose]);

  return (
    <>
      <div className={wide && open ? "grid items-start gap-3" : ""} style={wide && open ? { gridTemplateColumns: `minmax(0,1fr) ${width}px` } : undefined}>
        {list}
        {wide && open && (
          <aside aria-labelledby={labelledBy} className="sticky top-6 h-[calc(100vh-48px)] overflow-hidden rounded-lg border border-border bg-surface">
            {panel}
          </aside>
        )}
      </div>
      {!wide && open && (
        <div className="fixed inset-0 z-30 flex justify-end">
          <button type="button" aria-label="Tutup" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-black/20" />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={labelledBy}
            className="relative h-full w-full bg-surface shadow-[0_0_24px_rgba(0,0,0,0.12)]"
            style={{ maxWidth: width + 40 }}
          >
            {panel}
          </div>
        </div>
      )}
    </>
  );
}

export function PanelTitle({ id, title, sub, onClose }: { id: string; title: string; sub?: React.ReactNode; onClose: () => void }) {
  return (
    <div className="flex flex-none items-start justify-between gap-3 px-5 pt-4 pb-3">
      <div className="min-w-0">
        <h2 id={id} className="text-base font-medium">
          {title}
        </h2>
        {sub && <p className="mt-0.5 text-muted">{sub}</p>}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Tutup"
        className="-mr-2 flex size-9 flex-none items-center justify-center rounded-md text-muted hover:bg-active hover:text-ink"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

/** Kotak pilihan tersegmentasi, dipakai untuk filter status di beberapa halaman. */
export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  fill = false,
}: {
  fill?: boolean;
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { id: T; label: string; n?: number }[];
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex max-w-full overflow-x-auto ${fill ? "w-full" : ""} rounded-md bg-raised p-0.5 [scrollbar-width:none]`}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`h-8 ${fill ? "flex-1" : "flex-none"} rounded-[5px] px-3 whitespace-nowrap transition-colors ${
            value === o.id ? "bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--border)]" : "text-muted hover:text-ink"
          }`}
        >
          {o.label}
          {o.n !== undefined && <span className="num text-muted"> {o.n.toLocaleString("id-ID")}</span>}
        </button>
      ))}
    </div>
  );
}

export function SearchBox({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative min-w-[200px] flex-1">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className="absolute top-1/2 left-3 -translate-y-1/2 text-muted">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <label htmlFor={id} className="sr-only">
        {placeholder}
      </label>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        className="h-9 w-full rounded-md border border-control bg-surface pr-3 pl-9 outline-none placeholder:text-muted focus:border-ink"
      />
    </div>
  );
}

export const inputCls =
  "h-10 w-full rounded-md border border-control bg-surface px-3 outline-none focus:border-ink aria-[invalid=true]:border-negative disabled:border-border disabled:bg-raised disabled:text-muted";
export const primaryBtn =
  "h-10 rounded-md bg-ink px-4 font-medium text-white transition-opacity hover:opacity-90 active:opacity-80 disabled:opacity-60";
export const secondaryBtn = "h-10 rounded-md border border-control bg-surface px-3 font-medium hover:border-ink disabled:opacity-60";

export function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <div className="mt-1.5">{children}</div>
      {error ? (
        <p id={`${id}-msg`} className="mt-1 text-xs text-[var(--pill-negative-ink)]">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-msg`} className="mt-1 text-xs text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
