// Per-kg prices and delivery areas, both editable in Admin -> Prices & Delivery.
import type { Express } from "express";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import { adminSettings, products } from "@shared/schema";
import {
  DEFAULT_DRIVERS, DEFAULT_FREE_FROM_KG, DEFAULT_PRICES, DEFAULT_ZONES, PRICE_TIERS, activeZones, withPhase1,
  type DeliverySettings, type DeliveryZone, type ShopPrices,
} from "@shared/shop";
import { isAdmin, isStaff } from "./auth";
import { cleanPaynowKeys, newPaymentReference, startPaynowPayment } from "./orders";

const PRICES_KEY = "shop_prices";
const ZONES_KEY = "delivery_zones";
const FREE_KEY = "delivery_free_from_kg";
const DRIVERS_KEY = "delivery_drivers";
const PHASE_1_KEY = "delivery_phase_1_applied";
type Tx = Pick<typeof db, "select" | "insert" | "update">;

export async function readJson<T>(key: string): Promise<T | null> {
  const [row] = await db.select().from(adminSettings).where(eq(adminSettings.settingKey, key));
  try {
    return row?.settingValue ? (JSON.parse(row.settingValue) as T) : null;
  } catch {
    return null;
  }
}

export async function writeJson(tx: Tx, key: string, value: unknown, description: string, userId?: string) {
  const settingValue = JSON.stringify(value);
  await tx
    .insert(adminSettings)
    .values({ settingKey: key, settingValue, settingType: "json", description, updatedBy: userId })
    .onConflictDoUpdate({ target: adminSettings.settingKey, set: { settingValue, updatedBy: userId, updatedAt: new Date() } });
}

export const getShopPrices = async (): Promise<ShopPrices> => (await readJson<ShopPrices>(PRICES_KEY)) ?? DEFAULT_PRICES;
export const getDrivers = async (): Promise<string[]> => (await readJson<string[]>(DRIVERS_KEY)) ?? DEFAULT_DRIVERS;
export async function getDeliverySettings(): Promise<DeliverySettings> {
  const free = await readJson<{ kg: number | null }>(FREE_KEY);
  return {
    zones: (await readJson<DeliveryZone[]>(ZONES_KEY)) ?? DEFAULT_ZONES,
    freeFromKg: free ? free.kg : DEFAULT_FREE_FROM_KG,
  };
}

/** Once only: deliver to the phase 1 suburbs and pause the rest. Later changes in Admin are kept. */
export async function applyPhase1Once() {
  if (await readJson(PHASE_1_KEY)) return;
  const saved = await readJson<DeliveryZone[]>(ZONES_KEY);
  await db.transaction(async (tx) => {
    if (saved) await writeJson(tx as unknown as Tx, ZONES_KEY, withPhase1(saved), "Delivery zones and fees");
    await writeJson(tx as unknown as Tx, PHASE_1_KEY, true, "Phase 1 delivery areas have been set");
  });
}

/** Set the price of every per-kg product from its weight and the current rates. */
export async function applyPrices(tx: Tx, prices: ShopPrices) {
  for (const tier of PRICE_TIERS) {
    await tx
      .update(products)
      .set({ price: sql`${products.weightKg} * ${prices[tier]}::int`, updatedAt: new Date() })
      .where(sql`${products.priceTier} = ${tier} and ${products.weightKg} > 0`);
  }
}

/** Runs before anything reads the products or orders tables. */
export async function migrateShop() {
  await db.execute(sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS weight_kg integer`);
  await db.execute(sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS price_tier text`);
  await db.execute(sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_area text`);
  await db.execute(sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_fee integer`);
  await db.execute(sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS driver_name text`);
  await db.execute(sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispatched_at timestamp`);
  await db.execute(sql`CREATE TABLE IF NOT EXISTS gas_entries (
    id serial PRIMARY KEY, day text NOT NULL, type text NOT NULL, kg double precision NOT NULL, note text,
    created_by varchar REFERENCES users(id), created_at timestamp NOT NULL DEFAULT now())`);
}

/** Once only: link the existing refills and swaps to the per-kg prices. */
export async function linkProductsToPricesOnce() {
  if (await readJson(PRICES_KEY)) return;
  const all = await db.select().from(products);
  if (!all.length) return;
  await db.transaction(async (tx) => {
    for (const p of all) {
      const kg = Number(/^(\d+)\s*kg\b/i.exec(p.name)?.[1] || 0);
      const tier = !kg ? null : /\bswap\b/i.test(p.name) ? "corporate" : /\brefill\b/i.test(p.name) ? (kg >= 48 ? "wholesale" : "retail") : null;
      if (!tier) continue;
      const set: Record<string, unknown> = { weightKg: kg, priceTier: tier };
      if (tier === "wholesale" && p.description.trim() === p.name) {
        set.description = "Wholesale price for the gas only. Bring your 48kg cylinder to Donnington and we fill it.";
      }
      await tx.update(products).set(set).where(eq(products.id, p.id));
    }
    await applyPrices(tx as unknown as Tx, DEFAULT_PRICES);
    await writeJson(tx as unknown as Tx, PRICES_KEY, DEFAULT_PRICES, "LPG prices in cents per kg");
  });
}

