"use client";

import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Shell } from "@/components/dashboard/shell";
import { ErrorBlock, Panel, SkeletonRows } from "@/components/dashboard/ui";
import { type StoreRow, type TxRow, useNow, useStores } from "@/components/dashboard/use-dashboard-data";
import { Receipt, type ReceiptData } from "@/components/kasir/receipt";
import { jamWib, longDate, num, rupiah } from "@/lib/format";
import { PAYMENT_LABEL, addDays } from "@/lib/pos/dashboard";
import { jakartaKeys } from "@/lib/pos/pos-service";
import type { Member, PaymentMethod } from "@/lib/pos/types";
import { useMediaQuery } from "@/lib/use-media";
import { StatusPill, TxDetail } from "./tx-detail";
import { type StatusFilter, type TxFilter, dayStats, filterTransactions, itemSummary, useDayTransactions } from "./use-transactions";

const EMPTY_FILTER: TxFilter = { status: "all", payment: "all", search: "" };
const city = (storeName: string) => storeName.replace("El Robusta - ", "");

function toReceipt(tx: TxRow, stores: StoreRow[]): ReceiptData {
  const store = stores.find((s) => s.id === tx.storeId);
  return {
    number: tx.number,
    at: tx.createdAt?.toDate() ?? new Date(`${tx.dateKey}T${tx.hourKey}:00:00+07:00`),
    store: { name: tx.storeName, address: store?.address ?? "", city: store?.city ?? city(tx.storeName) },
    cashier: tx.cashierName,
    lines: tx.items.map((i) => ({ productId: i.productId, qty: i.qty, name: i.name, price: i.price, subtotal: i.subtotal, stock: null })),
    subtotal: tx.subtotal,
    discount: tx.discount,
    service: tx.service,
    serviceRate: tx.serviceRate,
    tax: tx.tax,
    taxRate: tx.taxRate,
    taxName: tx.taxName,
    total: tx.total,
    customerName: tx.customerName,
    method: tx.paymentMethod,
    cash: tx.cashReceived,
    change: tx.change,
    voided: tx.status === "void",
  };
}

function DayPicker({ value, today, onChange }: { value: string; today: string; onChange: (k: string) => void }) {
  const isToday = value === today;
  const btn = "flex size-9 items-center justify-center rounded-md border border-control bg-surface hover:border-ink disabled:opacity-40 disabled:hover:border-control";
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" className={btn} aria-label="Hari sebelumnya" onClick={() => onChange(addDays(value, -1))}>
        <ChevronLeft size={16} aria-hidden />
      </button>
      <label className="sr-only" htmlFor="tx-date">
        Tanggal
      </label>
      <input
        id="tx-date"
        type="date"
        value={value}
        max={today}
        onChange={(e) => e.target.value && onChange(e.target.value > today ? today : e.target.value)}
        className="num h-9 rounded-md border border-control bg-surface px-2.5 outline-none focus:border-ink"
      />
      <button type="button" className={btn} aria-label="Hari berikutnya" disabled={isToday} onClick={() => onChange(addDays(value, 1))}>
        <ChevronRight size={16} aria-hidden />
      </button>
      {!isToday && (
        <button type="button" onClick={() => onChange(today)} className="h-9 rounded-md px-2.5 font-medium hover:bg-active">
          Hari ini
        </button>
      )}
    </div>
  );
}

