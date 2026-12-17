"use client";

import { X } from "lucide-react";
import { useState } from "react";
import type { StoreRow } from "@/components/dashboard/use-dashboard-data";
import type { CategoryRow } from "@/components/kasir/use-catalog";
import { BIZ_ID, db } from "@/lib/firebase";
import { num, pct, rupiah } from "@/lib/format";
import { type ProductInput, createProduct, setProductActive, suggestSku, updateProduct, validateProduct } from "@/lib/pos/catalog-service";
import { PosError } from "@/lib/pos/pos-service";
import type { InventoryItem, Member } from "@/lib/pos/types";
import { LOW_MARGIN, type ProductRow, UNITS, margin } from "./use-products";
import { Field } from "@/components/side-panel";

const field = "h-10 w-full rounded-md border border-control bg-surface px-3 outline-none focus:border-ink aria-[invalid=true]:border-negative";

function MoneyInput({ id, value, onChange, invalid }: { id: string; value: string; onChange: (v: string) => void; invalid?: boolean }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted">Rp</span>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        value={value ? num(Number(value)) : ""}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 9))}
        aria-invalid={invalid || undefined}
        aria-describedby={`${id}-msg`}
        className={`${field} num pl-9 text-right`}
      />
    </div>
  );
}

export function ProductForm({
  product,
  products,
  categories,
  stores,
  stock,
  member,
  uid,
  onClose,
  onCreated,
}: {
  product: ProductRow | null; // null = produk baru
  products: ProductRow[];
  categories: CategoryRow[];
  stores: StoreRow[];
  stock: InventoryItem[];
  member: Member;
  uid: string;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const isNew = product === null;
  const firstCat = categories[0];
  const [form, setForm] = useState(() => ({
    name: product?.name ?? "",
    sku: product?.sku ?? (firstCat ? suggestSku(firstCat.id, firstCat.name, products) : ""),
    skuTouched: !isNew,
    barcode: product?.barcode ?? "",
    categoryId: product?.categoryId ?? firstCat?.id ?? "",
    unit: product?.unit ?? "cup",
    price: product ? String(product.price) : "",
    cost: product ? String(product.cost) : "",
    minQty: "10",
    initial: {} as Record<string, string>,
  }));
  const [errors, setErrors] = useState<Partial<Record<keyof ProductInput, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setSaved(false);
  };
  const category = categories.find((c) => c.id === form.categoryId);
  const price = Number(form.price || 0);
  const cost = Number(form.cost || 0);
  const m = margin({ price, cost });
  const priceChanged = product && price > 0 && price !== product.price;

  function input(): ProductInput {
    return {
      name: form.name,
      sku: form.sku.trim().toUpperCase(),
      barcode: form.barcode.trim(),
      categoryId: form.categoryId,
      categoryName: category?.name ?? "",
      unit: form.unit,
      price,
      cost,
    };
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const data = input();
    const errs = validateProduct(data);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError("");
    try {
      if (isNew) {
        const id = await createProduct(
          db,
          BIZ_ID,
          data,
          {
            storeIds: stores.map((s) => s.id),
            minQty: Math.max(0, Number(form.minQty || 0)),
            initialQty: Object.fromEntries(Object.entries(form.initial).map(([k, v]) => [k, Number(v || 0)])),
          },
          { uid, name: member.name },
        );
        onCreated(id);
      } else {
        await updateProduct(db, BIZ_ID, product.id, product, data);
        setSaved(true);
      }
    } catch (err) {
      setError(err instanceof PosError ? err.message : "Gagal menyimpan. Periksa koneksi lalu coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive() {
    if (!product) return;
    setBusy(true);
    setError("");
    try {
      await setProductActive(db, BIZ_ID, product.id, !product.active);
    } catch {
      setError("Gagal mengubah status. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  const totalStock = stock.reduce((a, s) => a + s.qty, 0);

  return (
    <form onSubmit={submit} noValidate className="flex h-full flex-col">
      <div className="flex flex-none items-start justify-between gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0">
          <h2 id="product-form-title" className="text-base font-medium">
            {isNew ? "Produk baru" : product.name}
          </h2>
          <p className="mt-0.5 text-muted">
            {isNew ? "Langsung muncul di layar kasir semua cabang." : `${product.sku} · ${product.active ? "dijual" : "nonaktif"}`}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup"
          className="-mr-2 flex size-9 flex-none items-center justify-center rounded-md text-muted hover:bg-active hover:text-ink"
        >
          <X size={18} strokeWidth={1.5} aria-hidden />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        {product && !product.active && (
          <p className="mb-4 rounded-md bg-[var(--pill-warning-bg)] px-3 py-2.5 text-[var(--pill-warning-ink)]">
            Produk ini nonaktif dan tidak muncul di layar kasir.
          </p>
        )}

        <div className="flex flex-col gap-4">
          <Field id="p-name" label="Nama produk" error={errors.name}>
            <input
              id="p-name"
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              maxLength={60}
              aria-invalid={!!errors.name || undefined}
              aria-describedby="p-name-msg"
              className={field}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field id="p-cat" label="Kategori" error={errors.categoryId}>
              <select
                id="p-cat"
                value={form.categoryId}
                onChange={(e) => {
                  const c = categories.find((x) => x.id === e.target.value);
                  setForm((f) => ({
                    ...f,
                    categoryId: e.target.value,
                    sku: !f.skuTouched && c ? suggestSku(c.id, c.name, products) : f.sku,
                  }));
                }}
                className={field}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="p-unit" label="Satuan">
              <select id="p-unit" value={form.unit} onChange={(e) => set("unit", e.target.value)} className={field}>
                {UNITS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field id="p-sku" label="SKU" error={errors.sku} hint={isNew ? "Diisi otomatis, boleh diganti." : undefined}>
              <input
                id="p-sku"
                value={form.sku}
                onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value.toUpperCase(), skuTouched: true }))}
                maxLength={20}
                autoComplete="off"
                aria-invalid={!!errors.sku || undefined}
                aria-describedby="p-sku-msg"
                className={`${field} num`}
              />
            </Field>
            <Field id="p-barcode" label="Barcode" error={errors.barcode} hint="Opsional.">
              <input
                id="p-barcode"
                inputMode="numeric"
                value={form.barcode}
                onChange={(e) => set("barcode", e.target.value.replace(/\D/g, ""))}
                maxLength={14}
                autoComplete="off"
                aria-invalid={!!errors.barcode || undefined}
                aria-describedby="p-barcode-msg"
                className={`${field} num`}
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field
              id="p-price"
              label="Harga jual"
              error={errors.price}
              hint={priceChanged ? `Sebelumnya ${rupiah(product.price)}` : undefined}
            >
              <MoneyInput id="p-price" value={form.price} onChange={(v) => set("price", v)} invalid={!!errors.price} />
            </Field>
            <Field id="p-cost" label="HPP (modal)" error={errors.cost}>
              <MoneyInput id="p-cost" value={form.cost} onChange={(v) => set("cost", v)} invalid={!!errors.cost} />
            </Field>
          </div>

          <div className="num rounded-md bg-raised px-3 py-2.5" aria-live="polite">
            {price > 0 ? (
              <>
                <p className="flex justify-between">
                  <span className="text-muted">Laba kotor per {form.unit}</span>
                  <span className={`font-medium ${price - cost < 0 ? "text-negative" : ""}`}>{rupiah(price - cost)}</span>
                </p>
                <p className="flex justify-between">
                  <span className="text-muted">Margin</span>
                  <span className={`font-medium ${m < LOW_MARGIN ? "text-[var(--pill-warning-ink)]" : ""}`}>{pct(m)}</span>
                </p>
                {cost >= price && <p className="mt-1 text-[var(--pill-negative-ink)]">HPP sama atau lebih tinggi dari harga jual: produk ini dijual rugi.</p>}
                {cost < price && m < LOW_MARGIN && (
                  <p className="mt-1 text-xs text-muted">Di bawah 50%, lebih rendah dari kebanyakan menu.</p>
                )}
              </>
            ) : (
              <p className="text-muted">Isi harga jual untuk melihat margin.</p>
            )}
          </div>
          {priceChanged && (
            <p className="text-xs text-muted">
              Harga baru berlaku untuk transaksi berikutnya di semua cabang. Struk dan laporan yang sudah ada tidak berubah.
            </p>
          )}

          {isNew ? (
            <fieldset className="border-t border-rule pt-4">
              <legend className="font-medium">Stok awal</legend>
              <p className="text-xs text-muted">Boleh dikosongkan dan ditambah nanti dari dashboard.</p>
              <div className="mt-3 grid grid-cols-[1fr_96px] items-center gap-x-3 gap-y-2">
                {stores.map((s) => (
                  <div key={s.id} className="contents">
                    <label htmlFor={`init-${s.id}`}>{s.city}</label>
                    <input
                      id={`init-${s.id}`}
                      inputMode="numeric"
                      value={form.initial[s.id] ?? ""}
                      placeholder="0"
                      onChange={(e) => set("initial", { ...form.initial, [s.id]: e.target.value.replace(/\D/g, "").slice(0, 5) })}
                      className="num h-9 rounded-md border border-control bg-surface px-2 text-right outline-none placeholder:text-muted focus:border-ink"
                    />
                  </div>
                ))}
                <label htmlFor="init-min" className="text-muted">
                  Batas stok menipis
                </label>
                <input
                  id="init-min"
                  inputMode="numeric"
                  value={form.minQty}
                  onChange={(e) => set("minQty", e.target.value.replace(/\D/g, "").slice(0, 4))}
                  className="num h-9 rounded-md border border-control bg-surface px-2 text-right outline-none focus:border-ink"
                />
              </div>
            </fieldset>
          ) : (
            <div className="border-t border-rule pt-4">
              <p className="flex justify-between font-medium">
                Stok per cabang <span className="num">{num(totalStock)}</span>
              </p>
              <ul className="num mt-2">
                {stores.map((s) => {
                  const it = stock.find((x) => x.storeId === s.id);
                  return (
                    <li key={s.id} className="flex justify-between py-1">
                      <span className="text-muted">{s.city}</span>
                      <span className={it?.isLow ? "text-[var(--pill-warning-ink)]" : ""}>
                        {it ? `${num(it.qty)}${it.isLow ? ` · min. ${num(it.minQty)}` : ""}` : "belum ada"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-md bg-[var(--pill-negative-bg)] px-3 py-2 text-[var(--pill-negative-ink)]">
              {error}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-none flex-wrap items-center gap-2 border-t border-border px-5 py-4">
        <button
          type="submit"
          disabled={busy}
          className="h-10 flex-1 rounded-md bg-ink px-4 font-medium text-white transition-opacity hover:opacity-90 active:opacity-80 disabled:opacity-60"
        >
          {busy ? "Menyimpan…" : isNew ? "Tambah produk" : "Simpan perubahan"}
        </button>
        {product && (
          <button
            type="button"
            onClick={toggleActive}
            disabled={busy}
            className="h-10 rounded-md border border-control bg-surface px-3 font-medium hover:border-ink disabled:opacity-60"
          >
            {product.active ? "Nonaktifkan" : "Aktifkan lagi"}
          </button>
        )}
        <p role="status" className="w-full text-xs text-muted">
          {saved ? "Tersimpan. Layar kasir sudah memakai data baru." : product?.active ? "Nonaktifkan untuk menyembunyikan dari kasir tanpa menghapus riwayat." : ""}
        </p>
      </div>
    </form>
  );
}
