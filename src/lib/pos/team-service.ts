// Karyawan: undang lewat email, ubah role/cabang, aktif-nonaktifkan.
// Akun Firebase dibuat sendiri oleh karyawan dari halaman masuk ("Buat akun"),
// jadi owner tidak pernah memegang password orang lain.

import { type Firestore, deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { BIZ_COLLECTION, PosError } from "./pos-service";
import type { Role } from "./types";

export type CrewRole = Exclude<Role, "owner">;

export interface InviteInput {
  name: string;
  email: string;
  role: CrewRole;
  storeIds: string[];
}

const bizRef = (db: Firestore, bizId: string) => doc(db, BIZ_COLLECTION, bizId);

export function validateInvite(v: InviteInput): Partial<Record<keyof InviteInput, string>> {
  const e: Partial<Record<keyof InviteInput, string>> = {};
  if (!v.name.trim()) e.name = "Nama wajib diisi.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) e.email = "Masukkan email yang valid.";
  if (!v.storeIds.length) e.storeIds = "Pilih minimal satu cabang.";
  return e;
}

export async function inviteMember(db: Firestore, bizId: string, v: InviteInput, by: { uid: string; name: string }, memberEmails: string[]) {
  const email = v.email.trim().toLowerCase();
  if (memberEmails.includes(email)) throw new PosError("Email ini sudah terdaftar sebagai karyawan.");
  await setDoc(doc(bizRef(db, bizId), "invites", email), {
    email,
    name: v.name.trim(),
    role: v.role,
    storeIds: [...v.storeIds].sort(),
    invitedBy: by.uid,
    invitedByName: by.name,
    createdAt: serverTimestamp(),
  });
  return email;
}

export const cancelInvite = (db: Firestore, bizId: string, email: string) => deleteDoc(doc(bizRef(db, bizId), "invites", email));

export async function updateMember(db: Firestore, bizId: string, uid: string, v: { role: CrewRole; storeIds: string[] }) {
  if (!v.storeIds.length) throw new PosError("Pilih minimal satu cabang.");
  await updateDoc(doc(bizRef(db, bizId), "members", uid), { role: v.role, storeIds: [...v.storeIds].sort() });
}

export const setMemberActive = (db: Firestore, bizId: string, uid: string, active: boolean) =>
  updateDoc(doc(bizRef(db, bizId), "members", uid), { active });
