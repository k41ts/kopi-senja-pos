# Kopi Senja POS

Contoh sistem POS multi-cabang untuk kedai kopi fiktif "Kopi Senja" (Bandung, Jakarta Selatan, Surabaya). Dibuat dengan Next.js, Firebase Auth, dan Firestore, dan bisa jalan di free tier Vercel + Firebase.

Yang sudah ada:

- **Dashboard owner** (`/dashboard`): omzet hari ini per cabang dibanding minggu lalu di jam yang sama, grafik omzet berjalan, laba kotor dan margin, stok menipis (bisa langsung restock), produk terlaris, transaksi terbaru (live), perbandingan cabang, metode pembayaran, dan unduh laporan CSV. Ada periode hari ini, 7 hari, dan 30 hari.
- **Halaman kasir** (`/kasir`): pilih produk per kategori atau cari (bisa pakai pemindai barcode: ketik SKU/barcode lalu Enter), keranjang dengan batas stok cabang, diskon, bayar QRIS/tunai/debit/transfer, hitung kembalian, dan struk yang bisa dicetak ke printer thermal 80 mm. Stok ikut berkurang secara live di semua layar. Di HP dan tablet, pesanan dibuka dari tombol di bawah layar.
- **Halaman transaksi** (`/transaksi`): semua struk per hari (live), pilih tanggal dan cabang, filter status dan metode bayar, cari nomor struk/produk/kasir. Detail tiap struk, cetak ulang (ditandai SALINAN atau DIBATALKAN), dan **void** khusus manager/owner dengan alasan wajib: stok dikembalikan dan omzet di tanggal asli dikurangi, tercatat siapa dan kapan. Kasir bisa melihat cabangnya sendiri tapi tidak bisa membatalkan.
- **Halaman produk & harga** (`/produk`, khusus owner): semua produk dengan harga jual, HPP, margin, dan total stok semua cabang; cari, filter kategori/status, urutkan berdasarkan harga, margin, atau stok. Tambah produk (SKU otomatis, stok awal per cabang), ubah nama/harga/HPP dengan pratinjau margin, dan nonaktifkan produk tanpa menghapus riwayat. Harga baru langsung dipakai layar kasir; transaksi lama tetap memakai harga saat terjual.
- **Halaman stok** (`/stok`): stok per cabang dengan status habis/menipis/aman dan posisinya terhadap batas minimum. Manager dan owner bisa restock, stock opname (isi hasil hitung fisik, selisih dicatat dengan alasan), dan ubah batas minimum. Ada riwayat pergerakan per produk dan per cabang (restock, koreksi, penjualan, pembatalan). Kasir bisa melihat stok cabangnya tanpa bisa mengubah.
- **Laporan bulanan** (`/laporan`, khusus owner): omzet, laba kotor, struk, dan pembatalan per bulan, untuk semua cabang atau satu cabang. Rata-rata omzet per hari dibandingkan dengan bulan lalu (hari ini tidak dihitung sampai tutup, supaya bulan berjalan tetap adil), grafik per tanggal, kinerja tiap cabang, pola hari dalam seminggu, produk terlaris, produk paling jarang laku, metode pembayaran, dan unduh CSV harian.
- **Cabang** (`/cabang`, khusus owner): tambah cabang baru (kode 3 huruf untuk nomor struk, semua produk langsung tersedia dengan stok 0), ubah nama dan alamat, dan nonaktifkan cabang. Cabang yang masih punya karyawan atau satu-satunya cabang aktif tidak bisa dinonaktifkan. Cabang nonaktif hilang dari kasir dan stok tapi tetap ada di laporan.
- **Karyawan** (`/karyawan`, khusus owner): undang manager atau kasir lewat email dan pilih cabangnya. Karyawan membuat akun sendiri dari halaman masuk ("Buat akun"), jadi owner tidak pernah memegang password orang lain. Ubah role dan cabang, atau cabut akses. Akun yang dicabut langsung ditolak rules untuk semua data.
- **Login** dengan arah per role: owner ke dashboard, kasir dan manager langsung ke layar kasir cabangnya. Owner bisa membuka kasir cabang mana pun dari menu.
- **Logika POS** (`src/lib/pos/pos-service.ts`): checkout, void, dan restock dalam satu Firestore transaction.
- **Security rules** per role dan **seed data demo** sekitar 4.500 transaksi plus riwayat restock dan stock opname.

Skema dan alasan desainnya ada di [docs/firestore.md](docs/firestore.md).

## Jalankan di komputer sendiri (emulator, tanpa kuota)

Butuh Node 20+, Java 21+ (untuk emulator), dan `npx firebase` (Firebase CLI).

```powershell
npm install
```

`.env.local` untuk emulator (salin dari `.env.example`):

```
NEXT_PUBLIC_FIREBASE_API_KEY=demo-key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=localhost
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-pos
NEXT_PUBLIC_FIREBASE_APP_ID=demo-app
NEXT_PUBLIC_POS_BIZ_ID=demo-kopi-senja
NEXT_PUBLIC_USE_EMULATOR=true
NEXT_PUBLIC_DEMO_PASSWORD=password-demo-pilihanmu
```

Terminal 1, emulator:

```powershell
npx firebase emulators:start --project demo-pos --only firestore,auth
```

Terminal 2, isi data demo (password harus sama dengan `NEXT_PUBLIC_DEMO_PASSWORD`):

