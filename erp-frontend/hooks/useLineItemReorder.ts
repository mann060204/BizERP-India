'use client';

import { useState, useCallback, type Dispatch, type SetStateAction, type DragEvent } from 'react';

export function reorderArrayItem<T>(list: T[], fromIdx: number, toIdx: number): T[] {
  if (
    fromIdx === toIdx ||
    fromIdx < 0 ||
    toIdx < 0 ||
    fromIdx >= list.length ||
    toIdx >= list.length
  ) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function adjustEditingIndexAfterReorder(
  editingIdx: number | null | undefined,
  fromIdx: number,
  toIdx: number,
): number | null {
  if (editingIdx === null || editingIdx === undefined) return null;
  if (fromIdx === editingIdx) return toIdx;
  if (fromIdx < editingIdx && toIdx >= editingIdx) return editingIdx - 1;
  if (fromIdx > editingIdx && toIdx <= editingIdx) return editingIdx + 1;
  return editingIdx;
}

interface UseLineItemReorderOptions<T> {
  setLineItems: Dispatch<SetStateAction<T[]>>;
  setEditingItemIdx?: Dispatch<SetStateAction<number | null>>;
}

export function useLineItemReorder<T>({
  setLineItems,
  setEditingItemIdx,
}: UseLineItemReorderOptions<T>) {
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const clearDragState = useCallback(() => {
    setDraggedIdx(null);
    setDragOverIdx(null);
  }, []);

  const moveItem = useCallback(
    (fromIdx: number, toIdx: number) => {
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
      setLineItems((prev) => reorderArrayItem(prev, fromIdx, toIdx));
      if (setEditingItemIdx) {
        setEditingItemIdx((prevIdx) => adjustEditingIndexAfterReorder(prevIdx, fromIdx, toIdx));
      }
    },
    [setLineItems, setEditingItemIdx],
  );

  const getDragRowProps = useCallback(
    (idx: number) => ({
      draggable: true,
      onDragStart: (e: DragEvent<HTMLElement>) => {
        setDraggedIdx(idx);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(idx));
      },
      onDragOver: (e: DragEvent<HTMLElement>) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setDragOverIdx((prev) => (prev === idx ? prev : idx));
      },
      onDrop: (e: DragEvent<HTMLElement>) => {
        e.preventDefault();
        const fallbackIdx = parseInt(e.dataTransfer.getData('text/plain'), 10);
        const from = draggedIdx !== null ? draggedIdx : fallbackIdx;
        if (!Number.isNaN(from) && from !== idx) {
          moveItem(from, idx);
        }
        clearDragState();
      },
      onDragEnd: () => {
        clearDragState();
      },
    }),
    [draggedIdx, moveItem, clearDragState],
  );

  const getDragRowClassName = useCallback(
    (idx: number) => {
      if (draggedIdx === idx) return 'opacity-50 bg-blue-50/70';
      if (dragOverIdx === idx && draggedIdx !== null && draggedIdx !== idx) {
        return draggedIdx < idx
          ? 'border-b-2 !border-b-blue-500 bg-blue-50/40'
          : 'border-t-2 !border-t-blue-500 bg-blue-50/40';
      }
      return '';
    },
    [draggedIdx, dragOverIdx],
  );

  return {
    draggedIdx,
    dragOverIdx,
    moveItem,
    getDragRowProps,
    getDragRowClassName,
  };
}
