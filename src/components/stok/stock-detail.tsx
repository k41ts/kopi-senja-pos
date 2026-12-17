"use client";

import { useState } from "react";
import { PanelTitle, Segmented, inputCls, primaryBtn } from "@/components/side-panel";
import { BIZ_ID, db } from "@/lib/firebase";
import { jamWib, num, shortDate } from "@/lib/format";
import { PosError, adjustStock, jakartaKeys } from "@/lib/pos/pos-service";
import { MOVEMENT_LABEL, countStock, setMinQty } from "@/lib/pos/stock-service";
import type { Member } from "@/lib/pos/types";
import { type InvRow, stockStatus, useMovements } from "./use-stock";

type Action = "restock" | "count" | "min";

export function StatusText({ item }: { item: { qty: number; isLow: boolean } }) {
  const s = stockStatus(item);
  if (s === "out")
    return <span className="inline-flex h-5 items-center rounded-full bg-[var(--pill-negative-bg)] px-2 text-xs font-medium text-[var(--pill-negative-ink)]">Habis</span>;
  if (s === "low")
    return <span className="inline-flex h-5 items-center rounded-full bg-[var(--pill-warning-bg)] px-2 text-xs font-medium text-[var(--pill-warning-ink)]">Menipis</span>;
  return <span className="text-xs text-muted">Aman</span>;
}

export function Change({ n }: { n: number }) {
  return <span className={n > 0 ? "text-positive" : n < 0 ? "" : "text-muted"}>{n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : "0"}</span>;
}

