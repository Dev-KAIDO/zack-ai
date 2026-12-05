import React from 'react';
import { OverlayPortal } from './OverlayPortal';
import type { FloatingPlacementOptions } from './overlay-position';

export interface PopoverProps extends FloatingPlacementOptions {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  ariaLabel?: string;
  className?: string;
  children: React.ReactNode;
}

export function Popover({
  open,
  anchorRef,
  onClose,
  ariaLabel,
  className = '',
  children,
  ...placement
}: PopoverProps) {
  return (
    <OverlayPortal
      open={open}
      anchorRef={anchorRef}
      onClose={onClose}
      role="dialog"
      ariaLabel={ariaLabel}
      className={`ui-popover-card ${className}`.trim()}
      {...placement}
    >
      {children}
    </OverlayPortal>
  );
}
