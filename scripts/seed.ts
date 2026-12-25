/**
 * Seed data contoh "Kopi POS" untuk Multi-store POS.
 *
 *   npx tsx seed.ts --dry-run          # cuma generate + cek, tanpa nulis apa pun
 *   npx tsx seed.ts                    # tulis ke Firestore
 *   npx tsx seed.ts --reset            # hapus data demo lama dulu, lalu tulis ulang
 *   npx tsx seed.ts --days=30          # jumlah hari ringkasan (default 60)
 *   npx tsx seed.ts --tx-days=14       # jumlah hari dokumen struk (default 21)
 *   npx tsx seed.ts --dry-run --daily-log=data/penjualan-harian.csv
 *                                      # tambah rekap penjualan kemarin ke CSV, tanpa menyentuh Firestore
 *
 * Env:
 *   OWNER_EMAIL                        # email Google owner; akun owner demo tidak dibuat
 *   OWNER_NAME                         # nama owner (default "Owner"), tampil ke pengunjung demo
 *   EXTRA_OWNER_EMAILS                 # opsional: owner tambahan (login Google), dipisah koma.
 *                                      # Boleh "email:Nama"; nama default "Owner 2", dst.
 *   DEMO_PASSWORD                      # opsional: kalau diisi, akun manager/kasir contoh bisa login
 *                                      # dengan password ini. Kalau kosong, akun-akun itu dinonaktifkan.
 *   GOOGLE_APPLICATION_CREDENTIALS     # path service account JSON (project asli)
 *   FIRESTORE_EMULATOR_HOST            # mis. 127.0.0.1:8080 (pakai emulator, tanpa kuota)
 *   FIREBASE_AUTH_EMULATOR_HOST        # mis. 127.0.0.1:9099
 *   FIREBASE_PROJECT_ID                # wajib kalau pakai emulator
 *
 * Admin SDK melewati security rules, jadi script ini jangan pernah dijalankan dari browser.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { type Auth, getAuth } from "firebase-admin/auth";
import { Timestamp, getFirestore } from "firebase-admin/firestore";
import { DEFAULT_SETTINGS } from "../src/lib/pos/charges";
import { inventoryId, jakartaKeys, summaryId } from "../src/lib/pos/pos-service";
import type { PaymentMethod, Quotation, Role, TransactionItem } from "../src/lib/pos/types";

// ---------- opsi ----------

const args = process.argv.slice(2);
const hasFlag = (name: string) => args.includes(`--${name}`);
const numOpt = (name: string, def: number) => {
  const a = args.find((x) => x.startsWith(`--${name}=`));
  return a ? Number(a.split("=")[1]) : def;
};

const DAYS = numOpt("days", 60);
// Ringkasan (dashboard, laporan) mencakup DAYS hari; dokumen struk hanya TX_DAYS hari terakhir dan
// riwayat stok MOVE_DAYS hari, supaya satu kali seed tetap di bawah WRITE_BUDGET (kuota Spark 20rb/hari,
// dipakai 3 seed terjadwal + 1 manual + pemakaian aplikasi).
const TX_DAYS = numOpt("tx-days", 21);
const MOVE_DAYS = 14;
const SALE_MOVE_DAYS = 2;
const WRITE_BUDGET = 6500;
const RESET = hasFlag("reset");
const DRY_RUN = hasFlag("dry-run");
const DAILY_LOG = args.find((a) => a.startsWith("--daily-log="))?.slice("--daily-log=".length);
const BIZ_ID = "demo-kopi-senja";

// ---------- random yang bisa diulang (hasil sama tiap dijalankan) ----------

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(42);
const randInt = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const pick = <T>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
function weighted<T>(entries: readonly (readonly [T, number])[]): T {
  const total = entries.reduce((a, [, w]) => a + w, 0);
  let r = rand() * total;
  for (const [v, w] of entries) {
    if ((r -= w) < 0) return v;
  }
  return entries[entries.length - 1][0];
}
const pad = (n: number, len = 2) => String(n).padStart(len, "0");

// ---------- data master ----------

const STORES = [
  { id: "store-bdg", code: "BDG", name: "Kopi POS - Bandung", city: "Bandung", address: "Jl. Braga No. 21" },
  { id: "store-jks", code: "JKS", name: "Kopi POS - Jakarta Selatan", city: "Jakarta Selatan", address: "Jl. Senopati No. 88" },
  { id: "store-sby", code: "SBY", name: "Kopi POS - Surabaya", city: "Surabaya", address: "Jl. Tunjungan No. 45" },
] as const;
type StoreId = (typeof STORES)[number]["id"];

const CATEGORIES = [
  { id: "cat-kopi", name: "Kopi", sku: "KOP", costRatio: 0.3, unit: "cup" },
  { id: "cat-nonkopi", name: "Non-Kopi", sku: "NKP", costRatio: 0.3, unit: "cup" },
  { id: "cat-teh", name: "Teh", sku: "TEH", costRatio: 0.25, unit: "cup" },
  { id: "cat-makanan", name: "Makanan", sku: "MKN", costRatio: 0.45, unit: "porsi" },
  { id: "cat-snack", name: "Snack & Pastry", sku: "SNK", costRatio: 0.4, unit: "pcs" },
  { id: "cat-retail", name: "Retail", sku: "RTL", costRatio: 0.6, unit: "pcs" },
] as const;

// [kategori, nama, harga, popularitas]
const PRODUCT_LIST: [string, string, number, number][] = [
  ["cat-kopi", "Espresso", 18000, 3],
  ["cat-kopi", "Americano", 22000, 6],
  ["cat-kopi", "Kopi Susu Klasik", 25000, 12],
  ["cat-kopi", "Kopi Susu Aren", 27000, 9],
  ["cat-kopi", "Cafe Latte", 30000, 7],
  ["cat-kopi", "Cappuccino", 30000, 6],
  ["cat-kopi", "Flat White", 32000, 3],
  ["cat-kopi", "Caramel Macchiato", 35000, 5],
  ["cat-kopi", "Mocha", 33000, 3],
  ["cat-kopi", "V60 Manual Brew", 35000, 2],
  ["cat-kopi", "Vietnam Drip", 25000, 2],
  ["cat-kopi", "Cold Brew", 28000, 4],
  ["cat-nonkopi", "Matcha Latte", 32000, 6],
  ["cat-nonkopi", "Chocolate", 28000, 4],
  ["cat-nonkopi", "Red Velvet Latte", 30000, 3],
  ["cat-nonkopi", "Taro Latte", 28000, 2],
  ["cat-nonkopi", "Susu Aren", 22000, 3],
  ["cat-teh", "Teh Tarik", 20000, 3],
  ["cat-teh", "Lemon Tea", 20000, 4],
  ["cat-teh", "Lychee Tea", 25000, 4],
  ["cat-teh", "Peach Tea", 25000, 3],
  ["cat-teh", "Thai Tea", 22000, 4],
  ["cat-makanan", "Nasi Goreng Kampung", 38000, 4],
  ["cat-makanan", "Mie Goreng Jawa", 35000, 3],
  ["cat-makanan", "Chicken Katsu Rice", 42000, 4],
  ["cat-makanan", "Rice Bowl Cakalang", 40000, 3],
  ["cat-makanan", "Spaghetti Aglio Olio", 38000, 2],
  ["cat-makanan", "Toast Telur Keju", 28000, 3],
  ["cat-snack", "Croissant Butter", 25000, 4],
  ["cat-snack", "Pain au Chocolat", 28000, 3],
  ["cat-snack", "Banana Bread", 22000, 3],
  ["cat-snack", "Kentang Goreng", 25000, 4],
  ["cat-snack", "Pisang Goreng Keju", 22000, 3],
  ["cat-snack", "Cireng Rujak", 20000, 2],
  ["cat-snack", "Donat Gula", 12000, 3],
  ["cat-retail", "Biji Kopi Arabika Gayo 250g", 95000, 0.6],
  ["cat-retail", "Biji Kopi Robusta Temanggung 250g", 75000, 0.5],
  ["cat-retail", "Drip Bag isi 10", 65000, 0.6],
  ["cat-retail", "Tumbler Kopi POS", 120000, 0.3],
];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// HPP tidak seragam per kategori: tiap produk punya resep sendiri (RNG terpisah, transaksi tidak bergeser)
const costRand = mulberry32(11);
const PRODUCTS = PRODUCT_LIST.map(([categoryId, name, price, popularity], i) => {
  const cat = CATEGORIES.find((c) => c.id === categoryId)!;
  const ratio = cat.costRatio + (costRand() - 0.5) * 0.1;
  return {
    id: `p-${slug(name)}`,
    name,
    sku: `${cat.sku}-${pad(i + 1, 3)}`,
    categoryId,
    categoryName: cat.name,
    price,
    cost: Math.max(500, Math.round((price * ratio) / 500) * 500),
    unit: cat.unit,
    popularity,
  };
});
type Product = (typeof PRODUCTS)[number];
const P = (name: string) => PRODUCTS.find((p) => p.name === name)!;

const PASTRY = new Set(["Croissant Butter", "Pain au Chocolat", "Banana Bread", "Donat Gula"]);
const FRIED = new Set(["Kentang Goreng", "Pisang Goreng Keju", "Cireng Rujak"]);

// owner diganti akun asli (OWNER_EMAIL) di main() sebelum data dibuat
const MEMBERS: { uid: string; name: string; email: string; role: Role; storeIds: string[] }[] = [
  { uid: "demo-owner", name: "Raka Pratama", email: "owner@kopipos.test", role: "owner", storeIds: [] },
  { uid: "demo-manager-bdg", name: "Sinta Wulandari", email: "manager.bdg@kopipos.test", role: "manager", storeIds: ["store-bdg"] },
  { uid: "demo-manager-jks", name: "Rudi Hartanto", email: "manager.jks@kopipos.test", role: "manager", storeIds: ["store-jks"] },
  { uid: "demo-manager-sby", name: "Arief Setiadi", email: "manager.sby@kopipos.test", role: "manager", storeIds: ["store-sby"] },
  { uid: "demo-kasir-bdg", name: "Dimas Saputra", email: "kasir.bdg@kopipos.test", role: "cashier", storeIds: ["store-bdg"] },
  { uid: "demo-kasir-bdg-2", name: "Nur Aisyah", email: "kasir2.bdg@kopipos.test", role: "cashier", storeIds: ["store-bdg"] },
  { uid: "demo-kasir-jks", name: "Putri Anggraini", email: "kasir.jks@kopipos.test", role: "cashier", storeIds: ["store-jks"] },
  { uid: "demo-kasir-jks-2", name: "Michael Hartono", email: "kasir2.jks@kopipos.test", role: "cashier", storeIds: ["store-jks"] },
  { uid: "demo-kasir-sby", name: "Bayu Nugroho", email: "kasir.sby@kopipos.test", role: "cashier", storeIds: ["store-sby"] },
  { uid: "demo-kasir-sby-2", name: "Dewi Kumalasari", email: "kasir2.sby@kopipos.test", role: "cashier", storeIds: ["store-sby"] },
];
// owner tambahan dari EXTRA_OWNER_EMAILS, diisi di connect(); tidak dipakai di data transaksi
const EXTRA_OWNERS: { uid: string; name: string }[] = [];
const member = (uid: string) => MEMBERS.find((m) => m.uid === uid)!;
const managerOf = (storeId: string) => MEMBERS.find((m) => m.role === "manager" && m.storeIds.includes(storeId)) ?? MEMBERS[0];

/** Shift pagi 07–15, sore 15–22. Tiap kasir libur satu hari seminggu; rekannya menutup seharian. */
const SHIFTS: Record<StoreId, { pagi: string; sore: string; offPagi: number; offSore: number }> = {
  "store-bdg": { pagi: "demo-kasir-bdg", sore: "demo-kasir-bdg-2", offPagi: 2, offSore: 4 },
  "store-jks": { pagi: "demo-kasir-jks", sore: "demo-kasir-jks-2", offPagi: 6, offSore: 0 },
  "store-sby": { pagi: "demo-kasir-sby", sore: "demo-kasir-sby-2", offPagi: 3, offSore: 1 },
};
function cashierFor(storeId: StoreId, dow: number, hour: number) {
  const s = SHIFTS[storeId];
  const pagi = hour < 15;
  if (pagi && dow === s.offPagi) return member(s.sore);
  if (!pagi && dow === s.offSore) return member(s.pagi);
  return member(pagi ? s.pagi : s.sore);
}

