// Hitungan untuk halaman Laporan dan ekspor CSV. Semua tanggal dalam WIB (dateKey "YYYY-MM-DD").

import type { StoreRow } from "@/components/dashboard/use-dashboard-data";
import type { SummaryDoc } from "./dashboard";
import type { Cell, SheetSpec } from "./xlsx";

const monthFmt = new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", month: "long", year: "numeric" });
/** "2026-12" → "Desember 2026" */
export const monthLabel = (month: string) => monthFmt.format(new Date(`${month}-01T00:00:00Z`));

export function daysInMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function prevMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Semua dateKey di bulan itu, dipotong di `today` kalau bulannya belum selesai. */
export function monthKeys(month: string, today?: string) {
  const keys = Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  return today ? keys.filter((k) => k <= today) : keys;
}

/**
 * Hari yang benar-benar berjalan di bulan itu: dari hari pertama ada data sampai hari terakhir
 * (atau hari ini). Dipakai untuk rata-rata harian yang adil di bulan yang belum penuh.
 */
export function activeDays(daily: SummaryDoc[], month: string, today: string) {
  const first = daily
    .filter((d) => d.scope === "ALL" && d.key.startsWith(month))
    .map((d) => d.key)
    .sort()[0];
  if (!first) return [];
  return monthKeys(month, month === today.slice(0, 7) ? today : undefined).filter((k) => k >= first);
}

/**
 * Workbook ringkasan: sheet "Harian" (satu baris per tanggal per cabang) dan "Per cabang"
 * (total periode). Dipakai dashboard dan laporan.
 */
export function summarySheets(docs: SummaryDoc[], stores: StoreRow[], keys: string[]): SheetSpec[] {
  const money = [2, 3, 4];
  const daily: Cell[][] = [];
  const totals = new Map(stores.map((s) => [s.id, { revenue: 0, cost: 0, gp: 0, struk: 0, voids: 0, items: 0 }]));
  for (const key of keys) {
    for (const s of stores) {
      const d = docs.find((x) => x.scope === s.id && x.key === key);
      const row = { revenue: d?.revenue ?? 0, cost: d?.cost ?? 0, gp: d?.grossProfit ?? 0, struk: (d?.txCount ?? 0) - (d?.voidCount ?? 0), voids: d?.voidCount ?? 0, items: d?.itemsSold ?? 0 };
      daily.push([key, s.name, row.revenue, row.cost, row.gp, row.struk, row.voids, row.items]);
      const t = totals.get(s.id)!;
      for (const k of Object.keys(row) as (keyof typeof row)[]) t[k] += row[k];
    }
  }
  const perStore: Cell[][] = stores.map((s) => {
    const t = totals.get(s.id)!;
    return [s.name, t.revenue, t.cost, t.gp, t.revenue ? Math.round((t.gp / t.revenue) * 1000) / 10 : 0, t.struk, t.voids, t.items, t.struk ? Math.round(t.revenue / t.struk) : 0];
  });
  return [
    { name: "Harian", header: ["Tanggal", "Cabang", "Omzet bersih", "HPP", "Laba kotor", "Struk", "Dibatalkan", "Barang terjual"], rows: daily, money },
    { name: "Per cabang", header: ["Cabang", "Omzet bersih", "HPP", "Laba kotor", "Margin (%)", "Struk", "Dibatalkan", "Barang terjual", "Rata-rata per struk"], rows: perStore, money: [1, 2, 3, 8] },
  ];
}

export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
