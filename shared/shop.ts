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
  /** false = we don't deliver here for now. Customers don't see the zone. */
  active?: boolean;
}

export interface DeliverySettings {
  zones: DeliveryZone[];
  /** Orders with at least this many kg of gas are delivered free. null = never. */
  freeFromKg: number | null;
}

export const DEFAULT_FREE_FROM_KG = 18;
export const activeZones = (zones: DeliveryZone[]) => zones.filter((z) => z.active !== false);

export interface OrderLine {
  priceTier?: string | null;
  weightKg?: number | null;
  quantity: number;
}

/** Gas in the order. Only refills and swaps count, not empty cylinders or accessories. */
export const gasKg = (lines: OrderLine[]) =>
  lines.reduce((t, l) => t + (l.priceTier ? (l.weightKg || 0) * l.quantity : 0), 0);

/** Refills are filled from the bulk tank. Swaps are cylinders filled beforehand, so they keep their own count. */
export const isTankRefill = (p: { priceTier?: string | null; weightKg?: number | null }) =>
  !!p.weightKg && !!p.priceTier && p.priceTier !== "corporate";

/** What can happen to the gas in the bulk tank, besides online orders (those are taken off automatically). */
export const GAS_ENTRIES = {
  site_sale: { label: "Site sales", sign: -1 },
  gg_transfer: { label: "Sent to Glengarry", sign: -1 },
  cylinders: { label: "Filled into swap cylinders", sign: -1 },
  loss: { label: "Lost: leaks or testing", sign: -1 },
  load: { label: "New load received", sign: 1 },
  count: { label: "Tank reading", sign: 0 }, // the balance starts again from this figure
} as const;
export type GasEntryType = keyof typeof GAS_ENTRIES;

export interface TankGas {
  /** false until the first tank reading. Until then, products keep their own counts. */
  on: boolean;
  /** kg in the tank after everything recorded, including online orders still to be filled. */
  balance: number;
  /** Online refills stop when the tank gets down to this many kg. */
  reserve: number;
  /** kg that can still be sold online. */
  available: number;
}

export interface GasEntry { id: number; day: string; type: GasEntryType; kg: number; note: string | null; by: string | null; counted: boolean }
export interface GasDay { day: string; site: number; online: number; other: number; load: number }
export interface TankGasReport extends TankGas { countedOn: string | null; waiting: number; entries: GasEntry[]; days: GasDay[] }

export const DEFAULT_GAS_RESERVE = 500;

export const DEFAULT_DRIVERS = ["Spencer"];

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
  { zones, freeFromKg }: DeliverySettings,
  input: DeliveryInput,
  lines: OrderLine[],
): DeliveryQuote {
  const tiers = lines.map((l) => l.priceTier);
  if (input.method === "collect") return { fee: 0, note: "Collection is free." };
  if (tiers.includes("wholesale")) return { fee: null, error: COLLECT_ONLY_MESSAGE, note: "" };
  const zone = activeZones(zones).find((z) => z.areas.some((a) => a.toLowerCase() === input.area.trim().toLowerCase()));
  if (!zone) return { fee: null, error: "Please choose your suburb from the list. We only deliver to the suburbs shown.", note: "" };
  if (tiers.includes("corporate")) return { fee: 0, note: "Delivery is included in the swap price." };
  if (freeFromKg !== null && gasKg(lines) >= freeFromKg) {
    return { fee: 0, note: `Free delivery, because your order has ${freeFromKg}kg of gas or more.` };
  }
  if (zone.fee === null) {
    return { fee: null, note: "Delivery is not included in the total. We will confirm the fee with you before we deliver." };
  }
  return { fee: zone.fee, note: zone.fee === 0 ? "Free delivery to your area." : freeFromKg !== null ? `Delivery is free when you order ${freeFromKg}kg of gas or more.` : "" };
}

