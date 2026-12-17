"use client";

import { LineChart, type Series } from "@/components/line-chart";
import { dayName, jamWib, longDate, num, pct, rupiah, rupiahShort, shortDate } from "@/lib/format";
import {
  CLOSE_HOUR,
  OPEN_HOUR,
  type Period,
  type SummaryDoc,
  type Totals,
  avgTicket,
  cumulativeByHour,
  dailySeries,
  margin,
} from "@/lib/pos/dashboard";
import { Bar, Delta, Panel } from "./ui";
import { changeRatio } from "@/lib/format";

export interface ScopeStat {
  id: string; // "ALL" atau storeId
  label: string;
  current: Totals;
  previous: Totals;
  /** Omzet pembanding yang adil: jam yang sama minggu lalu (hari ini) atau periode sebelumnya. */
  comparisonRevenue: number;
  revenueChange: number | null;
}

export interface Clock {
  today: string;
  hour: number;
  fraction: number;
  now: Date;
}

const GREY = "#a8a8a8";
const HUE = "var(--hue)";

function legendLabels(period: Period, today: string) {
  if (period === "today") return { current: "Hari ini", previous: `${dayName(today)} lalu` };
  const n = period === "7d" ? 7 : 30;
  return { current: `${n} hari terakhir`, previous: `${n} hari sebelumnya` };
}

