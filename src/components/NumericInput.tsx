import { useState } from 'react';

interface NumericInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number;
  onChangeNumber: (value: number) => void;
  integer?: boolean;
}

export default function NumericInput({
  value,
  onChangeNumber,
  integer = false,
  placeholder = '0',
  inputMode,
  onFocus,
  onBlur,
  ...rest
}: NumericInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const displayValue = focused
    ? draft
    : value === 0 || isNaN(value)
      ? ''
      : String(value);

  return (
    <input
      {...rest}
      type="number"
      inputMode={inputMode ?? (integer ? 'numeric' : 'decimal')}
      value={displayValue}
      placeholder={placeholder}
      onFocus={(e) => {
        setFocused(true);
        setDraft(value === 0 || isNaN(value) ? '' : String(value));
        onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw.trim() === '') {
          onChangeNumber(0);
          return;
        }
        const parsed = Number(raw.replace(',', '.'));
        if (isNaN(parsed) || parsed < 0) {
          onChangeNumber(0);
          return;
        }
        onChangeNumber(integer ? Math.trunc(parsed) : parsed);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
    />
  );
}
