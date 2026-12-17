"use client";

import { ArrowRight, Plus } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Shell } from "@/components/dashboard/shell";
import { ErrorBlock, Panel, SkeletonRows } from "@/components/dashboard/ui";
import { type StoreRow, useStores } from "@/components/dashboard/use-dashboard-data";
import { type Line, LineItems, StatusPill } from "@/components/flow/line-items";
import { useCatalog, useStoreStock } from "@/components/kasir/use-catalog";
import { type TransferRow, useTransfers } from "@/components/org/use-records";
import { Field, ListWithPanel, PanelTitle, Segmented, inputCls, primaryBtn, secondaryBtn } from "@/components/side-panel";
import { BIZ_ID, db } from "@/lib/firebase";
import { num, shortDate } from "@/lib/format";
import { sendTransfer, settleTransfer } from "@/lib/pos/flow-service";
import { PosError, jakartaKeys } from "@/lib/pos/pos-service";
import type { Member, Transfer } from "@/lib/pos/types";

type Sel = { mode: "new" } | { mode: "edit"; id: string } | null;
type Filter = "transit" | "all";
const STATUS: Record<Transfer["status"], { label: string; tone: "info" | "positive" | "negative" }> = {
  sent: { label: "Dalam perjalanan", tone: "info" },
  received: { label: "Diterima", tone: "positive" },
  cancelled: { label: "Dibatalkan", tone: "negative" },
};
const short = (name: string) => name.replace("El Robusta - ", "");
const day = (t: TransferRow) => jakartaKeys((t.receivedAt ?? t.sentAt)?.toDate() ?? new Date()).dateKey;

