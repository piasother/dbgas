import { useQuery } from '@tanstack/react-query';
import { DEFAULT_FREE_FROM_KG, DEFAULT_ZONES, activeZones, deliveryQuote, type DeliveryInput, type DeliverySettings } from '@shared/shop';
import type { CartItem } from './useCart';

const FALLBACK: DeliverySettings = { zones: activeZones(DEFAULT_ZONES), freeFromKg: DEFAULT_FREE_FROM_KG };

export function useDeliverySettings() {
  const { data } = useQuery<DeliverySettings>({ queryKey: ['/api/delivery-settings'], staleTime: 60_000 });
  return data ?? FALLBACK;
}

/** Delivery fee and full total for this cart; the server repeats the same sum. */
export function useDeliveryQuote(fulfilment: DeliveryInput, items: CartItem[]) {
  const settings = useDeliverySettings();
  const quote = deliveryQuote(
    settings,
    fulfilment,
    items.map((i) => ({ priceTier: i.product.priceTier, weightKg: i.product.weightKg, quantity: i.quantity })),
  );
  const itemsCents = items.reduce((t, i) => t + i.product.price * i.quantity, 0);
  const missing =
    quote.error || (fulfilment.method === 'deliver' && !fulfilment.street.trim() ? 'Please enter your house number and street.' : '');
  return { quote, missing, itemsCents, totalCents: itemsCents + (quote.fee ?? 0) };
}
