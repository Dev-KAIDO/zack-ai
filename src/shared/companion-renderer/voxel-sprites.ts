/**
 * Authentic Bundled 3D MagicaVoxel Planet Sprites (100% Offline, 138 KB Total)
 *
 * Uses the exact studio-rendered WebP assets approved by the user (`media_1798143067841_bb033ab2.jpg`),
 * cleanly extracted with transparent alpha matting and cached `HTMLImageElement` instances so
 * both the Main Window (Studio / Chat) and Desktop Pet Overlay render at effortless 60fps.
 *
 * @module shared/companion-renderer/voxel-sprites
 */

import type { CharacterId } from '../characters/catalog';
import { toZeroAlpha } from './eyes-and-fx';

import sunUrl from '../../renderer/assets/voxel-planets/sun.webp';
import mercuryUrl from '../../renderer/assets/voxel-planets/mercury.webp';
import venusUrl from '../../renderer/assets/voxel-planets/venus.webp';
import earthUrl from '../../renderer/assets/voxel-planets/earth.webp';
import moonUrl from '../../renderer/assets/voxel-planets/moon.webp';
import marsUrl from '../../renderer/assets/voxel-planets/mars.webp';
import jupiterUrl from '../../renderer/assets/voxel-planets/jupiter.webp';
import saturnUrl from '../../renderer/assets/voxel-planets/saturn.webp';
import uranusUrl from '../../renderer/assets/voxel-planets/uranus.webp';
import neptuneUrl from '../../renderer/assets/voxel-planets/neptune.webp';

const SPRITE_URLS: Record<CharacterId, string> = {
  sun: sunUrl,
  mercury: mercuryUrl,
  venus: venusUrl,
  earth: earthUrl,
  moon: moonUrl,
  mars: marsUrl,
  jupiter: jupiterUrl,
  saturn: saturnUrl,
  uranus: uranusUrl,
  neptune: neptuneUrl,
};

// Scale factor relative to `radius` so spheres stay optically balanced across rings & solar rays
const SPRITE_SCALE: Record<CharacterId, number> = {
  sun: 2.78,
  mercury: 2.18,
  venus: 2.18,
  earth: 2.26,
  moon: 2.12,
  mars: 2.18,
  jupiter: 2.22,
  saturn: 2.95,
  uranus: 2.68,
  neptune: 2.18,
};

const imageCache = new Map<CharacterId, HTMLImageElement>();

function getSpriteImage(id: CharacterId): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const existing = imageCache.get(id);
  if (existing) return existing;
  const url = SPRITE_URLS[id] ?? SPRITE_URLS.earth;
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  imageCache.set(id, img);
  return img;
}

/**
 * Eagerly decode all 10 tiny bundled voxel planet WebPs (~138 KB total)
 * so reduced-motion frames and 20px chat avatars render immediately on paint.
 */
export function preloadAllVoxelSprites(): void {
  if (typeof Image === 'undefined') return;
  for (const id of Object.keys(SPRITE_URLS) as CharacterId[]) {
    getSpriteImage(id);
  }
}

preloadAllVoxelSprites();

/**
 * Draw the authentic MagicaVoxel WebP sprite with live pulsing ambient bloom behind it.
 * Returns `true` if the sprite image is loaded and drawn, `false` while decoding or in Node mocks.
 */
export function drawVoxelSprite(
  ctx: CanvasRenderingContext2D,
  id: CharacterId,
  cx: number,
  cy: number,
  radius: number,
  glowColor: string,
  timeSec: number,
  reducedMotion: boolean,
  glowStrength = 0
): boolean {
  const t = reducedMotion ? 0 : timeSec;

  // Interactive outer bloom: stays calm/clean when resting idle on desktop icons,
  // and blooms brightly when hovering, clicking, speaking, or emotionally reacting!
  if (glowStrength > 0.02) {
    const isSun = id === 'sun';
    const bloomPulse = isSun ? 1 + Math.sin(t * 2.6) * 0.07 : 1 + Math.sin(t * 1.8) * 0.04;
    const bloomR = radius * (isSun ? 1.56 : 1.36) * bloomPulse;
    const bloom = ctx.createRadialGradient(cx, cy, radius * 0.28, cx, cy, bloomR);
    const bloomColor = isSun ? 'rgba(255, 198, 68, 0.56)' : glowColor;
    bloom.addColorStop(0, bloomColor);
    bloom.addColorStop(1, toZeroAlpha(bloomColor));
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, glowStrength));
    ctx.fillStyle = bloom;
    ctx.beginPath();
    ctx.arc(cx, cy, bloomR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const img = getSpriteImage(id);
  if (img && img.complete && img.naturalWidth > 0) {
    const drawSize = radius * (SPRITE_SCALE[id] ?? 2.2);
    ctx.drawImage(img, cx - drawSize / 2, cy - drawSize / 2, drawSize, drawSize);
    return true;
  }

  return false;
}
