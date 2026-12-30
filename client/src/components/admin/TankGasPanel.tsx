import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GAS_ENTRIES, type GasEntryType, type TankGasReport } from "@shared/shop";
import { useToast } from "@/hooks/use-toast";
import { adminFetch } from "./api";
import { dayOf, niceDay, niceTime } from "./deliveries";

const KEY = "/api/admin/tank-gas";
const field = "border border-gray-300 rounded-md px-3 py-2 text-sm bg-white block w-full";
const btn = "px-4 py-2 rounded-md text-sm bg-primary text-white disabled:opacity-50";
const kg = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} kg`;

export function TankGasPanel({ isAdmin }: { isAdmin: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data } = useQuery<TankGasReport>({ queryKey: [KEY], refetchInterval: 60_000, refetchOnMount: "always" });
  const today = dayOf(new Date());
  const [type, setType] = useState<GasEntryType>("site_sale");
  const [day, setDay] = useState(today);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [reserve, setReserve] = useState("");
  const [busy, setBusy] = useState(false);
  if (!data) return <p className="mb-8">Loading tank balance…</p>;

  const entryType: GasEntryType = data.on || !isAdmin ? type : "count";
  const send = async (method: string, path: string, body: unknown, done: string) => {
    setBusy(true);
    try {
      qc.setQueryData([KEY], await adminFetch<TankGasReport>(method, `${KEY}${path}`, body));
      ["/api/products", "/api/admin/stock-status"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast({ title: "Saved", description: done });
      return true;
    } catch (err: any) {
      toast({ title: "Could not save", description: err.message, variant: "destructive" });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(amount);
    if (entryType === "count" && data.on && !window.confirm(`Start the balance again from ${kg(n)}?`)) return;
    if (await send("POST", "/entries", { day: entryType === "count" ? today : day, type: entryType, kg: n, note }, `${GAS_ENTRIES[entryType].label}: ${kg(n)}`)) {
      setAmount("");
      setNote("");
      setType("site_sale");
    }
  };
  const noSiteSales = data.on && !data.days.some((d) => d.day === today && d.site > 0);
  const stopped = data.on && data.available <= 0;

  return (
    <section className="space-y-6 mb-10">
      <h3 className="text-xl font-semibold">Donnington bulk tank</h3>
      {data.on ? (
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="rounded-lg border border-primary p-5">
            <p className="font-semibold">Gas in the tank</p>
            <p className="text-4xl font-bold text-primary my-1">{kg(data.balance)}</p>
            <p className="text-sm text-gray-700">Last reading {niceTime(data.countedOn)}.{data.waiting > 0 && ` ${kg(data.waiting)} for online orders still to be filled is already taken off.`}</p>
          </div>
          <div className={`rounded-lg border p-5 ${stopped ? "border-red-600 bg-red-50" : ""}`}>
            <p className="font-semibold">Can still be sold online</p>
            <p className={`text-4xl font-bold my-1 ${stopped ? "text-red-800" : "text-green-800"}`}>{kg(data.available)}</p>
            <p className="text-sm text-gray-700">{stopped ? "Online refills are showing as out of stock." : `Online refills stop when the tank gets down to ${kg(data.reserve)}.`}</p>
            {isAdmin && (
              <form className="flex items-center gap-2 mt-3" onSubmit={async (e) => { e.preventDefault(); if (await send("PUT", "/reserve", { kg: Number(reserve) }, `Online refills stop at ${kg(Number(reserve))}`)) setReserve(""); }}>
                <input type="number" min="0" step="1" required value={reserve} onChange={(e) => setReserve(e.target.value)} placeholder={`${data.reserve}`} aria-label="Stop online refills at this many kg" className={`${field} !w-28`} />
                <button disabled={busy} className="text-sm underline">Change stop level</button>
              </form>
            )}
          </div>
        </div>
      ) : (
        <p className="rounded-lg border border-amber-500 bg-amber-50 p-4 text-sm">{isAdmin ? "Enter a tank reading to start. " : "An admin needs to enter the first tank reading. "}Until then, each refill keeps using its own stock count.</p>
      )}

      {(data.on || isAdmin) && (
        <form onSubmit={submit} className="rounded-lg border p-5">
          <h4 className="font-semibold">{data.on ? "Record gas in or out" : "First tank reading"}</h4>
          <p className="text-sm text-gray-600 mb-3">{data.on ? "Enter site sales at least once a day. Leave out online orders, because they come off by themselves." : "Enter the kg in the bulk tank now. Leave out gas already in cylinders."}</p>
          {noSiteSales && <p className="text-sm font-medium text-amber-800 mb-3">No site sales entered yet for today.</p>}
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            {data.on && (
              <label className="text-sm">What happened
                <select className={field} value={type} onChange={(e) => setType(e.target.value as GasEntryType)}>
                  {(Object.keys(GAS_ENTRIES) as GasEntryType[]).filter((t) => t !== "count" || isAdmin).map((t) => <option key={t} value={t}>{GAS_ENTRIES[t].label}</option>)}
                </select>
              </label>
            )}
            {entryType !== "count" && <label className="text-sm">Date<input type="date" required max={today} className={field} value={day} onChange={(e) => setDay(e.target.value)} /></label>}
            <label className="text-sm">Kg<input type="number" required min="0" step="0.01" className={field} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
            <label className="text-sm">Note (optional)<input className={field} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></label>
            <button disabled={busy} className={btn}>Save</button>
          </div>
        </form>
      )}

      {data.days.length > 0 && (
        <div className="overflow-x-auto">
          <h4 className="font-semibold mb-2">Gas out per day</h4>
          <table className="w-full text-sm">
            <thead><tr className="border-b text-gray-600"><th className="text-left py-2">Day</th>{["Site sales", "Online orders", "Total sold", "Other gas out", "Loads in"].map((h) => <th key={h} className="text-right py-2 pl-4">{h}</th>)}</tr></thead>
            <tbody>
              {data.days.map((d) => (
                <tr key={d.day} className="border-b">
                  <td className="py-2 whitespace-nowrap">{niceDay(d.day)}</td>
                  {[d.site, d.online, d.site + d.online, d.other, d.load].map((n, i) => <td key={i} className={`py-2 pl-4 text-right whitespace-nowrap ${i === 2 ? "font-semibold" : ""}`}>{n ? kg(n) : "–"}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data.entries.length > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold">Entries</summary>
          <div className="overflow-x-auto"><table className="w-full text-sm mt-2">
            <tbody>
              {data.entries.map((e) => (
                <tr key={e.id} className="border-b">
                  <td className="py-2 pr-4 whitespace-nowrap">{niceDay(e.day)}</td>
                  <td className="py-2 pr-4">{GAS_ENTRIES[e.type].label}{e.note && <span className="text-gray-600"> ({e.note})</span>}{!e.counted && <span className="block text-xs text-gray-600">Before the last reading, so not in the balance</span>}</td>
                  <td className="py-2 pr-4 text-right whitespace-nowrap">{kg(e.kg)}</td>
                  <td className="py-2 pr-4 text-gray-600">{e.by}</td>
                  <td className="py-2 text-right">{isAdmin && <button type="button" disabled={busy} className="underline text-red-700" onClick={() => window.confirm(`Delete this entry of ${kg(e.kg)}?`) && send("DELETE", `/entries/${e.id}`, undefined, "Entry deleted")}>Delete</button>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </details>
      )}
    </section>
  );
}
