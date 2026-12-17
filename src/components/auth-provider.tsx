"use client";

import { type User, onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc, writeBatch } from "firebase/firestore";
import { createContext, useContext, useEffect, useState } from "react";
import { BIZ_ID, auth, db } from "@/lib/firebase";
import type { Invite, Member } from "@/lib/pos/types";

export type NoAccessReason = "not-invited" | "deactivated";

type AuthState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "no-access"; user: User; reason: NoAccessReason }
  | { status: "error"; user: User; message: string }
  | { status: "signed-in"; user: User; member: Member };

const AuthContext = createContext<AuthState>({ status: "loading" });

/** Ubah undangan jadi member. Rules hanya mengizinkan kalau isinya persis sama dengan undangan. */
async function claimInvite(user: User): Promise<Member | null> {
  const email = user.email?.toLowerCase();
  if (!email) return null;
  const biz = doc(db, "pos_businesses", BIZ_ID);
  const inviteRef = doc(biz, "invites", email);
  const snap = await getDoc(inviteRef);
  if (!snap.exists()) return null;
  const inv = snap.data() as Invite;
  const member: Member = { name: inv.name, email, role: inv.role, storeIds: inv.storeIds, active: true };
  const batch = writeBatch(db);
  batch.set(doc(biz, "members", user.uid), member);
  batch.delete(inviteRef);
  await batch.commit();
  return member;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  useEffect(
    () =>
      onAuthStateChanged(auth, async (user) => {
        if (!user) return setState({ status: "signed-out" });
        try {
          const snap = await getDoc(doc(db, "pos_businesses", BIZ_ID, "members", user.uid));
          if (snap.exists()) {
            const member = snap.data() as Member;
            return setState(member.active ? { status: "signed-in", user, member } : { status: "no-access", user, reason: "deactivated" });
          }
          const claimed = await claimInvite(user);
          setState(claimed ? { status: "signed-in", user, member: claimed } : { status: "no-access", user, reason: "not-invited" });
        } catch (e) {
          if ((e as { code?: string }).code === "permission-denied") return setState({ status: "no-access", user, reason: "not-invited" });
          setState({ status: "error", user, message: "Tidak bisa memuat data akun. Coba muat ulang halaman." });
        }
      }),
    [],
  );

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
export const logout = () => signOut(auth);

export const NO_ACCESS_TEXT: Record<NoAccessReason, { title: string; body: string }> = {
  "not-invited": {
    title: "Akun belum terdaftar",
    body: "Email ini belum diundang ke El Robusta. Minta owner mengundang email kamu dari halaman Karyawan, lalu masuk lagi.",
  },
  deactivated: {
    title: "Akun dinonaktifkan",
    body: "Akses akun ini sudah dicabut oleh owner. Hubungi owner kalau menurutmu ini keliru.",
  },
};
