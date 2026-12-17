"use client";

import { type Query, collection, doc, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import type { Loadable } from "@/components/dashboard/use-dashboard-data";
import { BIZ_ID, db } from "@/lib/firebase";
import { withDefaults } from "@/lib/pos/charges";
import type { Customer, PurchaseOrder, Quotation, SaleTransaction, Settings, Supplier, Transfer } from "@/lib/pos/types";

const biz = () => doc(db, "pos_businesses", BIZ_ID);
const col = (name: string) => collection(biz(), name);

/**
 * Langganan live ke beberapa query sekaligus lalu digabung (Firestore tidak punya OR antar field
 * yang lolos rules, jadi manager mengambil per cabang). key menentukan kapan berlangganan ulang.
 */
function useLiveQueries<T>(key: string | null, build: () => Query[], map: (id: string, d: unknown) => T, sort: (a: T, b: T) => number) {
  const [state, setState] = useState<Loadable<T[]> & { key?: string }>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (key === null) return;
    const qs = build();
    const parts = new Map<number, Map<string, T>>();
    let failed = false;
    const emit = () => {
      if (failed || parts.size < qs.length) return;
      const all = new Map<string, T>();
      for (const m of parts.values()) for (const [id, v] of m) all.set(id, v);
      setState({ status: "ready", data: [...all.values()].sort(sort), key });
    };
    const unsubs = qs.map((q, i) =>
      onSnapshot(
        q,
        (snap) => {
          parts.set(i, new Map(snap.docs.map((d) => [d.id, map(d.id, d.data())])));
          emit();
        },
        () => {
          failed = true;
          setState({ status: "error", retry: () => setAttempt((n) => n + 1), key });
        },
      ),
    );
    if (!qs.length) queueMicrotask(() => setState({ status: "ready", data: [], key }));
    return () => unsubs.forEach((u) => u());
    // build/map/sort konstan per pemanggil; key mewakili semua input query
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  // hasil query lama jangan ditampilkan untuk key baru
  if (key === null || state.key !== key) return { status: "loading" } as Loadable<T[]>;
  return state as Loadable<T[]>;
}

type Stamp = { toMillis?: () => number } | undefined;
const millis = (t: Stamp) => t?.toMillis?.() ?? Date.now(); // waktu server belum terisi = baru saja
function byTimeDesc<K extends string>(f: K) {
  return <T extends { [P in K]?: unknown }>(a: T, b: T) => millis(b[f] as Stamp) - millis(a[f] as Stamp);
}

// ---------- pengaturan ----------

export function useSettings() {
  const [state, setState] = useState<Loadable<Settings>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(
    () =>
      onSnapshot(
        doc(biz(), "settings", "general"),
        (snap) => setState({ status: "ready", data: withDefaults(snap.data() as Partial<Settings> | undefined) }),
        () => setState({ status: "error", retry: () => setAttempt((n) => n + 1) }),
      ),
    [attempt],
  );
  return state;
}

// ---------- pelanggan & supplier ----------

export type CustomerRow = Customer & { id: string };
export const useCustomers = () =>
  useLiveQueries<CustomerRow>(
    "customers",
    () => [query(col("customers"), limit(2000))],
    (id, d) => ({ id, ...(d as Customer) }),
    (a, b) => a.name.localeCompare(b.name, "id"),
  );

export type SupplierRow = Supplier & { id: string };
export const useSuppliers = () =>
  useLiveQueries<SupplierRow>(
    "suppliers",
    () => [col("suppliers")],
    (id, d) => ({ id, ...(d as Supplier) }),
    (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, "id"),
  );

/** Riwayat belanja satu pelanggan. storeIds null = owner (semua cabang). */
export type TxRow = SaleTransaction & { id: string };
export function useCustomerHistory(customerId: string | null, storeIds: string[] | null) {
  const key = customerId ? `${customerId}|${storeIds?.join(",") ?? "*"}` : null;
  return useLiveQueries<TxRow>(
    key,
    () =>
      storeIds === null
        ? [query(col("transactions"), where("customerId", "==", customerId), orderBy("createdAt", "desc"), limit(50))]
        : storeIds.map((s) => query(col("transactions"), where("customerId", "==", customerId), where("storeId", "==", s), orderBy("createdAt", "desc"), limit(50))),
    (id, d) => ({ id, ...(d as SaleTransaction) }),
    byTimeDesc("createdAt"),
  );
}

// ---------- pembelian, transfer, penawaran (per cabang) ----------

export type PurchaseRow = PurchaseOrder & { id: string };
export const usePurchases = (storeIds: string[] | null) =>
  useLiveQueries<PurchaseRow>(
    `po|${storeIds?.join(",") ?? "*"}`,
    () =>
      storeIds === null
        ? [query(col("purchaseOrders"), orderBy("createdAt", "desc"), limit(300))]
        : storeIds.map((s) => query(col("purchaseOrders"), where("storeId", "==", s), orderBy("createdAt", "desc"), limit(300))),
    (id, d) => ({ id, ...(d as PurchaseOrder) }),
    byTimeDesc("createdAt"),
  );

export type TransferRow = Transfer & { id: string };
export const useTransfers = (storeIds: string[] | null) =>
  useLiveQueries<TransferRow>(
    `trf|${storeIds?.join(",") ?? "*"}`,
    () =>
      storeIds === null
        ? [query(col("transfers"), orderBy("sentAt", "desc"), limit(300))]
        : storeIds.flatMap((s) => [
            query(col("transfers"), where("fromStoreId", "==", s), orderBy("sentAt", "desc"), limit(200)),
            query(col("transfers"), where("toStoreId", "==", s), orderBy("sentAt", "desc"), limit(200)),
          ]),
    (id, d) => ({ id, ...(d as Transfer) }),
    byTimeDesc("sentAt"),
  );

export type QuoteRow = Quotation & { id: string };
export const useQuotes = (storeIds: string[] | null) =>
  useLiveQueries<QuoteRow>(
    `quo|${storeIds?.join(",") ?? "*"}`,
    () =>
      storeIds === null
        ? [query(col("quotations"), orderBy("createdAt", "desc"), limit(300))]
        : storeIds.map((s) => query(col("quotations"), where("storeId", "==", s), orderBy("createdAt", "desc"), limit(300))),
    (id, d) => ({ id, ...(d as Quotation) }),
    byTimeDesc("createdAt"),
  );