// Karakter tiap cabang. jam: bobot 07.00 … 21.00 (15 angka).
interface Profile {
  base: number; weekend: number; rain: number;
  hours: readonly number[]; weekendHours: readonly number[];
  taste: Record<string, number>;
  pay: readonly (readonly [PaymentMethod, number])[];
}
const PROFILES: Record<StoreId, Profile> = {
  // Braga: wisatawan, ramai sore-malam dan akhir pekan, banyak yang beli biji kopi untuk oleh-oleh
  "store-bdg": {
    base: 50, weekend: 1.4, rain: 0.25,
    hours: [2, 4, 5, 5, 5, 7, 7, 6, 7, 8, 8, 8, 9, 8, 5],
    weekendHours: [2, 3, 5, 6, 7, 8, 8, 8, 9, 9, 9, 9, 10, 9, 6],
    taste: { "Kopi Susu Aren": 1.3, "Pisang Goreng Keju": 1.4, "Cireng Rujak": 1.7, "V60 Manual Brew": 1.4, "Teh Tarik": 1.2,
      "Biji Kopi Arabika Gayo 250g": 1.8, "Biji Kopi Robusta Temanggung 250g": 1.7, "Drip Bag isi 10": 1.8, "Tumbler Kopi POS": 1.5 },
    pay: [["qris", 55], ["cash", 28], ["debit", 12], ["transfer", 5]],
  },
  // Senopati: perkantoran, puncak pagi & makan siang, akhir pekan lebih sepi
  "store-jks": {
    base: 64, weekend: 0.78, rain: 0.2,
    hours: [6, 10, 8, 4, 4, 9, 8, 4, 5, 6, 6, 6, 7, 6, 4],
    weekendHours: [2, 3, 5, 6, 6, 7, 7, 6, 6, 7, 7, 8, 8, 7, 5],
    taste: { Americano: 1.6, "Flat White": 1.8, "Cafe Latte": 1.3, "V60 Manual Brew": 1.5, "Matcha Latte": 1.3, "Chicken Katsu Rice": 1.3,
      "Croissant Butter": 1.3, "Cireng Rujak": 0.5, "Pisang Goreng Keju": 0.6 },
    pay: [["qris", 58], ["cash", 15], ["debit", 21], ["transfer", 6]],
  },
  // Tunjungan: panas, minuman dingin laris, ramai setelah matahari terbenam
  "store-sby": {
    base: 41, weekend: 1.2, rain: 0.12,
    hours: [2, 4, 4, 3, 3, 5, 5, 4, 5, 6, 7, 9, 10, 9, 6],
    weekendHours: [2, 3, 4, 4, 4, 5, 5, 5, 6, 7, 8, 10, 11, 10, 7],
    taste: { "Cold Brew": 1.8, "Thai Tea": 1.6, "Lychee Tea": 1.4, "Lemon Tea": 1.4, Espresso: 0.6, "V60 Manual Brew": 0.6, Cappuccino: 0.8,
      "Rice Bowl Cakalang": 1.4, "Mie Goreng Jawa": 1.3, "Kentang Goreng": 1.3 },
    pay: [["qris", 47], ["cash", 37], ["debit", 11], ["transfer", 5]],
  },
};

type Daypart = "pagi" | "siang" | "sore" | "malam";
const daypart = (h: number): Daypart => (h <= 10 ? "pagi" : h <= 14 ? "siang" : h <= 17 ? "sore" : "malam");
const DAYPART_MIX: Record<Daypart, Record<string, number>> = {
  pagi: { "cat-kopi": 1.4, "cat-nonkopi": 0.7, "cat-teh": 0.6, "cat-makanan": 0.6, "cat-snack": 1.2, "cat-retail": 0.8 },
  siang: { "cat-kopi": 0.9, "cat-nonkopi": 0.9, "cat-teh": 1.3, "cat-makanan": 2.4, "cat-snack": 0.7, "cat-retail": 1 },
  sore: { "cat-kopi": 1, "cat-nonkopi": 1.4, "cat-teh": 1.5, "cat-makanan": 0.6, "cat-snack": 1.4, "cat-retail": 1.2 },
  malam: { "cat-kopi": 1, "cat-nonkopi": 1.1, "cat-teh": 1, "cat-makanan": 1.5, "cat-snack": 1.3, "cat-retail": 0.9 },
};
const LINES: Record<Daypart, readonly (readonly [number, number])[]> = {
  pagi: [[1, 64], [2, 27], [3, 7], [4, 2]],
  siang: [[1, 47], [2, 33], [3, 14], [4, 6]],
  sore: [[1, 54], [2, 31], [3, 11], [4, 4]],
  malam: [[1, 50], [2, 33], [3, 13], [4, 4]],
};
function productWeight(p: Product, storeId: StoreId, dp: Daypart) {
  let w = p.popularity * (DAYPART_MIX[dp][p.categoryId] ?? 1) * (PROFILES[storeId].taste[p.name] ?? 1);
  if (PASTRY.has(p.name)) w *= dp === "pagi" ? 1.6 : dp === "malam" ? 0.6 : 1;
  if (FRIED.has(p.name)) w *= dp === "pagi" ? 0.25 : dp === "malam" ? 1.4 : 1;
  if (p.name === "Toast Telur Keju") w *= dp === "pagi" ? 2.2 : 0.7;
  return w;
}
const MIX = new Map(
  STORES.flatMap((s) => (["pagi", "siang", "sore", "malam"] as const).map((dp) => [`${s.id}|${dp}`, PRODUCTS.map((p) => [p, productWeight(p, s.id, dp)] as const)] as const)),
);

const VOID_REASONS = ["Salah input pesanan", "Pelanggan batal", "Double input", "Salah metode bayar", "Pesanan tertukar dengan meja lain"];

// ---------- penawaran (sebagian jadi transaksi pesanan besar) ----------

