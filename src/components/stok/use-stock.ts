"use client";

import { collection, doc, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import type { Loadable } from "@/components/dashboard/use-dashboard-data";
import { BIZ_ID, db } from "@/lib/firebase";
import type { InventoryItem, MovementType, StockMovement } from "@/lib/pos/types";

const col = (name: string) => collection(doc(db, "pos_businesses", BIZ_ID), name);

/** Hasil query yang ikut kunci, supaya ganti cabang tidak sempat menampilkan data cabang lama. */
function useKeyed<T>(key: string | null, subscribe: (set: (v: Loadable<T>) => void, retry: () => void) => () => void) {
  const [state, setState] = useState<{ key: string; v: Loadable<T> } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const full = key === null ? null : `${key}|${attempt}`;
  useEffect(() => {
    if (full === null) return;
    return subscribe(
      (v) => setState({ key: full, v }),
      () => setAttempt((n) => n + 1),
    );
    // subscribe dibuat ulang tiap render; kunci query sudah tercakup di `full`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);
  return state && state.key === full ? state.v : ({ status: "loading" } as Loadable<T>);
}

export type InvRow = InventoryItem & { id: string };
export type MoveRow = StockMovement & { id: string };

export function useStoreInventory(storeId: string | null) {
  return useKeyed<InvRow[]>(storeId, (set, retry) =>
    onSnapshot(
      query(col("inventory"), where("storeId", "==", storeId)),
      (snap) => set({ status: "ready", data: snap.docs.map((d) => ({ id: d.id, ...(d.data() as InventoryItem) })) }),
      () => set({ status: "error", retry }),
    ),
  );
}

/** Pergerakan stok terbaru satu cabang, opsional dibatasi jenis atau satu produk. */
export function useMovements(storeId: string | null, opts: { types?: MovementType[]; productId?: string; count?: number }) {
  const { types, productId, count = 50 } = opts;
  const key = storeId ? `${storeId}|${types?.join(",") ?? "all"}|${productId ?? ""}|${count}` : null;
  return useKeyed<MoveRow[]>(key, (set, retry) => {
    const filters = [where("storeId", "==", storeId)];
    if (productId) filters.push(where("productId", "==", productId));
    if (types) filters.push(where("type", "in", types));
    return onSnapshot(
      query(col("stockMovements"), ...filters, orderBy("createdAt", "desc"), limit(count)),
      (snap) => set({ status: "ready", data: snap.docs.map((d) => ({ id: d.id, ...(d.data() as StockMovement) })) }),
      () => set({ status: "error", retry }),
    );
  });
}

export type StockStatus = "out" | "low" | "ok";
export const stockStatus = (i: { qty: number; isLow: boolean }): StockStatus => (i.qty <= 0 ? "out" : i.isLow ? "low" : "ok");