function Filters({ filter, setFilter, counts }: { filter: TxFilter; setFilter: (f: TxFilter) => void; counts: Record<StatusFilter, number> }) {
  const tabs: { id: StatusFilter; label: string }[] = [
    { id: "all", label: "Semua" },
    { id: "completed", label: "Selesai" },
    { id: "void", label: "Dibatalkan" },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2 px-5 pt-4 pb-3">
      <div className="relative min-w-[220px] flex-1">
        <Search size={16} strokeWidth={1.5} aria-hidden className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <label htmlFor="tx-search" className="sr-only">
          Cari nomor struk, produk, atau kasir
        </label>
        <input
          id="tx-search"
          value={filter.search}
          onChange={(e) => setFilter({ ...filter, search: e.target.value })}
          placeholder="Cari nomor struk, produk, atau kasir"
          autoComplete="off"
          className="h-9 w-full rounded-md border border-control bg-surface pr-9 pl-9 outline-none placeholder:text-muted focus:border-ink"
        />
        {filter.search && (
          <button
            type="button"
            aria-label="Hapus pencarian"
            onClick={() => setFilter({ ...filter, search: "" })}
            className="absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 items-center justify-center rounded text-muted hover:text-ink"
          >
            <X size={14} aria-hidden />
          </button>
        )}
      </div>
      <div role="radiogroup" aria-label="Status" className="flex rounded-md bg-raised p-0.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={filter.status === t.id}
            onClick={() => setFilter({ ...filter, status: t.id })}
            className={`h-8 rounded-[5px] px-3 whitespace-nowrap transition-colors ${
              filter.status === t.id ? "bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--border)]" : "text-muted hover:text-ink"
            }`}
          >
            {t.label} <span className="num text-muted">{num(counts[t.id])}</span>
          </button>
        ))}
      </div>
      <label className="sr-only" htmlFor="tx-payment">
        Metode bayar
      </label>
      <select
        id="tx-payment"
        value={filter.payment}
        onChange={(e) => setFilter({ ...filter, payment: e.target.value as PaymentMethod | "all" })}
        className="h-9 rounded-md border border-control bg-surface px-2 outline-none focus:border-ink"
      >
        <option value="all">Semua metode</option>
        {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((m) => (
          <option key={m} value={m}>
            {PAYMENT_LABEL[m]}
          </option>
        ))}
      </select>
    </div>
  );
}

