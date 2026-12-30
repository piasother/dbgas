import { COLLECT_ADDRESS, COLLECT_NOTE, DELIVERY_NOTE } from '@/hooks/useShopStatus';

export interface Fulfilment {
  method: 'collect' | 'deliver';
  address: string;
}

export const fulfilmentAddress = (f: Fulfilment) =>
  f.method === 'collect' ? COLLECT_ADDRESS : f.address.trim();

export function FulfilmentPicker({ value, onChange }: { value: Fulfilment; onChange: (f: Fulfilment) => void }) {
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
        <textarea
          aria-label="Delivery address"
          value={value.address}
          onChange={(e) => onChange({ ...value, address: e.target.value })}
          className="w-full p-3 border border-gray-300 rounded-md"
          rows={3}
          maxLength={500}
          placeholder="Street address and suburb"
          required
        />
      )}
      <p className="text-sm text-gray-600">{value.method === 'collect' ? COLLECT_NOTE : DELIVERY_NOTE}</p>
    </fieldset>
  );
}
