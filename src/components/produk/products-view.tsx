"use client";

import { ArrowDown, ArrowUp, Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Shell } from "@/components/dashboard/shell";
import { ErrorBlock, Panel, SkeletonRows } from "@/components/dashboard/ui";
import { useStores } from "@/components/dashboard/use-dashboard-data";
import { useCatalog } from "@/components/kasir/use-catalog";
import { num, pct, rupiah } from "@/lib/format";
import type { InventoryItem, Member } from "@/lib/pos/types";
import { useMediaQuery } from "@/lib/use-media";
import { ProductForm } from "./product-form";
import { LOW_MARGIN, type ProductRow, margin, useAllProducts, useStockByProduct } from "./use-products";

type SortKey = "sku" | "price" | "margin" | "stock";
type StatusFilter = "active" | "inactive" | "all";

function SortHeader({ k, label, sort, setSort, right }: { k: SortKey; label: string; sort: { key: SortKey; dir: 1 | -1 }; setSort: (s: { key: SortKey; dir: 1 | -1 }) => void; right?: boolean }) {
  const on = sort.key === k;
  return (
    <th className={`py-2 font-normal ${right ? "text-right" : ""}`} aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        onClick={() => setSort({ key: k, dir: on ? (sort.dir === 1 ? -1 : 1) : k === "sku" ? 1 : -1 })}
        className={`inline-flex items-center gap-1 hover:text-ink ${on ? "text-ink" : ""}`}
      >
        {label}
        {on && (sort.dir === 1 ? <ArrowUp size={12} aria-hidden /> : <ArrowDown size={12} aria-hidden />)}
      </button>
    </th>
  );
}

function stockOf(items: InventoryItem[] | undefined) {
  const list = items ?? [];
  return { total: list.reduce((a, s) => a + s.qty, 0), low: list.filter((s) => s.isLow).length };
}

