"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { Shell } from "@/components/dashboard/shell";
import { ErrorBlock, Panel, SkeletonRows } from "@/components/dashboard/ui";
import { useStores } from "@/components/dashboard/use-dashboard-data";
import { StatusPill } from "@/components/flow/line-items";
import { type SupplierRow, usePurchases, useSuppliers } from "@/components/org/use-records";
import { Field, ListWithPanel, PanelTitle, inputCls, primaryBtn, secondaryBtn } from "@/components/side-panel";
import { BIZ_ID, db } from "@/lib/firebase";
import { num, rupiah } from "@/lib/format";
import { type SupplierInput, createSupplier, setSupplierActive, updateSupplier, validateSupplier } from "@/lib/pos/org-service";
import { PosError } from "@/lib/pos/pos-service";
import type { Member } from "@/lib/pos/types";

type Sel = { mode: "new" } | { mode: "edit"; id: string } | null;

export function SuppliersView({ member }: { member: Member; uid: string }) {
  const suppliers = useSuppliers();
  const stores = useStores();
  const purchases = usePurchases(member.role === "owner" ? null : member.storeIds);
  const [sel, setSel] = useState<Sel>(null);
  const close = useCallback(() => setSel(null), []);
  const list = useMemo(() => (suppliers.status === "ready" ? suppliers.data : []), [suppliers]);

  // belanja per supplier dari PO yang sudah diterima
  const spend = useMemo(() => {
    const m = new Map<string, { total: number; open: number }>();
    if (purchases.status !== "ready") return m;
    for (const po of purchases.data) {
      const e = m.get(po.supplierId) ?? { total: 0, open: 0 };
      if (po.status === "received") e.total += po.total;
      if (po.status === "ordered") e.open += 1;
      m.set(po.supplierId, e);
    }
    return m;
  }, [purchases]);

  const active = list.filter((s) => s.active);
  const top = active.reduce<SupplierRow | null>((a, s) => ((spend.get(s.id)?.total ?? 0) > (a ? (spend.get(a.id)?.total ?? 0) : 0) ? s : a), null);
  const finding =
    suppliers.status !== "ready"
      ? null
      : list.length === 0
        ? "Belum ada supplier. Tambahkan supaya pesanan pembelian bisa dibuat."
        : `${num(active.length)} supplier aktif.${top ? ` Belanja terbesar ke ${top.name}: ${rupiah(spend.get(top.id)?.total ?? 0)} dari pesanan yang sudah diterima.` : ""}`;
  const selected = sel?.mode === "edit" ? (list.find((s) => s.id === sel.id) ?? null) : null;

  const listPanel = (
    <Panel className="overflow-hidden">
      {suppliers.status === "loading" && <SkeletonRows rows={4} />}
      {suppliers.status === "error" && <div className="pt-4"><ErrorBlock what="supplier" retry={suppliers.retry} /></div>}
      {suppliers.status === "ready" && list.length === 0 && <p className="px-5 py-6 text-muted">Belum ada supplier.</p>}
      <ul>
        {list.map((s) => {
          const e = spend.get(s.id);
          const isSel = sel?.mode === "edit" && sel.id === s.id;
          return (
            <li key={s.id} className="border-t border-rule first:border-t-0">
              <button type="button" onClick={() => setSel({ mode: "edit", id: s.id })} aria-expanded={isSel} className={`grid w-full gap-x-6 gap-y-1 px-5 py-3.5 text-left md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_minmax(0,1fr)] ${isSel ? "bg-active" : "hover:bg-[#fafafa]"}`}>
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-medium">{s.name}</span>
                    {!s.active && <StatusPill tone="neutral">Nonaktif</StatusPill>}
                  </span>
                  <span className="block truncate text-muted">{s.note || s.address || "—"}</span>
                </span>
                <span className="num min-w-0 truncate text-muted">{[s.contact, s.phone].filter(Boolean).join(" · ") || "Belum ada kontak"}</span>
                <span className="num text-muted md:text-right">
                  {e?.open ? <span className="text-ink">{num(e.open)} pesanan menunggu</span> : e?.total ? rupiah(e.total) : "Belum ada pesanan"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );

  return (
    <Shell member={member} storeCount={stores.status === "ready" ? stores.data.length : 0} current="supplier">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-2 pb-5 lg:pt-0">
        <div className="min-w-0 max-w-[680px]">
          <h1 className="text-2xl font-medium tracking-[-0.01em]">Supplier</h1>
          <p className="mt-1 text-muted" aria-live="polite">{finding ?? "Memuat supplier…"}</p>
        </div>
        <button type="button" onClick={() => setSel({ mode: "new" })} className={`${primaryBtn} flex items-center gap-2`}>
          <Plus size={16} strokeWidth={2} aria-hidden />
          Tambah supplier
        </button>
      </div>
      <ListWithPanel
        list={listPanel}
        labelledBy="sup-title"
        onClose={close}
        panel={
          sel === null ? null : sel.mode === "new" ? (
            <SupplierPanel key="new" supplier={null} onClose={close} onCreated={(id) => setSel({ mode: "edit", id })} />
          ) : selected ? (
            <SupplierPanel key={selected.id} supplier={selected} onClose={close} onCreated={() => {}} />
          ) : null
        }
      />
    </Shell>
  );
}

function SupplierPanel({ supplier, onClose, onCreated }: { supplier: SupplierRow | null; onClose: () => void; onCreated: (id: string) => void }) {
  const [v, setV] = useState<SupplierInput>({
    name: supplier?.name ?? "", contact: supplier?.contact ?? "", phone: supplier?.phone ?? "",
    email: supplier?.email ?? "", address: supplier?.address ?? "", note: supplier?.note ?? "",
  });
  const [errors, setErrors] = useState<ReturnType<typeof validateSupplier>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof SupplierInput, val: string) => { setV((p) => ({ ...p, [k]: val })); setMsg(null); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateSupplier(v);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      if (supplier) {
        await updateSupplier(db, BIZ_ID, supplier.id, v);
        setMsg({ ok: true, text: "Tersimpan." });
      } else onCreated(await createSupplier(db, BIZ_ID, v));
    } catch (err) {
      setMsg({ ok: false, text: err instanceof PosError ? err.message : "Gagal menyimpan. Coba lagi." });
    } finally {
      setBusy(false);
    }
  }
  async function toggle() {
    if (!supplier) return;
    setBusy(true);
    try {
      await setSupplierActive(db, BIZ_ID, supplier.id, !supplier.active);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <PanelTitle id="sup-title" title={supplier ? supplier.name : "Supplier baru"} sub={supplier && !supplier.active ? "Nonaktif: tidak muncul saat membuat pesanan." : undefined} onClose={onClose} />
      <form onSubmit={save} noValidate className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        <div className="grid gap-4">
          <Field id="s-name" label="Nama supplier" error={errors.name}>
            <input id="s-name" className={inputCls} value={v.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!errors.name} autoFocus={!supplier} placeholder="CV Kopi Gayo Nusantara" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="s-contact" label="Nama kontak">
              <input id="s-contact" className={inputCls} value={v.contact} onChange={(e) => set("contact", e.target.value)} />
            </Field>
            <Field id="s-phone" label="Telepon / WhatsApp" error={errors.phone}>
              <input id="s-phone" className={`${inputCls} num`} inputMode="tel" value={v.phone} onChange={(e) => set("phone", e.target.value)} aria-invalid={!!errors.phone} />
            </Field>
          </div>
          <Field id="s-email" label="Email" error={errors.email}>
            <input id="s-email" className={inputCls} type="email" value={v.email} onChange={(e) => set("email", e.target.value)} aria-invalid={!!errors.email} />
          </Field>
          <Field id="s-address" label="Alamat">
            <textarea id="s-address" className={`${inputCls} h-16 py-2`} value={v.address} onChange={(e) => set("address", e.target.value)} />
          </Field>
          <Field id="s-note" label="Yang dipasok" hint="Misalnya: biji kopi arabika, susu, cup & lid.">
            <input id="s-note" className={inputCls} value={v.note} onChange={(e) => set("note", e.target.value)} />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className={primaryBtn} disabled={busy}>{busy ? "Menyimpan…" : supplier ? "Simpan" : "Tambah supplier"}</button>
            {supplier && <button type="button" className={secondaryBtn} onClick={toggle} disabled={busy}>{supplier.active ? "Nonaktifkan" : "Aktifkan lagi"}</button>}
            <p role="status" className={msg?.ok === false ? "text-[var(--pill-negative-ink)]" : "text-muted"}>{msg?.text}</p>
          </div>
          {supplier && (
            <p className="text-muted">
              Buat pesanan ke supplier ini di <Link href="/pembelian" className="text-ink underline underline-offset-2">Pembelian</Link>.
            </p>
          )}
        </div>
      </form>
    </div>
  );
}
