import { charges } from "@/lib/pos/charges";
import type { PaymentMethod } from "@/lib/pos/types";
import type { ProductRow } from "./use-catalog";

export interface CartLine {
  productId: string;
  qty: number;
}

export interface PricedLine extends CartLine {
  name: string;
  price: number;
  subtotal: number;
  stock: number | null; // null = stok cabang belum termuat
}

export function priceLines(lines: CartLine[], products: ProductRow[], stock: Map<string, { qty: number }> | null): PricedLine[] {
  return lines.flatMap((l) => {
    const p = products.find((x) => x.id === l.productId);
    if (!p) return [];
    return [{ ...l, name: p.name, price: p.price, subtotal: p.price * l.qty, stock: stock?.get(l.productId)?.qty ?? (stock ? 0 : null) }];
  });
}

export type Rates = { serviceRate: number; taxRate: number; taxName: string };
export const NO_RATES: Rates = { serviceRate: 0, taxRate: 0, taxName: "Pajak" };

/** Sama persis dengan hitungan di checkout(), supaya angka di layar = angka di struk. */
export function cartTotals(lines: PricedLine[], discountInput: number, rates: Rates = NO_RATES) {
  const subtotal = lines.reduce((a, l) => a + l.subtotal, 0);
  return { ...charges(subtotal, discountInput, rates), items: lines.reduce((a, l) => a + l.qty, 0) };
}

/** Pilihan uang tunai yang umum: uang pas, lalu dibulatkan ke pecahan berikutnya. */
export function cashSuggestions(total: number) {
  if (total <= 0) return [];
  const steps = [10_000, 20_000, 50_000, 100_000];
  const set = new Set<number>([total]);
  for (const s of steps) set.add(Math.ceil(total / s) * s);
  return [...set].sort((a, b) => a - b).slice(0, 4);
}

export const PAYMENT_OPTIONS: { id: PaymentMethod; label: string }[] = [
  { id: "qris", label: "QRIS" },
  { id: "cash", label: "Tunai" },
  { id: "debit", label: "Debit" },
  { id: "transfer", label: "Transfer" },
];
