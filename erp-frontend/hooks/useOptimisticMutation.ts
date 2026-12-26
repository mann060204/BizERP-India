'use client';

import { useRef, useState, useCallback } from 'react';
import toast from 'react-hot-toast';

/**
 * Runs an async mutation with immediate optimistic state updates,
 * duplicate submission locking per key, and automatic rollback on failure.
 */
export function useOptimisticMutation() {
  const inFlightKeysRef = useRef<Set<string>>(new Set());
  const [pendingKeys, setPendingKeys] = useState<Set<string>>(new Set());

  const runOptimistic = useCallback(async <TState, TResult = void>({
    key,
    getSnapshot,
    applyOptimistic,
    rollback,
    request,
    onSuccess,
    successMessage,
    errorMessage = 'Operation failed. Changes have been reverted.',
  }: {
    key: string;
    getSnapshot: () => TState;
    applyOptimistic: () => void;
    rollback: (snapshot: TState) => void;
    request: () => Promise<TResult>;
    onSuccess?: (result: TResult) => void;
    successMessage?: string;
    errorMessage?: string;
  }): Promise<{ ok: boolean; result?: TResult }> => {
    if (inFlightKeysRef.current.has(key)) {
      return { ok: false };
    }
    inFlightKeysRef.current.add(key);
    setPendingKeys(new Set(inFlightKeysRef.current));

    const snapshot = getSnapshot();
    applyOptimistic();

    try {
      const result = await request();
      if (successMessage) toast.success(successMessage);
      onSuccess?.(result);
      return { ok: true, result };
    } catch (err: any) {
      rollback(snapshot);
      const serverMsg = err?.response?.data?.message || err?.message;
      toast.error(serverMsg || errorMessage);
      return { ok: false };
    } finally {
      inFlightKeysRef.current.delete(key);
      setPendingKeys(new Set(inFlightKeysRef.current));
    }
  }, []);

  const isPending = useCallback((key: string) => pendingKeys.has(key), [pendingKeys]);

  return { runOptimistic, isPending };
}
