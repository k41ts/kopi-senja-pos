/**
 * Seed data contoh "El Robusta" untuk Multi-store POS.
 *
 *   npx tsx seed.ts --dry-run          # cuma generate + cek, tanpa nulis apa pun
 *   npx tsx seed.ts                    # tulis ke Firestore
 *   npx tsx seed.ts --reset            # hapus data demo lama dulu, lalu tulis ulang
 *   npx tsx seed.ts --days=30          # jumlah hari histori (default 60)
 *
 * Env:
 *   OWNER_EMAIL                        # email Google owner; akun owner demo tidak dibuat
 *   OWNER_NAME                         # nama owner (default: bagian depan email)
 *   DEMO_PASSWORD                      # opsional: kalau diisi, akun manager/kasir contoh bisa login
 *                                      # dengan password ini. Kalau kosong, akun-akun itu dinonaktifkan.
 *   GOOGLE_APPLICATION_CREDENTIALS     # path service account JSON (project asli)
 *   FIRESTORE_EMULATOR_HOST            # mis. 127.0.0.1:8080 (pakai emulator, tanpa kuota)
 *   FIREBASE_AUTH_EMULATOR_HOST        # mis. 127.0.0.1:9099
 *   FIREBASE_PROJECT_ID                # wajib kalau pakai emulator
 *
 * Admin SDK melewati security rules, jadi script ini jangan pernah dijalankan dari browser.
 */

import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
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
const RESET = hasFlag("reset");
const DRY_RUN = hasFlag("dry-run");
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
  { id: "store-bdg", code: "BDG", name: "El Robusta - Bandung", city: "Bandung", address: "Jl. Braga No. 21", traffic: 1.0 },
  { id: "store-jks", code: "JKS", name: "El Robusta - Jakarta Selatan", city: "Jakarta Selatan", address: "Jl. Senopati No. 88", traffic: 1.3 },
  { id: "store-sby", code: "SBY", name: "El Robusta - Surabaya", city: "Surabaya", address: "Jl. Tunjungan No. 45", traffic: 0.85 },
] as const;

const CATEGORIES = [
  { id: "cat-kopi", name: "Kopi", sku: "KOP", costRatio: 0.3, minQty: 15, unit: "cup" },
  { id: "cat-nonkopi", name: "Non-Kopi", sku: "NKP", costRatio: 0.3, minQty: 15, unit: "cup" },
  { id: "cat-teh", name: "Teh", sku: "TEH", costRatio: 0.25, minQty: 15, unit: "cup" },
  { id: "cat-makanan", name: "Makanan", sku: "MKN", costRatio: 0.45, minQty: 10, unit: "porsi" },
  { id: "cat-snack", name: "Snack & Pastry", sku: "SNK", costRatio: 0.4, minQty: 10, unit: "pcs" },
  { id: "cat-retail", name: "Retail", sku: "RTL", costRatio: 0.6, minQty: 5, unit: "pcs" },
] as const;

// [kategori, nama, harga, popularitas]
const PRODUCT_LIST: [string, string, number, number][] = [
  ["cat-kopi", "Espresso", 18000, 3],
  ["cat-kopi", "Americano", 22000, 6],
  ["cat-kopi", "Kopi Susu El Robusta", 25000, 12],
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
  ["cat-retail", "Tumbler El Robusta", 120000, 0.3],
];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const PRODUCTS = PRODUCT_LIST.map(([categoryId, name, price, popularity], i) => {
  const cat = CATEGORIES.find((c) => c.id === categoryId)!;
  return {
    id: `p-${slug(name)}`,
    name,
    sku: `${cat.sku}-${pad(i + 1, 3)}`,
    categoryId,
    categoryName: cat.name,
    price,
    cost: Math.round((price * cat.costRatio) / 100) * 100,
    unit: cat.unit,
    minQty: cat.minQty,
    popularity,
  };
});

