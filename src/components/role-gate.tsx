"use client";

import { type User } from "firebase/auth";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { NO_ACCESS_TEXT, useAuth } from "@/components/auth-provider";
import { Notice } from "@/components/notice";
import type { Member, Role } from "@/lib/pos/types";

/**
 * Gerbang halaman: belum masuk → /login, role tidak diizinkan → /kasir.
 * Non-owner tanpa cabang mendapat pesan, karena hampir semua data dibatasi per cabang.
 */
export function RoleGate({ allow, children }: { allow: Role[]; children: (member: Member, user: User) => React.ReactNode }) {
  const state = useAuth();
  const router = useRouter();
  const denied = state.status === "signed-in" && !allow.includes(state.member.role);

  useEffect(() => {
    if (state.status === "signed-out") router.replace("/login");
    if (denied) router.replace("/kasir");
  }, [state.status, denied, router]);

  if (state.status === "loading" || state.status === "signed-out" || denied) return <main className="min-h-screen" aria-busy="true" />;
  if (state.status === "error") return <Notice title="Ada masalah" body={state.message} />;
  if (state.status === "no-access") return <Notice {...NO_ACCESS_TEXT[state.reason]} />;
  if (state.member.role !== "owner" && state.member.storeIds.length === 0) {
    return <Notice title="Belum ada cabang" body="Akun kamu belum ditugaskan ke cabang mana pun. Minta owner mengatur cabangmu." />;
  }
  return <>{children(state.member, state.user)}</>;
}
