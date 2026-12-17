"use client";

import { Download } from "lucide-react";
import { useMemo, useState } from "react";
import { changeRatio, dayName, jamWib, longDate, pct, rupiah, signedPct } from "@/lib/format";
import {
  CLOSE_HOUR,
  OPEN_HOUR,
  type Period,
  type SummaryDoc,
  periodKeys,
  pick,
  revenueUntil,
  sumTotals,
} from "@/lib/pos/dashboard";
import { jakartaKeys } from "@/lib/pos/pos-service";
import type { Member } from "@/lib/pos/types";
import { useCatalog } from "@/components/kasir/use-catalog";
import { summarySheets } from "@/lib/pos/report";
import { downloadXlsx } from "@/lib/pos/xlsx";
import { BranchTable, LowStockCard, PaymentCard, RecentTxCard, TopProductsCard } from "./cards";
import { type Clock, OverviewCard, type ScopeStat } from "./overview-card";
import { Shell } from "./shell";
import { ErrorBlock } from "./ui";
import {
  type StoreRow,
  useHistorySummaries,
  useLowStock,
  useMergedSummaries,
  useNow,
  useRecentTransactions,
  useStores,
  useTodaySummaries,
} from "./use-dashboard-data";

const PERIODS: { id: Period; label: string }[] = [
  { id: "today", label: "Hari ini" },
  { id: "7d", label: "7 hari" },
  { id: "30d", label: "30 hari" },
];

function makeClock(now: Date): Clock {
  const { dateKey, hourKey } = jakartaKeys(now);
  return { today: dateKey, hour: Number(hourKey), fraction: now.getUTCMinutes() / 60, now };
}

function buildStats(docs: SummaryDoc[], stores: StoreRow[], period: Period, clock: Clock): ScopeStat[] {
  const keys = periodKeys(period, clock.today);
  const scopes = [{ id: "ALL", label: "Semua cabang" }, ...stores.map((s) => ({ id: s.id, label: s.city }))];
  return scopes.map(({ id, label }) => {
    const current = sumTotals(pick(docs, id, keys.current));
    const previous = sumTotals(pick(docs, id, keys.previous));
    let comparisonRevenue = previous.revenue;
    if (period === "today") {
      // jam yang sama minggu lalu, bukan sehari penuh
      const lastWeek = docs.find((d) => d.scope === id && d.key === keys.previous[0]);
      comparisonRevenue =
        clock.hour < OPEN_HOUR ? 0 : clock.hour >= CLOSE_HOUR ? previous.revenue : revenueUntil(lastWeek, clock.hour, clock.fraction);
    }
    return { id, label, current, previous, comparisonRevenue, revenueChange: changeRatio(current.revenue, comparisonRevenue) };
  });
}

/** Satu kalimat temuan di bawah judul: angka utama, pembandingnya, dan cabang yang perlu dilihat. */
function finding(stats: ScopeStat[], period: Period, clock: Clock) {
  const all = stats[0];
  const branches = stats.slice(1);
  if (period === "today" && clock.hour < OPEN_HOUR) return "Kedai belum buka. Semua cabang buka pukul 07.00 WIB.";
  const base =
    period === "today"
      ? `Omzet hari ini ${rupiah(all.current.revenue)}`
      : `Omzet ${period === "7d" ? "7" : "30"} hari terakhir ${rupiah(all.current.revenue)}`;
  const vs = period === "today" ? `${dayName(clock.today)} lalu di jam yang sama` : `${period === "7d" ? "7" : "30"} hari sebelumnya`;
  const change = all.revenueChange === null ? "" : `, ${signedPct(all.revenueChange)} dibanding ${vs}`;

  const worst = branches.filter((b) => b.revenueChange !== null).sort((a, b) => a.revenueChange! - b.revenueChange!)[0];
  let tail = "";
  if (worst && worst.revenueChange! <= -0.05) tail = ` ${worst.label} tertinggal ${signedPct(worst.revenueChange!)}.`;
  else if (branches.length && branches.every((b) => (b.revenueChange ?? 0) > 0)) tail = " Semua cabang di atas pembanding.";
  else {
    const top = [...branches].sort((a, b) => b.current.revenue - a.current.revenue)[0];
    if (top && all.current.revenue > 0) tail = ` ${top.label} menyumbang ${pct(top.current.revenue / all.current.revenue)}.`;
  }
  return `${base}${change}.${tail}`;
}

function downloadReport(docs: SummaryDoc[], stores: StoreRow[], keys: string[], period: Period, today: string) {
  downloadXlsx(`el-robusta-${period}-${today}.xlsx`, summarySheets(docs, stores, keys));
}

