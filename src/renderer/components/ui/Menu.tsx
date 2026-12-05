import React, { useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { OverlayPortal } from './OverlayPortal';

export type MenuEntry =
  | {
      kind?: 'item';
      id: string;
      label: string;
      icon?: React.ReactNode;
      badge?: string;
      hasSubmenu?: boolean;
      disabled?: boolean;
      danger?: boolean;
      active?: boolean;
      onSelect: () => void;
    }
  | {
      kind: 'divider';
      id: string;
    };

export interface MenuProps {
  trigger: (props: {
    ref: React.RefObject<HTMLButtonElement | null>;
    open: boolean;
    onClick: () => void;
  }) => React.ReactNode;
  items: MenuEntry[];
  ariaLabel?: string;
  align?: 'start' | 'end' | 'center';
  minWidth?: number;
}

export function Menu({
  trigger,
  items,
  ariaLabel,
  align = 'start',
  minWidth = 216,
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [focusIdx, setFocusIdx] = useState(0);

  const actionableIndices = items
    .map((item, idx) => (item.kind !== 'divider' && !item.disabled ? idx : -1))
    .filter((i) => i >= 0);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open || actionableIndices.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const pos = actionableIndices.indexOf(focusIdx);
      setFocusIdx(actionableIndices[(pos + 1) % actionableIndices.length]);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const pos = actionableIndices.indexOf(focusIdx);
      setFocusIdx(actionableIndices[(pos - 1 + actionableIndices.length) % actionableIndices.length]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const entry = items[focusIdx];
      if (entry && entry.kind !== 'divider' && !entry.disabled) {
        entry.onSelect();
        setOpen(false);
      }
    }
  };

  return (
    <>
      {trigger({
        ref: anchorRef,
        open,
        onClick: () => {
          setFocusIdx(actionableIndices[0] ?? 0);
          setOpen((v) => !v);
        },
      })}

      <OverlayPortal
        open={open}
        anchorRef={anchorRef}
        onClose={() => setOpen(false)}
        role="menu"
        ariaLabel={ariaLabel}
        align={align}
        minWidth={minWidth}
        maxWidth={320}
        className="ui-menu-popover"
      >
        <div className="ui-menu-list" onKeyDown={handleKeyDown}>
          {items.map((item, idx) => {
            if (item.kind === 'divider') {
              return <div key={item.id} className="ui-menu-divider" role="separator" />;
            }
            return (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                className={`ui-menu-item ${item.active ? 'ui-option-selected' : ''} ${
                  idx === focusIdx ? 'ui-option-active' : ''
                } ${item.danger ? 'ui-menu-item-danger' : ''}`.trim()}
                onMouseEnter={() => setFocusIdx(idx)}
                onClick={() => {
                  if (item.disabled) return;
                  item.onSelect();
                  setOpen(false);
                }}
              >
                {item.icon && <span className="ui-option-icon">{item.icon}</span>}
                <span className="ui-menu-item-label">{item.label}</span>
                {item.badge && <span className="ui-menu-badge">{item.badge}</span>}
                {item.hasSubmenu && <ChevronRight size={14} aria-hidden="true" className="ui-menu-chevron" />}
              </button>
            );
          })}
        </div>
      </OverlayPortal>
    </>
  );
}