export function TransfersView({ member, uid }: { member: Member; uid: string }) {
  const storesState = useStores();
  const allStores = useMemo(() => (storesState.status === "ready" ? storesState.data : []), [storesState]);
  const mine = useMemo(() => (member.role === "owner" ? allStores : allStores.filter((s) => member.storeIds.includes(s.id))), [allStores, member]);
  const transfers = useTransfers(member.role === "owner" ? null : member.storeIds);
  const [sel, setSel] = useState<Sel>(null);
  const [filter, setFilter] = useState<Filter>("transit");
  const close = useCallback(() => setSel(null), []);
  const all = useMemo(() => (transfers.status === "ready" ? transfers.data : []), [transfers]);
  const transit = all.filter((t) => t.status === "sent");
  const rows = filter === "transit" ? transit : all;
  const canAccess = (id: string) => member.role === "owner" || member.storeIds.includes(id);
  const toReceive = transit.filter((t) => canAccess(t.toStoreId));

  const finding =
    transfers.status !== "ready"
      ? null
      : all.length === 0
        ? "Belum ada transfer. Pindahkan stok dari cabang yang berlebih ke cabang yang menipis."
        : transit.length
          ? `${num(transit.length)} kiriman masih dalam perjalanan${toReceive.length && member.role !== "owner" ? `, ${num(toReceive.length)} menunggu diterima cabang Anda` : ""}. Stok tujuan bertambah setelah kiriman ditandai diterima.`
          : "Semua kiriman sudah diterima.";
  const selected = sel?.mode === "edit" ? (all.find((t) => t.id === sel.id) ?? null) : null;

  const listPanel = (
    <Panel className="overflow-hidden">
      <div className="px-4 pt-4 pb-3">
        <Segmented<Filter> label="Status" value={filter} onChange={setFilter} options={[{ id: "transit", label: "Dalam perjalanan", n: transit.length }, { id: "all", label: "Semua" }]} />
      </div>
      {transfers.status === "loading" && <SkeletonRows rows={4} />}
      {transfers.status === "error" && <ErrorBlock what="transfer" retry={transfers.retry} />}
      {transfers.status === "ready" && rows.length === 0 && <p className="px-5 pt-1 pb-6 text-muted">{filter === "transit" ? "Tidak ada kiriman yang sedang dalam perjalanan." : "Belum ada transfer."}</p>}
      <ul>
        {rows.map((t) => {
          const isSel = sel?.mode === "edit" && sel.id === t.id;
          return (
            <li key={t.id} className="border-t border-rule">
              <button type="button" onClick={() => setSel({ mode: "edit", id: t.id })} aria-expanded={isSel} className={`grid w-full gap-x-6 gap-y-1 px-5 py-3 text-left md:grid-cols-[minmax(0,1.8fr)_minmax(0,1.2fr)_auto] ${isSel ? "bg-active" : "hover:bg-[#fafafa]"}`}>
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="flex items-center gap-1.5 font-medium whitespace-nowrap">
                      {short(t.fromStoreName)} <ArrowRight size={14} aria-label="ke" /> {short(t.toStoreName)}
                    </span>
                    <StatusPill tone={STATUS[t.status].tone}>{STATUS[t.status].label}</StatusPill>
                  </span>
                  <span className="num block text-muted">{t.number}</span>
                </span>
                <span className="truncate text-muted">{t.items.map((i) => `${i.qty} ${i.name}`).join(", ")}</span>
                <span className="num text-muted md:text-right">{shortDate(day(t))}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );

  return (
    <Shell member={member} storeCount={mine.length} current="transfer">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-2 pb-5 lg:pt-0">
        <div className="min-w-0 max-w-[680px]">
          <h1 className="text-2xl font-medium tracking-[-0.01em]">Transfer stok</h1>
          <p className="mt-1 text-muted" aria-live="polite">{finding ?? "Memuat transfer…"}</p>
        </div>
        <button type="button" onClick={() => setSel({ mode: "new" })} className={`${primaryBtn} flex items-center gap-2`} disabled={allStores.length < 2 || !mine.length}>
          <Plus size={16} strokeWidth={2} aria-hidden />
          Kirim stok
        </button>
      </div>
      <ListWithPanel
        list={listPanel}
        labelledBy="trf-title"
        onClose={close}
        width={440}
        panel={
          sel === null ? null : sel.mode === "new" ? (
            <NewTransfer key="new" from={mine} to={allStores} member={member} uid={uid} onClose={close} onSent={(id) => setSel({ mode: "edit", id })} />
          ) : selected ? (
            <TransferDetail key={selected.id} t={selected} canReceive={canAccess(selected.toStoreId)} canCancel={canAccess(selected.fromStoreId)} member={member} uid={uid} onClose={close} />
          ) : null
        }
      />
    </Shell>
  );
}

function NewTransfer({ from, to, member, uid, onClose, onSent }: { from: StoreRow[]; to: StoreRow[]; member: Member; uid: string; onClose: () => void; onSent: (id: string) => void }) {
  const [fromId, setFromId] = useState(from[0]?.id ?? "");
  const [toId, setToId] = useState(to.find((s) => s.id !== from[0]?.id)?.id ?? "");
  const [lines, setLines] = useState<Line[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const { products } = useCatalog();
  const stock = useStoreStock(fromId || null);
  const stockOf = (id: string) => (stock ? (stock.get(id)?.qty ?? 0) : null);
  const over = lines.some((l) => { const s = stockOf(l.productId); return s !== null && l.qty > s; });

  async function send() {
    const a = from.find((s) => s.id === fromId);
    const b = to.find((s) => s.id === toId);
    if (!a || !b || a.id === b.id) return setErr("Pilih cabang asal dan tujuan yang berbeda.");
    if (lines.some((l) => l.qty <= 0)) return setErr("Isi jumlah setiap produk.");
    setBusy(true);
    setErr("");
    try {
      const res = await sendTransfer(db, BIZ_ID, { from: a, to: b, items: lines.map(({ productId, name, sku, qty }) => ({ productId, name, sku, qty })), note }, { uid, name: member.name });
      onSent(res.id);
    } catch (e) {
      setErr(e instanceof PosError ? e.message : "Gagal mengirim. Periksa koneksi lalu coba lagi.");
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <PanelTitle id="trf-title" title="Kirim stok ke cabang lain" sub="Stok asal langsung berkurang; stok tujuan bertambah saat diterima." onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-4">
            <Field id="trf-from" label="Dari">
              <select id="trf-from" className={inputCls} value={fromId} onChange={(e) => { setFromId(e.target.value); setLines([]); }}>
                {from.map((s) => <option key={s.id} value={s.id}>{s.city}</option>)}
              </select>
            </Field>
            <Field id="trf-to" label="Ke">
              <select id="trf-to" className={inputCls} value={toId} onChange={(e) => setToId(e.target.value)}>
                <option value="">Pilih cabang</option>
                {to.filter((s) => s.id !== fromId).map((s) => <option key={s.id} value={s.id}>{s.city}</option>)}
              </select>
            </Field>
          </div>
          <div>
            <p className="font-medium">Barang</p>
            <div className="mt-1">
              <LineItems lines={lines} onChange={setLines} products={products.status === "ready" ? products.data : []} stockOf={stockOf} />
            </div>
          </div>
          <Field id="trf-note" label="Catatan">
            <input id="trf-note" className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Misalnya: dibawa kurir Gojek" />
          </Field>
          <div>
            <button type="button" className={primaryBtn} onClick={send} disabled={busy || !lines.length || over || !toId}>{busy ? "Mengirim…" : "Kirim stok"}</button>
            {err && <p role="alert" className="mt-2 text-[var(--pill-negative-ink)]">{err}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function TransferDetail({ t, canReceive, canCancel, member, uid, onClose }: { t: TransferRow; canReceive: boolean; canCancel: boolean; member: Member; uid: string; onClose: () => void }) {
  const [busy, setBusy] = useState<"receive" | "cancel" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function settle(receive: boolean) {
    setBusy(receive ? "receive" : "cancel");
    setMsg(null);
    try {
      await settleTransfer(db, BIZ_ID, t.id, { uid, name: member.name }, receive);
      setMsg({ ok: true, text: receive ? `Diterima. Stok ${short(t.toStoreName)} sudah bertambah.` : `Dibatalkan. Stok kembali ke ${short(t.fromStoreName)}.` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof PosError ? e.message : "Gagal menyimpan. Coba lagi." });
    } finally {
      setBusy(null);
    }
  }
  const at = (d?: { toDate: () => Date }) => (d ? shortDate(jakartaKeys(d.toDate()).dateKey) : "");
  return (
    <div className="flex h-full flex-col">
      <PanelTitle id="trf-title" title={t.number} sub={<StatusPill tone={STATUS[t.status].tone}>{STATUS[t.status].label}</StatusPill>} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
          <dt className="text-muted">Dari</dt>
          <dd>{short(t.fromStoreName)}</dd>
          <dt className="text-muted">Ke</dt>
          <dd>{short(t.toStoreName)}</dd>
          <dt className="text-muted">Dikirim</dt>
          <dd>{t.sentByName}, {at(t.sentAt)}</dd>
          {t.receivedAt && (<><dt className="text-muted">Diterima</dt><dd>{t.receivedByName}, {at(t.receivedAt)}</dd></>)}
          {t.note && (<><dt className="text-muted">Catatan</dt><dd>{t.note}</dd></>)}
        </dl>
        <ul className="num mt-4">
          {t.items.map((i) => (
            <li key={i.productId} className="flex justify-between gap-3 border-t border-rule py-2 first:border-t-0">
              <span className="truncate">{i.name}</span>
              <span className="font-medium">{num(i.qty)}</span>
            </li>
          ))}
        </ul>
        {t.status === "sent" && (
          <div className="mt-4 flex flex-wrap gap-2">
            {canReceive && <button type="button" className={primaryBtn} disabled={!!busy} onClick={() => settle(true)}>{busy === "receive" ? "Memproses…" : "Tandai diterima"}</button>}
            {canCancel && <button type="button" className={secondaryBtn} disabled={!!busy} onClick={() => settle(false)}>{busy === "cancel" ? "Memproses…" : "Batalkan kiriman"}</button>}
          </div>
        )}
        {t.status === "sent" && !canReceive && <p className="mt-3 text-muted">Menunggu cabang {short(t.toStoreName)} mengonfirmasi barang sudah sampai.</p>}
        <p role="status" className={`mt-3 ${msg?.ok === false ? "text-[var(--pill-negative-ink)]" : "text-muted"}`}>{msg?.text}</p>
      </div>
    </div>
  );
}
