"use client";

import {
  type Timestamp,
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import { BIZ_ID, db } from "@/lib/firebase";
import { type Period, type SummaryDoc, periodKeys } from "@/lib/pos/dashboard";
import type { InventoryItem, SaleTransaction, Store } from "@/lib/pos/types";

export type Loadable<T> = { status: "loading" } | { status: "error"; retry: () => void } | { status: "ready"; data: T };

const biz = () => doc(db, "pos_businesses", BIZ_ID);

export type StoreRow = Store & { id: string };
export type TxRow = SaleTransaction & { id: string };
export type InventoryRow = InventoryItem & { id: string };

/** Jam sekarang, diperbarui tiap 30 detik. Dimulai di effect supaya tidak ikut prerender. */
export function useNow() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const first = setTimeout(() => setNow(new Date()), 0);
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  return now;
}

/** Cabang aktif. Laporan memakai `includeInactive` supaya riwayat cabang yang sudah tutup tetap terhitung. */
export function useStores(includeInactive = false): Loadable<StoreRow[]> {
  const [state, setState] = useState<Loadable<StoreRow[]>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    getDocs(collection(biz(), "stores"))
      .then((snap) => {
        if (!alive) return;
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Store) })).filter((s) => includeInactive || s.active);
        rows.sort((a, b) => a.name.localeCompare(b.name, "id"));
        setState({ status: "ready", data: rows });
      })
      .catch(() => alive && setState({ status: "error", retry: () => setAttempt((n) => n + 1) }));
    return () => {
      alive = false;
    };
  }, [attempt, includeInactive]);
  return state;
}

/** Ringkasan hari ini, live. Berubah tiap ada checkout di cabang mana pun. */
export function useTodaySummaries(today: string | null) {
  const [state, setState] = useState<Loadable<{ docs: SummaryDoc[]; updatedAt: Date | null }>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!today) return;
    const q = query(collection(biz(), "dailySummaries"), where("key", "==", today));
    return onSnapshot(
      q,
      (snap) => {
        let updatedAt: Date | null = null;
        const docs = snap.docs.map((d) => {
          const data = d.data() as SummaryDoc & { updatedAt?: Timestamp };
          const t = data.updatedAt?.toDate();
          if (t && (!updatedAt || t > updatedAt)) updatedAt = t;
          return data;
        });
        setState({ status: "ready", data: { docs, updatedAt } });
      },
      () => setState({ status: "error", retry: () => setAttempt((n) => n + 1) }),
    );
  }, [today, attempt]);
  return state;
}

/** Ringkasan historis untuk periode terpilih dan periode pembandingnya. */
export function useHistorySummaries(period: Period, today: string | null): Loadable<SummaryDoc[]> {
  // hasil disimpan bersama kuncinya; kalau periode berganti, kunci lama = masih memuat
  const [state, setState] = useState<{ key: string; result: Loadable<SummaryDoc[]> } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const requestKey = `${period}|${today}|${attempt}`;
  useEffect(() => {
    if (!today) return;
    let alive = true;
    const { current, previous } = periodKeys(period, today);
    const col = collection(biz(), "dailySummaries");
    const q =
      period === "today"
        ? query(col, where("key", "==", previous[0]))
        : query(col, where("key", ">=", previous[0]), where("key", "<=", current[current.length - 1]));
    getDocs(q)
      .then((snap) => alive && setState({ key: requestKey, result: { status: "ready", data: snap.docs.map((d) => d.data() as SummaryDoc) } }))
      .catch(() => alive && setState({ key: requestKey, result: { status: "error", retry: () => setAttempt((n) => n + 1) } }));
    return () => {
      alive = false;
    };
  }, [period, today, requestKey]);
  return state?.key === requestKey ? state.result : { status: "loading" };
}

export function useLowStock(storeId: string | null) {
  const [state, setState] = useState<Loadable<InventoryRow[]>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const col = collection(biz(), "inventory");
    const q = storeId
      ? query(col, where("storeId", "==", storeId), where("isLow", "==", true))
      : query(col, where("isLow", "==", true));
    return onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as InventoryItem) }));
        // yang paling kritis dulu: sisa terkecil dibanding batas minimum
        rows.sort((a, b) => a.qty / Math.max(a.minQty, 1) - b.qty / Math.max(b.minQty, 1) || a.productName.localeCompare(b.productName));
        setState({ status: "ready", data: rows });
      },
      () => setState({ status: "error", retry: () => setAttempt((n) => n + 1) }),
    );
  }, [storeId, attempt]);
  return state;
}

export function useRecentTransactions(storeId: string | null, count = 6) {
  const [state, setState] = useState<Loadable<TxRow[]>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const col = collection(biz(), "transactions");
    const q = storeId
      ? query(col, where("storeId", "==", storeId), orderBy("createdAt", "desc"), limit(count))
      : query(col, orderBy("createdAt", "desc"), limit(count));
    return onSnapshot(
      q,
      (snap) => setState({ status: "ready", data: snap.docs.map((d) => ({ id: d.id, ...(d.data() as SaleTransaction) })) }),
      () => setState({ status: "error", retry: () => setAttempt((n) => n + 1) }),
    );
  }, [storeId, count, attempt]);
  return state;
}

/** Gabungan dokumen historis + hari ini (live), tanpa duplikat. */
export function useMergedSummaries(history: Loadable<SummaryDoc[]>, today: ReturnType<typeof useTodaySummaries>) {
  return useMemo(() => {
    if (history.status !== "ready" || today.status !== "ready") return null;
    const todayKeys = new Set(today.data.docs.map((d) => `${d.scope}_${d.key}`));
    return [...history.data.filter((d) => !todayKeys.has(`${d.scope}_${d.key}`)), ...today.data.docs];
  }, [history, today]);
}
