// Hitungan untuk halaman Laporan dan ekspor CSV. Semua tanggal dalam WIB (dateKey "YYYY-MM-DD").

import type { StoreRow } from "@/components/dashboard/use-dashboard-data";
import type { SummaryDoc } from "./dashboard";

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

/** Satu baris per tanggal per cabang. Titik koma + BOM supaya langsung rapi di Excel berbahasa Indonesia. */
export function summaryCsv(docs: SummaryDoc[], stores: StoreRow[], keys: string[]) {
  const header = ["Tanggal", "Cabang", "Omzet", "HPP", "Laba kotor", "Struk", "Dibatalkan", "Barang terjual"];
  const lines = [header.join(";")];
  for (const key of keys) {
    for (const s of stores) {
      const d = docs.find((x) => x.scope === s.id && x.key === key);
      lines.push(
        [key, s.name, d?.revenue ?? 0, d?.cost ?? 0, d?.grossProfit ?? 0, (d?.txCount ?? 0) - (d?.voidCount ?? 0), d?.voidCount ?? 0, d?.itemsSold ?? 0].join(";"),
      );
    }
  }
  return "﻿" + lines.join("\r\n");
}

export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