export function ProductsView({ member, uid }: { member: Member; uid: string }) {
  const storesState = useStores();
  const stores = storesState.status === "ready" ? storesState.data : [];
  const productsState = useAllProducts();
  const { categories } = useCatalog();
  const stockMap = useStockByProduct();

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState<StatusFilter>("active");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "sku", dir: 1 });
  const [editing, setEditing] = useState<string | "new" | null>(null);

  const products = useMemo(() => (productsState.status === "ready" ? productsState.data : []), [productsState]);
  const active = products.filter((p) => p.active);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = products.filter(
      (p) =>
        (status === "all" || (status === "active") === p.active) &&
        (category === "all" || p.categoryId === category) &&
        (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode === q),
    );
    const val = (p: ProductRow) =>
      sort.key === "price" ? p.price : sort.key === "margin" ? margin(p) : sort.key === "stock" ? stockOf(stockMap?.get(p.id)).total : 0;
    return rows.sort((a, b) => (sort.key === "sku" ? a.sku.localeCompare(b.sku) : val(a) - val(b)) * sort.dir);
  }, [products, search, category, status, sort, stockMap]);

  // Temuan: margin rata-rata tertimbang harga, dan produk yang marginnya di bawah ambang.
  const lowMargin = active.filter((p) => margin(p) < LOW_MARGIN).sort((a, b) => margin(a) - margin(b));
  const avgMargin = active.length ? active.reduce((a, p) => a + margin(p), 0) / active.length : 0;
  const catCount = new Set(active.map((p) => p.categoryId)).size;
  const finding =
    productsState.status !== "ready"
      ? null
      : `${num(active.length)} produk dijual di ${num(catCount)} kategori, margin rata-rata ${pct(avgMargin)}. ${
          lowMargin.length
            ? `${num(lowMargin.length)} produk marginnya di bawah 50%, terendah ${lowMargin[0].name} (${pct(margin(lowMargin[0]))}).`
            : "Semua margin di atas 50%."
        }`;

  const wide = useMediaQuery("(min-width: 1280px)");
  const desktopTable = useMediaQuery("(min-width: 768px)");
  const editingProduct = editing && editing !== "new" ? (products.find((p) => p.id === editing) ?? null) : null;
  const formOpen = editing === "new" || editingProduct !== null;

  useEffect(() => {
    if (!formOpen || wide) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setEditing(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [formOpen, wide]);

  const form = formOpen && categories.length > 0 && (
    <ProductForm
      key={editing ?? "none"}
      product={editingProduct}
      products={products}
      categories={categories}
      stores={stores}
      stock={editingProduct ? (stockMap?.get(editingProduct.id) ?? []) : []}
      member={member}
      uid={uid}
      onClose={() => setEditing(null)}
      onCreated={(id) => {
        setStatus("active");
        setEditing(id);
      }}
    />
  );

  const statusTabs: { id: StatusFilter; label: string; n: number }[] = [
    { id: "active", label: "Dijual", n: active.length },
    { id: "inactive", label: "Nonaktif", n: products.length - active.length },
    { id: "all", label: "Semua", n: products.length },
  ];

  return (
    <Shell member={member} storeCount={stores.length} current="produk">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-2 pb-5 lg:pt-0">
        <div className="min-w-0 max-w-[680px]">
          <h1 className="text-2xl font-medium tracking-[-0.01em]">Produk & harga</h1>
          <p className="mt-1 text-muted">{finding ?? "Memuat produk…"}</p>
        </div>
        <button
          type="button"
          onClick={() => setEditing("new")}
          disabled={categories.length === 0}
          className="flex h-9 items-center gap-2 rounded-md bg-ink px-3.5 font-medium text-white transition-opacity hover:opacity-90 active:opacity-80 disabled:opacity-40"
        >
          <Plus size={16} aria-hidden />
          Tambah produk
        </button>
      </div>

      <div className={wide && formOpen ? "grid grid-cols-[minmax(0,1fr)_400px] items-start gap-3" : ""}>
        <Panel className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 px-5 pt-4 pb-3">
            <div className="relative min-w-[200px] flex-1">
              <Search size={16} strokeWidth={1.5} aria-hidden className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
              <label htmlFor="p-search" className="sr-only">
                Cari nama, SKU, atau barcode
              </label>
              <input
                id="p-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, SKU, atau barcode"
                autoComplete="off"
                className="h-9 w-full rounded-md border border-control bg-surface pr-9 pl-9 outline-none placeholder:text-muted focus:border-ink"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={() => setSearch("")}
                  className="absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 items-center justify-center rounded text-muted hover:text-ink"
                >
                  <X size={14} aria-hidden />
                </button>
              )}
            </div>
            <label htmlFor="p-filter-cat" className="sr-only">
              Kategori
            </label>
            <select
              id="p-filter-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-9 rounded-md border border-control bg-surface px-2 outline-none focus:border-ink"
            >
              <option value="all">Semua kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <div role="radiogroup" aria-label="Status" className="flex rounded-md bg-raised p-0.5">
              {statusTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={status === t.id}
                  onClick={() => setStatus(t.id)}
                  className={`h-8 rounded-[5px] px-3 whitespace-nowrap transition-colors ${
                    status === t.id ? "bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--border)]" : "text-muted hover:text-ink"
                  }`}
                >
                  {t.label} <span className="num text-muted">{num(t.n)}</span>
                </button>
              ))}
            </div>
          </div>

          {productsState.status === "loading" && (
            <div className="px-5 pb-5">
              <SkeletonRows rows={8} />
            </div>
          )}
          {productsState.status === "error" && (
            <div className="px-5 pb-5">
              <ErrorBlock what="produk" retry={productsState.retry} />
            </div>
          )}
          {productsState.status === "ready" && visible.length === 0 && (
            <p className="mx-5 mb-5 rounded-md border border-dashed border-control px-3 py-8 text-center text-muted">
              {status === "inactive" && !search && category === "all" ? "Tidak ada produk nonaktif." : "Tidak ada produk yang cocok."}
            </p>
          )}

          {visible.length > 0 && desktopTable && (
            <table className="num w-full">
              <caption className="sr-only">Daftar produk</caption>
              <thead>
                <tr className="border-y border-rule text-left text-xs text-muted">
                  <th className="py-2 pl-5 font-normal">
                    <SortInline k="sku" label="Produk" sort={sort} setSort={setSort} />
                  </th>
                  <th className="py-2 font-normal">Kategori</th>
                  <SortHeader k="price" label="Harga jual" sort={sort} setSort={setSort} right />
                  <th className="py-2 text-right font-normal">HPP</th>
                  <SortHeader k="margin" label="Margin" sort={sort} setSort={setSort} right />
                  <th className="py-2 pr-5 text-right font-normal">
                    <SortInline k="stock" label="Stok" sort={sort} setSort={setSort} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => {
                  const st = stockOf(stockMap?.get(p.id));
                  const m = margin(p);
                  return (
                    <tr
                      key={p.id}
                      onClick={() => setEditing(p.id)}
                      className={`cursor-pointer border-b border-rule last:border-b-0 ${editing === p.id ? "bg-active" : "hover:bg-[#fafafa]"} ${
                        p.active ? "" : "text-muted"
                      }`}
                    >
                      <td className="py-2.5 pl-5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditing(p.id);
                          }}
                          aria-expanded={editing === p.id}
                          className="text-left font-medium hover:underline"
                        >
                          {p.name}
                        </button>
                        <span className="block text-xs text-muted">
                          {p.sku}
                          {!p.active && " · nonaktif"}
                        </span>
                      </td>
                      <td className="py-2.5">{p.categoryName}</td>
                      <td className="py-2.5 text-right font-medium">{rupiah(p.price)}</td>
                      <td className="py-2.5 text-right text-muted">{rupiah(p.cost)}</td>
                      <td className={`py-2.5 text-right ${m < LOW_MARGIN ? "text-[var(--pill-warning-ink)]" : ""}`}>{pct(m)}</td>
                      <td className="py-2.5 pr-5 text-right">
                        {stockMap ? num(st.total) : "—"}
                        {st.low > 0 && <span className="block text-xs text-[var(--pill-warning-ink)]">{st.low} cabang menipis</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {visible.length > 0 && !desktopTable && (
            <ul className="num">
              {visible.map((p) => {
                const st = stockOf(stockMap?.get(p.id));
                const m = margin(p);
                return (
                  <li key={p.id} className="border-t border-rule first:border-t-0">
                    <button
                      type="button"
                      onClick={() => setEditing(p.id)}
                      className={`flex w-full items-start justify-between gap-3 px-5 py-3 text-left active:bg-active ${p.active ? "" : "text-muted"}`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{p.name}</span>
                        <span className="block text-xs text-muted">
                          {p.sku} · stok {num(st.total)}
                          {st.low > 0 && ` · ${st.low} cabang menipis`}
                          {!p.active && " · nonaktif"}
                        </span>
                      </span>
                      <span className="flex flex-none flex-col items-end">
                        <span className="font-medium">{rupiah(p.price)}</span>
                        <span className={`text-xs ${m < LOW_MARGIN ? "text-[var(--pill-warning-ink)]" : "text-muted"}`}>margin {pct(m)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {visible.length > 0 && (
            <p className="num border-t border-rule px-5 py-3 text-xs text-muted">
              {num(visible.length)} produk · margin = (harga jual − HPP) ÷ harga jual
            </p>
          )}
        </Panel>

        {wide && form && (
          <aside aria-labelledby="product-form-title" className="sticky top-6 h-[calc(100vh-48px)] overflow-hidden rounded-lg border border-border bg-surface">
            {form}
          </aside>
        )}
      </div>

      {!wide && form && (
        <div className="fixed inset-0 z-30 flex justify-end">
          <button type="button" aria-label="Tutup" tabIndex={-1} onClick={() => setEditing(null)} className="absolute inset-0 bg-black/20" />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-form-title"
            className="relative h-full w-full max-w-[440px] bg-surface shadow-[0_0_24px_rgba(0,0,0,0.12)]"
          >
            {form}
          </div>
        </div>
      )}
    </Shell>
  );
}

function SortInline({ k, label, sort, setSort }: { k: SortKey; label: string; sort: { key: SortKey; dir: 1 | -1 }; setSort: (s: { key: SortKey; dir: 1 | -1 }) => void }) {
  const on = sort.key === k;
  return (
    <button
      type="button"
      aria-label={`Urutkan berdasarkan ${label.toLowerCase()}`}
      onClick={() => setSort({ key: k, dir: on ? (sort.dir === 1 ? -1 : 1) : k === "sku" ? 1 : -1 })}
      className={`inline-flex items-center gap-1 hover:text-ink ${on ? "text-ink" : ""}`}
    >
      {label}
      {on && (sort.dir === 1 ? <ArrowUp size={12} aria-hidden /> : <ArrowDown size={12} aria-hidden />)}
    </button>
  );
}
