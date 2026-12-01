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
  type CelestialBodyAssembly,
  type CelestialTextureUrls,
  type TextureManifestResolver,
} from './body-builder';
export {
  computeOrbitalSlotPose,
  DEFAULT_ORBITAL_LAYOUT,
  getSlotBaseAngle,
  stepCatalogIndex,
  wrapAngleDelta,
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
  canSurfaceProactiveBubble,
  evaluateCompanionBehavior,
  resolveAnimationForEmotion,
  type BehaviorDirective,
  type CelestialAnimationState,
  type CompanionBehaviorEvent,
} from './behavior-engine';
export {
  getVisemeEnergy,
  resolveSpeechTelemetrySample,
  smoothTelemetryAmplitude,
  type SpeechTelemetrySample,
} from './speech-telemetry';
