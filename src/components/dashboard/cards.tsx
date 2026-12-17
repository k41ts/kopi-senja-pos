"use client";

import Link from "next/link";
import { useState } from "react";
import { BIZ_ID, db } from "@/lib/firebase";
import { jamWib, num, pct, rupiah } from "@/lib/format";
import { PAYMENT_LABEL, type Totals, avgTicket, margin, topProducts } from "@/lib/pos/dashboard";
import { PosError, adjustStock } from "@/lib/pos/pos-service";
import type { Member, PaymentMethod } from "@/lib/pos/types";
import type { ScopeStat } from "./overview-card";
import { Delta, ErrorBlock, Panel, PanelHeader, SkeletonRows } from "./ui";
import type { InventoryRow, Loadable, StoreRow, TxRow } from "./use-dashboard-data";

const VISIBLE = 5;

// ---------- stok menipis ----------

export function LowStockCard({
  state,
  stores,
  me,
  uid,
}: {
  state: Loadable<InventoryRow[]>;
  stores: StoreRow[];
  me: Member;
  uid: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const cityOf = (id: string) => stores.find((s) => s.id === id)?.city ?? "—";
  const rows = state.status === "ready" ? state.data : [];
  const shown = expanded ? rows : rows.slice(0, VISIBLE);
  const empty = state.status === "ready" && rows.length === 0;

  return (
    <Panel className="flex h-full flex-col">
      <PanelHeader
        title="Stok menipis"
        right={
          state.status === "ready" && rows.length > 0 ? (
            <span className="num">
              {num(rows.length)} item di bawah batas minimum
            </span>
          ) : null
        }
      />
      {state.status === "loading" && <SkeletonRows rows={VISIBLE} />}
      {state.status === "error" && <ErrorBlock what="stok" retry={state.retry} />}
      {empty && (
        <p className="mx-5 mb-4 rounded-md border border-dashed border-control px-3 py-2.5 text-muted">
          Semua stok di atas batas minimum.
        </p>
      )}
      {shown.length > 0 && (
        <ul className="px-5">
          {shown.map((r) => (
            <RestockRow key={r.id} row={r} city={cityOf(r.storeId)} me={me} uid={uid} />
          ))}
        </ul>
      )}
      {rows.length > VISIBLE && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mx-5 mt-auto mb-4 self-start pt-1 font-medium text-ink underline-offset-2 hover:underline"
        >
          {expanded ? "Tampilkan lebih sedikit" : `Lihat semua ${num(rows.length)}`}
        </button>
      )}
      {rows.length > 0 && rows.length <= VISIBLE && <div className="h-3" />}
    </Panel>
  );
}

function RestockRow({ row, city, me, uid }: { row: InventoryRow; city: string; me: Member; uid: string }) {
  const suggestion = Math.max(row.minQty * 3 - row.qty, 1);
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState(String(suggestion));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const out = row.qty === 0;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(qty);
    if (!Number.isInteger(n) || n <= 0) return setError("Isi jumlah bulat lebih dari 0.");
    setBusy(true);
    setError("");
    try {
      await adjustStock(db, {
        bizId: BIZ_ID,
        storeId: row.storeId,
        productId: row.productId,
        qtyChange: n,
        type: "restock",
        by: { uid, name: me.name },
        note: "Restock dari dashboard owner",
      });
      setOpen(false); // baris hilang sendiri kalau stok sudah di atas minimum
    } catch (err) {
      setError(err instanceof PosError ? err.message : "Gagal menyimpan. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="border-t border-rule py-2.5 first:border-t-0">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate">{row.productName}</p>
          <p className="num text-xs text-muted">
            {city} · <span className={out ? "text-negative" : "text-ink"}>{out ? "habis" : `sisa ${num(row.qty)}`}</span> dari min.{" "}
            {num(row.minQty)}
          </p>
        </div>
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="h-8 flex-none rounded-md border border-control px-3 font-medium transition-colors hover:border-ink active:bg-raised"
          >
            Tambah stok
          </button>
        )}
      </div>
      {open && (
        <form onSubmit={save} className="mt-2 flex flex-wrap items-center gap-2">
          <label htmlFor={`qty-${row.id}`} className="sr-only">
            Jumlah tambahan {row.productName} di {city}
          </label>
          <input
            id={`qty-${row.id}`}
            inputMode="numeric"
            value={qty}
            onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))}
            className="num h-8 w-20 rounded-md border border-control px-2 text-right outline-none focus:border-ink"
            autoFocus
          />
          <span className="text-muted">masuk</span>
          <button type="submit" disabled={busy} className="ml-auto h-8 rounded-md bg-ink px-3 font-medium text-white hover:opacity-90 disabled:opacity-60">
            {busy ? "Menyimpan…" : "Simpan"}
          </button>
          <button type="button" onClick={() => setOpen(false)} className="h-8 rounded-md px-2 text-muted hover:text-ink">
            Batal
          </button>
          {error && (
            <p role="alert" className="w-full text-xs text-negative">
              {error}
            </p>
          )}
        </form>
      )}
    </li>
  );
}