const rate = z.coerce.number().min(0.1, "Price per kg is too low").max(20, "Price per kg is too high");
const pricesInput = z.object({ retail: rate, wholesale: rate, corporate: rate }); // dollars per kg
const zonesInput = z
  .array(
    z.object({
      name: z.string().trim().min(2, "Each delivery zone needs a name").max(60),
      fee: z.number().int().min(0).max(100_000).nullable(),
      active: z.boolean().default(true),
      areas: z.array(z.string().trim().min(2).max(60)).min(1, "Each delivery zone needs at least one suburb").max(300),
    }),
  )
  .min(1)
  .max(20);
const deliveryInput = z.object({
  zones: zonesInput,
  freeFromKg: z.number().int("Use a whole number of kg").min(1, "Free delivery must start at 1kg or more").max(10_000).nullable(),
});

const driversInput = z.array(z.string().trim().min(2, "Enter the driver's name").max(60)).min(1, "Keep at least one driver").max(50);

export function registerShopSettings(app: Express) {
  app.get("/api/admin/drivers", isStaff, async (_req, res) => {
    res.set("Cache-Control", "no-cache").json(await getDrivers());
  });

  app.put("/api/admin/drivers", isAdmin, async (req: any, res) => {
    const parsed = driversInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0]?.message || "Please check the drivers" });
    if (new Set(parsed.data.map((d) => d.toLowerCase())).size !== parsed.data.length) return res.status(400).json({ error: "That driver is already on the list" });
    await writeJson(db, DRIVERS_KEY, parsed.data, "Delivery drivers", req.user.claims.sub);
    res.json(parsed.data);
  });

  // Customers only get the suburbs we deliver to now.
  app.get("/api/delivery-settings", async (_req, res) => {
    const s = await getDeliverySettings();
    res.set("Cache-Control", "no-cache").json({ ...s, zones: activeZones(s.zones) });
  });

  app.get("/api/admin/delivery-settings", isAdmin, async (_req, res) => {
    res.set("Cache-Control", "no-cache").json(await getDeliverySettings());
  });

  app.put("/api/admin/prices", isAdmin, async (req: any, res) => {
    const parsed = pricesInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0]?.message || "Please check the prices" });
    const prices = Object.fromEntries(PRICE_TIERS.map((t) => [t, Math.round(parsed.data[t] * 100)])) as ShopPrices;
    await db.transaction(async (tx) => {
      await writeJson(tx as unknown as Tx, PRICES_KEY, prices, "LPG prices in cents per kg", req.user.claims.sub);
      await applyPrices(tx as unknown as Tx, prices);
    });
    res.json(prices);
  });

  app.put("/api/admin/delivery-settings", isAdmin, async (req: any, res) => {
    const parsed = deliveryInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0]?.message || "Please check the delivery areas" });
    const seen = new Set<string>();
    for (const a of parsed.data.zones.flatMap((zone) => zone.areas)) {
      if (seen.has(a.toLowerCase())) return res.status(400).json({ error: `${a} is listed twice` });
      seen.add(a.toLowerCase());
    }
    await db.transaction(async (tx) => {
      await writeJson(tx as unknown as Tx, ZONES_KEY, parsed.data.zones, "Delivery zones and fees", req.user.claims.sub);
      await writeJson(tx as unknown as Tx, FREE_KEY, { kg: parsed.data.freeFromKg }, "Free delivery from this many kg", req.user.claims.sub);
    });
    res.json(parsed.data);
  });

  // Asks Paynow to accept a $1 request without paying it. No order is created.
  app.post("/api/admin/test-paynow", isAdmin, async (req: any, res) => {
    const { id, key, keyWasCleaned } = cleanPaynowKeys();
    if (!id || !key) return res.status(400).json({ error: "PAYNOW_INTEGRATION_ID or PAYNOW_INTEGRATION_KEY is missing in cPanel." });
    const facts = `The site is using Integration ID ${id} and a key of ${key.length} characters (Paynow keys normally have 36).`;
    const base = `${req.protocol}://${req.get("host")}`;
    const r = await startPaynowPayment({
      base, returnPath: "/admin", reference: newPaymentReference("TEST"), email: req.user.claims.email, title: "Connection check", cents: 100,
    });
    if (r.ok) return res.json({ message: `Paynow accepted the ID and key. ${facts}${keyWasCleaned ? " Extra spaces or quotes around the saved values were ignored." : ""}` });
    const reason = /invalid hash/i.test(r.error)
      ? "The key does not belong to this Integration ID. Copy both again from the same Paynow integration into cPanel, then restart the app."
      : `Paynow said: ${r.error}`;
    res.status(422).json({ error: `${reason} ${facts}` });
  });
}
