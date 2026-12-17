// Pengaturan usaha, pelanggan, dan supplier: data bersama semua cabang.
import { type Firestore, addDoc, collection, doc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { BIZ_COLLECTION, PosError, settingsRef } from "./pos-service";
import type { Customer, Settings, Supplier } from "./types";

const bizRef = (db: Firestore, bizId: string) => doc(db, BIZ_COLLECTION, bizId);
export const digits = (s: string) => s.replace(/\D/g, "");

// ---------- pengaturan ----------

export function validateSettings(s: Settings) {
  const e: Partial<Record<"businessName" | "taxRate" | "serviceRate" | "banks", string>> = {};
  if (!s.businessName.trim()) e.businessName = "Isi nama usaha.";
  if (!(s.taxRate >= 0 && s.taxRate <= 30)) e.taxRate = "Antara 0 dan 30%.";
  if (!(s.serviceRate >= 0 && s.serviceRate <= 20)) e.serviceRate = "Antara 0 dan 20%.";
  if (s.banks.some((b) => !b.bank.trim() || !digits(b.number) || !b.holder.trim())) e.banks = "Lengkapi bank, nomor, dan nama pemilik di setiap rekening.";
  return e;
}

export async function saveSettings(db: Firestore, bizId: string, s: Settings) {
  if (Object.keys(validateSettings(s)).length) throw new PosError("Periksa lagi isian yang ditandai.");
  await setDoc(settingsRef(db, bizId), {
    businessName: s.businessName.trim(),
    phone: s.phone.trim(),
    npwp: s.npwp.trim(),
    taxEnabled: s.taxEnabled,
    taxName: s.taxName.trim() || "Pajak",
    taxRate: Number(s.taxRate),
    serviceRate: Number(s.serviceRate),
    receiptFooter: s.receiptFooter.trim(),
    banks: s.banks.map((b) => ({ bank: b.bank.trim(), number: digits(b.number), holder: b.holder.trim() })),
    updatedAt: serverTimestamp(),
  });
}

// ---------- pelanggan ----------

export type CustomerInput = Pick<Customer, "name" | "phone" | "email" | "note">;

export function validateCustomer(c: CustomerInput) {
  const e: Partial<Record<keyof CustomerInput, string>> = {};
  if (!c.name.trim()) e.name = "Isi nama pelanggan.";
  const p = digits(c.phone);
  if (p && (p.length < 9 || p.length > 14)) e.phone = "Nomor HP 9–14 angka.";
  if (c.email.trim() && !/^\S+@\S+\.\S+$/.test(c.email.trim())) e.email = "Format email tidak valid.";
  return e;
}

async function phoneTaken(db: Firestore, bizId: string, phone: string, exceptId?: string) {
  if (!phone) return false;
  const snap = await getDocs(query(collection(bizRef(db, bizId), "customers"), where("phone", "==", phone), limit(2)));
  return snap.docs.some((d) => d.id !== exceptId);
}

export async function createCustomer(db: Firestore, bizId: string, c: CustomerInput) {
  if (Object.keys(validateCustomer(c)).length) throw new PosError("Periksa lagi isian yang ditandai.");
  const phone = digits(c.phone);
  if (await phoneTaken(db, bizId, phone)) throw new PosError("Nomor HP ini sudah terdaftar untuk pelanggan lain.");
  const ref = await addDoc(collection(bizRef(db, bizId), "customers"), {
    name: c.name.trim(),
    phone,
    email: c.email.trim().toLowerCase(),
    note: c.note.trim(),
    totalSpent: 0,
    visitCount: 0,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateCustomer(db: Firestore, bizId: string, id: string, c: CustomerInput) {
  if (Object.keys(validateCustomer(c)).length) throw new PosError("Periksa lagi isian yang ditandai.");
  const phone = digits(c.phone);
  if (await phoneTaken(db, bizId, phone, id)) throw new PosError("Nomor HP ini sudah terdaftar untuk pelanggan lain.");
  await updateDoc(doc(bizRef(db, bizId), "customers", id), {
    name: c.name.trim(),
    phone,
    email: c.email.trim().toLowerCase(),
    note: c.note.trim(),
  });
}

// ---------- supplier ----------

export type SupplierInput = Pick<Supplier, "name" | "contact" | "phone" | "email" | "address" | "note">;

export function validateSupplier(s: SupplierInput) {
  const e: Partial<Record<keyof SupplierInput, string>> = {};
  if (!s.name.trim()) e.name = "Isi nama supplier.";
  const p = digits(s.phone);
  if (p && (p.length < 8 || p.length > 14)) e.phone = "Nomor telepon 8–14 angka.";
  if (s.email.trim() && !/^\S+@\S+\.\S+$/.test(s.email.trim())) e.email = "Format email tidak valid.";
  return e;
}

const cleanSupplier = (s: SupplierInput) => ({
  name: s.name.trim(),
  contact: s.contact.trim(),
  phone: digits(s.phone),
  email: s.email.trim().toLowerCase(),
  address: s.address.trim(),
  note: s.note.trim(),
});

export async function createSupplier(db: Firestore, bizId: string, s: SupplierInput) {
  if (Object.keys(validateSupplier(s)).length) throw new PosError("Periksa lagi isian yang ditandai.");
  const ref = await addDoc(collection(bizRef(db, bizId), "suppliers"), { ...cleanSupplier(s), active: true, createdAt: serverTimestamp() });
  return ref.id;
}

export async function updateSupplier(db: Firestore, bizId: string, id: string, s: SupplierInput) {
  if (Object.keys(validateSupplier(s)).length) throw new PosError("Periksa lagi isian yang ditandai.");
  await updateDoc(doc(bizRef(db, bizId), "suppliers", id), cleanSupplier(s));
}

export async function setSupplierActive(db: Firestore, bizId: string, id: string, active: boolean) {
  await updateDoc(doc(bizRef(db, bizId), "suppliers", id), { active });
}