type QPlan = {
  storeId: StoreId; customerName: string; contact: string; items: [string, number, number][]; discount: number;
  status: Quotation["status"]; daysAgo: number; validIn: number; note: string; payHour?: number;
};
// daysAgo = hari dibuat; untuk "converted", hari dibayar (dibuat 3 hari sebelumnya)
const QUOTE_PLAN: QPlan[] = [
  { storeId: "store-jks", customerName: "PT Maju Jaya Abadi", contact: "purchasing@majujaya.example", items: [["Kopi Susu Klasik", 40, 22000], ["Croissant Butter", 40, 22000]], discount: 0, status: "sent", daysAgo: 2, validIn: 12, note: "Untuk rapat bulanan, diantar ke lantai 8.\nPembayaran DP 50% saat konfirmasi." },
  { storeId: "store-bdg", customerName: "Komunitas Lari Braga", contact: "", items: [["Americano", 25, 20000], ["Banana Bread", 25, 20000]], discount: 25000, status: "draft", daysAgo: 0, validIn: 14, note: "Minggu pagi setelah fun run" },
  { storeId: "store-sby", customerName: "Kantor Notaris Wijaya", contact: "admin@notariswijaya.example", items: [["Cold Brew", 15, 26000], ["Pisang Goreng Keju", 10, 20000]], discount: 0, status: "accepted", daysAgo: 4, validIn: 6, note: "" },
  { storeId: "store-bdg", customerName: "Event Kampus Ganesha", contact: "", items: [["Kopi Susu Aren", 120, 21000]], discount: 0, status: "rejected", daysAgo: 15, validIn: -1, note: "Anggaran panitia tidak cukup" },
  { storeId: "store-jks", customerName: "Arisan Ibu-ibu Senopati", contact: "", items: [["Caramel Macchiato", 12, 31000], ["Red Velvet Latte", 8, 27000], ["Pain au Chocolat", 20, 25000]], discount: 0, status: "converted", daysAgo: 9, validIn: 0, note: "", payHour: 15 },
  { storeId: "store-jks", customerName: "Bank Mandala Cabang Senopati", contact: "ga.senopati@bankmandala.example", items: [["Americano", 30, 19000], ["Cafe Latte", 30, 26000], ["Banana Bread", 30, 19000]], discount: 50000, status: "converted", daysAgo: 16, validIn: 0, note: "Training karyawan, antar jam 08.30", payHour: 8 },
  { storeId: "store-bdg", customerName: "Hotel Braga Heritage", contact: "fnb@bragaheritage.example", items: [["Biji Kopi Arabika Gayo 250g", 10, 85000], ["Drip Bag isi 10", 20, 58000]], discount: 0, status: "converted", daysAgo: 5, validIn: 0, note: "Souvenir tamu akhir tahun", payHour: 14 },
  { storeId: "store-sby", customerName: "Wedding Andre & Melati", contact: "", items: [["Kopi Susu Klasik", 150, 20000], ["Lychee Tea", 100, 22000]], discount: 200000, status: "sent", daysAgo: 6, validIn: 20, note: "Booth kopi di resepsi, 3 Januari.\nTermasuk 2 barista dan alat." },
  { storeId: "store-bdg", customerName: "SMA Negeri Bandung Raya", contact: "", items: [["Teh Tarik", 80, 17000], ["Donat Gula", 80, 10000]], discount: 0, status: "rejected", daysAgo: 30, validIn: -16, note: "" },
  { storeId: "store-sby", customerName: "PT Sinar Logistik", contact: "hrd@sinarlogistik.example", items: [["Kopi Susu Aren", 25, 24000], ["Nasi Goreng Kampung", 25, 34000]], discount: 0, status: "converted", daysAgo: 12, validIn: 0, note: "Makan siang rapat kerja", payHour: 11 },
  { storeId: "store-jks", customerName: "Startup Hub Kuningan", contact: "office@startuphub.example", items: [["Cold Brew", 24, 25000], ["Croissant Butter", 24, 22000]], discount: 0, status: "draft", daysAgo: 1, validIn: 13, note: "" },
  { storeId: "store-bdg", customerName: "Komunitas Fotografi Bandung", contact: "", items: [["Vietnam Drip", 20, 22000], ["Pisang Goreng Keju", 20, 19000]], discount: 0, status: "accepted", daysAgo: 2, validIn: 5, note: "Hunting foto Braga, Sabtu sore" },
  { storeId: "store-jks", customerName: "Klinik Gigi Senyum Sehat", contact: "", items: [["Matcha Latte", 15, 28000], ["Banana Bread", 15, 19000]], discount: 0, status: "sent", daysAgo: 24, validIn: -10, note: "" },
];

// ---------- generate transaksi ----------

interface SeedTx {
  id: string;
  number: string;
  storeId: StoreId;
  storeName: string;
  cashierId: string;
  cashierName: string;
  items: TransactionItem[];
  itemCount: number;
  subtotal: number;
  discount: number;
  total: number;
  totalCost: number;
  paymentMethod: PaymentMethod;
  cashReceived?: number;
  change?: number;
  status: "completed" | "void";
  dateKey: string;
  monthKey: string;
  hourKey: string;
  createdAt: Date;
  voidedAt?: Date;
  voidedBy?: string;
  voidReason?: string;
  customerId?: string;
  customerName?: string;
  quoteId?: string;
}

function lastDays(n: number) {
  const { dateKey } = jakartaKeys();
  const [y, m, d] = dateKey.split("-").map(Number);
  const out: { dateKey: string; dow: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(y, m - 1, d - i));
    out.push({ dateKey: dt.toISOString().slice(0, 10), dow: dt.getUTCDay() });
  }
  return out;
}
const DAY_LIST = lastDays(DAYS);
const dayKeyAgo = (n: number) => DAY_LIST[DAY_LIST.length - 1 - n].dateKey;
const TX_FROM = dayKeyAgo(Math.min(TX_DAYS, DAYS) - 1);
const MOVE_FROM = dayKeyAgo(Math.min(MOVE_DAYS, DAYS) - 1);
const SALE_MOVE_FROM = dayKeyAgo(Math.min(SALE_MOVE_DAYS, DAYS) - 1);
const at = (dateKey: string, h: number, m: number, s = 0) => new Date(`${dateKey}T${pad(h)}:${pad(m)}:${pad(s)}+07:00`);

/** Uang tunai yang diserahkan: pas, atau dibulatkan ke pecahan yang umum. */
function cashReceivedFor(total: number) {
  return weighted([
    [total, 25],
    [Math.ceil(total / 10000) * 10000, 25],
    [Math.ceil(total / 50000) * 50000, 30],
    [Math.ceil(total / 100000) * 100000, 20],
  ] as const);
}

/** Diskon kecil yang wajar: voucher, promo member, potongan rombongan. Dibulatkan ke Rp500. */
function discountFor(subtotal: number) {
  const kind = weighted([["pct10", 40], ["pct15", 15], ["voucher5", 25], ["voucher10", 20]] as const);
  const raw = kind === "pct10" ? subtotal * 0.1 : kind === "pct15" ? subtotal * 0.15 : kind === "voucher5" ? 5000 : 10000;
  return Math.min(Math.round(raw / 500) * 500, Math.floor(subtotal / 2 / 500) * 500);
}

function generateTransactions(): SeedTx[] {
  const nowHour = Number(jakartaKeys().hourKey);
  const nowMinute = new Date().getUTCMinutes(); // WIB = UTC+7, menitnya sama
  const txs: SeedTx[] = [];
  let idCounter = 0;

  DAY_LIST.forEach(({ dateKey, dow }, dayIndex) => {
    const isToday = dayIndex === DAY_LIST.length - 1;
    const isWeekend = dow === 0 || dow === 6;
    const dom = Number(dateKey.slice(8));

    for (const store of STORES) {
      const prof = PROFILES[store.id];
      const rainy = rand() < prof.rain;
      let f = prof.base * (isWeekend ? prof.weekend : 1);
      f *= 0.9 + 0.15 * (dayIndex / Math.max(DAY_LIST.length - 1, 1)); // tren naik pelan
      if (dom >= 25 || dom <= 2) f *= 1.1; // gajian
      if (dow === 5) f *= 1.08; // Jumat
      if (rainy) f *= 0.78;
      f *= 0.88 + rand() * 0.24;

      const baseHours = (isWeekend ? prof.weekendHours : prof.hours).map((w, i) => [7 + i, rainy && i >= 9 ? w * 0.7 : w] as const);
      const totalWeight = baseHours.reduce((a, [, w]) => a + w, 0);
      // hari ini: jam yang sudah lewat penuh, plus jam berjalan sampai menit sekarang
      const hours = baseHours
        .filter(([h]) => !isToday || h <= nowHour)
        .map(([h, w]) => [h, isToday && h === nowHour ? (w * nowMinute) / 60 : w] as const);
      if (hours.length === 0) continue;
      let count = Math.round(f);
      if (isToday) count = Math.round((count * hours.reduce((a, [, w]) => a + w, 0)) / totalWeight);

      const dayTxs: SeedTx[] = [];
      const push = (hour: number, minute: number, items: TransactionItem[], opts: { discount?: number; payment?: PaymentMethod; quote?: QPlan } = {}) => {
        const createdAt = at(dateKey, hour, minute, randInt(0, 59));
        const cashier = cashierFor(store.id, dow, hour);
        const subtotal = items.reduce((a, it) => a + it.subtotal, 0);
        const discount = opts.discount ?? (rand() < 0.07 ? discountFor(subtotal) : 0);
        const total = subtotal - discount;
        const paymentMethod = opts.payment ?? weighted(prof.pay);
        const isVoid = !opts.quote && rand() < 0.011;
        const tx: SeedTx = {
          id: `seed-${pad(++idCounter, 6)}`, number: "", storeId: store.id, storeName: store.name,
          cashierId: cashier.uid, cashierName: cashier.name, items, itemCount: items.reduce((a, it) => a + it.qty, 0),
          subtotal, discount, total, totalCost: items.reduce((a, it) => a + it.cost * it.qty, 0), paymentMethod,
          status: isVoid ? "void" : "completed", dateKey, monthKey: dateKey.slice(0, 7), hourKey: pad(hour), createdAt,
        };
        if (paymentMethod === "cash") {
          tx.cashReceived = cashReceivedFor(total);
          tx.change = tx.cashReceived - total;
        }
        if (isVoid) {
          tx.voidedAt = new Date(createdAt.getTime() + randInt(2, 15) * 60_000);
          tx.voidedBy = managerOf(store.id).uid;
          tx.voidReason = pick(VOID_REASONS);
        }
        dayTxs.push(tx);
        return tx;
      };

      for (let i = 0; i < count; i++) {
        const hour = weighted(hours);
        const maxMinute = isToday && hour === nowHour ? Math.max(nowMinute - 1, 0) : 59;
        const dp = daypart(hour);
        const mix = MIX.get(`${store.id}|${dp}`)!;
        const qtyByProduct = new Map<string, number>();
        const lineCount = weighted(LINES[dp]);
        for (let l = 0; l < lineCount; l++) {
          const p = weighted(mix);
          let qty: number = p.categoryId === "cat-retail" ? (rand() < 0.08 ? 2 : 1) : weighted([[1, 82], [2, 15], [3, 3]] as const);
          // pesanan titipan satu kantor: beberapa gelas sekaligus
          if (store.id === "store-jks" && dp !== "malam" && p.unit === "cup" && rand() < 0.025) qty = randInt(4, 7);
          qtyByProduct.set(p.id, (qtyByProduct.get(p.id) ?? 0) + qty);
        }
        const items = [...qtyByProduct].map(([productId, qty]) => {
          const p = PRODUCTS.find((x) => x.id === productId)!;
          return { productId, name: p.name, sku: p.sku, qty, price: p.price, cost: p.cost, subtotal: p.price * qty };
        });
        push(hour, randInt(0, maxMinute), items);
      }

      // pesanan dari penawaran yang dibayar hari ini
      for (const [n, q] of QUOTE_PLAN.entries()) {
        if (q.status !== "converted" || q.storeId !== store.id || dayKeyAgo(q.daysAgo) !== dateKey) continue;
        if (isToday && (q.payHour ?? 10) >= nowHour) continue;
        const items = q.items.map(([name, qty, price]) => {
          const p = P(name);
          return { productId: p.id, name, sku: p.sku, qty, price, cost: p.cost, subtotal: qty * price };
        });
        const tx = push(q.payHour ?? 10, randInt(5, 50), items, { discount: q.discount, payment: "transfer", quote: q });
        tx.quoteId = `quo-seed-${n + 1}`;
        tx.customerName = q.customerName;
      }

      // nomor struk urut sesuai jam
      dayTxs.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      dayTxs.forEach((tx, i) => {
        tx.number = `${store.code}-${dateKey.replaceAll("-", "")}-${pad(i + 1, 4)}`;
      });
      txs.push(...dayTxs);
    }
  });
  return txs;
}

