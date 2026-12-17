import type { Metadata } from "next";
import { Suspense } from "react";
import { KasirGate } from "./gate";

export const metadata: Metadata = { title: "Kasir · El Robusta" };

export default function KasirPage() {
  return (
    <Suspense fallback={null}>
      <KasirGate />
    </Suspense>
  );
}
