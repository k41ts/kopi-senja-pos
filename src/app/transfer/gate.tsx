"use client";

import { RoleGate } from "@/components/role-gate";
import { TransfersView } from "@/components/transfer/transfers-view";

export function Gate() {
  return <RoleGate allow={["owner", "manager"]}>{(member, user) => <TransfersView member={member} uid={user.uid} />}</RoleGate>;
}