// ---------- ringkasan (logikanya sama dengan checkout + void di pos-service.ts) ----------

interface SummaryAcc {
  scope: string;
  period: "day" | "month";
  key: string;
  revenue: number;
  cost: number;
  grossProfit: number;
  txCount: number;
  voidCount: number;
  itemsSold: number;
  byPayment: Partial<Record<PaymentMethod, number>>;
  byHour?: Record<string, number>;
  products: Record<string, { name: string; qty: number; revenue: number }>;
}

function buildSummaries(txs: SeedTx[]) {
  const daily = new Map<string, SummaryAcc>();
  const monthly = new Map<string, SummaryAcc>();

  const getAcc = (map: Map<string, SummaryAcc>, scope: string, period: "day" | "month", key: string) => {
    const id = summaryId(scope, key);
    let acc = map.get(id);
    if (!acc) {
      acc = {
        scope, period, key,
        revenue: 0, cost: 0, grossProfit: 0, txCount: 0, voidCount: 0, itemsSold: 0,
        byPayment: {},
        ...(period === "day" ? { byHour: {} } : {}),
        products: {},
      };
      map.set(id, acc);
    }
    return acc;
  };

  for (const tx of txs) {
    const targets = [
      getAcc(daily, tx.storeId, "day", tx.dateKey),
      getAcc(daily, "ALL", "day", tx.dateKey),
      getAcc(monthly, tx.storeId, "month", tx.monthKey),
      getAcc(monthly, "ALL", "month", tx.monthKey),
    ];
    for (const acc of targets) {
      acc.txCount += 1;
      if (tx.status === "void") {
        // checkout menambah, void mengurangi -> efek bersihnya nol, cuma voidCount yang naik
        acc.voidCount += 1;
        continue;
      }
      acc.revenue += tx.total;
      acc.cost += tx.totalCost;
      acc.grossProfit += tx.total - tx.totalCost;
      acc.itemsSold += tx.itemCount;
      acc.byPayment[tx.paymentMethod] = (acc.byPayment[tx.paymentMethod] ?? 0) + tx.total;
      if (acc.byHour) acc.byHour[tx.hourKey] = (acc.byHour[tx.hourKey] ?? 0) + tx.total;
      for (const it of tx.items) {
        const p = (acc.products[it.productId] ??= { name: it.name, qty: 0, revenue: 0 });
        p.qty += it.qty;
        p.revenue += it.subtotal;
      }
    }
  }
  return { daily, monthly };
}

/** Cek konsistensi: total per cabang harus sama dengan ALL, dan sama dengan jumlah transaksi. */
function verify(txs: SeedTx[], daily: Map<string, SummaryAcc>, monthly: Map<string, SummaryAcc>) {
  const errors: string[] = [];
  const completedRevenue = txs.filter((t) => t.status === "completed").reduce((a, t) => a + t.total, 0);
  const sumOf = (map: Map<string, SummaryAcc>, all: boolean) =>
    [...map.values()].filter((s) => (s.scope === "ALL") === all).reduce((a, s) => a + s.revenue, 0);

  for (const [label, map] of [["harian", daily], ["bulanan", monthly]] as const) {
    if (sumOf(map, true) !== completedRevenue) errors.push(`Ringkasan ${label} ALL != total transaksi`);
    if (sumOf(map, false) !== completedRevenue) errors.push(`Ringkasan ${label} per cabang != total transaksi`);
  }
  for (const s of daily.values()) {
    const hourSum = Object.values(s.byHour ?? {}).reduce((a, v) => a + v, 0);
    const paySum = Object.values(s.byPayment).reduce((a, v) => a + (v ?? 0), 0);
    if (hourSum !== s.revenue) errors.push(`byHour tidak cocok di ${s.scope}_${s.key}`);
    if (paySum !== s.revenue) errors.push(`byPayment tidak cocok di ${s.scope}_${s.key}`);
  }
  const numbers = new Set(txs.map((t) => t.number));
  if (numbers.size !== txs.length) errors.push("Ada nomor struk yang dobel");
  return { errors, completedRevenue };
}

// ---------- simulasi stok, pembelian, transfer ----------
// Stok dijalankan hari demi hari dari awal periode: penjualan mengurangi, restock/PO/transfer/opname
// menambah atau mengoreksi. Karena itu qtyAfter di riwayat stok selalu nyambung dengan stok sekarang.

const rx = mulberry32(7);
const rxInt = (min: number, max: number) => min + Math.floor(rx() * (max - min + 1));
const rxPick = <T>(arr: readonly T[]) => arr[Math.floor(rx() * arr.length)];
const roundUp = (n: number, step: number) => Math.max(step, Math.ceil(n / step) * step);

const SUPPLIERS = [
  { id: "sup-gayo", name: "CV Kopi Gayo Nusantara", contact: "Pak Iwan", address: "Takengon, Aceh Tengah", note: "Biji kopi arabika & drip bag" },
  { id: "sup-temanggung", name: "KUB Kopi Temanggung Mulia", contact: "Mas Joko", address: "Kledung, Temanggung", note: "Biji kopi robusta" },
  { id: "sup-bakery", name: "Roti Ibu Ani Bakery", contact: "Bu Ani", address: "Jl. Cihampelas, Bandung", note: "Pastry harian cabang Bandung" },
  { id: "sup-bakery-jks", name: "Dapur Roti Kemang", contact: "Mbak Sasa", address: "Jl. Kemang Raya, Jakarta Selatan", note: "Pastry harian cabang Jakarta Selatan" },
  { id: "sup-bakery-sby", name: "Toko Roti Darmo", contact: "Ci Lina", address: "Jl. Raya Darmo, Surabaya", note: "Pastry harian cabang Surabaya" },
  { id: "sup-merch", name: "Merchindo Tumbler", contact: "Pak Hendra", address: "Glodok, Jakarta Barat", note: "Tumbler & merchandise" },
  { id: "sup-susu", name: "Susu Segar Lembang", contact: "Pak Ujang", address: "Lembang, Bandung Barat", note: "Susu segar & UHT, dibayar per nota mingguan" },
  { id: "sup-aren", name: "UD Gula Aren Lebak", contact: "Bu Eti", address: "Rangkasbitung, Lebak", note: "Gula aren cair, dibayar per nota" },
  { id: "sup-kemasan", name: "Toko Kemasan Sinar Jaya", contact: "Koh Ahong", address: "Pasar Pagi, Jakarta Barat", note: "Cup, lid, sedotan, paper bag; dibayar per nota" },
] as const;
type Supplier = (typeof SUPPLIERS)[number];
const supplier = (id: string) => SUPPLIERS.find((s) => s.id === id)!;
const BAKERY: Record<StoreId, string> = { "store-bdg": "sup-bakery", "store-jks": "sup-bakery-jks", "store-sby": "sup-bakery-sby" };

/** Barang yang dibeli lewat PO: [supplier, kemasan, hari pengiriman]. Sisanya restock harian biasa. */
function sourcing(p: Product, storeId: StoreId): { sup: Supplier; pack: number; lead: number } | null {
  if (PASTRY.has(p.name)) return { sup: supplier(BAKERY[storeId]), pack: 5, lead: 1 };
  if (p.name === "Biji Kopi Arabika Gayo 250g" || p.name === "Drip Bag isi 10") return { sup: supplier("sup-gayo"), pack: 6, lead: 4 };
  if (p.name === "Biji Kopi Robusta Temanggung 250g") return { sup: supplier("sup-temanggung"), pack: 6, lead: 3 };
  if (p.name === "Tumbler Kopi POS") return { sup: supplier("sup-merch"), pack: 6, lead: 5 };
  return null;
}
const RESTOCK_NOTE = (p: Product) =>
  FRIED.has(p.name) ? "Kiriman frozen food" : p.categoryId === "cat-makanan" ? "Belanja bahan dapur" : "Persiapan bahan bar";