// owner diganti akun asli (OWNER_EMAIL) di main() sebelum data dibuat
const MEMBERS: { uid: string; name: string; email: string; role: Role; storeIds: string[] }[] = [
  { uid: "demo-owner", name: "Raka Pratama", email: "owner@elrobusta.test", role: "owner", storeIds: [] },
  { uid: "demo-manager-bdg", name: "Sinta Wulandari", email: "manager.bdg@elrobusta.test", role: "manager", storeIds: ["store-bdg"] },
  { uid: "demo-kasir-bdg", name: "Dimas Saputra", email: "kasir.bdg@elrobusta.test", role: "cashier", storeIds: ["store-bdg"] },
  { uid: "demo-kasir-jks", name: "Putri Anggraini", email: "kasir.jks@elrobusta.test", role: "cashier", storeIds: ["store-jks"] },
  { uid: "demo-kasir-sby", name: "Bayu Nugroho", email: "kasir.sby@elrobusta.test", role: "cashier", storeIds: ["store-sby"] },
];

// pola ramai per jam (buka 07.00, tutup 22.00)
const HOUR_WEIGHTS = [
  [7, 3], [8, 6], [9, 5], [10, 3], [11, 4], [12, 8], [13, 7], [14, 4],
  [15, 4], [16, 6], [17, 7], [18, 8], [19, 9], [20, 7], [21, 4],
] as const;

const PAYMENT_WEIGHTS = [["qris", 55], ["cash", 30], ["debit", 10], ["transfer", 5]] as const;
const VOID_REASONS = ["Salah input pesanan", "Pelanggan batal", "Double input", "Salah metode bayar"];

// ---------- generate transaksi ----------

