"use client";

import { Check, Printer } from "lucide-react";
import { useEffect, useRef } from "react";
import { useSettings } from "@/components/org/use-records";
import { jamWib, longDate, num, rupiah } from "@/lib/format";
import { PAYMENT_LABEL } from "@/lib/pos/dashboard";
import { jakartaKeys } from "@/lib/pos/pos-service";
import type { PaymentMethod } from "@/lib/pos/types";
import type { PricedLine } from "./cart";

export interface ReceiptData {
  number: string;
  at: Date;
  store: { name: string; address: string; city: string };
  cashier: string;
  lines: PricedLine[];
  subtotal: number;
  discount: number;
  service?: number;
  serviceRate?: number;
  tax?: number;
  taxRate?: number;
  taxName?: string;
  total: number;
  customerName?: string;
  method: PaymentMethod;
  cash?: number;
  change?: number;
  voided?: boolean;
}

/**
 * Struk 80 mm. Saat dicetak, hanya elemen #receipt yang tampil (lihat globals.css).
 * mode "sale": tepat setelah bayar. mode "reprint": cetak ulang dari halaman Transaksi.
 */
export function Receipt({ data, onNew, mode = "sale" }: { data: ReceiptData; onNew: () => void; mode?: "sale" | "reprint" }) {
  const newBtn = useRef<HTMLButtonElement>(null);
  const settings = useSettings();
  const biz = settings.status === "ready" ? settings.data : null;
  useEffect(() => {
    newBtn.current?.focus();
    if (mode !== "reprint") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onNew();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, onNew]);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="receipt-title" className="fixed inset-0 z-40 overflow-y-auto bg-ground/95 px-4 py-8">
      <div className="mx-auto w-full max-w-[380px]">
        {mode === "sale" ? (
          <p className="flex items-center gap-2 font-medium text-positive">
            <Check size={18} aria-hidden />
            <span id="receipt-title">Pembayaran tercatat · {rupiah(data.total)}</span>
          </p>
        ) : (
          <p id="receipt-title" className="font-medium">
            Cetak ulang struk {data.number}
          </p>
        )}
        {mode === "sale" && data.method === "cash" && data.change !== undefined && (
          <p className="mt-1 text-2xl font-bold">
            Kembalian <span className="num">{rupiah(data.change)}</span>
          </p>
        )}

        <div id="receipt" className="num mt-5 rounded-lg border border-border bg-surface px-5 py-6 text-[13px] leading-5">
          <div className="text-center">
            <p className="text-base font-bold">{biz?.businessName || "El Robusta"}</p>
            <p>{data.store.address}</p>
            <p>{data.store.city}</p>
            {biz?.phone && <p>Telp {biz.phone}</p>}
            {biz?.npwp && <p>NPWP {biz.npwp}</p>}
          </div>
          {mode === "reprint" && (
            <p className="mt-3 text-center font-bold">{data.voided ? "DIBATALKAN" : "SALINAN"}</p>
          )}
          <div className="mt-4 flex justify-between border-t border-dashed border-control pt-3">
            <span>{data.number}</span>
            <span>{jamWib(data.at)}</span>
          </div>
          <p>{longDate(jakartaKeys(data.at).dateKey)}</p>
          <p>Kasir: {data.cashier}</p>
          {data.customerName && <p>Pelanggan: {data.customerName}</p>}

          <ul className="mt-3 border-t border-dashed border-control pt-3">
            {data.lines.map((l) => (
              <li key={l.productId} className="mb-1.5">
                <p>{l.name}</p>
                <p className="flex justify-between">
                  <span>
                    {num(l.qty)} × {rupiah(l.price)}
                  </span>
                  <span>{rupiah(l.subtotal)}</span>
                </p>
              </li>
            ))}
          </ul>

          <dl className="mt-2 border-t border-dashed border-control pt-3">
            <div className="flex justify-between">
              <dt>Subtotal</dt>
              <dd>{rupiah(data.subtotal)}</dd>
            </div>
            {data.discount > 0 && (
              <div className="flex justify-between">
                <dt>Diskon</dt>
                <dd>−{rupiah(data.discount)}</dd>
              </div>
            )}
            {!!data.service && (
              <div className="flex justify-between">
                <dt>Service {data.serviceRate}%</dt>
                <dd>{rupiah(data.service)}</dd>
              </div>
            )}
            {!!data.tax && (
              <div className="flex justify-between">
                <dt>
                  {data.taxName ?? "Pajak"} {data.taxRate}%
                </dt>
                <dd>{rupiah(data.tax)}</dd>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold">
              <dt>Total</dt>
              <dd>{rupiah(data.total)}</dd>
            </div>
            <div className="mt-1 flex justify-between">
              <dt>{PAYMENT_LABEL[data.method]}</dt>
              <dd>{rupiah(data.method === "cash" && data.cash ? data.cash : data.total)}</dd>
            </div>
            {data.method === "cash" && data.change !== undefined && (
              <div className="flex justify-between">
                <dt>Kembalian</dt>
                <dd>{rupiah(data.change)}</dd>
              </div>
            )}
          </dl>
          {data.method === "transfer" && biz && biz.banks.length > 0 && (
            <div className="mt-3 border-t border-dashed border-control pt-3">
              <p>Transfer ke:</p>
              {biz.banks.map((b) => (
                <p key={b.bank + b.number}>
                  {b.bank} {b.number} a.n. {b.holder}
                </p>
              ))}
            </div>
          )}
          <p className="mt-4 border-t border-dashed border-control pt-3 text-center">{biz ? biz.receiptFooter : "Terima kasih, sampai jumpa lagi."}</p>
        </div>

        <div className="mt-4 flex gap-2">
          <button
            ref={newBtn}
            type="button"
            onClick={onNew}
            className="h-11 flex-1 rounded-md bg-ink font-medium text-white hover:opacity-90 active:opacity-80"
          >
            {mode === "sale" ? "Transaksi baru" : "Tutup"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex h-11 items-center gap-2 rounded-md border border-control bg-surface px-4 font-medium hover:border-ink"
          >
            <Printer size={16} strokeWidth={1.5} aria-hidden />
            Cetak struk
          </button>
        </div>
      </div>
    </div>
  );
}