// transfer antar cabang [hari lalu, asal, tujuan, barang, catatan]
const TRANSFER_PLAN: [number, StoreId, StoreId, [string, number][], string][] = [
  [41, "store-jks", "store-bdg", [["Biji Kopi Arabika Gayo 250g", 6]], "Stok Bandung habis, PO baru datang minggu depan"],
  [33, "store-bdg", "store-sby", [["Drip Bag isi 10", 8]], "Permintaan pelanggan korporat"],
  [22, "store-sby", "store-jks", [["Tumbler Kopi POS", 4]], ""],
  [13, "store-jks", "store-bdg", [["Biji Kopi Robusta Temanggung 250g", 6]], "Untuk paket oleh-oleh akhir pekan"],
  [6, "store-jks", "store-bdg", [["Biji Kopi Arabika Gayo 250g", 6]], "Stok Bandung habis untuk pesanan reseller"],
  [3, "store-bdg", "store-jks", [["Drip Bag isi 10", 6]], ""],
  [1, "store-sby", "store-jks", [["Biji Kopi Robusta Temanggung 250g", 6], ["Drip Bag isi 10", 4]], "Dikirim via kargo darat"],
];
const transitDays = (a: StoreId, b: StoreId) => (a === "store-sby" || b === "store-sby" ? 2 : 1);

const OPNAME_REASONS = ["rusak saat penyimpanan", "kedaluwarsa", "selisih hitung", "tumpah saat penyajian", "dipakai untuk tes resep"];
// barang yang dipakai skrip uji rules: jangan dibuat menipis
const KEEP_STOCKED = new Set(["Donat Gula", "Cold Brew", "Banana Bread", "Americano", "Croissant Butter"]);

type Movement = {
  storeId: string; productId: string; productName: string; type: string; qtyChange: number; qtyAfter: number;
  refId?: string; note?: string; byUid: string; byName: string; createdAt: Date;
};

const docNo = (prefix: string, code: string, d: Date) =>
  `${prefix}-${code}-${jakartaKeys(d).dateKey.replaceAll("-", "")}-${Array.from({ length: 3 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[rxInt(0, 31)]).join("")}`;

function simulateStock(txs: SeedTx[]) {
  const now = new Date();
  const todayKey = DAY_LIST[DAY_LIST.length - 1].dateKey;
  const nowHour = Number(jakartaKeys().hourKey);

  // kecepatan jual rata-rata per hari (penjualan selesai, 28 hari terakhir)
  const recentFrom = dayKeyAgo(Math.min(28, DAYS) - 1);
  const sold = new Map<string, number>();
  // pesanan rombongan (penawaran) tidak dihitung sebagai kecepatan jual normal
  for (const t of txs) if (t.status === "completed" && !t.quoteId && t.dateKey >= recentFrom && t.dateKey < todayKey) for (const it of t.items) {
    const k = `${t.storeId}|${it.productId}`;
    sold.set(k, (sold.get(k) ?? 0) + it.qty);
  }
  const days = Math.min(28, DAYS) - 1 || 1;

  type Item = { store: (typeof STORES)[number]; product: Product; qty: number; minQty: number; target: number; low: boolean };
  const items = new Map<string, Item>();
  for (const store of STORES) for (const p of PRODUCTS) {
    const vel = (sold.get(`${store.id}|${p.id}`) ?? 0) / days;
    const retail = p.categoryId === "cat-retail";
    const minQty = retail ? Math.max(3, Math.ceil(vel * 5)) : PASTRY.has(p.name) ? roundUp(vel, 5) : roundUp(Math.max(10, vel * 1.5), 5);
    const cover = retail ? 14 : PASTRY.has(p.name) ? 1.5 : FRIED.has(p.name) ? 6 : 4;
    const target = minQty + (retail ? roundUp(vel * cover, 6) : roundUp(vel * cover, 5));
    items.set(`${store.id}|${p.id}`, { store, product: p, qty: target, minQty, target, low: false });
  }
  // ±10% barang dibiarkan menipis di 6 hari terakhir (supplier telat, lupa belanja)
  const candidates = [...items.values()].filter((i) => !KEEP_STOCKED.has(i.product.name));
  for (let n = 0; n < Math.round(items.size * 0.1); n++) candidates.splice(rxInt(0, candidates.length - 1), 1)[0].low = true;

  const movements: Movement[] = [];
  const purchaseOrders: { id: string; doc: Record<string, unknown> }[] = [];
  const transfers: { id: string; doc: Record<string, unknown> }[] = [];
  const keepMove = (m: Movement) => {
    const key = jakartaKeys(m.createdAt).dateKey;
    if (m.type === "sale" || m.type === "void" ? key >= SALE_MOVE_FROM : key >= MOVE_FROM) movements.push(m);
  };
  const apply = (it: Item, change: number, m: Omit<Movement, "storeId" | "productId" | "productName" | "qtyChange" | "qtyAfter">) => {
    it.qty += change;
    if (it.qty < 0) throw new Error(`Stok minus: ${it.store.code} ${it.product.name}`);
    keepMove({ storeId: it.store.id, productId: it.product.id, productName: it.product.name, qtyChange: change, qtyAfter: it.qty, ...m });
  };

  // permintaan per hari per barang (untuk restock pagi)
  const demand = new Map<string, number>();
  for (const t of txs) if (t.status === "completed") for (const it of t.items) {
    const k = `${t.dateKey}|${t.storeId}|${it.productId}`;
    demand.set(k, (demand.get(k) ?? 0) + it.qty);
  }
  const demandOn = (dateKey: string, it: Item) => demand.get(`${dateKey}|${it.store.id}|${it.product.id}`) ?? 0;

  // transfer: kirim dan terima jadi kejadian di tanggal masing-masing
  type TrfEvent = { dateKey: string; storeId: StoreId; time: Date; run: () => void };
  const trfEvents: TrfEvent[] = [];
  TRANSFER_PLAN.forEach(([daysAgo, fromId, toId, list, note], n) => {
    if (daysAgo >= DAYS) return;
    const sendKey = dayKeyAgo(daysAgo);
    const sentAt = at(sendKey, 10, rxInt(0, 40));
    const arriveAgo = daysAgo - transitDays(fromId, toId);
    const receivedAt = arriveAgo >= 0 ? at(dayKeyAgo(arriveAgo), 14, rxInt(0, 50)) : null;
    const arrived = receivedAt !== null && receivedAt < now;
    const from = STORES.find((s) => s.id === fromId)!, to = STORES.find((s) => s.id === toId)!;
    const sender = managerOf(fromId), receiver = managerOf(toId);
    const id = `trf-seed-${n + 1}`;
    const number = docNo("TRF", from.code, sentAt);
    const doc: Record<string, unknown> = {
      number, fromStoreId: from.id, fromStoreName: from.name, toStoreId: to.id, toStoreName: to.name, items: [] as unknown[],
      itemCount: 0, status: arrived ? "received" : "sent", note, sentBy: sender.uid, sentByName: sender.name, sentAt,
    };
    if (arrived) Object.assign(doc, { receivedAt, receivedBy: receiver.uid, receivedByName: receiver.name });
    const shipped: [Product, number][] = [];
    trfEvents.push({ dateKey: sendKey, storeId: fromId, time: sentAt, run: () => {
      for (const [name, want] of list) {
        const it = items.get(`${fromId}|${P(name).id}`)!;
        // sisakan cukup untuk penjualan sisa hari itu
        const later = txs
          .filter((t) => t.storeId === fromId && t.dateKey === sendKey && t.status === "completed" && t.createdAt > sentAt)
          .reduce((a, t) => a + (t.items.find((x) => x.productId === it.product.id)?.qty ?? 0), 0);
        const qty = Math.min(want, it.qty - later - 1);
        if (qty <= 0) continue;
        shipped.push([it.product, qty]);
        apply(it, -qty, { type: "transfer_out", refId: id, note: `${number} ke ${to.name}`, byUid: sender.uid, byName: sender.name, createdAt: sentAt });
      }
      doc.items = shipped.map(([p, qty]) => ({ productId: p.id, name: p.name, sku: p.sku, qty }));
      doc.itemCount = shipped.reduce((a, [, q]) => a + q, 0);
      if (shipped.length) transfers.push({ id, doc });
    } });
    if (arrived) trfEvents.push({ dateKey: jakartaKeys(receivedAt!).dateKey, storeId: toId, time: receivedAt!, run: () => {
      for (const [p, qty] of shipped) {
        apply(items.get(`${toId}|${p.id}`)!, qty, { type: "transfer_in", refId: id, note: `${number} dari ${from.name}`, byUid: receiver.uid, byName: receiver.name, createdAt: receivedAt! });
      }
    } });
  });

  // penjualan & pembatalan sebagai kejadian
  const salesByDay = new Map<string, SeedTx[]>();
  for (const t of txs) {
    const list = salesByDay.get(t.dateKey) ?? [];
    list.push(t);
    salesByDay.set(t.dateKey, list);
  }

  for (const [dayIndex, { dateKey, dow }] of DAY_LIST.entries()) {
    const isToday = dateKey === todayKey;
    const finalStretch = DAY_LIST.length - 1 - dayIndex < 6;
    for (const store of STORES) {
      const mgr = managerOf(store.id);
      const storeItems = [...items.values()].filter((i) => i.store.id === store.id);

      // 1) pagi: barang yang tidak cukup untuk hari ini dipesan/di-restock
      const due = new Map<string, { sup: Supplier; lines: [Item, number][] }>();
      for (const it of storeItems) {
        const need = demandOn(dateKey, it);
        if (it.qty - need >= it.minQty) continue;
        if (it.low && finalStretch) {
          // dibiarkan menipis: restock seperlunya saja supaya penjualan tetap tercatat
          if (it.qty >= need) continue;
          const qty = need - it.qty + rxInt(0, Math.max(1, Math.floor(it.minQty / 2)));
          const note = sourcing(it.product, store.id) ? "Beli eceran, PO belum datang" : RESTOCK_NOTE(it.product);
          apply(it, qty, { type: "restock", note, byUid: mgr.uid, byName: mgr.name, createdAt: at(dateKey, 7, rxInt(5, 40)) });
          continue;
        }
        const src = sourcing(it.product, store.id);
        if (!src) {
          const qty = roundUp(it.target + need - it.qty, 5);
          apply(it, qty, { type: "restock", note: RESTOCK_NOTE(it.product), byUid: mgr.uid, byName: mgr.name, createdAt: at(dateKey, 7, rxInt(0, 45)) });
          continue;
        }
        const group = due.get(src.sup.id) ?? { sup: src.sup, lines: [] };
        group.lines.push([it, roundUp(it.target + need - it.qty, src.pack)]);
        due.set(src.sup.id, group);
      }
      // satu PO per supplier; barang lain dari supplier yang sama ikut ditambah kalau di bawah target
      for (const { sup, lines } of due.values()) {
        for (const it of storeItems) {
          const src = sourcing(it.product, store.id);
          if (src?.sup.id !== sup.id || lines.some(([x]) => x === it) || it.low) continue;
          const room = it.target - (it.qty - demandOn(dateKey, it));
          if (room >= src.pack) lines.push([it, Math.floor(room / src.pack) * src.pack]);
        }
        const lead = sourcing(lines[0][0].product, store.id)!.lead;
        const receivedAt = at(dateKey, lead === 1 ? 7 : 10, rxInt(0, 40));
        if (isToday && receivedAt > now) continue;
        const orderedAt = at(dayKeyAgo(Math.min(DAY_LIST.length - 1, DAY_LIST.length - 1 - dayIndex + lead)), lead === 1 ? 16 : 11, rxInt(0, 50));
        const id = `po-seed-${purchaseOrders.length + 1}`;
        const number = docNo("PO", store.code, orderedAt);
        const poItems = lines.map(([it, qty]) => ({ productId: it.product.id, name: it.product.name, sku: it.product.sku, qty, cost: it.product.cost }));
        purchaseOrders.push({ id, doc: {
          number, storeId: store.id, storeName: store.name, supplierId: sup.id, supplierName: sup.name, items: poItems,
          total: poItems.reduce((a, i) => a + i.qty * i.cost, 0), status: "received", note: lead === 1 ? "" : rxPick(["", "", "Bayar transfer setelah barang sampai", "Termin 14 hari"]),
          createdBy: mgr.uid, createdByName: mgr.name, createdAt: orderedAt, orderedAt,
          receivedAt, receivedBy: mgr.uid, receivedByName: mgr.name,
        } });
        for (const [it, qty] of lines) apply(it, qty, { type: "restock", refId: id, note: `Terima ${number} dari ${sup.name}`, byUid: mgr.uid, byName: mgr.name, createdAt: receivedAt });
      }

      // 2) sepanjang hari: penjualan, pembatalan, transfer
      type Ev = { time: Date; run: () => void };
      const events: Ev[] = [];
      for (const t of salesByDay.get(dateKey) ?? []) {
        if (t.storeId !== store.id) continue;
        events.push({ time: t.createdAt, run: () => {
          for (const li of t.items) apply(items.get(`${store.id}|${li.productId}`)!, -li.qty, { type: "sale", refId: t.id, byUid: t.cashierId, byName: t.cashierName, createdAt: t.createdAt });
        } });
        if (t.status === "void") events.push({ time: t.voidedAt!, run: () => {
          for (const li of t.items) apply(items.get(`${store.id}|${li.productId}`)!, li.qty, { type: "void", refId: t.id, note: t.voidReason, byUid: mgr.uid, byName: mgr.name, createdAt: t.voidedAt! });
        } });
      }
      for (const e of trfEvents) if (e.dateKey === dateKey && e.storeId === store.id) events.push(e);
      events.sort((a, b) => a.time.getTime() - b.time.getTime());
      for (const e of events) e.run();

      // 3) Minggu malam: stock opname beberapa barang
      if (dow === 0 && !(isToday && nowHour < 22)) {
        const picks = storeItems.filter((i) => i.qty >= 5 && i.product.categoryId !== "cat-retail");
        for (let k = 0; k < 4 && picks.length; k++) {
          const it = picks.splice(rxInt(0, picks.length - 1), 1)[0];
          const change = rx() < 0.15 ? 1 : -rxInt(1, 3);
          apply(it, change, { type: "adjustment", note: `Stock opname: ${change > 0 ? "selisih hitung" : rxPick(OPNAME_REASONS)}`, byUid: mgr.uid, byName: mgr.name, createdAt: at(dateKey, 21, rxInt(30, 55)) });
        }
      }
    }
  }

  // PO yang masih berjalan: dipesan kemarin/hari ini, satu draft, dua yang dibatalkan
  const open: { storeId: StoreId; sup: string; items: [string, number][]; status: "ordered" | "draft" | "cancelled"; daysAgo: number; note: string }[] = [
    { storeId: "store-sby", sup: "sup-gayo", items: [["Biji Kopi Arabika Gayo 250g", 12], ["Drip Bag isi 10", 12]], status: "ordered", daysAgo: 1, note: "Bayar transfer setelah barang sampai" },
    { storeId: "store-bdg", sup: "sup-temanggung", items: [["Biji Kopi Robusta Temanggung 250g", 18]], status: "ordered", daysAgo: 0, note: "Untuk stok libur akhir tahun" },
    { storeId: "store-jks", sup: "sup-merch", items: [["Tumbler Kopi POS", 24]], status: "draft", daysAgo: 0, note: "Tunggu konfirmasi desain warna baru" },
    { storeId: "store-bdg", sup: "sup-bakery", items: [["Croissant Butter", 30], ["Donat Gula", 40]], status: "cancelled", daysAgo: 9, note: "Pesanan dobel" },
    { storeId: "store-jks", sup: "sup-gayo", items: [["Drip Bag isi 10", 30]], status: "cancelled", daysAgo: 27, note: "Harga naik, tunggu penawaran baru" },
  ];
  for (const spec of open) {
    const store = STORES.find((s) => s.id === spec.storeId)!;
    const mgr = managerOf(store.id);
    let createdAt = at(dayKeyAgo(spec.daysAgo), 11, rxInt(0, 50));
    if (createdAt > now) createdAt = new Date(now.getTime() - rxInt(10, 50) * 60_000);
    const sup = supplier(spec.sup);
    const poItems = spec.items.map(([name, qty]) => ({ productId: P(name).id, name, sku: P(name).sku, qty, cost: P(name).cost }));
    const doc: Record<string, unknown> = {
      number: docNo("PO", store.code, createdAt), storeId: store.id, storeName: store.name, supplierId: sup.id, supplierName: sup.name, items: poItems,
      total: poItems.reduce((a, i) => a + i.qty * i.cost, 0), status: spec.status, note: spec.note, createdBy: mgr.uid, createdByName: mgr.name, createdAt,
    };
    if (spec.status !== "draft") doc.orderedAt = createdAt;
    if (spec.status === "cancelled") doc.cancelledAt = new Date(createdAt.getTime() + 3 * 3_600_000);
    purchaseOrders.push({ id: `po-seed-${purchaseOrders.length + 1}`, doc });
  }

  const inventory = [...items.values()].map((i) => ({ store: i.store, product: i.product, qty: i.qty, minQty: i.minQty, isLow: i.qty <= i.minQty }));
  return { inventory, movements, purchaseOrders, transfers };
}