interface SeedTx {
  id: string;
  number: string;
  storeId: string;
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

/** Pembulatan uang tunai ke pecahan yang wajar. */
function cashReceivedFor(total: number) {
  const options = [total, Math.ceil(total / 10000) * 10000, Math.ceil(total / 50000) * 50000, Math.ceil(total / 100000) * 100000];
  return pick(options);
}

const productWeights = PRODUCTS.map((p) => [p, p.popularity] as const);

function generateTransactions(): SeedTx[] {
  const days = lastDays(DAYS);
  const nowHour = Number(jakartaKeys().hourKey);
  const nowMinute = new Date().getUTCMinutes(); // WIB = UTC+7, menitnya sama
  const totalWeight = HOUR_WEIGHTS.reduce((a, [, w]) => a + w, 0);
  const txs: SeedTx[] = [];
  let idCounter = 0;

  days.forEach(({ dateKey, dow }, dayIndex) => {
    const isToday = dayIndex === days.length - 1;
    const isWeekend = dow === 0 || dow === 6;
    const growth = 0.85 + 0.3 * (dayIndex / Math.max(days.length - 1, 1)); // tren naik pelan

    for (const store of STORES) {
      const cashier = MEMBERS.find((m) => m.role === "cashier" && m.storeIds.includes(store.id))!;
      let count = Math.round(22 * store.traffic * (isWeekend ? 1.35 : 1) * growth * (0.8 + rand() * 0.4));

      // hari ini: jam yang sudah lewat penuh, plus jam berjalan sampai menit sekarang
      const hours = HOUR_WEIGHTS.filter(([h]) => !isToday || h <= nowHour).map(
        ([h, w]) => [h, isToday && h === nowHour ? (w * nowMinute) / 60 : w] as const,
      );
      if (hours.length === 0) continue;
      if (isToday) count = Math.round((count * hours.reduce((a, [, w]) => a + w, 0)) / totalWeight);

      const dayTxs: SeedTx[] = [];
      for (let i = 0; i < count; i++) {
        const hour = weighted(hours.map(([h, w]) => [h, w] as const));
        const maxMinute = isToday && hour === nowHour ? Math.max(nowMinute - 1, 0) : 59;
        const createdAt = new Date(`${dateKey}T${pad(hour)}:${pad(randInt(0, maxMinute))}:${pad(randInt(0, 59))}+07:00`);

        // isi keranjang
        const lineCount = weighted([[1, 50], [2, 30], [3, 15], [4, 5]] as const);
        const qtyByProduct = new Map<string, number>();
        for (let l = 0; l < lineCount; l++) {
          const p = weighted(productWeights);
          const qty = p.categoryId === "cat-retail" ? 1 : weighted([[1, 80], [2, 17], [3, 3]] as const);
          qtyByProduct.set(p.id, (qtyByProduct.get(p.id) ?? 0) + qty);
        }
        const items: TransactionItem[] = [...qtyByProduct].map(([productId, qty]) => {
          const p = PRODUCTS.find((x) => x.id === productId)!;
          return { productId, name: p.name, sku: p.sku, qty, price: p.price, cost: p.cost, subtotal: p.price * qty };
        });

        const subtotal = items.reduce((a, it) => a + it.subtotal, 0);
        const discount = rand() < 0.08 ? Math.round((subtotal * 0.1) / 100) * 100 : 0;
        const total = subtotal - discount;
        const paymentMethod = weighted(PAYMENT_WEIGHTS);
        const isVoid = rand() < 0.012;

        const tx: SeedTx = {
          id: `seed-${pad(++idCounter, 6)}`,
          number: "", // diisi setelah diurutkan
          storeId: store.id,
          storeName: store.name,
          cashierId: cashier.uid,
          cashierName: cashier.name,
          items,
          itemCount: items.reduce((a, it) => a + it.qty, 0),
          subtotal,
          discount,
          total,
          totalCost: items.reduce((a, it) => a + it.cost * it.qty, 0),
          paymentMethod,
          status: isVoid ? "void" : "completed",
          dateKey,
          monthKey: dateKey.slice(0, 7),
          hourKey: pad(hour),
          createdAt,
        };
        if (paymentMethod === "cash") {
          tx.cashReceived = cashReceivedFor(total);
          tx.change = tx.cashReceived - total;
        }
        if (isVoid) {
          tx.voidedAt = new Date(createdAt.getTime() + randInt(2, 15) * 60_000);
          tx.voidedBy = store.id === "store-bdg" ? "demo-manager-bdg" : MEMBERS[0].uid;
          tx.voidReason = pick(VOID_REASONS);
        }
        dayTxs.push(tx);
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

// ---------- inventory ----------

function generateInventory() {
  return STORES.flatMap((store) =>
    PRODUCTS.map((p) => {
      const low = rand() < 0.12; // ~12% stok menipis supaya widget "stok menipis" ada isinya
      const qty = low ? randInt(0, p.minQty) : randInt(p.minQty + 5, p.categoryId === "cat-retail" ? 40 : 150);
      return { store, product: p, qty, isLow: qty <= p.minQty };
    }),
  );
}

/** Restock dan stock opname 2 minggu terakhir, supaya riwayat stok di demo terlihat hidup. */
function generateRecentMovements(inventory: ReturnType<typeof generateInventory>, now: Date) {
  const NOTES = ["Kiriman supplier", "Belanja pasar pagi", "Kiriman gudang pusat"];
  const REASONS = ["rusak saat penyimpanan", "kedaluwarsa", "salah hitung shift malam"];
  return STORES.flatMap((store) => {
    const items = inventory.filter((i) => i.store.id === store.id);
    const actor = MEMBERS.find((m) => m.role === "manager" && m.storeIds.includes(store.id)) ?? MEMBERS[0];
    return Array.from({ length: 10 }, (_, k) => {
      const inv = items[randInt(0, items.length - 1)];
      // jam buka toko (07.00–20.59 WIB), 1–14 hari lalu
      const day = jakartaKeys(new Date(now.getTime() - randInt(1, 14) * 86_400_000)).dateKey;
      const at = new Date(`${day}T${String(randInt(7, 20)).padStart(2, "0")}:${String(randInt(0, 59)).padStart(2, "0")}:00+07:00`);
      const isCount = k >= 8;
      const qtyChange = isCount ? -randInt(1, 3) : randInt(2, 6) * 10;
      return {
        storeId: store.id, productId: inv.product.id, productName: inv.product.name,
        type: isCount ? "adjustment" : "restock", qtyChange,
        qtyAfter: Math.max(inv.qty + randInt(5, 40), qtyChange > 0 ? qtyChange : 0),
        note: isCount ? `Stock opname: ${REASONS[k % REASONS.length]}` : NOTES[k % NOTES.length],
        byUid: actor.uid, byName: actor.name, createdAt: at,
      };
    });
  });
}

// ---------- pelanggan, supplier, pembelian, transfer, penawaran ----------
// RNG terpisah: menambah data ini tidak menggeser transaksi yang sudah dihasilkan di atas.

const rx = mulberry32(7);
const rxInt = (min: number, max: number) => min + Math.floor(rx() * (max - min + 1));
const rxPick = <T>(arr: readonly T[]) => arr[Math.floor(rx() * arr.length)];

const CUSTOMER_NAMES = [
  "Andi Wijaya", "Siti Rahmawati", "Budi Santoso", "Dewi Lestari", "Rizky Ramadhan", "Nadia Putri", "Fajar Hidayat",
  "Ayu Kartika", "Agus Setiawan", "Maya Sari", "Hendra Gunawan", "Intan Permata", "Yoga Pratama", "Citra Maharani",
  "Reza Firmansyah", "Wulan Septiani", "Ilham Maulana", "Fitri Handayani", "Dodi Kurniawan", "Rina Marlina",
  "Arif Rahman", "Lia Amelia", "Taufik Hidayah", "Sari Indah", "Bagus Wicaksono", "Novi Anggraeni", "Eko Prasetyo",
  "Tari Kusuma", "Gilang Saputra", "Mega Puspita", "Hana Safitri", "Yusuf Alamsyah", "Dian Paramitha", "Fikri Akbar",
  "Laras Ayuningtyas", "Kevin Tanoto",
];
const NOTES = ["Less sugar", "Selalu minta es sedikit", "Kantor sebelah, pesan rutin", "Suka oat milk", "", "", "", ""];

interface SeedCustomer { id: string; name: string; phone: string; email: string; note: string; home: string; weight: number;
  totalSpent: number; visitCount: number; lastVisitAt?: Date; createdAt: Date }

const SUPPLIERS = [
  { id: "sup-gayo", name: "CV Kopi Gayo Nusantara", contact: "Pak Iwan", address: "Takengon, Aceh Tengah", note: "Biji kopi arabika & robusta" },
  { id: "sup-bakery", name: "Roti Ibu Ani Bakery", contact: "Bu Ani", address: "Jl. Cihampelas, Bandung", note: "Croissant, pain au chocolat, banana bread, donat" },
  { id: "sup-susu", name: "Susu Segar Lembang", contact: "Pak Ujang", address: "Lembang, Bandung Barat", note: "Susu segar & UHT" },
  { id: "sup-aren", name: "UD Gula Aren Lebak", contact: "Bu Eti", address: "Rangkasbitung, Lebak", note: "Gula aren cair" },
  { id: "sup-kemasan", name: "Toko Kemasan Sinar Jaya", contact: "Koh Ahong", address: "Pasar Pagi, Jakarta Barat", note: "Cup, lid, sedotan, paper bag" },
] as const;

const P = (name: string) => PRODUCTS.find((p) => p.name === name)!;
const storeOf = (id: string) => STORES.find((s) => s.id === id)!;
const managerOf = (storeId: string) => MEMBERS.find((m) => m.role === "manager" && m.storeIds.includes(storeId)) ?? MEMBERS[0];
const docNo = (prefix: string, code: string, d: Date, n: number) => `${prefix}-${code}-${jakartaKeys(d).dateKey.replaceAll("-", "")}-${"K7M3Q9"[n % 6]}${"P2X4R8"[(n * 5) % 6]}${n + 2}`;
const atDay = (now: Date, daysAgo: number, hour: number) => new Date(`${jakartaKeys(new Date(now.getTime() - daysAgo * 86_400_000)).dateKey}T${pad(hour)}:${pad(rxInt(0, 59))}:00+07:00`);

function generateExtras(txs: SeedTx[], inventory: ReturnType<typeof generateInventory>, now: Date) {
  // pelanggan: sebagian kecil pelanggan sering datang, sisanya sesekali; 80% belanja di cabang "rumahnya"
  const firstDay = new Date(`${lastDays(DAYS)[0].dateKey}T07:00:00+07:00`);
  const customers: SeedCustomer[] = CUSTOMER_NAMES.map((name, i) => ({
    id: `cust-${pad(i + 1, 3)}`, name,
    phone: `0812${pad(rxInt(1000, 9999), 4)}${pad(rxInt(1000, 9999), 4)}`,
    email: i % 3 === 0 ? `${slug(name).replace("-", ".")}@contoh.example` : "",
    note: rxPick(NOTES), home: STORES[i % STORES.length].id, weight: i < 8 ? 6 : i < 20 ? 2 : 1,
    totalSpent: 0, visitCount: 0, createdAt: firstDay,
  }));
  for (const t of txs) {
    if (rx() > 0.2) continue;
    const pool = customers.filter((c) => (rx() < 0.8 ? c.home === t.storeId : c.home !== t.storeId));
    const total = pool.reduce((a, c) => a + c.weight, 0);
    let r = rx() * total;
    const c = pool.find((x) => (r -= x.weight) < 0) ?? pool[0];
    (t as SeedTx & { customerId?: string; customerName?: string }).customerId = c.id;
    (t as SeedTx & { customerName?: string }).customerName = c.name;
    if (t.status !== "completed") continue;
    c.totalSpent += t.total; // seed tidak memakai pajak, jadi total = omzet bersih
    c.visitCount += 1;
    if (!c.lastVisitAt || t.createdAt > c.lastVisitAt) c.lastVisitAt = t.createdAt;
    if (t.createdAt < c.createdAt) c.createdAt = t.createdAt;
  }
  for (const c of customers) {
    const first = txs.filter((t) => (t as { customerId?: string }).customerId === c.id).map((t) => t.createdAt).sort((a, b) => +a - +b)[0];
    c.createdAt = first ?? atDay(now, rxInt(1, 20), 10);
  }

  const invQty = (storeId: string, productId: string) => inventory.find((i) => i.store.id === storeId && i.product.id === productId)?.qty ?? 0;
  const movements: Record<string, unknown>[] = [];
  const move = (storeId: string, name: string, type: string, qtyChange: number, refId: string, note: string, at: Date, by: { uid: string; name: string }) => {
    const p = P(name);
    movements.push({ storeId, productId: p.id, productName: p.name, type, qtyChange, qtyAfter: Math.max(invQty(storeId, p.id), qtyChange), refId, note, byUid: by.uid, byName: by.name, createdAt: at });
  };

  // pesanan pembelian
  type PoSpec = { storeId: string; sup: (typeof SUPPLIERS)[number]; items: [string, number][]; status: "draft" | "ordered" | "received" | "cancelled"; daysAgo: number; note: string };
  const poSpecs: PoSpec[] = [
    { storeId: "store-bdg", sup: SUPPLIERS[0], items: [["Biji Kopi Arabika Gayo 250g", 24], ["Biji Kopi Robusta Temanggung 250g", 24]], status: "received", daysAgo: 12, note: "" },
    { storeId: "store-jks", sup: SUPPLIERS[1], items: [["Croissant Butter", 40], ["Pain au Chocolat", 30], ["Banana Bread", 30]], status: "received", daysAgo: 3, note: "Kirim sebelum jam 7 pagi" },
    { storeId: "store-bdg", sup: SUPPLIERS[1], items: [["Croissant Butter", 30], ["Donat Gula", 40]], status: "cancelled", daysAgo: 9, note: "" },
    { storeId: "store-sby", sup: SUPPLIERS[0], items: [["Biji Kopi Arabika Gayo 250g", 12]], status: "ordered", daysAgo: 1, note: "Bayar transfer setelah barang sampai" },
    { storeId: "store-jks", sup: SUPPLIERS[1], items: [["Croissant Butter", 40], ["Donat Gula", 50]], status: "draft", daysAgo: 0, note: "" },
  ];
  const purchaseOrders = poSpecs.map((spec, n) => {
    const store = storeOf(spec.storeId);
    const by = managerOf(spec.storeId);
    const createdAt = atDay(now, spec.daysAgo + (spec.status === "received" ? 2 : 0), 9);
    const id = `po-seed-${n + 1}`;
    const items = spec.items.map(([name, qty]) => ({ productId: P(name).id, name, sku: P(name).sku, qty, cost: P(name).cost }));
    const doc: Record<string, unknown> = {
      number: docNo("PO", store.code, createdAt, n), storeId: store.id, storeName: store.name, supplierId: spec.sup.id, supplierName: spec.sup.name,
      items, total: items.reduce((a, i) => a + i.qty * i.cost, 0), status: spec.status, note: spec.note,
      createdBy: by.uid, createdByName: by.name, createdAt,
    };
    if (spec.status !== "draft") doc.orderedAt = createdAt;
    if (spec.status === "cancelled") doc.cancelledAt = atDay(now, spec.daysAgo, 11);
    if (spec.status === "received") {
      const at = atDay(now, spec.daysAgo, 8);
      Object.assign(doc, { receivedAt: at, receivedBy: by.uid, receivedByName: by.name });
      for (const [name, qty] of spec.items) move(store.id, name, "restock", qty, id, `Terima ${doc.number} dari ${spec.sup.name}`, at, by);
    }
    return { id, doc };
  });

  // transfer antar cabang: satu sudah diterima, satu masih di jalan
  type TrfSpec = { from: string; to: string; items: [string, number][]; status: "sent" | "received"; daysAgo: number; note: string };
  const trfSpecs: TrfSpec[] = [
    { from: "store-jks", to: "store-bdg", items: [["Biji Kopi Arabika Gayo 250g", 6]], status: "received", daysAgo: 6, note: "Stok Bandung habis untuk pesanan reseller" },
    { from: "store-sby", to: "store-jks", items: [["Banana Bread", 8], ["Pain au Chocolat", 6]], status: "sent", daysAgo: 0, note: "Dibawa kurir instan" },
  ];
  const transfers = trfSpecs.map((spec, n) => {
    const from = storeOf(spec.from), to = storeOf(spec.to);
    const sender = managerOf(spec.from), receiver = managerOf(spec.to);
    const sentAt = atDay(now, spec.daysAgo, spec.daysAgo ? 10 : 8);
    const id = `trf-seed-${n + 1}`;
    const number = docNo("TRF", from.code, sentAt, n);
    const items = spec.items.map(([name, qty]) => ({ productId: P(name).id, name, sku: P(name).sku, qty }));
    const doc: Record<string, unknown> = {
      number, fromStoreId: from.id, fromStoreName: from.name, toStoreId: to.id, toStoreName: to.name, items,
      itemCount: items.reduce((a, i) => a + i.qty, 0), status: spec.status, note: spec.note,
      sentBy: sender.uid, sentByName: sender.name, sentAt,
    };
    for (const [name, qty] of spec.items) move(from.id, name, "transfer_out", -qty, id, `${number} ke ${to.name}`, sentAt, sender);
    if (spec.status === "received") {
      const at = new Date(sentAt.getTime() + 3 * 3_600_000);
      Object.assign(doc, { receivedAt: at, receivedBy: receiver.uid, receivedByName: receiver.name });
      for (const [name, qty] of spec.items) move(to.id, name, "transfer_in", qty, id, `${number} dari ${from.name}`, at, receiver);
    }
    return { id, doc };
  });

  // penawaran: beberapa status, satu sudah jadi transaksi (diambil dari transaksi seed yang nyata)
  const ownerLike = (storeId: string) => managerOf(storeId);
  type QSpec = { storeId: string; customerName: string; contact: string; items: [string, number, number][]; discount: number; status: Quotation["status"]; daysAgo: number; validIn: number; note: string };
  const qSpecs: QSpec[] = [
    { storeId: "store-jks", customerName: "PT Maju Jaya Abadi", contact: "purchasing@majujaya.example", items: [["Kopi Susu El Robusta", 40, 22000], ["Croissant Butter", 40, 22000]], discount: 0, status: "sent", daysAgo: 2, validIn: 12, note: "Untuk rapat bulanan, diantar ke lantai 8.\nPembayaran DP 50% saat konfirmasi." },
    { storeId: "store-bdg", customerName: "Komunitas Lari Braga", contact: "", items: [["Americano", 25, 20000], ["Banana Bread", 25, 20000]], discount: 25000, status: "draft", daysAgo: 0, validIn: 14, note: "Minggu pagi setelah fun run" },
    { storeId: "store-sby", customerName: "Kantor Notaris Wijaya", contact: "admin@notariswijaya.example", items: [["Cold Brew", 15, 26000], ["Pisang Goreng Keju", 10, 20000]], discount: 0, status: "accepted", daysAgo: 4, validIn: 6, note: "" },
    { storeId: "store-bdg", customerName: "Event Kampus Ganesha", contact: "", items: [["Kopi Susu Aren", 120, 21000]], discount: 0, status: "rejected", daysAgo: 15, validIn: -1, note: "" },
  ];
  const quotations = qSpecs.map((spec, n) => {
    const store = storeOf(spec.storeId);
    const by = ownerLike(spec.storeId);
    const createdAt = atDay(now, spec.daysAgo, 10);
    const items = spec.items.map(([name, qty, price]) => ({ productId: P(name).id, name, sku: P(name).sku, qty, price }));
    const subtotal = items.reduce((a, i) => a + i.qty * i.price, 0);
    const validUntil = jakartaKeys(new Date(now.getTime() + spec.validIn * 86_400_000)).dateKey;
    return { id: `quo-seed-${n + 1}`, doc: {
      number: docNo("QUO", store.code, createdAt, n), storeId: store.id, storeName: store.name, customerName: spec.customerName, customerContact: spec.contact,
      items, subtotal, discount: spec.discount, total: subtotal - spec.discount, validUntil, note: spec.note, status: spec.status,
      createdBy: by.uid, createdByName: by.name, createdAt,
    } as Record<string, unknown> };
  });
  // penawaran yang sudah dibayar: isi & harga = transaksi seed yang benar-benar ada
  const target = txs.find((t) => t.status === "completed" && t.storeId === "store-jks" && t.items.length >= 3 && t.createdAt < new Date(now.getTime() - 5 * 86_400_000) && !(t as { customerId?: string }).customerId);
  if (target) {
    const id = "quo-seed-paid";
    const createdAt = new Date(target.createdAt.getTime() - 2 * 86_400_000);
    (target as SeedTx & { quoteId?: string; customerName?: string }).quoteId = id;
    (target as SeedTx & { customerName?: string }).customerName = "Arisan Ibu-ibu Senopati";
    const by = ownerLike(target.storeId);
    quotations.push({ id, doc: {
      number: docNo("QUO", storeOf(target.storeId).code, createdAt, 9), storeId: target.storeId, storeName: target.storeName,
      customerName: "Arisan Ibu-ibu Senopati", customerContact: "",
      items: target.items.map((i) => ({ productId: i.productId, name: i.name, sku: i.sku, qty: i.qty, price: i.price })),
      subtotal: target.subtotal, discount: target.discount, total: target.total, validUntil: target.dateKey, note: "",
      status: "converted", txId: target.id, txNumber: target.number, convertedAt: target.createdAt,
      createdBy: by.uid, createdByName: by.name, createdAt,
    } });
  }

  return { customers, purchaseOrders, transfers, quotations, movements };
}

/** Cek: total belanja tiap pelanggan = jumlah transaksinya yang tidak dibatalkan. */
function verifyCustomers(txs: SeedTx[], customers: SeedCustomer[]) {
  const errors: string[] = [];
  for (const c of customers) {
    const mine = txs.filter((t) => (t as { customerId?: string }).customerId === c.id && t.status === "completed");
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

  // owner = akun Google asli. Kalau belum pernah login, akunnya dibuat duluan dengan email
  // terverifikasi; login Google pertama dengan email itu masuk ke akun yang sama.
  const ownerName = process.env.OWNER_NAME?.trim() || ownerEmail.split("@")[0];
  const owner = await auth.getUserByEmail(ownerEmail).catch(async (e) => {
    if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
    return auth.createUser({ email: ownerEmail, emailVerified: true, displayName: ownerName });
  });
  MEMBERS[0] = { ...MEMBERS[0], uid: owner.uid, name: ownerName, email: ownerEmail };
  return { db, auth, password };
}

async function main() {
  const live = DRY_RUN ? null : await connect();
  const txs = generateTransactions();
  const { daily, monthly } = buildSummaries(txs);
  const inventory = generateInventory();
  const recentMoves = generateRecentMovements(inventory, new Date());
  const extras = generateExtras(txs, inventory, new Date());
  const { errors, completedRevenue } = verify(txs, daily, monthly);
  errors.push(...verifyCustomers(txs, extras.customers));

  const writes =
    2 + MEMBERS.length + STORES.length + CATEGORIES.length + PRODUCTS.length +
    inventory.length * 2 + recentMoves.length + txs.length + daily.size + monthly.size +
    extras.customers.length + SUPPLIERS.length + extras.purchaseOrders.length + extras.transfers.length +
    extras.quotations.length + extras.movements.length;

  console.log(`Bisnis       : El Robusta (${BIZ_ID})`);
  console.log(`Periode      : ${DAYS} hari, sampai ${jakartaKeys().dateKey}`);
  console.log(`Transaksi    : ${txs.length} (${txs.filter((t) => t.status === "void").length} void)`);
  console.log(`Omzet bersih : ${rupiah(completedRevenue)}`);
  for (const s of STORES) {
    const rev = [...monthly.values()].filter((m) => m.scope === s.id).reduce((a, m) => a + m.revenue, 0);
    console.log(`  ${s.code}        : ${rupiah(rev)}`);
  }
  console.log(`Stok menipis : ${inventory.filter((i) => i.isLow).length} dari ${inventory.length}`);
  console.log(`Pelanggan    : ${extras.customers.length} (${txs.filter((t) => (t as { customerId?: string }).customerId).length} transaksi bernama)`);
  console.log(`Lainnya      : ${SUPPLIERS.length} supplier, ${extras.purchaseOrders.length} PO, ${extras.transfers.length} transfer, ${extras.quotations.length} penawaran`);
  console.log(`Perkiraan write: ${writes}${RESET ? " (+ penghapusan data lama)" : ""}`);

  if (errors.length) {
    console.error("\nCek konsistensi GAGAL:\n- " + errors.join("\n- "));
    process.exit(1);
  }
  console.log("Cek konsistensi: OK");

  if (DRY_RUN) {
    console.log("\n--dry-run: tidak ada yang ditulis.");
    return;
  }
  const { db, auth, password } = live!;
  const bizRef = db.doc(`pos_businesses/${BIZ_ID}`);

  // pengaturan usaha (nama di struk, pajak, rekening) milik owner: dibawa melewati reset
  const settingsRef = bizRef.collection("settings").doc("general");
  const savedSettings = (await settingsRef.get()).data();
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
  const openingStockAt = new Date(`${lastDays(DAYS)[0].dateKey}T06:00:00+07:00`);

  writer.set(bizRef, {
    name: "El Robusta",
    ownerId: MEMBERS[0].uid,
    currency: "IDR",
    timezone: "Asia/Jakarta",
    createdAt: ts(openingStockAt),
  });

  writer.set(settingsRef, savedSettings ?? { ...DEFAULT_SETTINGS, updatedAt: ts(now) });

  for (const m of MEMBERS) {
    writer.set(bizRef.collection("members").doc(m.uid), {
      name: m.name, email: m.email, role: m.role, storeIds: m.storeIds, active: true,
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
      price: p.price, cost: p.cost, unit: p.unit, active: true, updatedAt: ts(now),
    });
  }

  // stok saat ini + satu log "stok awal" per item
  for (const inv of inventory) {
    writer.set(bizRef.collection("inventory").doc(inventoryId(inv.store.id, inv.product.id)), {
      storeId: inv.store.id, productId: inv.product.id, productName: inv.product.name, sku: inv.product.sku,
      qty: inv.qty, minQty: inv.product.minQty, isLow: inv.isLow, updatedAt: ts(now),
    });
    writer.set(bizRef.collection("stockMovements").doc(), {
      storeId: inv.store.id, productId: inv.product.id, productName: inv.product.name,
      type: "restock", qtyChange: inv.qty, qtyAfter: inv.qty, note: "Stok awal (data demo)",
      byUid: MEMBERS[0].uid, byName: MEMBERS[0].name, createdAt: ts(openingStockAt),
    });
  }

  for (const m of recentMoves) {
    const { createdAt, ...rest } = m;
    writer.set(bizRef.collection("stockMovements").doc(), { ...rest, createdAt: ts(createdAt) });
  }

  for (const t of txs) {
    const { id, createdAt, voidedAt, ...rest } = t;
    const data: Record<string, unknown> = { ...rest, createdAt: ts(createdAt) };
    if (voidedAt) data.voidedAt = ts(voidedAt);
    for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k];
    writer.set(bizRef.collection("transactions").doc(id), data);
  }

  for (const c of extras.customers) {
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
  const tsFields = (d: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v instanceof Date ? ts(v) : v]));
  for (const { id, doc } of extras.purchaseOrders) writer.set(bizRef.collection("purchaseOrders").doc(id), tsFields(doc));
  for (const { id, doc } of extras.transfers) writer.set(bizRef.collection("transfers").doc(id), tsFields(doc));
  for (const { id, doc } of extras.quotations) writer.set(bizRef.collection("quotations").doc(id), tsFields(doc));
  for (const m of extras.movements) writer.set(bizRef.collection("stockMovements").doc(), tsFields(m));

  for (const [id, s] of daily) writer.set(bizRef.collection("dailySummaries").doc(id), { ...s, updatedAt: ts(now) });
  for (const [id, s] of monthly) writer.set(bizRef.collection("monthlySummaries").doc(id), { ...s, updatedAt: ts(now) });

  await writer.close();

  console.log(`\nSelesai: ${done} dokumen ditulis.`);
  console.log(`Owner: ${MEMBERS[0].name} <${MEMBERS[0].email}> (login Google)`);
  console.log(password ? "Akun manager/kasir contoh aktif (password dari DEMO_PASSWORD)." : "Akun manager/kasir contoh dinonaktifkan.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
