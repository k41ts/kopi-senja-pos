"use client";

import { GoogleAuthProvider, createUserWithEmailAndPassword, signInWithEmailAndPassword, signInWithPopup } from "firebase/auth";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { NO_ACCESS_TEXT, joinDemo, useAuth } from "@/components/auth-provider";
import { Mark } from "@/components/mark";
import { DEMO_BIZ_ID, DEMO_ROLES } from "@/lib/demo";
import { BIZ_ID, auth } from "@/lib/firebase";
import type { Member } from "@/lib/pos/types";

const IS_DEMO = BIZ_ID === DEMO_BIZ_ID;

function errorMessage(code?: string) {
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Email atau password salah.";
    case "auth/too-many-requests":
      return "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.";
    case "auth/email-already-in-use":
      return "Email ini sudah punya akun. Pilih Masuk dan pakai password-mu.";
    case "auth/weak-password":
      return "Password minimal 6 karakter.";
    case "auth/invalid-email":
      return "Format email tidak valid.";
    case "auth/popup-blocked":
      return "Jendela Google diblokir browser. Izinkan pop-up untuk situs ini lalu coba lagi.";
    case "auth/account-exists-with-different-credential":
      return "Email ini sudah terdaftar dengan password. Masuk pakai email dan password.";
    case "auth/unauthorized-domain":
      return "Login Google belum diizinkan untuk alamat ini.";
    case "auth/network-request-failed":
      return "Tidak ada koneksi ke server. Periksa internet lalu coba lagi.";
    case "permission-denied":
      return "Data demo sedang diisi ulang. Tunggu sekitar satu menit lalu coba lagi.";
    case "resource-exhausted":
      return "Kuota demo hari ini sudah habis. Coba lagi besok.";
    default:
      return "Gagal masuk. Coba lagi.";
  }
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function LoginForm() {
  const router = useRouter();
  const state = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"masuk" | "daftar">("masuk");
  const signUp = mode === "daftar";
  // akun yang sudah masuk tapi ditolak tetap melihat formulir berisi alasannya
  const [ownAccount, setOwnAccount] = useState(!IS_DEMO || state.status === "no-access");

  useEffect(() => {
    if (state.status === "signed-in") router.replace(state.member.role === "owner" ? "/dashboard" : "/kasir");
  }, [state, router]);

  async function signIn(e: string, p: string, create = false) {
    setBusy(true);
    setError("");
    try {
      if (create) await createUserWithEmailAndPassword(auth, e.trim(), p);
      else await signInWithEmailAndPassword(auth, e, p);
    } catch (err) {
      setError(errorMessage((err as { code?: string }).code));
      setBusy(false);
    }
  }

  async function startDemo(member: Member) {
    setBusy(true);
    setError("");
    try {
      await joinDemo(member);
    } catch (err) {
      setError(errorMessage((err as { code?: string }).code));
      setBusy(false);
    }
  }

  async function signInGoogle() {
    setBusy(true);
    setError("");
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      await signInWithPopup(auth, provider);
    } catch (err) {
      const code = (err as { code?: string }).code;
      // menutup jendela Google bukan kesalahan
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") setError(errorMessage(code));
      setBusy(false);
    }
  }

  if (!ownAccount) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4 py-12">
        <div className="w-full max-w-[380px]">
          <div className="mb-8 flex items-center gap-3">
            <Mark size={32} />
            <span className="text-base font-medium">Kopi POS</span>
          </div>

          <h1 className="text-2xl font-medium tracking-[-0.01em]">Mau coba sebagai siapa?</h1>
          <p className="mt-1 text-muted">Demo dengan data contoh, tanpa perlu akun. Silakan ubah apa saja.</p>

          {state.status === "signed-out" && state.demoReset && (
            <p role="status" className="mt-4 rounded-md bg-raised px-3 py-2.5">
              Data demo baru saja diisi ulang. Pilih role untuk masuk lagi.
            </p>
          )}

          <ul className="mt-8 overflow-hidden rounded-lg border border-border bg-surface">
            {DEMO_ROLES.map((r) => (
              <li key={r.role} className="border-t border-rule first:border-t-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => startDemo(r.member)}
                  className="block w-full px-5 py-4 text-left transition-colors hover:bg-active disabled:opacity-60"
                >
                  <span className="block font-medium">{r.label}</span>
                  <span className="block text-muted">{r.note}</span>
                </button>
              </li>
            ))}
          </ul>

          <p role={error ? "alert" : "status"} className={`mt-4 ${error ? "text-[var(--pill-negative-ink)]" : "text-muted"}`}>
            {error ||
              (busy
                ? "Menyiapkan demo…"
                : "Perubahanmu terlihat oleh pengunjung lain dan dihapus saat data diisi ulang beberapa kali sehari. Jangan masukkan data asli.")}
          </p>

          <p className="mt-6 text-muted">
            Punya akun sendiri?{" "}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setOwnAccount(true);
                setError("");
              }}
              className="font-medium text-ink hover:underline"
            >
              Masuk dengan akun
            </button>
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-[380px]">
        <div className="mb-8 flex items-center gap-3">
          <Mark size={32} />
          <span className="text-base font-medium">Kopi POS</span>
        </div>

        <h1 className="text-2xl font-medium tracking-[-0.01em]">{signUp ? "Buat akun dari undangan" : "Masuk ke Kopi POS"}</h1>
        <p className="mt-1 text-muted">
          {signUp
            ? "Pakai email yang diundang owner, dengan password baru atau akun Google. Role dan cabangmu sudah diatur di undangan."
            : "Owner masuk ke dashboard semua cabang, kasir langsung ke layar kasir."}
        </p>

        <form
          className="mt-8 rounded-lg border border-border bg-surface p-6"
          onSubmit={(ev) => {
            ev.preventDefault();
            signIn(email, password, signUp);
          }}
        >
          <label htmlFor="email" className="block font-medium">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-2 h-10 w-full rounded-md border border-control bg-surface px-3 outline-none focus:border-ink"
          />

          <label htmlFor="password" className="mt-4 block font-medium">
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete={signUp ? "new-password" : "current-password"}
            minLength={signUp ? 6 : undefined}
            aria-describedby={signUp ? "pw-hint" : undefined}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-2 h-10 w-full rounded-md border border-control bg-surface px-3 outline-none focus:border-ink"
          />

          {signUp && (
            <p id="pw-hint" className="mt-1 text-xs text-muted">
              Minimal 6 karakter.
            </p>
          )}

          {(error || state.status === "no-access") && (
            <p role="alert" className="mt-4 text-[var(--pill-negative-ink)]">
              {error || (state.status === "no-access" ? NO_ACCESS_TEXT[state.reason].body : "")}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-6 h-10 w-full rounded-md bg-ink font-medium text-white transition-opacity hover:opacity-90 active:opacity-80 disabled:opacity-60"
          >
            {busy ? "Memeriksa…" : signUp ? "Buat akun" : "Masuk"}
          </button>

          <div className="my-4 flex items-center gap-3 text-xs text-muted" aria-hidden>
            <span className="h-px flex-1 bg-border" />
            atau
            <span className="h-px flex-1 bg-border" />
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={signInGoogle}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-md border border-control bg-surface font-medium transition-colors hover:border-ink disabled:opacity-60"
          >
            <GoogleMark />
            {signUp ? "Daftar dengan Google" : "Masuk dengan Google"}
          </button>
        </form>

        <p className="mt-4 text-center text-muted">
          {signUp ? "Sudah punya akun?" : "Punya undangan dari owner?"}{" "}
          <button
            type="button"
            onClick={() => {
              setMode(signUp ? "masuk" : "daftar");
              setError("");
            }}
            className="font-medium text-ink hover:underline"
          >
            {signUp ? "Masuk" : "Buat akun"}
          </button>
        </p>

        {IS_DEMO && (
          <p className="mt-2 text-center text-muted">
            Cuma mau lihat-lihat?{" "}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setOwnAccount(false);
                setError("");
              }}
              className="font-medium text-ink hover:underline"
            >
              Coba demo
            </button>
          </p>
        )}
      </div>
    </main>
  );
}

/**
 * Next menyimpan state halaman yang pernah dibuka, jadi tanpa key form ini akan muncul lagi
 * dalam keadaan "Memeriksa…" setelah keluar. Key per status login = form segar tiap ganti akun.
 */
export default function LoginPage() {
  const state = useAuth();
  return <LoginForm key={state.status} />;
}
