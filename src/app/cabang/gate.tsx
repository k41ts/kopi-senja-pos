"use client";

import { RoleGate } from "@/components/role-gate";
import { StoresView } from "@/components/cabang/stores-view";

export function Gate() {
  return <RoleGate allow={["owner"]}>{(member, user) => <StoresView member={member} uid={user.uid} />}</RoleGate>;
}
