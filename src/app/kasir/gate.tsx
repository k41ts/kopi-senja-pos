"use client";

import { RoleGate } from "@/components/role-gate";
import { Register } from "@/components/kasir/register";

export function KasirGate() {
  return <RoleGate allow={["owner", "manager", "cashier"]}>{(member, user) => <Register member={member} uid={user.uid} />}</RoleGate>;
}
