"use client";

import { RoleGate } from "@/components/role-gate";
import { CustomersView } from "@/components/pelanggan/customers-view";

export function Gate() {
  return <RoleGate allow={["owner", "manager", "cashier"]}>{(member, user) => <CustomersView member={member} uid={user.uid} />}</RoleGate>;
}
