import type { Metadata } from "next";
import { Suspense } from "react";
import { TransaksiGate } from "./gate";

export const metadata: Metadata = { title: "Transaksi · Kopi POS" };

export default function TransaksiPage() {
  return (
    <Suspense fallback={null}>
      <TransaksiGate />
    </Suspense>
  );
}