// ---------- pelanggan & penawaran ----------

const FIRST = [
  "Andi", "Siti", "Budi", "Dewi", "Rizky", "Nadia", "Fajar", "Ayu", "Agus", "Maya", "Hendra", "Intan", "Yoga", "Citra", "Reza", "Wulan",
  "Ilham", "Fitri", "Dodi", "Rina", "Arif", "Lia", "Taufik", "Sari", "Bagus", "Novi", "Eko", "Tari", "Gilang", "Mega", "Hana", "Yusuf",
  "Dian", "Fikri", "Laras", "Kevin", "Stefanus", "Grace", "Jessica", "Felix", "Made", "Ketut", "Putu", "Komang", "Ucok", "Rahel", "Togar",
  "Melati", "Salsabila", "Aulia", "Zahra", "Haikal", "Bima", "Rendra", "Clara", "Vincent", "Bella", "Aditya", "Nabila", "Daffa",
];
const LAST = [
  "Wijaya", "Rahmawati", "Santoso", "Lestari", "Ramadhan", "Putri", "Hidayat", "Kartika", "Setiawan", "Sari", "Gunawan", "Permata",
  "Pratama", "Maharani", "Firmansyah", "Septiani", "Maulana", "Handayani", "Kurniawan", "Marlina", "Rahman", "Amelia", "Nugraha",
  "Wicaksono", "Anggraeni", "Prasetyo", "Kusuma", "Saputra", "Puspita", "Safitri", "Alamsyah", "Paramitha", "Akbar", "Tanoto", "Halim",
  "Wirawan", "Sitompul", "Siregar", "Nainggolan", "Suryadi", "Lim", "Tanjung", "Hasibuan", "Purba", "Adnyana",
];
const PHONE_PREFIX = ["0811", "0812", "0813", "0821", "0822", "0852", "0853", "0856", "0857", "0877", "0878", "0895", "0896", "0819", "0838"];
const CUSTOMER_NOTES = [
  "Less sugar", "Selalu minta es sedikit", "Kantor sebelah, pesan rutin", "Suka oat milk", "Alergi kacang", "Biasanya pesan lewat WhatsApp",
  "Pelanggan sejak pembukaan", "Pesan untuk meeting tiap Senin", "Suka duduk di lantai 2", "Minta struk untuk reimburse",
];

interface SeedCustomer {
  id: string; name: string; phone: string; email: string; note: string; home: StoreId; freq: number; hour: number; from: string; to: string;
  totalSpent: number; visitCount: number; lastVisitAt?: Date; createdAt: Date;
}

