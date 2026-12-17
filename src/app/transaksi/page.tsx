import type { Metadata } from "next";
import { Suspense } from "react";
import { TransaksiGate } from "./gate";

export const metadata: Metadata = { title: "Transaksi · Kopi Senja" };

export default function TransaksiPage() {
  return (
    <Suspense fallback={null}>
      <TransaksiGate />
    </Suspense>
  );
}
