import type { MouseEvent as ReactMouseEvent } from 'react';

interface ColumnResizeHandleProps {
  label: string;
  onResizeStart(event: ReactMouseEvent<HTMLElement>): void;
  /** Double-click resets every column back to automatic widths. */
  onReset(): void;
}

/** Drag handle placed inside a `relative` table header cell, on its right edge. */
export default function ColumnResizeHandle({
  label,
  onResizeStart,
  onReset
}: ColumnResizeHandleProps) {
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${label} column`}
      title="Drag to resize · double-click to reset"
      onMouseDown={onResizeStart}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => {
        event.stopPropagation();
        onReset();
      }}
      className="group/resize absolute top-0 -right-[3px] bottom-0 z-10 flex w-[7px] cursor-col-resize justify-center"
    >
      <span className="h-full w-px bg-border transition-colors duration-100 group-hover/resize:w-[2px] group-hover/resize:bg-accent" />
    </span>
  );
}
