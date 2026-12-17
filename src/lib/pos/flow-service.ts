// Barang masuk & pindah: pesanan pembelian (PO), transfer antar cabang, dan penawaran harga.
// Semua perubahan stok lewat runTransaction dan meninggalkan jejak di stockMovements.
import {
  type DocumentReference,
  type Firestore,
  addDoc,
  collection,
  deleteField,
  doc,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { docNumber } from "./charges";
import { BIZ_COLLECTION, PosError, inventoryId, jakartaKeys } from "./pos-service";
import type { InventoryItem, Product, PurchaseItem, PurchaseOrder, QuoteItem, Quotation, Transfer, TransferItem } from "./types";

const bizRef = (db: Firestore, bizId: string) => doc(db, BIZ_COLLECTION, bizId);
type By = { uid: string; name: string };
type StoreRef = { id: string; name: string; code: string };

function cleanItems<T extends { productId: string; qty: number }>(items: T[]): T[] {
  const out = items.filter((i) => i.qty > 0);
  if (!out.length) throw new PosError("Tambahkan minimal satu produk.");
  if (out.some((i) => !Number.isInteger(i.qty))) throw new PosError("Jumlah harus bilangan bulat.");
  if (new Set(out.map((i) => i.productId)).size !== out.length) throw new PosError("Ada produk yang tercantum dua kali.");
  return out;
}

/** Tambah/kurangi stok satu produk di satu cabang + catat pergerakannya. Panggil setelah semua tx.get. */
function moveStock(
  tx: Parameters<Parameters<typeof runTransaction>[1]>[0],
  b: DocumentReference,
  p: { storeId: string; productId: string; name: string; sku: string; inv: InventoryItem | undefined; change: number; type: string; refId: string; note: string; by: By },
) {
  const before = p.inv?.qty ?? 0;
  const qtyAfter = before + p.change;
  if (qtyAfter < 0) throw new PosError(`Stok ${p.name} tidak cukup (sisa ${before})`);
  const minQty = p.inv?.minQty ?? 10;
  tx.set(
    doc(b, "inventory", inventoryId(p.storeId, p.productId)),
    { storeId: p.storeId, productId: p.productId, productName: p.name, sku: p.sku, qty: qtyAfter, minQty, isLow: qtyAfter <= minQty, updatedAt: serverTimestamp() },
    { merge: true },
  );
  tx.set(doc(collection(b, "stockMovements")), {
    storeId: p.storeId,
    productId: p.productId,
    productName: p.name,
    type: p.type,
    qtyChange: p.change,
    qtyAfter,
    refId: p.refId,
    note: p.note,
    byUid: p.by.uid,
    byName: p.by.name,
    createdAt: serverTimestamp(),
  });
}

// ---------- pesanan pembelian ----------

export interface PurchaseInput {
  store: StoreRef;
  supplier: { id: string; name: string };
  items: PurchaseItem[];
  note: string;
}

export async function savePurchase(db: Firestore, bizId: string, input: PurchaseInput, by: By, opts: { id?: string; order: boolean }) {
  if (!input.supplier.id) throw new PosError("Pilih supplier.");
  const items = cleanItems(input.items);
  if (items.some((i) => !Number.isInteger(i.cost) || i.cost < 0)) throw new PosError("Harga beli tidak valid.");
  const data = {
    storeId: input.store.id,
    storeName: input.store.name,
    supplierId: input.supplier.id,
    supplierName: input.supplier.name,
    items,
    total: items.reduce((a, i) => a + i.qty * i.cost, 0),
    note: input.note.trim(),
    status: opts.order ? "ordered" : "draft",
    ...(opts.order ? { orderedAt: serverTimestamp() } : {}),
  };
  const b = bizRef(db, bizId);
  if (opts.id) {
    await updateDoc(doc(b, "purchaseOrders", opts.id), data);
    return opts.id;
  }
  const ref = await addDoc(collection(b, "purchaseOrders"), {
    ...data,
    number: docNumber("PO", input.store.code, jakartaKeys().dateKey),
    createdBy: by.uid,
    createdByName: by.name,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function cancelPurchase(db: Firestore, bizId: string, id: string) {
  await updateDoc(doc(bizRef(db, bizId), "purchaseOrders", id), { status: "cancelled", cancelledAt: serverTimestamp() });
}

/** Terima barang: stok cabang bertambah. updateCost (khusus owner) menyalin harga beli ke HPP produk. */
export async function receivePurchase(db: Firestore, bizId: string, id: string, by: By, updateCost: boolean) {
  const b = bizRef(db, bizId);
  const poRef = doc(b, "purchaseOrders", id);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(poRef);
    if (!snap.exists()) throw new PosError("Pesanan pembelian tidak ditemukan");
    const po = snap.data() as PurchaseOrder;
    if (po.status !== "ordered") throw new PosError(po.status === "received" ? "Barang sudah diterima" : "Pesan dulu sebelum menerima barang");
    const invs = await Promise.all(po.items.map((i) => tx.get(doc(b, "inventory", inventoryId(po.storeId, i.productId)))));
    const products = updateCost ? await Promise.all(po.items.map((i) => tx.get(doc(b, "products", i.productId)))) : [];

    po.items.forEach((i, k) => {
      moveStock(tx, b, {
        storeId: po.storeId, productId: i.productId, name: i.name, sku: i.sku, inv: invs[k].data() as InventoryItem | undefined,
        change: i.qty, type: "restock", refId: id, note: `Terima ${po.number} dari ${po.supplierName}`, by,
      });
      if (updateCost && products[k]?.exists() && (products[k].data() as Product).cost !== i.cost) {
        tx.update(products[k].ref, { cost: i.cost, updatedAt: serverTimestamp() });
      }
    });
    tx.update(poRef, { status: "received", receivedAt: serverTimestamp(), receivedBy: by.uid, receivedByName: by.name });
  });
}

// ---------- transfer antar cabang ----------

export async function sendTransfer(db: Firestore, bizId: string, p: { from: StoreRef; to: StoreRef; items: TransferItem[]; note: string }, by: By) {
  if (p.from.id === p.to.id) throw new PosError("Cabang asal dan tujuan harus berbeda.");
  const items = cleanItems(p.items);
  const b = bizRef(db, bizId);
  const ref = doc(collection(b, "transfers"));
  const number = docNumber("TRF", p.from.code, jakartaKeys().dateKey);
  await runTransaction(db, async (tx) => {
    const invs = await Promise.all(items.map((i) => tx.get(doc(b, "inventory", inventoryId(p.from.id, i.productId)))));
    items.forEach((i, k) =>
      moveStock(tx, b, {
        storeId: p.from.id, productId: i.productId, name: i.name, sku: i.sku, inv: invs[k].data() as InventoryItem | undefined,
        change: -i.qty, type: "transfer_out", refId: ref.id, note: `${number} ke ${p.to.name}`, by,
      }),
    );
    tx.set(ref, {
      number,
      fromStoreId: p.from.id,
      fromStoreName: p.from.name,
      toStoreId: p.to.id,
      toStoreName: p.to.name,
      items,
      itemCount: items.reduce((a, i) => a + i.qty, 0),
      status: "sent",
      note: p.note.trim(),
      sentBy: by.uid,
      sentByName: by.name,
      sentAt: serverTimestamp(),
    });
  });
  return { id: ref.id, number };
}

/** Cabang tujuan menerima: stok tujuan bertambah. receive=false membatalkan (stok kembali ke asal). */
export async function settleTransfer(db: Firestore, bizId: string, id: string, by: By, receive: boolean) {
  const b = bizRef(db, bizId);
  const tRef = doc(b, "transfers", id);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(tRef);
    if (!snap.exists()) throw new PosError("Transfer tidak ditemukan");
    const t = snap.data() as Transfer;
    if (t.status !== "sent") throw new PosError(t.status === "received" ? "Transfer sudah diterima" : "Transfer sudah dibatalkan");
    const storeId = receive ? t.toStoreId : t.fromStoreId;
    const invs = await Promise.all(t.items.map((i) => tx.get(doc(b, "inventory", inventoryId(storeId, i.productId)))));
    t.items.forEach((i, k) =>
      moveStock(tx, b, {
        storeId, productId: i.productId, name: i.name, sku: i.sku, inv: invs[k].data() as InventoryItem | undefined,
        change: i.qty, type: "transfer_in", refId: id,
        note: receive ? `${t.number} dari ${t.fromStoreName}` : `${t.number} dibatalkan, stok kembali`, by,
      }),
    );
    tx.update(
      tRef,
      receive
        ? { status: "received", receivedBy: by.uid, receivedByName: by.name, receivedAt: serverTimestamp() }
        : { status: "cancelled", cancelledAt: serverTimestamp() },
    );
  });
}