function generateCustomers(txs: SeedTx[]) {
  const used = new Set<string>();
  const nameOf = () => {
    for (;;) {
      const n = `${rxPick(FIRST)} ${rxPick(LAST)}`;
      if (!used.has(n)) return used.add(n), n;
    }
  };
  // peluang datang per hari: 14 pelanggan tetap (±4x seminggu), 40 cukup sering (±1–2x seminggu),
  // 56 sesekali (sebagian sudah lama tidak datang), 8 baru daftar dan belum belanja
  const tiers: [number, () => number, () => [number, number]][] = [
    [14, () => 0.45 + rx() * 0.25, () => [DAYS - 1, 0]],
    [40, () => 0.12 + rx() * 0.15, () => { const s = rxInt(20, DAYS - 1); return [s, rxInt(0, 3) ? 0 : rxInt(0, 10)]; }],
    [56, () => 0.06 + rx() * 0.1, () => { const s = rxInt(3, DAYS - 1); return [s, Math.max(0, s - rxInt(4, 20))]; }],
    [8, () => 0, () => [rxInt(0, 6), 0]],
  ];
  const customers: SeedCustomer[] = [];
  for (const [count, freq, window] of tiers) for (let i = 0; i < count; i++) {
    const name = nameOf();
    const [fromAgo, toAgo] = window();
    customers.push({
      id: `cust-${pad(customers.length + 1, 3)}`, name,
      phone: `${rxPick(PHONE_PREFIX)}${pad(rxInt(0, 9999), 4)}${rx() < 0.6 ? pad(rxInt(0, 9999), 4) : pad(rxInt(0, 999), 3)}`,
      email: rx() < 0.35 ? `${slug(name).replace("-", rxPick([".", "_", ""]))}${rx() < 0.4 ? rxInt(1, 99) : ""}@contoh.example` : "",
      note: rx() < 0.22 ? rxPick(CUSTOMER_NOTES) : "",
      home: STORES[rxInt(0, 2)].id, freq: freq(), hour: rxPick([8, 8, 9, 12, 13, 16, 17, 19, 20]), from: dayKeyAgo(fromAgo), to: dayKeyAgo(toAgo),
      totalSpent: 0, visitCount: 0, createdAt: at(dayKeyAgo(fromAgo), rxInt(8, 20), rxInt(0, 59)),
    });
  }
  // tiap hari: pelanggan yang datang memilih satu struk di cabangnya (kadang cabang lain),
  // sedekat mungkin dengan jam kebiasaannya. Paling banyak sekali sehari.
  const byDayStore = new Map<string, SeedTx[]>();
  for (const t of txs) {
    if (t.quoteId) continue;
    const k = `${t.dateKey}|${t.storeId}`;
    byDayStore.set(k, [...(byDayStore.get(k) ?? []), t]);
  }
  for (const { dateKey, dow } of DAY_LIST) for (const c of customers) {
    if (c.from > dateKey || c.to < dateKey) continue;
    const weekend = dow === 0 || dow === 6;
    if (rx() >= c.freq * (weekend ? 0.6 : 1)) continue;
    const storeId = rx() < 0.9 ? c.home : STORES[rxInt(0, 2)].id;
    const pool = (byDayStore.get(`${dateKey}|${storeId}`) ?? []).filter((t) => !t.customerId);
    if (!pool.length) continue;
    const near = [...pool].sort((a, b) => Math.abs(Number(a.hourKey) - c.hour) - Math.abs(Number(b.hourKey) - c.hour)).slice(0, 4);
    const t = rxPick(near);
    t.customerId = c.id;
    t.customerName = c.name;
    if (t.status !== "completed") continue;
    c.totalSpent += t.total; // seed tidak memakai pajak, jadi total = omzet bersih
    c.visitCount += 1;
    if (!c.lastVisitAt || t.createdAt > c.lastVisitAt) c.lastVisitAt = t.createdAt;
    if (t.createdAt < c.createdAt) c.createdAt = t.createdAt;
  }
  const now = new Date();
  for (const c of customers) if (c.createdAt > now) c.createdAt = new Date(now.getTime() - rxInt(30, 300) * 60_000);
  return customers;
}

function generateQuotes(txs: SeedTx[]) {
  const now = new Date();
  return QUOTE_PLAN.flatMap((spec, n) => {
    const id = `quo-seed-${n + 1}`;
    const store = STORES.find((s) => s.id === spec.storeId)!;
    const by = managerOf(spec.storeId);
    const tx = txs.find((t) => t.quoteId === id);
    if (spec.status === "converted" && !tx) return [];
    const madeAgo = spec.status === "converted" ? Math.min(spec.daysAgo + 3, DAYS - 1) : spec.daysAgo;
    let createdAt = at(dayKeyAgo(madeAgo), rxInt(9, 11), rxInt(0, 59));
    if (createdAt > now) createdAt = new Date(now.getTime() - rxInt(20, 90) * 60_000);
    const items = spec.items.map(([name, qty, price]) => ({ productId: P(name).id, name, sku: P(name).sku, qty, price }));
    const subtotal = items.reduce((a, i) => a + i.qty * i.price, 0);
    const validUntil = tx ? tx.dateKey : jakartaKeys(new Date(now.getTime() + spec.validIn * 86_400_000)).dateKey;
    const doc: Record<string, unknown> = {
      number: docNo("QUO", store.code, createdAt), storeId: store.id, storeName: store.name, customerName: spec.customerName, customerContact: spec.contact,
      items, subtotal, discount: spec.discount, total: subtotal - spec.discount, validUntil, note: spec.note, status: spec.status,
      createdBy: by.uid, createdByName: by.name, createdAt,
    };
    if (tx) Object.assign(doc, { txId: tx.id, txNumber: tx.number, convertedAt: tx.createdAt });
    return [{ id, doc }];
  });
}

/** Cek: total belanja tiap pelanggan = jumlah transaksinya yang tidak dibatalkan. */
function verifyCustomers(txs: SeedTx[], customers: SeedCustomer[]) {
  const errors: string[] = [];
  for (const c of customers) {
    const mine = txs.filter((t) => t.customerId === c.id && t.status === "completed");
    const sum = mine.reduce((a, t) => a + t.total, 0);
    if (sum !== c.totalSpent || mine.length !== c.visitCount) errors.push(`pelanggan ${c.name}: ${c.totalSpent} vs ${sum}`);
  }
  return errors;
}

// ---------- main ----------

const rupiah = (n: number) => "Rp " + n.toLocaleString("id-ID");

async function connect() {
  const password = process.env.DEMO_PASSWORD || "";
  if (password && password.length < 6) throw new Error("DEMO_PASSWORD minimal 6 karakter.");
  const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (!ownerEmail) throw new Error("Set env OWNER_EMAIL (email Google owner).");
  const usingEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  if (usingEmulator && !process.env.FIREBASE_PROJECT_ID) {
    throw new Error("Pakai emulator? Set juga FIREBASE_PROJECT_ID.");
  }

  initializeApp(
    usingEmulator
      ? { projectId: process.env.FIREBASE_PROJECT_ID }
      : { credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID },
  );
  const db = getFirestore();
  const auth = getAuth();

  // Dokumen member bisa dibaca semua pengunjung demo, jadi email asli owner tidak pernah ditulis ke sana.
  // owner = akun Google asli. Kalau belum pernah login, akunnya dibuat duluan dengan email
  // terverifikasi; login Google pertama dengan email itu masuk ke akun yang sama.
  const ownerName = process.env.OWNER_NAME?.trim() || "Owner";
  const owner = await auth.getUserByEmail(ownerEmail).catch(async (e) => {
    if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
    return auth.createUser({ email: ownerEmail, emailVerified: true, displayName: ownerName });
  });
  MEMBERS[0] = { ...MEMBERS[0], uid: owner.uid, name: ownerName, email: "" };

  for (const entry of (process.env.EXTRA_OWNER_EMAILS ?? "").split(",")) {
    const [rawEmail, ...rest] = entry.split(":");
    const email = rawEmail.trim().toLowerCase();
    if (!email || email === ownerEmail ) continue;
    const name = rest.join(":").trim() || `Owner ${EXTRA_OWNERS.length + 2}`;
    const user = await auth.getUserByEmail(email).catch(async (e) => {
      if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
      return auth.createUser({ email, emailVerified: true, displayName: name });
    });
    if (!EXTRA_OWNERS.some((o) => o.uid === user.uid)) EXTRA_OWNERS.push({ uid: user.uid, name });
  }
  return { db, auth, password };
}

/** Hapus akun anonim pengunjung yang lebih tua dari sehari, supaya daftar akun tidak menumpuk. */
async function deleteOldVisitors(auth: Auth) {
  const cutoff = Date.now() - 86_400_000;
  const old: string[] = [];
  let page: string | undefined;
  do {
    const res = await auth.listUsers(1000, page);
    for (const u of res.users) {
      const anonymous = !u.email && !u.phoneNumber && u.providerData.length === 0;
      if (anonymous && Date.parse(u.metadata.creationTime) < cutoff) old.push(u.uid);
    }
    page = res.pageToken;
  } while (page);
  for (let i = 0; i < old.length; i += 1000) await auth.deleteUsers(old.slice(i, i + 1000));
  if (old.length) console.log(`Akun pengunjung lama dihapus: ${old.length}`);
}

/**
 * Tambah satu baris rekap penjualan kemarin ke CSV. "Kemarin" dihitung dari tanggal UTC, sama dengan
 * tanggal commit di runner GitHub, jadi run pertama tiap hari selalu menambah tepat satu baris.
 * Tanggal yang sudah tercatat dilewati.
 */
function appendDailyLog(path: string, daily: Map<string, SummaryAcc>) {
  const dateKey = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const lines = existsSync(path) ? readFileSync(path, "utf8").split(/\r?\n/) : [];
  if (lines.some((l) => l.startsWith(`${dateKey},`))) {
    console.log(`Rekap harian : ${dateKey} sudah ada di ${path}`);
    return;
  }
  const all = daily.get(summaryId("ALL", dateKey));
  if (!all) throw new Error(`Tidak ada ringkasan untuk ${dateKey}.`);
  if (!existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    const header = ["tanggal", "transaksi", "item", "omzet", "laba_kotor", ...STORES.map((s) => `omzet_${s.code.toLowerCase()}`)];
    appendFileSync(path, header.join(",") + "\n");
  }
  const perStore = STORES.map((s) => daily.get(summaryId(s.id, dateKey))?.revenue ?? 0);
  appendFileSync(path, [dateKey, all.txCount - all.voidCount, all.itemsSold, all.revenue, all.grossProfit, ...perStore].join(",") + "\n");
  console.log(`Rekap harian : ${dateKey} ditambahkan ke ${path}`);
}

