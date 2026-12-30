import { useQuery } from '@tanstack/react-query';
import { Link } from 'wouter';
import type { Product } from '@shared/schema';
import { ProductCard } from './ProductCard';
import { availableFirst, formatUsd, isAvailable, isRefill, isSwap } from '@/lib/pricing';
import { useShopStatus, whatsappOrderUrl, ORDER_PHONE_TEL } from '@/hooks/useShopStatus';

export function Shop() {
  const { ordersOpen, prices } = useShopStatus();
  const { data: products, isLoading, error } = useQuery<Product[]>({
    queryKey: ['/api/products'],
  });

  if (isLoading) {
    return (
      <section id="shop" className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="section-title text-3xl md:text-4xl text-center mb-16">Shop Online</h2>
          <div className="grid lg:grid-cols-4 md:grid-cols-2 gap-8">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="animate-pulse">
                <div className="bg-gray-300 h-48 rounded-t-2xl"></div>
                <div className="p-6 bg-white rounded-b-2xl">
                  <div className="h-4 bg-gray-300 rounded mb-3"></div>
                  <div className="h-4 bg-gray-300 rounded mb-3"></div>
                  <div className="h-4 bg-gray-300 rounded w-2/3"></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section id="shop" className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="section-title text-3xl md:text-4xl text-center mb-16">Shop Online</h2>
          <div className="text-center text-red-600">
            <i className="fas fa-exclamation-triangle text-4xl mb-4"></i>
            <p className="text-lg">Failed to load products. Please try again later.</p>
          </div>
        </div>
      </section>
    );
  }

  const lpg = products?.filter((p) => p.category === 'lpg') || [];
  const groups = [
    { title: 'Refill your cylinder', text: 'You need your own cylinder. The price is for the gas only.', items: lpg.filter(isRefill) },
    { title: 'Swap an empty for a full one', text: 'Hand in your empty and get a full cylinder. Delivery is included in the suburbs we deliver to.', items: lpg.filter((p) => isSwap(p) && !isRefill(p)) },
    { title: 'Buy a cylinder', text: 'New cylinders to keep.', items: lpg.filter((p) => !isRefill(p) && !isSwap(p)) },
  ]
    .filter((g) => g.items.length)
    .map((g) => ({ ...g, items: availableFirst(g.items), available: g.items.some(isAvailable) }))
    .sort((a, b) => Number(b.available) - Number(a.available));

  return (
    <section id="shop" className="py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <h2 className="section-title text-3xl md:text-4xl text-center mb-12">Shop Online</h2>

        {!ordersOpen && (
          <div className="rounded-2xl border border-blue-200 bg-white p-5 mb-6 text-center">
            <p className="font-semibold text-blue-900">Order by phone or WhatsApp</p>
            <p className="text-gray-600 text-sm mt-1">
              LPG prices change daily, so we confirm today's price and delivery when you order.{' '}
              <a href={whatsappOrderUrl()} target="_blank" rel="noopener noreferrer" className="underline font-semibold">WhatsApp us</a>
              {' '}or call <a href={`tel:${ORDER_PHONE_TEL}`} className="underline font-semibold">+263 78 909 8155</a>.
            </p>
          </div>
        )}
        <div className="grid md:grid-cols-3 gap-4 mb-6">
          {[
            { label: 'Retail', text: 'Refills under 48kg', cents: prices?.retail },
            { label: 'Wholesale', text: 'From 48kg, collected at Donnington', cents: prices?.wholesale },
            { label: 'Corporate', text: '48kg swaps, delivery included', cents: prices?.corporate },
          ].map((t) => (
            <div key={t.label} className="rounded-2xl border border-blue-200 bg-blue-50 p-5 flex items-center justify-between gap-4">
              <div>
                <p className="font-semibold text-blue-900">{t.label}</p>
                <p className="text-gray-600 text-sm mt-1">{t.text}</p>
              </div>
              <p className="text-2xl font-bold text-blue-900 whitespace-nowrap">
                {ordersOpen && t.cents ? <>{formatUsd(t.cents)}<span className="text-base font-semibold text-gray-600">/kg</span></> : <span className="text-base">Call for price</span>}
              </p>
            </div>
          ))}
        </div>
        <p className="mb-12 text-center"><Link href="/delivery-areas" className="underline font-semibold text-primary">See the suburbs we deliver to</Link></p>

        {groups.map((g) => (
          <div key={g.title} className="mb-12">
            <h4 className="text-2xl font-semibold text-primary">{g.title}</h4>
            <p className="text-gray-600 mt-1 mb-6">{g.text}</p>
            <div className="grid lg:grid-cols-4 md:grid-cols-2 gap-8">
              {g.items.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
