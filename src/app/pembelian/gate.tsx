"use client";

import { RoleGate } from "@/components/role-gate";
import { PurchasesView } from "@/components/pembelian/purchases-view";

export function Gate() {
  return <RoleGate allow={["owner", "manager"]}>{(member, user) => <PurchasesView member={member} uid={user.uid} />}</RoleGate>;
}