async function main() {
  const live = DRY_RUN ? null : await connect();
  const txs = generateTransactions();
  const { daily, monthly } = buildSummaries(txs);
  const customers = generateCustomers(txs);
  const quotations = generateQuotes(txs);
  const { inventory, movements, purchaseOrders, transfers } = simulateStock(txs);
  const txDocs = txs.filter((t) => t.dateKey >= TX_FROM);
  const { errors, completedRevenue } = verify(txs, daily, monthly);
  errors.push(...verifyCustomers(txs, customers));

  const writes =
    2 + MEMBERS.length + EXTRA_OWNERS.length + STORES.length + CATEGORIES.length + PRODUCTS.length +
    inventory.length + movements.length + txDocs.length + daily.size + monthly.size +
    customers.length + SUPPLIERS.length + purchaseOrders.length + transfers.length + quotations.length;
  if (writes > WRITE_BUDGET) errors.push(`Perkiraan write ${writes} melebihi batas ${WRITE_BUDGET}; kecilkan --tx-days.`);

  console.log(`Bisnis       : Kopi POS (${BIZ_ID})`);
  console.log(`Periode      : ${DAYS} hari ringkasan, ${TX_DAYS} hari struk, sampai ${jakartaKeys().dateKey}`);
  console.log(`Transaksi    : ${txs.length} (${txs.filter((t) => t.status === "void").length} void), ditulis ${txDocs.length}`);
  for (const s of STORES) {
    const recent = txs.filter((t) => t.storeId === s.id && t.dateKey >= dayKeyAgo(7) && t.dateKey < dayKeyAgo(0) && t.status === "completed");
    const rev = recent.reduce((a, t) => a + t.total, 0);
    console.log(`  ${s.code} 7 hari : ${Math.round(recent.length / 7)} struk/hari, ${rupiah(Math.round(rev / 7))}/hari, rata-rata ${rupiah(Math.round(rev / Math.max(recent.length, 1)))}`);
  }
  console.log(`Omzet bersih : ${rupiah(completedRevenue)}`);
  for (const s of STORES) {
    const rev = [...monthly.values()].filter((m) => m.scope === s.id).reduce((a, m) => a + m.revenue, 0);
    console.log(`  ${s.code}        : ${rupiah(rev)}`);
  }
  console.log(`Stok menipis : ${inventory.filter((i) => i.isLow).length} dari ${inventory.length}`);
  console.log(`Pelanggan    : ${customers.length} (${txs.filter((t) => t.customerId).length} transaksi bernama)`);
  console.log(`Lainnya      : ${SUPPLIERS.length} supplier, ${purchaseOrders.length} PO, ${transfers.length} transfer, ${quotations.length} penawaran, ${movements.length} riwayat stok`);
  console.log(`Perkiraan write: ${writes}${RESET ? " (+ penghapusan data lama)" : ""}`);

  if (errors.length) {
    console.error("\nCek konsistensi GAGAL:\n- " + errors.join("\n- "));
    process.exit(1);
  }
  console.log("Cek konsistensi: OK");
  if (DAILY_LOG) appendDailyLog(DAILY_LOG, daily);

  if (DRY_RUN) {
    console.log("\n--dry-run: tidak ada yang ditulis ke Firestore.");
    return;
  }
  const { db, auth, password } = live!;
  const bizRef = db.doc(`pos_businesses/${BIZ_ID}`);

  // pengaturan usaha ikut ditimpa, karena pengunjung demo bisa mengubahnya. Isi dari sebelum demo dibuka
  // (tanda: bisnis belum punya demo: true) disimpan sekali di luar jangkauan rules, jadi hanya terlihat di Firebase Console.
  const settingsRef = bizRef.collection("settings").doc("general");
  const savedSettings = (await settingsRef.get()).data();
  if (savedSettings && (await bizRef.get()).data()?.demo !== true) {
    const backupRef = db.doc(`pos_private/${BIZ_ID}-settings`);
    if (!(await backupRef.get()).exists) await backupRef.set(savedSettings);
  }
  if (RESET) {
    console.log("\nMenghapus data demo lama...");
    await db.recursiveDelete(bizRef);
  }

  // akun contoh: owner demo lama dihapus, manager/kasir hanya bisa login kalau DEMO_PASSWORD diisi
  await auth.deleteUser("demo-owner").catch(() => undefined);
  for (const m of MEMBERS.slice(1)) {
    const props = password
      ? { email: m.email, password, displayName: m.name, disabled: false }
      : { email: m.email, displayName: m.name, disabled: true };
    try {
      await auth.updateUser(m.uid, props);
    } catch (e) {
      if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
      if (password) await auth.createUser({ uid: m.uid, ...props });
    }
  }

  const writer = db.bulkWriter();
  let done = 0;
  writer.onWriteResult(() => {
    if (++done % 500 === 0) console.log(`  ${done}/${writes} dokumen...`);
  });
  const ts = (d: Date) => Timestamp.fromDate(d);
  const now = new Date();
  const openingStockAt = new Date(`${DAY_LIST[0].dateKey}T06:00:00+07:00`);

  const bizDoc = {
    name: "Kopi POS",
    ownerId: MEMBERS[0].uid,
    currency: "IDR",
    timezone: "Asia/Jakarta",
    createdAt: ts(openingStockAt),
  };
  writer.set(settingsRef, { ...DEFAULT_SETTINGS, updatedAt: ts(now) });

  for (const m of MEMBERS) {
    writer.set(bizRef.collection("members").doc(m.uid), {
      name: m.name, email: m.email, role: m.role, storeIds: m.storeIds, active: true,
    });
  }
  for (const o of EXTRA_OWNERS) {
    writer.set(bizRef.collection("members").doc(o.uid), {
      name: o.name, email: "", role: "owner", storeIds: [], active: true,
    });
  }

  for (const s of STORES) {
    writer.set(bizRef.collection("stores").doc(s.id), {
      name: s.name, code: s.code, city: s.city, address: s.address, active: true, createdAt: ts(openingStockAt),
    });
  }

  CATEGORIES.forEach((c, i) => {
    writer.set(bizRef.collection("categories").doc(c.id), { name: c.name, sortOrder: i + 1 });
  });

  for (const p of PRODUCTS) {
    writer.set(bizRef.collection("products").doc(p.id), {
      name: p.name, sku: p.sku, categoryId: p.categoryId, categoryName: p.categoryName,
      price: p.price, cost: p.cost, unit: p.unit, active: true, updatedAt: ts(openingStockAt),
    });
  }

  // stok sekarang = hasil simulasi; riwayatnya nyambung sampai ke angka ini
  for (const inv of inventory) {
    writer.set(bizRef.collection("inventory").doc(inventoryId(inv.store.id, inv.product.id)), {
      storeId: inv.store.id, productId: inv.product.id, productName: inv.product.name, sku: inv.product.sku,
      qty: inv.qty, minQty: inv.minQty, isLow: inv.isLow, updatedAt: ts(now),
    });
  }
  const tsFields = (d: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined).map(([k, v]) => [k, v instanceof Date ? ts(v) : v]));
  for (const m of movements) writer.set(bizRef.collection("stockMovements").doc(), tsFields(m));

  for (const t of txDocs) {
    const { id, createdAt, voidedAt, ...rest } = t;
    const data: Record<string, unknown> = { ...rest, createdAt: ts(createdAt) };
    if (voidedAt) data.voidedAt = ts(voidedAt);
    for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k];
    writer.set(bizRef.collection("transactions").doc(id), data);
  }

  for (const c of customers) {
    writer.set(bizRef.collection("customers").doc(c.id), {
      name: c.name, phone: c.phone, email: c.email, note: c.note, totalSpent: c.totalSpent, visitCount: c.visitCount,
      ...(c.lastVisitAt ? { lastVisitAt: ts(c.lastVisitAt) } : {}), createdAt: ts(c.createdAt),
    });
  }
  for (const sp of SUPPLIERS) {
    writer.set(bizRef.collection("suppliers").doc(sp.id), {
      name: sp.name, contact: sp.contact, phone: "", email: "", address: sp.address, note: sp.note, active: true, createdAt: ts(openingStockAt),
    });
  }
  for (const { id, doc } of purchaseOrders) writer.set(bizRef.collection("purchaseOrders").doc(id), tsFields(doc));
  for (const { id, doc } of transfers) writer.set(bizRef.collection("transfers").doc(id), tsFields(doc));
  for (const { id, doc } of quotations) writer.set(bizRef.collection("quotations").doc(id), tsFields(doc));

  for (const [id, s] of daily) writer.set(bizRef.collection("dailySummaries").doc(id), { ...s, updatedAt: ts(now) });
  for (const [id, s] of monthly) writer.set(bizRef.collection("monthlySummaries").doc(id), { ...s, updatedAt: ts(now) });

  await writer.close();
  // paling akhir: pengunjung demo baru bisa masuk setelah semua data lengkap (lihat rules members)
  await bizRef.set({ ...bizDoc, demo: true });
  done++;
  await deleteOldVisitors(auth);

  console.log(`\nSelesai: ${done} dokumen ditulis.`);
  console.log(`Owner: ${MEMBERS[0].name} (login Google)`);
  if (EXTRA_OWNERS.length) console.log(`Owner tambahan: ${EXTRA_OWNERS.length} akun (login Google)`);
  console.log(password ? "Akun manager/kasir contoh aktif (password dari DEMO_PASSWORD)." : "Akun manager/kasir contoh dinonaktifkan.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
