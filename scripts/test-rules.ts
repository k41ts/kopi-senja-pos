/**
 * Uji security rules + alur fitur (pajak, pelanggan, PO, transfer, penawaran) di emulator.
 * Memakai service yang sama dengan aplikasi, login sebagai owner, manager, dan kasir.
 *
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
 *   FIREBASE_PROJECT_ID=demo-pos OWNER_EMAIL=owner@kopipos.test DEMO_PASSWORD=... \
 *   npx tsx scripts/test-rules.ts
 *
 * Jalankan setelah `seed.ts --reset` ke emulator. Data hasil uji ikut tertulis; seed ulang untuk bersih.
 */
import { initializeApp as adminApp } from "firebase-admin/app";
import { getAuth as adminAuth } from "firebase-admin/auth";
import { deleteApp, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInAnonymously, signInWithEmailAndPassword } from "firebase/auth";
import { type Firestore, collection, connectFirestoreEmulator, doc, getDoc, getDocs, deleteDoc, getFirestore, increment, orderBy, query, setDoc, updateDoc, where } from "firebase/firestore";
import { receivePurchase, savePurchase, saveQuote, sendTransfer, settleTransfer } from "../src/lib/pos/flow-service";
import { createCustomer, createSupplier, saveSettings } from "../src/lib/pos/org-service";
import { checkout, inventoryId, jakartaKeys, summaryId, voidTransaction } from "../src/lib/pos/pos-service";
import { DEFAULT_SETTINGS } from "../src/lib/pos/charges";
import { DEMO_ROLES } from "../src/lib/demo";
import type { Customer, InventoryItem, Quotation, SaleTransaction, Summary } from "../src/lib/pos/types";

// skrip ini memberi password ke akun owner: jangan pernah jalan ke project asli
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error("Hanya untuk emulator: set FIRESTORE_EMULATOR_HOST dan FIREBASE_AUTH_EMULATOR_HOST.");
}
const PROJECT = process.env.FIREBASE_PROJECT_ID ?? "demo-pos";
const PASSWORD = process.env.DEMO_PASSWORD ?? "";
const OWNER_EMAIL = process.env.OWNER_EMAIL ?? "owner@kopipos.test";
const BIZ = "demo-kopi-senja";
const BDG = { id: "store-bdg", name: "Kopi POS - Bandung", code: "BDG" };
const JKS = { id: "store-jks", name: "Kopi POS - Jakarta Selatan", code: "JKS" };

let pass = 0;
let fail = 0;
async function ok(name: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    pass++;
    console.log(`  ok    ${name}`);
  } catch (e) {
    fail++;
    console.log(`  GAGAL ${name}: ${(e as Error).message}`);
  }
}
async function denied(name: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    fail++;
    console.log(`  GAGAL ${name}: seharusnya ditolak`);
  } catch (e) {
    const code = (e as { code?: string }).code ?? "";
    if (code === "permission-denied" || /permission|insufficient/i.test((e as Error).message)) {
      pass++;
      console.log(`  ok    ${name} (ditolak)`);
    } else {
      fail++;
      console.log(`  GAGAL ${name}: error lain ${(e as Error).message}`);
    }
  }
}
function eq(a: unknown, b: unknown, what: string) {
  if (a !== b) throw new Error(`${what}: ${a} ≠ ${b}`);
}

async function login(email: string | null, name: string): Promise<{ db: Firestore; uid: string; name: string }> {
  const app = initializeApp({ apiKey: "demo", projectId: PROJECT, authDomain: "demo" }, email ?? name);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const db = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(":");
  connectFirestoreEmulator(db, host, Number(port));
  const cred = email ? await signInWithEmailAndPassword(auth, email, PASSWORD) : await signInAnonymously(auth);
  apps.push(app);
  return { db, uid: cred.user.uid, name };
}
const apps: ReturnType<typeof initializeApp>[] = [];
const ref = (db: Firestore, path: string) => doc(db, `pos_businesses/${BIZ}/${path}`);
const read = async <T>(db: Firestore, path: string) => (await getDoc(ref(db, path))).data() as T;

