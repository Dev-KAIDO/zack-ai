import React, { useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { OverlayPortal } from './OverlayPortal';

export interface SelectOption {
  value: string;
  label: string;
  subLabel?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface SelectGroup {
  label: string;
  options: SelectOption[];
}

export interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options?: SelectOption[];
  groups?: SelectGroup[];
  id?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  placeholder?: string;
  disabled?: boolean;
  error?: boolean;
  className?: string;
  triggerClassName?: string;
  align?: 'start' | 'end' | 'center';
  minMenuWidth?: number;
  maxMenuWidth?: number;
}

export function flattenSelectEntries(
  options?: SelectOption[],
  groups?: SelectGroup[]
): Array<SelectOption & { groupLabel?: string }> {
  const result: Array<SelectOption & { groupLabel?: string }> = [];
  if (options) {
    for (const o of options) {
      result.push(o);
    }
  }
  if (groups) {
    for (const g of groups) {
      for (const o of g.options) {
        result.push({ ...o, groupLabel: g.label });
      }
    }
  }
  return result;
}

export function Select({
  value,
  onChange,
  options,
  groups,
  id,
  ariaLabel,
  ariaLabelledBy,
  placeholder = '...',
  disabled = false,
  error = false,
  className = '',
  triggerClassName = '',
  align = 'start',
  minMenuWidth,
  maxMenuWidth = 380,
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const generatedId = useId();
  const listboxId = `ui-select-list-${generatedId}`;

  const flat = useMemo(() => flattenSelectEntries(options, groups), [options, groups]);
  const selectedOpt = useMemo(() => flat.find((o) => o.value === value), [flat, value]);

  const findNextEnabled = (startIdx: number, delta: 1 | -1): number => {
    if (flat.length === 0) return -1;
    for (let step = 0; step < flat.length; step++) {
      const idx = (startIdx + step * delta + flat.length) % flat.length;
      if (!flat[idx].disabled) return idx;
    }
    return -1;
  };

  const openMenu = () => {
    if (disabled) return;
    const currentIdx = flat.findIndex((o) => o.value === value && !o.disabled);
    const initialIdx = currentIdx >= 0 ? currentIdx : findNextEnabled(0, 1);
    setActiveIndex(initialIdx);
    setOpen(true);
  };

  const commitOption = (opt: SelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
  };

  const focusOptionAt = (idx: number) => {
    setActiveIndex(idx);
    optionRefs.current[idx]?.scrollIntoView({ block: 'nearest' });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;

    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusOptionAt(findNextEnabled(activeIndex + 1, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusOptionAt(findNextEnabled(activeIndex - 1, -1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusOptionAt(findNextEnabled(0, 1));
    } else if (e.key === 'End') {
      e.preventDefault();
      focusOptionAt(findNextEnabled(flat.length - 1, -1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (activeIndex >= 0 && flat[activeIndex]) {
        commitOption(flat[activeIndex]);
      }
    } else if (e.key === 'Tab') {
      setOpen(false);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const ch = e.key.toLowerCase();
      const matchIdx = flat.findIndex(
        (o, idx) => idx > activeIndex && !o.disabled && o.label.toLowerCase().startsWith(ch)
      );
      const wrapIdx =
        matchIdx >= 0
          ? matchIdx
          : flat.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(ch));
      if (wrapIdx >= 0) focusOptionAt(wrapIdx);
    }
  };

  let runningFlatIndex = -1;

  const renderOption = (opt: SelectOption, idx: number) => {
    const isSelected = opt.value === value;
    const isActive = idx === activeIndex;
    return (
      <button
        key={`${opt.value}-${idx}`}
        ref={(el) => {
          optionRefs.current[idx] = el;
        }}
        type="button"
        role="option"
        aria-selected={isSelected}
        disabled={opt.disabled}
        className={`ui-select-option ${isSelected ? 'ui-option-selected' : ''} ${
          isActive ? 'ui-option-active' : ''
        }`.trim()}
        onMouseEnter={() => setActiveIndex(idx)}
        onClick={() => commitOption(opt)}
      >
        {opt.icon && <span className="ui-option-icon">{opt.icon}</span>}
        <span className="ui-option-text">
          <span className="ui-option-label">{opt.label}</span>
          {opt.subLabel && <span className="ui-option-sub">{opt.subLabel}</span>}
        </span>
        {isSelected && <Check size={14} className="ui-option-check" aria-hidden="true" />}
      </button>
    );
  };

  return (
    <div className={`ui-select-wrap ${className}`.trim()} onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        disabled={disabled}
        className={`ui-select-trigger ${error ? 'ui-trigger-error' : ''} ${triggerClassName}`.trim()}
        onClick={() => (open ? setOpen(false) : openMenu())}
      >
        <span className="ui-select-trigger-value">
          {selectedOpt ? (
            <>
              {selectedOpt.icon && <span className="ui-option-icon">{selectedOpt.icon}</span>}
              <span className="ui-select-trigger-label">{selectedOpt.label}</span>
            </>
          ) : (
            <span className="ui-select-placeholder">{placeholder}</span>
          )}
        </span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={`ui-select-chevron ${open ? 'ui-chevron-open' : ''}`}
        />
      </button>

      <OverlayPortal
        open={open}
        anchorRef={triggerRef}
        onClose={() => setOpen(false)}
        id={listboxId}
        role="listbox"
        ariaLabel={ariaLabel}
        ariaLabelledBy={ariaLabelledBy}
        align={align}
        minWidth={minMenuWidth ?? 180}
        maxWidth={maxMenuWidth}
        preferredMaxHeight={320}
        className="ui-select-popover"
      >
        <div className="ui-select-list">
          {options &&
            options.map((opt) => {
              runningFlatIndex += 1;
              return renderOption(opt, runningFlatIndex);
            })}
          {groups &&
            groups.map((grp, gIdx) => (
              <div key={`${grp.label}-${gIdx}`} className="ui-option-group" role="group" aria-label={grp.label}>
                <div className="ui-option-group-label">{grp.label}</div>
                {grp.options.map((opt) => {
                  runningFlatIndex += 1;
                  return renderOption(opt, runningFlatIndex);
                })}
              </div>
            ))}
        </div>
      </OverlayPortal>
    </div>
  );
}
