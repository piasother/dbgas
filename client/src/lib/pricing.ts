import type { Product } from '@shared/schema';

export const formatUsd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export const isAvailable = (p: Product) => p.inStock && p.stockQuantity > 0;

/** Available items first, sold-out items last; otherwise the order is unchanged. */
export const availableFirst = (list: Product[]) =>
  [...list].sort((a, b) => Number(isAvailable(b)) - Number(isAvailable(a)));

export const isRefill = (p: Product) => /\brefill\b/i.test(p.name);
export const isSwap = (p: Product) => /\bswap\b/i.test(p.name);
