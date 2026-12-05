import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { computeFloatingPlacement, type FloatingPlacementResult } from './overlay-position';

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

  return (
    <span
      ref={wrapRef}
      className="ui-tooltip-anchor"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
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
