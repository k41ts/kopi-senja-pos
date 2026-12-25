"use client";

import { UserPlus } from "lucide-react";
import { useCallback, useState } from "react";
import { ROLE_LABEL } from "@/components/cabang/store-form";
import { Shell } from "@/components/dashboard/shell";
import { ErrorBlock, Panel, SkeletonRows } from "@/components/dashboard/ui";
import { type InviteRow, type MemberRow, useAllStores, useInvites, useMembers } from "@/components/org/use-org";
import { ListWithPanel, Segmented, primaryBtn } from "@/components/side-panel";
import { DEMO_EMAIL } from "@/lib/demo";
import { num } from "@/lib/format";
import type { Member } from "@/lib/pos/types";
import { InviteDetail, InviteForm, MemberForm } from "./member-forms";

type Sel = { kind: "new" } | { kind: "member"; uid: string } | { kind: "invite"; id: string } | null;
type Filter = "active" | "inactive";

const PILL = {
  neutral: "bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]",
  warning: "bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]",
};

function Pill({ tone, children }: { tone: keyof typeof PILL; children: React.ReactNode }) {
  return <span className={`inline-flex h-5 items-center rounded-full px-2 text-xs font-medium ${PILL[tone]}`}>{children}</span>;
}

export function TeamView({ member, uid }: { member: Member; uid: string }) {
  const members = useMembers();
  const invites = useInvites();
  const storesState = useAllStores();
  const stores = storesState.status === "ready" ? storesState.data : [];
  const [sel, setSel] = useState<Sel>(null);
  const [filter, setFilter] = useState<Filter>("active");
  const close = useCallback(() => setSel(null), [setSel]);

  // pengunjung demo lain bukan bagian dari tim contoh
  const people = members.status === "ready" ? members.data.filter((m) => m.email !== DEMO_EMAIL || m.uid === uid) : [];
  const pending = invites.status === "ready" ? invites.data : [];
  const shown = people.filter((m) => (filter === "active" ? m.active : !m.active));
  const cityOf = (ids: string[], role: Member["role"]) =>
    role === "owner" ? "Semua cabang" : ids.map((id) => stores.find((s) => s.id === id)?.city ?? id).join(", ") || "—";

  const crew = people.filter((m) => m.active && m.role !== "owner");
  const managers = crew.filter((m) => m.role === "manager").length;
  const uncovered = stores.filter((s) => s.active && !crew.some((m) => m.storeIds.includes(s.id)) && !pending.some((i) => i.storeIds.includes(s.id)));
  const finding =
    members.status !== "ready" || storesState.status !== "ready"
      ? null
      : `${num(crew.length)} karyawan aktif: ${num(managers)} manager, ${num(crew.length - managers)} kasir.${pending.length ? ` ${num(pending.length)} undangan belum diterima.` : ""}${
          uncovered.length ? ` ${uncovered.map((s) => s.city).join(" dan ")} belum punya karyawan.` : ""
        }`;

  const row = (key: string, isSel: boolean, onClick: () => void, cells: { name: React.ReactNode; sub: string; role: React.ReactNode; where: string; status: React.ReactNode }) => (
    <li key={key} className="border-t border-rule first:border-t-0">
      <button
        type="button"
        onClick={onClick}
        aria-expanded={isSel}
        className={`grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 px-5 py-3 text-left md:grid-cols-[minmax(0,1.6fr)_110px_minmax(0,1.4fr)_110px] md:items-center ${isSel ? "bg-active" : "hover:bg-[#fafafa]"}`}
      >
        <span className="min-w-0">
          <span className="block truncate font-medium">{cells.name}</span>
          <span className="block truncate text-xs text-muted">{cells.sub}</span>
        </span>
        <span className="text-right md:text-left">{cells.role}</span>
        <span className="col-span-2 truncate text-muted md:col-span-1">{cells.where}</span>
        <span className="hidden md:block">{cells.status}</span>
      </button>
    </li>
  );

  const list = (
    <div className="flex flex-col gap-3">
      <Panel className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
          <h2 className="text-base font-medium">Tim</h2>
          <Segmented<Filter>
            label="Status akun"
            value={filter}
            onChange={setFilter}
            options={[
              { id: "active", label: "Aktif", n: people.filter((m) => m.active).length },
              { id: "inactive", label: "Nonaktif", n: people.filter((m) => !m.active).length },
            ]}
          />
        </div>
        {members.status === "loading" && <SkeletonRows rows={5} />}
        {members.status === "error" && <ErrorBlock what="karyawan" retry={members.retry} />}
        {members.status === "ready" && shown.length === 0 && (
          <p className="mx-5 mb-5 rounded-md border border-dashed border-control px-3 py-6 text-center text-muted">Tidak ada akun nonaktif.</p>
        )}
        {shown.length > 0 && (
          <ul className="border-t border-rule">
            {shown.map((m: MemberRow) =>
              row(m.uid, sel?.kind === "member" && sel.uid === m.uid, () => setSel({ kind: "member", uid: m.uid }), {
                name: (
                  <>
                    {m.name}
                    {m.uid === uid && <span className="font-normal text-muted"> · kamu</span>}
                  </>
                ),
                sub: m.email === DEMO_EMAIL ? "Pengunjung demo" : m.email || "Akun Google",
                role: ROLE_LABEL[m.role],
                where: cityOf(m.storeIds, m.role),
                status: m.active ? <span className="text-xs text-muted">Aktif</span> : <Pill tone="neutral">Nonaktif</Pill>,
              }),
            )}
          </ul>
        )}
      </Panel>

      {pending.length > 0 && (
        <Panel className="overflow-hidden">
          <h2 className="px-5 pt-4 pb-3 text-base font-medium">Menunggu buat akun</h2>
          <ul className="border-t border-rule">
            {pending.map((i: InviteRow) =>
              row(i.id, sel?.kind === "invite" && sel.id === i.id, () => setSel({ kind: "invite", id: i.id }), {
                name: i.name,
                sub: i.email,
                role: ROLE_LABEL[i.role],
                where: cityOf(i.storeIds, i.role),
                status: <Pill tone="warning">Diundang</Pill>,
              }),
            )}
          </ul>
        </Panel>
      )}
      {invites.status === "error" && (
        <Panel className="pt-4">
          <ErrorBlock what="undangan" retry={invites.retry} />
        </Panel>
      )}
    </div>
  );

  const selMember = sel?.kind === "member" ? people.find((m) => m.uid === sel.uid) : undefined;
  const selInvite = sel?.kind === "invite" ? pending.find((i) => i.id === sel.id) : undefined;
  const panel =
    sel?.kind === "new" ? (
      <InviteForm stores={stores} memberEmails={people.map((m) => m.email.toLowerCase())} me={member} uid={uid} onClose={close} onInvited={(id) => setSel({ kind: "invite", id })} />
    ) : selMember ? (
      <MemberForm key={selMember.uid} person={selMember} stores={stores} isSelf={selMember.uid === uid} onClose={close} />
    ) : selInvite ? (
      <InviteDetail key={selInvite.id} invite={selInvite} stores={stores} onClose={close} />
    ) : null;

  return (
    <Shell member={member} storeCount={stores.filter((s) => s.active).length} current="karyawan">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-2 pb-5 lg:pt-0">
        <div className="min-w-0 max-w-[680px]">
          <h1 className="text-2xl font-medium tracking-[-0.01em]">Karyawan</h1>
          <p className="mt-1 text-muted" aria-live="polite">
            {finding ?? "Memuat karyawan…"}
          </p>
        </div>
        <button type="button" onClick={() => setSel({ kind: "new" })} className={`${primaryBtn} flex items-center gap-2`}>
          <UserPlus size={16} strokeWidth={2} aria-hidden />
          Undang karyawan
        </button>
      </div>
      <ListWithPanel list={list} labelledBy="member-panel-title" onClose={close} panel={panel} />
    </Shell>
  );
}
