"use client";

import { Download } from "lucide-react";
import { useMemo, useState } from "react";
import { PaymentCard } from "@/components/dashboard/cards";
import { Shell } from "@/components/dashboard/shell";
import { Delta, ErrorBlock, Panel, PanelHeader, SkeletonRows } from "@/components/dashboard/ui";
import { type StoreRow, useNow, useStores } from "@/components/dashboard/use-dashboard-data";
import { useCatalog } from "@/components/kasir/use-catalog";
import { LineChart } from "@/components/line-chart";
import { changeRatio, dayName, num, pct, rupiah, rupiahShort } from "@/lib/format";
import { type SummaryDoc, type Totals, avgTicket, margin, sumTotals } from "@/lib/pos/dashboard";
import { jakartaKeys } from "@/lib/pos/pos-service";
import { activeDays, daysInMonth, monthKeys, monthLabel, prevMonth, summarySheets } from "@/lib/pos/report";
import { downloadXlsx } from "@/lib/pos/xlsx";
import type { Member } from "@/lib/pos/types";
import { type MonthData, useMonthData, useMonths } from "./use-report";

const GREY = "#a8a8a8";
const WEEK = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

interface Computed {
  totals: Totals;
  prevTotals: Totals;
  days: string[];
  prevDays: string[];
  perDay: number;
  prevPerDay: number;
  perDayChange: number | null;
  partial: boolean;
}

function compute(data: MonthData, month: string, scope: string, today: string): Computed {
  const prev = prevMonth(month);
  const totals = sumTotals(data.monthly.filter((d) => d.scope === scope && d.key === month));
  const prevTotals = sumTotals(data.monthly.filter((d) => d.scope === scope && d.key === prev));
  // hari ini belum tutup, jadi tidak ikut rata-rata dan grafik
  const days = activeDays(data.daily, month, today).filter((k) => k < today);
  const prevDays = activeDays(data.daily, prev, today).filter((k) => k < today);
  const byKey = new Map(data.daily.filter((d) => d.scope === scope).map((d) => [d.key, d.revenue]));
  const avg = (ks: string[]) => (ks.length ? ks.reduce((a, k) => a + (byKey.get(k) ?? 0), 0) / ks.length : 0);
  const perDay = avg(days);
  const prevPerDay = avg(prevDays);
  return {
    totals,
    prevTotals,
    days,
    prevDays,
    perDay,
    prevPerDay,
    perDayChange: days.length && prevDays.length ? changeRatio(perDay, prevPerDay) : null,
    partial: month === today.slice(0, 7) || (days.length > 0 && days.length < daysInMonth(month)),
  };
}

function Stat({ label, value, sub }: { label: string; value: string; sub: React.ReactNode }) {
  return (
    <div className="min-w-0 px-5 py-4">
      <p className="text-muted">{label}</p>
      <p className="num mt-1 text-[26px] leading-8 font-bold tracking-[-0.01em]">{value}</p>
      <p className="mt-1 text-xs text-muted">{sub}</p>
    </div>
  );
}

function DailyChart({ daily, days, month, scope, today }: { daily: SummaryDoc[]; days: string[]; month: string; scope: string; today: string }) {
  const prev = prevMonth(month);
  const n = daysInMonth(month);
  const byKey = new Map(daily.filter((d) => d.scope === scope).map((d) => [d.key, d.revenue]));
  // mulai dari hari pertama ada data (bulan pertama bisa dimulai di tengah bulan)
  const curKeys = monthKeys(month).filter((k) => k < today && k >= (days[0] ?? "9999"));
  const prevKeys = monthKeys(prev);
  const current = curKeys.map((k) => ({ x: Number(k.slice(8)), y: byKey.get(k) ?? 0 }));
  const previous = prevKeys.filter((k) => byKey.has(k)).map((k) => ({ x: Number(k.slice(8)), y: byKey.get(k) ?? 0 }));
  const prevName = monthLabel(prev).split(" ")[0];
  const curName = monthLabel(month).split(" ")[0];
  return (
    <LineChart
      ariaLabel={`Omzet per hari ${curName} dibanding ${prevName}`}
      series={[
        { id: "prev", label: prevName, points: previous, color: GREY, width: 2 },
        { id: "cur", label: curName, points: current, color: "var(--hue)", width: 2.5 },
      ]}
      xDomain={[1, n]}
      xTicks={[1, 8, 15, 22, n].map((d) => ({ value: d, label: String(d) }))}
      yFormat={rupiahShort}
      hoverXs={Array.from({ length: n }, (_, i) => i + 1)}
      tooltip={(x) => {
        const day = String(x).padStart(2, "0");
        const cur = byKey.get(`${month}-${day}`);
        const old = byKey.get(`${prev}-${day}`);
        const rows = [];
        if (cur !== undefined) rows.push({ label: curName, value: rupiah(cur), color: "var(--hue)" });
        if (old !== undefined) rows.push({ label: prevName, value: rupiah(old), color: GREY });
        return { title: `Tanggal ${x}`, rows };
      }}
    />
  );
}

