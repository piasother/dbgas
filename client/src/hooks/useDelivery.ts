import { useQuery } from '@tanstack/react-query';
import { DEFAULT_ZONES, deliveryQuote, type DeliveryInput, type DeliveryZone } from '@shared/shop';
import type { CartItem } from './useCart';

export function useDeliveryZones() {
  const { data } = useQuery<DeliveryZone[]>({ queryKey: ['/api/delivery-zones'], staleTime: 60_000 });
  return data ?? DEFAULT_ZONES;
}

/** Delivery fee and full total for this cart; the server repeats the same sum. */
export function useDeliveryQuote(fulfilment: DeliveryInput, items: CartItem[]) {
  const zones = useDeliveryZones();
  const quote = deliveryQuote(zones, fulfilment, items.map((i) => i.product.priceTier));
  const itemsCents = items.reduce((t, i) => t + i.product.price * i.quantity, 0);
  const missing =
    quote.error || (fulfilment.method === 'deliver' && !fulfilment.street.trim() ? 'Please enter your house number and street.' : '');
  return { quote, missing, itemsCents, totalCents: itemsCents + (quote.fee ?? 0) };
}
