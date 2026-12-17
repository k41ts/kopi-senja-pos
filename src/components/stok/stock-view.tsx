"use client";

import { useCallback, useMemo, useState } from "react";
import { Shell } from "@/components/dashboard/shell";
import { ErrorBlock, Panel, SkeletonRows } from "@/components/dashboard/ui";
import { useStores } from "@/components/dashboard/use-dashboard-data";
import { useCatalog } from "@/components/kasir/use-catalog";
import { ListWithPanel, SearchBox, Segmented } from "@/components/side-panel";
import { jamWib, num, shortDate } from "@/lib/format";
import { jakartaKeys } from "@/lib/pos/pos-service";
import { MOVEMENT_LABEL } from "@/lib/pos/stock-service";
import type { Member, MovementType } from "@/lib/pos/types";
import { useMediaQuery } from "@/lib/use-media";
import { Change, StatusText, StockDetail } from "./stock-detail";
import { type InvRow, type StockStatus, stockStatus, useMovements, useStoreInventory } from "./use-stock";

type Tab = "now" | "history";
type StatusFilter = "all" | "attention" | "out";
type HistoryFilter = "manual" | "sale" | "void" | "all";

const HISTORY_TYPES: Record<HistoryFilter, MovementType[] | undefined> = {
  manual: ["restock", "adjustment", "transfer_in", "transfer_out"],
  sale: ["sale"],
  void: ["void"],
  all: undefined,
};
const RANK: Record<StockStatus, number> = { out: 0, low: 1, ok: 2 };