// ---------- produk terlaris ----------

export function TopProductsCard({ totals, periodLabel }: { totals: Totals | null; periodLabel: string }) {
  const rows = totals ? topProducts(totals, VISIBLE) : [];
  const max = rows[0]?.revenue ?? 0;
  return (
    <Panel className="h-full">
      <PanelHeader title="Produk terlaris" right={<span>{periodLabel}, menurut omzet</span>} />
      {!totals && <SkeletonRows rows={VISIBLE} />}
      {totals && rows.length === 0 && (
        <p className="mx-5 mb-4 rounded-md border border-dashed border-control px-3 py-2.5 text-muted">Belum ada penjualan di periode ini.</p>
      )}
      {rows.length > 0 && (
        <ol className="px-5 pb-4">
          {rows.map((p, i) => (
            <li key={p.id} className="border-t border-rule py-2.5 first:border-t-0">
              <div className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className="num font-medium">{rupiah(p.revenue)}</span>
              </div>
              <div className="mt-1.5 flex items-center gap-3">
                <span className="relative h-0.5 flex-1 rounded bg-rule">
                  <span
                    className="absolute inset-y-0 left-0 rounded"
                    style={{ width: `${(p.revenue / max) * 100}%`, background: i === 0 ? "var(--text)" : "#b5b5b5" }}
                  />
                </span>
                <span className="num w-20 text-right text-xs text-muted">{num(p.qty)} terjual</span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

// ---------- transaksi terbaru ----------

function itemsSummary(tx: TxRow) {
  const [first, ...rest] = tx.items;
  if (!first) return "—";
  const head = `${first.name}${first.qty > 1 ? ` ×${first.qty}` : ""}`;
  return rest.length ? `${head} +${rest.length} lainnya` : head;
}

export function RecentTxCard({ state, stores }: { state: Loadable<TxRow[]>; stores: StoreRow[] }) {
  const cityOf = (id: string) => stores.find((s) => s.id === id)?.city ?? "—";
  return (
    <Panel className="h-full">
      <PanelHeader
        title="Transaksi terbaru"
        right={
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span aria-hidden className="size-1.5 rounded-full bg-positive" />
              Live
            </span>
            <Link href="/transaksi" className="font-medium text-ink hover:underline">
              Lihat semua
            </Link>
          </span>
        }
      />
      {state.status === "loading" && <SkeletonRows rows={VISIBLE} />}
      {state.status === "error" && <ErrorBlock what="transaksi" retry={state.retry} />}
      {state.status === "ready" && state.data.length === 0 && (
        <p className="mx-5 mb-4 rounded-md border border-dashed border-control px-3 py-2.5 text-muted">Belum ada transaksi.</p>
      )}
      {state.status === "ready" && state.data.length > 0 && (
        <ul className="px-5 pb-4">
          {state.data.slice(0, VISIBLE).map((tx) => {
            const voided = tx.status === "void";
            const time = tx.createdAt?.toDate ? jamWib(tx.createdAt.toDate()) : "—";
            return (
              <li key={tx.id} className="border-t border-rule py-2.5 first:border-t-0">
                <div className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1 truncate">{itemsSummary(tx)}</span>
                  {voided ? (
                    <span className="flex-none rounded px-1.5 py-0.5 text-xs font-medium" style={{ background: "var(--pill-negative-bg)", color: "var(--pill-negative-ink)" }}>
                      Dibatalkan
                    </span>
                  ) : null}
                  <span className={`num font-medium ${voided ? "text-muted line-through" : ""}`}>{rupiah(tx.total)}</span>
                </div>
                <p className="num mt-0.5 text-xs text-muted">
                  {time} · {cityOf(tx.storeId)} · {PAYMENT_LABEL[tx.paymentMethod]} · {tx.number}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

// ---------- perbandingan cabang ----------

export function BranchTable({
  stats,
  comparisonLabel,
  today,
}: {
  stats: ScopeStat[] | null;
  comparisonLabel: string;
  today: boolean;
}) {
  const rows = stats?.filter((s) => s.id !== "ALL") ?? [];
  const all = stats?.find((s) => s.id === "ALL");
  const total = all?.current.revenue ?? 0;

  return (
    <Panel className="h-full overflow-hidden">
      <PanelHeader title="Perbandingan cabang" />
      {!stats ? (
        <SkeletonRows rows={4} />
      ) : (
        <div className="overflow-x-auto px-5 pb-3">
          <table className="w-full min-w-[620px] border-collapse">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="h-9 pr-3 font-normal">Cabang</th>
                <th className="h-9 px-3 text-right font-normal">Omzet</th>
                <th className="h-9 px-3 text-right font-normal">Porsi</th>
                <th className="h-9 px-3 text-right font-normal">Struk</th>
                <th className="h-9 px-3 text-right font-normal">Rata-rata</th>
                <th className="h-9 px-3 text-right font-normal">Margin</th>
                <th className="h-9 pl-3 text-right font-normal">{comparisonLabel}</th>
              </tr>
            </thead>
            <tbody>
              {[...rows, ...(all ? [all] : [])].map((s) => {
                const isAll = s.id === "ALL";
                return (
                  <tr key={s.id} className={`border-t ${isAll ? "border-border" : "border-rule"}`}>
                    <td className={`h-11 pr-3 ${isAll ? "font-medium" : ""}`}>{isAll ? "Semua cabang" : s.label}</td>
                    <td className="num h-11 px-3 text-right font-bold">{rupiah(s.current.revenue)}</td>
                    <td className="num h-11 px-3 text-right text-muted">{total > 0 ? pct(s.current.revenue / total) : "—"}</td>
                    <td className="num h-11 px-3 text-right">{num(s.current.receipts)}</td>
                    <td className="num h-11 px-3 text-right">{rupiah(avgTicket(s.current))}</td>
                    <td className="num h-11 px-3 text-right">{pct(margin(s.current))}</td>
                    <td className="h-11 pl-3 text-right">
                      <Delta ratio={s.revenueChange} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {today && <p className="pt-2 text-xs text-muted">Perubahan omzet dihitung terhadap minggu lalu sampai jam yang sama.</p>}
        </div>
      )}
    </Panel>
  );
}

// ---------- metode pembayaran ----------

const PAY_ORDER: PaymentMethod[] = ["qris", "cash", "debit", "transfer"];
const PAY_SHADE: Record<PaymentMethod, string> = { qris: "#141414", cash: "#5a5a5a", debit: "#9a9a9a", transfer: "#cdcdcd" };

export function PaymentCard({ totals, periodLabel }: { totals: Totals | null; periodLabel: string }) {
  const total = totals ? PAY_ORDER.reduce((a, m) => a + (totals.byPayment[m] ?? 0), 0) : 0;
  return (
    <Panel className="h-full">
      <PanelHeader title="Metode pembayaran" right={<span>{periodLabel}</span>} />
      {!totals ? (
        <SkeletonRows rows={4} />
      ) : total === 0 ? (
        <p className="mx-5 mb-4 rounded-md border border-dashed border-control px-3 py-2.5 text-muted">Belum ada pembayaran di periode ini.</p>
      ) : (
        <div className="px-5 pb-4">
          <div className="flex h-3 gap-0.5 overflow-hidden rounded" role="img" aria-label="Porsi tiap metode pembayaran">
            {PAY_ORDER.map((m) => {
              const v = totals.byPayment[m] ?? 0;
              return v > 0 ? <span key={m} style={{ width: `${(v / total) * 100}%`, background: PAY_SHADE[m] }} /> : null;
            })}
          </div>
          <table className="mt-3 w-full">
            <tbody>
              {PAY_ORDER.map((m) => {
                const v = totals.byPayment[m] ?? 0;
                return (
                  <tr key={m} className="border-t border-rule first:border-t-0">
                    <td className="h-10">
                      <span className="flex items-center gap-2">
                        <span aria-hidden className="size-2 rounded-sm" style={{ background: PAY_SHADE[m] }} />
                        {PAYMENT_LABEL[m]}
                      </span>
                    </td>
                    <td className="num h-10 text-right">{rupiah(v)}</td>
                    <td className="num h-10 w-16 text-right text-muted">{pct(v / total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
