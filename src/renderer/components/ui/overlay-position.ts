export interface RectLike {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ViewportLike {
  width: number;
  height: number;
  topSafeMargin?: number;
  edgePadding?: number;
}

export interface FloatingPlacementOptions {
  preferredPlacement?: 'bottom' | 'top';
  align?: 'start' | 'end' | 'center';
  isRtl?: boolean;
  preferredWidth?: number;
  minWidth?: number;
  maxWidth?: number;
  preferredMaxHeight?: number;
  gap?: number;
  flipThresholdPx?: number;
}

export interface FloatingPlacementResult {
  placement: 'bottom' | 'top';
  left: number;
  top?: number;
  bottom?: number;
  width: number;
  maxHeight: number;
  transformOrigin: string;
}

/**
 * Pure geometry calculator for anchored popovers, selects, menus, comboboxes, and tooltips.
 * Guarantees viewport clamping, top-titlebar safe clearance, RTL/LTR start-end mirroring,
 * and automatic vertical flipping when downward headroom is tight.
 */
export function computeFloatingPlacement(
  trigger: RectLike,
  viewport: ViewportLike,
  opts: FloatingPlacementOptions = {}
): FloatingPlacementResult {
  const edgePadding = viewport.edgePadding ?? 10;
  const topSafeMargin = viewport.topSafeMargin ?? 46;
  const gap = opts.gap ?? 6;
  const flipThreshold = opts.flipThresholdPx ?? 210;
  const preferredMaxHeight = opts.preferredMaxHeight ?? 360;

  const maxAvailWidth = Math.max(160, viewport.width - edgePadding * 2);
  const baseWidth = opts.preferredWidth ?? trigger.width;
  const minW = opts.minWidth ?? Math.min(trigger.width, maxAvailWidth);
  const maxW = opts.maxWidth ? Math.min(opts.maxWidth, maxAvailWidth) : maxAvailWidth;
  const width = Math.max(Math.min(Math.max(baseWidth, minW), maxW), Math.min(minW, maxAvailWidth));

  const spaceBelow = Math.max(0, viewport.height - edgePadding - (trigger.bottom + gap));
  const spaceAbove = Math.max(0, trigger.top - gap - topSafeMargin);

  let placement: 'bottom' | 'top' = opts.preferredPlacement ?? 'bottom';
  if (placement === 'bottom') {
    if (spaceBelow < Math.min(flipThreshold, preferredMaxHeight) && spaceAbove > spaceBelow) {
      placement = 'top';
    }
  } else if (spaceAbove < Math.min(flipThreshold, preferredMaxHeight) && spaceBelow > spaceAbove) {
    placement = 'bottom';
  }

  const availableVertical = placement === 'bottom' ? spaceBelow : spaceAbove;
  const maxHeight = Math.max(120, Math.min(preferredMaxHeight, Math.floor(availableVertical)));

  const align = opts.align ?? 'start';
  const isRtl = Boolean(opts.isRtl);
  const resolvedAlign =
    align === 'center'
      ? 'center'
      : (align === 'start' && !isRtl) || (align === 'end' && isRtl)
        ? 'left'
        : 'right';

  let rawLeft: number;
  if (resolvedAlign === 'center') {
    rawLeft = trigger.left + trigger.width / 2 - width / 2;
  } else if (resolvedAlign === 'right') {
    rawLeft = trigger.right - width;
  } else {
    rawLeft = trigger.left;
  }

  const maxLeft = Math.max(edgePadding, viewport.width - width - edgePadding);
  const left = Math.round(Math.max(edgePadding, Math.min(rawLeft, maxLeft)));

  const originX = resolvedAlign === 'right' ? 'right' : resolvedAlign === 'center' ? 'center' : 'left';
  if (placement === 'bottom') {
    const top = Math.round(Math.max(topSafeMargin, trigger.bottom + gap));
    return {
      placement,
      left,
      top,
      width: Math.round(width),
      maxHeight,
      transformOrigin: `${originX} top`,
    };
  }

  const bottom = Math.round(Math.max(edgePadding, viewport.height - (trigger.top - gap)));
  return {
    placement,
    left,
    bottom,
    width: Math.round(width),
    maxHeight,
    transformOrigin: `${originX} bottom`,
  };
}
