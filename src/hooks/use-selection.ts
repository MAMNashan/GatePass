import { useCallback, useState } from 'react';

export interface Selection<T> {
  selected: T | null;
  select: (item: T) => void;
  clear: () => void;
}

/** Tracks one selected item, e.g. the row whose detail sheet is open. */
export function useSelection<T>(): Selection<T> {
  const [selected, setSelected] = useState<T | null>(null);
  const select = useCallback((item: T) => setSelected(item), []);
  const clear = useCallback(() => setSelected(null), []);
  return { selected, select, clear };
}
