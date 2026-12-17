"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Shell } from "@/components/dashboard/shell";
import { ErrorBlock, Panel, PanelHeader, SkeletonRows } from "@/components/dashboard/ui";
import { useAllStores } from "@/components/org/use-org";
import { useSettings } from "@/components/org/use-records";
import { Field, inputCls, primaryBtn, secondaryBtn } from "@/components/side-panel";
import { rupiah } from "@/lib/format";
import { BIZ_ID, db } from "@/lib/firebase";
import { charges, ratesOf } from "@/lib/pos/charges";
import { saveSettings, validateSettings } from "@/lib/pos/org-service";
import { PosError } from "@/lib/pos/pos-service";
import type { Member, Settings } from "@/lib/pos/types";
import { BackupPanel } from "./backup-panel";

export function SettingsView({ member }: { member: Member; uid: string }) {
  const settings = useSettings();
  const stores = useAllStores();
  // pesan disimpan di sini: formulir dibuat ulang (key) begitu data tersimpan kembali dari server
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const storeCount = stores.status === "ready" ? stores.data.filter((s) => s.active).length : 0;
  const s = settings.status === "ready" ? settings.data : null;
  const finding = !s
    ? null
    : s.taxEnabled || s.serviceRate
      ? `Struk menambahkan ${[s.serviceRate ? `service ${s.serviceRate}%` : "", s.taxEnabled ? `${s.taxName} ${s.taxRate}%` : ""].filter(Boolean).join(" dan ")} di atas harga menu. Omzet di laporan tetap tanpa pajak.`
      : "Harga di menu sudah final: tidak ada pajak atau service charge yang ditambahkan di struk.";

  return (
    <Shell member={member} storeCount={storeCount} current="pengaturan">
      <div className="pt-2 pb-5 lg:pt-0">
        <h1 className="text-2xl font-medium tracking-[-0.01em]">Pengaturan</h1>
        <p className="mt-1 max-w-[680px] text-muted" aria-live="polite">
          {finding ?? "Memuat pengaturan…"}
        </p>
      </div>
      {settings.status === "loading" && (
        <Panel>
          <SkeletonRows rows={6} />
        </Panel>
      )}
      {settings.status === "error" && (
        <Panel className="pt-4">
          <ErrorBlock what="pengaturan" retry={settings.retry} />
        </Panel>
      )}
      {/* key: setelah tersimpan, formulir dibuat ulang dari data server */}
      {s && <SettingsForm key={JSON.stringify(s, (k, v) => (k === "updatedAt" ? undefined : v))} initial={s} msg={notice} setMsg={setNotice} />}
      <BackupPanel />
    </Shell>
  );
}

