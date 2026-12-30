import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Order } from "@shared/schema";
import { isCollection } from "@shared/shop";
import { useToast } from "@/hooks/use-toast";
import { adminFetch, money } from "./api";
import { parseItems, waLink } from "./OrdersManager";

/** Orders someone still has to hand over. Unpaid Paynow orders wait until Paynow confirms them. */
export const needsHandover = (o: Order) =>
  !["delivered", "completed", "cancelled"].includes(o.status) && !(o.paymentMethod === "paynow" && o.paymentStatus !== "paid");

export function DeliveryBoard({ orders }: { orders: Order[] }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [savingId, setSavingId] = useState<number | null>(null);
  const waiting = orders.filter(needsHandover).sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const update = async (o: Order, body: Record<string, unknown>, label: string) => {
    setSavingId(o.id);
    try {
      await adminFetch("PATCH", `/api/admin/orders/${o.id}/manage`, body);
      toast({ title: `Order #${o.id}`, description: label });
      ["/api/admin/orders", "/api/admin/products", "/api/admin/stock-status"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    } catch (err: any) {
      toast({ title: "Could not update order", description: err.message, variant: "destructive" });
    } finally {
      setSavingId(null);
    }
  };

  const finish = (o: Order, collect: boolean) => {
    const done = collect ? "Collected" : "Delivered";
    if (o.paymentStatus === "paid") return update(o, { status: "delivered" }, done);
    if (window.confirm(`Have you received ${money(o.total)} for order #${o.id}? It will be marked ${done.toLowerCase()} and paid, and stock will be deducted.`)) {
      update(o, { status: "delivered", paymentStatus: "paid" }, `${done} and paid`);
    }
  };

  const list = (title: string, rows: Order[], collect: boolean) => (
    <section>
      <h3 className="text-lg font-semibold mb-3">{title} ({rows.length})</h3>
      {!rows.length && <p className="text-sm text-gray-600 border rounded-lg p-4">Nothing waiting.</p>}
      <div className="space-y-3">
        {rows.map((o) => {
          const phone = o.customerPhone || o.phoneNumber;
          const wa = waLink(phone);
          const paid = o.paymentStatus === "paid";
          return (
            <article key={o.id} className="border rounded-lg p-4 text-sm space-y-2">
              <div className="flex justify-between gap-3">
                <span className="font-semibold">#{o.id} {o.customerName}</span>
                <span className="font-semibold whitespace-nowrap">{money(o.total)} <span className={paid ? "text-green-700" : "text-red-700"}>{paid ? "paid" : "unpaid"}</span></span>
              </div>
              <div>{parseItems(o).map((i) => `${i.qty} × ${i.name}`).join(", ")}</div>
              {!collect && <div className="font-medium">{o.deliveryAddress}</div>}
              {!collect && o.deliveryFee === null && <div className="text-amber-800">Delivery fee still to be agreed with the customer</div>}
              <div className="flex flex-wrap gap-4 items-center">
                {phone && <a className="text-primary underline" href={`tel:${phone}`}>{phone}</a>}
                {wa && <a className="text-green-700 underline" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                <span className="text-gray-600">{new Date(o.createdAt).toLocaleString()}</span>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {!collect && o.status !== "out_for_delivery" && (
                  <button type="button" disabled={savingId === o.id} onClick={() => update(o, { status: "out_for_delivery" }, "Out for delivery")} className="px-3 py-2 border border-gray-300 rounded-md disabled:opacity-60">Out for delivery</button>
                )}
                {o.status === "out_for_delivery" && <span className="px-3 py-2 rounded-md bg-purple-100 text-purple-800">Out for delivery</span>}
                <button type="button" disabled={savingId === o.id} onClick={() => finish(o, collect)} className="px-3 py-2 bg-green-700 text-white rounded-md disabled:opacity-60">Mark {collect ? "collected" : "delivered"}</button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );

  return (
    <div>
      <h2 className="text-2xl font-bold mb-6">Orders pending delivery</h2>
      <div className="grid md:grid-cols-2 gap-8">
        {list("To deliver", waiting.filter((o) => !isCollection(o.deliveryAddress)), false)}
        {list("To collect at Donnington", waiting.filter((o) => isCollection(o.deliveryAddress)), true)}
      </div>
    </div>
  );
}
