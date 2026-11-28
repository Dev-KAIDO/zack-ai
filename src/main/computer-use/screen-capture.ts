/**
 * Screen Capture Adapter — Permission-gated Electron `desktopCapturer` wrapper.
 *
 * Only lists user-selectable windows/displays and captures when explicitly
 * triggered by a one-time user snapshot or active observation session.
 *
 * @module main/computer-use/screen-capture
 */

import { desktopCapturer } from 'electron';
import type { CaptureSourceInfo } from '../../shared/types';

export interface RawSnapshot {
  sourceId: string;
  sourceName: string;
  imageDataUrl: string;
  imageBase64: string;
  width: number;
  height: number;
}

const EXCLUDED_WINDOW_TITLES = new Set(['Zack Pet']);

/**
 * List available user-selectable windows and screens with preview thumbnails.
 */
export async function listCaptureSources(): Promise<CaptureSourceInfo[]> {
  const sources = await desktopCapturer.getSources({
    types: ['window', 'screen'],
    thumbnailSize: { width: 320, height: 180 },
    fetchWindowIcons: false,
  });

  return sources
    .filter((s) => !EXCLUDED_WINDOW_TITLES.has(s.name) && !s.thumbnail.isEmpty())
    .map((s) => ({
      id: s.id,
      name: s.name || s.id,
      type: s.id.startsWith('screen:') ? ('screen' as const) : ('window' as const),
      thumbnailDataUrl: s.thumbnail.toDataURL(),
    }));
}

/**
 * Capture a single high-resolution PNG snapshot of a specific user-approved sourceId.
 */
export async function captureSourceSnapshot(sourceId: string): Promise<RawSnapshot> {
  if (!sourceId.trim()) {
    throw new Error('معرّف النافذة أو الشاشة غير صالح.');
  }

  const targetType = sourceId.startsWith('screen:') ? 'screen' : 'window';
  const sources = await desktopCapturer.getSources({
    types: [targetType],
    thumbnailSize: { width: 1600, height: 1000 },
    fetchWindowIcons: false,
  });

  const match = sources.find((s) => s.id === sourceId);
  if (!match || match.thumbnail.isEmpty()) {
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
