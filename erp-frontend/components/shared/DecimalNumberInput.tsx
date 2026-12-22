'use client';

import React, { useState, useEffect, useRef } from 'react';

interface DecimalNumberInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  value: number | string | null | undefined;
  onChangeValue: (val: number) => void;
  min?: number;
  max?: number;
  emptyWhenZero?: boolean;
}

/**
 * Controlled decimal ("pointer") number input that preserves intermediate strings
 * like "0", "0.", ".5", and "12.0" while typing, without Chrome step errors or
 * React float-parsing cursor jumps.
 */
export default function DecimalNumberInput({
  value,
  onChangeValue,
  min = 0,
  max,
  emptyWhenZero = true,
  onFocus,
  onBlur,
  ...rest
}: DecimalNumberInputProps) {
  const numVal = value === '' || value === null || value === undefined ? 0 : Number(value) || 0;
  const formatPropVal = (n: number) => (emptyWhenZero && n === 0 ? '' : String(n));

  const [raw, setRaw] = useState<string>(() => formatPropVal(numVal));
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) {
      setRaw(formatPropVal(numVal));
      return;
    }
    const rawNum = raw === '' || raw === '.' ? 0 : parseFloat(raw);
    if (isNaN(rawNum) || Math.abs(rawNum - numVal) > 1e-9) {
      setRaw(formatPropVal(numVal));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [numVal, emptyWhenZero]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const str = e.target.value;
    // Allow empty string or valid positive decimal characters ("0", "0.", ".25", "12.05")
    if (str !== '' && !/^\d*\.?\d*$/.test(str)) {
      return;
    }
    setRaw(str);
    if (str === '' || str === '.') {
      onChangeValue(min > 0 ? min : 0);
      return;
    }
    const parsed = parseFloat(str);
    if (!isNaN(parsed)) {
      let clamped = parsed;
      if (min !== undefined && clamped < min) clamped = min;
      if (max !== undefined && clamped > max) clamped = max;
      if (clamped !== parsed) {
        setRaw(String(clamped));
      }
      onChangeValue(clamped);
    }
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      value={raw}
      onFocus={(e) => {
        focusedRef.current = true;
        onFocus?.(e);
      }}
      onBlur={(e) => {
        focusedRef.current = false;
        setRaw(formatPropVal(numVal));
        onBlur?.(e);
      }}
      onChange={handleChange}
    />
  );
}
