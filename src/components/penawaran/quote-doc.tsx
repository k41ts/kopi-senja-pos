"use client";

import { Printer, X } from "lucide-react";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { type QuoteRow, useSettings } from "@/components/org/use-records";
import { longDate, num, rupiah } from "@/lib/format";
import { ratesOf } from "@/lib/pos/charges";
import { jakartaKeys } from "@/lib/pos/pos-service";

/** Dokumen penawaran A4. Saat dicetak hanya #quote-doc yang tampil (globals.css, @page a4). */
export function QuoteDoc({ quote, onClose }: { quote: QuoteRow; onClose: () => void }) {
  const settings = useSettings();
  const biz = settings.status === "ready" ? settings.data : null;
  const rates = biz ? ratesOf(biz) : null;
  useEffect(() => {
    // capture + stop: Escape menutup pratinjau saja, bukan panel penawaran di belakangnya
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  const made = quote.createdAt ? jakartaKeys(quote.createdAt.toDate()).dateKey : jakartaKeys().dateKey;
  const extra = rates ? [rates.serviceRate ? `service ${rates.serviceRate}%` : "", rates.taxRate ? `${rates.taxName} ${rates.taxRate}%` : ""].filter(Boolean) : [];

  // dirender langsung di <body>: saat dicetak, elemen lain disembunyikan dan dokumen mengalir
  // ke halaman berikutnya (di dalam overlay fixed, penawaran panjang terpotong di halaman pertama)
  return createPortal(
    <div id="quote-print" role="dialog" aria-modal="true" aria-labelledby="qd-title" className="fixed inset-0 z-40 overflow-y-auto bg-ground/95 px-4 py-6">
      <style>{PRINT_CSS}</style>
      <div className="mx-auto w-full max-w-[794px]">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p id="qd-title" className="font-medium">Pratinjau penawaran {quote.number}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => window.print()} className="flex h-10 items-center gap-2 rounded-md bg-ink px-4 font-medium text-white hover:opacity-90">
              <Printer size={16} strokeWidth={1.5} aria-hidden />
              Cetak / simpan PDF
            </button>
            <button type="button" onClick={onClose} aria-label="Tutup pratinjau" className="flex size-10 items-center justify-center rounded-md border border-control bg-surface hover:border-ink">
              <X size={18} aria-hidden />
            </button>
          </div>
        </div>

        <article id="quote-doc" className="num rounded-lg border border-border bg-surface px-10 py-10 text-[13px] leading-5">
          <header className="flex flex-wrap items-start justify-between gap-6 border-b border-ink pb-5">
            <div>
              <p className="text-xl font-bold">{biz?.businessName || "El Robusta"}</p>
              <p>{quote.storeName}</p>
              {biz?.phone && <p>Telp/WA {biz.phone}</p>}
              {biz?.npwp && <p>NPWP {biz.npwp}</p>}
            </div>
            <div className="text-right">
              <p className="text-lg font-bold">Penawaran harga</p>
              <p>No. {quote.number}</p>
              <p>Tanggal {longDate(made)}</p>
              <p>Berlaku sampai {longDate(quote.validUntil)}</p>
            </div>
          </header>

          <div className="mt-5">
            <p className="text-muted">Kepada</p>
            <p className="font-medium">{quote.customerName}</p>
            {quote.customerContact && <p>{quote.customerContact}</p>}
          </div>

          <table className="mt-6 w-full">
            <thead>
              <tr className="border-b border-ink text-left">
                <th className="py-2 font-medium">Produk</th>
                <th className="py-2 text-right font-medium">Jumlah</th>
                <th className="py-2 text-right font-medium">Harga satuan</th>
                <th className="py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {quote.items.map((i) => (
                <tr key={i.productId} className="border-b border-rule">
                  <td className="py-2">{i.name}</td>
                  <td className="py-2 text-right">{num(i.qty)}</td>
                  <td className="py-2 text-right">{rupiah(i.price)}</td>
                  <td className="py-2 text-right">{rupiah(i.qty * i.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <dl className="mt-4 ml-auto grid max-w-[300px] gap-1">
            <div className="flex justify-between"><dt>Subtotal</dt><dd>{rupiah(quote.subtotal)}</dd></div>
            {quote.discount > 0 && <div className="flex justify-between"><dt>Diskon</dt><dd>−{rupiah(quote.discount)}</dd></div>}
            <div className="flex justify-between border-t border-ink pt-1 text-sm font-bold"><dt>Total</dt><dd>{rupiah(quote.total)}</dd></div>
          </dl>
          {extra.length > 0 && <p className="mt-2 text-right">Harga belum termasuk {extra.join(" dan ")}.</p>}

          {quote.note && (
            <div className="mt-6">
              <p className="font-medium">Catatan</p>
              <p className="whitespace-pre-line">{quote.note}</p>
            </div>
          )}
          {biz && biz.banks.length > 0 && (
            <div className="mt-6">
              <p className="font-medium">Pembayaran</p>
              {biz.banks.map((b) => (
                <p key={b.bank + b.number}>{b.bank} {b.number} a.n. {b.holder}</p>
              ))}
            </div>
          )}
          <div className="mt-12 w-56">
            <p>Hormat kami,</p>
            <p className="mt-14 border-t border-ink pt-1 font-medium">{quote.createdByName}</p>
          </div>
        </article>
      </div>
    </div>,
    document.body,
  );
}

/** Selama pratinjau terbuka: halaman A4 (bukan struk 80 mm) dan hanya dokumen penawaran yang dicetak. */
const PRINT_CSS = `@media print {
  @page { size: A4; margin: 16mm; }
  body > *:not(#quote-print) { display: none !important; }
  #quote-print { position: static !important; overflow: visible !important; padding: 0 !important; background: none !important; }
  #quote-print > div > :not(#quote-doc) { display: none !important; }
  #quote-doc { position: static !important; padding: 0 !important; border: 0 !important; }
}`;
