import { useQuery } from '@tanstack/react-query';

// Online ordering is open unless ORDERS_OPEN=false is set on the server
// (cPanel > Setup Node.js App). Until the server answers, the site treats it as
// paused. paynowReady is false when the Paynow keys are missing.
export function useShopStatus() {
  const { data, isLoading } = useQuery<{ ordersOpen: boolean; paynowReady?: boolean }>({
    queryKey: ['/api/shop-status'],
    staleTime: 60_000,
  });
  return { ordersOpen: data?.ordersOpen === true, paynowReady: data?.paynowReady === true, isLoading };
}

// How a customer gets the order; saved as the order's delivery address.
export const COLLECT_ADDRESS = 'COLLECT: Head Office, Stand 15002, Donnington West';
export const DELIVERY_NOTE = 'Delivery is not included in the total. We will confirm the delivery fee with you before we deliver.';
export const COLLECT_NOTE = 'Collect from Stand 15002, Donnington West. Mon–Fri 8AM–5PM, Sun 8AM–2PM, closed Saturday.';

export const ORDER_PHONE_DISPLAY = '+263 78 909 8155';
export const ORDER_PHONE_TEL = '+263789098155';
export const whatsappOrderUrl = (item?: string) =>
  'https://wa.me/263789098155?text=' +
  encodeURIComponent(item ? `Hi DB Gas, I'd like to order: ${item}. What is today's price?` : "Hi DB Gas, I'd like to place an order. What is today's price?");
