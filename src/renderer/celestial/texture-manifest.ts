/**
 * Celestial Texture Manifest — Local bundled CC-BY-4.0 WebP maps
 * (Solar System Scope, sourced from NASA elevation & mission imagery).
 *
 * Asset provenance, license terms, and SHA-256 checksums live in `docs/assets/ASSET_SOURCES.md`.
 *
 * @module renderer/celestial/texture-manifest
 */

import type { CelestialTextureUrls, TextureResolution } from '../../shared/celestial';
import { preloadCelestialImage } from '../../shared/celestial/body-builder';

import sun2k from '../assets/celestial/sun/albedo_2k.webp';
import sun1k from '../assets/celestial/sun/albedo_1k.webp';
import sun512 from '../assets/celestial/sun/albedo_512.webp';

import moon2k from '../assets/celestial/moon/albedo_2k.webp';
import moon1k from '../assets/celestial/moon/albedo_1k.webp';
import moon512 from '../assets/celestial/moon/albedo_512.webp';

import earth2k from '../assets/celestial/earth/albedo_2k.webp';
import earth1k from '../assets/celestial/earth/albedo_1k.webp';
import earth512 from '../assets/celestial/earth/albedo_512.webp';
import earthNormal1k from '../assets/celestial/earth/normal_1k.webp';
import earthRoughness1k from '../assets/celestial/earth/roughness_1k.webp';
import earthClouds1k from '../assets/celestial/earth/clouds_1k.webp';
import earthNight1k from '../assets/celestial/earth/night_1k.webp';

import mars2k from '../assets/celestial/mars/albedo_2k.webp';
import mars1k from '../assets/celestial/mars/albedo_1k.webp';
import mars512 from '../assets/celestial/mars/albedo_512.webp';

import saturn2k from '../assets/celestial/saturn/albedo_2k.webp';
import saturn1k from '../assets/celestial/saturn/albedo_1k.webp';
import saturn512 from '../assets/celestial/saturn/albedo_512.webp';
import saturnRing1k from '../assets/celestial/saturn/ring_1k.webp';

import neptune2k from '../assets/celestial/neptune/albedo_2k.webp';
import neptune1k from '../assets/celestial/neptune/albedo_1k.webp';
import neptune512 from '../assets/celestial/neptune/albedo_512.webp';

interface TextureSetEntry {
  albedo: Record<TextureResolution, string>;
  normal?: string;
  roughness?: string;
  clouds?: string;
  night?: string;
  ringAlpha?: string;
}

const TEXTURE_MANIFEST: Record<string, TextureSetEntry> = {
  sun: {
    albedo: { '2k': sun2k, '1k': sun1k, '512': sun512 },
  },
  moon: {
    albedo: { '2k': moon2k, '1k': moon1k, '512': moon512 },
  },
  earth: {
    albedo: { '2k': earth2k, '1k': earth1k, '512': earth512 },
    normal: earthNormal1k,
    roughness: earthRoughness1k,
    clouds: earthClouds1k,
    night: earthNight1k,
  },
  mars: {
    albedo: { '2k': mars2k, '1k': mars1k, '512': mars512 },
  },
  saturn: {
    albedo: { '2k': saturn2k, '1k': saturn1k, '512': saturn512 },
    ringAlpha: saturnRing1k,
  },
  neptune: {
    albedo: { '2k': neptune2k, '1k': neptune1k, '512': neptune512 },
  },
};

export function resolveCelestialTextures(
  textureSet: string,
  resolution: TextureResolution = '1k'
): CelestialTextureUrls | null {
  const entry = TEXTURE_MANIFEST[textureSet];
  if (!entry) return null;

  return {
    albedo: entry.albedo[resolution] ?? entry.albedo['1k'],
    normal: resolution === '512' ? undefined : entry.normal,
    roughness: resolution === '512' ? undefined : entry.roughness,
    clouds: resolution === '512' ? undefined : entry.clouds,
    night: resolution === '512' ? undefined : entry.night,
    ringAlpha: entry.ringAlpha,
  };
}

/**
 * Resolve a lightweight 512px equirectangular preview URL for 2D WebGL fallbacks
 * and compact surface thumbnails.
 */
export function getCelestialPreviewImageUrl(textureSet: string): string | null {
  return TEXTURE_MANIFEST[textureSet]?.albedo['512'] ?? null;
}

let preloadStarted = false;

/**
 * Quietly pre-decode celestial WebP assets in Chromium memory so Showroom and Compare-6
 * render textured globes immediately on Frame 0 instead of brief solid matte spheres.
 */
export function preloadAllCelestialTextures(): void {
  if (preloadStarted || typeof Image === 'undefined') return;
  preloadStarted = true;
  // Prioritize Earth hero first, then remaining 5 companions' 512 + 1k maps immediately
  const order = ['earth', 'moon', 'mars', 'saturn', 'neptune', 'sun'];
  const urls: string[] = [];
  for (const key of order) {
    const entry = TEXTURE_MANIFEST[key];
    if (!entry) continue;
    urls.push(entry.albedo['512'], entry.albedo['1k']);
    if (entry.clouds) urls.push(entry.clouds);
    if (entry.normal) urls.push(entry.normal);
    if (entry.roughness) urls.push(entry.roughness);
    if (entry.night) urls.push(entry.night);
    if (entry.ringAlpha) urls.push(entry.ringAlpha);
  }
  for (const url of urls) {
    void preloadCelestialImage(url);
  }
}
