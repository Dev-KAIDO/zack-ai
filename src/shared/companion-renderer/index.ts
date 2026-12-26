/**
 * Shared Lightweight Companion Renderer — Barrel Exports & Animation Loop Helper
 *
 * @module shared/companion-renderer
 */

export { drawCompanion, type DrawCompanionParams } from './draw-companion';
export { getPlanetPalette, PLANET_PALETTES, type PlanetVisualPalette } from './planet-palettes';
export {
  computeAutoBlink,
  createCompanionMotionState,
  drawCharacterHands,
  stepCompanionMotion,
  type CharacterHandPose,
  type CompanionHandTarget,
  type CompanionMotionState,
} from './eyes-and-fx';
