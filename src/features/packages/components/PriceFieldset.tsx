import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { SUPPORTED_CURRENCIES, type SupportedCurrency } from "@/utils/currency";
import type { PriceInputs } from "../priceInputs";

interface PriceFieldsetProps {
  idPrefix: string;
  legend: string;
  help: string;
  values: PriceInputs;
  onChange: (currency: SupportedCurrency, value: string) => void;
}

export function PriceFieldset({ idPrefix, legend, help, values, onChange }: PriceFieldsetProps) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-slate-700">{legend}</legend>
      <p className="text-xs text-slate-500">{help}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {SUPPORTED_CURRENCIES.map((currency) => (
          <FormField key={currency} label={currency} htmlFor={`${idPrefix}-${currency}`}>
            <Input
              id={`${idPrefix}-${currency}`}
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={values[currency]}
              onChange={(event) => onChange(currency, event.target.value)}
            />
          </FormField>
        ))}
      </div>
    </fieldset>
  );
}
