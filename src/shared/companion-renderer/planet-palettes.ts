/**
 * Visual palette & feature descriptors for all 10 Solar System companions
 * shared across the 3 lightweight Canvas2D render styles (voxel, glass, soft).
 *
 * Truthfulness invariant:
 *  - Mars strictly has `hasRing: false` (never renders planetary rings).
 *  - Saturn & Uranus render distinct angled translucent rings.
 *
 * @module shared/companion-renderer/planet-palettes
 */

import type { CharacterId } from '../characters/catalog';

export interface PlanetVisualPalette {
  id: CharacterId;
  light: string;
  mid: string;
  dark: string;
  rim: string;
  glow: string;
  accent: string;
  detailA: string;
  detailB: string;
  cheek: string;
  voxelEye: string;
  voxelEyeDark: boolean;
  glassBezel: string;
  glassEyeGlow: string;
  glassEyeCore: string;
  softEye: string;
  hasRing: boolean;
  ringColor?: string;
  ringRim?: string;
  ringTiltRad?: number;
  ringOuterScale?: number;
  ringInnerScale?: number;
  ringThickness?: number;
  hasCorona?: boolean;
  hasContinents?: boolean;
  hasCraters?: boolean;
  hasBands?: boolean;
  hasRedSpot?: boolean;
  hasSwirls?: boolean;
  hasClouds?: boolean;
  hasFrost?: boolean;
  hasDust?: boolean;
  hasAurora?: boolean;
  voxelCount: number;
}

