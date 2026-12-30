import type { Product } from '@shared/schema';

// Per-kg prices are worked out from the refill prices set in Admin -> Products,
// so there is only one place to change them each day.
const refillKg = (p: Product) => {
  const m = /^(\d+)\s*kg\b.*refill/i.exec(p.name);
  return m ? Number(m[1]) : 0;
};

export function pricesPerKg(products: Product[] = []) {
  const refills = products
    .map((p) => ({ kg: refillKg(p), price: p.price }))
    .filter((r) => r.kg > 0 && r.price > 0)
    .sort((a, b) => a.kg - b.kg);
  const perKg = (r?: { kg: number; price: number }) => (r ? r.price / 100 / r.kg : null);
  return {
    retail: perKg(refills.find((r) => r.kg < 48)),
    wholesale: perKg(refills.find((r) => r.kg >= 48)), // wholesale price starts at a 48kg fill
  };
}

export const formatUsd = (n: number) => `$${n.toFixed(2)}`;

export const isAvailable = (p: Product) => p.inStock && p.stockQuantity > 0;

/** Available items first, sold-out items last; otherwise the order is unchanged. */
export const availableFirst = (list: Product[]) =>
  [...list].sort((a, b) => Number(isAvailable(b)) - Number(isAvailable(a)));
