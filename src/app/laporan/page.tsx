import type { Metadata } from "next";
import { Suspense } from "react";
import { Gate } from "./gate";

export const metadata: Metadata = { title: "Laporan · Kopi Senja" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Gate />
    </Suspense>
  );
}
