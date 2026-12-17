import { useRef, type RefObject } from 'react'

/** Lazily initializes a mutable runtime once per mount. The factory must be pure:
 * React may discard an initial render (including StrictMode's extra render). */
export function useLazyRef<T extends object>(create: () => T): RefObject<T> {
  const ref = useRef<T | null>(null)
  if (ref.current === null) ref.current = create()
  // The ref is initialized above and consumers only assign values of type T.
  return ref as RefObject<T>
}
