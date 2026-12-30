// Dates, weights and totals shared by the delivery board and the delivery report.
import type { Order } from "@shared/schema";
import { isCollection } from "@shared/shop";

// The business day is always Bulawayo's, wherever the person looking is.
const TZ = "Africa/Harare";
type When = string | Date | null | undefined;

/** YYYY-MM-DD in Bulawayo. */
export const dayOf = (d: When) => (d ? new Date(d).toLocaleDateString("en-CA", { timeZone: TZ }) : "");
export const timeOf = (d: When) => (d ? new Date(d).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }) : "");
export const niceDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" });
export const niceTime = (d: When) => (!d ? "" : dayOf(d) === dayOf(new Date()) ? timeOf(d) : `${niceDay(dayOf(d))}, ${timeOf(d)}`);
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export const isDone = (o: Order) => o.status === "delivered" || o.status === "completed";
export const finishedAt = (o: Order) => o.actualDelivery ?? o.updatedAt ?? o.createdAt;
export const isDelivery = (o: Order) => !isCollection(o.deliveryAddress);
export const isPaid = (o: Order) => o.paymentStatus === "paid";
export const NO_DRIVER = "Not recorded";
export const driverOf = (o: Order) => o.driverName || NO_DRIVER;

/** Gas in the order. Older orders did not save the weight, so it is read from the product name. */
export function orderKg(o: Order): number {
  try {
    return (JSON.parse(o.items || "[]") as any[]).reduce((t, i) => {
      const name = String(i.product?.name || i.name || "");
      if (!i.product?.priceTier && !/\b(refill|swap)\b/i.test(name)) return t;
      return t + Number(i.product?.weightKg || /(\d+)\s*kg/i.exec(name)?.[1] || 0) * (Number(i.quantity) || 1);
    }, 0);
  } catch {
    return 0;
  }
}

export function totals(rows: Order[]) {
  const value = rows.reduce((t, o) => t + o.total, 0);
  const paid = rows.filter(isPaid).reduce((t, o) => t + o.total, 0);
  return { count: rows.length, kg: rows.reduce((t, o) => t + orderKg(o), 0), value, paid, unpaid: value - paid };
}

export function groupBy(rows: Order[], key: (o: Order) => string): Array<[string, Order[]]> {
  const m = new Map<string, Order[]>();
  rows.forEach((o) => m.set(key(o), [...(m.get(key(o)) || []), o]));
  return Array.from(m.entries());
}
