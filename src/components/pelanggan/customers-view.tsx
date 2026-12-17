"use client";

import { Plus } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Shell } from "@/components/dashboard/shell";
import { ErrorBlock, Panel, SkeletonRows } from "@/components/dashboard/ui";
import { useStores } from "@/components/dashboard/use-dashboard-data";
import { type CustomerRow, useCustomerHistory, useCustomers } from "@/components/org/use-records";
import { Field, ListWithPanel, PanelTitle, SearchBox, Segmented, inputCls, primaryBtn } from "@/components/side-panel";
import { BIZ_ID, db } from "@/lib/firebase";
import { num, rupiah, shortDate } from "@/lib/format";
import { netOf } from "@/lib/pos/charges";
import { type CustomerInput, createCustomer, digits, updateCustomer, validateCustomer } from "@/lib/pos/org-service";
import { PosError, jakartaKeys } from "@/lib/pos/pos-service";
import type { Member } from "@/lib/pos/types";

type Sel = { mode: "new" } | { mode: "edit"; id: string } | null;
type Sort = "recent" | "spent" | "name";
const DAY = 86_400_000;

const fmtPhone = (p: string) => p.replace(/^(\d{4})(\d{4})(\d+)$/, "$1-$2-$3");

export function CustomersView({ member }: { member: Member; uid: string }) {
  const customers = useCustomers();
  const stores = useStores();
  const [sel, setSel] = useState<Sel>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const close = useCallback(() => setSel(null), []);
  const storeCount = stores.status === "ready" ? stores.data.length : 0;

  const all = useMemo(() => (customers.status === "ready" ? customers.data : []), [customers]);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const d = digits(t);
    const f = all.filter((c) => !t || c.name.toLowerCase().includes(t) || (d.length >= 3 && c.phone.includes(d)) || c.email.includes(t));
    const at = (c: CustomerRow) => c.lastVisitAt?.toMillis() ?? 0;
    return f.sort((a, b) => (sort === "spent" ? b.totalSpent - a.totalSpent : sort === "recent" ? at(b) - at(a) : 0) || a.name.localeCompare(b.name, "id"));
  }, [all, q, sort]);

  // eslint-disable-next-line react-hooks/purity -- cukup dihitung saat render; selisih detik tidak berarti
  const now = Date.now();
  const active30 = all.filter((c) => (c.lastVisitAt?.toMillis() ?? 0) > now - 30 * DAY).length;
  const top = all.reduce<CustomerRow | null>((a, c) => (!a || c.totalSpent > a.totalSpent ? c : a), null);
  const finding =
    customers.status !== "ready"
      ? null
      : all.length === 0
        ? "Belum ada pelanggan. Daftarkan dari kasir saat pembayaran, atau tambahkan di sini."
        : `${num(all.length)} pelanggan terdaftar, ${num(active30)} belanja dalam 30 hari terakhir.${top && top.totalSpent > 0 ? ` Belanja terbesar: ${top.name}, ${rupiah(top.totalSpent)} dari ${num(top.visitCount)} kunjungan.` : ""}`;

  const selected = sel?.mode === "edit" ? (all.find((c) => c.id === sel.id) ?? null) : null;

  const list = (
    <Panel className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 px-4 pt-4 pb-3">
        <SearchBox id="cust-q" value={q} onChange={setQ} placeholder="Cari nama, nomor HP, atau email" />
        <Segmented<Sort>
          label="Urutkan"
          value={sort}
          onChange={setSort}
          options={[
            { id: "recent", label: "Terakhir datang" },
            { id: "spent", label: "Belanja terbesar" },
            { id: "name", label: "Nama" },
          ]}
        />
      </div>
      {customers.status === "loading" && <SkeletonRows rows={6} />}
      {customers.status === "error" && <ErrorBlock what="pelanggan" retry={customers.retry} />}
      {customers.status === "ready" && rows.length === 0 && <p className="px-5 pt-2 pb-6 text-muted">{all.length ? `Tidak ada pelanggan yang cocok dengan “${q}”.` : "Belum ada pelanggan."}</p>}
      {rows.length > 0 && (
        <table className="num w-full">
          <caption className="sr-only">Daftar pelanggan</caption>
          <thead className="hidden md:table-header-group">
            <tr className="text-left text-xs text-muted">
              <th className="px-5 pb-2 font-normal">Nama</th>
              <th className="pb-2 font-normal">Nomor HP</th>
              <th className="pb-2 text-right font-normal">Kunjungan</th>
              <th className="pb-2 text-right font-normal">Total belanja</th>
              <th className="px-5 pb-2 text-right font-normal">Terakhir</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 300).map((c) => {
              const isSel = sel?.mode === "edit" && sel.id === c.id;
              const last = c.lastVisitAt ? jakartaKeys(c.lastVisitAt.toDate()).dateKey : null;
              return (
                <tr key={c.id} onClick={() => setSel({ mode: "edit", id: c.id })} className={`cursor-pointer border-t border-rule ${isSel ? "bg-active" : "hover:bg-[#fafafa]"}`}>
                  <td className="px-5 py-2.5">
                    <button type="button" className="text-left font-medium" aria-expanded={isSel} onClick={(e) => { e.stopPropagation(); setSel({ mode: "edit", id: c.id }); }}>
                      {c.name}
                    </button>
                    <span className="block text-xs text-muted md:hidden">
                      {c.phone ? fmtPhone(c.phone) : "tanpa nomor"} · {num(c.visitCount)}× · {rupiah(c.totalSpent)}
                    </span>
                  </td>
                  <td className="hidden py-2.5 text-muted md:table-cell">{c.phone ? fmtPhone(c.phone) : "—"}</td>
                  <td className="hidden py-2.5 text-right md:table-cell">{num(c.visitCount)}</td>
                  <td className="hidden py-2.5 text-right md:table-cell">{rupiah(c.totalSpent)}</td>
                  <td className="px-5 py-2.5 text-right text-muted">{last ? shortDate(last) : "belum"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {rows.length > 300 && <p className="px-5 py-3 text-muted">Menampilkan 300 dari {num(rows.length)}. Persempit dengan pencarian.</p>}
    </Panel>
  );

  return (
    <Shell member={member} storeCount={storeCount} current="pelanggan">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-2 pb-5 lg:pt-0">
        <div className="min-w-0 max-w-[680px]">
          <h1 className="text-2xl font-medium tracking-[-0.01em]">Pelanggan</h1>
          <p className="mt-1 text-muted" aria-live="polite">
            {finding ?? "Memuat pelanggan…"}
          </p>
        </div>
        <button type="button" onClick={() => setSel({ mode: "new" })} className={`${primaryBtn} flex items-center gap-2`}>
          <Plus size={16} strokeWidth={2} aria-hidden />
          Tambah pelanggan
        </button>
      </div>
      <ListWithPanel
        list={list}
        labelledBy="cust-title"
        onClose={close}
        width={420}
        panel={
          sel === null ? null : sel.mode === "new" ? (
            <CustomerPanel key="new" customer={null} member={member} onClose={close} onCreated={(id) => setSel({ mode: "edit", id })} />
          ) : selected ? (
            <CustomerPanel key={selected.id} customer={selected} member={member} onClose={close} onCreated={() => {}} />
          ) : null
        }
      />
    </Shell>
  );
}

function CustomerPanel({ customer, member, onClose, onCreated }: { customer: CustomerRow | null; member: Member; onClose: () => void; onCreated: (id: string) => void }) {
  const [v, setV] = useState<CustomerInput>({ name: customer?.name ?? "", phone: customer?.phone ?? "", email: customer?.email ?? "", note: customer?.note ?? "" });
  const [errors, setErrors] = useState<ReturnType<typeof validateCustomer>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const history = useCustomerHistory(customer?.id ?? null, member.role === "owner" ? null : member.storeIds);
  const set = (k: keyof CustomerInput, val: string) => { setV((p) => ({ ...p, [k]: val })); setMsg(null); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateCustomer(v);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      if (customer) {
        await updateCustomer(db, BIZ_ID, customer.id, v);
        setMsg({ ok: true, text: "Tersimpan." });
      } else {
        onCreated(await createCustomer(db, BIZ_ID, v));
      }
    } catch (err) {
      setMsg({ ok: false, text: err instanceof PosError ? err.message : "Gagal menyimpan. Coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  const avg = customer && customer.visitCount ? customer.totalSpent / customer.visitCount : 0;
  return (
    <div className="flex h-full flex-col">
      <PanelTitle
        id="cust-title"
        title={customer ? customer.name : "Pelanggan baru"}
        sub={customer ? (customer.visitCount ? `${num(customer.visitCount)} kunjungan · rata-rata ${rupiah(avg)}` : "Belum pernah belanja") : "Bisa juga didaftarkan langsung dari kasir."}
        onClose={onClose}
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        <form onSubmit={save} noValidate className="grid gap-4">
          <Field id="c-name" label="Nama" error={errors.name}>
            <input id="c-name" className={inputCls} value={v.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!errors.name} autoFocus={!customer} />
          </Field>
          <Field id="c-phone" label="Nomor HP" error={errors.phone} hint="Dipakai untuk mencari pelanggan di kasir.">
            <input id="c-phone" className={`${inputCls} num`} inputMode="tel" value={v.phone} onChange={(e) => set("phone", e.target.value)} aria-invalid={!!errors.phone} placeholder="0812…" />
          </Field>
          <Field id="c-email" label="Email" error={errors.email}>
            <input id="c-email" className={inputCls} type="email" value={v.email} onChange={(e) => set("email", e.target.value)} aria-invalid={!!errors.email} />
          </Field>
          <Field id="c-note" label="Catatan" hint="Misalnya: suka less sugar, langganan kantor sebelah.">
            <textarea id="c-note" className={`${inputCls} h-20 py-2`} value={v.note} onChange={(e) => set("note", e.target.value)} />
          </Field>
          <div className="flex items-center gap-3">
            <button type="submit" className={primaryBtn} disabled={busy}>
              {busy ? "Menyimpan…" : customer ? "Simpan" : "Tambah pelanggan"}
            </button>
            <p role="status" className={msg?.ok === false ? "text-[var(--pill-negative-ink)]" : "text-muted"}>
              {msg?.text}
            </p>
          </div>
        </form>

        {customer && (
          <section aria-labelledby="hist-title" className="mt-6">
            <h3 id="hist-title" className="font-medium">
              Riwayat belanja
            </h3>
            {member.role !== "owner" && <p className="text-xs text-muted">Hanya transaksi di cabang Anda.</p>}
            {history.status === "loading" && <SkeletonRows rows={3} />}
            {history.status === "error" && <ErrorBlock what="riwayat" retry={history.retry} />}
            {history.status === "ready" && history.data.length === 0 && <p className="mt-2 text-muted">Belum ada transaksi.</p>}
            {history.status === "ready" && history.data.length > 0 && (
              <ul className="num mt-2">
                {history.data.map((t) => (
                  <li key={t.id} className="border-t border-rule py-2.5 first:border-t-0">
                    <div className="flex justify-between gap-3">
                      <span className={t.status === "void" ? "text-muted line-through" : ""}>{t.number}</span>
                      <span className={`font-medium ${t.status === "void" ? "text-muted line-through" : ""}`}>{rupiah(netOf(t))}</span>
                    </div>
                    <p className="truncate text-xs text-muted">
                      {shortDate(t.dateKey)} · {t.storeName.replace("El Robusta - ", "")} · {t.items.map((i) => `${i.qty} ${i.name}`).join(", ")}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
