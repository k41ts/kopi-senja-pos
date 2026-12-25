"use client";

import { type User, onAuthStateChanged, signInAnonymously, signOut } from "firebase/auth";
import { doc, getDoc, getDocFromServer, onSnapshot, setDoc, writeBatch } from "firebase/firestore";
import { createContext, useContext, useEffect, useState } from "react";
import { BIZ_ID, auth, db } from "@/lib/firebase";
import type { Invite, Member } from "@/lib/pos/types";

export type NoAccessReason = "not-invited" | "deactivated";

type AuthState =
  | { status: "loading" }
  | { status: "signed-out"; demoReset?: boolean }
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

const memberRef = (uid: string) => doc(db, "pos_businesses", BIZ_ID, "members", uid);

/**
 * Ganti akun tanpa memuat ulang halaman (mis. keluar dari tab lain) membuat Firestore menolak pembacaan
 * akun baru selama 8-12 detik. Tunggu sampai dokumen bisnis (syaratnya sama: harus member) bisa dibaca.
 * Biasanya langsung berhasil, karena logout() memuat ulang halaman.
 */
async function waitForAccess() {
  for (let i = 0; i < 45; i++) {
    try {
      await getDocFromServer(doc(db, "pos_businesses", BIZ_ID));
      return;
    } catch (e) {
      if ((e as { code?: string }).code !== "permission-denied") throw e;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
}

const RESET_KEY = "pos-demo-reset";
let joiningDemo = false;
/** Masuk sebagai pengunjung demo: akun anonim baru + dokumen member sesuai role yang dipilih. */
export async function joinDemo(member: Member) {
  joiningDemo = true;
  try {
    const { user } = await signInAnonymously(auth);
    await setDoc(memberRef(user.uid), member);
  } catch (e) {
    if (auth.currentUser?.isAnonymous) await signOut(auth);
    throw e;
  } finally {
    joiningDemo = false;
  }
}

/**
 * Pengunjung demo: pantau dokumen member-nya. Seed ulang menghapus dokumen itu, dan pengunjung
 * dikembalikan ke halaman masuk supaya tidak melihat layar dengan data yang sudah hilang.
 */
function watchDemoMember(user: User, setState: (s: AuthState) => void) {
  let seen = false;
  let stopped = false;
  let access: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const leave = () => {
    if (joiningDemo) return;
    sessionStorage.setItem(RESET_KEY, "1");
    logout();
  };
  const fail = () => setState({ status: "error", user, message: "Tidak bisa memuat data akun. Coba muat ulang halaman." });
  const stop = onSnapshot(
    memberRef(user.uid),
    { includeMetadataChanges: true },
    (snap) => {
      // tunggu jawaban server: sebelum itu rules belum mengenal member ini
      if (snap.metadata.hasPendingWrites || snap.metadata.fromCache) return;
      clearTimeout(timer);
      if (snap.exists()) {
        seen = true;
        const member = snap.data() as Member;
        if (!member.active) return setState({ status: "no-access", user, reason: "deactivated" });
        access ??= waitForAccess();
        access.then(() => !stopped && setState({ status: "signed-in", user, member }), () => !stopped && fail());
      } else if (seen) leave();
      // tab lain mungkin sedang menulis dokumennya, jadi beri jeda sebelum keluar
      else timer = setTimeout(leave, 3000);
    },
    fail,
  );
  return () => {
    stopped = true;
    clearTimeout(timer);
    stop();
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  useEffect(() => {
    let stopDemo: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, async (user) => {
      stopDemo?.();
      stopDemo = undefined;
      if (!user) {
        setState({ status: "signed-out", demoReset: sessionStorage.getItem(RESET_KEY) === "1" });
        sessionStorage.removeItem(RESET_KEY);
        return;
      }
      if (user.isAnonymous) {
        stopDemo = watchDemoMember(user, setState);
        return;
      }
      try {
        const snap = await getDoc(memberRef(user.uid));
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
    });
    return () => {
      stopDemo?.();
      stopAuth();
    };
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
/** Halaman dimuat ulang supaya akun berikutnya memakai koneksi Firestore baru (lihat waitForAccess). */
export async function logout() {
  const reset = sessionStorage.getItem(RESET_KEY);
  await signOut(auth);
  if (reset) sessionStorage.setItem(RESET_KEY, reset); // sudah dibaca listener sebelum halaman dimuat ulang
  window.location.replace("/login");
}

export const NO_ACCESS_TEXT: Record<NoAccessReason, { title: string; body: string }> = {
  "not-invited": {
    title: "Akun belum terdaftar",
    body: "Email ini belum diundang ke Kopi POS. Minta owner mengundang email kamu dari halaman Karyawan, lalu masuk lagi.",
  },
  deactivated: {
    title: "Akun dinonaktifkan",
    body: "Akses akun ini sudah dicabut oleh owner. Hubungi owner kalau menurutmu ini keliru.",
  },
};
