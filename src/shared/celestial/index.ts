export {
  CelestialComparisonEngine,
  type CelestialComparisonOptions,
  type ComparisonSlotTarget,
} from './CelestialComparisonEngine';
export {
  CelestialSceneEngine,
  type CelestialSceneOptions,
  type SceneEngineStatus,
} from './CelestialSceneEngine';
export {
  OrbitalShowroomEngine,
  type OrbitalShowroomOptions,
} from './OrbitalShowroomEngine';
export {
  applyShaderUniformsToAssembly,
  buildCelestialBodyAssembly,
  CelestialTextureCache,
  preloadCelestialImage,
  type CelestialBodyAssembly,
  type CelestialTextureUrls,
  type TextureManifestResolver,
} from './body-builder';
export {
  computeOrbitalCameraFraming,
  computeOrbitalSlotPose,
  DEFAULT_ORBITAL_LAYOUT,
  getSlotBaseAngle,
  stepCatalogIndex,
  wrapAngleDelta,
  type OrbitalCameraFraming,
  type OrbitalLayoutConfig,
  type OrbitalSlotPose,
} from './orbital-math';
export {
  mapCharacterStateToEmotion,
  resolveRenderQualityProfile,
  type EffectiveQualityTier,
  type RenderQualityProfile,
  type TextureResolution,
} from './quality';
export { DeepSpaceStarfield } from './starfield';
export {
  createAtmosphereMaterial,
  createSolarCoronaMaterial,
  createSolarSurfaceMaterial,
} from './shaders';
export {
  createCelestialEyeRig,
  type CelestialEyeRig,
} from './eye-system';
export {
  canSurfaceProactiveBubble,
  evaluateCompanionBehavior,
  resolveAnimationForEmotion,
  type BehaviorDirective,
  type CelestialAnimationState,
  type CompanionBehaviorEvent,
} from './behavior-engine';
export { detectMessageEmotion } from './emotion-sense';
export {
  clampOverlayToWorkArea,
  computePatrolGlideDurationMs,
  computeSafePatrolWaypoints,
  computeSmartBubbleLayout,
  DEFAULT_BUBBLE_DELAY_MS,
  DEFAULT_BUBBLE_DURATION_MS,
  DEFAULT_PATROL_RANGE,
  DEFAULT_PATROL_REST_MS,
  DEFAULT_PATROL_SPEED,
  DEFAULT_PET_SIZE,
  easeInOutCubic,
  isAutonomousMovementAllowed,
  MANUAL_INTERACTION_PRIORITY_MS,
  normalizePetSizePreset,
  resolveBubbleSchedule,
  resolvePetWindowMetrics,
  selectNextPatrolTarget,
  type OverlayWindowMetrics,
  type SmartBubbleLayout,
  type WorkAreaRect,
} from './overlay-motion';
export {
  getVisemeEnergy,
  resolveSpeechTelemetrySample,
  smoothTelemetryAmplitude,
  type SpeechTelemetrySample,
} from './speech-telemetry';
