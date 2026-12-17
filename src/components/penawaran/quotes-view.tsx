"use client";

import { FileText, MessageCircle, Plus, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useCallback, useId, useMemo, useState } from "react";
import { Shell } from "@/components/dashboard/shell";
import { ErrorBlock, Panel, SkeletonRows } from "@/components/dashboard/ui";
import { type StoreRow, useStores } from "@/components/dashboard/use-dashboard-data";
import { type Line, LineItems, StatusPill } from "@/components/flow/line-items";
import { waLink } from "@/components/flow/wa";
import { useCatalog } from "@/components/kasir/use-catalog";
import { type QuoteRow, useCustomers, useQuotes, useSettings } from "@/components/org/use-records";
import { Field, ListWithPanel, PanelTitle, Segmented, inputCls, primaryBtn, secondaryBtn } from "@/components/side-panel";
import { BIZ_ID, db } from "@/lib/firebase";
import { longDate, num, rupiah, shortDate } from "@/lib/format";
import { quoteTotals, saveQuote, setQuoteStatus } from "@/lib/pos/flow-service";
import { PosError, jakartaKeys } from "@/lib/pos/pos-service";
import type { Member, Quotation } from "@/lib/pos/types";
import { QuoteDoc } from "./quote-doc";

type Sel = { mode: "new" } | { mode: "edit"; id: string } | null;
type Filter = "open" | "converted" | "all";
const STATUS: Record<Quotation["status"], { label: string; tone: "neutral" | "info" | "positive" | "warning" | "negative" }> = {
  draft: { label: "Draft", tone: "neutral" },
  sent: { label: "Terkirim", tone: "info" },
  accepted: { label: "Disetujui", tone: "warning" },
  rejected: { label: "Ditolak", tone: "negative" },
  converted: { label: "Jadi transaksi", tone: "positive" },
};
const OPEN = new Set<Quotation["status"]>(["draft", "sent", "accepted"]);
const short = (n: string) => n.replace("El Robusta - ", "");