export function OwnerDashboard({ member, uid }: { member: Member; uid: string }) {
  const now = useNow();
  const clock = now ? makeClock(now) : null;
  const today = clock?.today ?? null;

  const [period, setPeriod] = useState<Period>("today");
  const [scope, setScope] = useState("ALL");
  const storeFilter = scope === "ALL" ? null : scope;

  const storesState = useStores();
  const stores = storesState.status === "ready" ? storesState.data : [];
  const todayState = useTodaySummaries(today);
  const historyState = useHistorySummaries(period, today);
  const docs = useMergedSummaries(historyState, todayState);
  const lowStockAll = useLowStock(storeFilter);
  // produk yang dinonaktifkan tidak perlu diingatkan stoknya
  const { products: activeProducts } = useCatalog();
  const lowStock = useMemo(() => {
    if (lowStockAll.status !== "ready" || activeProducts.status !== "ready" || storesState.status !== "ready") return lowStockAll;
    // hanya produk yang masih dijual di cabang yang masih buka
    const ids = new Set(activeProducts.data.map((p) => p.id));
    const open = new Set(storesState.data.map((st) => st.id));
    return { status: "ready" as const, data: lowStockAll.data.filter((i) => ids.has(i.productId) && open.has(i.storeId)) };
  }, [lowStockAll, activeProducts, storesState]);
  const recent = useRecentTransactions(storeFilter);

  const keys = useMemo(() => (today ? periodKeys(period, today) : { current: [], previous: [] }), [period, today]);
  const stats = useMemo(
    () => (docs && clock && storesState.status === "ready" ? buildStats(docs, storesState.data, period, clock) : null),
    // clock berubah tiap 30 detik; cukup bergantung pada jam & menitnya
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [docs, storesState, period, today, clock?.hour, clock?.fraction],
  );
  const selected = stats?.find((s) => s.id === scope) ?? null;
  const periodLabel = period === "today" ? "Hari ini" : period === "7d" ? "7 hari terakhir" : "30 hari terakhir";
  const comparisonLabel = period === "today" ? `vs ${today ? dayName(today) : ""} lalu` : `vs ${period === "7d" ? "7" : "30"} hari sebelumnya`;
  const updatedAt = todayState.status === "ready" ? todayState.data.updatedAt : null;
  const loadError = [storesState, todayState, historyState].find((s) => s.status === "error");

  return (
    <Shell member={member} storeCount={stores.length}>
      <div className="flex flex-col gap-3">
        {/* judul: kata benda + temuan hari ini */}
        <div className="flex flex-col gap-4 px-1 pt-4 lg:flex-row lg:items-end lg:justify-between lg:px-5 lg:pt-2">
          <div className="min-w-0">
            <h1 className="text-2xl leading-8 font-medium tracking-[-0.01em]">Ringkasan</h1>
            <p className="mt-1 max-w-[72ch] text-[15px] leading-6 text-muted">
              {stats && clock ? finding(stats, period, clock) : today ? longDate(today) : " "}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="num text-xs text-muted" aria-live="polite">
              {updatedAt ? `Live · transaksi terakhir ${jamWib(updatedAt)}` : ""}
            </span>
            <div role="radiogroup" aria-label="Periode" className="flex h-9 rounded-md bg-raised p-0.5">
              {PERIODS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={period === p.id}
                  onClick={() => setPeriod(p.id)}
                  className={`rounded-[5px] px-3 transition-colors ${
                    period === p.id ? "bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--border)]" : "text-muted hover:text-ink"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!docs || !today}
              onClick={() => docs && today && downloadReport(docs, stores, keys.current, period, today)}
              className="flex h-9 items-center gap-2 rounded-md bg-ink px-3 font-medium text-white transition-opacity hover:opacity-90 active:opacity-80 disabled:opacity-50"
            >
              <Download size={16} strokeWidth={1.5} aria-hidden />
              Unduh laporan
            </button>
          </div>
        </div>

        {loadError && loadError.status === "error" && (
          <div className="rounded-lg border border-border bg-surface pt-4">
            <ErrorBlock what="ringkasan penjualan" retry={loadError.retry} />
          </div>
        )}

        {clock && (
          <OverviewCard period={period} clock={clock} stats={stats} selected={scope} onSelect={setScope} docs={docs} keys={keys} />
        )}

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <LowStockCard state={lowStock} stores={stores} me={member} uid={uid} />
          <TopProductsCard totals={selected?.current ?? null} periodLabel={periodLabel} />
          <RecentTxCard state={recent} stores={stores} />
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <BranchTable stats={stats} comparisonLabel={comparisonLabel} today={period === "today"} />
          </div>
          <PaymentCard totals={selected?.current ?? null} periodLabel={periodLabel} />
        </div>
      </div>
    </Shell>
  );
}