// ---------- penawaran harga ----------

export interface QuoteInput {
  store: StoreRef;
  customerId?: string;
  customerName: string;
  customerContact: string;
  items: QuoteItem[];
  discount: number;
  validUntil: string;
  note: string;
}

export function quoteTotals(items: QuoteItem[], discountInput: number) {
  const subtotal = items.reduce((a, i) => a + i.qty * i.price, 0);
  const discount = Math.min(Math.max(Math.round(discountInput || 0), 0), subtotal);
  return { subtotal, discount, total: subtotal - discount };
}

export async function saveQuote(db: Firestore, bizId: string, input: QuoteInput, by: By, id?: string) {
  if (!input.customerName.trim()) throw new PosError("Isi nama pelanggan atau perusahaan.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.validUntil)) throw new PosError("Isi tanggal berlaku.");
  const items = cleanItems(input.items);
  if (items.some((i) => !Number.isInteger(i.price) || i.price < 0)) throw new PosError("Harga tidak valid.");
  const t = quoteTotals(items, input.discount);
  const data = {
    storeId: input.store.id,
    storeName: input.store.name,
    ...(input.customerId ? { customerId: input.customerId } : {}),
    customerName: input.customerName.trim(),
    customerContact: input.customerContact.trim(),
    items,
    ...t,
    validUntil: input.validUntil,
    note: input.note.trim(),
  };
  const b = bizRef(db, bizId);
  if (id) {
    // nama diganti ke orang lain: lepas tautan ke pelanggan lama supaya belanjanya tidak tercatat ke sana
    await updateDoc(doc(b, "quotations", id), { ...data, ...(input.customerId ? {} : { customerId: deleteField() }) });
    return id;
  }
  const ref = await addDoc(collection(b, "quotations"), {
    ...data,
    status: "draft",
    number: docNumber("QUO", input.store.code, jakartaKeys().dateKey),
    createdBy: by.uid,
    createdByName: by.name,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function setQuoteStatus(db: Firestore, bizId: string, id: string, status: Extract<Quotation["status"], "sent" | "accepted" | "rejected" | "draft">) {
  await updateDoc(doc(bizRef(db, bizId), "quotations", id), { status });
}
