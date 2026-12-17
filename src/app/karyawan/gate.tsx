"use client";

import { RoleGate } from "@/components/role-gate";
import { TeamView } from "@/components/karyawan/team-view";

export function Gate() {
  return <RoleGate allow={["owner"]}>{(member, user) => <TeamView member={member} uid={user.uid} />}</RoleGate>;
}
