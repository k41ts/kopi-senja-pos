// Tulis katalog: tambah produk, ubah harga/nama, aktif-nonaktifkan.
// Harga & HPP di produk hanya dipakai transaksi BERIKUTNYA: setiap transaksi sudah
// menyimpan salinan harga dan HPP saat dijual, jadi laporan lama tidak ikut berubah.

import {
  type Firestore,
  collection,
  deleteField,
  doc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from "firebase/firestore";
import { BIZ_COLLECTION, PosError, inventoryId } from "./pos-service";
import type { MovementType, Product } from "./types";

export interface ProductInput {
  name: string;
  sku: string;
  barcode: string;
  categoryId: string;
  categoryName: string;
  unit: string;
  price: number;
  cost: number;
}

const bizRef = (db: Firestore, bizId: string) => doc(db, BIZ_COLLECTION, bizId);

export function validateProduct(p: ProductInput): Partial<Record<keyof ProductInput, string>> {
  const e: Partial<Record<keyof ProductInput, string>> = {};
  if (!p.name.trim()) e.name = "Nama produk wajib diisi.";
  if (!/^[A-Z0-9-]{3,20}$/.test(p.sku)) e.sku = "3–20 karakter: huruf besar, angka, atau tanda minus.";
  if (p.barcode && !/^\d{8,14}$/.test(p.barcode)) e.barcode = "Barcode berisi 8–14 angka.";
  if (!p.categoryId) e.categoryId = "Pilih kategori.";
  if (!(p.price > 0)) e.price = "Harga jual harus lebih dari 0.";
  if (p.cost < 0) e.cost = "HPP tidak boleh minus.";
  return e;
}

/** SKU harus unik di seluruh bisnis (dipakai pemindai barcode dan laporan). */
async function assertSkuFree(db: Firestore, bizId: string, sku: string, exceptId?: string) {
  const snap = await getDocs(query(collection(bizRef(db, bizId), "products"), where("sku", "==", sku)));
  if (snap.docs.some((d) => d.id !== exceptId)) throw new PosError(`SKU ${sku} sudah dipakai produk lain.`);
}

const clean = (p: ProductInput) => ({
  name: p.name.trim(),
  sku: p.sku,
  ...(p.barcode ? { barcode: p.barcode } : {}),
  categoryId: p.categoryId,
  categoryName: p.categoryName,
  unit: p.unit,
  price: Math.round(p.price),
  cost: Math.round(p.cost),
});

/**
 * Produk baru + dokumen stok di setiap cabang (qty awal boleh 0), dalam satu batch.
 * Stok awal yang diisi dicatat sebagai pergerakan "restock" supaya jejak audit lengkap.
 */
export async function createProduct(
  db: Firestore,
  bizId: string,
  input: ProductInput,
  stock: { storeIds: string[]; minQty: number; initialQty: Record<string, number> },
  by: { uid: string; name: string },
) {
  await assertSkuFree(db, bizId, input.sku);
  const b = bizRef(db, bizId);
  const productRef = doc(collection(b, "products"));
  const batch = writeBatch(db);
  const data = clean(input);
  batch.set(productRef, { ...data, active: true, updatedAt: serverTimestamp() });

  for (const storeId of stock.storeIds) {
    const qty = Math.max(0, Math.round(stock.initialQty[storeId] ?? 0));
    batch.set(doc(b, "inventory", inventoryId(storeId, productRef.id)), {
      storeId,
      productId: productRef.id,
      productName: data.name,
      sku: data.sku,
      qty,
      minQty: stock.minQty,
      isLow: qty <= stock.minQty,
      updatedAt: serverTimestamp(),
    });
    if (qty > 0) {
      batch.set(doc(collection(b, "stockMovements")), {
        storeId,
        productId: productRef.id,
        productName: data.name,
        type: "restock" satisfies MovementType,
        qtyChange: qty,
        qtyAfter: qty,
        note: "Stok awal produk baru",
        byUid: by.uid,
        byName: by.name,
        createdAt: serverTimestamp(),
      });
    }
  }
  await batch.commit();
  return productRef.id;
}

/** Ubah produk. Kalau nama/SKU berubah, salinannya di dokumen stok tiap cabang ikut diperbarui. */
export async function updateProduct(db: Firestore, bizId: string, id: string, prev: Product, input: ProductInput) {
  if (input.sku !== prev.sku) await assertSkuFree(db, bizId, input.sku, id);
  const b = bizRef(db, bizId);
  const data = clean(input);
  const batch = writeBatch(db);
  batch.update(doc(b, "products", id), {
    ...data,
    ...(input.barcode ? {} : { barcode: deleteField() }),
    updatedAt: serverTimestamp(),
  });
  if (data.name !== prev.name || data.sku !== prev.sku) {
    const inv = await getDocs(query(collection(b, "inventory"), where("productId", "==", id)));
    for (const d of inv.docs) batch.update(d.ref, { productName: data.name, sku: data.sku, updatedAt: serverTimestamp() });
  }
  await batch.commit();
}

/** Nonaktif = hilang dari layar kasir. Riwayat penjualan dan stok tetap tersimpan. */
export async function setProductActive(db: Firestore, bizId: string, id: string, active: boolean) {
  const batch = writeBatch(db);
  batch.update(doc(bizRef(db, bizId), "products", id), { active, updatedAt: serverTimestamp() });
  await batch.commit();
}

/** SKU berikutnya di kategori: ikuti awalan yang sudah dipakai (KOP-012 → KOP-013). */
export function suggestSku(categoryId: string, categoryName: string, products: { sku: string; categoryId: string }[]) {
  const inCat = products.filter((p) => p.categoryId === categoryId).map((p) => p.sku.match(/^([A-Z]+)-(\d+)$/)).filter(Boolean);
  const prefix = inCat[0]?.[1] ?? (categoryName.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "PRD");
  const allNums = products.map((p) => p.sku.match(/-(\d+)$/)?.[1]).filter(Boolean).map(Number);
  const next = (allNums.length ? Math.max(...allNums) : 0) + 1;
  return `${prefix}-${String(next).padStart(3, "0")}`;
}
