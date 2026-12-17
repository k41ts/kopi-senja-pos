"use client";

import { RoleGate } from "@/components/role-gate";
import { ProductsView } from "@/components/produk/products-view";

export function ProdukGate() {
  return <RoleGate allow={["owner"]}>{(member, user) => <ProductsView member={member} uid={user.uid} />}</RoleGate>;
}
