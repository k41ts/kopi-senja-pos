// Demo publik: pengunjung memilih role di halaman masuk tanpa membuat akun.
// Tiap pengunjung mendapat akun anonim sendiri (tidak ada password bersama yang bisa diganti orang).
// Rules hanya mengizinkannya kalau dokumen bisnisnya punya `demo: true`, yang ditulis scripts/seed.ts.

import type { Member, Role } from "./pos/types";

export const DEMO_BIZ_ID = "demo-kopi-senja";
/** Penanda di field email dokumen member pengunjung (akun anonim tidak punya email). */
export const DEMO_EMAIL = "demo";

export const DEMO_ROLES: { role: Role; label: string; note: string; member: Member }[] = [
  {
    role: "owner",
    label: "Owner",
    note: "Dashboard, laporan, produk, dan semua cabang",
    member: { name: "Owner Demo", email: DEMO_EMAIL, role: "owner", storeIds: [], active: true },
  },
  {
    role: "manager",
    label: "Manager Bandung",
    note: "Stok, pembelian, transfer, dan pembatalan transaksi",
    member: { name: "Manager Demo", email: DEMO_EMAIL, role: "manager", storeIds: ["store-bdg"], active: true },
  },
  {
    role: "cashier",
    label: "Kasir Bandung",
    note: "Layar kasir, struk, dan pelanggan",
    member: { name: "Kasir Demo", email: DEMO_EMAIL, role: "cashier", storeIds: ["store-bdg"], active: true },
  },
];
