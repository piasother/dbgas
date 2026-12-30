import { useState } from 'react';
import { Layout } from '@/components/Layout';
import { PageHeader } from '@/components/PageHeader';
import { feeLabel } from '@/components/SuburbPicker';
import { useDeliverySettings } from '@/hooks/useDelivery';
import { COLLECT_NOTE, whatsappOrderUrl } from '@/hooks/useShopStatus';

export function DeliveryAreas() {
  const { zones, freeFromKg } = useDeliverySettings();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = zones
    .map((z) => ({ ...z, areas: z.areas.filter((a) => a.toLowerCase().includes(q)) }))
    .filter((z) => z.areas.length);

  return (
    <Layout>
      <PageHeader title="Delivery Areas" description="These are the Bulawayo suburbs we deliver to for now. More areas are coming." />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2 space-y-6 order-2 lg:order-1">
          {shown.map((z) => (
            <section key={z.name} className="border border-gray-200 rounded-xl p-6 bg-white">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                <h2 className="text-lg font-semibold text-primary">{z.name}</h2>
                <span className="text-sm font-semibold text-orange-700">{feeLabel(z, freeFromKg)}</span>
              </div>
              <ul className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-2 text-sm text-gray-700">
                {z.areas.map((a) => <li key={a}>{a}</li>)}
              </ul>
            </section>
          ))}
          {!shown.length && (
            <p className="text-gray-700">
              We don't deliver there yet. You can collect from Donnington, or{' '}
              <a className="underline font-semibold" href={whatsappOrderUrl(`delivery to ${query.trim()}`)} target="_blank" rel="noopener noreferrer">ask us on WhatsApp</a>.
            </p>
          )}
        </div>
        <aside className="order-1 lg:order-2 border border-gray-200 rounded-xl p-6 bg-white space-y-4 lg:sticky lg:top-24">
          <label className="block">
            <span className="block font-semibold mb-2">Find your suburb</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Type your suburb name" className="w-full p-3 border border-gray-300 rounded-md" />
          </label>
          {freeFromKg !== null && <p className="text-sm font-semibold">Free delivery when you order {freeFromKg}kg of gas or more.</p>}
          <p className="text-sm text-gray-600">Delivery is included in the price of a 48kg cylinder swap.</p>
          <p className="text-sm text-gray-600">{COLLECT_NOTE}</p>
          <a href="/#shop" className="btn-primary w-full px-4 py-2.5 rounded-lg font-semibold inline-flex items-center justify-center">Order gas</a>
        </aside>
      </div>
    </Layout>
  );
}
