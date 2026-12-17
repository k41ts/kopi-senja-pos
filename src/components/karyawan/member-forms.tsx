"use client";

import { useState } from "react";
import { ROLE_LABEL } from "@/components/cabang/store-form";
import type { StoreRow } from "@/components/dashboard/use-dashboard-data";
import type { InviteRow, MemberRow } from "@/components/org/use-org";
import { Field, PanelTitle, inputCls, primaryBtn, secondaryBtn } from "@/components/side-panel";
import { BIZ_ID, db } from "@/lib/firebase";
import { PosError } from "@/lib/pos/pos-service";
import { type CrewRole, type InviteInput, cancelInvite, inviteMember, setMemberActive, updateMember, validateInvite } from "@/lib/pos/team-service";
import type { Member } from "@/lib/pos/types";

const ROLE_HELP: Record<CrewRole, string> = {
  manager: "Layar kasir, batalkan transaksi, restock dan stock opname di cabangnya.",
  cashier: "Layar kasir dan lihat stok cabangnya. Tidak bisa membatalkan transaksi.",
};

type Msg = { ok: boolean; text: string } | null;

function Status({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return (
    <p role={msg.ok ? "status" : "alert"} className={`mt-2 ${msg.ok ? "text-positive" : "text-[var(--pill-negative-ink)]"}`}>
      {msg.text}
    </p>
  );
}

function RolePicker({ value, onChange, disabled }: { value: CrewRole; onChange: (r: CrewRole) => void; disabled?: boolean }) {
  return (
    <fieldset disabled={disabled}>
      <legend className="font-medium">Role</legend>
      <div className="mt-1.5 flex flex-col gap-2">
        {(["cashier", "manager"] as const).map((r) => (
          <label
            key={r}
            className={`flex cursor-pointer gap-3 rounded-md border px-3 py-2.5 ${value === r ? "border-ink" : "border-control hover:border-ink"} has-[:focus-visible]:outline-2`}
          >
            <input type="radio" name="role" value={r} checked={value === r} onChange={() => onChange(r)} className="mt-1 accent-ink" />
            <span>
              <span className="block font-medium">{ROLE_LABEL[r]}</span>
              <span className="block text-xs text-muted">{ROLE_HELP[r]}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function StoreChecks({
  stores,
  value,
  onChange,
  error,
  disabled,
}: {
  stores: StoreRow[];
  value: string[];
  onChange: (ids: string[]) => void;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} aria-describedby={error ? "stores-msg" : undefined}>
      <legend className="font-medium">Cabang</legend>
      <div className="mt-1.5 grid grid-cols-2 gap-2">
        {stores
          .filter((s) => s.active || value.includes(s.id))
          .map((s) => {
            const on = value.includes(s.id);
            return (
              <label key={s.id} className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 h-10 ${on ? "border-ink" : "border-control hover:border-ink"}`}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => onChange(on ? value.filter((x) => x !== s.id) : [...value, s.id])}
                  className="accent-ink"
                />
                <span className="truncate">{s.city}</span>
                {!s.active && <span className="text-xs text-muted">tutup</span>}
              </label>
            );
          })}
      </div>
      {error && (
        <p id="stores-msg" className="mt-1 text-xs text-[var(--pill-negative-ink)]">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function InviteForm({
  stores,
  memberEmails,
  me,
  uid,
  onClose,
  onInvited,
}: {
  stores: StoreRow[];
  memberEmails: string[];
  me: Member;
  uid: string;
  onClose: () => void;
  onInvited: (email: string) => void;
}) {
  const [v, setV] = useState<InviteInput>({ name: "", email: "", role: "cashier", storeIds: [] });
  const [errors, setErrors] = useState<Partial<Record<keyof InviteInput, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateInvite(v);
    setErrors(errs);
    setMsg(null);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      onInvited(await inviteMember(db, BIZ_ID, v, { uid, name: me.name }, memberEmails));
    } catch (err) {
      setMsg({ ok: false, text: err instanceof PosError ? err.message : "Gagal mengirim undangan. Coba lagi." });
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex h-full flex-col">
      <PanelTitle id="member-panel-title" title="Undang karyawan" sub="Mereka membuat akun sendiri dengan email ini." onClose={onClose} />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-5">
        <Field id="iv-name" label="Nama" error={errors.name}>
          <input
            id="iv-name"
            value={v.name}
            onChange={(e) => setV((p) => ({ ...p, name: e.target.value }))}
            maxLength={60}
            autoComplete="off"
            className={inputCls}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? "iv-name-msg" : undefined}
          />
        </Field>
        <Field id="iv-email" label="Email" error={errors.email}>
          <input
            id="iv-email"
            type="email"
            value={v.email}
            onChange={(e) => setV((p) => ({ ...p, email: e.target.value }))}
            maxLength={80}
            autoComplete="off"
            className={inputCls}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "iv-email-msg" : undefined}
          />
        </Field>
        <RolePicker value={v.role} onChange={(role) => setV((p) => ({ ...p, role }))} />
        <StoreChecks stores={stores} value={v.storeIds} onChange={(storeIds) => setV((p) => ({ ...p, storeIds }))} error={errors.storeIds} />
      </div>
      <div className="flex-none border-t border-rule px-5 py-4">
        <button type="submit" disabled={busy} className={primaryBtn}>
          {busy ? "Menyimpan…" : "Buat undangan"}
        </button>
        <Status msg={msg} />
      </div>
    </form>
  );
}

export function InviteDetail({ invite, stores, onClose }: { invite: InviteRow; stores: StoreRow[]; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const names = invite.storeIds.map((id) => stores.find((s) => s.id === id)?.city ?? id).join(", ");
  return (
    <div className="flex h-full flex-col">
      <PanelTitle id="member-panel-title" title={invite.name} sub={`${ROLE_LABEL[invite.role]} · ${names}`} onClose={onClose} />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-5">
        <p className="rounded-md bg-raised px-3 py-2.5">Undangan untuk {invite.email} menunggu diterima.</p>
        <div>
          <h3 className="font-medium">Kirim pesan ini ke {invite.name.split(" ")[0]}</h3>
          <ol className="mt-1.5 list-decimal pl-5 text-muted">
            <li>Buka halaman masuk El Robusta POS.</li>
            <li>Pilih &ldquo;Buat akun&rdquo; di bawah tombol Masuk.</li>
            <li>Daftar dengan {invite.email} dan buat password sendiri, atau pilih &ldquo;Daftar dengan Google&rdquo; kalau email itu akun Google.</li>
          </ol>
          <p className="mt-2 text-xs text-muted">Role dan cabang langsung terpasang setelah akunnya dibuat. Undangan ini otomatis hilang dari daftar.</p>
        </div>
      </div>
      <div className="flex-none border-t border-rule px-5 py-4">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await cancelInvite(db, BIZ_ID, invite.id);
              onClose();
            } catch {
              setMsg({ ok: false, text: "Gagal membatalkan. Coba lagi." });
              setBusy(false);
            }
          }}
          className={secondaryBtn}
        >
          Batalkan undangan
        </button>
        <Status msg={msg} />
      </div>
    </div>
  );
}

export function MemberForm({ person, stores, isSelf, onClose }: { person: MemberRow; stores: StoreRow[]; isSelf: boolean; onClose: () => void }) {
  const isOwnerRow = person.role === "owner";
  const [role, setRole] = useState<CrewRole>(isOwnerRow ? "manager" : (person.role as CrewRole));
  const [storeIds, setStoreIds] = useState(person.storeIds);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [err, setErr] = useState<string | undefined>();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!storeIds.length) return setErr("Pilih minimal satu cabang.");
    setErr(undefined);
    setBusy(true);
    try {
      await updateMember(db, BIZ_ID, person.uid, { role, storeIds });
      setMsg({ ok: true, text: "Tersimpan. Berlaku penuh saat dia membuka ulang aplikasi." });
    } catch (e2) {
      setMsg({ ok: false, text: e2 instanceof PosError ? e2.message : "Gagal menyimpan. Coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  async function toggle() {
    setBusy(true);
    setMsg(null);
    try {
      await setMemberActive(db, BIZ_ID, person.uid, !person.active);
      setMsg({ ok: true, text: person.active ? "Akses dicabut. Dia tidak bisa membuka data apa pun lagi." : "Akses dipulihkan." });
    } catch {
      setMsg({ ok: false, text: "Gagal mengubah status. Coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex h-full flex-col">
      <PanelTitle id="member-panel-title" title={person.name} sub={person.email} onClose={onClose} />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-5">
        {isOwnerRow ? (
          <p className="rounded-md bg-raised px-3 py-2.5 text-muted">
            {isSelf ? "Ini akun kamu. " : ""}Owner punya akses ke semua cabang, laporan, dan pengaturan. Role owner tidak bisa diubah dari sini supaya bisnis tidak terkunci.
          </p>
        ) : (
          <>
            {!person.active && <p className="rounded-md bg-raised px-3 py-2.5 text-muted">Akun ini nonaktif: tidak bisa masuk dan tidak bisa membaca data.</p>}
            <RolePicker value={role} onChange={setRole} disabled={!person.active} />
            <StoreChecks stores={stores} value={storeIds} onChange={setStoreIds} error={err} disabled={!person.active} />
          </>
        )}
      </div>
      {!isOwnerRow && (
        <div className="flex-none border-t border-rule px-5 py-4">
          <div className="flex flex-wrap gap-2">
            {person.active && (
              <button type="submit" disabled={busy} className={primaryBtn}>
                {busy ? "Menyimpan…" : "Simpan perubahan"}
              </button>
            )}
            <button type="button" onClick={toggle} disabled={busy} className={secondaryBtn}>
              {person.active ? "Cabut akses" : "Aktifkan lagi"}
            </button>
          </div>
          <Status msg={msg} />
        </div>
      )}
    </form>
  );
}
