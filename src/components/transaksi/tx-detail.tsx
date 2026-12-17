"use client";

import { Printer, X } from "lucide-react";
import { useState } from "react";
import type { TxRow } from "@/components/dashboard/use-dashboard-data";
import { db, BIZ_ID } from "@/lib/firebase";
import { jamWib, longDate, num, rupiah } from "@/lib/format";
import { netOf } from "@/lib/pos/charges";
import { PAYMENT_LABEL } from "@/lib/pos/dashboard";
import { PosError, voidTransaction } from "@/lib/pos/pos-service";
import type { Member } from "@/lib/pos/types";

const QUICK_REASONS = ["Salah input pesanan", "Pelanggan batal", "Pembayaran gagal", "Dobel input"];

export function StatusPill({ status }: { status: TxRow["status"] }) {
  return status === "void" ? (
    <span className="inline-flex h-5 items-center rounded-full bg-[var(--pill-negative-bg)] px-2 text-xs font-medium text-[var(--pill-negative-ink)]">
      Dibatalkan
    </span>
  ) : (
    <span className="inline-flex h-5 items-center rounded-full bg-[var(--pill-neutral-bg)] px-2 text-xs font-medium text-[var(--pill-neutral-ink)]">
      Selesai
    </span>
  );
}

function VoidForm({ tx, member, uid, onDone, onCancel }: { tx: TxRow; member: Member; uid: string; onDone: () => void; onCancel: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) {
      setError("Tulis alasannya dulu. Alasan ini tercatat dan bisa dilihat owner.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await voidTransaction(db, BIZ_ID, tx.id, { uid, name: member.name }, reason);
      onDone();
    } catch (err) {
      setError(err instanceof PosError ? err.message : "Gagal membatalkan. Periksa koneksi lalu coba lagi.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="rounded-md border border-[#f3c9c6] bg-[#fff8f7] p-4">
      <p className="font-medium">Batalkan {tx.number}?</p>
      <p className="mt-1 text-muted">
        Stok {num(tx.itemCount)} item dikembalikan ke cabang, dan omzet {longDate(tx.dateKey)} berkurang {rupiah(netOf(tx))}. Ini
        tidak bisa diurungkan.
      </p>
      <label htmlFor="void-reason" className="mt-3 block font-medium">
        Alasan
      </label>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {QUICK_REASONS.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setReason(r)}
            className={`h-8 rounded-md border px-2.5 text-xs transition-colors ${
              reason === r ? "border-ink bg-surface text-ink" : "border-control bg-surface text-muted hover:border-ink hover:text-ink"
            }`}
          >
            {r}
          </button>
        ))}
      </div>
      <input
        id="void-reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={120}
        placeholder="Atau tulis alasan lain"
        aria-describedby={error ? "void-error" : undefined}
        className="mt-2 h-10 w-full rounded-md border border-control bg-surface px-3 outline-none placeholder:text-muted focus:border-ink"
      />
      {error && (
        <p id="void-error" role="alert" className="mt-2 text-[var(--pill-negative-ink)]">
          {error}
        </p>
      )}
      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="h-10 flex-1 rounded-md bg-negative px-4 font-medium text-white transition-opacity hover:opacity-90 active:opacity-80 disabled:opacity-60"
        >
          {busy ? "Membatalkan…" : `Batalkan ${rupiah(tx.total)}`}
        </button>
        <button type="button" onClick={onCancel} className="h-10 rounded-md border border-control bg-surface px-4 font-medium hover:border-ink">
          Kembali
        </button>
      </div>
    </form>
  );
}

