"use client";

import { RoleGate } from "@/components/role-gate";
import { SuppliersView } from "@/components/supplier/suppliers-view";

export function Gate() {
  return <RoleGate allow={["owner", "manager"]}>{(member, user) => <SuppliersView member={member} uid={user.uid} />}</RoleGate>;
}
