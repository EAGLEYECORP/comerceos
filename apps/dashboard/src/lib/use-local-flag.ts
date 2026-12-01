'use client';

import { useCallback, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();

function read(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false; // storage blocked (private mode, sandboxed iframe)
  }
}

/**
 * A boolean UI preference persisted per browser (e.g. sidebar collapsed).
 * Renders `false` on the server and during hydration, then the stored value.
 */
export function useLocalFlag(key: string): [boolean, (next: boolean | ((prev: boolean) => boolean)) => void] {
  const value = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      window.addEventListener('storage', cb);
      return () => {
        listeners.delete(cb);
        window.removeEventListener('storage', cb);
      };
    },
    () => read(key),
    () => false,
  );

  const set = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved = typeof next === 'function' ? next(read(key)) : next;
      try {
        localStorage.setItem(key, resolved ? '1' : '0');
      } catch {
        // Storage blocked: the preference can't be saved, so the default (false) stays.
      }
      listeners.forEach((l) => l());
    },
    [key],
  );

  return [value, set];
}
