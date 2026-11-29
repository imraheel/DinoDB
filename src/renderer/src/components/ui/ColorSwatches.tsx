import { CheckIcon } from 'lucide-react';
import type { ColorTag } from '../../../../shared/types';
import { COLOR_TAG_STYLES } from '../../lib/color-tags';

interface ColorSwatchesProps {
  value: ColorTag | undefined;
  /** Called with the picked color, or null when the selected color is clicked again. */
  onChange(color: ColorTag | null): void;
  label: string;
  /** Background behind the swatches, so the selection ring offset blends in. */
  ringOffsetClass?: string;
  className?: string;
}

export default function ColorSwatches({
  value,
  onChange,
  label,
  ringOffsetClass = 'ring-offset-surface-raised',
  className = ''
}: ColorSwatchesProps) {
  return (
    <div className={`flex items-center gap-2 ${className}`} role="group" aria-label={label}>
      {COLOR_TAG_STYLES.map((color) => {
        const selected = value === color.id;
        return (
          <button
            key={color.id}
            type="button"
            aria-label={selected ? `Remove ${color.label} color` : `${color.label} color`}
            aria-pressed={selected}
            title={selected ? 'Remove color' : color.label}
            onClick={() => onChange(selected ? null : color.id)}
            className={`flex h-[18px] w-[18px] items-center justify-center rounded-full text-white transition-transform duration-100 hover:scale-110 ${color.solid} ${
              selected ? `ring-2 ring-label-tertiary ring-offset-1 ${ringOffsetClass}` : ''
            }`}
          >
            {selected ? <CheckIcon size={11} strokeWidth={3} /> : null}
          </button>
        );
      })}
    </div>
  );
}
