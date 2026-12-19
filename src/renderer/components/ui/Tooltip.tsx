import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { computeFloatingPlacement, type FloatingPlacementResult } from './overlay-position';

let lastKeyboardNavAt = 0;
let keyboardTrackerBound = false;

function ensureKeyboardNavTracker(): void {
  if (keyboardTrackerBound || typeof window === 'undefined') return;
  keyboardTrackerBound = true;
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Tab' || e.key.startsWith('Arrow')) {
        lastKeyboardNavAt = Date.now();
      }
    },
    true
  );
  window.addEventListener(
    'pointerdown',
    () => {
      lastKeyboardNavAt = 0;
    },
    true
  );
}

export interface TooltipProps {
  content: string;
  placement?: 'top' | 'bottom';
  children: React.ReactElement<{
    onMouseEnter?: React.MouseEventHandler;
    onMouseLeave?: React.MouseEventHandler;
    onFocus?: React.FocusEventHandler;
    onBlur?: React.FocusEventHandler;
  }>;
}

export function Tooltip({ content, placement = 'top', children }: TooltipProps) {
  const [visible, setVisible] = useState(false);
  const [coords, setCoords] = useState<FloatingPlacementResult | null>(null);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const suppressFocusShowRef = useRef(false);

  useEffect(() => {
    ensureKeyboardNavTracker();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const hide = () => setVisible(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    window.addEventListener('blur', hide);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', hide, true);
    return () => {
      window.removeEventListener('blur', hide);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', hide, true);
    };
  }, [visible]);

  useLayoutEffect(() => {
    if (!visible || !wrapRef.current || typeof window === 'undefined') {
      setCoords(null);
      return;
    }
    const rect = wrapRef.current.getBoundingClientRect();
    setCoords(
      computeFloatingPlacement(
        rect,
        { width: window.innerWidth, height: window.innerHeight, topSafeMargin: 46, edgePadding: 8 },
        {
          preferredPlacement: placement,
          align: 'center',
          preferredWidth: Math.min(260, Math.max(96, content.length * 7.5 + 24)),
          minWidth: 72,
          maxWidth: 280,
          preferredMaxHeight: 90,
          gap: 6,
          flipThresholdPx: 44,
        }
      )
    );
  }, [visible, placement, content]);

  const handleFocus = (e: React.FocusEvent<HTMLSpanElement>) => {
    const target = e.target as HTMLElement | null;
    if (suppressFocusShowRef.current) {
      suppressFocusShowRef.current = false;
      return;
    }
    if (target?.getAttribute('aria-expanded') === 'true') return;
    const recentKeyboardNav = Date.now() - lastKeyboardNavAt < 500;
    const matchesFocusVisible =
      typeof target?.matches === 'function' && target.matches(':focus-visible');
    if (recentKeyboardNav && matchesFocusVisible) {
      setVisible(true);
    }
  };

  return (
    <span
      ref={wrapRef}
      className="ui-tooltip-anchor"
      onPointerDownCapture={() => {
        suppressFocusShowRef.current = true;
        setVisible(false);
      }}
      onClickCapture={() => {
        suppressFocusShowRef.current = true;
        setVisible(false);
      }}
      onMouseEnter={() => {
        suppressFocusShowRef.current = false;
        setVisible(true);
      }}
      onMouseLeave={() => setVisible(false)}
      onFocus={handleFocus}
      onBlur={() => {
        suppressFocusShowRef.current = false;
        setVisible(false);
      }}
    >
      {children}
      {visible &&
        content &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            className="ui-tooltip-bubble"
            style={
              coords
                ? {
                    position: 'fixed',
                    left: `${coords.left}px`,
                    ...(coords.top !== undefined ? { top: `${coords.top}px` } : {}),
                    ...(coords.bottom !== undefined ? { bottom: `${coords.bottom}px` } : {}),
                    maxWidth: '280px',
                  }
                : { position: 'fixed', visibility: 'hidden' }
            }
          >
            {content}
          </div>,
          document.body
        )}
    </span>
  );
}
