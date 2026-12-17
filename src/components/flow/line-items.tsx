"use client";

import { Trash2 } from "lucide-react";
import { useId, useMemo, useState } from "react";
import type { ProductRow } from "@/components/kasir/use-catalog";
import { inputCls } from "@/components/side-panel";
import { num, rupiah } from "@/lib/format";

export type Line = { productId: string; name: string; sku: string; qty: number; price?: number };

/**
 * Editor daftar produk untuk PO, transfer, dan penawaran.
 * price: kolom harga (harga beli di PO, harga tawar di penawaran); tanpa price = jumlah saja.
 * stockOf: stok tersedia di cabang asal, ditampilkan dan dijadikan batas atas (transfer).
 */
export function LineItems({
  lines,
  onChange,
  products,
  price,
  stockOf,
  disabled,
}: {
  lines: Line[];
  onChange: (l: Line[]) => void;
  products: ProductRow[];
  price?: { label: string; initial: (p: ProductRow) => number };
  stockOf?: (productId: string) => number | null;
  disabled?: boolean;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return products.filter((p) => !lines.some((l) => l.productId === p.id) && (p.name.toLowerCase().includes(t) || p.sku.toLowerCase().includes(t))).slice(0, 6);
  }, [q, products, lines]);

  function add(p: ProductRow) {
    onChange([...lines, { productId: p.id, name: p.name, sku: p.sku, qty: 1, ...(price ? { price: price.initial(p) } : {}) }]);
    setQ("");
  }
  const update = (i: number, patch: Partial<Line>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const total = lines.reduce((a, l) => a + l.qty * (l.price ?? 0), 0);

  return (
    <div>
      {lines.length > 0 && (
        <ul className="num">
          {lines.map((l, i) => {
            const stock = stockOf?.(l.productId) ?? null;
            const over = stock !== null && l.qty > stock;
            return (
              <li key={l.productId} className="border-t border-rule py-2.5 first:border-t-0">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block truncate">{l.name}</span>
                    <span className="text-xs text-muted">
                      {l.sku}
                      {stock !== null && ` · tersedia ${num(stock)}`}
                    </span>
                  </span>
                  {!disabled && (
                    <button type="button" onClick={() => onChange(lines.filter((_, j) => j !== i))} aria-label={`Hapus ${l.name}`} className="-mr-1 flex size-8 flex-none items-center justify-center rounded text-muted hover:bg-active hover:text-ink">
                      <Trash2 size={14} strokeWidth={1.5} aria-hidden />
                    </button>
                  )}
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <label className="sr-only" htmlFor={`${id}-q-${i}`}>
                    Jumlah {l.name}
                  </label>
                  <input
                    id={`${id}-q-${i}`}
                    className={`${inputCls.replace("w-full", "")} h-9 w-20 flex-none text-right`}
                    inputMode="numeric"
                    value={l.qty || ""}
                    disabled={disabled}
                    aria-invalid={over || l.qty <= 0}
                    onChange={(e) => update(i, { qty: Number(e.target.value.replace(/\D/g, "")) })}
                  />
                  {price && (
                    <>
                      <span className="text-muted">×</span>
                      <label className="sr-only" htmlFor={`${id}-p-${i}`}>
                        {price.label} {l.name}
                      </label>
                      <span className="relative min-w-0 flex-1">
                        <span className="absolute top-1/2 left-2.5 -translate-y-1/2 text-muted">Rp</span>
                        <input
                          id={`${id}-p-${i}`}
                          className={`${inputCls} h-9 pl-9 text-right`}
                          inputMode="numeric"
                          value={l.price ? num(l.price) : ""}
                          disabled={disabled}
                          onChange={(e) => update(i, { price: Number(e.target.value.replace(/\D/g, "")) })}
                        />
                      </span>
                      <span className="w-24 flex-none text-right font-medium">{rupiah(l.qty * (l.price ?? 0))}</span>
                    </>
                  )}
                </div>
                {over && <p className="mt-1 text-xs text-[var(--pill-negative-ink)]">Melebihi stok yang tersedia.</p>}
              </li>
            );
          })}
        </ul>
      )}
      {!disabled && (
        <div className="relative mt-2">
          <label htmlFor={`${id}-search`} className="sr-only">
            Tambah produk
          </label>
          <input
            id={`${id}-search`}
            className={inputCls}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (matches[0]) add(matches[0]);
              }
            }}
            placeholder={lines.length ? "+ Tambah produk lain" : "+ Cari produk untuk ditambahkan"}
            autoComplete="off"
          />
          {matches.length > 0 && (
            <ul className="absolute inset-x-0 top-full z-10 mt-1 rounded-md border border-border bg-surface p-1 shadow-[0_8px_24px_rgba(0,0,0,0.08)]">
              {matches.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => add(p)} className="flex w-full justify-between gap-3 rounded px-2 py-2 text-left hover:bg-active">
                    <span className="truncate">{p.name}</span>
                    <span className="num flex-none text-xs text-muted">
                      {p.sku}
                      {stockOf && ` · ${num(stockOf(p.id) ?? 0)}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {price && lines.length > 0 && (
        <p className="num mt-3 flex justify-between border-t border-border pt-3 font-medium">
          <span>Total</span>
          <span>{rupiah(total)}</span>
        </p>
      )}
    </div>
  );
}

/** Pill status sederhana, warna dari token --pill-*. */
export function StatusPill({ tone, children }: { tone: "neutral" | "info" | "positive" | "warning" | "negative"; children: React.ReactNode }) {
  const cls = {
    neutral: "bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]",
    info: "bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]",
    positive: "bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]",
    warning: "bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]",
    negative: "bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]",
  }[tone];
  return <span className={`inline-flex h-5 flex-none items-center rounded-full px-2 text-xs font-medium whitespace-nowrap ${cls}`}>{children}</span>;
}
