// One balance for the Donnington bulk tank, shared by site sales and online orders.
//
//   balance = last tank reading + loads - site sales and other gas out - online refills
//
// Online refills are read from the orders themselves, so cancelling an order gives
// its gas back and nothing can be deducted twice. Everything else is a gas entry.
import type { Express } from "express";
import { desc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import { gasEntries, orders, users, type Order, type Product } from "@shared/schema";
import { DEFAULT_GAS_RESERVE, GAS_ENTRIES, isTankRefill, type GasDay, type GasEntryType, type TankGas, type TankGasReport } from "@shared/shop";
import { isAdmin, isStaff } from "./auth";
import { readJson, writeJson } from "./shop-settings";

const RESERVE_KEY = "gas_online_reserve_kg";
const PAYNOW_HOLD_MS = 30 * 60_000;
const TYPES = Object.keys(GAS_ENTRIES) as [GasEntryType, ...GasEntryType[]];
const dayOf = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: "Africa/Harare" });
const round = (n: number) => Math.round(n * 100) / 100;

const refillKg = (o: Order): number => {
  try {
    return (JSON.parse(o.items || "[]") as any[]).reduce((t, i) => {
      const p = i.product || {};
      const kg = isTankRefill(p) ? p.weightKg : /\brefill\b/i.test(p.name || "") ? Number(/(\d+)\s*kg/i.exec(p.name)?.[1] || 0) : 0;
      return t + kg * (Number(i.quantity) || 1);
    }, 0);
  } catch {
    return 0;
  }
};

const isFilled = (o: Order) => o.status === "delivered" || o.status === "completed";
const filledAt = (o: Order) => new Date(o.actualDelivery ?? o.updatedAt ?? o.createdAt);
// Someone who leaves the Paynow page without paying only holds gas for a short while.
const isAbandoned = (o: Order) =>
  o.paymentMethod === "paynow" && o.paymentStatus !== "paid" && !isFilled(o) && Date.now() - new Date(o.createdAt).getTime() > PAYNOW_HOLD_MS;

async function load() {
  const [entries, rows, saved] = await Promise.all([
    db.select({ e: gasEntries, by: users.email }).from(gasEntries).leftJoin(users, eq(users.id, gasEntries.createdBy)).orderBy(desc(gasEntries.id)),
    db.select().from(orders).where(ne(orders.status, "cancelled")),
    readJson<{ kg: number }>(RESERVE_KEY),
  ]);
  const live = rows.filter((o) => !isAbandoned(o));
  const reading = entries.find(({ e }) => e.type === "count")?.e;
  const reserve = saved?.kg ?? DEFAULT_GAS_RESERVE;
  // Gas that left before the reading is already missing from it.
  const counted = (e: typeof gasEntries.$inferSelect) => !!reading && e.id > reading.id && e.day >= reading.day;
  const moved = entries.reduce((t, { e }) => t + (counted(e) ? e.kg * GAS_ENTRIES[e.type as GasEntryType].sign : 0), 0);
  const online = live.reduce((t, o) => t + (!isFilled(o) || (reading && filledAt(o) > reading.createdAt) ? refillKg(o) : 0), 0);
  const balance = reading ? round(reading.kg + moved - online) : 0;
  const gas: TankGas = { on: !!reading, balance, reserve, available: reading ? Math.max(0, round(balance - reserve)) : 0 };
  return { gas, entries, live, reading, counted };
}

export const getTankGas = async (): Promise<TankGas> => (await load()).gas;

async function report(): Promise<TankGasReport> {
  const { gas, entries, live, reading, counted } = await load();
  const days = new Map<string, GasDay>();
  const day = (d: string) => days.get(d) ?? days.set(d, { day: d, site: 0, online: 0, other: 0, load: 0 }).get(d)!;
  for (const { e } of entries) {
    if (e.type === "count") continue;
    const k = e.type === "site_sale" ? "site" : e.type === "load" ? "load" : "other";
    day(e.day)[k] = round(day(e.day)[k] + e.kg);
  }
  for (const o of live) {
    const kg = isFilled(o) ? refillKg(o) : 0;
    if (kg) day(dayOf(filledAt(o))).online += kg;
  }
  return {
    ...gas,
    countedOn: reading ? reading.createdAt.toISOString() : null,
    waiting: live.filter((o) => !isFilled(o)).reduce((t, o) => t + refillKg(o), 0),
    entries: entries.slice(0, 30).map(({ e, by }) => ({ id: e.id, day: e.day, type: e.type as GasEntryType, kg: e.kg, note: e.note, by, counted: e.id === reading?.id || counted(e) })),
    days: Array.from(days.values()).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 31),
  };
}

/** What customers see: how many of each refill the remaining gas can fill. */
export async function withTankGas(list: Product[]): Promise<Product[]> {
  const gas = await getTankGas();
  if (!gas.on) return list;
  return list.map((p) => {
    if (!isTankRefill(p) || !p.inStock) return p; // a refill switched off in Admin stays off
    const n = Math.floor(gas.available / p.weightKg!);
    return { ...p, stockQuantity: n, inStock: n > 0 };
  });
}

const kg = z.number().max(50_000, "That is more than the tank holds");
const entryInput = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  type: z.enum(TYPES),
  kg: kg.min(0, "Enter the kg"),
  note: z.string().trim().max(200).optional(),
});

export function registerTankGas(app: Express) {
  app.get("/api/admin/tank-gas", isStaff, async (_req, res) => {
    res.set("Cache-Control", "no-cache").json(await report());
  });

  app.post("/api/admin/tank-gas/entries", isStaff, async (req: any, res) => {
    const parsed = entryInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0]?.message || "Please check the entry" });
    const e = parsed.data;
    const today = dayOf(new Date());
    if (e.day > today) return res.status(400).json({ error: "The date can't be in the future." });
    if (e.type === "count") {
      if (req.user.role !== "admin") return res.status(403).json({ error: "Only an admin can enter a tank reading." });
      if (e.day !== today) return res.status(400).json({ error: "Enter a tank reading on the day you take it." });
    } else if (e.kg <= 0) return res.status(400).json({ error: "Enter the kg" });
    await db.insert(gasEntries).values({ day: e.day, type: e.type, kg: round(e.kg), note: e.note || null, createdBy: req.user.claims.sub, createdAt: new Date() });
    res.status(201).json(await report());
  });

  app.delete("/api/admin/tank-gas/entries/:id", isAdmin, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Invalid entry" });
    await db.delete(gasEntries).where(eq(gasEntries.id, id));
    res.json(await report());
  });

  app.put("/api/admin/tank-gas/reserve", isAdmin, async (req: any, res) => {
    const parsed = kg.min(0).safeParse(req.body?.kg);
    if (!parsed.success) return res.status(400).json({ error: "Enter the kg to keep back, 0 or more." });
    await writeJson(db, RESERVE_KEY, { kg: parsed.data }, "Online refills stop at this many kg in the tank", req.user.claims.sub);
    res.json(await report());
  });
}
