import { useId, useState } from 'react';
import type { DeliverySettings, DeliveryZone } from '@shared/shop';
import { formatUsd } from '@/lib/pricing';
import { whatsappOrderUrl } from '@/hooks/useShopStatus';

export const feeLabel = (z: DeliveryZone, freeFromKg: number | null) =>
  z.fee === null ? 'Fee confirmed on order' : z.fee === 0 ? 'Free delivery' : `${formatUsd(z.fee)} delivery${freeFromKg ? `, free from ${freeFromKg}kg` : ''}`;

/** Type a few letters and pick a suburb. Only suburbs on the list can be chosen. */
export function SuburbPicker({ settings, value, onChange }: { settings: DeliverySettings; value: string; onChange: (area: string) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const q = query.trim().toLowerCase();
  const groups = settings.zones
    .map((z) => ({ zone: z, areas: z.areas.filter((a) => a.toLowerCase().includes(q)) }))
    .filter((g) => g.areas.length);
  const flat = groups.flatMap((g) => g.areas);

  const pick = (area: string) => {
    onChange(area);
    setQuery('');
    setOpen(false);
  };

  return (
    <div className="relative">
      <label htmlFor={id} className="block text-sm font-medium mb-1">Suburb</label>
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open && flat[active] ? `${id}-${active}` : undefined}
        autoComplete="off"
        className="w-full p-3 border border-gray-300 rounded-md bg-white"
        placeholder={value || 'Type or choose your suburb'}
        value={open ? query : value}
        onFocus={() => { setOpen(true); setActive(0); }}
        onClick={() => setOpen(true)}
        onBlur={() => { setOpen(false); setQuery(''); }}
        onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, flat.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
          else if (e.key === 'Enter' && open) { e.preventDefault(); if (flat[active]) pick(flat[active]); }
          else if (e.key === 'Escape') { setOpen(false); setQuery(''); }
        }}
      />
      <i className="fas fa-chevron-down absolute right-4 bottom-4 text-gray-400 text-xs pointer-events-none"></i>
      {open && (
        <div id={`${id}-list`} role="listbox" className="absolute z-20 mt-1 w-full max-h-64 overflow-y-auto bg-white border border-gray-200 rounded-md shadow-lg">
          {groups.map(({ zone, areas }) => (
            <div key={zone.name} role="group" aria-label={zone.name}>
              <div className="px-3 py-2 text-xs font-semibold text-gray-600 bg-slate-50 flex justify-between gap-3">
                <span>{zone.name}</span><span>{feeLabel(zone, settings.freeFromKg)}</span>
              </div>
              {areas.map((a) => {
                const i = flat.indexOf(a);
                return (
                  <div
                    key={a}
                    id={`${id}-${i}`}
                    role="option"
                    aria-selected={a === value}
                    ref={(el) => { if (el && i === active && q === '' && active > 0) el.scrollIntoView({ block: 'nearest' }); }}
                    onMouseDown={(e) => { e.preventDefault(); pick(a); (document.activeElement as HTMLElement)?.blur(); }}
                    className={`px-3 py-2.5 text-sm cursor-pointer hover:bg-blue-50 ${i === active ? 'bg-blue-50' : ''}`}
                  >
                    {a}
                  </div>
                );
              })}
            </div>
          ))}
          {!flat.length && (
            <p className="p-3 text-sm text-gray-600">
              We don't deliver there yet. You can collect from Donnington, or{' '}
              <a className="underline font-medium" href={whatsappOrderUrl(`delivery to ${query.trim()}`)} target="_blank" rel="noopener noreferrer" onMouseDown={(e) => e.preventDefault()}>
                ask us on WhatsApp
              </a>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
