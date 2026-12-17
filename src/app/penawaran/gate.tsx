"use client";

import { RoleGate } from "@/components/role-gate";
import { QuotesView } from "@/components/penawaran/quotes-view";

export function Gate() {
  return <RoleGate allow={["owner", "manager"]}>{(member, user) => <QuotesView member={member} uid={user.uid} />}</RoleGate>;
}
