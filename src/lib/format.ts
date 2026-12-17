const idNumber = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const idDecimal = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Rp 1.234.500 */
export const rupiah = (n: number) => `Rp${idNumber.format(Math.round(n))}`;

/** 1.234 */
export const num = (n: number) => idNumber.format(Math.round(n));

/** 12,3% */
export const pct = (ratio: number) => `${idDecimal.format(ratio * 100)}%`;

/** Rp 4,2 jt · Rp 850 rb — hanya untuk sumbu grafik */
export function rupiahShort(n: number) {
  if (n === 0) return "0";
  if (Math.abs(n) >= 1_000_000) {
    const v = n / 1_000_000;
    return `${Number.isInteger(v) ? idNumber.format(v) : idDecimal.format(v)} jt`;
  }
  if (Math.abs(n) >= 1_000) return `${idNumber.format(n / 1_000)} rb`;
  return idNumber.format(n);
}

/** +12,3% / −4,0% / null kalau tidak ada pembanding */
export function changeRatio(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return (current - previous) / previous;
}

export function signedPct(ratio: number) {
  const sign = ratio > 0 ? "+" : ratio < 0 ? "−" : "";
  return `${sign}${idDecimal.format(Math.abs(ratio) * 100)}%`;
}

export function signedPoints(diff: number) {
  const sign = diff > 0 ? "+" : diff < 0 ? "−" : "";
  return `${sign}${idDecimal.format(Math.abs(diff) * 100)} poin`;
}

const timeFmt = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });
export const jamWib = (d: Date) => timeFmt.format(d).replace(":", ".");

const dayFmt = new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", weekday: "long" });
const shortDateFmt = new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", day: "numeric", month: "short" });
const longDateFmt = new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });

const keyToUtc = (key: string) => new Date(`${key}T00:00:00Z`);
/** "Kamis" */
export const dayName = (key: string) => dayFmt.format(keyToUtc(key));
/** "17 Des" */
export const shortDate = (key: string) => shortDateFmt.format(keyToUtc(key));
/** "Kamis, 17 Desember 2026" */
export const longDate = (key: string) => longDateFmt.format(keyToUtc(key));
