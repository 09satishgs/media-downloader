import React from 'react';
import { Folder } from 'lucide-react';
import { validateSubpath } from '../utils/format';
import { Input } from './ui/Input';

const PRESET_SUBPATHS = ['movies/', 'tv/', 'anime/', 'other/'];

export interface SubpathSelectorProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}

export const SubpathSelector: React.FC<SubpathSelectorProps> = ({
  value,
  onChange,
  label = 'Destination Subpath',
}) => {
  const validation = validateSubpath(value);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-gray-muted flex items-center gap-1.5">
          <Folder className="h-3.5 w-3.5 text-white" />
          {label}
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {PRESET_SUBPATHS.map((preset) => {
            const isSelected =
              value.trim().replace(/\/+$/, '') === preset.replace(/\/+$/, '');
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onChange(preset)}
                className={`px-2 py-0.5 text-[11px] font-mono rounded border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-white text-bg-black border-white font-semibold'
                    : 'bg-slate-surface border-gray-border text-gray-muted hover:bg-gray-hover hover:text-white'
                }`}
              >
                {preset}
              </button>
            );
          })}
        </div>
      </div>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="e.g. movies/2026/ (leave empty for root)"
        error={validation.valid ? undefined : validation.error}
        className="font-mono text-xs"
      />
    </div>
  );
};
