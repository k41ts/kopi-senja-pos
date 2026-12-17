"use client";

import { collection, doc, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import type { Loadable, TxRow } from "@/components/dashboard/use-dashboard-data";
import { BIZ_ID, db } from "@/lib/firebase";
import type { PaymentMethod, SaleTransaction } from "@/lib/pos/types";
import { netOf } from "@/lib/pos/charges";

/**
 * Semua transaksi satu hari (WIB), live. Satu kedai ramai ±100 struk/hari per cabang,
 * jadi sehari penuh dimuat sekali lalu difilter di browser: murah dan filter terasa instan.
 * storeId null = semua cabang (hanya owner; rules menolak query tanpa storeId untuk role lain).
 */
export function useDayTransactions(dateKey: string | null, storeId: string | null): Loadable<TxRow[]> {
  const [state, setState] = useState<{ key: string; result: Loadable<TxRow[]> } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${dateKey}|${storeId}|${attempt}`;

  useEffect(() => {
    if (!dateKey) return;
    const col = collection(doc(db, "pos_businesses", BIZ_ID), "transactions");
    const q = storeId
      ? query(col, where("storeId", "==", storeId), where("dateKey", "==", dateKey), orderBy("createdAt", "desc"))
      : query(col, where("dateKey", "==", dateKey), orderBy("createdAt", "desc"));
    return onSnapshot(
      q,
      (snap) =>
        setState({ key, result: { status: "ready", data: snap.docs.map((d) => ({ id: d.id, ...(d.data() as SaleTransaction) })) } }),
      () => setState({ key, result: { status: "error", retry: () => setAttempt((n) => n + 1) } }),
    );
  }, [dateKey, storeId, key]);

  return state && state.key === key ? state.result : { status: "loading" };
}

export type StatusFilter = "all" | "completed" | "void";

export interface TxFilter {
  status: StatusFilter;
  payment: PaymentMethod | "all";
  search: string;
}

export function filterTransactions(rows: TxRow[], f: TxFilter) {
  const q = f.search.trim().toLowerCase();
  return rows.filter(
    (t) =>
      (f.status === "all" || t.status === f.status) &&
      (f.payment === "all" || t.paymentMethod === f.payment) &&
      (!q ||
        t.number.toLowerCase().includes(q) ||
        t.cashierName.toLowerCase().includes(q) ||
        (t.customerName ?? "").toLowerCase().includes(q) ||
        t.items.some((i) => i.name.toLowerCase().includes(q))),
  );
}

export function dayStats(rows: TxRow[]) {
  const done = rows.filter((t) => t.status === "completed");
  // omzet bersih: tanpa pajak & service, sama dengan angka di dashboard dan laporan
  const revenue = done.reduce((a, t) => a + netOf(t), 0);
  return { revenue, receipts: done.length, voids: rows.length - done.length, voidValue: rows.filter((t) => t.status === "void").reduce((a, t) => a + netOf(t), 0) };
}

export function itemSummary(t: SaleTransaction) {
  const [first, ...rest] = t.items;
  if (!first) return "—";
  return `${first.name} ×${first.qty}${rest.length ? ` +${rest.length} lainnya` : ""}`;
}
