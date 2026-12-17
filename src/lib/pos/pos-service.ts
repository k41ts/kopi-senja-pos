// Operasi tulis POS: checkout, void, dan penyesuaian stok.
// Semua pakai runTransaction supaya stok, transaksi, dan ringkasan selalu konsisten.
// Firebase JS SDK v10+ (modular).

import {
  type DocumentReference,
  type Firestore,
  collection,
  doc,
  increment,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import type {
  InventoryItem,
  MovementType,
  PaymentMethod,
  Product,
  SaleTransaction,
  Summary,
  TransactionItem,
} from "./types";

export const BIZ_COLLECTION = "pos_businesses";

export class PosError extends Error {}

// ---------- helper ----------

/** Kunci tanggal selalu pakai WIB, bukan jam device / UTC. */
export function jakartaKeys(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    monthKey: `${parts.year}-${parts.month}`,
    hourKey: parts.hour,
  };
}

export const inventoryId = (storeId: string, productId: string) => `${storeId}_${productId}`;
export const summaryId = (scope: string, key: string) => `${scope}_${key}`;

const bizRef = (db: Firestore, bizId: string) => doc(db, BIZ_COLLECTION, bizId);

function summaryRefs(db: Firestore, bizId: string, storeId: string, dateKey: string, monthKey: string) {
  const b = bizRef(db, bizId);
  return [
    { ref: doc(b, "dailySummaries", summaryId(storeId, dateKey)), scope: storeId, period: "day" as const, key: dateKey },
    { ref: doc(b, "dailySummaries", summaryId("ALL", dateKey)), scope: "ALL", period: "day" as const, key: dateKey },
    { ref: doc(b, "monthlySummaries", summaryId(storeId, monthKey)), scope: storeId, period: "month" as const, key: monthKey },
    { ref: doc(b, "monthlySummaries", summaryId("ALL", monthKey)), scope: "ALL", period: "month" as const, key: monthKey },
  ];
}

/** Delta untuk ringkasan. sign = 1 saat jual, -1 saat void. */
function summaryDelta(
  s: { scope: string; period: "day" | "month"; key: string },
  sale: Pick<SaleTransaction, "items" | "itemCount" | "total" | "totalCost" | "paymentMethod" | "hourKey">,
  sign: 1 | -1,
) {
  const products: Record<string, unknown> = {};
  for (const it of sale.items) {
    products[it.productId] = {
      name: it.name,
      qty: increment(sign * it.qty),
      revenue: increment(sign * it.subtotal),
    };
  }
  return {
    scope: s.scope,
    period: s.period,
    key: s.key,
    revenue: increment(sign * sale.total),
    cost: increment(sign * sale.totalCost),
    grossProfit: increment(sign * (sale.total - sale.totalCost)),
    itemsSold: increment(sign * sale.itemCount),
    byPayment: { [sale.paymentMethod]: increment(sign * sale.total) },
    ...(s.period === "day" ? { byHour: { [sale.hourKey]: increment(sign * sale.total) } } : {}),
    products,
    ...(sign > 0 ? { txCount: increment(1) } : { voidCount: increment(1) }),
    updatedAt: serverTimestamp(),
  };
}

// ---------- checkout ----------

export interface CheckoutInput {
  bizId: string;
  store: { id: string; name: string; code: string };
  cashier: { uid: string; name: string };
  shiftId?: string;
  lines: { productId: string; qty: number }[];
  discount?: number;
  paymentMethod: PaymentMethod;
  cashReceived?: number;
}

