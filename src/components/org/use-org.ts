"use client";

import { collection, doc, onSnapshot } from "firebase/firestore";
import { useEffect, useState } from "react";
import type { Loadable, StoreRow } from "@/components/dashboard/use-dashboard-data";
import { BIZ_ID, db } from "@/lib/firebase";
import type { Invite, Member, Store } from "@/lib/pos/types";

const col = (name: string) => collection(doc(db, "pos_businesses", BIZ_ID), name);

function useLive<T>(name: string, map: (id: string, data: unknown) => T, sort: (a: T, b: T) => number) {
  const [state, setState] = useState<Loadable<T[]>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(
    () =>
      onSnapshot(
        col(name),
        (snap) => setState({ status: "ready", data: snap.docs.map((d) => map(d.id, d.data())).sort(sort) }),
        () => setState({ status: "error", retry: () => setAttempt((n) => n + 1) }),
      ),
    // map dan sort konstan per pemanggil
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, attempt],
  );
  return state;
}

/** Semua cabang, termasuk yang nonaktif. */
export const useAllStores = () =>
  useLive<StoreRow>(
    "stores",
    (id, d) => ({ id, ...(d as Store) }),
    (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, "id"),
  );

export type MemberRow = Member & { uid: string };
const ROLE_ORDER = { owner: 0, manager: 1, cashier: 2 } as const;
export const useMembers = () =>
  useLive<MemberRow>(
    "members",
    (uid, d) => ({ uid, ...(d as Member) }),
    (a, b) => Number(b.active) - Number(a.active) || ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name, "id"),
  );

export type InviteRow = Invite & { id: string };
export const useInvites = () =>
  useLive<InviteRow>(
    "invites",
    (id, d) => ({ id, ...(d as Invite) }),
    (a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()),
  );
