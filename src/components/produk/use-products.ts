"use client";

import { collection, doc, onSnapshot } from "firebase/firestore";
import { useEffect, useState } from "react";
import type { Loadable } from "@/components/dashboard/use-dashboard-data";
import { BIZ_ID, db } from "@/lib/firebase";
import type { InventoryItem, Product } from "@/lib/pos/types";

export type ProductRow = Product & { id: string };

/** Semua produk, termasuk yang nonaktif. Live. */
export function useAllProducts(): Loadable<ProductRow[]> {
  const [state, setState] = useState<Loadable<ProductRow[]>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(
    () =>
      onSnapshot(
        collection(doc(db, "pos_businesses", BIZ_ID), "products"),
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Product) }));
          rows.sort((a, b) => a.sku.localeCompare(b.sku));
          setState({ status: "ready", data: rows });
        },
        () => setState({ status: "error", retry: () => setAttempt((n) => n + 1) }),
      ),
    [attempt],
  );
  return state;
}

/** Stok semua cabang dikelompokkan per produk (owner saja). ±40 produk × 3 cabang = kecil. */
export function useStockByProduct() {
  const [map, setMap] = useState<Map<string, InventoryItem[]> | null>(null);
  useEffect(
    () =>
      onSnapshot(collection(doc(db, "pos_businesses", BIZ_ID), "inventory"), (snap) => {
        const m = new Map<string, InventoryItem[]>();
        for (const d of snap.docs) {
          const item = d.data() as InventoryItem;
          m.set(item.productId, [...(m.get(item.productId) ?? []), item]);
        }
        setMap(m);
      }),
    [],
  );
  return map;
}

export const margin = (p: { price: number; cost: number }) => (p.price > 0 ? (p.price - p.cost) / p.price : 0);
export const LOW_MARGIN = 0.5;
export const UNITS = ["cup", "porsi", "pcs", "botol", "pack", "kg"];
