# Skema Firestore Kopi POS

## Struktur

```
pos_businesses/{bizId}                      ← satu bisnis (tenant)
├── members/{uid}                           ← role + cabang yang boleh diakses, active
├── invites/{email}                         ← undangan karyawan, dihapus saat diklaim
├── stores/{storeId}                        ← cabang
├── categories/{categoryId}
├── products/{productId}                    ← katalog & harga (sama semua cabang)
├── inventory/{storeId_productId}           ← stok per cabang
├── stockMovements/{autoId}                 ← log keluar-masuk stok (append-only)
├── transactions/{autoId}                   ← struk, item disimpan di array dalam dokumen
├── shifts/{autoId}                         ← buka/tutup kasir
├── dailySummaries/{scope_YYYY-MM-DD}       ← ringkasan harian
├── monthlySummaries/{scope_YYYY-MM}        ← ringkasan bulanan
├── settings/general                        ← nama usaha, pajak, service, rekening (owner)
├── customers/{autoId}                      ← pelanggan, totalSpent & visitCount ikut checkout/void
├── suppliers/{autoId}
├── purchaseOrders/{autoId}                 ← PO per cabang: draft → ordered → received/cancelled
├── transfers/{autoId}                      ← antar cabang: sent → received/cancelled
└── quotations/{autoId}                     ← penawaran: draft → sent → accepted/rejected → converted
```

`scope` = `storeId` untuk satu cabang, atau `ALL` untuk gabungan semua cabang.

## Keputusan desain

1. **Nested di bawah `pos_businesses/{bizId}`.** Dari awal udah multi-tenant, jadi demo yang sama bisa diklon buat klien lain tanpa ubah kode.
2. **Stok dipisah dari produk.** Harga di `products` (satu untuk semua cabang), stok di `inventory` (satu dokumen per cabang × produk). ID-nya deterministik (`storeId_productId`), jadi bisa langsung `getDoc` tanpa query.
3. **Item transaksi di dalam dokumen.** Satu struk = 1 read, bukan 1 + N. Nama, harga, dan HPP disalin ke item supaya struk lama tetap benar walaupun harga produk berubah.
4. **Ringkasan diupdate saat checkout.** Satu checkout meng-increment 4 dokumen: harian cabang, harian ALL, bulanan cabang, bulanan ALL. Dashboard owner cuma baca 1 dokumen buat omzet hari ini, bukan ribuan transaksi.
5. **`isLow` disimpan.** Firestore nggak bisa query `qty <= minQty` (bandingin 2 field), jadi hasilnya disimpan sebagai boolean.
6. **Nomor struk urut** (`BDG-20261217-0042`) diambil dari `txCount` ringkasan harian cabang, dibaca di dalam transaction yang sama. Nggak perlu dokumen counter tambahan. Karena itu `txCount` nggak pernah dikurangi; transaksi bersih = `txCount - voidCount`.
7. **Void mengurangi ringkasan di tanggal transaksi asli**, bukan di tanggal void, supaya laporan kemarin tetap akurat.
8. **Pajak & service terpisah dari omzet.** Transaksi menyimpan `tax`, `taxRate`, `taxName`, `service`, `serviceRate` (salinan tarif saat itu). `total` = yang dibayar pelanggan; omzet bersih = `total - tax - service` = `subtotal - discount`. Ringkasan menambah `revenue` dengan omzet bersih, dan pajak/service di field `tax`/`service` sendiri. Transaksi lama tanpa field ini dibaca sebagai 0.
9. **Total belanja pelanggan dijaga rules.** `customers.totalSpent` hanya boleh berubah bersama transaksinya: dokumen pelanggan menyimpan `lastTxId`, dan rules memakai `getAfter()` untuk memastikan transaksi itu baru dibuat (atau baru di-void) untuk pelanggan ini dan selisihnya persis omzet bersihnya.
10. **Transfer dua langkah.** Manager hanya boleh menulis stok cabangnya sendiri, jadi cabang asal mengurangi stok saat mengirim (`transfer_out`) dan cabang tujuan menambah saat menerima (`transfer_in`).
11. **Penawaran → transaksi.** Checkout dengan `quoteId` membaca penawaran di dalam transaction yang sama, memakai harga tawar (bukan harga katalog), lalu menandai penawaran `converted` dengan nomor struknya. Penawaran yang sudah dipakai tidak bisa dipakai lagi.
12. **HPP dari PO opsional.** Penulisan produk khusus owner, jadi hanya owner yang bisa memperbarui HPP saat menerima barang; manager menerima barang tanpa mengubah HPP.
8. **Uang selalu integer Rupiah.** Jangan pakai float.
9. **Tanggal pakai WIB** (`jakartaKeys()`), bukan jam device atau UTC. Transaksi jam 01.00 WIB nggak boleh masuk ke tanggal kemarin.

