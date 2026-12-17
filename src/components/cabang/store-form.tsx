"use client";

import Link from "next/link";
import { useState } from "react";
import type { StoreRow } from "@/components/dashboard/use-dashboard-data";
import type { MemberRow } from "@/components/org/use-org";
import { Field, PanelTitle, inputCls, primaryBtn, secondaryBtn } from "@/components/side-panel";
import { BIZ_ID, db } from "@/lib/firebase";
import { PosError } from "@/lib/pos/pos-service";
import { type StoreInput, createStore, setStoreActive, updateStore, validateStore } from "@/lib/pos/store-service";

export const ROLE_LABEL = { owner: "Owner", manager: "Manager", cashier: "Kasir" } as const;

/** "Malang" → "MLG": huruf pertama + konsonan berikutnya, cukup sebagai saran awal. */
function suggestCode(city: string) {
  const letters = city.toUpperCase().replace(/[^A-Z]/g, "");
  if (letters.length < 3) return letters;
  const cons = letters.slice(1).replace(/[AIUEO]/g, "");
  return (letters[0] + cons + letters.slice(1)).slice(0, 3);
}

export function StoreForm({
  store,
  stores,
  team,
  onClose,
  onCreated,
}: {
  store: StoreRow | null;
  stores: StoreRow[];
  team: MemberRow[];
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const isNew = !store;
  const [v, setV] = useState<StoreInput>({
    city: store?.city ?? "",
    name: store?.name ?? "",
    code: store?.code ?? "",
    address: store?.address ?? "",
  });
  const [touched, setTouched] = useState({ name: !!store, code: !!store });
  const [errors, setErrors] = useState<Partial<Record<keyof StoreInput, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const activeOthers = stores.filter((s) => s.active && s.id !== store?.id).length;
  const assigned = team.filter((m) => m.active && m.role !== "owner");
  const blockReason = !store?.active
    ? null
    : activeOthers === 0
      ? "Ini satu-satunya cabang aktif."
      : assigned.length
        ? `${assigned.length} karyawan masih ditugaskan di sini. Pindahkan dulu di halaman Karyawan.`
        : null;

  function setCity(city: string) {
    setV((p) => ({
      ...p,
      city,
      name: touched.name ? p.name : city.trim() ? `Kopi Senja - ${city.trim()}` : "",
      code: touched.code || !isNew ? p.code : suggestCode(city),
    }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateStore(v, isNew);
    if (isNew && !errs.code && stores.some((s) => s.code === v.code)) errs.code = `Kode ${v.code} sudah dipakai cabang lain.`;
    setErrors(errs);
    setMsg(null);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      if (isNew) {
        const id = await createStore(db, BIZ_ID, v);
        onCreated(id);
      } else {
        await updateStore(db, BIZ_ID, store.id, v);
        setMsg({ ok: true, text: "Tersimpan." });
      }
    } catch (err) {
      setMsg({ ok: false, text: err instanceof PosError ? err.message : "Gagal menyimpan. Periksa koneksi lalu coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive() {
    if (!store) return;
    setBusy(true);
    setMsg(null);
    try {
      await setStoreActive(db, BIZ_ID, store.id, !store.active);
      setMsg({ ok: true, text: store.active ? "Cabang dinonaktifkan. Riwayatnya tetap ada di laporan." : "Cabang aktif lagi." });
    } catch {
      setMsg({ ok: false, text: "Gagal mengubah status. Coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  const err = (k: keyof StoreInput) => (errors[k] ? { "aria-invalid": true, "aria-describedby": `sf-${k}-msg` } : {});

  return (
    <form onSubmit={submit} noValidate className="flex h-full flex-col">
      <PanelTitle
        id="store-form-title"
        title={isNew ? "Cabang baru" : store.city}
        sub={isNew ? "Produk dan harga mengikuti katalog pusat." : store.active ? `Kode ${store.code}` : `Kode ${store.code} · nonaktif`}
        onClose={onClose}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-5">
        {store && !store.active && (
          <p className="rounded-md bg-raised px-3 py-2.5 text-muted">Cabang ini nonaktif: tidak muncul di layar kasir dan stok, tapi riwayatnya tetap ada di laporan.</p>
        )}
        <Field id="sf-city" label="Kota" error={errors.city}>
          <input id="sf-city" value={v.city} onChange={(e) => setCity(e.target.value)} maxLength={40} className={inputCls} {...err("city")} />
        </Field>
        <Field id="sf-name" label="Nama cabang" error={errors.name} hint="Dicetak di bagian atas struk.">
          <input
            id="sf-name"
            value={v.name}
            onChange={(e) => {
              setTouched((t) => ({ ...t, name: true }));
              setV((p) => ({ ...p, name: e.target.value }));
            }}
            maxLength={60}
            className={inputCls}
            {...err("name")}
          />
        </Field>
        {isNew ? (
          <Field id="sf-code" label="Kode" error={errors.code} hint="3 huruf, dipakai di nomor struk (MLG-20261217-0001). Tidak bisa diubah nanti.">
            <input
              id="sf-code"
              value={v.code}
              onChange={(e) => {
                setTouched((t) => ({ ...t, code: true }));
                setV((p) => ({ ...p, code: e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3) }));
              }}
              className={`${inputCls} w-[120px] font-medium tracking-wide`}
              autoComplete="off"
              {...err("code")}
            />
          </Field>
        ) : null}
        <Field id="sf-address" label="Alamat" error={errors.address}>
          <textarea
            id="sf-address"
            value={v.address}
            onChange={(e) => setV((p) => ({ ...p, address: e.target.value }))}
            maxLength={120}
            rows={2}
            className={`${inputCls} h-auto py-2`}
            {...err("address")}
          />
        </Field>

        {isNew ? (
          <p className="rounded-md bg-raised px-3 py-2.5 text-muted">
            Semua produk langsung tersedia dengan stok 0. Isi stok awal dari halaman Stok, lalu tugaskan karyawan dari halaman Karyawan.
          </p>
        ) : (
          <div>
            <h3 className="font-medium">Tim di cabang ini</h3>
            {assigned.length === 0 ? (
              <p className="mt-1.5 text-muted">Belum ada karyawan.</p>
            ) : (
              <ul className="mt-1.5">
                {assigned.map((m) => (
                  <li key={m.uid} className="flex justify-between gap-3 border-t border-rule py-2 first:border-t-0">
                    <span className="truncate">{m.name}</span>
                    <span className="flex-none text-muted">{ROLE_LABEL[m.role]}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/karyawan" className="mt-1 inline-block font-medium hover:underline">
              Atur karyawan
            </Link>
          </div>
        )}
      </div>

      <div className="flex-none border-t border-rule px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={busy} className={primaryBtn}>
            {busy ? "Menyimpan…" : isNew ? "Tambah cabang" : "Simpan perubahan"}
          </button>
          {store && (
            <button type="button" onClick={toggleActive} disabled={busy || !!blockReason} className={secondaryBtn}>
              {store.active ? "Nonaktifkan" : "Aktifkan lagi"}
            </button>
          )}
        </div>
        {blockReason && <p className="mt-2 text-xs text-muted">Tidak bisa dinonaktifkan: {blockReason}</p>}
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={`mt-2 ${msg.ok ? "text-positive" : "text-[var(--pill-negative-ink)]"}`}>
            {msg.text}
          </p>
        )}
      </div>
    </form>
  );
}
