import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Order } from "@shared/schema";
import { DEFAULT_DRIVERS } from "@shared/shop";
import { useToast } from "@/hooks/use-toast";
import { adminFetch, money } from "./api";
import { DeliveryReport } from "./DeliveryReport";
import { dayOf, driverOf, finishedAt, groupBy, isDelivery, isDone, isPaid, niceTime, totals } from "./deliveries";
import { parseItems, waLink } from "./OrdersManager";

/** Orders someone still has to hand over. Unpaid Paynow orders wait until Paynow confirms them. */
export const needsHandover = (o: Order) =>
  !["delivered", "completed", "cancelled"].includes(o.status) &&
  (o.status === "out_for_delivery" || !(o.paymentMethod === "paynow" && o.paymentStatus !== "paid"));

const plain = "px-3 py-2 border border-gray-300 rounded-md disabled:opacity-60";
const when = (d: string | Date | null | undefined) => (d ? new Date(d).getTime() : 0);

function Column({ title, colour, rows, empty, summary, children }: { title: string; colour: string; rows: Order[]; empty: string; summary?: string; children: (o: Order) => ReactNode }) {
  return (
    <section className="min-w-0">
      <h3 className={`flex justify-between rounded-lg px-4 py-3 mb-3 font-semibold ${colour}`}><span>{title}</span><span>{rows.length}</span></h3>
      {summary && <p className="text-sm text-gray-700 mb-3">{summary}</p>}
      {!rows.length && <p className="text-sm text-gray-600 border rounded-lg p-4">{empty}</p>}
      <div className="space-y-3">{rows.map(children)}</div>
    </section>
  );
}

function Drivers({ drivers }: { drivers: string[] }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const save = async (list: string[]) => {
    try {
      await adminFetch("PUT", "/api/admin/drivers", list);
      await qc.invalidateQueries({ queryKey: ["/api/admin/drivers"] });
      setName("");
    } catch (err: any) {
      toast({ title: "Could not save drivers", description: err.message, variant: "destructive" });
    }
  };
  return (
    <section className="border-t pt-6">
      <h3 className="text-lg font-semibold">Drivers</h3>
      <p className="text-sm text-gray-600 mb-3">Removing a driver keeps their past deliveries in the report.</p>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {drivers.map((d) => (
          <span key={d} className="border rounded-full px-3 py-1.5">{d}
            {drivers.length > 1 && <button type="button" aria-label={`Remove ${d}`} className="ml-2 text-red-700" onClick={() => window.confirm(`Remove ${d} from the driver list?`) && save(drivers.filter((x) => x !== d))}>✕</button>}
          </span>
        ))}
        <form className="flex gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); if (name.trim()) save([...drivers, name.trim()]); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New driver's name" aria-label="New driver's name" className="border border-gray-300 rounded-md px-3 py-2" />
          <button type="submit" className={plain}>Add driver</button>
        </form>
      </div>
    </section>
  );
}