// Phase 1: the suburbs nearest Donnington.
export const PHASE_1_ZONES: DeliveryZone[] = [
  { name: "Donnington, Belmont & City Centre", fee: 200, active: true, areas: ["Donnington", "Donnington West", "Belmont", "Belmont Industrial Area", "Westondale", "Kelvin", "Steeldale", "City Centre"] },
  { name: "Nketa, Nkulumane & Emganwini", fee: 200, active: true, areas: ["Nketa", "Nkulumane", "Emganwini", "Tshabalala", "Tshabalala Extension", "Sizinda"] },
  { name: "Southwold, Newton West & Bellevue", fee: 200, active: true, areas: ["Southwold", "Newton West", "Montrose", "Barham Green", "Bellevue", "West Somerton"] },
];

/** Pause every other suburb, keeping it saved so it can be switched on later. */
export function withPhase1(zones: DeliveryZone[]): DeliveryZone[] {
  const phase1 = new Set(PHASE_1_ZONES.flatMap((z) => z.areas.map((a) => a.toLowerCase())));
  const paused = zones
    .map((z) => ({ ...z, active: false, areas: z.areas.filter((a) => !phase1.has(a.toLowerCase())) }))
    .filter((z) => z.areas.length);
  return [...PHASE_1_ZONES, ...paused];
}

// Starting list. Edit it in Admin -> Prices & Delivery.
export const DEFAULT_ZONES: DeliveryZone[] = withPhase1([
  { name: "City Centre & Industrial", fee: null, areas: ["Belmont", "Belmont Industrial Area", "City Centre", "Donnington", "Donnington West", "Kelvin", "Raylton", "Steeldale", "Thorngrove", "Westondale"] },
  { name: "Western Suburbs", fee: null, areas: ["Barbourfields", "Cowdray Park", "Emakhandeni", "Emganwini", "Enqotsheni", "Entumbane", "Gwabalanda", "Hyde Park", "Iminyela", "Lobengula", "Luveve", "Mabuthweni", "Magwegwe", "Magwegwe North", "Magwegwe West", "Makokoba", "Matshobana", "Mpopoma", "Mzilikazi", "New Luveve", "Nguboyenja", "Njube", "Nketa", "Nkulumane", "Phelandaba", "Pumula", "Pumula South", "Rangemore", "Sizinda", "Tshabalala", "Tshabalala Extension", "Upper Rangemore"] },
  { name: "Southern Suburbs", fee: null, areas: ["Barham Green", "Beacon Hill", "Bellevue", "Bradfield", "Burnside", "Douglasdale", "Eloana", "Famona", "Fortunes Gate", "Four Winds", "Greenhill", "Hillcrest", "Hillside", "Hillside South", "Ilanda", "Intini", "Lakeside", "Lochview", "Malindela", "Manningdale", "Marlands", "Matsheumhlope", "Montrose", "Morningside", "Munda", "Newton", "Newton West", "Riverside", "Selborne Park", "Southdale", "Southwold", "Sunninghill", "The Jungle", "Waterford", "West Somerton", "Willsgrove"] },
  { name: "Northern & Eastern Suburbs", fee: null, areas: ["Ascot", "Cement", "Emhlangeni", "Fagadola", "Glencoe", "Glengarry", "Glenville", "Granite Park", "Harrisvale", "Helenvale", "Highmount", "Hume Park", "Jacaranda", "Kenilworth", "Khumalo", "Khumalo North", "Kilallo", "Killarney", "Kingsdale", "Lobenvale", "Mahatshula", "Mahatshula North", "Montgomery", "Newmansford", "North End", "North Lynne", "North Trenance", "Northlea", "Northvale", "Ntaba Moyo", "Orange Grove", "Paddonhurst", "Parklands", "Parkview", "Queens Park", "Queens Park East", "Queens Park West", "Queensdale", "Richmond", "Romney Park", "Sauerstown", "Suburbs", "Sunnyside", "Tegela", "Trenance", "Umguza Estate", "Waterlea", "Westgate", "Windsor Park", "Woodlands", "Woodville", "Woodville Park"] },
]);
