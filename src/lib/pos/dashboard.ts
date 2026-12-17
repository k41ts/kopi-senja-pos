// Hitungan dashboard owner. Semua angka diambil dari dokumen ringkasan
// (dailySummaries), jadi satu layar cukup puluhan read, bukan ribuan transaksi.

import type { PaymentMethod, Summary } from "./types";

export type Period = "today" | "7d" | "30d";
export type SummaryDoc = Omit<Summary, "updatedAt">;

export const OPEN_HOUR = 7;
export const CLOSE_HOUR = 22;

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  qris: "QRIS",
  cash: "Tunai",
  debit: "Kartu debit",
  transfer: "Transfer",
};

/** "2026-12-17" + n hari */
export function addDays(key: string, n: number) {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Tanggal yang dibaca untuk tiap periode, plus periode pembanding. */
export function periodKeys(period: Period, today: string) {
  if (period === "today") {
    return { current: [today], previous: [addDays(today, -7)] };
  }
  // 7 / 30 hari = hari yang sudah selesai (sampai kemarin), supaya pembandingnya adil
  const n = period === "7d" ? 7 : 30;
  const current = Array.from({ length: n }, (_, i) => addDays(today, -n + i));
  const previous = Array.from({ length: n }, (_, i) => addDays(today, -2 * n + i));
  return { current, previous };
}

export interface Totals {
  revenue: number;
  cost: number;
  grossProfit: number;
  receipts: number; // struk bersih = txCount - voidCount
  voids: number;
  itemsSold: number;
  byPayment: Partial<Record<PaymentMethod, number>>;
  products: Record<string, { name: string; qty: number; revenue: number }>;
}

const emptyTotals = (): Totals => ({
  revenue: 0, cost: 0, grossProfit: 0, receipts: 0, voids: 0, itemsSold: 0, byPayment: {}, products: {},
});

export function sumTotals(docs: SummaryDoc[]): Totals {
  const t = emptyTotals();
  for (const d of docs) {
    t.revenue += d.revenue ?? 0;
    t.cost += d.cost ?? 0;
    t.grossProfit += d.grossProfit ?? 0;
    t.receipts += (d.txCount ?? 0) - (d.voidCount ?? 0);
    t.voids += d.voidCount ?? 0;
    t.itemsSold += d.itemsSold ?? 0;
    for (const [m, v] of Object.entries(d.byPayment ?? {})) {
      const k = m as PaymentMethod;
      t.byPayment[k] = (t.byPayment[k] ?? 0) + (v ?? 0);
    }
    for (const [id, p] of Object.entries(d.products ?? {})) {
      const cur = (t.products[id] ??= { name: p.name, qty: 0, revenue: 0 });
      cur.qty += p.qty;
      cur.revenue += p.revenue;
    }
  }
  return t;
}

export const avgTicket = (t: Totals) => (t.receipts > 0 ? t.revenue / t.receipts : 0);
export const margin = (t: Totals) => (t.revenue > 0 ? t.grossProfit / t.revenue : 0);

/** Pilih dokumen untuk satu scope ("ALL" atau storeId) dan sekumpulan tanggal. */
export function pick(docs: SummaryDoc[], scope: string, keys: string[]) {
  const set = new Set(keys);
  return docs.filter((d) => d.scope === scope && set.has(d.key));
}

/** Omzet sampai jam tertentu (jam penuh + bagian jam yang sedang berjalan). */
export function revenueUntil(doc: SummaryDoc | undefined, hour: number, fraction: number) {
  if (!doc?.byHour) return 0;
  let sum = 0;
  for (const [h, v] of Object.entries(doc.byHour)) {
    const hh = Number(h);
    if (hh < hour) sum += v;
    else if (hh === hour) sum += v * fraction;
  }
  return sum;
}

export interface Point { x: number; y: number }

/** Omzet kumulatif per jam (07.00 - 22.00). Kalau `until` diisi, garis berhenti di jam itu. */
export function cumulativeByHour(doc: SummaryDoc | undefined, until?: { hour: number; fraction: number }): Point[] {
  const points: Point[] = [{ x: OPEN_HOUR, y: 0 }];
  let sum = 0;
  for (let h = OPEN_HOUR; h < CLOSE_HOUR; h++) {
    if (until && h > until.hour) break;
    const v = doc?.byHour?.[String(h).padStart(2, "0")] ?? 0;
    if (until && h === until.hour) {
      points.push({ x: h + until.fraction, y: sum + v });
      break;
    }
    sum += v;
    points.push({ x: h + 1, y: sum });
  }
  return points;
}

/** Omzet harian untuk sekumpulan tanggal; x = urutan hari. */
export function dailySeries(docs: SummaryDoc[], scope: string, keys: string[]): Point[] {
  const byKey = new Map(docs.filter((d) => d.scope === scope).map((d) => [d.key, d.revenue]));
  return keys.map((k, i) => ({ x: i, y: byKey.get(k) ?? 0 }));
}

export function topProducts(t: Totals, limit = 6) {
  return Object.entries(t.products)
    .map(([id, p]) => ({ id, ...p }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);
}

/** Batas atas sumbu Y yang bulat dan sedikit di atas nilai maksimum. */
export function niceScale(max: number, ticks = 4) {
  if (max <= 0) return { top: ticks, step: 1 };
  const raw = max / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 2.5, 5, 10]) {
    const step = m * mag;
    const n = Math.floor(max / step) + 1; // tick teratas selalu di atas nilai maksimum
    if (n <= ticks + 1) return { top: n * step, step };
  }
  return { top: 10 * mag * ticks, step: 10 * mag };
}
