// Hitungan service charge & pajak. Dipakai layar kasir, checkout, dan penawaran,
// supaya angka di layar selalu sama dengan yang tersimpan.
import type { Settings } from "./types";

export const DEFAULT_SETTINGS: Settings = {
  businessName: "El Robusta",
  phone: "",
  npwp: "",
  taxEnabled: false,
  taxName: "PB1",
  taxRate: 10,
  serviceRate: 0,
  receiptFooter: "Terima kasih, sampai jumpa lagi.",
  banks: [],
};

export function withDefaults(s: Partial<Settings> | undefined): Settings {
  return { ...DEFAULT_SETTINGS, ...(s ?? {}), banks: s?.banks ?? [] };
}

/** Rates efektif (persen). Pajak 0 kalau dimatikan. */
export function ratesOf(s: Settings) {
  return {
    serviceRate: Math.max(0, s.serviceRate || 0),
    taxRate: s.taxEnabled ? Math.max(0, s.taxRate || 0) : 0,
    taxName: s.taxName || "Pajak",
  };
}

/**
 * base = subtotal - diskon (omzet bersih).
 * service = base × serviceRate; pajak = (base + service) × taxRate, dibulatkan ke rupiah.
 */
export function charges(subtotal: number, discountInput: number, rates: { serviceRate: number; taxRate: number }) {
  const discount = Math.min(Math.max(Math.round(discountInput), 0), subtotal);
  const net = subtotal - discount;
  const service = Math.round((net * rates.serviceRate) / 100);
  const tax = Math.round(((net + service) * rates.taxRate) / 100);
  return { subtotal, discount, net, service, tax, total: net + service + tax };
}

/** Omzet bersih transaksi (transaksi lama tanpa field pajak tetap benar). */
export const netOf = (t: { total: number; tax?: number; service?: number }) => t.total - (t.tax ?? 0) - (t.service ?? 0);

/** Nomor dokumen: PREFIX-KODE-YYYYMMDD-XXX (3 karakter acak, tanpa huruf yang mirip angka). */
export function docNumber(prefix: string, code: string, dateKey: string) {
  const chars = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  let r = "";
  for (let i = 0; i < 3; i++) r += chars[Math.floor(Math.random() * chars.length)];
  return `${prefix}-${code}-${dateKey.replaceAll("-", "")}-${r}`;
}
