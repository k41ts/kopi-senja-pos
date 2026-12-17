import { Suspense } from "react";
import { DashboardGate } from "./gate";

export default function DashboardPage() {
  return (
    <Suspense fallback={null}>
      <DashboardGate />
    </Suspense>
  );
}
