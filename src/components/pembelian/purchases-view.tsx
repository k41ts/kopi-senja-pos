"use client";

import { MessageCircle, Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { Shell } from "@/components/dashboard/shell";
import { ErrorBlock, Panel, SkeletonRows } from "@/components/dashboard/ui";
import { useStores } from "@/components/dashboard/use-dashboard-data";
import { type Line, LineItems, StatusPill } from "@/components/flow/line-items";
import { waLink } from "@/components/flow/wa";
import { useCatalog } from "@/components/kasir/use-catalog";
import { type PurchaseRow, usePurchases, useSettings, useSuppliers } from "@/components/org/use-records";
import { Field, ListWithPanel, PanelTitle, Segmented, inputCls, primaryBtn, secondaryBtn } from "@/components/side-panel";
import { BIZ_ID, db } from "@/lib/firebase";
import { num, rupiah, shortDate } from "@/lib/format";
import { cancelPurchase, receivePurchase, savePurchase } from "@/lib/pos/flow-service";
import { PosError, jakartaKeys } from "@/lib/pos/pos-service";
import type { Member, PurchaseOrder } from "@/lib/pos/types";

type Sel = { mode: "new" } | { mode: "edit"; id: string } | null;
type Filter = "open" | "received" | "all";
const STATUS: Record<PurchaseOrder["status"], { label: string; tone: "neutral" | "info" | "positive" | "negative" }> = {
  draft: { label: "Draft", tone: "neutral" },
  ordered: { label: "Menunggu barang", tone: "info" },
  received: { label: "Diterima", tone: "positive" },
  cancelled: { label: "Dibatalkan", tone: "negative" },
};
const dateOf = (po: PurchaseRow) => jakartaKeys((po.receivedAt ?? po.orderedAt ?? po.createdAt)?.toDate() ?? new Date()).dateKey;

export function PurchasesView({ member, uid }: { member: Member; uid: string }) {
  const storesState = useStores();
  const stores = useMemo(() => {
    const all = storesState.status === "ready" ? storesState.data : [];
    return member.role === "owner" ? all : all.filter((s) => member.storeIds.includes(s.id));
  }, [storesState, member]);
  const purchases = usePurchases(member.role === "owner" ? null : member.storeIds);
  const [sel, setSel] = useState<Sel>(null);
  const [filter, setFilter] = useState<Filter>("open");
  const close = useCallback(() => setSel(null), []);
  const all = useMemo(() => (purchases.status === "ready" ? purchases.data : []), [purchases]);
  const open = all.filter((p) => p.status === "draft" || p.status === "ordered");
  const rows = filter === "open" ? open : filter === "received" ? all.filter((p) => p.status === "received") : all;

  const month = jakartaKeys().monthKey;
  const waiting = all.filter((p) => p.status === "ordered");
  const spentMonth = all.filter((p) => p.status === "received" && dateOf(p).startsWith(month)).reduce((a, p) => a + p.total, 0);
  const finding =
    purchases.status !== "ready"
      ? null
      : all.length === 0
        ? "Belum ada pesanan pembelian. Barang yang diterima dari PO langsung menambah stok cabang."
        : `${waiting.length ? `${num(waiting.length)} pesanan menunggu barang senilai ${rupiah(waiting.reduce((a, p) => a + p.total, 0))}. ` : "Tidak ada pesanan yang menunggu barang. "}Belanja ke supplier bulan ini ${rupiah(spentMonth)}.`;
  const selected = sel?.mode === "edit" ? (all.find((p) => p.id === sel.id) ?? null) : null;

  const listPanel = (
    <Panel className="overflow-hidden">
      <div className="px-4 pt-4 pb-3">
        <Segmented<Filter>
          label="Status"
          value={filter}
          onChange={setFilter}
          options={[
            { id: "open", label: "Berjalan", n: open.length },
            { id: "received", label: "Diterima" },
            { id: "all", label: "Semua" },
          ]}
        />
      </div>
      {purchases.status === "loading" && <SkeletonRows rows={5} />}
      {purchases.status === "error" && <ErrorBlock what="pesanan pembelian" retry={purchases.retry} />}
      {purchases.status === "ready" && rows.length === 0 && <p className="px-5 pt-1 pb-6 text-muted">{filter === "open" ? "Tidak ada pesanan yang sedang berjalan." : "Belum ada pesanan."}</p>}
      <ul>
        {rows.map((po) => {
          const isSel = sel?.mode === "edit" && sel.id === po.id;
          return (
            <li key={po.id} className="border-t border-rule">
              <button type="button" onClick={() => setSel({ mode: "edit", id: po.id })} aria-expanded={isSel} className={`grid w-full gap-x-6 gap-y-1 px-5 py-3 text-left md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto] ${isSel ? "bg-active" : "hover:bg-[#fafafa]"}`}>
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-medium">{po.supplierName}</span>
                    <StatusPill tone={STATUS[po.status].tone}>{STATUS[po.status].label}</StatusPill>
                  </span>
                  <span className="num block truncate text-muted">
                    {po.number} · {po.storeName.replace("El Robusta - ", "")}
                  </span>
                </span>
                <span className="truncate text-muted">{po.items.map((i) => i.name).join(", ")}</span>
                <span className="num md:text-right">
                  <span className="font-medium">{rupiah(po.total)}</span>
                  <span className="block text-xs text-muted">{shortDate(dateOf(po))}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );

  return (
    <Shell member={member} storeCount={stores.length} current="pembelian">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-2 pb-5 lg:pt-0">
        <div className="min-w-0 max-w-[680px]">
          <h1 className="text-2xl font-medium tracking-[-0.01em]">Pembelian</h1>
          <p className="mt-1 text-muted" aria-live="polite">{finding ?? "Memuat pesanan…"}</p>
        </div>
        <button type="button" onClick={() => setSel({ mode: "new" })} className={`${primaryBtn} flex items-center gap-2`} disabled={!stores.length}>
          <Plus size={16} strokeWidth={2} aria-hidden />
          Buat pesanan
        </button>
      </div>
      <ListWithPanel
        list={listPanel}
        labelledBy="po-title"
        onClose={close}
        width={460}
        panel={
          sel === null ? null : sel.mode === "new" ? (
            <PurchasePanel key="new" po={null} stores={stores} member={member} uid={uid} onClose={close} onSaved={(id) => setSel({ mode: "edit", id })} />
          ) : selected ? (
            <PurchasePanel key={selected.id} po={selected} stores={stores} member={member} uid={uid} onClose={close} onSaved={() => {}} />
          ) : null
        }
      />
    </Shell>
  );
}

function PurchasePanel({
  po, stores, member, uid, onClose, onSaved,
}: {
  po: PurchaseRow | null;
  stores: { id: string; name: string; code: string; city: string }[];
  member: Member;
  uid: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const suppliers = useSuppliers();
  const settings = useSettings();
  const { products } = useCatalog();
  const productList = products.status === "ready" ? products.data : [];
  const editable = !po || po.status === "draft";
  const [storeId, setStoreId] = useState(po?.storeId ?? stores[0]?.id ?? "");
  const [supplierId, setSupplierId] = useState(po?.supplierId ?? "");
  const [lines, setLines] = useState<Line[]>(po ? po.items.map((i) => ({ productId: i.productId, name: i.name, sku: i.sku, qty: i.qty, price: i.cost })) : []);
  const [note, setNote] = useState(po?.note ?? "");
  const [updateCost, setUpdateCost] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const by = { uid, name: member.name };

  const supplierList = suppliers.status === "ready" ? suppliers.data.filter((s) => s.active || s.id === supplierId) : [];
  const supplier = suppliers.status === "ready" ? suppliers.data.find((s) => s.id === (po?.supplierId ?? supplierId)) : undefined;
  const costChanges = po ? po.items.filter((i) => { const p = productList.find((x) => x.id === i.productId); return p && p.cost !== i.cost; }) : [];

  async function run(label: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(label);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof PosError ? e.message : "Gagal menyimpan. Periksa koneksi lalu coba lagi." });
    } finally {
      setBusy(null);
    }
  }

  function save(order: boolean) {
    const store = stores.find((s) => s.id === storeId);
    const sup = supplierList.find((s) => s.id === supplierId);
    if (!store) return setMsg({ ok: false, text: "Pilih cabang." });
    if (!sup) return setMsg({ ok: false, text: "Pilih supplier." });
    if (lines.some((l) => l.qty <= 0)) return setMsg({ ok: false, text: "Isi jumlah setiap produk." });
    return run(
      order ? "order" : "draft",
      async () => {
        const id = await savePurchase(
          db, BIZ_ID,
          { store, supplier: { id: sup.id, name: sup.name }, items: lines.map((l) => ({ productId: l.productId, name: l.name, sku: l.sku, qty: l.qty, cost: l.price ?? 0 })), note },
          by, { id: po?.id, order },
        );
        if (!po) onSaved(id);
      },
      order ? "Pesanan dicatat. Tandai diterima saat barang datang." : "Draft tersimpan.",
    );
  }

  const waText = po && supplier?.phone
    ? `Halo ${supplier.contact || supplier.name}, kami dari ${settings.status === "ready" ? settings.data.businessName : "El Robusta"} cabang ${po.storeName.replace("El Robusta - ", "")} mau pesan:\n${po.items.map((i) => `- ${i.qty} ${i.name}`).join("\n")}\n\nNo. pesanan ${po.number}. Terima kasih.`
    : null;

  return (
    <div className="flex h-full flex-col">
      <PanelTitle
        id="po-title"
        title={po ? po.number : "Pesanan pembelian baru"}
        sub={po ? <StatusPill tone={STATUS[po.status].tone}>{STATUS[po.status].label}</StatusPill> : "Barang masuk ke stok cabang saat ditandai diterima."}
        onClose={onClose}
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        {editable ? (
          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="po-store" label="Untuk cabang">
                <select id="po-store" className={inputCls} value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                  {stores.map((s) => <option key={s.id} value={s.id}>{s.city}</option>)}
                </select>
              </Field>
              <Field id="po-sup" label="Supplier">
                <select id="po-sup" className={inputCls} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                  <option value="">{suppliers.status === "loading" ? "Memuat…" : "Pilih supplier"}</option>
                  {supplierList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
            </div>
            {suppliers.status === "ready" && suppliers.data.length === 0 && (
              <p className="text-muted">Belum ada supplier. <Link href="/supplier" className="text-ink underline underline-offset-2">Tambah supplier</Link> dulu.</p>
            )}
            <div>
              <p className="font-medium">Barang</p>
              <p className="text-xs text-muted">Harga beli awalnya diambil dari HPP produk; ubah kalau harga supplier berbeda.</p>
              <div className="mt-2">
                <LineItems lines={lines} onChange={setLines} products={productList} price={{ label: "Harga beli", initial: (p) => p.cost }} />
              </div>
            </div>
            <Field id="po-note" label="Catatan">
              <input id="po-note" className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Misalnya: kirim sebelum jam 10 pagi" />
            </Field>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={primaryBtn} disabled={!!busy || !lines.length} onClick={() => save(true)}>{busy === "order" ? "Menyimpan…" : "Pesan ke supplier"}</button>
              <button type="button" className={secondaryBtn} disabled={!!busy || !lines.length} onClick={() => save(false)}>{busy === "draft" ? "Menyimpan…" : "Simpan draft"}</button>
              {po && <button type="button" className={secondaryBtn} disabled={!!busy} onClick={() => run("cancel", () => cancelPurchase(db, BIZ_ID, po.id), "Draft dibatalkan.")}>Batalkan</button>}
            </div>
          </div>
        ) : (
          po && (
            <div className="grid gap-4">
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
                <dt className="text-muted">Supplier</dt>
                <dd>{po.supplierName}{supplier?.phone && <span className="num text-muted"> · {supplier.phone}</span>}</dd>
                <dt className="text-muted">Cabang</dt>
                <dd>{po.storeName.replace("El Robusta - ", "")}</dd>
                <dt className="text-muted">Dibuat</dt>
                <dd>{po.createdByName}{po.createdAt && `, ${shortDate(jakartaKeys(po.createdAt.toDate()).dateKey)}`}</dd>
                {po.receivedAt && (<><dt className="text-muted">Diterima</dt><dd>{po.receivedByName}, {shortDate(jakartaKeys(po.receivedAt.toDate()).dateKey)}</dd></>)}
                {po.note && (<><dt className="text-muted">Catatan</dt><dd>{po.note}</dd></>)}
              </dl>
              <LineItems lines={po.items.map((i) => ({ productId: i.productId, name: i.name, sku: i.sku, qty: i.qty, price: i.cost }))} onChange={() => {}} products={[]} price={{ label: "Harga beli", initial: () => 0 }} disabled />
              {po.status === "ordered" && (
                <>
                  {member.role === "owner" && costChanges.length > 0 && (
                    <label className="flex items-start gap-3 rounded-md bg-raised px-3 py-2.5">
                      <input type="checkbox" className="mt-1 accent-ink" checked={updateCost} onChange={(e) => setUpdateCost(e.target.checked)} />
                      <span>
                        Perbarui HPP {num(costChanges.length)} produk dengan harga beli ini
                        <span className="block text-xs text-muted">{costChanges.map((i) => { const p = productList.find((x) => x.id === i.productId)!; return `${i.name}: ${rupiah(p.cost)} → ${rupiah(i.cost)}`; }).join("; ")}</span>
                      </span>
                    </label>
                  )}
                  {member.role !== "owner" && costChanges.length > 0 && <p className="text-xs text-muted">Harga beli berbeda dari HPP produk. Owner bisa memperbarui HPP di Produk & harga.</p>}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={primaryBtn} disabled={!!busy} onClick={() => run("receive", () => receivePurchase(db, BIZ_ID, po.id, by, updateCost), `Barang diterima. Stok ${po.storeName.replace("El Robusta - ", "")} sudah bertambah.`)}>
                      {busy === "receive" ? "Memproses…" : "Tandai barang diterima"}
                    </button>
                    {waText && supplier && (
                      <a href={waLink(supplier.phone, waText)} target="_blank" rel="noreferrer" className={`${secondaryBtn} flex items-center gap-2`}>
                        <MessageCircle size={16} strokeWidth={1.5} aria-hidden />
                        Kirim via WhatsApp
                      </a>
                    )}
                    <button type="button" className={secondaryBtn} disabled={!!busy} onClick={() => run("cancel", () => cancelPurchase(db, BIZ_ID, po.id), "Pesanan dibatalkan.")}>Batalkan pesanan</button>
                  </div>
                </>
              )}
            </div>
          )
        )}
        <p role="status" className={`mt-3 ${msg?.ok === false ? "text-[var(--pill-negative-ink)]" : "text-muted"}`}>{msg?.text}</p>
      </div>
    </div>
  );
}