export async function checkout(db: Firestore, input: CheckoutInput) {
  // gabungkan baris produk yang sama
  const qtyByProduct = new Map<string, number>();
  for (const l of input.lines) {
    if (!Number.isInteger(l.qty) || l.qty <= 0) throw new PosError("Jumlah barang tidak valid");
    qtyByProduct.set(l.productId, (qtyByProduct.get(l.productId) ?? 0) + l.qty);
  }
  if (qtyByProduct.size === 0) throw new PosError("Keranjang kosong");

  const { dateKey, monthKey, hourKey } = jakartaKeys();
  const b = bizRef(db, input.bizId);
  const storeId = input.store.id;
  const productIds = [...qtyByProduct.keys()];
  const sums = summaryRefs(db, input.bizId, storeId, dateKey, monthKey);
  const txRef = doc(collection(b, "transactions"));

  return runTransaction(db, async (tx) => {
    // 1) BACA semua dulu (aturan Firestore: read sebelum write)
    const productSnaps = await Promise.all(productIds.map((id) => tx.get(doc(b, "products", id))));
    const invRefs = productIds.map((id) => doc(b, "inventory", inventoryId(storeId, id)));
    const invSnaps = await Promise.all(invRefs.map((r) => tx.get(r)));
    const storeDaySnap = await tx.get(sums[0].ref);

    // 2) hitung
    const items: TransactionItem[] = [];
    const stockUpdates: { ref: DocumentReference; inv: InventoryItem; qtyAfter: number; item: TransactionItem }[] = [];

    productSnaps.forEach((ps, i) => {
      if (!ps.exists()) throw new PosError(`Produk ${productIds[i]} tidak ditemukan`);
      const p = ps.data() as Product;
      if (!p.active) throw new PosError(`${p.name} sudah tidak dijual`);

      const inv = invSnaps[i].data() as InventoryItem | undefined;
      const qty = qtyByProduct.get(ps.id)!;
      if (!inv || inv.qty < qty) throw new PosError(`Stok ${p.name} tidak cukup (sisa ${inv?.qty ?? 0})`);

      const item: TransactionItem = {
        productId: ps.id,
        name: p.name,
        sku: p.sku,
        qty,
        price: p.price,
        cost: p.cost,
        subtotal: p.price * qty,
      };
      items.push(item);
      stockUpdates.push({ ref: invRefs[i], inv, qtyAfter: inv.qty - qty, item });
    });

    const subtotal = items.reduce((a, it) => a + it.subtotal, 0);
    const discount = Math.min(Math.max(Math.round(input.discount ?? 0), 0), subtotal);
    const total = subtotal - discount;
    const totalCost = items.reduce((a, it) => a + it.cost * it.qty, 0);
    const itemCount = items.reduce((a, it) => a + it.qty, 0);

    let change: number | undefined;
    if (input.paymentMethod === "cash") {
      const received = input.cashReceived ?? 0;
      if (received < total) throw new PosError("Uang yang diterima kurang");
      change = received - total;
    }

    // nomor struk urut per cabang per hari, dari txCount ringkasan harian
    const seq = ((storeDaySnap.data() as Summary | undefined)?.txCount ?? 0) + 1;
    const number = `${input.store.code}-${dateKey.replaceAll("-", "")}-${String(seq).padStart(4, "0")}`;

    const sale = {
      number,
      storeId,
      storeName: input.store.name,
      ...(input.shiftId ? { shiftId: input.shiftId } : {}),
      cashierId: input.cashier.uid,
      cashierName: input.cashier.name,
      items,
      itemCount,
      subtotal,
      discount,
      total,
      totalCost,
      paymentMethod: input.paymentMethod,
      ...(input.paymentMethod === "cash" ? { cashReceived: input.cashReceived, change } : {}),
      status: "completed" as const,
      dateKey,
      monthKey,
      hourKey,
      createdAt: serverTimestamp(),
    };

    // 3) TULIS
    tx.set(txRef, sale);

    for (const u of stockUpdates) {
      tx.update(u.ref, { qty: u.qtyAfter, isLow: u.qtyAfter <= u.inv.minQty, updatedAt: serverTimestamp() });
      tx.set(doc(collection(b, "stockMovements")), {
        storeId,
        productId: u.item.productId,
        productName: u.item.name,
        type: "sale" satisfies MovementType,
        qtyChange: -u.item.qty,
        qtyAfter: u.qtyAfter,
        refId: txRef.id,
        byUid: input.cashier.uid,
        byName: input.cashier.name,
        createdAt: serverTimestamp(),
      });
    }

    for (const s of sums) tx.set(s.ref, summaryDelta(s, sale, 1), { merge: true });

    return { id: txRef.id, number, total, change };
  });
}

