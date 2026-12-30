import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Product } from "@shared/schema";
import { PRICE_TIERS, TIER_LABELS, priceFor, type DeliverySettings, type PriceTier, type ShopPrices } from "@shared/shop";
import { useToast } from "@/hooks/use-toast";
import { adminFetch, money } from "./api";

const input = "p-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary/40";
const HELP: Record<PriceTier, string> = {
  retail: "Refills under 48kg",
  wholesale: "48kg refills collected at Donnington",
  corporate: "48kg swaps, delivery included",
};

function Prices({ products }: { products: Product[] }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data } = useQuery<{ prices: ShopPrices }>({ queryKey: ["/api/shop-status"] });
  const [draft, setDraft] = useState<Record<PriceTier, string> | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data?.prices) setDraft(Object.fromEntries(PRICE_TIERS.map((t) => [t, (data.prices[t] / 100).toFixed(2)])) as Record<PriceTier, string>);
  }, [data?.prices]);
  if (!draft) return <p>Loading prices…</p>;

  const linked = products.filter((p) => p.priceTier && p.weightKg);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminFetch("PUT", "/api/admin/prices", draft);
      await Promise.all(["/api/shop-status", "/api/products", "/api/admin/products"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast({ title: "Prices updated", description: `${linked.length} products now use the new prices.` });
    } catch (err: any) {
      toast({ title: "Could not save prices", description: err.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save}>
      <h2 className="text-2xl font-bold mb-1">Gas prices per kg</h2>
      <p className="text-sm text-gray-600 mb-4">Change a price here and every cylinder linked to it changes too.</p>
      <div className="grid sm:grid-cols-3 gap-4 mb-6">
        {PRICE_TIERS.map((t) => (
          <label key={t} className="block border rounded-lg p-4">
            <span className="block font-semibold">{TIER_LABELS[t]}</span>
            <span className="block text-xs text-gray-600 mb-2">{HELP[t]}</span>
            <span className="flex items-center gap-2">
              $<input className={`${input} w-28`} type="number" step="0.01" min="0.1" max="20" required value={draft[t]} onChange={(e) => setDraft({ ...draft, [t]: e.target.value })} /> per kg
            </span>
          </label>
        ))}
      </div>
      <table className="w-full max-w-2xl text-sm mb-4">
        <thead><tr className="text-left text-gray-600 border-b"><th className="py-2">Product</th><th>Price used</th><th className="text-right">Now</th><th className="text-right">After saving</th></tr></thead>
        <tbody>
          {linked.map((p) => (
            <tr key={p.id} className="border-b">
              <td className="py-2">{p.name}</td>
              <td>{TIER_LABELS[p.priceTier as PriceTier]}</td>
              <td className="text-right">{money(p.price)}</td>
              <td className="text-right font-semibold">{money(priceFor(p.weightKg!, Math.round(Number(draft[p.priceTier as PriceTier]) * 100)))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="submit" disabled={busy} className="px-4 py-2 bg-primary text-white rounded-md disabled:opacity-60">{busy ? "Saving…" : "Save prices"}</button>
    </form>
  );
}

type ZoneDraft = { name: string; fee: string; areas: string; active: boolean };

function Zones() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data } = useQuery<DeliverySettings>({ queryKey: ["/api/admin/delivery-settings"] });
  const [freeFrom, setFreeFrom] = useState("");
  const [zones, setZones] = useState<ZoneDraft[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!data) return;
    setFreeFrom(data.freeFromKg === null ? "" : String(data.freeFromKg));
    setZones(data.zones.map((z) => ({ active: z.active !== false, name: z.name, fee: z.fee === null ? "" : (z.fee / 100).toFixed(2), areas: z.areas.join(", ") })));
  }, [data]);
  if (!zones) return <p>Loading delivery areas…</p>;
  const set = (i: number, patch: Partial<ZoneDraft>) => setZones(zones.map((z, n) => (n === i ? { ...z, ...patch } : z)));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminFetch("PUT", "/api/admin/delivery-settings", {
        freeFromKg: freeFrom.trim() === "" ? null : Number(freeFrom),
        zones: zones.map((z) => ({
        active: z.active,
        name: z.name,
        fee: z.fee.trim() === "" ? null : Math.round(Number(z.fee) * 100),
        areas: z.areas.split(/[,\n]/).map((a) => a.trim()).filter(Boolean),
        })),
      });
      await Promise.all(["/api/delivery-settings", "/api/admin/delivery-settings"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast({ title: "Delivery areas saved" });
    } catch (err: any) {
      toast({ title: "Could not save delivery areas", description: err.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save}>
      <h2 className="text-2xl font-bold mb-1">Delivery areas and fees</h2>
      <p className="text-sm text-gray-600 mb-4">
        The fee is added at checkout. Leave it empty and the customer is told you will confirm it. Enter 0 for free delivery. Separate suburbs with commas.
        Untick a zone to stop delivering there. Its suburbs stay saved, but customers can't see or choose them.
      </p>
      <label className="block border rounded-lg p-4 mb-4">
        <span className="block font-semibold">Free delivery from</span>
        <span className="block text-xs text-gray-600 mb-2">Counts the gas in refills and swaps. Leave empty to always charge the zone fee.</span>
        <span className="flex items-center gap-2"><input className={`${input} w-28`} type="number" min="1" step="1" value={freeFrom} placeholder="Off" onChange={(e) => setFreeFrom(e.target.value)} /> kg or more in one order</span>
      </label>
      <div className="space-y-4 mb-4">
        {zones.map((z, i) => (
          <div key={i} className={`border rounded-lg p-4 space-y-3 ${z.active ? "border-green-600" : "bg-gray-50"}`}>
            <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={z.active} onChange={(e) => set(i, { active: e.target.checked })} />{z.active ? "Delivering here" : "Not delivering here for now"}</label>
            <div className="flex flex-wrap gap-4 items-end">
              <label className="block"><span className="block text-sm font-medium">Zone name</span><input className={`${input} w-64`} required value={z.name} onChange={(e) => set(i, { name: e.target.value })} /></label>
              <label className="block"><span className="block text-sm font-medium">Delivery fee ($)</span><input className={`${input} w-32`} type="number" min="0" step="0.01" value={z.fee} placeholder="Not set" onChange={(e) => set(i, { fee: e.target.value })} /></label>
              <button type="button" className="text-red-700 text-sm hover:underline pb-2" onClick={() => setZones(zones.filter((_, n) => n !== i))}>Remove zone</button>
            </div>
            <label className="block"><span className="block text-sm font-medium">Suburbs</span><textarea className={`${input} w-full`} rows={3} required value={z.areas} onChange={(e) => set(i, { areas: e.target.value })} /></label>
          </div>
        ))}
      </div>
      <div className="flex gap-3">
        <button type="button" className="px-4 py-2 border border-gray-300 rounded-md" onClick={() => setZones([...zones, { name: "", fee: "", areas: "", active: true }])}>Add zone</button>
        <button type="submit" disabled={busy} className="px-4 py-2 bg-primary text-white rounded-md disabled:opacity-60">{busy ? "Saving…" : "Save delivery areas"}</button>
      </div>
    </form>
  );
}

function PaynowCheck() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      const r: any = await adminFetch("POST", "/api/admin/test-paynow", {});
      setResult({ ok: true, text: r.message });
    } catch (err: any) {
      setResult({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section>
      <h2 className="text-2xl font-bold mb-1">Paynow connection</h2>
      <p className="text-sm text-gray-600 mb-3">Checks that Paynow accepts the ID and key saved in cPanel. No money moves and no order is created.</p>
      <button type="button" onClick={run} disabled={busy} className="px-4 py-2 bg-primary text-white rounded-md disabled:opacity-60">{busy ? "Checking…" : "Check Paynow"}</button>
      {result && (
        <div role="status" className={`mt-3 text-sm rounded-md px-3 py-2 border ${result.ok ? "bg-green-50 border-green-200 text-green-800" : "bg-red-50 border-red-200 text-red-800"}`}>{result.text}</div>
      )}
    </section>
  );
}

export function PricesAndDelivery({ products }: { products: Product[] }) {
  return (
    <div className="space-y-12">
      <Prices products={products} />
      <Zones />
      <PaynowCheck />
    </div>
  );
}
