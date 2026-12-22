"use client";

import { LayoutDashboard, LogOut, Minus, Plus, ReceiptText, Search, ShoppingBag, X } from "lucide-react";
import { doc, onSnapshot } from "firebase/firestore";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { logout } from "@/components/auth-provider";
import { type StoreRow, useStores } from "@/components/dashboard/use-dashboard-data";
import { Mark } from "@/components/mark";
import { type QuoteRow, useSettings } from "@/components/org/use-records";
import { BIZ_ID, db } from "@/lib/firebase";
import { num, rupiah } from "@/lib/format";
import { useMediaQuery } from "@/lib/use-media";
import { PosError, checkout } from "@/lib/pos/pos-service";
import { ratesOf } from "@/lib/pos/charges";
import type { Member, Quotation } from "@/lib/pos/types";
import { type CartLine, NO_RATES, type PricedLine, cartTotals, priceLines } from "./cart";
import { CartPanel, type PaymentState } from "./cart-panel";
import { CustomerPicker, type PickedCustomer } from "./customer-picker";
import { Receipt, type ReceiptData } from "./receipt";
import { type ProductRow, useCatalog, useStoreStock } from "./use-catalog";

const EMPTY_PAYMENT: PaymentState = { method: "qris", cash: "", discount: "" };

