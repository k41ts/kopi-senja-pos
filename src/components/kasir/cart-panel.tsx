"use client";

import { Minus, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { num, rupiah } from "@/lib/format";
import type { PaymentMethod } from "@/lib/pos/types";
import {
  NO_RATES,
  PAYMENT_OPTIONS,
  type PricedLine,
  type Rates,
  cartTotals,
  cashSuggestions,
} from "./cart";

export interface PaymentState {
  method: PaymentMethod;
  cash: string; // digit saja
  discount: string; // digit saja
}

export function CartPanel({
  lines,
  onQty,
  onClear,
  payment,
  setPayment,
  onPay,
  busy,
  error,
  rates = NO_RATES,
  customer,
  quote,
}: {
  lines: PricedLine[];
  onQty: (productId: string, qty: number) => void;
  onClear: () => void;
  payment: PaymentState;
  setPayment: (p: PaymentState) => void;
  onPay: () => void;
  busy: boolean;
  error: string;
  rates?: Rates;
  customer?: React.ReactNode;
  /** Keranjang berasal dari penawaran: isi & harga terkunci. */
  quote?: { number: string; discount: number; onCancel: () => void } | null;
}) {
  const [showDiscountState, setShowDiscount] = useState(
    payment.discount !== "",
  );
  const showDiscount = quote ? quote.discount > 0 : showDiscountState;
  const totals = cartTotals(
    lines,
    quote ? quote.discount : Number(payment.discount || 0),
    rates,
  );
  const cash = Number(payment.cash || 0);
  const isCash = payment.method === "cash";
  const shortBy = isCash ? totals.total - cash : 0;
  const overStock = lines.find((l) => l.stock !== null && l.qty > l.stock);
  const canPay =
    lines.length > 0 && !busy && !overStock && (!isCash || shortBy <= 0);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 flex-none items-center justify-between px-5">
        <h2 className="text-base font-medium">
          Pesanan{" "}
          <span className="num font-normal text-muted">
            · {num(totals.items)} item
          </span>
        </h2>
        {quote ? (
          <button
            type="button"
            onClick={quote.onCancel}
            className="flex items-center gap-1.5 text-muted hover:text-ink"
          >
            <Trash2 size={14} strokeWidth={1.5} aria-hidden />
            Lepas penawaran
          </button>
        ) : (
          lines.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="flex items-center gap-1.5 text-muted hover:text-ink"
            >
              <Trash2 size={14} strokeWidth={1.5} aria-hidden />
              Kosongkan
            </button>
          )
        )}
      </div>
      {quote && (
        <p className="mx-5 mb-2 rounded-md bg-raised px-3 py-2 text-muted">
          Dari penawaran{" "}
          <span className="num font-medium text-ink">{quote.number}</span>.
          Jumlah dan harga mengikuti penawaran.
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-5">
        {lines.length === 0 ? (
          <p className="mt-2 rounded-md border border-dashed border-control px-3 py-6 text-center text-muted">
            Ketuk produk di kiri untuk menambahkan.
          </p>
        ) : (
          <ul>
            {lines.map((l) => {
              const over = l.stock !== null && l.qty > l.stock;
              return (
                <li
                  key={l.productId}
                  className="border-t border-rule py-3 first:border-t-0"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate">{l.name}</span>
                    <span className="num font-medium">
                      {rupiah(l.subtotal)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <span className="num text-xs text-muted">
                      {rupiah(l.price)}
                    </span>
                    {quote ? (
                      <span className="num text-muted">× {num(l.qty)}</span>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Kurangi ${l.name}`}
                          onClick={() => onQty(l.productId, l.qty - 1)}
                          className="flex size-9 items-center justify-center rounded-md border border-control hover:border-ink active:bg-raised"
                        >
                          <Minus size={14} aria-hidden />
                        </button>
                        <span
                          className="num w-9 text-center font-medium"
                          aria-live="polite"
                        >
                          {l.qty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Tambah ${l.name}`}
                          disabled={l.stock !== null && l.qty >= l.stock}
                          onClick={() => onQty(l.productId, l.qty + 1)}
                          className="flex size-9 items-center justify-center rounded-md border border-control hover:border-ink active:bg-raised disabled:opacity-40"
                        >
                          <Plus size={14} aria-hidden />
                        </button>
                      </div>
                    )}
                  </div>
                  {over && (
                    <p className="mt-1 text-xs text-negative">
                      Stok cabang tinggal {num(l.stock ?? 0)}.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex-none border-t border-border px-5 pt-4 pb-5">
        <dl className="num flex flex-col gap-1">
          <div className="flex justify-between">
            <dt className="text-muted">Subtotal</dt>
            <dd>{rupiah(totals.subtotal)}</dd>
          </div>
          {quote ? (
            showDiscount && (
              <div className="flex justify-between">
                <dt className="text-muted">Diskon penawaran</dt>
                <dd>−{rupiah(totals.discount)}</dd>
              </div>
            )
          ) : showDiscount ? (
            <div className="flex items-center justify-between gap-2">
              <dt>
                <label htmlFor="discount" className="text-muted">
                  Diskon
                </label>
              </dt>
              <dd className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPayment({
                      ...payment,
                      discount: String(
                        Math.round((totals.subtotal * 0.1) / 100) * 100,
                      ),
                    })
                  }
                  className="h-8 rounded-md px-2 text-muted hover:bg-raised hover:text-ink"
                >
                  10%
                </button>
                <span className="text-muted">−Rp</span>
                <input
                  id="discount"
                  inputMode="numeric"
                  value={payment.discount}
                  onChange={(e) =>
                    setPayment({
                      ...payment,
                      discount: e.target.value.replace(/\D/g, ""),
                    })
                  }
                  className="h-8 w-24 rounded-md border border-control px-2 text-right outline-none focus:border-ink"
                />
              </dd>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowDiscount(true)}
              className="self-start text-muted hover:text-ink"
            >
              + Tambah diskon
            </button>
          )}
          {totals.service > 0 && (
            <div className="flex justify-between">
              <dt className="text-muted">Service {rates.serviceRate}%</dt>
              <dd>{rupiah(totals.service)}</dd>
            </div>
          )}
          {totals.tax > 0 && (
            <div className="flex justify-between">
              <dt className="text-muted">
                {rates.taxName} {rates.taxRate}%
              </dt>
              <dd>{rupiah(totals.tax)}</dd>
            </div>
          )}
          <div className="mt-1 flex items-baseline justify-between">
            <dt className="font-medium">Total</dt>
            <dd className="text-2xl leading-8 font-bold tracking-[-0.01em]">
              {rupiah(totals.total)}
            </dd>
          </div>
        </dl>

        {customer && <div className="mt-3 flex flex-col">{customer}</div>}

        <div
          role="radiogroup"
          aria-label="Metode bayar"
          className="mt-4 grid grid-cols-4 gap-1 rounded-md bg-raised p-0.5"
        >
          {PAYMENT_OPTIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={payment.method === o.id}
              onClick={() => setPayment({ ...payment, method: o.id })}
              className={`h-9 rounded-[5px] transition-colors ${
                payment.method === o.id
                  ? "bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--border)]"
                  : "text-muted hover:text-ink"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>

        {isCash && (
          <div className="mt-3">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="cash" className="text-muted">
                Uang diterima
              </label>
              <div className="flex items-center gap-2">
                <span className="text-muted">Rp</span>
                <input
                  id="cash"
                  inputMode="numeric"
                  value={payment.cash ? num(Number(payment.cash)) : ""}
                  onChange={(e) =>
                    setPayment({
                      ...payment,
                      cash: e.target.value.replace(/\D/g, ""),
                    })
                  }
                  className="num h-9 w-32 rounded-md border border-control px-2 text-right outline-none focus:border-ink"
                />
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {cashSuggestions(totals.total).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setPayment({ ...payment, cash: String(v) })}
                  className={`num h-8 rounded-md border px-2.5 text-xs transition-colors ${
                    cash === v
                      ? "border-ink text-ink"
                      : "border-control text-muted hover:border-ink hover:text-ink"
                  }`}
                >
                  {v === totals.total ? "Uang pas" : rupiah(v)}
                </button>
              ))}
            </div>
            <p className="num mt-2 flex justify-between">
              <span className="text-muted">Kembalian</span>
              <span
                className={
                  shortBy > 0 && cash > 0 ? "text-negative" : "font-medium"
                }
              >
                {cash === 0
                  ? "—"
                  : shortBy > 0
                    ? `kurang ${rupiah(shortBy)}`
                    : rupiah(-shortBy)}
              </span>
            </p>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-md bg-[var(--pill-negative-bg)] px-3 py-2 text-[var(--pill-negative-ink)]"
          >
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={!canPay}
          onClick={onPay}
          className="mt-4 h-12 w-full rounded-md bg-ink text-base font-medium text-white transition-opacity hover:opacity-90 active:opacity-80 disabled:opacity-40"
        >
          {busy
            ? "Memproses…"
            : lines.length === 0
              ? "Bayar"
              : `Bayar ${rupiah(totals.total)}`}
        </button>
      </div>
    </div>
  );
}
