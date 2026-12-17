"use client";

import { RoleGate } from "@/components/role-gate";
import { StockView } from "@/components/stok/stock-view";

export function Gate() {
  return <RoleGate allow={["owner", "manager", "cashier"]}>{(member, user) => <StockView member={member} uid={user.uid} />}</RoleGate>;
}
