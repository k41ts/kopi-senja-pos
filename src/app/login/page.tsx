"use client";

import { createUserWithEmailAndPassword, signInWithEmailAndPassword } from "firebase/auth";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { NO_ACCESS_TEXT, useAuth } from "@/components/auth-provider";
import { Mark } from "@/components/mark";
import { DEMO_PASSWORD, auth } from "@/lib/firebase";

const DEMO_ACCOUNTS = [
  { email: "owner@kopisenja.test", label: "Owner", note: "dashboard semua cabang" },
  { email: "kasir.bdg@kopisenja.test", label: "Kasir Bandung", note: "layar kasir" },
];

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
    case "auth/network-request-failed":
      return "Tidak ada koneksi ke server. Periksa internet lalu coba lagi.";
    default:
      return "Gagal masuk. Coba lagi.";
  }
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

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-[380px]">
        <div className="mb-8 flex items-center gap-3">
          <Mark size={32} />
          <span className="text-base font-medium">Kopi Senja</span>
        </div>

        <h1 className="text-2xl font-medium tracking-[-0.01em]">{signUp ? "Buat akun dari undangan" : "Masuk ke Kopi Senja POS"}</h1>
        <p className="mt-1 text-muted">
          {signUp
            ? "Pakai email yang diundang owner. Role dan cabangmu sudah diatur di undangan."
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

        {DEMO_PASSWORD && (
          <div className="mt-4 rounded-lg bg-raised p-4">
            <p className="text-muted">Ini demo dengan data contoh. Coba sebagai:</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((a) => (
                <button
                  key={a.email}
                  type="button"
                  disabled={busy}
                  onClick={() => signIn(a.email, DEMO_PASSWORD)}
                  className="flex flex-col items-start rounded-md border border-control bg-surface px-3 py-2 text-left transition-colors hover:border-ink disabled:opacity-60"
                >
                  <span className="font-medium">{a.label}</span>
                  <span className="text-xs text-muted">{a.note}</span>
                </button>
              ))}
            </div>
          </div>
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
