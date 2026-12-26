import { useEffect, useState } from 'react';

/**
 * Returns a debounced copy of a rapidly changing value (e.g. search input)
 * so heavy filtering/rendering only runs once typing pauses.
 */
export function useDebouncedValue<T>(value: T, delayMs = 150): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
