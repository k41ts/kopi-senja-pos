"use client";

import { RoleGate } from "@/components/role-gate";
import { TransactionsView } from "@/components/transaksi/transactions-view";

export function TransaksiGate() {
  return <RoleGate allow={["owner", "manager", "cashier"]}>{(member, user) => <TransactionsView member={member} uid={user.uid} />}</RoleGate>;
}