function TxTable({ rows, showStore, selected, onSelect }: { rows: TxRow[]; showStore: boolean; selected: string | null; onSelect: (id: string) => void }) {
  return (
    <table className="num w-full">
      <caption className="sr-only">Daftar transaksi</caption>
      <thead>
        <tr className="border-y border-rule text-left text-xs text-muted">
          <th className="py-2 pl-5 font-normal">Jam</th>
          <th className="py-2 font-normal">No. struk</th>
          {showStore && <th className="py-2 font-normal">Cabang</th>}
          <th className="hidden py-2 font-normal 2xl:table-cell">Kasir</th>
          <th className="py-2 font-normal">Pesanan</th>
          <th className="py-2 font-normal">Bayar</th>
          <th className="py-2 text-right font-normal">Total</th>
          <th className="py-2 pr-5 pl-4 font-normal">Status</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((t) => {
          const at = t.createdAt?.toDate();
          const isSel = t.id === selected;
          return (
            <tr
              key={t.id}
              onClick={() => onSelect(t.id)}
              className={`cursor-pointer border-b border-rule transition-colors last:border-b-0 ${isSel ? "bg-active" : "hover:bg-[#fafafa]"}`}
            >
              <td className="py-2.5 pl-5 text-muted">{at ? jamWib(at) : `${t.hourKey}.00`}</td>
              <td className="py-2.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(t.id);
                  }}
                  aria-expanded={isSel}
                  className="font-medium hover:underline"
                >
                  {t.number}
                </button>
              </td>
              {showStore && <td className="py-2.5">{city(t.storeName)}</td>}
              <td className="hidden py-2.5 2xl:table-cell">{t.cashierName}</td>
              <td className="max-w-[240px] truncate py-2.5 pr-3">{itemSummary(t)}</td>
              <td className="py-2.5">{PAYMENT_LABEL[t.paymentMethod]}</td>
              <td className={`py-2.5 text-right font-medium ${t.status === "void" ? "text-muted line-through" : ""}`}>{rupiah(t.total)}</td>
              <td className="py-2.5 pr-5 pl-4">
                <StatusPill status={t.status} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function TxList({ rows, showStore, selected, onSelect }: { rows: TxRow[]; showStore: boolean; selected: string | null; onSelect: (id: string) => void }) {
  return (
    <ul className="num">
      {rows.map((t) => {
        const at = t.createdAt?.toDate();
        return (
          <li key={t.id} className="border-t border-rule first:border-t-0">
            <button
              type="button"
              onClick={() => onSelect(t.id)}
              aria-expanded={t.id === selected}
              className="flex w-full items-start justify-between gap-3 px-5 py-3 text-left active:bg-active"
            >
              <span className="min-w-0">
                <span className="block truncate">{itemSummary(t)}</span>
                <span className="block text-xs text-muted">
                  {at ? jamWib(at) : `${t.hourKey}.00`}
                  {showStore && ` · ${city(t.storeName)}`} · {PAYMENT_LABEL[t.paymentMethod]} ·{" "}
                  <span className="whitespace-nowrap">{t.number}</span>
                </span>
              </span>
              <span className="flex flex-none flex-col items-end gap-1">
                <span className={`font-medium ${t.status === "void" ? "text-muted line-through" : ""}`}>{rupiah(t.total)}</span>
                {t.status === "void" && <StatusPill status="void" />}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function TransactionsView({ member, uid }: { member: Member; uid: string }) {
  const isOwner = member.role === "owner";
  const storesState = useStores();
  const stores = useMemo(() => {
    if (storesState.status !== "ready") return [];
    return isOwner ? storesState.data : storesState.data.filter((s) => member.storeIds.includes(s.id));
  }, [storesState, isOwner, member.storeIds]);

  const now = useNow();
  const today = now ? jakartaKeys(now).dateKey : null;
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const dateKey = pickedDate ?? today;

  // owner: null = semua cabang. Role lain wajib satu cabang (rules menolak query lintas cabang).
  const [pickedStore, setPickedStore] = useState<string | null | undefined>(undefined);
  const storeId = pickedStore !== undefined ? pickedStore : isOwner ? null : (stores[0]?.id ?? null);
  const ready = isOwner || storeId !== null;

  const txState = useDayTransactions(ready ? dateKey : null, storeId);
  const [filter, setFilter] = useState<TxFilter>(EMPTY_FILTER);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reprint, setReprint] = useState<ReceiptData | null>(null);

  const rows = useMemo(() => (txState.status === "ready" ? txState.data : []), [txState]);
  const visible = useMemo(() => filterTransactions(rows, filter), [rows, filter]);
  const counts = useMemo(() => {
    const base = filterTransactions(rows, { ...filter, status: "all" });
    const voids = base.filter((t) => t.status === "void").length;
    return { all: base.length, completed: base.length - voids, void: voids };
  }, [rows, filter]);
  const stats = dayStats(rows);
  const selected = rows.find((t) => t.id === selectedId) ?? null;

  const wide = useMediaQuery("(min-width: 1280px)");
  const desktopTable = useMediaQuery("(min-width: 768px)");
  const showStore = isOwner && storeId === null;
  const scopeName = storeId ? city(stores.find((s) => s.id === storeId)?.name ?? "") : "semua cabang";
  const isToday = dateKey === today;

  useEffect(() => {
    if (!selected || wide) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelectedId(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, wide]);

  const finding =
    txState.status !== "ready"
      ? null
      : rows.length === 0
        ? `Belum ada transaksi ${isToday ? "hari ini" : `pada ${dateKey ? longDate(dateKey) : ""}`} di ${scopeName}.`
        : `Omzet bersih ${rupiah(stats.revenue)} dari ${num(stats.receipts)} struk ${isToday ? "hari ini" : "hari itu"} di ${scopeName}. ${
            stats.voids ? `${num(stats.voids)} dibatalkan senilai ${rupiah(stats.voidValue)}.` : "Tidak ada yang dibatalkan."
          }`;

  const detail = selected && (
    <TxDetail
      key={selected.id}
      tx={selected}
      member={member}
      uid={uid}
      onClose={() => setSelectedId(null)}
      onReprint={() => setReprint(toReceipt(selected, stores))}
    />
  );

  const filtered = filter.search !== "" || filter.status !== "all" || filter.payment !== "all";

  return (
    <Shell member={member} storeCount={storesState.status === "ready" ? storesState.data.length : 0} current="transaksi">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-2 pb-5 lg:pt-0">
        <div className="min-w-0 max-w-[640px]">
          <h1 className="text-2xl font-medium tracking-[-0.01em]">Transaksi</h1>
          <p className="mt-1 text-muted" aria-live="polite">
            {finding ?? "Memuat transaksi…"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {stores.length > 1 && (
            <>
              <label className="sr-only" htmlFor="tx-store">
                Cabang
              </label>
              <select
                id="tx-store"
                value={storeId ?? "all"}
                onChange={(e) => {
                  setPickedStore(e.target.value === "all" ? null : e.target.value);
                  setSelectedId(null);
                }}
                className="h-9 rounded-md border border-control bg-surface px-2 font-medium outline-none focus:border-ink"
              >
                {isOwner && <option value="all">Semua cabang</option>}
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.city}
                  </option>
                ))}
              </select>
            </>
          )}
          {today && dateKey && (
            <DayPicker
              value={dateKey}
              today={today}
              onChange={(k) => {
                setPickedDate(k === today ? null : k);
                setSelectedId(null);
              }}
            />
          )}
        </div>
      </div>

      <div className={wide && selected ? "grid grid-cols-[minmax(0,1fr)_380px] items-start gap-3" : ""}>
        <Panel className="overflow-hidden">
          <Filters filter={filter} setFilter={setFilter} counts={counts} />
          {txState.status === "loading" && (
            <div className="px-5 pb-5">
              <SkeletonRows rows={8} />
            </div>
          )}
          {txState.status === "error" && (
            <div className="px-5 pb-5">
              <ErrorBlock what="transaksi" retry={txState.retry} />
            </div>
          )}
          {txState.status === "ready" && rows.length === 0 && (
            <p className="mx-5 mb-5 rounded-md border border-dashed border-control px-3 py-8 text-center text-muted">
              Belum ada transaksi di tanggal ini.
            </p>
          )}
          {txState.status === "ready" && rows.length > 0 && visible.length === 0 && (
            <div className="mx-5 mb-5 rounded-md border border-dashed border-control px-3 py-8 text-center text-muted">
              Tidak ada transaksi yang cocok dengan filter ini.{" "}
              <button type="button" onClick={() => setFilter(EMPTY_FILTER)} className="font-medium text-ink hover:underline">
                Hapus filter
              </button>
            </div>
          )}
          {visible.length > 0 &&
            (desktopTable ? (
              <TxTable rows={visible} showStore={showStore} selected={selectedId} onSelect={setSelectedId} />
            ) : (
              <TxList rows={visible} showStore={showStore} selected={selectedId} onSelect={setSelectedId} />
            ))}
          {visible.length > 0 && (
            <p className="num border-t border-rule px-5 py-3 text-xs text-muted">
              {filtered ? `${num(visible.length)} dari ${num(rows.length)} transaksi` : `${num(rows.length)} transaksi`}
              {isToday && " · bertambah otomatis saat ada penjualan baru"}
            </p>
          )}
        </Panel>

        {wide && selected && (
          <aside aria-labelledby="tx-detail-title" className="sticky top-6 max-h-[calc(100vh-48px)] overflow-hidden rounded-lg border border-border bg-surface">
            {detail}
          </aside>
        )}
      </div>

      {!wide && selected && (
        <div className="fixed inset-0 z-30 flex justify-end">
          <button type="button" aria-label="Tutup detail" tabIndex={-1} onClick={() => setSelectedId(null)} className="absolute inset-0 bg-black/20" />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tx-detail-title"
            className="relative h-full w-full max-w-[420px] bg-surface shadow-[0_0_24px_rgba(0,0,0,0.12)]"
          >
            {detail}
          </div>
        </div>
      )}

      {reprint && <Receipt data={reprint} mode="reprint" onNew={() => setReprint(null)} />}
    </Shell>
  );
}
