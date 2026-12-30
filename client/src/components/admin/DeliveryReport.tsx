import { useState } from "react";
import type { Order } from "@shared/schema";
import { money } from "./api";
import { parseItems } from "./OrdersManager";
import { addDays, dayOf, driverOf, finishedAt, groupBy, isDelivery, isDone, isPaid, niceDay, orderKg, timeOf, totals } from "./deliveries";

const field = "border border-gray-300 rounded-md px-3 py-2 text-sm bg-white";
const itemsOf = (o: Order) => parseItems(o).map((i) => `${i.qty} × ${i.name}`).join(", ");

// Customers type their own names and addresses, so stop a spreadsheet reading them as formulas.
const cell = (v: string | number) => {
  const s = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return `"${s.replace(/"/g, '""')}"`;
};

function Summary({ title, first, groups }: { title: string; first: string; groups: Array<[string, Order[]]> }) {
  return (
    <section className="overflow-x-auto">
      <h3 className="text-lg font-semibold mb-2">{title}</h3>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-gray-600 border-b">
          <th className="py-2 pr-3">{first}</th>{["Deliveries", "Gas", "Value", "Unpaid"].map((h) => <th key={h} className="py-2 pl-3 text-right">{h}</th>)}
        </tr></thead>
        <tbody>
          {groups.map(([name, rows]) => {
            const t = totals(rows);
            return (
              <tr key={name} className="border-b">
                <td className="py-2 pr-3 whitespace-nowrap font-medium">{name}</td>
                <td className="py-2 pl-3 text-right">{t.count}</td>
                <td className="py-2 pl-3 text-right whitespace-nowrap">{t.kg} kg</td>
                <td className="py-2 pl-3 text-right">{money(t.value)}</td>
                <td className={`py-2 pl-3 text-right ${t.unpaid ? "text-red-700 font-semibold" : ""}`}>{money(t.unpaid)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function DeliveryReport({ orders, drivers }: { orders: Order[]; drivers: string[] }) {
  const today = dayOf(new Date());
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [driver, setDriver] = useState("");

  const delivered = orders.filter((o) => isDone(o) && isDelivery(o));
  const names = Array.from(new Set([...drivers, ...delivered.map(driverOf)]));
  const rows = delivered
    .filter((o) => dayOf(finishedAt(o)) >= from && dayOf(finishedAt(o)) <= to && (!driver || driverOf(o) === driver))
    .sort((a, b) => new Date(finishedAt(b)).getTime() - new Date(finishedAt(a)).getTime());
  const t = totals(rows);
  const presets: Array<[string, string, string]> = [
    ["Today", today, today],
    ["Yesterday", addDays(today, -1), addDays(today, -1)],
    ["Last 7 days", addDays(today, -6), today],
    ["This month", `${today.slice(0, 8)}01`, today],
  ];

  const download = () => {
    const head = ["Date", "Time", "Driver", "Order", "Customer", "Phone", "Suburb", "Address", "Items", "Gas (kg)", "Total (USD)", "Payment"];
    const lines = rows.map((o) => [
      dayOf(finishedAt(o)), timeOf(finishedAt(o)), driverOf(o), o.id, o.customerName, o.customerPhone || o.phoneNumber || "", o.deliveryArea || "",
      o.deliveryAddress || "", itemsOf(o), orderKg(o), (o.total / 100).toFixed(2), isPaid(o) ? "Paid" : "Unpaid",
    ]);
    const csv = "\uFEFF" + [head, ...lines].map((l) => l.map(cell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `db-gas-deliveries-${from}${to === from ? "" : `-to-${to}`}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        {presets.map(([label, f, u]) => (
          <button key={label} type="button" onClick={() => { setFrom(f); setTo(u); }} aria-pressed={from === f && to === u}
            className={`px-3 py-2 rounded-md text-sm border ${from === f && to === u ? "bg-primary text-white border-primary" : "border-gray-300"}`}>{label}</button>
        ))}
        <label className="text-xs text-gray-600">From<input type="date" className={`${field} block`} value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
        <label className="text-xs text-gray-600">To<input type="date" className={`${field} block`} value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
        <label className="text-xs text-gray-600">Driver
          <select className={`${field} block`} value={driver} onChange={(e) => setDriver(e.target.value)}>
            <option value="">All drivers</option>
            {names.map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
        <button type="button" onClick={download} disabled={!rows.length} className="px-3 py-2 rounded-md text-sm bg-green-700 text-white disabled:opacity-50">Download for Excel</button>
      </div>

      {!rows.length ? (
        <p className="border rounded-lg p-8 text-center text-gray-600">No deliveries for these dates.</p>
      ) : (
        <>
          <p className="text-lg"><strong>{t.count}</strong> {t.count === 1 ? "delivery" : "deliveries"}, <strong>{t.kg} kg</strong> of gas, worth <strong>{money(t.value)}</strong>{t.unpaid > 0 && <span className="text-red-700"> ({money(t.unpaid)} unpaid)</span>}</p>
          <div className="grid lg:grid-cols-2 gap-8">
            <Summary title="Per day" first="Day" groups={groupBy(rows, (o) => niceDay(dayOf(finishedAt(o))))} />
            <Summary title="Per driver" first="Driver" groups={groupBy(rows, driverOf)} />
          </div>
          <section className="overflow-x-auto">
            <h3 className="text-lg font-semibold mb-2">Who delivered where</h3>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-gray-600 border-b">{["Delivered", "Driver", "Where", "Customer", "Items", "Total"].map((h) => <th key={h} className="py-2 pr-4">{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id} className="border-b align-top">
                    <td className="py-2 pr-4 whitespace-nowrap">{niceDay(dayOf(finishedAt(o)))}<br />{timeOf(finishedAt(o))}</td>
                    <td className="py-2 pr-4 font-medium">{driverOf(o)}</td>
                    <td className="py-2 pr-4">{o.deliveryAddress}</td>
                    <td className="py-2 pr-4">{o.customerName}<br /><span className="text-gray-600">Order #{o.id}</span></td>
                    <td className="py-2 pr-4">{itemsOf(o)}</td>
                    <td className="py-2 pr-4 whitespace-nowrap">{money(o.total)}<br /><span className={isPaid(o) ? "text-green-700" : "text-red-700"}>{isPaid(o) ? "paid" : "unpaid"}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
