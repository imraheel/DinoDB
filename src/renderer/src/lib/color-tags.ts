import type { ColorTag } from '../../../shared/types';

interface ColorTagStyle {
  id: ColorTag;
  label: string;
  /** Solid fill, used for swatches and tab dots. */
  solid: string;
  /** Soft tint, used for sidebar connection backgrounds. */
  tint: string;
}

// Full class names are listed so Tailwind can find them at build time.
export const COLOR_TAG_STYLES: readonly ColorTagStyle[] = [
  { id: 'red', label: 'Red', solid: 'bg-tag-red', tint: 'bg-tag-red/15' },
  { id: 'orange', label: 'Orange', solid: 'bg-tag-orange', tint: 'bg-tag-orange/15' },
  { id: 'yellow', label: 'Yellow', solid: 'bg-tag-yellow', tint: 'bg-tag-yellow/20' },
  { id: 'green', label: 'Green', solid: 'bg-tag-green', tint: 'bg-tag-green/15' },
  { id: 'blue', label: 'Blue', solid: 'bg-tag-blue', tint: 'bg-tag-blue/15' },
  { id: 'purple', label: 'Purple', solid: 'bg-tag-purple', tint: 'bg-tag-purple/15' }
];

export function colorTagStyle(color: ColorTag | undefined): ColorTagStyle | null {
  if (color === undefined) return null;
  return COLOR_TAG_STYLES.find((entry) => entry.id === color) ?? null;
}