type Msg = { ok: boolean; text: string } | null;
function SettingsForm({ initial, msg, setMsg }: { initial: Settings; msg: Msg; setMsg: (m: Msg) => void }) {
  const [v, setV] = useState<Settings>(initial);
  const [shownErrors, setShownErrors] = useState<ReturnType<typeof validateSettings>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Settings>(k: K, val: Settings[K]) => {
    setV((p) => ({ ...p, [k]: val }));
    setMsg(null);
  };
  const dirty = JSON.stringify({ ...v, updatedAt: null }) !== JSON.stringify({ ...initial, updatedAt: null });
  const example = charges(50_000, 0, ratesOf(v));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateSettings(v);
    setShownErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await saveSettings(db, BIZ_ID, v);
      setMsg({ ok: true, text: "Tersimpan. Struk berikutnya memakai pengaturan ini." });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof PosError ? err.message : "Gagal menyimpan. Periksa koneksi lalu coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  const bank = (i: number, k: "bank" | "number" | "holder", val: string) =>
    set("banks", v.banks.map((b, j) => (j === i ? { ...b, [k]: val } : b)));

  return (
    <form onSubmit={save} noValidate className="grid items-start gap-3 xl:grid-cols-2">
      <Panel>
        <PanelHeader title="Usaha" />
        <div className="grid gap-4 px-5 pb-5">
          <Field id="set-name" label="Nama usaha" error={shownErrors.businessName} hint="Dicetak di kepala struk dan penawaran.">
            <input id="set-name" className={inputCls} value={v.businessName} onChange={(e) => set("businessName", e.target.value)} aria-invalid={!!shownErrors.businessName} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="set-phone" label="Telepon / WhatsApp">
              <input id="set-phone" className={inputCls} inputMode="tel" value={v.phone} onChange={(e) => set("phone", e.target.value)} placeholder="0812…" />
            </Field>
            <Field id="set-npwp" label="NPWP" hint="Opsional, dicetak di struk kalau diisi.">
              <input id="set-npwp" className={inputCls} value={v.npwp} onChange={(e) => set("npwp", e.target.value)} />
            </Field>
          </div>
          <Field id="set-footer" label="Pesan di bawah struk">
            <input id="set-footer" className={inputCls} value={v.receiptFooter} onChange={(e) => set("receiptFooter", e.target.value)} maxLength={120} />
          </Field>
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Pajak & service charge" />
        <div className="grid gap-4 px-5 pb-5">
          <label className="flex items-start gap-3">
            <input type="checkbox" checked={v.taxEnabled} onChange={(e) => set("taxEnabled", e.target.checked)} className="mt-1 size-4 accent-ink" />
            <span>
              <span className="font-medium">Tambahkan pajak di struk</span>
              <span className="block text-muted">Restoran & kafe biasanya kena PB1 10% (pajak daerah), bukan PPN.</span>
            </span>
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="set-taxname" label="Nama pajak">
              <input id="set-taxname" className={inputCls} value={v.taxName} onChange={(e) => set("taxName", e.target.value)} disabled={!v.taxEnabled} />
            </Field>
            <Field id="set-tax" label="Tarif pajak (%)" error={shownErrors.taxRate}>
              <input id="set-tax" className={`${inputCls} num`} type="number" min={0} max={30} step="0.5" inputMode="decimal" value={v.taxRate} onChange={(e) => set("taxRate", Number(e.target.value))} disabled={!v.taxEnabled} aria-invalid={!!shownErrors.taxRate} />
            </Field>
            <Field id="set-service" label="Service (%)" error={shownErrors.serviceRate} hint="0 = tidak ada.">
              <input id="set-service" className={`${inputCls} num`} type="number" min={0} max={20} step="0.5" inputMode="decimal" value={v.serviceRate} onChange={(e) => set("serviceRate", Number(e.target.value))} aria-invalid={!!shownErrors.serviceRate} />
            </Field>
          </div>
          <dl className="num grid gap-1 rounded-md bg-raised px-4 py-3">
            <div className="flex justify-between text-muted">
              <dt>Contoh pesanan</dt>
              <dd>{rupiah(example.net)}</dd>
            </div>
            {example.service > 0 && (
              <div className="flex justify-between text-muted">
                <dt>Service {v.serviceRate}%</dt>
                <dd>{rupiah(example.service)}</dd>
              </div>
            )}
            {example.tax > 0 && (
              <div className="flex justify-between text-muted">
                <dt>
                  {v.taxName || "Pajak"} {v.taxRate}%
                </dt>
                <dd>{rupiah(example.tax)}</dd>
              </div>
            )}
            <div className="flex justify-between font-medium">
              <dt>Dibayar pelanggan</dt>
              <dd>{rupiah(example.total)}</dd>
            </div>
          </dl>
        </div>
      </Panel>

      <Panel className="xl:col-span-2">
        <PanelHeader
          title="Rekening pembayaran"
          right={
            <button type="button" onClick={() => set("banks", [...v.banks, { bank: "", number: "", holder: "" }])} className="flex h-8 items-center gap-1.5 rounded-md px-2 font-medium text-ink hover:bg-active" disabled={v.banks.length >= 4}>
              <Plus size={14} strokeWidth={2} aria-hidden />
              Tambah rekening
            </button>
          }
        />
        <div className="px-5 pb-5">
          <p className="text-muted">Dicetak di penawaran harga dan di struk pembayaran transfer, supaya pelanggan tahu ke mana harus membayar.</p>
          {v.banks.length === 0 && <p className="mt-3 text-muted">Belum ada rekening.</p>}
          <ul className="mt-3 grid gap-3">
            {v.banks.map((b, i) => (
              <li key={i} className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_auto]">
                <Field id={`bank-${i}`} label="Bank">
                  <input id={`bank-${i}`} className={inputCls} value={b.bank} onChange={(e) => bank(i, "bank", e.target.value)} placeholder="BCA" />
                </Field>
                <Field id={`bankno-${i}`} label="Nomor rekening">
                  <input id={`bankno-${i}`} className={`${inputCls} num`} inputMode="numeric" value={b.number} onChange={(e) => bank(i, "number", e.target.value)} />
                </Field>
                <Field id={`bankholder-${i}`} label="Atas nama">
                  <input id={`bankholder-${i}`} className={inputCls} value={b.holder} onChange={(e) => bank(i, "holder", e.target.value)} />
                </Field>
                <button type="button" onClick={() => set("banks", v.banks.filter((_, j) => j !== i))} aria-label={`Hapus rekening ${b.bank || i + 1}`} className="flex size-10 items-center justify-center rounded-md text-muted hover:bg-active hover:text-ink">
                  <Trash2 size={16} strokeWidth={1.5} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          {shownErrors.banks && <p className="mt-2 text-xs text-[var(--pill-negative-ink)]">{shownErrors.banks}</p>}
        </div>
      </Panel>

      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 bg-ground py-3 xl:col-span-2">
        <button type="submit" className={primaryBtn} disabled={busy || !dirty}>
          {busy ? "Menyimpan…" : "Simpan pengaturan"}
        </button>
        {dirty && !busy && (
          <button type="button" className={secondaryBtn} onClick={() => { setV(initial); setShownErrors({}); }}>
            Batalkan perubahan
          </button>
        )}
        <p role="status" className={msg?.ok === false ? "text-[var(--pill-negative-ink)]" : "text-muted"}>
          {msg?.text ?? (dirty ? "Ada perubahan yang belum disimpan." : "")}
        </p>
      </div>
    </form>
  );
}
