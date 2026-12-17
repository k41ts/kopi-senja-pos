// Tipe data Firestore untuk Multi-store POS.
// Semua nominal uang disimpan sebagai INTEGER Rupiah (jangan float).

import type { Timestamp } from "firebase/firestore";

export type Role = "owner" | "manager" | "cashier";
export type PaymentMethod = "cash" | "qris" | "debit" | "transfer";
export type MovementType =
  | "sale"
  | "void"
  | "restock"
  | "adjustment"
  | "transfer_in"
  | "transfer_out";

// pos_businesses/{bizId}
export interface Business {
  name: string;
  ownerId: string;
  currency: "IDR";
  timezone: "Asia/Jakarta";
  createdAt: Timestamp;
}

// pos_businesses/{bizId}/members/{uid}   (doc id = Firebase Auth uid)
export interface Member {
  name: string;
  email: string;
  role: Role;
  storeIds: string[]; // owner boleh kosong (akses semua cabang)
  active: boolean;
}

// pos_businesses/{bizId}/stores/{storeId}
// storeId pakai auto-id Firestore. JANGAN ada underscore "_" (dipakai sebagai pemisah id).
// pos_businesses/{bizId}/invites/{email huruf kecil}
// Owner mengundang lewat email; saat orang itu mendaftar dengan email yang sama,
// aplikasi membuat dokumen member-nya sendiri dari undangan ini (dicek ketat di rules).
export interface Invite {
  email: string;
  name: string;
  role: "manager" | "cashier";
  storeIds: string[];
  invitedBy: string;
  invitedByName: string;
  createdAt: Timestamp;
}

export interface Store {
  name: string; // "El Robusta - Bandung"
  code: string; // "BDG" -> dipakai di nomor struk
  city: string;
  address: string;
  active: boolean;
  createdAt: Timestamp;
}

// pos_businesses/{bizId}/categories/{categoryId}
export interface Category {
  name: string;
  sortOrder: number;
}

// pos_businesses/{bizId}/products/{productId}
// Katalog & harga sama untuk semua cabang. Stok per cabang ada di `inventory`.
export interface Product {
  name: string;
  sku: string;
  barcode?: string;
  categoryId: string;
  categoryName: string; // duplikat supaya list produk nggak perlu "join"
  price: number; // harga jual
  cost: number; // HPP / modal per unit
  unit: string; // "pcs", "cup", "kg"
  imageUrl?: string; // Cloudinary
  active: boolean;
  updatedAt: Timestamp;
}

// pos_businesses/{bizId}/inventory/{storeId_productId}
export interface InventoryItem {
  storeId: string;
  productId: string;
  productName: string;
  sku: string;
  qty: number;
  minQty: number;
  isLow: boolean; // qty <= minQty. Disimpan karena Firestore nggak bisa bandingin 2 field
  updatedAt: Timestamp;
}

// pos_businesses/{bizId}/stockMovements/{autoId}   (append-only, buat audit)
export interface StockMovement {
  storeId: string;
  productId: string;
  productName: string;
  type: MovementType;
  qtyChange: number; // negatif = keluar
  qtyAfter: number;
  refId?: string; // id transaksi / transfer
  note?: string;
  byUid: string;
  byName: string;
  createdAt: Timestamp;
}

export interface TransactionItem {
  productId: string;
  name: string;
  sku: string;
  qty: number;
  price: number;
  cost: number;
  subtotal: number; // qty * price
}

// pos_businesses/{bizId}/transactions/{autoId}
export interface SaleTransaction {
  number: string; // "BDG-20261217-0042"
  storeId: string;
  storeName: string;
  shiftId?: string;
  cashierId: string;
  cashierName: string;
  items: TransactionItem[]; // disimpan di dalam dokumen, bukan subcollection
  itemCount: number;
  subtotal: number;
  discount: number;
  // Pajak & service charge (transaksi lama tidak punya field ini: anggap 0).
  // Omzet bersih = total - tax - service = subtotal - discount.
  service?: number;
  serviceRate?: number; // persen, salinan pengaturan saat transaksi
  tax?: number;
  taxRate?: number;
  taxName?: string;
  total: number; // yang dibayar pelanggan: subtotal - discount + service + tax
  totalCost: number;
  customerId?: string;
  customerName?: string;
  quoteId?: string; // dibuat dari penawaran ini
  paymentMethod: PaymentMethod;
  cashReceived?: number;
  change?: number;
  status: "completed" | "void";
  dateKey: string; // "2026-12-17" (WIB)
  monthKey: string; // "2026-12"
  hourKey: string; // "14"
  createdAt: Timestamp;
  voidedAt?: Timestamp;
  voidedBy?: string;
  voidedByName?: string;
  voidReason?: string;
}

// pos_businesses/{bizId}/shifts/{autoId}
export interface Shift {
  storeId: string;
  cashierId: string;
  cashierName: string;
  status: "open" | "closed";
  openingCash: number;
  closingCash?: number; // uang fisik saat tutup
  expectedCash?: number; // openingCash + penjualan cash
  openedAt: Timestamp;
  closedAt?: Timestamp;
}