export function DeliveryBoard({ isAdmin }: { isAdmin: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  // Checks for new orders every minute while this tab is open.
  const { data: orders = [] } = useQuery<Order[]>({ queryKey: ["/api/admin/orders"], refetchInterval: 60_000 });
  const { data: drivers = DEFAULT_DRIVERS } = useQuery<string[]>({ queryKey: ["/api/admin/drivers"] });
  const [view, setView] = useState<"board" | "report">("board");
  const [savingId, setSavingId] = useState<number | null>(null);
  const [picked, setPicked] = useState<Record<number, string>>({});

  const today = dayOf(new Date());
  const waiting = orders.filter(needsHandover).sort((a, b) => when(a.createdAt) - when(b.createdAt));
  const doneToday = orders.filter((o) => isDone(o) && dayOf(finishedAt(o)) === today).sort((a, b) => when(finishedAt(b)) - when(finishedAt(a)));
  const toDeliver = waiting.filter((o) => isDelivery(o) && o.status !== "out_for_delivery");
  const out = waiting.filter((o) => isDelivery(o) && o.status === "out_for_delivery");
  const delivered = doneToday.filter(isDelivery);
  const collect = waiting.filter((o) => !isDelivery(o));
  const collected = doneToday.filter((o) => !isDelivery(o));

  const update = async (o: Order, body: Record<string, unknown>, label: string) => {
    setSavingId(o.id);
    try {
      await adminFetch("PATCH", `/api/admin/orders/${o.id}/manage`, body);
      toast({ title: `Order #${o.id}`, description: label });
      await Promise.all(["/api/admin/orders", "/api/admin/products", "/api/admin/stock-status"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
    } catch (err: any) {
      toast({ title: "Could not update order", description: err.message, variant: "destructive" });
    } finally {
      setSavingId(null);
    }
  };

  const driverFor = (o: Order) => picked[o.id] ?? o.driverName ?? (drivers.length === 1 ? drivers[0] : "");

  const send = (o: Order) => {
    const driverName = driverFor(o);
    if (!driverName) return toast({ title: "Choose a driver first", variant: "destructive" });
    update(o, { status: "out_for_delivery", driverName }, `Out for delivery with ${driverName}`);
  };

  const finish = (o: Order) => {
    const driverName = isDelivery(o) ? driverFor(o) : undefined;
    if (driverName === "") return toast({ title: "Choose a driver first", variant: "destructive" });
    const done = isDelivery(o) ? "Delivered" : "Collected";
    if (isPaid(o)) return update(o, { status: "delivered", driverName }, done);
    if (window.confirm(`Have you received ${money(o.total)} for order #${o.id}? It will be marked ${done.toLowerCase()} and paid, and stock will be deducted.`)) {
      update(o, { status: "delivered", paymentStatus: "paid", driverName }, `${done} and paid`);
    }
  };

  const undo = (o: Order, status: string, to: string) => {
    if (window.confirm(`Move order #${o.id} back to ${to}?${isDone(o) && isPaid(o) ? " It stays marked as paid." : ""}`)) update(o, { status }, `Moved back to ${to}`);
  };

  const card = (o: Order, note: string, actions: ReactNode) => {
    const phone = o.customerPhone || o.phoneNumber;
    const wa = waLink(phone);
    return (
      <article key={o.id} className="border rounded-lg p-4 text-sm space-y-2 bg-white">
        <div className="flex justify-between gap-3">
          <span className="font-semibold">#{o.id} {o.customerName}</span>
          <span className="font-semibold whitespace-nowrap">{money(o.total)} <span className={isPaid(o) ? "text-green-700" : "text-red-700"}>{isPaid(o) ? "paid" : "unpaid"}</span></span>
        </div>
        <div>{parseItems(o).map((i) => `${i.qty} × ${i.name}`).join(", ")}</div>
        {isDelivery(o) && <div className="font-medium break-words">{o.deliveryAddress}</div>}
        {isDelivery(o) && !isDone(o) && o.deliveryFee === null && <div className="text-amber-800">Delivery fee still to be agreed with the customer</div>}
        <div className="flex flex-wrap gap-4 items-center">
          {phone && <a className="text-primary underline" href={`tel:${phone}`}>{phone}</a>}
          {wa && <a className="text-green-700 underline" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
        </div>
        <div className="text-gray-600">{note}</div>
        <div className="flex flex-wrap gap-2 pt-1 items-center">{actions}</div>
      </article>
    );
  };

  const driverPicker = (o: Order, saveNow: boolean) => {
    const value = saveNow ? o.driverName ?? "" : driverFor(o);
    const options = value && !drivers.includes(value) ? [value, ...drivers] : drivers;
    return (
      <label className="flex items-center gap-2 w-full">Driver
        <select className="border border-gray-300 rounded-md px-2 py-2 bg-white flex-1 min-w-0" value={value} disabled={savingId === o.id}
          onChange={(e) => (saveNow ? update(o, { driverName: e.target.value }, `Driver: ${e.target.value}`) : setPicked({ ...picked, [o.id]: e.target.value }))}>
          <option value="" disabled>Choose driver</option>
          {options.map((d) => <option key={d}>{d}</option>)}
        </select>
      </label>
    );
  };

  const doneButton = (o: Order) => (
    <button type="button" disabled={savingId === o.id} onClick={() => finish(o)} className="px-3 py-2 bg-green-700 text-white rounded-md disabled:opacity-60">Mark {isDelivery(o) ? "delivered" : "collected"}</button>
  );
  const undoButton = (o: Order, status: string, to: string) => (
    <button type="button" disabled={savingId === o.id} onClick={() => undo(o, status, to)} className="px-2 py-2 underline text-gray-700 disabled:opacity-60">Undo</button>
  );
  const t = totals(delivered);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">Deliveries</h2>
        <div className="flex rounded-md border border-gray-300 overflow-hidden text-sm">
          {([["board", "Today"], ["report", "Report"]] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`px-4 py-2 ${view === id ? "bg-primary text-white" : "bg-white"}`}>{label}</button>
          ))}
        </div>
      </div>

      {view === "report" ? <DeliveryReport orders={orders} drivers={drivers} /> : (
        <>
          <div className="grid lg:grid-cols-3 gap-6">
            <Column title="To deliver" colour="bg-amber-100 text-amber-900" rows={toDeliver} empty="Nothing waiting.">
              {(o) => card(o, `Ordered ${niceTime(o.createdAt)}`, <>
                {driverPicker(o, false)}
                <button type="button" disabled={savingId === o.id} onClick={() => send(o)} className="px-3 py-2 bg-purple-700 text-white rounded-md disabled:opacity-60">Send out</button>
                {doneButton(o)}
              </>)}
            </Column>
            <Column title="Out for delivery" colour="bg-purple-100 text-purple-900" rows={out} empty="No driver is out."
              summary={out.length ? groupBy(out, driverOf).map(([d, r]) => `${d}: ${r.length}`).join(" · ") : undefined}>
              {(o) => card(o, o.dispatchedAt ? `Left ${niceTime(o.dispatchedAt)}` : `Ordered ${niceTime(o.createdAt)}`, <>
                {driverPicker(o, true)}
                {doneButton(o)}
                {undoButton(o, "confirmed", "To deliver")}
              </>)}
            </Column>
            <Column title="Delivered today" colour="bg-green-100 text-green-900" rows={delivered} empty="No deliveries yet today."
              summary={t.count ? `${t.kg} kg · ${money(t.value)}${t.unpaid ? ` · ${money(t.unpaid)} unpaid` : ""}` : undefined}>
              {(o) => card(o, `Delivered ${niceTime(finishedAt(o))}`, <>
                {driverPicker(o, true)}
                {undoButton(o, "out_for_delivery", "Out for delivery")}
              </>)}
            </Column>
          </div>
          <div className="grid lg:grid-cols-3 gap-6 border-t pt-6">
            <Column title="To collect at Donnington" colour="bg-gray-100 text-gray-900" rows={collect} empty="Nothing waiting." summary={collected.length ? `${collected.length} collected today` : undefined}>
              {(o) => card(o, `Ordered ${niceTime(o.createdAt)}`, doneButton(o))}
            </Column>
          </div>
          {isAdmin && <Drivers drivers={drivers} />}
        </>
      )}
    </div>
  );
}
