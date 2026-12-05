import React, { useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { OverlayPortal } from './OverlayPortal';
import { flattenSelectEntries, type SelectGroup, type SelectOption } from './Select';

export interface ComboboxProps {
  value: string;
  onChange: (value: string) => void;
  options?: SelectOption[];
  groups?: SelectGroup[];
  id?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
  minMenuWidth?: number;
  maxMenuWidth?: number;
}

export function Combobox({
  value,
  onChange,
  options,
  groups,
  id,
  ariaLabel,
  ariaLabelledBy,
  placeholder = '...',
  searchPlaceholder = 'Search...',
  emptyMessage = 'No matching options',
  disabled = false,
  className = '',
  minMenuWidth = 240,
  maxMenuWidth = 380,
}: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listId = `ui-combobox-list-${useId()}`;

  const allEntries = useMemo(() => flattenSelectEntries(options, groups), [options, groups]);
  const selectedOpt = useMemo(() => allEntries.find((o) => o.value === value), [allEntries, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntries;
    return allEntries.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.subLabel && o.subLabel.toLowerCase().includes(q)) ||
        o.value.toLowerCase().includes(q)
    );
  }, [allEntries, query]);

  const handleOpen = () => {
    if (disabled) return;
    setQuery('');
    const currentIdx = allEntries.findIndex((o) => o.value === value && !o.disabled);
    setActiveIndex(currentIdx >= 0 ? currentIdx : 0);
    setOpen(true);
  };

  const commit = (opt: SelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0) setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(Math.max(0, filtered.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[activeIndex];
      if (target) commit(target);
    }
  };

  return (
    <div className={`ui-select-wrap ${className}`.trim()}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        disabled={disabled}
        className="ui-select-trigger"
        onClick={() => (open ? setOpen(false) : handleOpen())}
      >
        <span className="ui-select-trigger-value">
          <span className="ui-select-trigger-label">
            {selectedOpt ? selectedOpt.label : placeholder}
          </span>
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
        initialFocusRef={searchInputRef}
        minWidth={minMenuWidth}
        maxWidth={maxMenuWidth}
        preferredMaxHeight={340}
        className="ui-select-popover"
      >
        <div onKeyDown={handleKeyDown} className="ui-combobox-body">
          <div className="ui-combobox-search-wrap">
            <Search size={13} aria-hidden="true" className="ui-combobox-search-icon" />
            <input
              ref={searchInputRef}
              type="text"
              className="ui-combobox-search-input"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
            />
          </div>

          <div id={listId} role="listbox" className="ui-select-list">
            {filtered.length === 0 ? (
              <div className="ui-select-empty">{emptyMessage}</div>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    className={`ui-select-option ${isSelected ? 'ui-option-selected' : ''} ${
                      isActive ? 'ui-option-active' : ''
                    }`.trim()}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => commit(opt)}
                  >
                    <span className="ui-option-text">
                      <span className="ui-option-label">{opt.label}</span>
                      {opt.subLabel && <span className="ui-option-sub">{opt.subLabel}</span>}
                    </span>
                    {isSelected && <Check size={14} className="ui-option-check" aria-hidden="true" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </OverlayPortal>
    </div>
  );
}