export interface ProductStat {
  name: string;
  qty: number;
  revenue: number; // sebelum diskon transaksi
}

// pos_businesses/{bizId}/dailySummaries/{scope_YYYY-MM-DD}
// pos_businesses/{bizId}/monthlySummaries/{scope_YYYY-MM}
// scope = storeId, atau "ALL" untuk gabungan semua cabang.
export interface Summary {
  scope: string;
  period: "day" | "month";
  key: string; // "2026-12-17" atau "2026-12"
  revenue: number;
  cost: number;
  grossProfit: number;
  txCount: number; // TIDAK pernah dikurangi (dipakai buat nomor struk)
  voidCount: number; // transaksi bersih = txCount - voidCount
  tax?: number; // pajak yang dipungut (tidak termasuk revenue)
  service?: number; // service charge (tidak termasuk revenue)
  itemsSold: number;
  byPayment: Partial<Record<PaymentMethod, number>>;
  byHour?: Record<string, number>; // hanya di dailySummaries
  products: Record<string, ProductStat>; // key = productId
  updatedAt: Timestamp;
}

// pos_businesses/{bizId}/settings/general   (hanya owner yang boleh mengubah)
export interface BankAccount {
  bank: string;
  number: string;
  holder: string;
}
export interface Settings {
  businessName: string;
  phone: string;
  npwp: string;
  taxEnabled: boolean;
  taxName: string; // "PB1" atau "PPN"
  taxRate: number; // persen, dari (subtotal - diskon + service)
  serviceRate: number; // persen, 0 = tidak ada service charge
  receiptFooter: string;
  banks: BankAccount[]; // dicetak di struk & penawaran
  updatedAt?: Timestamp;
}

// pos_businesses/{bizId}/customers/{autoId}   (dipakai bersama semua cabang)
export interface Customer {
  name: string;
  phone: string; // hanya angka, "0812..."
  email: string;
  note: string;
  totalSpent: number; // omzet bersih dari transaksi yang tidak dibatalkan
  visitCount: number;
  lastVisitAt?: Timestamp;
  lastTxId?: string; // transaksi terakhir yang mengubah angka di atas (dicek rules)
  createdAt: Timestamp;
}

// pos_businesses/{bizId}/suppliers/{autoId}
export interface Supplier {
  name: string;
  contact: string; // nama orang yang dihubungi
  phone: string;
  email: string;
  address: string;
  note: string;
  active: boolean;
  createdAt: Timestamp;
}

export interface PurchaseItem {
  productId: string;
  name: string;
  sku: string;
  qty: number;
  cost: number; // harga beli per unit
}

// pos_businesses/{bizId}/purchaseOrders/{autoId}
export interface PurchaseOrder {
  number: string; // "PO-BDG-20261217-7KQ"
  storeId: string;
  storeName: string;
  supplierId: string;
  supplierName: string;
  items: PurchaseItem[];
  total: number;
  status: "draft" | "ordered" | "received" | "cancelled";
  note: string;
  createdBy: string;
  createdByName: string;
  createdAt: Timestamp;
  orderedAt?: Timestamp;
  receivedAt?: Timestamp;
  receivedBy?: string;
  receivedByName?: string;
  cancelledAt?: Timestamp;
}

export interface TransferItem {
  productId: string;
  name: string;
  sku: string;
  qty: number;
}

// pos_businesses/{bizId}/transfers/{autoId}
// Dua langkah: cabang asal mengirim (stok asal berkurang), cabang tujuan menerima (stok tujuan bertambah).
export interface Transfer {
  number: string; // "TRF-BDG-20261217-4XM"
  fromStoreId: string;
  fromStoreName: string;
  toStoreId: string;
  toStoreName: string;
  items: TransferItem[];
  itemCount: number;
  status: "sent" | "received" | "cancelled";
  note: string;
  sentBy: string;
  sentByName: string;
  sentAt: Timestamp;
  receivedBy?: string;
  receivedByName?: string;
  receivedAt?: Timestamp;
  cancelledAt?: Timestamp;
}

export interface QuoteItem {
  productId: string;
  name: string;
  sku: string;
  qty: number;
  price: number; // harga yang ditawarkan (boleh beda dari harga katalog)
}

// pos_businesses/{bizId}/quotations/{autoId}
export interface Quotation {
  number: string; // "QUO-BDG-20261217-2PF"
  storeId: string;
  storeName: string;
  customerId?: string;
  customerName: string;
  customerContact: string;
  items: QuoteItem[];
  subtotal: number;
  discount: number;
  total: number; // sebelum pajak; pajak dihitung saat jadi transaksi
  validUntil: string; // dateKey WIB
  note: string;
  status: "draft" | "sent" | "accepted" | "rejected" | "converted";
  createdBy: string;
  createdByName: string;
  createdAt: Timestamp;
  txId?: string;
  txNumber?: string;
  convertedAt?: Timestamp;
}
