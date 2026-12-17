"use client";

import { RoleGate } from "@/components/role-gate";
import { SettingsView } from "@/components/pengaturan/settings-view";

export function Gate() {
  return <RoleGate allow={["owner"]}>{(member, user) => <SettingsView member={member} uid={user.uid} />}</RoleGate>;
}