```powershell
$env:DEMO_PASSWORD = "password-demo-pilihanmu"; $env:FIREBASE_PROJECT_ID = "demo-pos"; $env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"; $env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"; npx tsx scripts/seed.ts --reset
```

Terminal 3:

```powershell
npm run dev
```

Buka http://localhost:3000, lalu pilih **Owner** atau **Kasir Bandung** di kotak demo. Emulator tidak menyimpan data saat dimatikan, jadi jalankan seed lagi setiap emulator dinyalakan ulang.

## Deploy (Firebase + Vercel, gratis)

1. Buat project di Firebase Console. Aktifkan **Authentication → Email/Password** dan **Firestore**.
2. Deploy rules dan index (ulangi setiap `firestore.rules` atau `firestore.indexes.json` berubah):
   ```powershell
   npx firebase deploy --only firestore:rules,firestore:indexes --project id-project-lu
   ```
3. Isi data demo ke project asli. Caranya ada di [docs/firestore.md](docs/firestore.md#seed-data-demo-scriptsseedts). Butuh service account JSON, dan file itu **jangan pernah di-commit**.
4. Import repo ke Vercel. Isi environment variable dari `.env.example` dengan config Web app Firebase, dan set `NEXT_PUBLIC_USE_EMULATOR=false`.
5. `NEXT_PUBLIC_DEMO_PASSWORD` cuma diisi kalau kamu memang mau tombol login demo tampil di halaman publik. Siapa pun yang membuka demo bisa memakai akun owner demo: restock, mencatat transaksi, mengubah harga, menambah cabang, mengundang dirinya sendiri, bahkan mencabut akses kasir demo (tombol "Kasir Bandung" lalu tidak bisa dipakai pengunjung berikutnya). Jangan pakai password itu di tempat lain. Seed ulang harian (di bawah) mengembalikan semuanya, jadi untuk demo publik seed harian itu wajib, bukan opsional.

## Undangan karyawan dan verifikasi email

Undangan disimpan di `invites/{email}`. Saat orang dengan email itu membuat akun, aplikasi membuat dokumen member-nya dari undangan, dan rules memastikan role dan cabangnya persis sama dengan undangan. Di demo ini email **tidak diverifikasi**, jadi siapa pun yang mendaftar duluan dengan email yang diundang akan mendapat aksesnya. Untuk klien sungguhan, aktifkan verifikasi email (atau login Google) lalu tambahkan `request.auth.token.email_verified == true` di aturan klaim undangan (sudah ditandai di `firestore.rules`).

## Data demo dan waktu

Seed menulis transaksi sampai menit seed dijalankan. Setelah itu data "hari ini" berhenti, dan besoknya grafik "Hari ini" kosong. Supaya demo publik selalu terisi, workflow [`.github/workflows/seed-demo.yml`](.github/workflows/seed-demo.yml) menjalankan `scripts/seed.ts --reset` pukul 10.00 dan 15.00 WIB (jadwal GitHub bisa telat sampai sekitar satu jam), dan bisa dijalankan manual dari tab **Actions**. Workflow ini butuh di repo GitHub:

- secret `FIREBASE_SERVICE_ACCOUNT`: isi file JSON service account Firebase (Project settings → Service accounts → Generate new private key),
- secret `DEMO_PASSWORD`: sama dengan `NEXT_PUBLIC_DEMO_PASSWORD` di Vercel,
- variable `FIREBASE_PROJECT_ID`: ID project Firebase.

Sebelum seed pertama tiap hari, kartu "Hari ini" di dashboard masih kosong. GitHub menonaktifkan jadwal workflow kalau repo tidak ada aktivitas selama 60 hari; aktifkan lagi dari tab Actions kalau itu terjadi. Satu kali seed ≈ 5.000 write, masih jauh di bawah batas gratis harian.

## Struktur

```
src/app/login            halaman login
src/app/dashboard        gerbang role + dashboard owner
src/app/kasir            gerbang role + layar kasir
src/components/kasir     produk, keranjang, pembayaran, struk
src/app/transaksi        gerbang role + halaman transaksi
src/components/transaksi daftar, filter, detail, void
src/app/produk           gerbang owner + katalog
src/components/produk    daftar produk dan form tambah/ubah
src/lib/pos/catalog-service.ts  simpan produk, cek SKU unik
src/app/stok             gerbang semua role + stok
src/components/stok      daftar stok, restock, opname, riwayat
src/lib/pos/stock-service.ts    stock opname, batas minimum
src/app/laporan          gerbang owner + laporan bulanan
src/components/laporan   hitungan dan tampilan laporan
src/lib/pos/report.ts    rentang bulan, rata-rata harian, CSV
src/app/cabang           gerbang owner + cabang
src/components/cabang    daftar dan form cabang
src/lib/pos/store-service.ts    buat cabang + stok awal
src/app/karyawan         gerbang owner + tim
src/components/karyawan  daftar tim, undangan, form role/cabang
src/lib/pos/team-service.ts     undang, ubah role, cabut akses
src/components/role-gate.tsx    gerbang login + role untuk semua halaman
src/components/side-panel.tsx   panel samping/laci HP, kontrol form bersama
src/components/dashboard kartu-kartu dashboard, shell, hook data Firestore
src/components/line-chart.tsx  grafik SVG tanpa library
src/lib/pos              tipe data, logika POS, hitungan dashboard
scripts/seed.ts          data demo
firestore.rules          aturan akses per role
docs/firestore.md        skema dan keputusan desain
```
