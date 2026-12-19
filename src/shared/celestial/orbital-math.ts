/**
 * Pure Orbital Showroom Carousel Kinematics & Angle Math
 *
 * Keeps camera and UI stationary while positioning celestial catalog entries
 * along an inclined 3D elliptical orbit with shortest-path angular wrapping.
 *
 * @module shared/celestial/orbital-math
 */

export interface OrbitalLayoutConfig {
  radiusX: number;
  radiusZ: number;
  centerZ: number;
  elevationY: number;
  minScale: number;
  maxScale: number;
}

export const DEFAULT_ORBITAL_LAYOUT: OrbitalLayoutConfig = {
  radiusX: 3.65,
  radiusZ: 2.65,
  centerZ: -1.15,
  elevationY: 0.82,
  minScale: 0.34,
  maxScale: 1.32,
};

export interface OrbitalCameraFraming {
  fovDeg: number;
  aspect: number;
  cameraY: number;
  cameraZ: number;
  lookAtY: number;
}

/**
 * Compute dynamic perspective framing from actual stage dimensions so focused
 * hero planets (including Saturn's wide tilted rings and Sun's corona) and
 * flanking orbital neighbors remain comfortably unclipped at any resolution.
 */
export function computeOrbitalCameraFraming(
  stageWidth: number,
  stageHeight: number,
  layout: OrbitalLayoutConfig = DEFAULT_ORBITAL_LAYOUT
): OrbitalCameraFraming {
  const safeW = Math.max(1, stageWidth);
  const safeH = Math.max(1, stageHeight);
  const aspect = Math.max(0.75, Math.min(3.2, safeW / safeH));
  const fovDeg = 35;
  const tanHalfV = Math.tan((fovDeg * Math.PI) / 360);
  const tanHalfH = tanHalfV * aspect;

  const zFront = layout.radiusZ + layout.centerZ;
  const zSide = 0.5 * layout.radiusZ + layout.centerZ;

  // Vertical fit: keep hero (~1.3x maxScale with corona/rings/sub-moon) within ~64% of stage height
  const heroHalfY = layout.maxScale * 1.3;
  const distFrontY = heroHalfY / (0.64 * tanHalfV);

  // Horizontal fit: accommodate foreground Saturn rings and +-60deg flanking globes
  const heroHalfX = Math.max(layout.maxScale * 1.48, 1.9);
  const distFrontX = heroHalfX / (0.62 * tanHalfH);

  const sideScale = layout.minScale + (layout.maxScale - layout.minScale) * Math.pow(0.75, 1.95);
  const sideHalfExtentX = Math.sin(Math.PI / 3) * layout.radiusX + sideScale * 1.05;
  const distSideX = sideHalfExtentX / (0.9 * tanHalfH);

  const cameraZ = Math.max(zFront + distFrontY, zFront + distFrontX, zSide + distSideX);

  return {
    fovDeg,
    aspect,
    cameraY: 0.42,
    cameraZ,
    lookAtY: -0.02,
  };
}

export interface OrbitalSlotPose {
  x: number;
  y: number;
  z: number;
  scale: number;
  frontFactor: number;
  brightness: number;
  angleOffsetRad: number;
}

/**
 * Compute the shortest signed angular delta from `currentRad` to `targetRad` in [-PI, PI].
 */
export function wrapAngleDelta(targetRad: number, currentRad: number): number {
  let diff = (targetRad - currentRad) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Wrap any index circularly across a non-empty catalog length.
 */
export function stepCatalogIndex(currentIndex: number, delta: number, totalCount: number): number {
  if (totalCount <= 0) return 0;
  return (((currentIndex + delta) % totalCount) + totalCount) % totalCount;
}

/**
 * Canonical resting orbital slot angle (in radians) for catalog item `index`.
 */
export function getSlotBaseAngle(index: number, totalCount: number): number {
  if (totalCount <= 0) return 0;
  return (index / totalCount) * Math.PI * 2;
}

/**
 * Compute 3D world position, perspective scale, and depth attenuation for item `index`
 * when the orbital wheel is currently rotated to `wheelAngleRad`.
 */
export function computeOrbitalSlotPose(
  index: number,
  totalCount: number,
  wheelAngleRad: number,
  bodyBaseScale = 1.0,
  layout: OrbitalLayoutConfig = DEFAULT_ORBITAL_LAYOUT
): OrbitalSlotPose {
  const baseAngle = getSlotBaseAngle(index, totalCount);
  const theta = wrapAngleDelta(baseAngle, wheelAngleRad);
  const frontFactor = (Math.cos(theta) + 1) * 0.5;
  const scaleCurve = Math.pow(frontFactor, 1.95);

  // Pull distant rear-orbit entries nicely into upper sky gaps so sin(120°) clears sin(60°) neighbors cleanly
  const horizontalSpread = layout.radiusX * (1 - 0.42 * (1 - frontFactor));
  const x = Math.sin(theta) * horizontalSpread;
  const z = Math.cos(theta) * layout.radiusZ + layout.centerZ;
  // Smoothly elevate back-arc companions along an inclined orbital crescent
  const y = Math.pow(1 - frontFactor, 0.85) * layout.elevationY - 0.05;
  const scale =
    (layout.minScale + (layout.maxScale - layout.minScale) * scaleCurve) * bodyBaseScale;
  const brightness = 0.58 + frontFactor * 0.42;

  return {
    x,
    y,
    z,
    scale,
    frontFactor,
    brightness,
    angleOffsetRad: theta,
  };
}