export function StockDetail({
  item,
  storeName,
  member,
  uid,
  onClose,
}: {
  item: InvRow;
  storeName: string;
  member: Member;
  uid: string;
  onClose: () => void;
}) {
  const canEdit = member.role !== "cashier";
  const [action, setAction] = useState<Action>("restock");
  const [qty, setQty] = useState(String(Math.max(item.minQty * 3 - item.qty, 1)));
  const [actual, setActual] = useState(String(item.qty));
  const [minQty, setMin] = useState(String(item.minQty));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const history = useMovements(item.storeId, { productId: item.productId, count: 12 });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const by = { uid, name: member.name };
    try {
      if (action === "restock") {
        const n = Number(qty || 0);
        if (n <= 0) throw new PosError("Isi jumlah yang masuk.");
        const r = await adjustStock(db, { bizId: BIZ_ID, storeId: item.storeId, productId: item.productId, qtyChange: n, type: "restock", by, note: note.trim() || undefined });
        setMsg({ ok: true, text: `Stok ditambah ${num(n)}, sekarang ${num(r.qtyAfter)}.` });
        setNote("");
      } else if (action === "count") {
        const r = await countStock(db, { bizId: BIZ_ID, storeId: item.storeId, productId: item.productId, actualQty: Number(actual || 0), note, by });
        setMsg({ ok: true, text: r.delta === 0 ? "Cocok dengan catatan, tidak ada yang diubah." : `Selisih ${r.delta > 0 ? "+" : "−"}${num(Math.abs(r.delta))} dicatat.` });
        setNote("");
      } else {
        await setMinQty(db, BIZ_ID, item, Number(minQty || 0));
        setMsg({ ok: true, text: "Batas minimum disimpan." });
      }
    } catch (err) {
      setMsg({ ok: false, text: err instanceof PosError ? err.message : "Gagal menyimpan. Periksa koneksi lalu coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  const diff = Number(actual || 0) - item.qty;

  return (
    <div className="flex h-full flex-col">
      <PanelTitle id="stock-detail-title" title={item.productName} sub={`${item.sku} · ${storeName}`} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        <div className="num flex items-end gap-6">
          <div>
            <p className="text-muted">Stok sekarang</p>
            <p className="text-[30px] leading-9 font-bold tracking-[-0.01em]">{num(item.qty)}</p>
          </div>
          <div className="pb-1">
            <p className="text-muted">Batas minimum</p>
            <p className="text-xl font-bold">{num(item.minQty)}</p>
          </div>
          <div className="ml-auto pb-1.5">
            <StatusText item={item} />
          </div>
        </div>

        {canEdit ? (
          <form onSubmit={submit} className="mt-5 border-t border-rule pt-4">
            <Segmented<Action>
              fill
              label="Jenis perubahan"
              value={action}
              onChange={(a) => {
                setAction(a);
                setMsg(null);
                setNote("");
                // isi ulang dari angka terbaru, stok bisa berubah sejak panel dibuka
                if (a === "count") setActual(String(item.qty));
                if (a === "min") setMin(String(item.minQty));
              }}
              options={[
                { id: "restock", label: "Tambah stok" },
                { id: "count", label: "Opname" },
                { id: "min", label: "Minimum" },
              ]}
            />

            {action === "restock" && (
              <div className="mt-4 grid grid-cols-[120px_1fr] gap-3">
                <div>
                  <label htmlFor="sd-qty" className="block font-medium">
                    Jumlah masuk
                  </label>
                  <input id="sd-qty" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, "").slice(0, 5))} className={`${inputCls} num mt-1.5 text-right`} />
                </div>
                <div>
                  <label htmlFor="sd-note" className="block font-medium">
                    Catatan <span className="font-normal text-muted">(opsional)</span>
                  </label>
                  <input id="sd-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder="Misal: kiriman supplier" className={`${inputCls} mt-1.5 placeholder:text-muted`} />
                </div>
              </div>
            )}

            {action === "count" && (
              <div className="mt-4 flex flex-col gap-3">
                <div className="grid grid-cols-[120px_1fr] items-end gap-3">
                  <div>
                    <label htmlFor="sd-actual" className="block font-medium">
                      Hasil hitung
                    </label>
                    <input id="sd-actual" inputMode="numeric" value={actual} onChange={(e) => setActual(e.target.value.replace(/\D/g, "").slice(0, 5))} className={`${inputCls} num mt-1.5 text-right`} />
                  </div>
                  <p className="num pb-2.5" aria-live="polite">
                    Selisih <Change n={diff} /> dari catatan {num(item.qty)}
                  </p>
                </div>
                <div>
                  <label htmlFor="sd-reason" className="block font-medium">
                    Alasan selisih
                  </label>
                  <input
                    id="sd-reason"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={80}
                    placeholder="Misal: rusak, kedaluwarsa, salah hitung"
                    className={`${inputCls} mt-1.5 placeholder:text-muted`}
                  />
                </div>
              </div>
            )}

            {action === "min" && (
              <div className="mt-4">
                <label htmlFor="sd-min" className="block font-medium">
                  Ingatkan kalau stok tinggal
                </label>
                <input id="sd-min" inputMode="numeric" value={minQty} onChange={(e) => setMin(e.target.value.replace(/\D/g, "").slice(0, 4))} className={`${inputCls} num mt-1.5 w-[120px] text-right`} />
                <p className="mt-1 text-xs text-muted">Produk masuk daftar stok menipis di dashboard saat stok sama atau di bawah angka ini.</p>
              </div>
            )}

            <button type="submit" disabled={busy} className={`${primaryBtn} mt-4 w-full`}>
              {busy ? "Menyimpan…" : action === "restock" ? `Tambah ${num(Number(qty || 0))} ke stok` : action === "count" ? "Simpan hasil hitung" : "Simpan batas"}
            </button>
            {msg && (
              <p role={msg.ok ? "status" : "alert"} className={`mt-2 ${msg.ok ? "text-positive" : "text-[var(--pill-negative-ink)]"}`}>
                {msg.text}
              </p>
            )}
          </form>
        ) : (
          <p className="mt-5 rounded-md bg-raised px-3 py-2.5 text-muted">Perubahan stok dilakukan manager atau owner.</p>
        )}

        <h3 className="mt-6 font-medium">Riwayat terakhir</h3>
        {history.status === "loading" && <p className="mt-2 text-muted">Memuat…</p>}
        {history.status === "error" && <p className="mt-2 text-[var(--pill-negative-ink)]">Gagal memuat riwayat.</p>}
        {history.status === "ready" && history.data.length === 0 && <p className="mt-2 text-muted">Belum ada pergerakan tercatat.</p>}
        {history.status === "ready" && history.data.length > 0 && (
          <ul className="num mt-2">
            {history.data.map((m) => {
              const at = m.createdAt?.toDate();
              return (
                <li key={m.id} className="flex items-start justify-between gap-3 border-t border-rule py-2 first:border-t-0">
                  <span className="min-w-0">
                    <span className="block">{MOVEMENT_LABEL[m.type]}</span>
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
        )}
      </div>
    </div>
  );
}