## Contoh query dashboard

```ts
import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from "firebase/firestore";
import { jakartaKeys } from "./pos-service";

const biz = doc(db, "pos_businesses", bizId);
const { dateKey, monthKey } = jakartaKeys();

// Omzet hari ini semua cabang: 1 read
const today = await getDoc(doc(biz, "dailySummaries", `ALL_${dateKey}`));

// Perbandingan antar cabang hari ini: 1 read per cabang
const perStore = await Promise.all(
  storeIds.map((id) => getDoc(doc(biz, "dailySummaries", `${id}_${dateKey}`))),
);

// Grafik 30 hari terakhir: 30 read
const trend = await getDocs(query(
  collection(biz, "dailySummaries"),
  where("scope", "==", "ALL"),
  where("key", ">=", "2026-11-18"),
  orderBy("key"),
));

// Produk terlaris bulan ini: ada di field `products` dokumen bulanan, tinggal di-sort di client
const month = await getDoc(doc(biz, "monthlySummaries", `ALL_${monthKey}`));

// Stok menipis di satu cabang
const lowStock = await getDocs(query(
  collection(biz, "inventory"),
  where("storeId", "==", storeId),
  where("isLow", "==", true),
  orderBy("productName"),
));

// 20 transaksi terakhir di cabang (pakai onSnapshot kalau mau live)
const recent = await getDocs(query(
  collection(biz, "transactions"),
  where("storeId", "==", storeId),
  orderBy("createdAt", "desc"),
  limit(20),
));
```

## Hak akses (ringkas)

| | Owner | Manager | Kasir |
|---|---|---|---|
| Lihat semua cabang | ✅ | Hanya cabangnya | Hanya cabangnya |
| Kelola produk & harga | ✅ | ❌ | ❌ |
| Checkout | ✅ | ✅ | ✅ (atas nama sendiri) |
| Void transaksi | ✅ | ✅ (cabangnya) | ❌ |
| Restock / stock opname / batas minimum | ✅ | ✅ (cabangnya) | ❌ (lihat saja) |
| Lihat ringkasan cabang | ✅ | ✅ (cabangnya) | ✅ (cabangnya) |
| Lihat ringkasan gabungan (ALL) dan laporan | ✅ | ❌ | ❌ |
| Pengaturan usaha (pajak, rekening) | ✅ | ❌ (baca) | ❌ (baca) |
| Pelanggan: tambah & ubah kontak | ✅ | ✅ | ✅ |
| Supplier, PO, penerimaan barang | ✅ | ✅ (cabangnya) | ❌ |
| Perbarui HPP saat terima PO | ✅ | ❌ | ❌ |
| Kirim transfer stok | ✅ | ✅ (dari cabangnya) | ❌ |
| Terima transfer stok | ✅ | ✅ (ke cabangnya) | ❌ |
| Buat penawaran | ✅ | ✅ (cabangnya) | ❌ |
| Proses penawaran di kasir | ✅ | ✅ | ✅ (cabangnya) |
| Kelola cabang, undang dan atur karyawan | ✅ | ❌ | ❌ |

Aturan tambahan:

- Member dengan `active: false` dianggap bukan member oleh rules, jadi aksesnya langsung putus tanpa harus menghapus akun.
- Owner tidak bisa mengubah role atau menonaktifkan dirinya sendiri, dan tidak bisa membuat owner baru dari aplikasi.
- Klaim undangan hanya lolos kalau nama, role, dan cabang sama persis dengan undangan untuk email yang sedang login.
- Kode cabang tidak bisa diubah setelah dibuat (dipakai di nomor struk), dan ID cabang tidak boleh berisi `_`.

## Hitungan kuota (Spark plan)

Satu checkout dengan 3 jenis barang:

- **Read:** 3 produk + 3 inventory + 1 ringkasan + beberapa `get()` dari rules ≈ 8–10
- **Write:** 1 transaksi + 3 inventory + 3 stock movement + 4 ringkasan = 11

Dengan batas sekitar 20rb write per hari, itu kira-kira 1.800 checkout per hari. Jauh lebih dari cukup buat demo.

## Batasan yang perlu diketahui

