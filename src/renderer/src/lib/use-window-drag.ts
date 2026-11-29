import { useCallback, useEffect, useRef } from 'react';

export interface WindowDragHandlers {
  onMove(event: MouseEvent): void;
  /** Called on mouseup, and also if the component unmounts mid-drag. */
  onEnd?(event: MouseEvent | null): void;
  /** Cursor shown on <body> for the whole drag (restored afterwards). */
  cursor?: string;
}

/**
 * Tracks a mouse drag with window-level listeners. Listeners (and the body
 * cursor/user-select override) are removed on mouseup, or when the component
 * unmounts during a drag (e.g. its tab is closed with ⌘W), so nothing leaks.
 */
export function useWindowDrag(): (handlers: WindowDragHandlers) => void {
  const cleanupRef = useRef<((event: MouseEvent | null) => void) | null>(null);

  useEffect(
    () => () => {
      cleanupRef.current?.(null);
    },
    []
  );

  return useCallback((handlers: WindowDragHandlers) => {
    cleanupRef.current?.(null);
    const body = document.body;
    const previousCursor = body.style.cursor;
    const previousUserSelect = body.style.userSelect;
    if (handlers.cursor !== undefined) body.style.cursor = handlers.cursor;
    body.style.userSelect = 'none';

    const handleMove = (event: MouseEvent) => handlers.onMove(event);
    const finish = (event: MouseEvent | null) => {
      if (cleanupRef.current !== finish) return;
      cleanupRef.current = null;
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', finish);
      body.style.cursor = previousCursor;
      body.style.userSelect = previousUserSelect;
      handlers.onEnd?.(event);
    };
    cleanupRef.current = finish;
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', finish);
  }, []);
}
