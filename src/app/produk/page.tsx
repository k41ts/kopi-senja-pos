import type { Metadata } from "next";
import { Suspense } from "react";
import { ProdukGate } from "./gate";

export const metadata: Metadata = { title: "Produk & harga · Kopi Senja" };

export default function ProdukPage() {
  return (
    <Suspense fallback={null}>
      <ProdukGate />
    </Suspense>
  );
}
