import { useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { useWindowDrag } from './use-window-drag';

const MIN_WIDTH = 60;
const DEFAULT_WIDTH = 160;

/**
 * Column resizing for an HTML table. Columns lay out automatically until the
 * first drag; at that point the current header widths are measured and the
 * table switches to a fixed layout with explicit widths.
 */
export function useColumnResize(columns: readonly string[]) {
  const [widths, setWidths] = useState<Record<string, number> | null>(null);
  const headerElements = useRef(new Map<string, HTMLTableCellElement>());
  const startDrag = useWindowDrag();

  // Go back to automatic widths when the set of columns changes (e.g. a new query).
  const columnsKey = columns.join('\u0000');
  const [widthsKey, setWidthsKey] = useState(columnsKey);
  if (widthsKey !== columnsKey) {
    setWidthsKey(columnsKey);
    setWidths(null);
  }

  function headerRef(column: string) {
    return (element: HTMLTableCellElement | null) => {
      if (element === null) headerElements.current.delete(column);
      else headerElements.current.set(column, element);
    };
  }

  function widthOf(column: string): number {
    return widths?.[column] ?? DEFAULT_WIDTH;
  }

  function startResize(event: ReactMouseEvent<HTMLElement>, column: string) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();

    const base: Record<string, number> = { ...widths };
    if (widths === null) {
      for (const name of columns) {
        const element = headerElements.current.get(name);
        if (element !== undefined) base[name] = element.getBoundingClientRect().width;
      }
    }
    const startX = event.clientX;
    const startWidth = base[column] ?? DEFAULT_WIDTH;
    setWidths(base);

    startDrag({
      cursor: 'col-resize',
      onMove: (moveEvent) => {
        const next = Math.max(MIN_WIDTH, Math.round(startWidth + moveEvent.clientX - startX));
        setWidths((previous) => ({ ...previous, [column]: next }));
      }
    });
  }

  const resized = widths !== null;
  const tableWidth = resized ? columns.reduce((sum, column) => sum + widthOf(column), 0) : null;

  return {
    /** True once the user has resized a column and the table uses fixed widths. */
    resized,
    tableWidth,
    widthOf,
    headerRef,
    startResize,
    reset: () => setWidths(null)
  };
}
