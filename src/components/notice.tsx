"use client";

import { logout } from "@/components/auth-provider";
import { Mark } from "@/components/mark";

export function Notice({ title, body }: { title: string; body: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-[400px]">
        <Mark size={32} />
        <h1 className="mt-6 text-2xl font-medium">{title}</h1>
        <p className="mt-2 text-muted">{body}</p>
        <button
          type="button"
          onClick={() => logout()}
          className="mt-6 h-9 rounded-md border border-control bg-surface px-3 font-medium hover:border-ink"
        >
          Keluar dan ganti akun
        </button>
      </div>
    </main>
  );
}
