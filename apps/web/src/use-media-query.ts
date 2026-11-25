import { useCallback, useSyncExternalStore } from 'react';

/** Below Tailwind's `md` breakpoint (768 px): a phone (spec 004/R8, product.md "Devices"). */
export const PHONE_QUERY = '(max-width: 767.98px)';

/** True while the CSS media query matches. False where the browser has no `matchMedia`. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window.matchMedia !== 'function') return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
    () => false,
  );
}