export function QuotesView({ member, uid }: { member: Member; uid: string }) {
  const storesState = useStores();
  const stores = useMemo(() => {
    const all = storesState.status === "ready" ? storesState.data : [];
    return member.role === "owner" ? all : all.filter((s) => member.storeIds.includes(s.id));
  }, [storesState, member]);
  const quotes = useQuotes(member.role === "owner" ? null : member.storeIds);
  const [sel, setSel] = useState<Sel>(null);
  const [filter, setFilter] = useState<Filter>("open");
  const close = useCallback(() => setSel(null), []);
  const all = useMemo(() => (quotes.status === "ready" ? quotes.data : []), [quotes]);
  const today = jakartaKeys().dateKey;
  const open = all.filter((q) => OPEN.has(q.status));
  const rows = filter === "open" ? open : filter === "converted" ? all.filter((q) => q.status === "converted") : all;
  const expired = open.filter((q) => q.validUntil < today);

  const decided = all.filter((q) => q.status === "converted" || q.status === "rejected");
  const won = decided.filter((q) => q.status === "converted");
  const finding =
    quotes.status !== "ready"
      ? null
      : all.length === 0
        ? "Belum ada penawaran. Buat penawaran untuk pesanan kantor, acara, atau reseller, lalu proses di kasir saat disetujui."
        : `${num(open.length)} penawaran masih terbuka senilai ${rupiah(open.reduce((a, q) => a + q.total, 0))}${expired.length ? `, ${num(expired.length)} sudah lewat masa berlaku` : ""}.${decided.length ? ` ${num(won.length)} dari ${num(decided.length)} penawaran yang sudah diputuskan jadi transaksi.` : ""}`;
  const selected = sel?.mode === "edit" ? (all.find((q) => q.id === sel.id) ?? null) : null;

  const listPanel = (
    <Panel className="overflow-hidden">
      <div className="px-4 pt-4 pb-3">
        <Segmented<Filter> label="Status" value={filter} onChange={setFilter} options={[{ id: "open", label: "Terbuka", n: open.length }, { id: "converted", label: "Jadi transaksi" }, { id: "all", label: "Semua" }]} />
      </div>
      {quotes.status === "loading" && <SkeletonRows rows={4} />}
      {quotes.status === "error" && <ErrorBlock what="penawaran" retry={quotes.retry} />}
      {quotes.status === "ready" && rows.length === 0 && <p className="px-5 pt-1 pb-6 text-muted">{filter === "open" ? "Tidak ada penawaran yang terbuka." : "Belum ada penawaran."}</p>}
      <ul>
        {rows.map((q) => {
          const isSel = sel?.mode === "edit" && sel.id === q.id;
          const late = OPEN.has(q.status) && q.validUntil < today;
          return (
            <li key={q.id} className="border-t border-rule">
              <button type="button" onClick={() => setSel({ mode: "edit", id: q.id })} aria-expanded={isSel} className={`grid w-full gap-x-6 gap-y-1 px-5 py-3 text-left md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto] ${isSel ? "bg-active" : "hover:bg-[#fafafa]"}`}>
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-medium">{q.customerName}</span>
                    <StatusPill tone={STATUS[q.status].tone}>{STATUS[q.status].label}</StatusPill>
                  </span>
                  <span className="num block truncate text-muted">{q.number} · {short(q.storeName)}</span>
                </span>
                <span className={`num text-muted ${late ? "text-[var(--pill-warning-ink)]" : ""}`}>
                  {q.status === "converted" ? `Struk ${q.txNumber}` : late ? `Lewat ${shortDate(q.validUntil)}` : `Berlaku s.d. ${shortDate(q.validUntil)}`}
                </span>
                <span className="num font-medium md:text-right">{rupiah(q.total)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );

  return (
    <Shell member={member} storeCount={stores.length} current="penawaran">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-2 pb-5 lg:pt-0">
        <div className="min-w-0 max-w-[680px]">
          <h1 className="text-2xl font-medium tracking-[-0.01em]">Penawaran harga</h1>
          <p className="mt-1 text-muted" aria-live="polite">{finding ?? "Memuat penawaran…"}</p>
        </div>
        <button type="button" onClick={() => setSel({ mode: "new" })} className={`${primaryBtn} flex items-center gap-2`} disabled={!stores.length}>
          <Plus size={16} strokeWidth={2} aria-hidden />
          Buat penawaran
        </button>
      </div>
      <ListWithPanel
        list={listPanel}
        labelledBy="quo-title"
        onClose={close}
        width={480}
        panel={
          sel === null ? null : sel.mode === "new" ? (
            <QuotePanel key="new" quote={null} stores={stores} member={member} uid={uid} onClose={close} onSaved={(id) => setSel({ mode: "edit", id })} />
          ) : selected ? (
            <QuotePanel key={selected.id} quote={selected} stores={stores} member={member} uid={uid} onClose={close} onSaved={() => {}} />
          ) : null
        }
      />
    </Shell>
  );
}

function QuotePanel({ quote, stores, member, uid, onClose, onSaved }: { quote: QuoteRow | null; stores: StoreRow[]; member: Member; uid: string; onClose: () => void; onSaved: (id: string) => void }) {
  const listId = useId();
  const { products } = useCatalog();
  const customers = useCustomers();
  const settings = useSettings();
  const productList = products.status === "ready" ? products.data : [];
  const custList = customers.status === "ready" ? customers.data : [];
  const editable = !quote || quote.status === "draft" || quote.status === "sent";
  const [storeId, setStoreId] = useState(quote?.storeId ?? stores[0]?.id ?? "");
  const [name, setName] = useState(quote?.customerName ?? "");
  const [contact, setContact] = useState(quote?.customerContact ?? "");
  const [lines, setLines] = useState<Line[]>(quote ? quote.items.map((i) => ({ ...i })) : []);
  const [discount, setDiscount] = useState(quote?.discount ? String(quote.discount) : "");
  const [validUntil, setValidUntil] = useState(() => quote?.validUntil ?? jakartaKeys(new Date(Date.now() + 14 * 86_400_000)).dateKey);
  const [note, setNote] = useState(quote?.note ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState(false);
  const linked = custList.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
  const t = quoteTotals(lines.map((l) => ({ ...l, price: l.price ?? 0 })), Number(discount || 0));
  const dirty = !quote || JSON.stringify({ storeId, name, contact, lines, d: Number(discount || 0), validUntil, note }) !== JSON.stringify({ storeId: quote.storeId, name: quote.customerName, contact: quote.customerContact, lines: quote.items, d: quote.discount, validUntil: quote.validUntil, note: quote.note });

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

  function save() {
    const store = stores.find((s) => s.id === storeId);
    if (!store) return setMsg({ ok: false, text: "Pilih cabang." });
    return run("save", async () => {
      const id = await saveQuote(
        db, BIZ_ID,
        {
          store, customerName: name, customerContact: contact || linked?.phone || "",
          ...(linked ? { customerId: linked.id } : {}),
          items: lines.map((l) => ({ productId: l.productId, name: l.name, sku: l.sku, qty: l.qty, price: l.price ?? 0 })),
          discount: Number(discount || 0), validUntil, note,
        },
        { uid, name: member.name }, quote?.id,
      );
      if (!quote) onSaved(id);
    }, "Penawaran tersimpan.");
  }

  const biz = settings.status === "ready" ? settings.data.businessName : "El Robusta";
  const phone = (quote?.customerContact ?? "").replace(/\D/g, "");
  const waText = quote ? `Halo ${quote.customerName}, berikut penawaran harga dari ${biz} (${quote.number}):\n${quote.items.map((i) => `- ${i.qty} ${i.name} @ ${rupiah(i.price)}`).join("\n")}\n${quote.discount ? `Diskon ${rupiah(quote.discount)}\n` : ""}Total ${rupiah(quote.total)}, berlaku sampai ${longDate(quote.validUntil)}.` : "";

  return (
    <div className="flex h-full flex-col">
      <PanelTitle id="quo-title" title={quote ? quote.number : "Penawaran baru"} sub={quote ? <StatusPill tone={STATUS[quote.status].tone}>{STATUS[quote.status].label}</StatusPill> : "Harga boleh berbeda dari harga menu; kasir memakai harga ini saat memproses."} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="q-name" label="Untuk" hint={linked ? "Terhubung ke data pelanggan." : "Nama orang atau perusahaan."}>
              <input id="q-name" list={listId} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} disabled={!editable} placeholder="PT Maju Jaya" />
              <datalist id={listId}>{custList.slice(0, 200).map((c) => <option key={c.id} value={c.name} />)}</datalist>
            </Field>
            <Field id="q-contact" label="Kontak (HP/email)">
              <input id="q-contact" className={inputCls} value={contact} onChange={(e) => setContact(e.target.value)} disabled={!editable} placeholder={linked?.phone || ""} />
            </Field>
            <Field id="q-store" label="Cabang yang melayani">
              <select id="q-store" className={inputCls} value={storeId} onChange={(e) => setStoreId(e.target.value)} disabled={!editable}>
                {stores.map((s) => <option key={s.id} value={s.id}>{s.city}</option>)}
              </select>
            </Field>
            <Field id="q-valid" label="Berlaku sampai">
              <input id="q-valid" type="date" className={inputCls} value={validUntil} min={jakartaKeys().dateKey} onChange={(e) => setValidUntil(e.target.value)} disabled={!editable} />
            </Field>
          </div>
          <div>
            <p className="font-medium">Produk</p>
            <div className="mt-1">
              <LineItems lines={lines} onChange={setLines} products={productList} price={{ label: "Harga", initial: (p) => p.price }} disabled={!editable} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="q-disc" label="Diskon (Rp)">
              <input id="q-disc" className={`${inputCls} num`} inputMode="numeric" value={discount ? num(Number(discount)) : ""} onChange={(e) => setDiscount(e.target.value.replace(/\D/g, ""))} disabled={!editable} />
            </Field>
            <div className="num self-end rounded-md bg-raised px-4 py-2.5">
              <p className="flex justify-between font-medium"><span>Total penawaran</span><span>{rupiah(t.total)}</span></p>
            </div>
          </div>
          <Field id="q-note" label="Catatan" hint="Misalnya: termasuk antar ke kantor, pembayaran DP 50%.">
            <textarea id="q-note" className={`${inputCls} h-20 py-2`} value={note} onChange={(e) => setNote(e.target.value)} disabled={!editable} />
          </Field>

          <div className="flex flex-wrap gap-2">
            {editable && (
              <button type="button" className={primaryBtn} disabled={!!busy || !lines.length || !name.trim() || !dirty} onClick={save}>
                {busy === "save" ? "Menyimpan…" : quote ? "Simpan perubahan" : "Simpan penawaran"}
              </button>
            )}
            {quote && (
              <button type="button" className={`${secondaryBtn} flex items-center gap-2`} onClick={() => setPreview(true)} disabled={dirty && editable}>
                <FileText size={16} strokeWidth={1.5} aria-hidden />
                Lihat & cetak
              </button>
            )}
            {quote && phone.length >= 9 && (
              <a href={waLink(phone, waText)} target="_blank" rel="noreferrer" onClick={() => quote.status === "draft" && setQuoteStatus(db, BIZ_ID, quote.id, "sent")} className={`${secondaryBtn} flex items-center gap-2`}>
                <MessageCircle size={16} strokeWidth={1.5} aria-hidden />
                Kirim via WhatsApp
              </a>
            )}
          </div>

          {quote && OPEN.has(quote.status) && !dirty && (
            <div className="rounded-md bg-raised px-4 py-3">
              <p className="font-medium">Langkah berikutnya</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {quote.status === "draft" && <button type="button" className={secondaryBtn} disabled={!!busy} onClick={() => run("sent", () => setQuoteStatus(db, BIZ_ID, quote.id, "sent"), "Ditandai terkirim.")}>Tandai terkirim</button>}
                {quote.status !== "accepted" && <button type="button" className={secondaryBtn} disabled={!!busy} onClick={() => run("acc", () => setQuoteStatus(db, BIZ_ID, quote.id, "accepted"), "Ditandai disetujui. Proses di kasir saat pelanggan membayar.")}>Disetujui pelanggan</button>}
                <button type="button" className={secondaryBtn} disabled={!!busy} onClick={() => run("rej", () => setQuoteStatus(db, BIZ_ID, quote.id, "rejected"), "Ditandai ditolak.")}>Ditolak</button>
                <Link href={`/kasir?penawaran=${quote.id}`} className={`${primaryBtn} flex items-center gap-2`}>
                  <ShoppingBag size={16} strokeWidth={1.5} aria-hidden />
                  Proses di kasir
                </Link>
              </div>
              <p className="mt-2 text-xs text-muted">Di kasir, isi pesanan dan harga mengikuti penawaran ini; stok cabang berkurang saat dibayar.</p>
            </div>
          )}
          {quote?.status === "converted" && <p className="text-muted">Sudah dibayar dengan struk <span className="num text-ink">{quote.txNumber}</span>. Lihat di <Link href="/transaksi" className="text-ink underline underline-offset-2">Transaksi</Link>.</p>}
          {quote?.status === "rejected" && <button type="button" className={`${secondaryBtn} justify-self-start`} disabled={!!busy} onClick={() => run("reopen", () => setQuoteStatus(db, BIZ_ID, quote.id, "draft"), "Dibuka lagi sebagai draft.")}>Buka lagi</button>}
          <p role="status" className={msg?.ok === false ? "text-[var(--pill-negative-ink)]" : "text-muted"}>{msg?.text}</p>
        </div>
      </div>
      {preview && quote && <QuoteDoc quote={quote} onClose={() => setPreview(false)} />}
    </div>
  );
}