export const PLANET_PALETTES: Record<CharacterId, PlanetVisualPalette> = {
  sun: {
    id: 'sun',
    light: '#fff1ad',
    mid: '#f7b742',
    dark: '#c95c16',
    rim: '#ffe794',
    glow: 'rgba(255, 186, 66, 0.55)',
    accent: '#ffd86b',
    detailA: '#ffe58f',
    detailB: '#d9721e',
    cheek: 'rgba(255, 128, 92, 0.34)',
    voxelEye: '#26150a',
    voxelEyeDark: true,
    glassBezel: 'rgba(42, 18, 6, 0.72)',
    glassEyeGlow: 'rgba(255, 240, 178, 0.85)',
    glassEyeCore: '#fff9df',
    softEye: '#2d190c',
    hasRing: false,
    hasCorona: true,
    voxelCount: 16,
  },
  mercury: {
    id: 'mercury',
    light: '#d8dee8',
    mid: '#9aa2b0',
    dark: '#4d5462',
    rim: '#e4e9f2',
    glow: 'rgba(190, 200, 218, 0.32)',
    accent: '#eef2f8',
    detailA: '#7a8291',
    detailB: '#bcc4d1',
    cheek: 'rgba(232, 165, 165, 0.25)',
    voxelEye: '#1c212b',
    voxelEyeDark: true,
    glassBezel: 'rgba(16, 20, 28, 0.78)',
    glassEyeGlow: 'rgba(235, 242, 255, 0.82)',
    glassEyeCore: '#f8fbff',
    softEye: '#222833',
    hasRing: false,
    hasCraters: true,
    voxelCount: 16,
  },
  venus: {
    id: 'venus',
    light: '#fff1cc',
    mid: '#e6c280',
    dark: '#9f7539',
    rim: '#ffe9b8',
    glow: 'rgba(240, 202, 126, 0.4)',
    accent: '#ffe8b5',
    detailA: '#f5dcaa',
    detailB: '#c59753',
    cheek: 'rgba(242, 148, 122, 0.28)',
    voxelEye: '#2b1d0d',
    voxelEyeDark: true,
    glassBezel: 'rgba(38, 26, 12, 0.74)',
    glassEyeGlow: 'rgba(255, 236, 185, 0.85)',
    glassEyeCore: '#fff8e6',
    softEye: '#332210',
    hasRing: false,
    hasSwirls: true,
    hasClouds: true,
    voxelCount: 16,
  },
  moon: {
    id: 'moon',
    light: '#f5f6fa',
    mid: '#c8cdd6',
    dark: '#6e7582',
    rim: '#ffffff',
    glow: 'rgba(225, 232, 245, 0.34)',
    accent: '#f0f3fa',
    detailA: '#99a0ad',
    detailB: '#dde1e8',
    cheek: 'rgba(224, 172, 176, 0.22)',
    voxelEye: '#1d222c',
    voxelEyeDark: true,
    glassBezel: 'rgba(20, 24, 34, 0.72)',
    glassEyeGlow: 'rgba(244, 248, 255, 0.88)',
    glassEyeCore: '#ffffff',
    softEye: '#262b36',
    hasRing: false,
    hasCraters: true,
    voxelCount: 16,
  },
  earth: {
    id: 'earth',
    light: '#74c6ff',
    mid: '#2d79cf',
    dark: '#0f2d68',
    rim: '#9be4ff',
    glow: 'rgba(82, 182, 255, 0.45)',
    accent: '#8cf0d8',
    detailA: '#55c27b',
    detailB: '#f2f7ff',
    cheek: 'rgba(255, 148, 168, 0.26)',
    voxelEye: '#fefefe',
    voxelEyeDark: false,
    glassBezel: 'rgba(6, 16, 36, 0.82)',
    glassEyeGlow: 'rgba(176, 236, 255, 0.88)',
    glassEyeCore: '#effcff',
    softEye: '#172338',
    hasRing: false,
    hasContinents: true,
    hasClouds: true,
    hasAurora: true,
    voxelCount: 16,
  },
  mars: {
    id: 'mars',
    light: '#f59c76',
    mid: '#d16241',
    dark: '#6e281a',
    rim: '#ffb996',
    glow: 'rgba(228, 108, 72, 0.38)',
    accent: '#ffb38a',
    detailA: '#9d3e27',
    detailB: '#eb8861',
    cheek: 'rgba(255, 192, 152, 0.26)',
    voxelEye: '#fff3e8',
    voxelEyeDark: false,
    glassBezel: 'rgba(38, 14, 10, 0.78)',
    glassEyeGlow: 'rgba(255, 198, 152, 0.86)',
    glassEyeCore: '#fff2e3',
    softEye: '#2e1610',
    hasRing: false,
    hasCraters: true,
    hasDust: true,
    voxelCount: 16,
  },
  jupiter: {
    id: 'jupiter',
    light: '#f7e0be',
    mid: '#cc8f5e',
    dark: '#6b3e24',
    rim: '#ffd9ad',
    glow: 'rgba(222, 164, 108, 0.38)',
    accent: '#f0b884',
    detailA: '#f2dcc2',
    detailB: '#c85b42',
    cheek: 'rgba(255, 144, 128, 0.26)',
    voxelEye: '#2b190f',
    voxelEyeDark: true,
    glassBezel: 'rgba(34, 20, 12, 0.78)',
    glassEyeGlow: 'rgba(255, 224, 178, 0.84)',
    glassEyeCore: '#fff5e3',
    softEye: '#2d1a0f',
    hasRing: false,
    hasBands: true,
    hasRedSpot: true,
    voxelCount: 16,
  },
  saturn: {
    id: 'saturn',
    light: '#fae6b1',
    mid: '#d9b16a',
    dark: '#7d5b28',
    rim: '#fff0c7',
    glow: 'rgba(232, 194, 118, 0.42)',
    accent: '#ffe3a3',
    detailA: '#f0d8a0',
    detailB: '#b48742',
    cheek: 'rgba(242, 152, 122, 0.26)',
    voxelEye: '#2a1c0c',
    voxelEyeDark: true,
    glassBezel: 'rgba(34, 24, 10, 0.78)',
    glassEyeGlow: 'rgba(255, 232, 172, 0.86)',
    glassEyeCore: '#fff8e0',
    softEye: '#2e1f0e',
    hasRing: true,
    ringColor: '#edd7a6',
    ringRim: '#fff2d0',
    ringTiltRad: -0.26,
    ringOuterScale: 1.66,
    ringInnerScale: 1.18,
    ringThickness: 0.26,
    hasBands: true,
    voxelCount: 16,
  },
  uranus: {
    id: 'uranus',
    light: '#d8fbff',
    mid: '#79d0dc',
    dark: '#2f7282',
    rim: '#e0fcff',
    glow: 'rgba(136, 228, 240, 0.42)',
    accent: '#baf7ff',
    detailA: '#a7ebf2',
    detailB: '#53aebf',
    cheek: 'rgba(255, 162, 184, 0.26)',
    voxelEye: '#133138',
    voxelEyeDark: true,
    glassBezel: 'rgba(12, 34, 42, 0.78)',
    glassEyeGlow: 'rgba(196, 248, 255, 0.9)',
    glassEyeCore: '#f2feff',
    softEye: '#14333b',
    hasRing: true,
    ringColor: '#b5f0f5',
    ringRim: '#ebfdff',
    ringTiltRad: -0.32,
    ringOuterScale: 1.54,
    ringInnerScale: 1.24,
    ringThickness: 0.14,
    hasFrost: true,
    voxelCount: 16,
  },
  neptune: {
    id: 'neptune',
    light: '#86b8ff',
    mid: '#3162c4',
    dark: '#11225c',
    rim: '#82d8ff',
    glow: 'rgba(84, 146, 255, 0.45)',
    accent: '#6ee7ff',
    detailA: '#5b8ef0',
    detailB: '#214296',
    cheek: 'rgba(255, 146, 178, 0.22)',
    voxelEye: '#f2fbff',
    voxelEyeDark: false,
    glassBezel: 'rgba(8, 16, 44, 0.82)',
    glassEyeGlow: 'rgba(132, 208, 255, 0.9)',
    glassEyeCore: '#eff9ff',
    softEye: '#0e1938',
    hasRing: false,
    hasSwirls: true,
    hasFrost: true,
    voxelCount: 16,
  },
};

export function getPlanetPalette(id: CharacterId): PlanetVisualPalette {
  return PLANET_PALETTES[id] ?? PLANET_PALETTES.earth;
}
