import type { DeliveryInput, DeliveryQuote } from '@shared/shop';
import { COLLECT_NOTE } from '@/hooks/useShopStatus';
import { useDeliverySettings } from '@/hooks/useDelivery';
import { SuburbPicker } from './SuburbPicker';

export const EMPTY_FULFILMENT: DeliveryInput = { method: 'collect', area: '', street: '' };

export function FulfilmentPicker({ value, onChange, quote }: { value: DeliveryInput; onChange: (f: DeliveryInput) => void; quote: DeliveryQuote }) {
  const settings = useDeliverySettings();
  const showError = quote.error && (value.area || quote.error.startsWith('The 48kg'));
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium mb-2">Collection or delivery</legend>
      <div className="grid grid-cols-2 gap-3">
        {(['collect', 'deliver'] as const).map((method) => (
          <label
            key={method}
            className={`p-3 border rounded-lg cursor-pointer flex items-center gap-2 ${
              value.method === method ? 'border-blue-500 bg-blue-50' : 'border-gray-200'
            }`}
          >
            <input type="radio" name="fulfilment" checked={value.method === method} onChange={() => onChange({ ...value, method })} />
            <span className="text-sm font-medium">{method === 'collect' ? 'Collect' : 'Deliver'}</span>
          </label>
        ))}
      </div>
      {value.method === 'deliver' && (
        <>
          <SuburbPicker settings={settings} value={value.area} onChange={(area) => onChange({ ...value, area })} />
          <label className="block">
            <span className="block text-sm font-medium mb-1">House number and street</span>
            <input
              value={value.street}
              onChange={(e) => onChange({ ...value, street: e.target.value })}
              className="w-full p-3 border border-gray-300 rounded-md"
              maxLength={300}
              autoComplete="address-line1"
            />
          </label>
        </>
      )}
      <p className={`text-sm ${showError ? 'text-red-700' : 'text-gray-600'}`}>
        {value.method === 'collect' ? COLLECT_NOTE : showError ? quote.error : quote.note}
      </p>
    </fieldset>
  );
}
