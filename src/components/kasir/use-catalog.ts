"use client";

import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import { BIZ_ID, db } from "@/lib/firebase";
import type { Category, InventoryItem, Product } from "@/lib/pos/types";
import type { Loadable } from "@/components/dashboard/use-dashboard-data";

const biz = () => doc(db, "pos_businesses", BIZ_ID);

export type ProductRow = Product & { id: string };
export type CategoryRow = Category & { id: string };

/** Katalog aktif + kategori, live (harga yang diubah manager langsung terpakai). */
export function useCatalog() {
  const [products, setProducts] = useState<Loadable<ProductRow[]>>({ status: "loading" });
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const retry = () => setAttempt((n) => n + 1);
    const offP = onSnapshot(
      query(collection(biz(), "products"), where("active", "==", true)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Product) }));
        rows.sort((a, b) => a.sku.localeCompare(b.sku));
        setProducts({ status: "ready", data: rows });
      },
      () => setProducts({ status: "error", retry }),
    );
    const offC = onSnapshot(collection(biz(), "categories"), (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Category) }));
      rows.sort((a, b) => a.sortOrder - b.sortOrder);
      setCategories(rows);
    });
    return () => {
      offP();
      offC();
    };
  }, [attempt]);

  return { products, categories };
}

/** Stok satu cabang: productId → qty. Live, jadi stok ikut turun waktu kasir lain checkout. */
export function useStoreStock(storeId: string | null) {
  const [state, setState] = useState<{ storeId: string; stock: Map<string, InventoryItem> } | null>(null);
  useEffect(() => {
    if (!storeId) return;
    return onSnapshot(query(collection(biz(), "inventory"), where("storeId", "==", storeId)), (snap) => {
      const stock = new Map<string, InventoryItem>();
      for (const d of snap.docs) {
        const item = d.data() as InventoryItem;
        stock.set(item.productId, item);
      }
      setState({ storeId, stock });
    });
  }, [storeId]);
  return state && state.storeId === storeId ? state.stock : null;
}
