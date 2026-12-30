// Shop rules used by both the website and the server, so the price and delivery
// fee a customer sees are worked out the same way as the ones they are charged.

export const PRICE_TIERS = ["retail", "wholesale", "corporate"] as const;
export type PriceTier = (typeof PRICE_TIERS)[number];
/** Cents per kg. */
export type ShopPrices = Record<PriceTier, number>;

export const DEFAULT_PRICES: ShopPrices = { retail: 207, wholesale: 165, corporate: 170 };

export const TIER_LABELS: Record<PriceTier, string> = {
  retail: "Retail",
  wholesale: "Wholesale (collected)",
  corporate: "Corporate (delivered)",
};

export interface DeliveryZone {
  name: string;
  /** Cents. null = not set yet, so the fee is confirmed with the customer. */
  fee: number | null;
  areas: string[];
}

export const COLLECT_ADDRESS = "COLLECT: Head Office, Stand 15002, Donnington West";
export const isCollection = (address?: string | null) => (address || "").toUpperCase().startsWith("COLLECT");

export const priceFor = (weightKg: number, centsPerKg: number) => Math.round(weightKg * centsPerKg);

export interface DeliveryInput {
  method: "collect" | "deliver";
  area: string;
  street: string;
}

export interface DeliveryQuote {
  /** Why the order can't go ahead yet, if anything. */
  error?: string;
  /** Cents to add to the order. null = to be confirmed. */
  fee: number | null;
  note: string;
}

export const COLLECT_ONLY_MESSAGE =
  "The 48kg refill price is for collection at Donnington. For delivery, choose the 48kg cylinder swap or WhatsApp us.";

export function deliveryQuote(
  zones: DeliveryZone[],
  input: DeliveryInput,
  tiers: Array<string | null | undefined>,
): DeliveryQuote {
  if (input.method === "collect") return { fee: 0, note: "Collection is free." };
  if (tiers.includes("wholesale")) return { fee: null, error: COLLECT_ONLY_MESSAGE, note: "" };
  const zone = zones.find((z) => z.areas.some((a) => a.toLowerCase() === input.area.trim().toLowerCase()));
  if (!zone) return { fee: null, error: "Please choose your suburb from the list.", note: "" };
  if (tiers.includes("corporate")) return { fee: 0, note: "Delivery is included in the swap price." };
  if (zone.fee === null) {
    return { fee: null, note: "Delivery is not included in the total. We will confirm the fee with you before we deliver." };
  }
  return { fee: zone.fee, note: zone.fee === 0 ? "Free delivery to your area." : "" };
}

// Starting list. Edit it in Admin -> Prices & Delivery.
export const DEFAULT_ZONES: DeliveryZone[] = [
  { name: "City Centre & Industrial", fee: null, areas: ["Belmont", "Belmont Industrial Area", "City Centre", "Donnington", "Donnington West", "Kelvin", "Raylton", "Steeldale", "Thorngrove", "Westondale"] },
  { name: "Western Suburbs", fee: null, areas: ["Barbourfields", "Cowdray Park", "Emakhandeni", "Emganwini", "Enqotsheni", "Entumbane", "Gwabalanda", "Hyde Park", "Iminyela", "Lobengula", "Luveve", "Mabuthweni", "Magwegwe", "Magwegwe North", "Magwegwe West", "Makokoba", "Matshobana", "Mpopoma", "Mzilikazi", "New Luveve", "Nguboyenja", "Njube", "Nketa", "Nkulumane", "Phelandaba", "Pumula", "Pumula South", "Rangemore", "Sizinda", "Tshabalala", "Tshabalala Extension", "Upper Rangemore"] },
  { name: "Southern Suburbs", fee: null, areas: ["Barham Green", "Beacon Hill", "Bellevue", "Bradfield", "Burnside", "Douglasdale", "Eloana", "Famona", "Fortunes Gate", "Four Winds", "Greenhill", "Hillcrest", "Hillside", "Hillside South", "Ilanda", "Intini", "Lakeside", "Lochview", "Malindela", "Manningdale", "Marlands", "Matsheumhlope", "Montrose", "Morningside", "Munda", "Newton", "Newton West", "Riverside", "Selborne Park", "Southdale", "Southwold", "Sunninghill", "The Jungle", "Waterford", "West Somerton", "Willsgrove"] },
  { name: "Northern & Eastern Suburbs", fee: null, areas: ["Ascot", "Cement", "Emhlangeni", "Fagadola", "Glencoe", "Glengarry", "Glenville", "Granite Park", "Harrisvale", "Helenvale", "Highmount", "Hume Park", "Jacaranda", "Kenilworth", "Khumalo", "Khumalo North", "Kilallo", "Killarney", "Kingsdale", "Lobenvale", "Mahatshula", "Mahatshula North", "Montgomery", "Newmansford", "North End", "North Lynne", "North Trenance", "Northlea", "Northvale", "Ntaba Moyo", "Orange Grove", "Paddonhurst", "Parklands", "Parkview", "Queens Park", "Queens Park East", "Queens Park West", "Queensdale", "Richmond", "Romney Park", "Sauerstown", "Suburbs", "Sunnyside", "Tegela", "Trenance", "Umguza Estate", "Waterlea", "Westgate", "Windsor Park", "Woodlands", "Woodville", "Woodville Park"] },
];
