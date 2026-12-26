'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';

export function isRequestAborted(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if (axios.isCancel(err)) return true;
  const anyErr = err as { name?: string; code?: string };
  return anyErr.name === 'CanceledError' || anyErr.name === 'AbortError' || anyErr.code === 'ERR_CANCELED';
}

/**
 * Debounces a rapidly changing value (default 350ms).
 * Immediately clears when reset to empty string so users see instant reset on clear.
 */
export function useDebouncedValue<T>(value: T, delayMs = 350): { debouncedValue: T; isDebouncing: boolean } {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);
  const [isDebouncing, setIsDebouncing] = useState(false);

  useEffect(() => {
    if (value === '' as unknown as T) {
      setDebouncedValue(value);
      setIsDebouncing(false);
      return;
    }
    if (Object.is(value, debouncedValue)) {
      setIsDebouncing(false);
      return;
    }
    setIsDebouncing(true);
    const timer = setTimeout(() => {
      setDebouncedValue(value);
      setIsDebouncing(false);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs, debouncedValue]);

  return { debouncedValue, isDebouncing };
}

/**
 * Manages AbortController cancellation and request-sequence ordering so
 * stale search responses never overwrite newer results.
 */
export function useAbortableRequest() {
  const controllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  const nextSignal = useCallback((): { signal: AbortSignal; requestId: number } => {
    if (controllerRef.current) {
      controllerRef.current.abort();
    }
    const ctrl = new AbortController();
    controllerRef.current = ctrl;
    requestSeqRef.current += 1;
    return { signal: ctrl.signal, requestId: requestSeqRef.current };
  }, []);

  const isLatest = useCallback((requestId: number): boolean => {
    return requestId === requestSeqRef.current;
  }, []);

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
    };
  }, []);

  return { nextSignal, isLatest };
}
