import type { ShopPrices } from '@shared/shop';
import { useQuery } from '@tanstack/react-query';

// Online ordering is open unless ORDERS_OPEN=false is set on the server
// (cPanel > Setup Node.js App). Until the server answers, the site treats it as
// paused. paynowReady is false when the Paynow keys are missing.
export function useShopStatus() {
  const { data, isLoading } = useQuery<{ ordersOpen: boolean; paynowReady?: boolean; prices?: ShopPrices }>({
    queryKey: ['/api/shop-status'],
    staleTime: 60_000,
  });
  return { ordersOpen: data?.ordersOpen === true, paynowReady: data?.paynowReady === true, prices: data?.prices, isLoading };
}

export const COLLECT_NOTE = 'Collect from Stand 15002, Donnington West. Mon–Fri 8AM–5PM, Sun 8AM–2PM, closed Saturday.';

export const ORDER_PHONE_DISPLAY = '+263 78 909 8155';
export const ORDER_PHONE_TEL = '+263789098155';
export const whatsappOrderUrl = (item?: string) =>
  'https://wa.me/263789098155?text=' +
  encodeURIComponent(item ? `Hi DB Gas, I'd like to order: ${item}. What is today's price?` : "Hi DB Gas, I'd like to place an order. What is today's price?");
