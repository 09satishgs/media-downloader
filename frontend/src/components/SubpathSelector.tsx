import React from 'react';
import { Folder } from 'lucide-react';
import { validateSubpath } from '../utils/format';
import { Input } from './ui/Input';

const PRESET_SUBPATHS = ['movies/', 'tv/', 'anime/', 'other/'];

export interface SubpathSelectorProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  pillsPosition?: 'top' | 'bottom';
  inputSize?: 'md' | 'lg';
}

export const SubpathSelector: React.FC<SubpathSelectorProps> = ({
  value,
  onChange,
  label = 'Destination Folder',
  pillsPosition = 'top',
  inputSize = 'md',
}) => {
  const validation = validateSubpath(value);

  const pills = (
    <div className="flex flex-wrap items-center gap-2">
      {PRESET_SUBPATHS.map((preset) => {
        const isSelected = value.trim().replace(/\/+$/, '') === preset.replace(/\/+$/, '');
        return (
          <button
            key={preset}
            type="button"
            onClick={() => onChange(preset)}
            className={`px-3.5 py-1.5 text-xs font-mono rounded-md border transition-colors cursor-pointer ${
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
  );

  const input = (
    <Input
      label={pillsPosition === 'bottom' ? label : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="e.g. movies/2026/"
      inputSize={inputSize}
      leftIcon={<Folder className="h-4 w-4 text-warning" />}
      error={validation.valid ? undefined : validation.error}
      className="font-mono"
    />
  );

  if (pillsPosition === 'bottom') {
    return (
      <div className="space-y-3">
        {input}
        {pills}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-gray-muted flex items-center gap-1.5">
          <Folder className="h-4 w-4 text-warning" />
          {label}
        </span>
        {pills}
      </div>
      {input}
    </div>
  );
};
