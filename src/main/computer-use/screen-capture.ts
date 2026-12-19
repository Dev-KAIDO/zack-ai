/**
 * Screen Capture Adapter — Permission-gated Electron `desktopCapturer` wrapper.
 *
 * Only lists user-selectable windows/displays and captures when explicitly
 * triggered by a one-time user snapshot or active observation session.
 *
 * @module main/computer-use/screen-capture
 */

import { BrowserWindow, desktopCapturer } from 'electron';
import type { CaptureSourceInfo } from '../../shared/types';

export interface RawSnapshot {
  sourceId: string;
  sourceName: string;
  imageDataUrl: string;
  imageBase64: string;
  width: number;
  height: number;
}

const EXCLUDED_WINDOW_TITLES = new Set(['zack pet', 'zack ai']);

/**
 * Resolve Electron `BrowserWindow` media source IDs owned by Zack AI itself
 * so screen listing & capture never targets Zack's own companion or app windows.
 */
export function getOwnWindowSourceIds(): Set<string> {
  const ownIds = new Set<string>();
  try {
    const wins = BrowserWindow?.getAllWindows?.();
    if (Array.isArray(wins)) {
      for (const w of wins) {
        if (!w.isDestroyed() && typeof w.getMediaSourceId === 'function') {
          ownIds.add(w.getMediaSourceId());
        }
      }
    }
  } catch {
    // BrowserWindow may be unavailable in isolated unit test mocks
  }
  return ownIds;
}

export function isExcludedCaptureSource(
  source: { id?: string; name?: string },
  ownWindowIds?: ReadonlySet<string>
): boolean {
  if (source.id && ownWindowIds?.has(source.id)) {
    return true;
  }
  const normalizedName = (source.name ?? '').trim().toLowerCase();
  return EXCLUDED_WINDOW_TITLES.has(normalizedName);
}

/**
 * List available user-selectable windows and screens with preview thumbnails.
 */
export async function listCaptureSources(): Promise<CaptureSourceInfo[]> {
  const ownIds = getOwnWindowSourceIds();
  const sources = await desktopCapturer.getSources({
    types: ['window', 'screen'],
    thumbnailSize: { width: 320, height: 180 },
    fetchWindowIcons: false,
  });

  return sources
    .filter((s) => !isExcludedCaptureSource(s, ownIds) && !s.thumbnail.isEmpty())
    .map((s) => ({
      id: s.id,
      name: s.name || s.id,
      type: s.id.startsWith('screen:') ? ('screen' as const) : ('window' as const),
      thumbnailDataUrl: s.thumbnail.toDataURL(),
    }))
    .sort((a, b) => {
      if (a.type === b.type) return 0;
      return a.type === 'window' ? -1 : 1;
    });
}

/**
 * Capture a single high-resolution PNG snapshot of a specific user-approved sourceId.
 */
export async function captureSourceSnapshot(sourceId: string): Promise<RawSnapshot> {
  if (!sourceId.trim()) {
    throw new Error('معرّف النافذة أو الشاشة غير صالح.');
  }

  const ownIds = getOwnWindowSourceIds();
  if (ownIds.has(sourceId)) {
    throw new Error('لا يمكن التقاط نافذة Zack نفسها لأسباب الخصوصية.');
  }

  const targetType = sourceId.startsWith('screen:') ? 'screen' : 'window';
  const sources = await desktopCapturer.getSources({
    types: [targetType],
    thumbnailSize: { width: 1600, height: 1000 },
    fetchWindowIcons: false,
  });

  const match = sources.find((s) => s.id === sourceId);
  if (!match || isExcludedCaptureSource(match, ownIds) || match.thumbnail.isEmpty()) {
    throw new Error('تعذر التقاط النافذة أو الشاشة المحددة. تأكد أنها ما زالت مفتوحة ومرئية.');
  }

  const size = match.thumbnail.getSize();
  const pngBuffer = match.thumbnail.toPNG();

  return {
    sourceId: match.id,
    sourceName: match.name || match.id,
    imageDataUrl: `data:image/png;base64,${pngBuffer.toString('base64')}`,
    imageBase64: pngBuffer.toString('base64'),
    width: size.width,
    height: size.height,
  };
}