- **Checkout jalan di client.** Rules udah membatasi siapa nulis apa, tapi kasir yang ngerti teknis secara teori bisa ngirim angka ringkasan palsu. Buat demo ini aman. Buat klien beneran, pindahkan `checkout()` ke Next.js API route pakai Firebase Admin SDK (tetap gratis di Vercel) dan kunci write `transactions`, `inventory`, dan `*Summaries` di rules jadi `false` untuk client.
- **Satu dokumen ringkasan idealnya ≤ 1 write/detik.** Untuk satu bisnis dengan beberapa kasir ini aman. Kalau kliennya ratusan kasir bersamaan, ringkasan perlu dipecah (sharded counter).
- **Dokumen maksimal 1 MB.** Map `products` di ringkasan bulanan aman sampai ribuan produk.
- **ID cabang jangan ada `_`.** Aplikasi memakai `store-{kode}` dan rules menolak ID ber-`_`, karena `_` dipakai sebagai pemisah di ID inventory dan ringkasan.
- **Email undangan tidak diverifikasi di demo.** Lihat bagian "Undangan karyawan" di README sebelum dipakai klien sungguhan.
- **Kuota free tier bisa berubah.** Cek halaman pricing Firebase sebelum mulai.

## Seed data demo (`scripts/seed.ts`)

Isinya bisnis fiktif **Kopi POS**: 3 cabang (Bandung, Jakarta Selatan, Surabaya), 6 kategori, 39 produk, 5 akun, stok per cabang (sekitar 12% dibuat menipis), dan transaksi 60 hari terakhir. Pola transaksinya dibuat realistis: ramai pagi, siang, dan sore; weekend lebih ramai; Jakarta paling ramai; tren naik pelan; mayoritas bayar QRIS; sekitar 1% di-void.

Datanya deterministik, jadi hasilnya selalu sama tiap dijalankan. Ringkasan dihitung dengan logika yang sama persis dengan `checkout()` + `voidTransaction()`, dan script mengecek konsistensinya sebelum menulis apa pun.

| Akun | Role | Akses |
|---|---|---|
| Pengunjung demo (akun anonim) | owner, manager, atau cashier | semua cabang / Bandung |
| `OWNER_EMAIL` (login Google) | owner | semua cabang |
| `manager.bdg@kopipos.test` | manager | Bandung |
| `kasir.bdg@kopipos.test` | cashier | Bandung |
| `kasir.jks@kopipos.test` | cashier | Jakarta Selatan |
| `kasir.sby@kopipos.test` | cashier | Surabaya |

Owner adalah akun Google asli dari env `OWNER_EMAIL` (nama dari `OWNER_NAME`). Akun manager/kasir contoh cuma bisa login kalau `DEMO_PASSWORD` diisi; kalau kosong, akunnya dinonaktifkan.

### Cara pakai

**1. Cek dulu tanpa nulis apa pun:**
```powershell
npx tsx scripts/seed.ts --dry-run
```

**2. Coba di emulator lokal (tanpa kuota):**
```powershell
$env:OWNER_EMAIL = "email-google-lu@gmail.com"; $env:FIREBASE_PROJECT_ID = "demo-pos"; npx firebase emulators:exec --project demo-pos --only firestore,auth "npx tsx scripts/seed.ts"
```

**3. Tulis ke project Firebase asli.** Download service account JSON dari Firebase Console → Project settings → Service accounts. **Jangan pernah commit file ini.**
```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS = "C:\path\ke\service-account.json"; $env:FIREBASE_PROJECT_ID = "id-project-lu"; $env:OWNER_EMAIL = "email-google-lu@gmail.com"; $env:OWNER_NAME = "Nama"; npx tsx scripts/seed.ts --reset
```

Di project asli, aktifkan dulu login **Email/Password**, **Google**, dan **Anonymous** di Firebase Console → Authentication, lalu deploy rules dan index-nya:
```powershell
npx firebase deploy --only firestore:rules,firestore:indexes
```

Opsi lain: `--days=30` buat histori lebih pendek, `--reset` buat hapus data demo lama sebelum menulis ulang.

### Kuota

Seed 60 hari ≈ 4.500 transaksi ≈ **5.000 write**, masih di bawah batas harian gratis (sekitar 20rb). `--reset` juga makan kuota delete dengan jumlah yang mirip. Jadi jangan di-reset berkali-kali dalam sehari di project asli; pakai emulator kalau mau coba-coba.

Histori penjualan nggak bikin log `stockMovements` per transaksi (cuma satu log "stok awal" per item) supaya hemat write. Checkout yang dilakukan setelah seed tetap mencatat log seperti biasa.

