import { useState, type FormEvent } from 'react';
import { Button } from './Button';
import { FormField, fieldInputClass } from './FormField';
import { InlineAlert } from './InlineAlert';
import type { MaterialUnit } from '../types/api';
import { formatInr } from '../utils/format';

// Compare decimal strings at inventory precision without floating-point rounding.
function thousandths(value: string) {
  if (!/^\d{1,15}(?:\.\d{1,3})?$/.test(value.trim())) return null;
  const [whole, fraction = ''] = value.trim().split('.');
  return BigInt(whole + fraction.padEnd(3, '0'));
}

export interface OfferTermsFormProps {
  unit: MaterialUnit;
  maxQuantity: string;
  disabled?: boolean;
  initialQuantity?: string;
  initialPrice?: string;
  submitLabel: string;
  isLoading?: boolean;
  error?: string | null;
  fieldErrors?: Record<string, string>;
  onSubmit: (values: { quantity: string; pricePerUnit: string }) => void | Promise<void>;
  onCancel?: () => void;
}

export function OfferTermsForm({
  unit,
  maxQuantity,
  disabled = false,
  initialQuantity = '',
  initialPrice = '',
  submitLabel,
  isLoading = false,
  error = null,
  fieldErrors = {},
  onSubmit,
  onCancel,
}: OfferTermsFormProps) {
  const [quantity, setQuantity] = useState(initialQuantity);
  const [pricePerUnit, setPricePerUnit] = useState(initialPrice);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});

  const limit = thousandths(maxQuantity);
  const amount = thousandths(quantity);
  const exceeds = limit === null || (amount !== null && amount > limit);
  const qtyNum = Number(quantity);
  const priceNum = Number(pricePerUnit);
  const estimatedTotal =
    quantity.trim() && pricePerUnit.trim() && Number.isFinite(qtyNum) && Number.isFinite(priceNum) && qtyNum > 0 && priceNum > 0
      ? qtyNum * priceNum
      : null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isLoading || disabled || exceeds) return;
    const errors: Record<string, string> = {};
    if (amount === null || amount <= 0n) {
      errors.quantity = 'Enter a positive quantity with up to three decimal places.';
    }
    if (!/^\d+(?:\.\d{1,2})?$/.test(pricePerUnit.trim()) || priceNum <= 0) {
      errors.pricePerUnit = 'Enter a positive price with up to two decimal places.';
    }
    setLocalErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    await onSubmit({
      quantity: quantity.trim(),
      pricePerUnit: pricePerUnit.trim(),
    });
  };

  const mergedErrors = { ...localErrors, ...fieldErrors };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <p className="text-sm text-secondary">Maximum quantity: {maxQuantity} {unit}</p>
      {exceeds && <InlineAlert tone="warning">Reduce the quantity to the current maximum.</InlineAlert>}
      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField
          id="offer-quantity"
          label={`Quantity (${unit})`}
          required
          error={mergedErrors.quantity}
        >
          <input
            id="offer-quantity"
            disabled={isLoading}
            type="text"
            inputMode="decimal"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            aria-invalid={Boolean(mergedErrors.quantity)}
            placeholder="e.g. 500"
            className={fieldInputClass}
          />
        </FormField>

        <FormField
          id="offer-price"
          label={`Price per ${unit} (INR)`}
          required
          error={mergedErrors.pricePerUnit}
        >
          <input
            id="offer-price"
            disabled={isLoading}
            type="text"
            inputMode="decimal"
            value={pricePerUnit}
            onChange={(e) => setPricePerUnit(e.target.value)}
            aria-invalid={Boolean(mergedErrors.pricePerUnit)}
            placeholder="e.g. 180.00"
            className={fieldInputClass}
          />
        </FormField>
      </div>

      {estimatedTotal !== null && (
        <p className="text-sm text-secondary">
          Estimated total:{' '}
          <strong className="font-semibold text-forest">{formatInr(estimatedTotal)}</strong>
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && (
          <Button variant="secondary" onClick={onCancel} disabled={isLoading}>
            Cancel
          </Button>
        )}
        <Button type="submit" isLoading={isLoading} disabled={disabled || exceeds}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
