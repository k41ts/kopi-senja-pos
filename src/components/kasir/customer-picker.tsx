"use client";

import { UserRound, X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { type CustomerRow, useCustomers } from "@/components/org/use-records";
import { inputCls } from "@/components/side-panel";
import { BIZ_ID, db } from "@/lib/firebase";
import { num, rupiah } from "@/lib/format";
import { createCustomer, digits, validateCustomer } from "@/lib/pos/org-service";
import { PosError } from "@/lib/pos/pos-service";

export type PickedCustomer = { id: string; name: string; phone: string };

/** Baris "Pelanggan" di keranjang: cari nama/nomor HP, atau daftarkan pelanggan baru tanpa meninggalkan kasir. */
export function CustomerPicker({ value, onChange, disabled }: { value: PickedCustomer | null; onChange: (c: PickedCustomer | null) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md bg-raised px-3 py-2">
        <span className="flex min-w-0 items-center gap-2">
          <UserRound size={16} strokeWidth={1.5} aria-hidden className="flex-none text-muted" />
          <span className="min-w-0 truncate">
            <span className="font-medium">{value.name}</span>
            {value.phone && <span className="num text-muted"> · {value.phone}</span>}
          </span>
        </span>
        {!disabled && (
          <button type="button" onClick={() => onChange(null)} aria-label={`Lepas pelanggan ${value.name}`} className="flex size-7 flex-none items-center justify-center rounded text-muted hover:bg-active hover:text-ink">
            <X size={14} aria-hidden />
          </button>
        )}
      </div>
    );
  }
  if (!open) {
    return (
      <button type="button" disabled={disabled} onClick={() => setOpen(true)} className="flex items-center gap-1.5 self-start text-muted hover:text-ink disabled:opacity-50">
        <UserRound size={14} strokeWidth={1.5} aria-hidden />+ Pilih pelanggan
      </button>
    );
  }
  return <Search onPick={(c) => { onChange(c); setOpen(false); }} onClose={() => setOpen(false)} />;
}

function Search({ onPick, onClose }: { onPick: (c: PickedCustomer) => void; onClose: () => void }) {
  const id = useId();
  const customers = useCustomers();
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState("");
  const list = useMemo(() => (customers.status === "ready" ? customers.data : []), [customers]);
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return list.slice().sort((a, b) => (b.lastVisitAt?.toMillis() ?? 0) - (a.lastVisitAt?.toMillis() ?? 0)).slice(0, 5);
    const d = digits(t);
    return list.filter((c) => c.name.toLowerCase().includes(t) || (d.length >= 3 && c.phone.includes(d))).slice(0, 6);
  }, [list, q]);
  const pick = (c: CustomerRow) => onPick({ id: c.id, name: c.name, phone: c.phone });

  // teks yang diketik dipakai sebagai nama, atau nomor HP kalau isinya angka
  const isPhone = /^[\d\s+-]{6,}$/.test(q.trim());
  async function create() {
    const input = { name: isPhone ? "" : q.trim(), phone: isPhone ? q : "", email: "", note: "" };
    if (!input.name) {
      setErr("Ketik nama pelanggan dulu, nomor HP bisa ditambah nanti di halaman Pelanggan.");
      return;
    }
    if (Object.keys(validateCustomer(input)).length) return;
    setCreating(true);
    setErr("");
    try {
      const newId = await createCustomer(db, BIZ_ID, input);
      onPick({ id: newId, name: input.name, phone: "" });
    } catch (e) {
      setErr(e instanceof PosError ? e.message : "Gagal menyimpan pelanggan.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="rounded-md border border-control p-2">
      <div className="flex items-center gap-1">
        <label htmlFor={id} className="sr-only">
          Cari pelanggan
        </label>
        <input
          id={id}
          autoFocus
          value={q}
          onChange={(e) => { setQ(e.target.value); setErr(""); }}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "Enter" && matches.length === 1) pick(matches[0]);
          }}
          placeholder="Nama atau nomor HP"
          autoComplete="off"
          className={`${inputCls} h-9`}
        />
        <button type="button" onClick={onClose} aria-label="Batal pilih pelanggan" className="flex size-9 flex-none items-center justify-center rounded-md text-muted hover:bg-active hover:text-ink">
          <X size={16} aria-hidden />
        </button>
      </div>
      <ul className="mt-1 max-h-48 overflow-y-auto">
        {customers.status === "loading" && <li className="px-2 py-2 text-muted">Memuat pelanggan…</li>}
        {matches.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => pick(c)} className="flex w-full items-baseline justify-between gap-3 rounded px-2 py-2 text-left hover:bg-active">
              <span className="min-w-0 truncate">
                {c.name}
                {c.phone && <span className="num text-muted"> · {c.phone}</span>}
              </span>
              <span className="num flex-none text-xs text-muted">{c.visitCount ? `${num(c.visitCount)}× · ${rupiah(c.totalSpent)}` : "baru"}</span>
            </button>
          </li>
        ))}
        {customers.status === "ready" && q.trim() && matches.length === 0 && <li className="px-2 py-2 text-muted">Belum terdaftar.</li>}
      </ul>
      {q.trim() && !isPhone && !matches.some((m) => m.name.toLowerCase() === q.trim().toLowerCase()) && (
        <button type="button" onClick={create} disabled={creating} className="mt-1 w-full rounded px-2 py-2 text-left font-medium hover:bg-active disabled:opacity-60">
          {creating ? "Menyimpan…" : `+ Daftarkan “${q.trim()}” sebagai pelanggan baru`}
        </button>
      )}
      {err && <p className="mt-1 px-2 text-xs text-[var(--pill-negative-ink)]">{err}</p>}
    </div>
  );
}