async function main() {
  // owner di seed adalah akun Google; di emulator diberi password supaya bisa login dari skrip
  adminApp({ projectId: PROJECT });
  const ownerUser = await adminAuth().getUserByEmail(OWNER_EMAIL);
  await adminAuth().updateUser(ownerUser.uid, { password: PASSWORD });

  const owner = await login(OWNER_EMAIL, "Owner");
  const mgr = await login("manager.bdg@kopipos.test", "Sinta Wulandari");
  const kasir = await login("kasir.bdg@kopipos.test", "Dimas Saputra");
  const kasirJks = await login("kasir.jks@kopipos.test", "Putri Anggraini");
  const { dateKey } = jakartaKeys();

  console.log("Pengaturan");
  await ok("kasir bisa membaca pengaturan", () => getDoc(ref(kasir.db, "settings/general")));
  await denied("kasir tidak bisa mengubah pengaturan", () => setDoc(ref(kasir.db, "settings/general"), { ...DEFAULT_SETTINGS, taxRate: 0 }));
  await denied("manager tidak bisa mengubah pengaturan", () => setDoc(ref(mgr.db, "settings/general"), { ...DEFAULT_SETTINGS }));
  await denied("owner tidak bisa menyimpan tarif pajak 50%", () => setDoc(ref(owner.db, "settings/general"), { ...DEFAULT_SETTINGS, taxRate: 50 }));
  await ok("owner menyalakan PB1 10% + service 5%", () => saveSettings(owner.db, BIZ, { ...DEFAULT_SETTINGS, taxEnabled: true, taxRate: 10, serviceRate: 5 }));

  console.log("Pelanggan & checkout berpajak");
  let custId = "";
  await ok("kasir mendaftarkan pelanggan", async () => { custId = await createCustomer(kasir.db, BIZ, { name: "Uji Pelanggan", phone: "", email: "", note: "" }); });
  await denied("kasir tidak bisa mengisi totalSpent sendiri", () => updateDoc(ref(kasir.db, `customers/${custId}`), { totalSpent: 9_999_999 }));
  await denied("kasir tidak bisa membuat pelanggan dengan saldo", () => setDoc(ref(kasir.db, "customers/palsu"), { name: "X", phone: "", email: "", note: "", totalSpent: 100, visitCount: 1, createdAt: new Date() }));
  const sumBefore = (await read<Summary>(owner.db, `dailySummaries/${summaryId(BDG.id, dateKey)}`))?.revenue ?? 0;
  let txId = "";
  await ok("checkout: Americano 2 + Croissant 1, pajak & service terhitung, omzet tetap bersih", async () => {
    const r = await checkout(kasir.db, { bizId: BIZ, store: BDG, cashier: kasir, lines: [{ productId: "p-americano", qty: 2 }, { productId: "p-croissant-butter", qty: 1 }], paymentMethod: "qris", customerId: custId });
    txId = r.id;
    eq(r.net, 69_000, "net");
    eq(r.service, 3_450, "service 5%");
    eq(r.tax, 7_245, "pajak 10% dari net+service");
    eq(r.total, 79_695, "total dibayar");
    const tx = await read<SaleTransaction>(kasir.db, `transactions/${r.id}`);
    eq(tx.tax, 7_245, "tx.tax");
    eq(tx.customerName, "Uji Pelanggan", "tx.customerName");
    const s = await read<Summary>(owner.db, `dailySummaries/${summaryId(BDG.id, dateKey)}`);
    eq(s.revenue - sumBefore, 69_000, "revenue naik sebesar omzet bersih");
    const c = await read<Customer>(kasir.db, `customers/${custId}`);
    eq(c.totalSpent, 69_000, "totalSpent pelanggan");
    eq(c.visitCount, 1, "visitCount");
  });
  await ok("riwayat pelanggan per cabang bisa dibaca kasir", () => getDocs(query(collection(kasir.db, `pos_businesses/${BIZ}/transactions`), where("customerId", "==", custId), where("storeId", "==", BDG.id))));
  await ok("void oleh manager mengembalikan omzet & total pelanggan", async () => {
    await voidTransaction(mgr.db, BIZ, txId, mgr, "uji");
    const c = await read<Customer>(kasir.db, `customers/${custId}`);
    eq(c.totalSpent, 0, "totalSpent setelah void");
    const s = await read<Summary>(owner.db, `dailySummaries/${summaryId(BDG.id, dateKey)}`);
    eq(s.revenue, sumBefore, "revenue kembali");
  });

  await denied("kasir tidak bisa menaikkan saldo pelanggan dengan menunjuk transaksi lama", () =>
    updateDoc(ref(kasir.db, `customers/${custId}`), { totalSpent: increment(69_000), visitCount: increment(1), lastTxId: txId }));

  console.log("Supplier & pembelian");
  await denied("kasir tidak bisa melihat supplier", () => getDocs(collection(kasir.db, `pos_businesses/${BIZ}/suppliers`)));
  let supId = "";
  await ok("manager menambah supplier", async () => { supId = await createSupplier(mgr.db, BIZ, { name: "Supplier Uji", contact: "", phone: "", email: "", address: "", note: "" }); });
  await denied("manager Bandung tidak bisa membuat PO untuk Jakarta", () => savePurchase(mgr.db, BIZ, { store: JKS, supplier: { id: supId, name: "Supplier Uji" }, items: [{ productId: "p-donat-gula", name: "Donat Gula", sku: "x", qty: 10, cost: 5000 }], note: "" }, mgr, { order: true }));
  let poId = "";
  const invBefore = (await read<InventoryItem>(mgr.db, `inventory/${inventoryId(BDG.id, "p-donat-gula")}`)).qty;
  await ok("manager membuat PO Bandung lalu menerima barang: stok +20", async () => {
    poId = await savePurchase(mgr.db, BIZ, { store: BDG, supplier: { id: supId, name: "Supplier Uji" }, items: [{ productId: "p-donat-gula", name: "Donat Gula", sku: "SNK", qty: 20, cost: 4500 }], note: "" }, mgr, { order: true });
    await receivePurchase(mgr.db, BIZ, poId, mgr, false);
    eq((await read<InventoryItem>(mgr.db, `inventory/${inventoryId(BDG.id, "p-donat-gula")}`)).qty, invBefore + 20, "stok setelah terima");
  });
  await ok("PO yang sudah diterima tidak bisa diterima dua kali", async () => {
    try { await receivePurchase(mgr.db, BIZ, poId, mgr, false); } catch { return; }
    throw new Error("diterima dua kali");
  });
  await denied("manager tidak bisa mengubah HPP produk lewat penerimaan", async () => {
    const id = await savePurchase(mgr.db, BIZ, { store: BDG, supplier: { id: supId, name: "Supplier Uji" }, items: [{ productId: "p-donat-gula", name: "Donat Gula", sku: "SNK", qty: 1, cost: 1 }], note: "" }, mgr, { order: true });
    await receivePurchase(mgr.db, BIZ, id, mgr, true);
  });

  console.log("Transfer stok");
  let trfId = "";
  const bdgCold = (await read<InventoryItem>(mgr.db, `inventory/${inventoryId(BDG.id, "p-cold-brew")}`)).qty;
  await ok("manager Bandung mengirim 3 Cold Brew ke Jakarta: stok asal -3", async () => {
    trfId = (await sendTransfer(mgr.db, BIZ, { from: BDG, to: JKS, items: [{ productId: "p-cold-brew", name: "Cold Brew", sku: "KOP", qty: 3 }], note: "" }, mgr)).id;
    eq((await read<InventoryItem>(mgr.db, `inventory/${inventoryId(BDG.id, "p-cold-brew")}`)).qty, bdgCold - 3, "stok asal");
  });
  await denied("manager Bandung tidak bisa menerima kiriman untuk Jakarta", () => settleTransfer(mgr.db, BIZ, trfId, mgr, true));
  await denied("kasir Jakarta tidak bisa menerima transfer", () => settleTransfer(kasirJks.db, BIZ, trfId, kasirJks, true));
  await denied("manager tidak bisa membaca semua transfer tanpa filter cabang", () => getDocs(collection(mgr.db, `pos_businesses/${BIZ}/transfers`)));
  await ok("manager membaca transfer cabangnya", () => getDocs(query(collection(mgr.db, `pos_businesses/${BIZ}/transfers`), where("fromStoreId", "==", BDG.id))));
  const jksCold = (await read<InventoryItem>(owner.db, `inventory/${inventoryId(JKS.id, "p-cold-brew")}`)).qty;
  await ok("owner menerima di Jakarta: stok tujuan +3", async () => {
    await settleTransfer(owner.db, BIZ, trfId, owner, true);
    eq((await read<InventoryItem>(owner.db, `inventory/${inventoryId(JKS.id, "p-cold-brew")}`)).qty, jksCold + 3, "stok tujuan");
  });

  const bdgDonut = (await read<InventoryItem>(mgr.db, `inventory/${inventoryId(BDG.id, "p-donat-gula")}`)).qty;
  let trf2 = "";
  await ok("owner kirim Jakarta → Bandung, manager Bandung menerima: stok Bandung +4", async () => {
    trf2 = (await sendTransfer(owner.db, BIZ, { from: JKS, to: BDG, items: [{ productId: "p-donat-gula", name: "Donat Gula", sku: "SNK", qty: 4 }], note: "" }, owner)).id;
    await settleTransfer(mgr.db, BIZ, trf2, mgr, true);
    eq((await read<InventoryItem>(mgr.db, `inventory/${inventoryId(BDG.id, "p-donat-gula")}`)).qty, bdgDonut + 4, "stok tujuan");
  });
  await denied("manager tidak bisa membatalkan transfer yang sudah diterima", () => updateDoc(ref(mgr.db, `transfers/${trf2}`), { status: "cancelled", cancelledAt: new Date() }));
  const bdgBanana = (await read<InventoryItem>(mgr.db, `inventory/${inventoryId(BDG.id, "p-banana-bread")}`)).qty;
  await ok("manager membatalkan kirimannya sendiri: stok kembali ke asal", async () => {
    const id = (await sendTransfer(mgr.db, BIZ, { from: BDG, to: JKS, items: [{ productId: "p-banana-bread", name: "Banana Bread", sku: "SNK", qty: 2 }], note: "" }, mgr)).id;
    eq((await read<InventoryItem>(mgr.db, `inventory/${inventoryId(BDG.id, "p-banana-bread")}`)).qty, bdgBanana - 2, "stok setelah kirim");
    await settleTransfer(mgr.db, BIZ, id, mgr, false);
    eq((await read<InventoryItem>(mgr.db, `inventory/${inventoryId(BDG.id, "p-banana-bread")}`)).qty, bdgBanana, "stok setelah batal");
  });

  console.log("Query daftar seperti di halaman (manager & kasir)");
  const q = (db: Firestore, col: string, field: string, value: string) => getDocs(query(collection(db, `pos_businesses/${BIZ}/${col}`), where(field, "==", value), orderBy(field === "storeId" ? "createdAt" : "sentAt", "desc")));
  await ok("manager: daftar PO cabangnya", () => q(mgr.db, "purchaseOrders", "storeId", BDG.id));
  await ok("manager: daftar penawaran cabangnya", () => q(mgr.db, "quotations", "storeId", BDG.id));
  await ok("manager: transfer masuk ke cabangnya", () => q(mgr.db, "transfers", "toStoreId", BDG.id));
  await ok("manager: transfer keluar dari cabangnya", () => q(mgr.db, "transfers", "fromStoreId", BDG.id));
  await denied("manager: daftar PO cabang lain", () => q(mgr.db, "purchaseOrders", "storeId", JKS.id));
  await denied("manager: semua PO tanpa filter", () => getDocs(collection(mgr.db, `pos_businesses/${BIZ}/purchaseOrders`)));
  await ok("kasir: daftar pelanggan", () => getDocs(collection(kasir.db, `pos_businesses/${BIZ}/customers`)));
  await denied("kasir: daftar PO", () => q(kasir.db, "purchaseOrders", "storeId", BDG.id));

  console.log("Penawaran harga");
  let quoteId = "";
  await ok("manager membuat penawaran Bandung dengan harga khusus", async () => {
    quoteId = await saveQuote(mgr.db, BIZ, { store: BDG, customerId: custId, customerName: "Uji Pelanggan", customerContact: "", items: [{ productId: "p-americano", name: "Americano", sku: "KOP", qty: 5, price: 18_000 }], discount: 5_000, validUntil: dateKey, note: "" }, mgr);
  });
  await denied("kasir tidak bisa membuat penawaran", () => saveQuote(kasir.db, BIZ, { store: BDG, customerName: "X", customerContact: "", items: [{ productId: "p-americano", name: "Americano", sku: "KOP", qty: 1, price: 1 }], discount: 0, validUntil: dateKey, note: "" }, kasir));
  await denied("kasir Jakarta tidak bisa membaca penawaran Bandung", () => getDoc(ref(kasirJks.db, `quotations/${quoteId}`)));
  await denied("kasir tidak bisa memakai penawaran Bandung di kasir Jakarta", async () => {
    const r = await checkout(kasirJks.db, { bizId: BIZ, store: JKS, cashier: kasirJks, lines: [], paymentMethod: "qris", quoteId });
    return r;
  });
  await ok("kasir Bandung memproses penawaran: harga tawar dipakai, penawaran jadi transaksi", async () => {
    const r = await checkout(kasir.db, { bizId: BIZ, store: BDG, cashier: kasir, lines: [], paymentMethod: "cash", cashReceived: 200_000, quoteId });
    eq(r.net, 85_000, "net = 5×18.000 − 5.000");
    const q = await read<Quotation>(kasir.db, `quotations/${quoteId}`);
    eq(q.status, "converted", "status penawaran");
    eq(q.txNumber, r.number, "nomor struk di penawaran");
    eq((await read<Customer>(kasir.db, `customers/${custId}`)).totalSpent, 85_000, "pelanggan dari penawaran ikut tercatat");
  });
  await ok("penawaran yang sudah jadi transaksi tidak bisa dipakai lagi", async () => {
    try { await checkout(kasir.db, { bizId: BIZ, store: BDG, cashier: kasir, lines: [], paymentMethod: "qris", quoteId }); } catch { return; }
    throw new Error("dipakai dua kali");
  });

  console.log("Pengunjung demo (akun anonim)");
  const [asOwner, asManager, asCashier] = DEMO_ROLES.map((r) => r.member);
  const vOwner = await login(null, asOwner.name);
  const vManager = await login(null, asManager.name);
  const vKasir = await login(null, asCashier.name);
  await denied("belum memilih role: tidak bisa membaca produk", () => getDocs(collection(vOwner.db, `pos_businesses/${BIZ}/products`)));
  await denied("tidak bisa mengarang nama sendiri", () => setDoc(ref(vOwner.db, `members/${vOwner.uid}`), { ...asOwner, name: "Orang Lain" }));
  await denied("tidak bisa jadi kasir dengan akses semua cabang", () => setDoc(ref(vKasir.db, `members/${vKasir.uid}`), { ...asCashier, storeIds: [BDG.id, JKS.id] }));
  await denied("tidak bisa membuat member untuk uid lain", () => setDoc(ref(vOwner.db, "members/orang-lain"), asOwner));
  await denied("akun email biasa tidak bisa memilih role sendiri", () => setDoc(ref(kasir.db, `members/${kasir.uid}`), asOwner));
  await ok("memilih role owner, manager, dan kasir", async () => {
    await setDoc(ref(vOwner.db, `members/${vOwner.uid}`), asOwner);
    await setDoc(ref(vManager.db, `members/${vManager.uid}`), asManager);
    await setDoc(ref(vKasir.db, `members/${vKasir.uid}`), asCashier);
  });
  await denied("kasir demo tidak bisa menaikkan role-nya", () => setDoc(ref(vKasir.db, `members/${vKasir.uid}`), asOwner));
  await denied("kasir demo tidak bisa mengubah harga", () => updateDoc(ref(vKasir.db, "products/p-americano"), { price: 1 }));
  await ok("owner demo mengubah harga dan pengaturan", async () => {
    const { price } = await read<{ price: number }>(vOwner.db, "products/p-americano");
    await updateDoc(ref(vOwner.db, "products/p-americano"), { price: price + 1000 });
    await updateDoc(ref(vOwner.db, "products/p-americano"), { price });
    await saveSettings(vOwner.db, BIZ, { ...DEFAULT_SETTINGS, businessName: "Diubah pengunjung" });
  });
  await denied("owner demo tidak bisa mengubah dokumen bisnis", () => updateDoc(doc(vOwner.db, `pos_businesses/${BIZ}`), { demo: false }));
  await denied("owner demo tidak bisa menghapus dokumen bisnis", () => deleteDoc(doc(vOwner.db, `pos_businesses/${BIZ}`)));
  await denied("pengunjung tidak bisa membuat bisnis baru", () => setDoc(doc(vOwner.db, "pos_businesses/bisnis-baru"), { ownerId: vOwner.uid, demo: true }));
  await denied("owner demo tidak bisa mengubah owner asli", () => updateDoc(ref(vOwner.db, `members/${owner.uid}`), { active: false }));
  await denied("cadangan pengaturan tidak bisa dibaca", () => getDoc(doc(vOwner.db, `pos_private/${BIZ}-settings`)));
  await ok("kasir demo checkout, manager demo membatalkan", async () => {
    const r = await checkout(vKasir.db, { bizId: BIZ, store: BDG, cashier: vKasir, lines: [{ productId: "p-americano", qty: 1 }], paymentMethod: "qris" });
    await voidTransaction(vManager.db, BIZ, r.id, vManager, "uji");
  });
  await ok("email asli owner tidak ada di daftar member", async () => {
    const snap = await getDocs(collection(vKasir.db, `pos_businesses/${BIZ}/members`));
    const leaked = snap.docs.filter((d) => !/@kopipos\.test$|^demo$|^$/.test(d.data().email) || JSON.stringify(d.data()).toLowerCase().includes(OWNER_EMAIL.split("@")[0].toLowerCase() + "@"));
    eq(leaked.length, 0, "dokumen member dengan email asli");
  });

  await saveSettings(owner.db, BIZ, DEFAULT_SETTINGS); // kembalikan supaya uji berikutnya bersih
  console.log(`\n${pass} lolos, ${fail} gagal`);
  await Promise.all(apps.map((a) => deleteApp(a)));
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