export function TxDetail({
  tx,
  member,
  uid,
  onClose,
  onReprint,
}: {
  tx: TxRow;
  member: Member;
  uid: string;
  onClose: () => void;
  onReprint: () => void;
}) {
  const [voiding, setVoiding] = useState(false);
  const canVoid = member.role !== "cashier" && tx.status === "completed";
  const created = tx.createdAt?.toDate();
  const voidedAt = tx.voidedAt?.toDate();

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-none items-start justify-between gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 id="tx-detail-title" className="num text-base font-medium">
              {tx.number}
            </h2>
            <StatusPill status={tx.status} />
          </div>
          <p className="mt-0.5 text-muted">
            {longDate(tx.dateKey)}
            {created && ` · ${jamWib(created)}`}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup detail"
          className="-mr-2 flex size-9 flex-none items-center justify-center rounded-md text-muted hover:bg-active hover:text-ink"
        >
          <X size={18} strokeWidth={1.5} aria-hidden />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        {tx.status === "void" && (
          <div className="mb-4 rounded-md bg-[var(--pill-negative-bg)] px-3 py-2.5 text-[var(--pill-negative-ink)]">
            <p className="font-medium">
              Dibatalkan{tx.voidedByName ? ` oleh ${tx.voidedByName}` : ""}
              {voidedAt && ` pukul ${jamWib(voidedAt)}`}
            </p>
            {tx.voidReason && <p>Alasan: {tx.voidReason}</p>}
          </div>
        )}

        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
          <dt className="text-muted">Cabang</dt>
          <dd>{tx.storeName.replace("El Robusta - ", "")}</dd>
          <dt className="text-muted">Kasir</dt>
          <dd>{tx.cashierName}</dd>
          <dt className="text-muted">Bayar</dt>
          <dd>{PAYMENT_LABEL[tx.paymentMethod]}</dd>
          {tx.customerName && (
            <>
              <dt className="text-muted">Pelanggan</dt>
              <dd>{tx.customerName}</dd>
            </>
          )}
        </dl>

        <table className="num mt-5 w-full">
          <caption className="sr-only">Item</caption>
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="pb-1.5 font-normal">Item</th>
              <th className="pb-1.5 text-right font-normal">Jml</th>
              <th className="pb-1.5 text-right font-normal">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {tx.items.map((i) => (
              <tr key={i.productId} className="border-t border-rule">
                <td className="py-2 pr-3">
                  <span className="block">{i.name}</span>
                  <span className="text-xs text-muted">{rupiah(i.price)}</span>
                </td>
                <td className="py-2 text-right align-top">{num(i.qty)}</td>
                <td className="py-2 text-right align-top">{rupiah(i.subtotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="num mt-2 flex flex-col gap-1 border-t border-border pt-3">
          <div className="flex justify-between">
            <dt className="text-muted">Subtotal</dt>
            <dd>{rupiah(tx.subtotal)}</dd>
          </div>
          {tx.discount > 0 && (
            <div className="flex justify-between">
              <dt className="text-muted">Diskon</dt>
              <dd>−{rupiah(tx.discount)}</dd>
            </div>
          )}
          {!!tx.service && (
            <div className="flex justify-between">
              <dt className="text-muted">Service {tx.serviceRate}%</dt>
              <dd>{rupiah(tx.service)}</dd>
            </div>
          )}
          {!!tx.tax && (
            <div className="flex justify-between">
              <dt className="text-muted">
                {tx.taxName ?? "Pajak"} {tx.taxRate}%
              </dt>
              <dd>{rupiah(tx.tax)}</dd>
            </div>
          )}
          <div className="flex items-baseline justify-between">
            <dt className="font-medium">Total</dt>
            <dd className={`text-xl font-bold ${tx.status === "void" ? "text-muted line-through" : ""}`}>{rupiah(tx.total)}</dd>
          </div>
          {tx.paymentMethod === "cash" && tx.cashReceived !== undefined && (
            <>
              <div className="flex justify-between">
                <dt className="text-muted">Uang diterima</dt>
                <dd>{rupiah(tx.cashReceived)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Kembalian</dt>
                <dd>{rupiah(tx.change ?? 0)}</dd>
              </div>
            </>
          )}
          {member.role !== "cashier" && tx.status === "completed" && (
            <div className="flex justify-between">
              <dt className="text-muted">Laba kotor</dt>
              <dd>{rupiah(netOf(tx) - tx.totalCost)}</dd>
            </div>
          )}
        </dl>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={onReprint}
            className="flex h-10 items-center justify-center gap-2 rounded-md border border-control bg-surface font-medium hover:border-ink"
          >
            <Printer size={16} strokeWidth={1.5} aria-hidden />
            Cetak ulang struk
          </button>
          {canVoid && !voiding && (
            <button
              type="button"
              onClick={() => setVoiding(true)}
              className="h-10 rounded-md font-medium text-negative hover:bg-[var(--pill-negative-bg)]"
            >
              Batalkan transaksi
            </button>
          )}
          {canVoid && voiding && (
            <VoidForm tx={tx} member={member} uid={uid} onDone={() => setVoiding(false)} onCancel={() => setVoiding(false)} />
          )}
          {member.role === "cashier" && tx.status === "completed" && (
            <p className="text-center text-xs text-muted">Pembatalan hanya bisa dilakukan manager atau owner.</p>
          )}
        </div>
      </div>
    </div>
  );
}