// ---------- void ----------

export async function voidTransaction(
  db: Firestore,
  bizId: string,
  txId: string,
  by: { uid: string; name: string },
  reason: string,
) {
  if (!reason.trim()) throw new PosError("Alasan void wajib diisi");
  const b = bizRef(db, bizId);
  const txRef = doc(b, "transactions", txId);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(txRef);
    if (!snap.exists()) throw new PosError("Transaksi tidak ditemukan");
    const sale = snap.data() as SaleTransaction;
    if (sale.status === "void") throw new PosError("Transaksi sudah di-void");

    const invRefs = sale.items.map((it) => doc(b, "inventory", inventoryId(sale.storeId, it.productId)));
    const invSnaps = await Promise.all(invRefs.map((r) => tx.get(r)));

    tx.update(txRef, { status: "void", voidedAt: serverTimestamp(), voidedBy: by.uid, voidedByName: by.name, voidReason: reason.trim() });

    sale.items.forEach((it, i) => {
      const inv = invSnaps[i].data() as InventoryItem | undefined;
      if (!inv) return; // produk sudah dihapus dari cabang ini, lewati
      const qtyAfter = inv.qty + it.qty;
      tx.update(invRefs[i], { qty: qtyAfter, isLow: qtyAfter <= inv.minQty, updatedAt: serverTimestamp() });
      tx.set(doc(collection(b, "stockMovements")), {
        storeId: sale.storeId,
        productId: it.productId,
        productName: it.name,
        type: "void" satisfies MovementType,
        qtyChange: it.qty,
        qtyAfter,
        refId: txId,
        note: reason,
        byUid: by.uid,
        byName: by.name,
        createdAt: serverTimestamp(),
      });
    });

    // kurangi ringkasan di tanggal transaksi ASLI, bukan tanggal void
    for (const s of summaryRefs(db, bizId, sale.storeId, sale.dateKey, sale.monthKey)) {
      tx.set(s.ref, summaryDelta(s, sale, -1), { merge: true });
    }
  });
}

// ---------- restock / stock opname ----------

export async function adjustStock(
  db: Firestore,
  params: {
    bizId: string;
    storeId: string;
    productId: string;
    qtyChange: number; // + masuk, - keluar
    type: Extract<MovementType, "restock" | "adjustment">;
    by: { uid: string; name: string };
    note?: string;
    minQty?: number; // dipakai saat inventory cabang belum ada
  },
) {
  const b = bizRef(db, params.bizId);
  const invRef = doc(b, "inventory", inventoryId(params.storeId, params.productId));
  const productRef = doc(b, "products", params.productId);

  return runTransaction(db, async (tx) => {
    const [invSnap, productSnap] = await Promise.all([tx.get(invRef), tx.get(productRef)]);
    if (!productSnap.exists()) throw new PosError("Produk tidak ditemukan");
    const p = productSnap.data() as Product;
    const inv = invSnap.data() as InventoryItem | undefined;

    const minQty = inv?.minQty ?? params.minQty ?? 0;
    const qtyAfter = (inv?.qty ?? 0) + params.qtyChange;
    if (qtyAfter < 0) throw new PosError("Stok tidak boleh minus");

    tx.set(
      invRef,
      {
        storeId: params.storeId,
        productId: params.productId,
        productName: p.name,
        sku: p.sku,
        qty: qtyAfter,
        minQty,
        isLow: qtyAfter <= minQty,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    tx.set(doc(collection(b, "stockMovements")), {
      storeId: params.storeId,
      productId: params.productId,
      productName: p.name,
      type: params.type,
      qtyChange: params.qtyChange,
      qtyAfter,
      ...(params.note ? { note: params.note } : {}),
      byUid: params.by.uid,
      byName: params.by.name,
      createdAt: serverTimestamp(),
    });
    return { qtyAfter };
  });
}
