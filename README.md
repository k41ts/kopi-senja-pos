# Kopi POS

Contoh sistem POS multi-cabang untuk kedai kopi fiktif "Kopi POS" (Bandung, Jakarta Selatan, Surabaya). Dibuat dengan Next.js, Firebase Auth, dan Firestore, dan bisa jalan di free tier Vercel + Firebase.

Yang sudah ada:

- **Dashboard owner** (`/dashboard`): omzet hari ini per cabang dibanding minggu lalu di jam yang sama, grafik omzet berjalan, laba kotor dan margin, stok menipis (bisa langsung restock), produk terlaris, transaksi terbaru (live), perbandingan cabang, metode pembayaran, dan unduh laporan Excel (.xlsx). Ada periode hari ini, 7 hari, dan 30 hari.
- **Halaman kasir** (`/kasir`): pilih produk per kategori atau cari (bisa pakai pemindai barcode: ketik SKU/barcode lalu Enter), keranjang dengan batas stok cabang, diskon, bayar QRIS/tunai/debit/transfer, hitung kembalian, dan struk yang bisa dicetak ke printer thermal 80 mm. Stok ikut berkurang secara live di semua layar. Di HP dan tablet, pesanan dibuka dari tombol di bawah layar.
- **Halaman transaksi** (`/transaksi`): semua struk per hari (live), pilih tanggal dan cabang, filter status dan metode bayar, cari nomor struk/produk/kasir. Detail tiap struk, cetak ulang (ditandai SALINAN atau DIBATALKAN), dan **void** khusus manager/owner dengan alasan wajib: stok dikembalikan dan omzet di tanggal asli dikurangi, tercatat siapa dan kapan. Kasir bisa melihat cabangnya sendiri tapi tidak bisa membatalkan.
- **Halaman produk & harga** (`/produk`, khusus owner): semua produk dengan harga jual, HPP, margin, dan total stok semua cabang; cari, filter kategori/status, urutkan berdasarkan harga, margin, atau stok. Tambah produk (SKU otomatis, stok awal per cabang), ubah nama/harga/HPP dengan pratinjau margin, dan nonaktifkan produk tanpa menghapus riwayat. Harga baru langsung dipakai layar kasir; transaksi lama tetap memakai harga saat terjual.
- **Halaman stok** (`/stok`): stok per cabang dengan status habis/menipis/aman dan posisinya terhadap batas minimum. Manager dan owner bisa restock, stock opname (isi hasil hitung fisik, selisih dicatat dengan alasan), dan ubah batas minimum. Ada riwayat pergerakan per produk dan per cabang (restock, koreksi, penjualan, pembatalan). Kasir bisa melihat stok cabangnya tanpa bisa mengubah.
- **Laporan bulanan** (`/laporan`, khusus owner): omzet, laba kotor, struk, dan pembatalan per bulan, untuk semua cabang atau satu cabang. Rata-rata omzet per hari dibandingkan dengan bulan lalu (hari ini tidak dihitung sampai tutup, supaya bulan berjalan tetap adil), grafik per tanggal, kinerja tiap cabang, pola hari dalam seminggu, produk terlaris, produk paling jarang laku, metode pembayaran, dan unduh Excel harian (sheet per tanggal dan per cabang).
- **Cabang** (`/cabang`, khusus owner): tambah cabang baru (kode 3 huruf untuk nomor struk, semua produk langsung tersedia dengan stok 0), ubah nama dan alamat, dan nonaktifkan cabang. Cabang yang masih punya karyawan atau satu-satunya cabang aktif tidak bisa dinonaktifkan. Cabang nonaktif hilang dari kasir dan stok tapi tetap ada di laporan.
- **Karyawan** (`/karyawan`, khusus owner): undang manager atau kasir lewat email dan pilih cabangnya. Karyawan membuat akun sendiri dari halaman masuk ("Buat akun"), jadi owner tidak pernah memegang password orang lain. Ubah role dan cabang, atau cabut akses. Akun yang dicabut langsung ditolak rules untuk semua data.
- **Pengaturan usaha** (`/pengaturan`, khusus owner): nama usaha, telepon, NPWP, dan pesan di struk; pajak (PB1 atau PPN) dan service charge yang otomatis ditambahkan di kasir dan dicetak terpisah di struk; rekening bank yang dicetak di struk transfer dan penawaran; serta **backup** data utama (JSON) dan transaksi per bulan (CSV). Pajak & service disimpan terpisah di tiap transaksi dengan tarif saat itu, jadi omzet di dashboard dan laporan tetap omzet bersih. Backup tidak berjalan otomatis.
- **Pelanggan** (`/pelanggan`): daftar pelanggan dengan jumlah kunjungan, total belanja, dan kunjungan terakhir; riwayat belanja per pelanggan (kasir dan manager hanya melihat transaksi cabangnya). Di kasir, cari pelanggan dengan nama atau nomor HP, atau daftarkan pelanggan baru tanpa keluar dari layar kasir. Total belanja hanya bisa berubah bersama transaksinya (dicek rules), termasuk saat transaksi dibatalkan.
- **Supplier & pembelian** (`/supplier`, `/pembelian`, manager dan owner): data supplier, lalu pesanan pembelian (PO) per cabang: draft, pesan, kirim isi pesanan ke WhatsApp supplier, dan tandai diterima. Barang yang diterima langsung menambah stok cabang dan tercatat di riwayat stok. Owner bisa sekalian memperbarui HPP produk dengan harga beli dari PO.
- **Transfer stok** (`/transfer`, manager dan owner): kirim stok dari satu cabang ke cabang lain dalam dua langkah. Stok asal berkurang saat dikirim; stok tujuan bertambah setelah cabang tujuan menandai diterima. Pengirim bisa membatalkan selama belum diterima, dan stok kembali ke asal.
- **Penawaran harga** (`/penawaran`, manager dan owner): penawaran untuk pesanan kantor, acara, atau reseller dengan harga khusus per produk, diskon, dan masa berlaku. Cetak atau simpan PDF ukuran A4, kirim ringkasan lewat WhatsApp, tandai disetujui atau ditolak, lalu **Proses di kasir**: isi pesanan dan harga tawar terkunci di keranjang, pajak dihitung saat bayar, dan penawaran tercatat jadi transaksi dengan nomor struknya.
- **Demo publik**: di halaman masuk, pengunjung memilih Owner, Manager Bandung, atau Kasir Bandung tanpa membuat akun. Semua data boleh diubah dan dikembalikan oleh seed terjadwal.
- **Login** dengan arah per role: owner ke dashboard, kasir dan manager langsung ke layar kasir cabangnya. Owner bisa membuka kasir cabang mana pun dari menu.
- **Logika POS** (`src/lib/pos/pos-service.ts`): checkout, void, dan restock dalam satu Firestore transaction.
- **Security rules** per role dan **seed data demo** sekitar 4.500 transaksi plus riwayat restock dan stock opname, 36 pelanggan, 5 supplier, contoh PO, transfer, dan penawaran.
- **Uji rules** (`scripts/test-rules.ts`): 57 pemeriksaan di emulator, login sebagai owner, manager, kasir, dan pengunjung demo, memakai service yang sama dengan aplikasi (pajak, pelanggan, PO, transfer, penawaran, dan percobaan yang harus ditolak).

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
```

Terminal 1, emulator:

```powershell
npx firebase emulators:start --project demo-pos --only firestore,auth
```

Terminal 2, isi data contoh. `DEMO_PASSWORD` opsional: kalau diisi, akun manager/kasir contoh bisa dipakai login dengan password itu.

```powershell
$env:OWNER_EMAIL = "email-google-lu@gmail.com"; $env:OWNER_NAME = "Nama"; $env:DEMO_PASSWORD = "password-demo-pilihanmu"; $env:FIREBASE_PROJECT_ID = "demo-pos"; $env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"; $env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"; npx tsx scripts/seed.ts --reset
```

Terminal 3:

```powershell
npm run dev
```

Uji rules (opsional, setelah seed; data hasil uji ikut tertulis, jadi seed ulang sesudahnya):

```powershell
$env:OWNER_EMAIL = "owner@kopipos.test"; $env:DEMO_PASSWORD = "password-demo-pilihanmu"; $env:FIREBASE_PROJECT_ID = "demo-pos"; $env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"; $env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"; npx tsx scripts/test-rules.ts
```

Skrip ini hanya untuk emulator: ia memberi password ke akun owner supaya bisa login dari skrip.

Buka http://localhost:3000, lalu **Masuk dengan Google** (emulator Auth memunculkan akun Google palsu; isi dengan email `OWNER_EMAIL`), atau masuk sebagai `kasir.bdg@kopipos.test` dengan `DEMO_PASSWORD`. Emulator tidak menyimpan data saat dimatikan, jadi jalankan seed lagi setiap emulator dinyalakan ulang.

## Deploy (Firebase + Vercel, gratis)

1. Buat project di Firebase Console. Aktifkan **Authentication → Email/Password, Google, dan Anonymous** (Anonymous dipakai demo publik), lalu **Firestore**. Tambahkan domain Vercel di **Authentication → Settings → Authorized domains**.
2. Deploy rules dan index (ulangi setiap `firestore.rules` atau `firestore.indexes.json` berubah):
   ```powershell
   npx firebase deploy --only firestore:rules,firestore:indexes --project id-project-lu
   ```
3. Isi data demo ke project asli. Caranya ada di [docs/firestore.md](docs/firestore.md#seed-data-demo-scriptsseedts). Butuh service account JSON, dan file itu **jangan pernah di-commit**.
4. Import repo ke Vercel. Isi environment variable dari `.env.example` dengan config Web app Firebase, dan set `NEXT_PUBLIC_USE_EMULATOR=false`.
5. Owner masuk dengan akun Google yang emailnya diisi di `OWNER_EMAIL` saat seed. Pengunjung lain cukup memilih role demo.

## Demo publik

Setiap pengunjung mendapat akun anonim Firebase sendiri, lalu aplikasi menulis dokumen member sesuai role yang dipilih (`src/lib/demo.ts`). Tidak ada password bersama, jadi pengunjung tidak bisa mengunci pengunjung lain. Rules hanya mengizinkannya kalau dokumen bisnis punya `demo: true`, yang ditulis seed. **Jangan pernah menyalakan `demo: true` di bisnis klien sungguhan.** Pilihan role hanya tampil kalau `NEXT_PUBLIC_POS_BIZ_ID` adalah `demo-kopi-senja`.

- Seed menimpa semua yang diubah pengunjung, termasuk pengaturan usaha. Pengunjung yang sedang masuk dikembalikan ke halaman pilih role.
- Email asli owner tidak ditulis ke dokumen member, karena semua pengunjung bisa membacanya.
- Pengaturan usaha dari sebelum demo dibuka disimpan sekali di `pos_private/demo-kopi-senja-settings` (hanya bisa dilihat dari Firebase Console).
- Akun anonim yang lebih tua dari sehari dihapus tiap seed.
- Pengunjung memakai kuota gratis Firestore yang sama dengan seed. Kalau kuota harian habis, demo dan seed berhenti sampai kuota terisi lagi.

## Undangan karyawan dan verifikasi email

Undangan disimpan di `invites/{email}`. Saat orang dengan email itu membuat akun, aplikasi membuat dokumen member-nya dari undangan, dan rules memastikan role dan cabangnya persis sama dengan undangan. Di demo ini email **tidak diverifikasi**, jadi siapa pun yang mendaftar duluan dengan email yang diundang akan mendapat aksesnya. Untuk klien sungguhan, aktifkan verifikasi email (atau login Google) lalu tambahkan `request.auth.token.email_verified == true` di aturan klaim undangan (sudah ditandai di `firestore.rules`).

## Data demo dan waktu

Seed menulis transaksi sampai menit seed dijalankan. Setelah itu data "hari ini" berhenti, dan besoknya grafik "Hari ini" kosong. Supaya dashboard selalu terisi, workflow [`.github/workflows/seed-demo.yml`](.github/workflows/seed-demo.yml) menjalankan `scripts/seed.ts --reset` (semua perubahan yang dibuat di aplikasi ikut terhapus, termasuk pelanggan, supplier, PO, transfer, penawaran, dan pengaturan usaha) pukul 08.17, 12.17, dan 17.17 WIB (jadwal GitHub bisa telat sampai sekitar satu jam), dan bisa dijalankan manual dari tab **Actions**. Workflow ini butuh di repo GitHub:

- secret `FIREBASE_SERVICE_ACCOUNT`: isi file JSON service account Firebase (Project settings → Service accounts → Generate new private key),
- secret `OWNER_EMAIL` dan variable `OWNER_NAME`: akun Google owner (email jadi secret supaya tidak tampil di log Actions),
- secret `EXTRA_OWNER_EMAILS` (opsional): owner tambahan, dipisah koma, format `email` atau `email:Nama`,
- variable `FIREBASE_PROJECT_ID`: ID project Firebase.

Sebelum seed pertama tiap hari, kartu "Hari ini" di dashboard masih kosong. GitHub menonaktifkan jadwal workflow kalau repo tidak ada aktivitas selama 60 hari; aktifkan lagi dari tab Actions kalau itu terjadi. Satu kali seed ≈ 4.700 write (dibatasi maksimal 6.500 oleh skrip), jadi tiga jadwal plus satu jalan manual masih di bawah batas gratis 20 ribu per hari.

Data demo dibuat supaya terasa seperti kedai sungguhan: tiap cabang punya karakter sendiri (Braga ramai wisatawan di akhir pekan, Senopati ramai jam kantor, Surabaya ramai malam dan minuman dingin), menu berubah sesuai jam, ada efek gajian dan hari hujan, dua shift kasir per cabang, 118 pelanggan dengan pola kunjungan berbeda, dan stok yang disimulasikan hari demi hari sehingga restock, PO supplier, transfer, dan stock opname muncul karena stok memang menipis. Ringkasan (dashboard, laporan) mencakup 60 hari; dokumen struk hanya 21 hari terakhir dan riwayat stok 14 hari, supaya kuota cukup.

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
src/components/pengaturan  pengaturan usaha, pajak, rekening, backup
src/components/pelanggan   daftar pelanggan dan riwayat belanja
src/components/kasir/customer-picker.tsx  pilih/daftar pelanggan di kasir
src/components/supplier    data supplier
src/components/pembelian   pesanan pembelian dan penerimaan barang
src/components/transfer    kirim dan terima stok antar cabang
src/components/penawaran   penawaran harga dan dokumen A4
src/components/flow        editor daftar produk dan status bersama
src/lib/pos/charges.ts     hitungan pajak & service, nomor dokumen
src/lib/pos/org-service.ts pengaturan, pelanggan, supplier
src/lib/pos/flow-service.ts  PO, transfer, penawaran (stok lewat transaction)
scripts/test-rules.ts      uji rules dan alur di emulator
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

Live: https://kopi.fedra.id