function History({ storeId, cityName }: { storeId: string; cityName: string }) {
  const [filter, setFilter] = useState<HistoryFilter>("manual");
  const moves = useMovements(storeId, { types: HISTORY_TYPES[filter], count: 60 });
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-5 pt-4 pb-3">
        <Segmented<HistoryFilter>
          label="Jenis pergerakan"
          value={filter}
          onChange={setFilter}
          options={[
            { id: "manual", label: "Restock & koreksi" },
            { id: "sale", label: "Penjualan" },
            { id: "void", label: "Pembatalan" },
            { id: "all", label: "Semua" },
          ]}
        />
      </div>
      {moves.status === "loading" && (
        <div className="px-5 pb-5">
          <SkeletonRows rows={8} />
        </div>
      )}
      {moves.status === "error" && (
        <div className="px-5 pb-5">
          <ErrorBlock what="riwayat" retry={moves.retry} />
        </div>
      )}
      {moves.status === "ready" && moves.data.length === 0 && (
        <p className="mx-5 mb-5 rounded-md border border-dashed border-control px-3 py-8 text-center text-muted">Belum ada pergerakan jenis ini di {cityName}.</p>
      )}
      {moves.status === "ready" && moves.data.length > 0 && (
        <>
          <ul className="num">
            {moves.data.map((m) => {
              const at = m.createdAt?.toDate();
              return (
                <li key={m.id} className="flex items-start justify-between gap-4 border-t border-rule px-5 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate">
                      <span className="font-medium">{m.productName}</span> · {MOVEMENT_LABEL[m.type]}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      {at ? `${shortDate(jakartaKeys(at).dateKey)} ${jamWib(at)}` : "baru saja"} · {m.byName}
                      {m.note ? ` · ${m.note}` : ""}
                    </span>
                  </span>
                  <span className="flex-none text-right">
                    <Change n={m.qtyChange} />
                    <span className="block text-xs text-muted">sisa {num(m.qtyAfter)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="border-t border-rule px-5 py-3 text-xs text-muted">{num(moves.data.length)} pergerakan terakhir</p>
        </>
      )}
    </>
  );
}

export function StockView({ member, uid }: { member: Member; uid: string }) {
  const isOwner = member.role === "owner";
  const storesState = useStores();
  const stores = useMemo(() => {
    if (storesState.status !== "ready") return [];
    return isOwner ? storesState.data : storesState.data.filter((s) => member.storeIds.includes(s.id));
  }, [storesState, isOwner, member.storeIds]);
  const [pickedStore, setPickedStore] = useState<string | null>(null);
  const storeId = pickedStore ?? stores[0]?.id ?? null;
  const store = stores.find((s) => s.id === storeId);

  const inv = useStoreInventory(storeId);
  const { products, categories } = useCatalog();
  const [tab, setTab] = useState<Tab>("now");
  const [status, setStatus] = useState<StatusFilter>("attention");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const desktopTable = useMediaQuery("(min-width: 768px)");

  // hanya produk yang masih dijual; kategori diambil dari katalog
  const rows = useMemo(() => {
    if (inv.status !== "ready" || products.status !== "ready") return [];
    const byId = new Map(products.data.map((p) => [p.id, p]));
    return inv.data
      .filter((i) => byId.has(i.productId))
      .map((i) => ({ ...i, categoryId: byId.get(i.productId)!.categoryId, categoryName: byId.get(i.productId)!.categoryName, unit: byId.get(i.productId)!.unit }));
  }, [inv, products]);

  const counts = {
    all: rows.length,
    attention: rows.filter((r) => stockStatus(r) !== "ok").length,
    out: rows.filter((r) => stockStatus(r) === "out").length,
  };
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter(
        (r) =>
          (status === "all" || (status === "out" ? stockStatus(r) === "out" : stockStatus(r) !== "ok")) &&
          (category === "all" || r.categoryId === category) &&
          (!q || r.productName.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q)),
      )
      .sort((a, b) => RANK[stockStatus(a)] - RANK[stockStatus(b)] || a.qty / Math.max(a.minQty, 1) - b.qty / Math.max(b.minQty, 1) || a.sku.localeCompare(b.sku));
  }, [rows, status, category, search]);

  const selectedItem: InvRow | null = rows.find((r) => r.productId === selected) ?? null;
  const close = useCallback(() => setSelected(null), []);
  const ready = inv.status === "ready" && products.status === "ready";
  const cityName = store?.city ?? "";
  const finding = !ready
    ? null
    : counts.attention === 0
      ? `Semua ${num(rows.length)} produk di ${cityName} di atas batas minimum.`
      : `${num(counts.attention)} dari ${num(rows.length)} produk di ${cityName} perlu diisi ulang${counts.out ? `, ${num(counts.out)} sudah habis` : ""}. Yang paling mendesak: ${[...rows]
          .filter((r) => stockStatus(r) !== "ok")
          .sort((a, b) => a.qty / Math.max(a.minQty, 1) - b.qty / Math.max(b.minQty, 1))
          .slice(0, 2)
          .map((r) => r.productName)
          .join(" dan ")}.`;

  const list = (
    <Panel className="overflow-hidden">
      <div role="tablist" aria-label="Tampilan stok" className="flex gap-4 border-b border-rule px-5">
        {(
          [
            ["now", "Stok sekarang"],
            ["history", "Riwayat pergerakan"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`-mb-px h-11 border-b-2 font-medium transition-colors ${tab === id ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "history" && storeId && <History key={storeId} storeId={storeId} cityName={cityName} />}

      {tab === "now" && (
        <>
          <div className="flex flex-wrap items-center gap-2 px-5 pt-4 pb-3">
            <SearchBox id="st-search" value={search} onChange={setSearch} placeholder="Cari produk atau SKU" />
            <label htmlFor="st-cat" className="sr-only">
              Kategori
            </label>
            <select id="st-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="h-9 rounded-md border border-control bg-surface px-2 outline-none focus:border-ink">
              <option value="all">Semua kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <Segmented<StatusFilter>
              label="Status stok"
              value={status}
              onChange={setStatus}
              options={[
                { id: "attention", label: "Perlu diisi", n: counts.attention },
                { id: "out", label: "Habis", n: counts.out },
                { id: "all", label: "Semua", n: counts.all },
              ]}
            />
          </div>
          {!ready && inv.status !== "error" && (
            <div className="px-5 pb-5">
              <SkeletonRows rows={8} />
            </div>
          )}
          {inv.status === "error" && (
            <div className="px-5 pb-5">
              <ErrorBlock what="stok" retry={inv.retry} />
            </div>
          )}
          {ready && visible.length === 0 && (
            <p className="mx-5 mb-5 rounded-md border border-dashed border-control px-3 py-8 text-center text-muted">
              {status !== "all" && !search && category === "all" ? "Tidak ada yang perlu diisi ulang. " : "Tidak ada produk yang cocok. "}
              <button type="button" onClick={() => setStatus("all")} className="font-medium text-ink hover:underline">
                Lihat semua stok
              </button>
            </p>
          )}
          {visible.length > 0 && desktopTable && (
            <table className="num w-full">
              <caption className="sr-only">Stok {cityName}</caption>
              <thead>
                <tr className="border-y border-rule text-left text-xs text-muted">
                  <th className="py-2 pl-5 font-normal">Produk</th>
                  <th className="py-2 font-normal">Kategori</th>
                  <th className="py-2 text-right font-normal">Stok</th>
                  <th className="py-2 text-right font-normal">Minimum</th>
                  <th className="w-[180px] py-2 pl-6 font-normal">Terhadap minimum</th>
                  <th className="py-2 pr-5 font-normal">Status</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const ratio = Math.min(r.qty / Math.max(r.minQty * 3, 1), 1);
                  const st = stockStatus(r);
                  return (
                    <tr key={r.id} onClick={() => setSelected(r.productId)} className={`cursor-pointer border-b border-rule last:border-b-0 ${selected === r.productId ? "bg-active" : "hover:bg-[#fafafa]"}`}>
                      <td className="py-2.5 pl-5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(r.productId);
                          }}
                          aria-expanded={selected === r.productId}
                          className="text-left font-medium hover:underline"
                        >
                          {r.productName}
                        </button>
                        <span className="block text-xs text-muted">{r.sku}</span>
                      </td>
                      <td className="py-2.5">{r.categoryName}</td>
                      <td className="py-2.5 text-right font-medium">
                        {num(r.qty)} <span className="font-normal text-muted">{r.unit}</span>
                      </td>
                      <td className="py-2.5 text-right text-muted">{num(r.minQty)}</td>
                      <td className="py-2.5 pl-6" aria-hidden>
                        <div className="relative h-1.5 w-full rounded-full bg-raised">
                          <div
                            className="absolute inset-y-0 left-0 rounded-full"
                            style={{ width: `${ratio * 100}%`, background: st === "ok" ? "#a8a8a8" : st === "low" ? "var(--pill-warning-ink)" : "var(--color-negative)" }}
                          />
                          <div className="absolute -top-1 bottom-[-4px] w-px bg-ink" style={{ left: "33.33%" }} />
                        </div>
                      </td>
                      <td className="py-2.5 pr-5">
                        <StatusText item={r} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {visible.length > 0 && !desktopTable && (
            <ul className="num">
              {visible.map((r) => (
                <li key={r.id} className="border-t border-rule first:border-t-0">
                  <button type="button" onClick={() => setSelected(r.productId)} className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left active:bg-active">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{r.productName}</span>
                      <span className="block text-xs text-muted">
                        {r.sku} · min. {num(r.minQty)}
                      </span>
                    </span>
                    <span className="flex flex-none flex-col items-end gap-0.5">
                      <span className="font-medium">
                        {num(r.qty)} <span className="font-normal text-muted">{r.unit}</span>
                      </span>
                      <StatusText item={r} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {visible.length > 0 && (
            <p className="border-t border-rule px-5 py-3 text-xs text-muted">
              {num(visible.length)} produk · garis tegak = batas minimum, batang penuh = 3× minimum
            </p>
          )}
        </>
      )}
    </Panel>
  );

  return (
    <Shell member={member} storeCount={storesState.status === "ready" ? storesState.data.length : 0} current="stok">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-2 pb-5 lg:pt-0">
        <div className="min-w-0 max-w-[680px]">
          <h1 className="text-2xl font-medium tracking-[-0.01em]">Stok</h1>
          <p className="mt-1 text-muted" aria-live="polite">
            {finding ?? "Memuat stok…"}
          </p>
        </div>
        {stores.length > 1 && (
          <div>
            <label htmlFor="st-store" className="sr-only">
              Cabang
            </label>
            <select
              id="st-store"
              value={storeId ?? ""}
              onChange={(e) => {
                setPickedStore(e.target.value);
                setSelected(null);
              }}
              className="h-9 rounded-md border border-control bg-surface px-2 font-medium outline-none focus:border-ink"
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.city}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <ListWithPanel
        list={list}
        labelledBy="stock-detail-title"
        onClose={close}
        panel={selectedItem && store ? <StockDetail key={`${storeId}-${selectedItem.productId}`} item={selectedItem} storeName={store.city} member={member} uid={uid} onClose={close} /> : null}
      />
    </Shell>
  );
}
