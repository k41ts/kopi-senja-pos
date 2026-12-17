// Cabang: tambah, ubah, aktif-nonaktifkan.
// Kode cabang masuk ke nomor struk (BDG-20261217-0001), jadi unik dan tidak bisa diubah setelah dibuat.

import { type Firestore, collection, doc, getDoc, getDocs, query, serverTimestamp, updateDoc, where, writeBatch } from "firebase/firestore";
import { BIZ_COLLECTION, PosError, inventoryId } from "./pos-service";
import type { InventoryItem, Product, Store } from "./types";

export interface StoreInput {
  name: string;
  code: string;
  city: string;
  address: string;
}

const bizRef = (db: Firestore, bizId: string) => doc(db, BIZ_COLLECTION, bizId);

/** id dokumen dari kode. Tidak boleh berisi "_" karena id stok dan ringkasan dipisah dengan "_". */
export const storeIdFor = (code: string) => `store-${code.toLowerCase()}`;

export function validateStore(s: StoreInput, isNew: boolean): Partial<Record<keyof StoreInput, string>> {
  const e: Partial<Record<keyof StoreInput, string>> = {};
  if (!s.city.trim()) e.city = "Kota wajib diisi.";
  if (!s.name.trim()) e.name = "Nama cabang wajib diisi.";
  if (isNew && !/^[A-Z]{3}$/.test(s.code)) e.code = "Tepat 3 huruf besar, misal MLG.";
  if (!s.address.trim()) e.address = "Alamat wajib diisi, dicetak di struk.";
  return e;
}

export async function createStore(db: Firestore, bizId: string, input: StoreInput) {
  const b = bizRef(db, bizId);
  const id = storeIdFor(input.code);
  const [existing, sameCode, products, sample] = await Promise.all([
    getDoc(doc(b, "stores", id)),
    getDocs(query(collection(b, "stores"), where("code", "==", input.code))),
    getDocs(collection(b, "products")),
    getDocs(collection(b, "inventory")),
  ]);
  if (existing.exists() || !sameCode.empty) throw new PosError(`Kode ${input.code} sudah dipakai cabang lain.`);

  // batas minimum per produk disalin dari cabang lain supaya peringatan stok langsung masuk akal
  const minByProduct = new Map<string, number>();
  for (const d of sample.docs) {
    const inv = d.data() as InventoryItem;
    minByProduct.set(inv.productId, Math.max(minByProduct.get(inv.productId) ?? 0, inv.minQty));
  }

  const batch = writeBatch(db);
  batch.set(doc(b, "stores", id), {
    name: input.name.trim(),
    code: input.code,
    city: input.city.trim(),
    address: input.address.trim(),
    active: true,
    createdAt: serverTimestamp(),
  });
  // stok 0 untuk semua produk: kasir bisa langsung dipakai setelah restock pertama
  for (const p of products.docs) {
    const prod = p.data() as Product;
    const minQty = minByProduct.get(p.id) ?? 10;
    batch.set(doc(b, "inventory", inventoryId(id, p.id)), {
      storeId: id,
      productId: p.id,
      productName: prod.name,
      sku: prod.sku,
      qty: 0,
      minQty,
      isLow: true,
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
  return id;
}

export async function updateStore(db: Firestore, bizId: string, id: string, input: StoreInput) {
  await updateDoc(doc(bizRef(db, bizId), "stores", id), {
    name: input.name.trim(),
    city: input.city.trim(),
    address: input.address.trim(),
  } satisfies Partial<Store>);
}

export async function setStoreActive(db: Firestore, bizId: string, id: string, active: boolean) {
  const b = bizRef(db, bizId);
  if (!active) return updateDoc(doc(b, "stores", id), { active });
  // produk yang ditambahkan selama cabang tutup belum punya stok di sini: buatkan dengan stok 0
  const [products, inv] = await Promise.all([getDocs(collection(b, "products")), getDocs(query(collection(b, "inventory"), where("storeId", "==", id)))]);
  const have = new Set(inv.docs.map((d) => (d.data() as InventoryItem).productId));
  const batch = writeBatch(db);
  batch.update(doc(b, "stores", id), { active: true });
  for (const p of products.docs) {
    if (have.has(p.id)) continue;
    const prod = p.data() as Product;
    batch.set(doc(b, "inventory", inventoryId(id, p.id)), {
      storeId: id, productId: p.id, productName: prod.name, sku: prod.sku, qty: 0, minQty: 10, isLow: true, updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}