export function OverviewCard(props: {
  period: Period;
  clock: Clock;
  stats: ScopeStat[] | null;
  selected: string;
  onSelect: (id: string) => void;
  docs: SummaryDoc[] | null;
  keys: { current: string[]; previous: string[] };
}) {
  const { period, clock, stats, selected, onSelect, docs, keys } = props;
  const legend = legendLabels(period, clock.today);
  const sel = stats?.find((s) => s.id === selected) ?? stats?.[0];

  return (
    <Panel>
      {/* Cabang sebagai tab grafik. Tidak ada yang diabu-abukan: garis bawah yang menandai pilihan. */}
      <div
        role="tablist"
        aria-label="Pilih cabang"
        className="flex snap-x overflow-x-auto border-b border-rule md:grid md:grid-cols-[1.4fr_1fr_1fr_1fr] md:overflow-visible"
      >
        {(stats ?? [null, null, null, null]).map((s, i) => {
          const active = s ? s.id === selected : i === 0;
          const lead = i === 0;
          return (
            <button
              key={s?.id ?? i}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={!s}
              onClick={() => s && onSelect(s.id)}
              className={`relative min-w-[176px] flex-none snap-start px-5 pt-4 pb-4 text-left transition-colors hover:bg-[#fafafa] md:min-w-0 ${
                i > 0 ? "border-l border-rule" : ""
              }`}
            >
              <span className={`block ${active ? "text-ink" : "text-muted"}`}>{s ? s.label : <Bar w={90} />}</span>
              <span className={`num mt-1 block font-bold tracking-[-0.01em] ${lead ? "text-[30px] leading-9" : "text-xl leading-7"}`}>
                {s ? rupiah(s.current.revenue) : <Bar w={lead ? 180 : 120} h={lead ? 30 : 22} />}
              </span>
              <span className="mt-1 block text-xs">
                {s ? (
                  <Delta ratio={s.revenueChange} suffix={`vs ${legend.previous}`} />
                ) : (
                  <Bar w={110} h={10} />
                )}
              </span>
              {active && <span aria-hidden className="absolute inset-x-0 -bottom-px h-0.5 bg-ink" />}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-5 pt-4">
        <div>
          <h2 className="text-base font-medium">
            {period === "today" ? "Omzet berjalan" : "Omzet per hari"}
            {sel && sel.id !== "ALL" && <span className="font-normal text-muted"> · {sel.label}</span>}
          </h2>
          <p className="text-xs text-muted">
            {period === "today" ? "Dibanding minggu lalu di jam yang sama" : "Hari yang sudah selesai, sampai kemarin"}
          </p>
        </div>
        <div className="flex items-center gap-4 pt-1 text-xs whitespace-nowrap text-muted">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-0.5 w-4 rounded" style={{ background: HUE }} />
            {legend.current}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-0.5 w-4 rounded" style={{ background: GREY }} />
            {legend.previous}
          </span>
        </div>
      </div>

      <div className="px-3 pt-1 pb-2">
        {docs && sel ? (
          period === "today" ? (
            <TodayChart docs={docs} scope={sel.id} clock={clock} keys={keys} legend={legend} />
          ) : (
            <RangeChart docs={docs} scope={sel.id} keys={keys} legend={legend} />
          )
        ) : (
          <div className="h-[240px] px-2 pt-6">
            <Bar w="100%" h={200} className="opacity-60" />
          </div>
        )}
      </div>

      <MetricStrip period={period} stat={sel ?? null} previousLabel={legend.previous} />
    </Panel>
  );
}

function TodayChart({
  docs,
  scope,
  clock,
  keys,
  legend,
}: {
  docs: SummaryDoc[];
  scope: string;
  clock: Clock;
  keys: { current: string[]; previous: string[] };
  legend: { current: string; previous: string };
}) {
  const todayDoc = docs.find((d) => d.scope === scope && d.key === keys.current[0]);
  const lastDoc = docs.find((d) => d.scope === scope && d.key === keys.previous[0]);
  const open = clock.hour >= OPEN_HOUR;
  const until = { hour: Math.min(clock.hour, CLOSE_HOUR), fraction: clock.hour >= CLOSE_HOUR ? 0 : clock.fraction };
  const current = open ? cumulativeByHour(todayDoc, until) : [{ x: OPEN_HOUR, y: 0 }];
  const previous = cumulativeByHour(lastDoc);

  const series: Series[] = [
    { id: "prev", label: legend.previous, points: previous, color: GREY, width: 2 },
    { id: "cur", label: legend.current, points: current, color: "var(--hue)", width: 2.5 },
  ];
  const hours = Array.from({ length: CLOSE_HOUR - OPEN_HOUR + 1 }, (_, i) => OPEN_HOUR + i);
  const nowX = clock.hour + clock.fraction;

  return (
    <LineChart
      ariaLabel={`Omzet kumulatif hari ini dibanding ${legend.previous}`}
      series={series}
      xDomain={[OPEN_HOUR, CLOSE_HOUR]}
      xTicks={[7, 10, 13, 16, 19, 22].map((h) => ({ value: h, label: `${String(h).padStart(2, "0")}.00` }))}
      yFormat={rupiahShort}
      hoverXs={hours}
      marker={open && clock.hour < CLOSE_HOUR ? { x: nowX, label: `Sekarang ${jamWib(clock.now)}` } : undefined}
      tooltip={(x) => {
        const cur = current.find((p) => p.x === x);
        const prev = previous.find((p) => p.x === x);
        const rows = [];
        if (cur) rows.push({ label: legend.current, value: rupiah(cur.y), color: "var(--hue)" });
        if (prev) rows.push({ label: legend.previous, value: rupiah(prev.y), color: GREY });
        return { title: `Sampai pukul ${String(x).padStart(2, "0")}.00`, rows };
      }}
    />
  );
}

function RangeChart({
  docs,
  scope,
  keys,
  legend,
}: {
  docs: SummaryDoc[];
  scope: string;
  keys: { current: string[]; previous: string[] };
  legend: { current: string; previous: string };
}) {
  const current = dailySeries(docs, scope, keys.current);
  const previous = dailySeries(docs, scope, keys.previous);
  const n = keys.current.length;
  const tickIdx = n <= 7 ? keys.current.map((_, i) => i) : [0, 7, 14, 21, 28];

  return (
    <LineChart
      ariaLabel={`Omzet per hari, ${legend.current} dibanding ${legend.previous}`}
      series={[
        { id: "prev", label: legend.previous, points: previous, color: GREY, width: 2 },
        { id: "cur", label: legend.current, points: current, color: "var(--hue)", width: 2.5 },
      ]}
      xDomain={[0, n - 1]}
      xTicks={tickIdx.map((i) => ({ value: i, label: shortDate(keys.current[i]) }))}
      yFormat={rupiahShort}
      hoverXs={keys.current.map((_, i) => i)}
      tooltip={(x) => ({
        title: longDate(keys.current[x]),
        rows: [
          { label: "Omzet", value: rupiah(current[x].y), color: "var(--hue)" },
          { label: shortDate(keys.previous[x]), value: rupiah(previous[x].y), color: GREY },
        ],
      })}
    />
  );
}

function MetricStrip({ period, stat, previousLabel }: { period: Period; stat: ScopeStat | null; previousLabel: string }) {
  const c = stat?.current;
  const p = stat?.previous;
  const today = period === "today";

  const cells = [
    {
      label: "Laba kotor",
      value: c ? rupiah(c.grossProfit) : null,
      money: true,
      sub: c && p ? (
        today ? (
          <span className="num text-muted">Margin {pct(margin(c))}</span>
        ) : (
          <>
            <Delta ratio={changeRatio(c.grossProfit, p.grossProfit)} />
            <span className="num text-muted"> · margin {pct(margin(c))}</span>
          </>
        )
      ) : null,
    },
    {
      label: "Struk",
      value: c ? num(c.receipts) : null,
      sub: c && p ? (today ? <span className="num text-muted">{previousLabel}: {num(p.receipts)} sehari penuh</span> : <Delta ratio={changeRatio(c.receipts, p.receipts)} suffix={`vs ${previousLabel}`} />) : null,
    },
    {
      label: "Rata-rata per struk",
      value: c ? rupiah(avgTicket(c)) : null,
      money: true,
      sub: c && p ? (today ? <span className="num text-muted">{previousLabel}: {rupiah(avgTicket(p))}</span> : <Delta ratio={changeRatio(avgTicket(c), avgTicket(p))} suffix={`vs ${previousLabel}`} />) : null,
    },
    {
      label: "Struk dibatalkan",
      value: c ? num(c.voids) : null,
      sub: c ? <span className="num text-muted">{c.receipts + c.voids > 0 ? pct(c.voids / (c.receipts + c.voids)) : "0,0%"} dari semua struk</span> : null,
    },
  ];

  return (
    <dl className="grid grid-cols-2 border-t border-rule md:grid-cols-4">
      {cells.map((cell, i) => (
        <div
          key={cell.label}
          className={`px-5 py-4 ${i % 2 === 1 ? "border-l border-rule" : ""} ${i >= 2 ? "border-t border-rule md:border-t-0 md:border-l" : ""}`}
        >
          <dt className="text-muted">{cell.label}</dt>
          <dd className={`num mt-1 text-xl leading-7 ${cell.money ? "font-bold" : "font-normal"}`}>{cell.value ?? <Bar w={110} h={22} />}</dd>
          <dd className="mt-0.5 text-xs">{cell.sub ?? <Bar w={90} h={10} />}</dd>
        </div>
      ))}
    </dl>
  );
}