function StorePicker({ stores, value, onChange }: { stores: StoreRow[]; value: string | null; onChange: (id: string) => void }) {
  const current = stores.find((s) => s.id === value);
  if (stores.length <= 1) return <span className="truncate font-medium">{current?.city ?? "—"}</span>;
  return (
    <label className="flex items-center gap-2">
      <span className="sr-only">Cabang</span>
      <select
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 rounded-md border border-control bg-surface px-2 font-medium outline-none focus:border-ink"
      >
        {stores.map((s) => (
          <option key={s.id} value={s.id}>
            {s.city}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Satu baris daftar produk. Seluruh baris menambah satu; tombol kurang muncul setelah ada di pesanan. */
function ProductItem({ p, stock, inCart, onAdd, onRemove }: { p: ProductRow; stock: number | null; inCart: number; onAdd: () => void; onRemove: () => void }) {
  const left = stock === null ? null : Math.max(stock - inCart, 0);
  const out = left === 0;
  const stockLabel = left === null ? "" : out ? (inCart ? "sisa 0" : "habis") : `sisa ${num(left)}`;
  const stockTone = out && !inCart ? "text-negative" : left !== null && left <= 5 ? "text-[var(--pill-warning-ink)]" : "text-muted";
  return (
    <li className={`flex items-center border-t border-rule pr-2 first:border-t-0 ${inCart ? "bg-ground" : out ? "" : "hover:bg-[#fafafa]"}`}>
      <button
        type="button"
        onClick={onAdd}
        disabled={out}
        aria-label={`Tambah ${p.name}, ${rupiah(p.price)}${stockLabel ? `, ${stockLabel}` : ""}`}
        className="flex min-h-[52px] min-w-0 flex-1 items-center gap-4 py-2 pr-3 pl-4 text-left -outline-offset-2 active:bg-active disabled:cursor-not-allowed"
      >
        <span className="min-w-0 flex-1">
          <span className={`block font-medium ${out && !inCart ? "text-muted" : ""}`}>{p.name}</span>
          <span className="num flex gap-2 text-[13px] text-muted sm:hidden">
            {rupiah(p.price)}
            <span className={stockTone}>{stockLabel}</span>
          </span>
        </span>
        <span className={`num hidden w-24 flex-none text-right text-xs sm:block ${stockTone}`}>{stockLabel}</span>
        <span className={`num hidden w-20 flex-none text-right sm:block ${out && !inCart ? "text-muted" : ""}`}>{rupiah(p.price)}</span>
      </button>
      <div className="flex w-[116px] flex-none items-center justify-end">
        {inCart > 0 && (
          <>
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Kurangi ${p.name}`}
              className="flex size-10 items-center justify-center rounded-md border border-control bg-surface hover:border-ink active:bg-raised"
            >
              <Minus size={16} aria-hidden />
            </button>
            <span className="num w-9 text-center font-medium" aria-live="polite">
              {num(inCart)}
            </span>
          </>
        )}
        {/* baris di sebelahnya sudah tombol "Tambah" untuk keyboard dan pembaca layar */}
        <button
          type="button"
          onClick={onAdd}
          disabled={out}
          tabIndex={-1}
          aria-hidden
          className="flex size-10 items-center justify-center rounded-md border border-control bg-surface hover:border-ink active:bg-raised disabled:opacity-40"
        >
          <Plus size={16} aria-hidden />
        </button>
      </div>
    </li>
  );
}

export function Register({ member, uid }: { member: Member; uid: string }) {
  const storesState = useStores();
  const allowedStores = useMemo(() => {
    if (storesState.status !== "ready") return [];
    return member.role === "owner" ? storesState.data : storesState.data.filter((s) => member.storeIds.includes(s.id));
  }, [storesState, member]);
  const [pickedStore, setPickedStore] = useState<string | null>(null);
  const settings = useSettings();
  const rates = settings.status === "ready" ? ratesOf(settings.data) : NO_RATES;

  // /kasir?penawaran=ID → isi keranjang dari penawaran (harga yang ditawarkan, bukan harga katalog)
  const router = useRouter();
  const quoteId = useSearchParams().get("penawaran");
  const [quoteState, setQuoteState] = useState<{ id: string; quote: QuoteRow | null; error: string } | null>(null);
  useEffect(() => {
    if (!quoteId) return;
    return onSnapshot(
      doc(db, "pos_businesses", BIZ_ID, "quotations", quoteId),
      (snap) => {
        const q = snap.exists() ? ({ id: snap.id, ...(snap.data() as Quotation) } as QuoteRow) : null;
        const error = !q ? "Penawaran tidak ditemukan." : q.status === "converted" ? `Penawaran ${q.number} sudah jadi transaksi ${q.txNumber ?? ""}.` : q.status === "rejected" ? `Penawaran ${q.number} sudah ditolak.` : "";
        setQuoteState({ id: quoteId, quote: error ? null : q, error });
      },
      () => setQuoteState({ id: quoteId, quote: null, error: "Penawaran tidak bisa dibuka dengan akun ini." }),
    );
  }, [quoteId]);
  const live = quoteState && quoteState.id === quoteId ? quoteState : null;
  const quote = quoteId && live?.quote && allowedStores.some((s) => s.id === live.quote!.storeId) ? live.quote : null;
  // penawaran yang barusan dibayar di layar ini: snapshot "converted" bukan error
  const [paidQuote, setPaidQuote] = useState<string | null>(null);
  const quoteError =
    quoteId && quoteId !== paidQuote ? live?.error || (live?.quote && !quote ? "Penawaran ini untuk cabang yang tidak bisa Anda akses." : "") : "";
  const clearQuote = () => router.replace("/kasir");

  const storeId = quote?.storeId ?? pickedStore ?? allowedStores[0]?.id ?? null;
  const store = allowedStores.find((s) => s.id === storeId) ?? null;

  const { products, categories } = useCatalog();
  const stock = useStoreStock(storeId);
  const productList = useMemo(() => (products.status === "ready" ? products.data : []), [products]);

  const [category, setCategory] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<CartLine[]>([]);
  const [payment, setPayment] = useState<PaymentState>(EMPTY_PAYMENT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [sheet, setSheet] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  // "/" untuk langsung mencari, seperti di aplikasi kasir pada umumnya
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, select");
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "Escape") setSheet(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return productList.filter(
      (p) =>
        (category === "all" || p.categoryId === category) &&
        (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode === q),
    );
  }, [productList, category, search]);

  // daftar dikelompokkan per kategori; produk tanpa kategori yang dikenal tetap tampil di akhir
  const groups = useMemo(() => {
    const known = new Set(categories.map((c) => c.id));
    return [
      ...categories.map((c) => ({ id: c.id, name: c.name, items: visible.filter((p) => p.categoryId === c.id) })),
      { id: "other", name: "Lainnya", items: visible.filter((p) => !known.has(p.categoryId)) },
    ].filter((g) => g.items.length > 0);
  }, [visible, categories]);

  const priced: PricedLine[] = quote
    ? quote.items.map((i) => ({ productId: i.productId, qty: i.qty, name: i.name, price: i.price, subtotal: i.price * i.qty, stock: stock ? (stock.get(i.productId)?.qty ?? 0) : null }))
    : priceLines(lines, productList, stock);
  const totals = cartTotals(priced, quote ? quote.discount : Number(payment.discount || 0), rates);
  const quoteCustomer: PickedCustomer | null = quote?.customerId ? { id: quote.customerId, name: quote.customerName, phone: "" } : null;
  const qtyOf = (id: string) => (quote ? 0 : (lines.find((l) => l.productId === id)?.qty ?? 0));

  function setQty(productId: string, qty: number) {
    setError("");
    setLines((cur) => {
      if (qty <= 0) return cur.filter((l) => l.productId !== productId);
      if (cur.some((l) => l.productId === productId)) return cur.map((l) => (l.productId === productId ? { ...l, qty } : l));
      return [...cur, { productId, qty }];
    });
  }
  const add = (p: ProductRow) => {
    if (quote) {
      setError("Lepas penawaran dulu untuk menambah produk lain.");
      return;
    }
    setQty(p.id, qtyOf(p.id) + 1);
  };

  function onSearchEnter() {
    // pemindai barcode mengetik SKU/barcode lalu Enter
    const q = search.trim().toLowerCase();
    const exact = productList.find((p) => p.sku.toLowerCase() === q || p.barcode === q);
    const target = exact ?? (visible.length === 1 ? visible[0] : null);
    if (target) {
      add(target);
      setSearch("");
    }
  }

  function changeStore(id: string) {
    setPickedStore(id);
    setLines([]);
    setPayment(EMPTY_PAYMENT);
  }

  async function pay() {
    if (!store || priced.length === 0) return;
    setBusy(true);
    setError("");
    const snapshot = priced;
    const cash = payment.method === "cash" ? Number(payment.cash || 0) : undefined;
    try {
      const res = await checkout(db, {
        bizId: BIZ_ID,
        store: { id: store.id, name: store.name, code: store.code },
        cashier: { uid, name: member.name },
        lines: snapshot.map((l) => ({ productId: l.productId, qty: l.qty })),
        discount: totals.discount,
        paymentMethod: payment.method,
        cashReceived: cash,
        ...(quote ? { quoteId: quote.id } : {}),
        ...(customer && !quote ? { customerId: customer.id } : {}),
      });
      setReceipt({
        number: res.number,
        at: new Date(),
        store: { name: store.name, address: store.address, city: store.city },
        cashier: member.name,
        lines: snapshot,
        subtotal: res.subtotal,
        discount: res.discount,
        service: res.service,
        serviceRate: res.rates.serviceRate,
        tax: res.tax,
        taxRate: res.rates.taxRate,
        taxName: res.rates.taxName,
        total: res.total,
        customerName: quote ? quote.customerName : customer?.name,
        method: payment.method,
        cash,
        change: res.change,
      });
      setLines([]); // struk memegang salinannya sendiri
      setPayment(EMPTY_PAYMENT);
      setCustomer(null);
      if (quote) {
        setPaidQuote(quote.id);
        clearQuote();
      }
      setSheet(false);
    } catch (e) {
      setError(e instanceof PosError ? e.message : "Transaksi gagal disimpan. Periksa koneksi lalu coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  function newTransaction() {
    setReceipt(null);
    searchRef.current?.focus();
  }

  const cartPanel = (
    <CartPanel
      lines={priced}
      onQty={setQty}
      onClear={() => {
        setLines([]);
        setPayment(EMPTY_PAYMENT);
      }}
      payment={payment}
      setPayment={setPayment}
      onPay={pay}
      busy={busy}
      error={error || quoteError}
      rates={rates}
      quote={quote ? { number: quote.number, discount: quote.discount, onCancel: clearQuote } : null}
      customer={
        quote ? (
          quoteCustomer ? <CustomerPicker value={quoteCustomer} onChange={() => {}} disabled /> : <p className="text-muted">Untuk {quote.customerName}</p>
        ) : (
          <CustomerPicker value={customer} onChange={setCustomer} />
        )
      }
    />
  );

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-14 flex-none items-center gap-3 border-b border-border bg-ground px-4">
        <Mark size={26} />
        <span className="hidden font-medium sm:inline">El Robusta</span>
        <span aria-hidden className="hidden text-control sm:inline">
          /
        </span>
        <StorePicker stores={quote ? allowedStores.filter((s) => s.id === quote.storeId) : allowedStores} value={storeId} onChange={changeStore} />
        <h1 className="sr-only">Kasir</h1>
        <div className="ml-auto flex items-center gap-1">
          <span className="mr-2 hidden text-muted md:inline">Kasir: {member.name}</span>
          <Link href="/transaksi" className="flex h-9 items-center gap-2 rounded-md px-2.5 text-muted hover:bg-active hover:text-ink">
            <ReceiptText size={16} strokeWidth={1.5} aria-hidden />
            <span className="hidden sm:inline">Transaksi</span>
          </Link>
          {member.role === "owner" && (
            <Link href="/dashboard" className="flex h-9 items-center gap-2 rounded-md px-2.5 text-muted hover:bg-active hover:text-ink">
              <LayoutDashboard size={16} strokeWidth={1.5} aria-hidden />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => logout()}
            className="flex h-9 items-center gap-2 rounded-md px-2.5 text-muted hover:bg-active hover:text-ink"
          >
            <LogOut size={16} strokeWidth={1.5} aria-hidden />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <section aria-label="Produk" className="flex min-w-0 flex-1 flex-col">
          <div className="flex-none px-4 pt-4">
            <div className="relative">
              <Search size={16} strokeWidth={1.5} aria-hidden className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
              <label htmlFor="search" className="sr-only">
                Cari produk atau SKU
              </label>
              <input
                id="search"
                ref={searchRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && onSearchEnter()}
                placeholder="Cari produk atau scan barcode"
                autoComplete="off"
                className="h-10 w-full rounded-md border border-control bg-surface pr-10 pl-9 outline-none placeholder:text-muted focus:border-ink"
              />
              {search ? (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={() => setSearch("")}
                  className="absolute top-1/2 right-2 flex size-7 -translate-y-1/2 items-center justify-center rounded text-muted hover:text-ink"
                >
                  <X size={16} aria-hidden />
                </button>
              ) : (
                <kbd className="absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border border-border px-1.5 text-xs text-muted lg:block">
                  /
                </kbd>
              )}
            </div>
            <div role="tablist" aria-label="Kategori" className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1">
              {[{ id: "all", name: "Semua" }, ...categories].map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={category === c.id}
                  onClick={() => setCategory(c.id)}
                  className={`h-8 flex-none rounded-md px-3 whitespace-nowrap transition-colors ${
                    category === c.id ? "bg-ink font-medium text-white" : "bg-raised text-muted hover:text-ink"
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-28 lg:pb-6">
            {products.status === "loading" && (
              <div aria-busy="true" className="overflow-hidden rounded-lg border border-border bg-surface">
                {Array.from({ length: 10 }, (_, i) => (
                  <div key={i} className="flex h-[52px] items-center justify-between border-t border-rule px-4 first:border-t-0">
                    <div className="h-3.5 w-40 rounded bg-raised" />
                    <div className="h-3.5 w-16 rounded bg-raised" />
                  </div>
                ))}
              </div>
            )}
            {products.status === "error" && (
              <p role="alert" className="flex items-center justify-between rounded-md bg-[var(--pill-negative-bg)] px-3 py-2.5 text-[var(--pill-negative-ink)]">
                Gagal memuat produk.
                <button type="button" onClick={products.retry} className="font-medium hover:underline">
                  Coba lagi
                </button>
              </p>
            )}
            {products.status === "ready" && visible.length === 0 && (
              <p className="rounded-md border border-dashed border-control px-3 py-6 text-center text-muted">
                Tidak ada produk yang cocok dengan “{search}”.
              </p>
            )}
            <div className="flex flex-col gap-5">
              {groups.map((g) => (
                <section key={g.id} aria-labelledby={`cat-${g.id}`}>
                  <h2 id={`cat-${g.id}`} className="sticky top-0 z-10 bg-ground px-4 py-2 font-medium">
                    {g.name}
                  </h2>
                  <ul className="overflow-hidden rounded-lg border border-border bg-surface">
                    {g.items.map((p) => (
                      <ProductItem
                        key={p.id}
                        p={p}
                        stock={stock ? (stock.get(p.id)?.qty ?? 0) : null}
                        inCart={qtyOf(p.id)}
                        onAdd={() => add(p)}
                        onRemove={() => setQty(p.id, qtyOf(p.id) - 1)}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </section>

        {/* desktop: keranjang selalu terlihat di kanan */}
        {isDesktop && (
          <aside aria-label="Pesanan" className="w-[400px] flex-none border-l border-border bg-surface">
            {cartPanel}
          </aside>
        )}
      </div>

      {/* ponsel & tablet: ringkasan pesanan di bawah, keranjang sebagai layar penuh */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface p-3 lg:hidden">
        <button
          type="button"
          onClick={() => setSheet(true)}
          disabled={priced.length === 0}
          className="flex h-12 w-full items-center justify-between rounded-md bg-ink px-4 font-medium text-white disabled:opacity-40"
        >
          <span className="flex items-center gap-2">
            <ShoppingBag size={18} strokeWidth={1.5} aria-hidden />
            <span className="num">{priced.length === 0 ? "Pesanan kosong" : `${num(totals.items)} item`}</span>
          </span>
          <span className="num">{priced.length ? `${rupiah(totals.total)} · Bayar` : ""}</span>
        </button>
      </div>
      {sheet && !isDesktop && (
        <div role="dialog" aria-modal="true" aria-label="Pesanan" className="fixed inset-0 z-30 flex flex-col bg-surface lg:hidden">
          <div className="flex h-12 flex-none items-center justify-end px-2">
            <button
              type="button"
              onClick={() => setSheet(false)}
              aria-label="Tutup pesanan"
              className="flex size-10 items-center justify-center rounded-md hover:bg-active"
            >
              <X size={20} strokeWidth={1.5} aria-hidden />
            </button>
          </div>
          <div className="min-h-0 flex-1">{cartPanel}</div>
        </div>
      )}

      {receipt && <Receipt data={receipt} onNew={newTransaction} />}
    </div>
  );
}
