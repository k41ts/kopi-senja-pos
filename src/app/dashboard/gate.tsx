"use client";

import { RoleGate } from "@/components/role-gate";
import { OwnerDashboard } from "@/components/dashboard/owner-dashboard";

export function DashboardGate() {
  return <RoleGate allow={["owner"]}>{(member, user) => <OwnerDashboard member={member} uid={user.uid} />}</RoleGate>;
}
