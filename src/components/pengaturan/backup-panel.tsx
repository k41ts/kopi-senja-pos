"use client";

import { collection, doc, getDocs, query, where } from "firebase/firestore";
import { useState } from "react";
import { Panel, PanelHeader } from "@/components/dashboard/ui";
import { inputCls, secondaryBtn } from "@/components/side-panel";
import { num } from "@/lib/format";
import { BIZ_ID, db } from "@/lib/firebase";
import { netOf } from "@/lib/pos/charges";
import { jakartaKeys } from "@/lib/pos/pos-service";
import { downloadText, monthLabel, prevMonth } from "@/lib/pos/report";
import type { SaleTransaction } from "@/lib/pos/types";
import { PAYMENT_LABEL } from "@/lib/pos/dashboard";
import { downloadXlsx } from "@/lib/pos/xlsx";

const biz = () => doc(db, "pos_businesses", BIZ_ID);
const MASTER = ["settings", "stores", "categories", "products", "members", "customers", "suppliers"] as const;

/** Firestore Timestamp → ISO string, supaya JSON bisa dibaca ulang tanpa SDK. */
function plain(v: unknown): unknown {
  if (v && typeof v === "object") {
    if ("toDate" in v && typeof (v as { toDate: unknown }).toDate === "function") return (v as { toDate: () => Date }).toDate().toISOString();
    if (Array.isArray(v)) return v.map(plain);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  }
  return v;
}


export function BackupPanel() {
  const today = jakartaKeys().dateKey.slice(0, 7);
  const months = [today, prevMonth(today), prevMonth(prevMonth(today))];
  const [month, setMonth] = useState(today);
  const [busy, setBusy] = useState<"master" | "tx" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function master() {
    setBusy("master");
    setMsg(null);
    try {
      const out: Record<string, unknown> = { business: BIZ_ID, exportedAt: new Date().toISOString() };
      let n = 0;
      for (const name of MASTER) {
        const snap = await getDocs(collection(biz(), name));
        n += snap.size;
        out[name] = snap.docs.map((d) => ({ id: d.id, ...(plain(d.data()) as object) }));
      }
      downloadText(`el-robusta-data-utama-${jakartaKeys().dateKey}.json`, JSON.stringify(out, null, 2), "application/json");
      setMsg({ ok: true, text: `${num(n)} data utama diunduh.` });
    } catch {
      setMsg({ ok: false, text: "Gagal mengunduh. Periksa koneksi lalu coba lagi." });
    } finally {
      setBusy(null);
    }
  }

  async function transactions() {
    setBusy("tx");
    setMsg(null);
    try {
      const snap = await getDocs(query(collection(biz(), "transactions"), where("monthKey", "==", month)));
      const rows = snap.docs
        .map((d) => d.data() as SaleTransaction)
        .sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0));
      const header = ["Nomor", "Tanggal", "Jam", "Cabang", "Kasir", "Pelanggan", "Item", "Subtotal", "Diskon", "Omzet bersih", "Service", "Pajak", "Dibayar", "HPP", "Metode", "Status"];
      const lines = rows.map((t) => [
        t.number, t.dateKey, t.createdAt?.toDate().toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" }),
        t.storeName, t.cashierName, t.customerName ?? "", t.itemCount, t.subtotal, t.discount, netOf(t), t.service ?? 0, t.tax ?? 0, t.total, t.totalCost,
        PAYMENT_LABEL[t.paymentMethod] ?? t.paymentMethod, t.status === "void" ? "Dibatalkan" : "Selesai",
      ]);
      downloadXlsx(`el-robusta-transaksi-${month}.xlsx`, [{ name: `Transaksi ${month}`, header, rows: lines, money: [7, 8, 9, 10, 11, 12, 13] }]);
      setMsg({ ok: true, text: `${num(rows.length)} transaksi ${monthLabel(month)} diunduh.` });
    } catch {
      setMsg({ ok: false, text: "Gagal mengunduh. Periksa koneksi lalu coba lagi." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel className="mt-3">
      <PanelHeader title="Backup data" />
      <div className="grid gap-5 px-5 pb-5 md:grid-cols-2">
        <div>
          <p className="font-medium">Data utama</p>
          <p className="mt-0.5 text-muted">Pengaturan, cabang, kategori, produk, karyawan, pelanggan, dan supplier dalam satu file JSON.</p>
          <button type="button" className={`${secondaryBtn} mt-3`} onClick={master} disabled={busy !== null}>
            {busy === "master" ? "Mengunduh…" : "Unduh data utama"}
          </button>
        </div>
        <div>
          <p className="font-medium">Transaksi per bulan</p>
          <p className="mt-0.5 text-muted">File Excel untuk akuntan, satu baris per struk termasuk yang dibatalkan.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <label htmlFor="bk-month" className="sr-only">
              Bulan
            </label>
            <select id="bk-month" className={`${inputCls} w-auto`} value={month} onChange={(e) => setMonth(e.target.value)}>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
            <button type="button" className={secondaryBtn} onClick={transactions} disabled={busy !== null}>
              {busy === "tx" ? "Mengunduh…" : "Unduh transaksi"}
            </button>
          </div>
        </div>
        <p className="text-muted md:col-span-2">
          Backup tidak berjalan otomatis. Unduh di awal bulan dan simpan di tempat lain, misalnya Google Drive.
          <span role="status" className={`ml-1 ${msg?.ok === false ? "text-[var(--pill-negative-ink)]" : "text-ink"}`}>
            {msg?.text}
          </span>
        </p>
      </div>
    </Panel>
  );
}
