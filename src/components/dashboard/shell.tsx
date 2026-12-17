"use client";

import {
  ArrowLeftRight,
  BarChart3,
  Boxes,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Settings,
  ShoppingBag,
  Store,
  Tag,
  Truck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { logout } from "@/components/auth-provider";
import { Mark } from "@/components/mark";
import type { Member, Role } from "@/lib/pos/types";

export type NavKey =
  | "ringkasan" | "kasir" | "transaksi" | "penawaran" | "pelanggan"
  | "produk" | "stok" | "transfer" | "pembelian" | "supplier"
  | "laporan" | "cabang" | "karyawan" | "pengaturan";
type NavEntry = { key?: NavKey; label: string; icon: typeof Store; href?: string; roles?: Role[] };

const OWNER: Role[] = ["owner"];
const MANAGER: Role[] = ["owner", "manager"];
const GROUPS: { title?: string; items: NavEntry[] }[] = [
  { items: [{ key: "ringkasan", label: "Ringkasan", icon: LayoutDashboard, href: "/dashboard", roles: OWNER }] },
  {
    title: "Penjualan",
    items: [
      { key: "kasir", label: "Kasir", icon: ShoppingBag, href: "/kasir" },
      { key: "transaksi", label: "Transaksi", icon: ReceiptText, href: "/transaksi" },
      { key: "penawaran", label: "Penawaran harga", icon: FileText, href: "/penawaran", roles: MANAGER },
      { key: "pelanggan", label: "Pelanggan", icon: UserRound, href: "/pelanggan" },
    ],
  },
  {
    title: "Inventori",
    items: [
      { key: "produk", label: "Produk & harga", icon: Tag, href: "/produk", roles: OWNER },
      { key: "stok", label: "Stok", icon: Boxes, href: "/stok" },
      { key: "transfer", label: "Transfer stok", icon: ArrowLeftRight, href: "/transfer", roles: MANAGER },
      { key: "pembelian", label: "Pembelian", icon: ClipboardList, href: "/pembelian", roles: MANAGER },
      { key: "supplier", label: "Supplier", icon: Truck, href: "/supplier", roles: MANAGER },
    ],
  },
  { title: "Keuangan", items: [{ key: "laporan", label: "Laporan", icon: BarChart3, href: "/laporan", roles: OWNER }] },
  {
    title: "Pengaturan",
    items: [
      { key: "cabang", label: "Cabang", icon: Store, href: "/cabang", roles: OWNER },
      { key: "karyawan", label: "Karyawan", icon: Users, href: "/karyawan", roles: OWNER },
      { key: "pengaturan", label: "Pengaturan usaha", icon: Settings, href: "/pengaturan", roles: OWNER },
    ],
  },
];
const ROLE_LABEL = { owner: "Owner", manager: "Manager", cashier: "Kasir" } as const;

function NavItem({ entry, current }: { entry: NavEntry; current: NavKey }) {
  const { label, icon: Icon, href, key } = entry;
  if (href && key === current) {
    return (
      <Link href={href} aria-current="page" className="flex h-8 items-center gap-2.5 rounded-md bg-active px-2.5 font-medium text-ink">
        <Icon size={16} strokeWidth={1.5} aria-hidden />
        {label}
      </Link>
    );
  }
  if (href) {
    return (
      <Link href={href} className="flex h-8 items-center gap-2.5 rounded-md px-2.5 text-ink transition-colors hover:bg-active">
        <Icon size={16} strokeWidth={1.5} aria-hidden />
        {label}
      </Link>
    );
  }
  return (
    <span
      aria-disabled="true"
      title="Belum tersedia di demo ini"
      className="flex h-8 cursor-default items-center gap-2.5 rounded-md px-2.5 text-muted"
    >
      <Icon size={16} strokeWidth={1.5} aria-hidden />
      {label}
      <span className="ml-auto text-xs text-muted">segera</span>
    </span>
  );
}

function NavContent({ member, storeCount, current }: { member: Member; storeCount: number; current: NavKey }) {
  const visible = (e: NavEntry) => !e.roles || e.roles.includes(member.role);
  return (
    <div className="flex h-full flex-col overflow-y-auto px-3 py-4">
      <div className="flex items-center gap-2.5 px-2.5 pb-5">
        <Mark />
        <div className="min-w-0">
          <p className="font-medium leading-5">El Robusta</p>
          <p className="text-xs text-muted">{storeCount ? `${storeCount} cabang` : "Memuat cabang…"}</p>
        </div>
      </div>

      <nav aria-label="Navigasi utama" className="flex flex-col gap-0.5">
        {GROUPS.map((g, i) => {
          const items = g.items.filter(visible);
          if (!items.length) return null;
          return (
            <div key={g.title ?? i} className="flex flex-col gap-0.5">
              {g.title && <p className="mt-4 mb-1 px-2.5 text-xs text-muted">{g.title}</p>}
              {items.map((n) => (
                <NavItem key={n.label} entry={n} current={current} />
              ))}
            </div>
          );
        })}
      </nav>

      <div className="mt-auto flex items-center gap-2.5 px-2.5 pt-4">
        <span
          aria-hidden
          className="flex size-8 flex-none items-center justify-center rounded-full bg-[#e3ebf7] text-xs font-medium text-[#163f7a]"
        >
          {member.name
            .split(" ")
            .map((p) => p[0])
            .slice(0, 2)
            .join("")}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate leading-5">{member.name}</p>
          <p className="text-xs text-muted">{ROLE_LABEL[member.role]}</p>
        </div>
        <button
          type="button"
          onClick={() => logout()}
          aria-label="Keluar"
          title="Keluar"
          className="flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-active hover:text-ink"
        >
          <LogOut size={16} strokeWidth={1.5} aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function Shell({
  member,
  storeCount,
  current = "ringkasan",
  children,
}: {
  member: Member;
  storeCount: number;
  current?: NavKey;
  children: React.ReactNode;
}) {
  const title = GROUPS.flatMap((g) => g.items).find((n) => n.key === current)?.label ?? "";
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen lg:block">
        <NavContent member={member} storeCount={storeCount} current={current} />
      </aside>

      {/* ponsel & tablet: bar atas 48px + menu layar penuh */}
      <header className="sticky top-0 z-20 flex h-12 items-center gap-3 bg-ground px-4 lg:hidden">
        <Mark size={24} />
        <span className="font-medium">{title}</span>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Buka menu"
          aria-expanded={open}
          className="ml-auto flex size-10 items-center justify-center rounded-md hover:bg-active"
        >
          <Menu size={20} strokeWidth={1.5} aria-hidden />
        </button>
      </header>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Menu" className="fixed inset-0 z-30 bg-ground lg:hidden">
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Tutup menu"
            className="absolute top-1 right-3 flex size-10 items-center justify-center rounded-md hover:bg-active"
          >
            <X size={20} strokeWidth={1.5} aria-hidden />
          </button>
          <NavContent member={member} storeCount={storeCount} current={current} />
        </div>
      )}

      <main className="min-w-0 px-4 pb-12 lg:py-6 lg:pr-6 lg:pl-2">{children}</main>
    </div>
  );
}
