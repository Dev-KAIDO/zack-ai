import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  computeFloatingPlacement,
  type FloatingPlacementOptions,
  type FloatingPlacementResult,
} from './overlay-position';

export interface OverlayPortalProps extends FloatingPlacementOptions {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  className?: string;
  role?: React.AriaRole;
  id?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  restoreFocusOnClose?: boolean;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}

export function OverlayPortal({
  open,
  anchorRef,
  onClose,
  className = '',
  role,
  id,
  ariaLabel,
  ariaLabelledBy,
  restoreFocusOnClose = true,
  initialFocusRef,
  children,
  ...placementOpts
}: OverlayPortalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<FloatingPlacementResult | null>(null);
  const wasOpenRef = useRef(false);

  const optsRef = useRef(placementOpts);
  optsRef.current = placementOpts;

  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor || typeof window === 'undefined') return;
    const rect = anchor.getBoundingClientRect();
    const isRtl =
      typeof document !== 'undefined' && document.documentElement.dir.toLowerCase() === 'rtl';
    const next = computeFloatingPlacement(
      rect,
      {
        width: window.innerWidth,
        height: window.innerHeight,
        topSafeMargin: 46,
        edgePadding: 10,
      },
      {
        ...optsRef.current,
        isRtl: optsRef.current.isRtl ?? isRtl,
      }
    );
    setCoords(next);
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const target = initialFocusRef?.current ?? panelRef.current;
      target?.focus({ preventScroll: true });
    } else if (!open && wasOpenRef.current && restoreFocusOnClose) {
      anchorRef.current?.focus({ preventScroll: true });
    }
    wasOpenRef.current = open;
  }, [open, anchorRef, initialFocusRef, restoreFocusOnClose]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (anchorRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      onClose();
    };

    const handleRelayout = () => updatePosition();

    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('mousedown', handlePointerDown, true);
    window.addEventListener('resize', handleRelayout);
    window.addEventListener('scroll', handleRelayout, true);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('mousedown', handlePointerDown, true);
      window.removeEventListener('resize', handleRelayout);
      window.removeEventListener('scroll', handleRelayout, true);
    };
  }, [open, onClose, anchorRef, updatePosition]);

  if (!open || typeof document === 'undefined') return null;

  const dir = document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr';
  const style: React.CSSProperties = coords
    ? {
        position: 'fixed',
        left: `${coords.left}px`,
        ...(coords.top !== undefined ? { top: `${coords.top}px` } : {}),
        ...(coords.bottom !== undefined ? { bottom: `${coords.bottom}px` } : {}),
        width: `${coords.width}px`,
        maxHeight: `${coords.maxHeight}px`,
        transformOrigin: coords.transformOrigin,
      }
    : {
        position: 'fixed',
        visibility: 'hidden',
      };

  return createPortal(
    <div
      ref={panelRef}
      id={id}
      dir={dir}
      role={role}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      tabIndex={-1}
      style={style}
      data-placement={coords?.placement ?? 'bottom'}
      className={`ui-overlay-surface ${className}`.trim()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body
  );
}
