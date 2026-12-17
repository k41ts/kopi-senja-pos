"use client";

import { Plus } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Shell } from "@/components/dashboard/shell";
import { ErrorBlock, Panel, SkeletonRows } from "@/components/dashboard/ui";
import { useLowStock } from "@/components/dashboard/use-dashboard-data";
import { useCatalog } from "@/components/kasir/use-catalog";
import { useAllStores, useMembers } from "@/components/org/use-org";
import { ListWithPanel, primaryBtn } from "@/components/side-panel";
import { num } from "@/lib/format";
import type { Member } from "@/lib/pos/types";
import { StoreForm } from "./store-form";

type Sel = { mode: "new" } | { mode: "edit"; id: string } | null;

export function StoresView({ member }: { member: Member; uid: string }) {
  const stores = useAllStores();
  const members = useMembers();
  const low = useLowStock(null);
  const { products } = useCatalog();
  const [sel, setSel] = useState<Sel>(null);
  const close = useCallback(() => setSel(null), []);

  const list = stores.status === "ready" ? stores.data : [];
  const people = useMemo(() => (members.status === "ready" ? members.data : []), [members]);
  const teamOf = useCallback((id: string) => people.filter((m) => m.storeIds.includes(id)), [people]);
  const lowOf = useMemo(() => {
    const m = new Map<string, number>();
    if (low.status !== "ready" || products.status !== "ready") return m;
    const active = new Set(products.data.map((p) => p.id));
    for (const i of low.data) if (active.has(i.productId)) m.set(i.storeId, (m.get(i.storeId) ?? 0) + 1);
    return m;
  }, [low, products]);

  const active = list.filter((s) => s.active);
  const staff = people.filter((m) => m.active && m.role !== "owner");
  const empty = active.filter((s) => !staff.some((m) => m.storeIds.includes(s.id)));
  const finding =
    stores.status !== "ready" || members.status !== "ready"
      ? null
      : `${num(active.length)} cabang aktif dengan ${num(staff.length)} karyawan${list.length > active.length ? `, ${num(list.length - active.length)} nonaktif` : ""}.${
          empty.length ? ` ${empty.map((s) => s.city).join(" dan ")} belum punya karyawan.` : ""
        }`;

  const selected = sel?.mode === "edit" ? (list.find((s) => s.id === sel.id) ?? null) : null;

  const listPanel = (
    <Panel className="overflow-hidden">
      {stores.status === "loading" && <SkeletonRows rows={3} />}
      {stores.status === "error" && (
        <div className="pt-4">
          <ErrorBlock what="cabang" retry={stores.retry} />
        </div>
      )}
      {stores.status === "ready" && (
        <ul>
          {list.map((s) => {
            const team = teamOf(s.id).filter((m) => m.active && m.role !== "owner");
            const lowN = lowOf.get(s.id) ?? 0;
            const isSel = sel?.mode === "edit" && sel.id === s.id;
            return (
              <li key={s.id} className="border-t border-rule first:border-t-0">
                <button
                  type="button"
                  onClick={() => setSel({ mode: "edit", id: s.id })}
                  aria-expanded={isSel}
                  className={`grid w-full gap-x-6 gap-y-1 px-5 py-4 text-left md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_minmax(0,1fr)] ${isSel ? "bg-active" : "hover:bg-[#fafafa]"}`}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="font-medium">{s.city}</span>
                      <span className="rounded bg-raised px-1.5 text-xs font-medium tracking-wide text-muted">{s.code}</span>
                      {!s.active && (
                        <span className="inline-flex h-5 items-center rounded-full bg-[var(--pill-neutral-bg)] px-2 text-xs font-medium text-[var(--pill-neutral-ink)]">Nonaktif</span>
                      )}
                    </span>
                    <span className="block truncate text-muted">{s.address}</span>
                  </span>
                  <span className="min-w-0 text-muted">
                    {team.length ? (
                      <>
                        <span className="text-ink">{num(team.length)} karyawan</span> · <span className="truncate">{team.map((m) => m.name.split(" ")[0]).join(", ")}</span>
                      </>
                    ) : (
                      "Belum ada karyawan"
                    )}
                  </span>
                  <span className="num text-muted md:text-right">
                    {s.active ? (lowN ? <span className="text-[var(--pill-warning-ink)]">{num(lowN)} stok menipis</span> : "Stok aman") : "—"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );

  return (
    <Shell member={member} storeCount={active.length} current="cabang">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-2 pb-5 lg:pt-0">
        <div className="min-w-0 max-w-[680px]">
          <h1 className="text-2xl font-medium tracking-[-0.01em]">Cabang</h1>
          <p className="mt-1 text-muted" aria-live="polite">
            {finding ?? "Memuat cabang…"}
          </p>
        </div>
        <button type="button" onClick={() => setSel({ mode: "new" })} className={`${primaryBtn} flex items-center gap-2`}>
          <Plus size={16} strokeWidth={2} aria-hidden />
          Tambah cabang
        </button>
      </div>
      <ListWithPanel
        list={listPanel}
        labelledBy="store-form-title"
        onClose={close}
        panel={
          sel === null ? null : sel.mode === "new" ? (
            <StoreForm key="new" store={null} stores={list} team={[]} onClose={close} onCreated={(id) => setSel({ mode: "edit", id })} />
          ) : selected ? (
            <StoreForm key={selected.id} store={selected} stores={list} team={teamOf(selected.id)} onClose={close} onCreated={() => {}} />
          ) : null
        }
      />
    </Shell>
  );
}
