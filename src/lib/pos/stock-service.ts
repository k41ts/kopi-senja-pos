// Stock opname dan batas minimum. Restock memakai adjustStock() di pos-service.

import { type Firestore, collection, doc, runTransaction, serverTimestamp, updateDoc } from "firebase/firestore";
import { BIZ_COLLECTION, PosError, inventoryId } from "./pos-service";
import type { InventoryItem, MovementType } from "./types";

const bizRef = (db: Firestore, bizId: string) => doc(db, BIZ_COLLECTION, bizId);

/**
 * Stock opname: isi jumlah hasil hitung fisik, selisihnya dicatat sebagai "adjustment".
 * Dibaca dan ditulis dalam satu transaksi supaya penjualan yang terjadi di saat yang sama tidak hilang.
 */
export async function countStock(
  db: Firestore,
  p: { bizId: string; storeId: string; productId: string; actualQty: number; note: string; by: { uid: string; name: string } },
) {
  if (!Number.isInteger(p.actualQty) || p.actualQty < 0) throw new PosError("Jumlah hasil hitung harus angka 0 atau lebih.");
  if (!p.note.trim()) throw new PosError("Tulis alasan selisihnya.");
  const b = bizRef(db, p.bizId);
  const invRef = doc(b, "inventory", inventoryId(p.storeId, p.productId));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(invRef);
    if (!snap.exists()) throw new PosError("Produk ini belum punya stok di cabang ini.");
    const inv = snap.data() as InventoryItem;
    const delta = p.actualQty - inv.qty;
    if (delta === 0) return { delta };
    tx.update(invRef, { qty: p.actualQty, isLow: p.actualQty <= inv.minQty, updatedAt: serverTimestamp() });
    tx.set(doc(collection(b, "stockMovements")), {
      storeId: p.storeId,
      productId: p.productId,
      productName: inv.productName,
      type: "adjustment" satisfies MovementType,
      qtyChange: delta,
      qtyAfter: p.actualQty,
      note: `Stock opname: ${p.note.trim()}`,
      byUid: p.by.uid,
      byName: p.by.name,
      createdAt: serverTimestamp(),
    });
    return { delta };
  });
}

export async function setMinQty(db: Firestore, bizId: string, item: InventoryItem, minQty: number) {
  if (!Number.isInteger(minQty) || minQty < 0) throw new PosError("Batas minimum harus angka 0 atau lebih.");
  await updateDoc(doc(bizRef(db, bizId), "inventory", inventoryId(item.storeId, item.productId)), {
    minQty,
    isLow: item.qty <= minQty,
    updatedAt: serverTimestamp(),
  });
}

export const MOVEMENT_LABEL: Record<MovementType, string> = {
  sale: "Penjualan",
  void: "Pembatalan",
  restock: "Restock",
  adjustment: "Koreksi",
  transfer_in: "Transfer masuk",
  transfer_out: "Transfer keluar",
};
