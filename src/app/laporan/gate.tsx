"use client";

import { RoleGate } from "@/components/role-gate";
import { ReportView } from "@/components/laporan/report-view";

export function Gate() {
  return <RoleGate allow={["owner"]}>{(member, user) => <ReportView member={member} uid={user.uid} />}</RoleGate>;
}