function Weekdays({ daily, days, scope }: { daily: SummaryDoc[]; days: string[]; scope: string }) {
  const byKey = new Map(daily.filter((d) => d.scope === scope).map((d) => [d.key, d.revenue]));
  const rows = WEEK.map((name) => {
    const ks = days.filter((k) => dayName(k).toLowerCase() === name.toLowerCase());
    const total = ks.reduce((a, k) => a + (byKey.get(k) ?? 0), 0);
    return { name, avg: ks.length ? total / ks.length : 0, n: ks.length };
  });
  const max = Math.max(...rows.map((r) => r.avg), 1);
  const best = rows.reduce((a, b) => (b.avg > a.avg ? b : a));
  return (
    <Panel className="h-full">
      <PanelHeader title="Rata-rata per hari" right={<span>dalam seminggu</span>} />
      <table className="num mx-5 mb-4 w-[calc(100%-40px)]">
        <caption className="sr-only">Rata-rata omzet per hari dalam seminggu</caption>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-t border-rule first:border-t-0">
              <th scope="row" className="h-9 w-[72px] text-left font-normal">
                {r.name}
              </th>
              <td className="h-9 pr-3" aria-hidden>
                <div className="h-2 rounded-full" style={{ width: `${(r.avg / max) * 100}%`, background: r === best ? "var(--hue)" : "#cfcfcf" }} />
              </td>
              <td className="h-9 w-[72px] text-right">{r.n ? rupiahShort(r.avg) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function BranchReport({ data, month, stores }: { data: MonthData; month: string; stores: StoreRow[] }) {
  const all = sumTotals(data.monthly.filter((d) => d.scope === "ALL" && d.key === month));
  const rows = stores
    .map((s) => ({ s, t: sumTotals(data.monthly.filter((d) => d.scope === s.id && d.key === month)) }))
    // cabang tanpa penjualan hanya ditampilkan di bulan berjalan (cabang baru), bukan di bulan sebelum ia buka
    .filter((r) => r.t.revenue > 0 || (r.s.active && month === jakartaKeys().dateKey.slice(0, 7)))
    .sort((a, b) => b.t.revenue - a.t.revenue);
  return (
    <Panel className="h-full overflow-hidden">
      <PanelHeader title="Per cabang" />
      <div className="overflow-x-auto">
        <table className="num w-full min-w-[560px]">
          <caption className="sr-only">Kinerja tiap cabang</caption>
          <thead>
            <tr className="border-y border-rule text-left text-xs text-muted">
              <th className="py-2 pl-5 font-normal">Cabang</th>
              <th className="py-2 text-right font-normal">Omzet</th>
              <th className="py-2 text-right font-normal">Porsi</th>
              <th className="py-2 text-right font-normal">Laba kotor</th>
              <th className="py-2 text-right font-normal">Margin</th>
              <th className="py-2 text-right font-normal">Struk</th>
              <th className="py-2 pr-5 text-right font-normal">Per struk</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s, t }) => (
              <tr key={s.id} className="border-b border-rule last:border-b-0">
                <td className="py-2.5 pl-5 font-medium">
                  {s.city}
                  {!s.active && <span className="font-normal text-muted"> · tutup</span>}
                </td>
                <td className="py-2.5 text-right">{rupiah(t.revenue)}</td>
                <td className="py-2.5 text-right text-muted">{all.revenue ? pct(t.revenue / all.revenue) : "—"}</td>
                <td className="py-2.5 text-right">{rupiah(t.grossProfit)}</td>
                <td className="py-2.5 text-right">{pct(margin(t))}</td>
                <td className="py-2.5 text-right">{num(t.receipts)}</td>
                <td className="py-2.5 pr-5 text-right">{rupiah(avgTicket(t))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function ProductLists({ totals }: { totals: Totals }) {
  const { products: catalog } = useCatalog();
  const top = Object.entries(totals.products)
    .map(([id, p]) => ({ id, ...p }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);
  const slow =
    catalog.status === "ready"
      ? catalog.data
          .map((p) => ({ id: p.id, name: p.name, qty: totals.products[p.id]?.qty ?? 0, revenue: totals.products[p.id]?.revenue ?? 0 }))
          .sort((a, b) => a.qty - b.qty || a.name.localeCompare(b.name))
          .slice(0, 5)
      : null;
  return (
    <>
      <Panel className="h-full">
        <PanelHeader title="Produk terlaris" right={<span>berdasarkan omzet</span>} />
        {top.length === 0 ? (
          <p className="mx-5 mb-4 rounded-md border border-dashed border-control px-3 py-2.5 text-muted">Belum ada penjualan.</p>
        ) : (
          <ol className="num px-5 pb-3">
            {top.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 border-t border-rule py-2 first:border-t-0">
                <span className="min-w-0">
                  <span className="block truncate">{p.name}</span>
                  <span className="block text-xs text-muted">{num(p.qty)} terjual</span>
                </span>
                <span className="flex-none text-right">
                  {rupiah(p.revenue)}
                  <span className="block text-xs text-muted">{pct(totals.revenue ? p.revenue / totals.revenue : 0)} omzet</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </Panel>
      <Panel className="h-full">
        <PanelHeader title="Paling jarang laku" right={<span>produk yang masih dijual</span>} />
        {!slow ? (
          <SkeletonRows rows={5} />
        ) : (
          <ul className="num px-5 pb-3">
            {slow.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 border-t border-rule py-2 first:border-t-0">
                <span className="min-w-0 truncate">{p.name}</span>
                <span className="flex-none text-right">
                  {num(p.qty)} terjual
                  <span className="block text-xs text-muted">{rupiah(p.revenue)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="px-5 pb-4 text-xs text-muted">Kandidat untuk promo, bundling, atau dikeluarkan dari menu.</p>
      </Panel>
    </>
  );
}

export function ReportView({ member }: { member: Member; uid: string }) {
  const now = useNow();
  const today = now ? jakartaKeys(now).dateKey : null;
  const months = useMonths();
  const storesState = useStores(true);
  const stores = storesState.status === "ready" ? storesState.data : [];
  const [picked, setPicked] = useState<string | null>(null);
  const [storeId, setStoreId] = useState("ALL");
  const month = picked ?? (months.status === "ready" ? (months.data[0] ?? null) : null);
  const data = useMonthData(month);
  const scope = storeId;
  const scopeName = scope === "ALL" ? "semua cabang" : (stores.find((s) => s.id === scope)?.city ?? "");

  const c = useMemo(() => (data.status === "ready" && month && today ? compute(data.data, month, scope, today) : null), [data, month, scope, today]);

  const finding = (() => {
    if (!c || !month || !today || data.status !== "ready") return null;
    if (c.totals.revenue === 0) return `Belum ada penjualan di ${scopeName} pada ${monthLabel(month)}.`;
    const running = month === today.slice(0, 7);
    let s = `${monthLabel(month)}${running ? " sejauh ini" : ""}: omzet ${rupiahShort(c.totals.revenue)}`;
    if (!c.days.length) return `${s}. Bulan ini baru berjalan hari ini, rata-rata harian muncul besok.`;
    s += `, rata-rata ${rupiahShort(c.perDay)} per hari${c.partial ? ` dari ${c.days.length} hari penuh` : ""}`;
    if (c.perDayChange !== null) {
      const word = c.perDayChange >= 0 ? "di atas" : "di bawah";
      s += `, ${pct(Math.abs(c.perDayChange))} ${word} rata-rata ${monthLabel(prevMonth(month)).split(" ")[0]}`;
    }
    s += ".";
    if (scope === "ALL") {
      const lead = stores
        .map((st) => ({ st, r: sumTotals(data.data.monthly.filter((d) => d.scope === st.id && d.key === month)).revenue }))
        .sort((a, b) => b.r - a.r)[0];
      if (lead && lead.r > 0) s += ` ${lead.st.city} menyumbang ${pct(lead.r / c.totals.revenue)}.`;
    }
    return s;
  })();

  function download() {
    if (data.status !== "ready" || !month || !today) return;
    const keys = monthKeys(month, month === today.slice(0, 7) ? today : undefined);
    const rows = scope === "ALL" ? stores : stores.filter((s) => s.id === scope);
    downloadXlsx(`el-robusta-laporan-${month}${scope === "ALL" ? "" : `-${rows[0]?.code ?? scope}`}.xlsx`, summarySheets(data.data.daily, rows, keys));
  }

  const selectCls = "h-9 rounded-md border border-control bg-surface px-2 font-medium outline-none focus:border-ink";

  return (
    <Shell member={member} storeCount={stores.filter((s) => s.active).length} current="laporan">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-2 pb-5 lg:pt-0">
        <div className="min-w-0 max-w-[720px]">
          <h1 className="text-2xl font-medium tracking-[-0.01em]">Laporan</h1>
          <p className="mt-1 text-muted" aria-live="polite">
            {finding ?? "Memuat laporan…"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="lp-month" className="sr-only">
            Bulan
          </label>
          <select id="lp-month" value={month ?? ""} onChange={(e) => setPicked(e.target.value)} className={selectCls}>
            {months.status === "ready" &&
              months.data.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
          </select>
          <label htmlFor="lp-store" className="sr-only">
            Cabang
          </label>
          <select id="lp-store" value={storeId} onChange={(e) => setStoreId(e.target.value)} className={selectCls}>
            <option value="ALL">Semua cabang</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.city}
                {s.active ? "" : " (tutup)"}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={download}
            disabled={data.status !== "ready"}
            className="flex h-9 items-center gap-2 rounded-md border border-control bg-surface px-3 font-medium hover:border-ink disabled:opacity-60"
          >
            <Download size={16} strokeWidth={1.5} aria-hidden />
            Unduh Excel
          </button>
        </div>
      </div>

      {(months.status === "error" || data.status === "error") && (
        <Panel className="pt-4">
          <ErrorBlock what="laporan" retry={months.status === "error" ? months.retry : data.status === "error" ? data.retry : () => {}} />
        </Panel>
      )}

      {months.status === "ready" && months.data.length === 0 && (
        <Panel className="px-5 py-8 text-center text-muted">Belum ada transaksi yang tercatat. Laporan muncul setelah penjualan pertama.</Panel>
      )}

      {!c && data.status !== "error" && months.status !== "error" && !(months.status === "ready" && months.data.length === 0) && (
        <Panel>
          <SkeletonRows rows={6} />
        </Panel>
      )}

      {c && data.status === "ready" && month && today && (
        <div className="flex flex-col gap-3">
          <Panel className="grid grid-cols-2 divide-rule max-md:[&>*:nth-child(n+3)]:border-t max-md:[&>*:nth-child(n+3)]:border-rule md:grid-cols-4 md:divide-x">
            <Stat
              label="Omzet"
              value={rupiahShort(c.totals.revenue)}
              sub={
                <>
                  {rupiahShort(c.perDay)}/hari · <Delta ratio={c.perDayChange} suffix="per hari" />
                </>
              }
            />
            <Stat
              label="Laba kotor"
              value={rupiahShort(c.totals.grossProfit)}
              sub={`margin ${pct(margin(c.totals))}${c.prevTotals.revenue ? `, bulan lalu ${pct(margin(c.prevTotals))}` : ""}`}
            />
            <Stat label="Struk" value={num(c.totals.receipts)} sub={`rata-rata ${rupiah(avgTicket(c.totals))} per struk`} />
            <Stat
              label="Dibatalkan"
              value={num(c.totals.voids)}
              sub={c.totals.receipts + c.totals.voids ? `${pct(c.totals.voids / (c.totals.receipts + c.totals.voids))} dari semua struk` : "—"}
            />
          </Panel>

          <Panel>
            <PanelHeader
              title="Omzet per hari"
              right={
                <span className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden className="h-0.5 w-3 rounded bg-[var(--hue)]" />
                    {monthLabel(month).split(" ")[0]}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden className="h-0.5 w-3 rounded" style={{ background: GREY }} />
                    {monthLabel(prevMonth(month)).split(" ")[0]}
                  </span>
                </span>
              }
            />
            <div className="px-2 pb-3">
              <DailyChart daily={data.data.daily} days={c.days} month={month} scope={scope} today={today} />
            </div>
          </Panel>

          <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            {scope === "ALL" ? <BranchReport data={data.data} month={month} stores={stores} /> : <PaymentCard totals={c.totals} periodLabel={monthLabel(month)} />}
            <Weekdays daily={data.data.daily} days={c.days} scope={scope} />
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <ProductLists totals={c.totals} />
            {scope === "ALL" && <PaymentCard totals={c.totals} periodLabel={monthLabel(month)} />}
          </div>
        </div>
      )}
    </Shell>
  );
}
