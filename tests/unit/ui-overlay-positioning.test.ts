import { describe, expect, it } from 'vitest';
import { computeFloatingPlacement } from '../../src/renderer/components/ui/overlay-position';

describe('UI OverlayPortal Placement Engine (Phase 1)', () => {
  it('anchors below trigger in LTR when bottom headroom is generous', () => {
    const res = computeFloatingPlacement(
      { left: 320, right: 500, top: 60, bottom: 94, width: 180, height: 34 },
      { width: 1366, height: 768 },
      { align: 'start', isRtl: false, preferredWidth: 360, preferredMaxHeight: 400 }
    );

    expect(res.placement).toBe('bottom');
    expect(res.left).toBe(320);
    expect(res.top).toBe(100); // 94 + 6 gap
    expect(res.bottom).toBeUndefined();
    expect(res.maxHeight).toBe(400);
    expect(res.transformOrigin).toBe('left top');
  });

  it('aligns end edge in RTL mode and clamps inside left/right viewport margins', () => {
    const res = computeFloatingPlacement(
      { left: 1180, right: 1340, top: 64, bottom: 96, width: 160, height: 32 },
      { width: 1366, height: 768 },
      { align: 'start', isRtl: true, preferredWidth: 360 }
    );

    expect(res.placement).toBe('bottom');
    // RTL start aligns panel right edge with trigger.right (1340 - 360 = 980)
    expect(res.left).toBe(980);
    expect(res.transformOrigin).toBe('right top');

    // Near left screen edge in RTL: clamped safely at edgePadding=10 instead of negative overflow
    const clampedLeft = computeFloatingPlacement(
      { left: 10, right: 120, top: 64, bottom: 96, width: 110, height: 32 },
      { width: 800, height: 600 },
      { align: 'start', isRtl: true, preferredWidth: 320 }
    );
    expect(clampedLeft.left).toBe(10);
  });

  it('flips upward cleanly when triggered near bottom composer and preserves titlebar clearance', () => {
    const res = computeFloatingPlacement(
      { left: 80, right: 260, top: 680, bottom: 716, width: 180, height: 36 },
      { width: 1280, height: 768 },
      { align: 'start', isRtl: false, preferredWidth: 340, preferredMaxHeight: 380 }
    );

    expect(res.placement).toBe('top');
    expect(res.top).toBeUndefined();
    expect(res.bottom).toBe(768 - (680 - 6)); // anchored above trigger
    expect(res.maxHeight).toBeLessThanOrEqual(380);
    expect(res.maxHeight).toBeGreaterThanOrEqual(200);
    expect(res.transformOrigin).toBe('left bottom');

    // Tight vertical height between titlebar (topSafeMargin=46) and trigger reduces maxHeight safely
    const tight = computeFloatingPlacement(
      { left: 80, right: 260, top: 220, bottom: 256, width: 180, height: 36 },
      { width: 900, height: 320 },
      { align: 'start', isRtl: false, preferredWidth: 320, preferredMaxHeight: 380 }
    );
    expect(tight.placement).toBe('top');
    // spaceAbove = 220 - 6 - 46 = 168
    expect(tight.maxHeight).toBe(168);
  });

  it('constrains overly wide requested widths inside compact mobile/narrow windows', () => {
    const compact = computeFloatingPlacement(
      { left: 40, right: 200, top: 80, bottom: 112, width: 160, height: 32 },
      { width: 320, height: 600 },
      { preferredWidth: 420, minWidth: 240 }
    );
    expect(compact.width).toBe(300); // 320 - 10*2
    expect(compact.left).toBe(10);
  });

  it('never clips RTL/LTR end-aligned or center-aligned overlays at 1280x720 and 1366x768', () => {
    const rtlComposerEnd = computeFloatingPlacement(
      { left: 1090, right: 1250, top: 640, bottom: 676, width: 160, height: 36 },
      { width: 1280, height: 720 },
      { align: 'end', isRtl: true, preferredWidth: 280, preferredMaxHeight: 360 }
    );
    expect(rtlComposerEnd.placement).toBe('top');
    expect(rtlComposerEnd.left).toBeGreaterThanOrEqual(10);
    expect(rtlComposerEnd.left + rtlComposerEnd.width).toBeLessThanOrEqual(1280 - 10);

    const ltrRightEdge = computeFloatingPlacement(
      { left: 1290, right: 1356, top: 56, bottom: 90, width: 66, height: 34 },
      { width: 1366, height: 768 },
      { align: 'center', isRtl: false, preferredWidth: 260 }
    );
    expect(ltrRightEdge.placement).toBe('bottom');
    expect(ltrRightEdge.left).toBe(1366 - 260 - 10);
  });
});
