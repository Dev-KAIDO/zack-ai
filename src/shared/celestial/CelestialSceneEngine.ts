/**
 * Reusable Data-Driven Three.js Celestial Scene Engine
 *
 * Drives 3D rendering for the Active Companion Stage without framework lock-in
 * so both mainWindow (React) and petWindow (TS) can share one unified WebGL kernel.
 *
 * @module shared/celestial/CelestialSceneEngine
 */

import * as THREE from 'three';
import {
  getCharacterProfile,
  normalizeCharacterId,
  type CelestialCharacterDefinition,
  type CharacterId,
} from '../characters/catalog';
import type { CompanionEmotion, QualityTier } from '../types';
import {
  applyShaderUniformsToAssembly,
  buildCelestialBodyAssembly,
  CelestialTextureCache,
  type CelestialBodyAssembly,
  type TextureManifestResolver,
} from './body-builder';
import {
  resolveRenderQualityProfile,
  type RenderQualityProfile,
} from './quality';
import { DeepSpaceStarfield } from './starfield';

export type SceneEngineStatus =
  | 'initializing'
  | 'ready'
  | 'context-lost'
  | 'fallback-2d'
  | 'disposed';

export interface CelestialSceneOptions {
  characterId?: CharacterId | string;
  emotion?: CompanionEmotion;
  qualityTier?: QualityTier;
  reducedMotion?: boolean;
  compact?: boolean;
  transparentBackground?: boolean;
  cameraDistanceFactor?: number;
  resolveTextures?: TextureManifestResolver;
  onStatusChange?: (status: SceneEngineStatus) => void;
  rendererFactory?: (
    canvas: HTMLCanvasElement,
    profile: RenderQualityProfile
  ) => THREE.WebGLRenderer;
}

export class CelestialSceneEngine {
  private container: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private ambientLight: THREE.AmbientLight;
  private starfield: DeepSpaceStarfield | null = null;

  private bodyPivot: THREE.Group;
  private assembly: CelestialBodyAssembly | null = null;

  private activeProfile: CelestialCharacterDefinition;
  private currentEmotion: CompanionEmotion;
  private qualityProfile: RenderQualityProfile;
  private resolveTextures?: TextureManifestResolver;
  private onStatusChange?: (status: SceneEngineStatus) => void;
  private rendererFactory?: (
    canvas: HTMLCanvasElement,
    profile: RenderQualityProfile
  ) => THREE.WebGLRenderer;
  private transparentBackground: boolean;
  private compact: boolean;
  private cameraDistanceFactor: number;

  private textureCache = new CelestialTextureCache();
  private loadGeneration = 0;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private elapsedSec = 0;
  private paused = false;
  private disposed = false;
  private status: SceneEngineStatus = 'initializing';

  private audioAmplitude = 0;
  private smoothedAudio = 0;
  private smoothedWarmth = 0;
  private smoothedRim = 1.0;
  private smoothedCorona = 1.0;
  private smoothedRotMult = 1.0;
  private orbitOffsetYaw = 0;
  private orbitOffsetPitch = 0;
  private pointerX = 0;
  private pointerY = 0;
  private introScale = 0.85;

  private readonly onContextLost = (event: Event) => {
    event.preventDefault();
    this.stopLoop();
    this.setStatus('context-lost');
  };

  private readonly onContextRestored = () => {
    if (this.disposed) return;
    this.rebuildBodyAssembly();
    this.setStatus('ready');
    this.startLoop();
  };

  constructor(options: CelestialSceneOptions = {}) {
    this.activeProfile = getCharacterProfile(options.characterId);
    this.currentEmotion = options.emotion ?? 'idle';
    this.compact = Boolean(options.compact);
    this.transparentBackground = Boolean(options.transparentBackground);
    this.cameraDistanceFactor = Math.max(1.0, Math.min(2.2, options.cameraDistanceFactor ?? 1.0));
    this.resolveTextures = options.resolveTextures;
    this.onStatusChange = options.onStatusChange;
    this.rendererFactory = options.rendererFactory;
    this.qualityProfile = resolveRenderQualityProfile({
      tier: options.qualityTier ?? 'auto',
      reducedMotion: options.reducedMotion ?? false,
      compact: this.compact,
    });

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120);
    const initialBaseZ = this.compact ? 4.35 : 4.55;
    this.camera.position.set(0, 0.08, initialBaseZ * this.cameraDistanceFactor);

    this.bodyPivot = new THREE.Group();
    this.scene.add(this.bodyPivot);

    this.keyLight = new THREE.DirectionalLight('#fff4e4', 2.45);
    this.keyLight.position.set(4.5, 1.8, 3.2);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight('#6c87b5', 0.42);
    this.fillLight.position.set(-4.0, -1.6, -2.2);
    this.scene.add(this.fillLight);

    this.ambientLight = new THREE.AmbientLight('#9aa8c7', 0.24);
    this.scene.add(this.ambientLight);
  }

  public getStatus(): SceneEngineStatus {
    return this.status;
  }

  public getQualityProfile(): RenderQualityProfile {
    return this.qualityProfile;
  }

  public getActiveCharacterId(): CharacterId {
    return this.activeProfile.id;
  }

  public isDisposed(): boolean {
    return this.disposed;
  }

  private setStatus(next: SceneEngineStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.onStatusChange?.(next);
  }

  public mount(container: HTMLElement): boolean {
    if (this.disposed) return false;
    this.container = container;

    const canvas = document.createElement('canvas');
    canvas.className = 'celestial-webgl-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    this.canvas = canvas;

    try {
      const renderer = this.rendererFactory
        ? this.rendererFactory(canvas, this.qualityProfile)
        : new THREE.WebGLRenderer({
            canvas,
            antialias: this.qualityProfile.antialias,
            alpha: this.transparentBackground,
            powerPreference:
              this.qualityProfile.effectiveTier === 'low' ? 'low-power' : 'high-performance',
          });

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      if (this.transparentBackground) {
        renderer.setClearColor(0x000000, 0);
      } else {
        renderer.setClearColor('#05060a', 1);
      }

      this.renderer = renderer;
    } catch {
      this.canvas = null;
      this.renderer = null;
      this.setStatus('fallback-2d');
      return false;
    }

    canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);

    container.appendChild(canvas);
    this.resize(container.clientWidth || 320, container.clientHeight || 240);

    this.rebuildStarfield();
    this.rebuildBodyAssembly();
    this.setStatus('ready');
    this.renderSingleFrame();
    this.startLoop();
    return true;
  }

  public resize(width: number, height: number): void {
    if (!this.renderer || this.disposed) return;
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const dpr = Math.min(window.devicePixelRatio || 1, this.qualityProfile.maxDpr);

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    if (this.paused || this.qualityProfile.reducedMotion) {
      this.renderSingleFrame();
    }
  }

  public setCharacter(characterId: CharacterId | string): void {
    const normalized = normalizeCharacterId(characterId);
    if (normalized === this.activeProfile.id) return;
    this.activeProfile = getCharacterProfile(normalized);
    this.introScale = 0.86;
    if (!this.disposed && this.renderer) {
      this.rebuildBodyAssembly();
      if (this.paused || this.qualityProfile.reducedMotion) {
        this.renderSingleFrame();
      }
    }
  }

  public setEmotion(emotion: CompanionEmotion): void {
    this.currentEmotion = emotion;
    if (this.paused || this.qualityProfile.reducedMotion) {
      this.applyEmotionToScene(1);
      this.renderSingleFrame();
    }
  }

  public setAudioAmplitude(amplitude: number): void {
    this.audioAmplitude = Number.isFinite(amplitude)
      ? Math.min(Math.max(amplitude, 0), 1)
      : 0;
  }

  public setQuality(tier: QualityTier, reducedMotion?: boolean): void {
    const nextReduced = reducedMotion ?? this.qualityProfile.reducedMotion;
    const nextProfile = resolveRenderQualityProfile({
      tier,
      reducedMotion: nextReduced,
      compact: this.compact,
    });
    const resChanged =
      nextProfile.textureResolution !== this.qualityProfile.textureResolution ||
      nextProfile.sphereSegments !== this.qualityProfile.sphereSegments ||
      nextProfile.enableClouds !== this.qualityProfile.enableClouds ||
      nextProfile.enableAtmosphereShader !== this.qualityProfile.enableAtmosphereShader ||
      nextProfile.enableCorona !== this.qualityProfile.enableCorona ||
      nextProfile.enableSubMoon !== this.qualityProfile.enableSubMoon;
    const starChanged = nextProfile.starCount !== this.qualityProfile.starCount;

    this.qualityProfile = nextProfile;

    if (this.renderer && this.container) {
      this.resize(this.container.clientWidth || 320, this.container.clientHeight || 240);
    }
    if (starChanged && this.renderer) {
      this.rebuildStarfield();
    }
    if (resChanged && this.renderer) {
      this.rebuildBodyAssembly();
    }
    if (nextProfile.reducedMotion) {
      this.stopLoop();
      this.renderSingleFrame();
    } else if (!this.paused && this.status === 'ready') {
      this.startLoop();
    }
  }

  public setReducedMotion(reduced: boolean): void {
    this.setQuality(this.qualityProfile.requestedTier, reduced);
  }

  public setCameraDistanceFactor(factor: number): void {
    const nextFactor = Math.max(1.0, Math.min(2.2, factor));
    if (nextFactor === this.cameraDistanceFactor) return;
    this.cameraDistanceFactor = nextFactor;
    this.updateCameraDistance();
    if (this.paused || this.qualityProfile.reducedMotion) {
      this.renderSingleFrame();
    }
  }

  private updateCameraDistance(): void {
    const baseZ = this.compact
      ? this.activeProfile.visual.rings
        ? 4.72
        : 4.35
      : this.activeProfile.visual.rings
        ? 4.92
        : 4.55;
    this.camera.position.z = baseZ * this.cameraDistanceFactor;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.stopLoop();
    } else if (!this.disposed && this.status === 'ready' && !this.qualityProfile.reducedMotion) {
      this.lastFrameMs = 0;
      this.startLoop();
    } else if (!paused && !this.disposed && this.status === 'ready') {
      this.renderSingleFrame();
    }
  }

  public nudgeOrbit(deltaYawRad: number, deltaPitchRad: number): void {
    this.orbitOffsetYaw = Math.max(-1.8, Math.min(1.8, this.orbitOffsetYaw + deltaYawRad));
    this.orbitOffsetPitch = Math.max(-0.75, Math.min(0.75, this.orbitOffsetPitch + deltaPitchRad));
    if (this.paused || this.qualityProfile.reducedMotion) {
      this.applyRotationStep(0);
      this.renderSingleFrame();
    }
  }

  public setPointerNormalized(nx: number, ny: number): void {
    this.pointerX = Math.max(-1, Math.min(1, nx));
    this.pointerY = Math.max(-1, Math.min(1, ny));
  }

  private rebuildStarfield(): void {
    if (this.starfield) {
      this.scene.remove(this.starfield.group);
      this.starfield.dispose();
      this.starfield = null;
    }
    if (this.transparentBackground) return;
    this.starfield = new DeepSpaceStarfield(this.qualityProfile.starCount);
    this.scene.add(this.starfield.group);
  }

  private rebuildBodyAssembly(): void {
    this.loadGeneration += 1;
    const gen = this.loadGeneration;

    if (this.assembly) {
      this.bodyPivot.remove(this.assembly.root);
      this.assembly.dispose();
      this.assembly = null;
    }

    const def = this.activeProfile;
    this.updateCameraDistance();

    if (def.visual.emission) {
      this.keyLight.intensity = 1.1;
      this.ambientLight.intensity = 0.45;
    } else {
      this.keyLight.intensity = def.id === 'moon' ? 2.65 : 2.35;
      this.ambientLight.intensity = def.id === 'moon' ? 0.14 : 0.24;
    }

    this.assembly = buildCelestialBodyAssembly({
      profile: def,
      quality: this.qualityProfile,
      keyLightDirection: this.keyLight.position,
      textureCache: this.textureCache,
      resolveTextures: this.resolveTextures,
      isStale: () => this.disposed || gen !== this.loadGeneration,
      onTextureReady: () => {
        if (this.paused || this.qualityProfile.reducedMotion) {
          this.renderSingleFrame();
        }
      },
    });
    this.bodyPivot.add(this.assembly.root);

    this.applyEmotionToScene(1);
    this.bodyPivot.scale.setScalar(def.visual.scale * this.introScale);
  }

  private applyEmotionToScene(lerpFactor: number): void {
    const emoProfile =
      this.activeProfile.emotionVisuals[this.currentEmotion] ??
      this.activeProfile.emotionVisuals.idle;

    this.smoothedWarmth += (emoProfile.lightWarmth - this.smoothedWarmth) * lerpFactor;
    this.smoothedRim += (emoProfile.rimIntensity - this.smoothedRim) * lerpFactor;
    this.smoothedCorona += (emoProfile.coronaMultiplier - this.smoothedCorona) * lerpFactor;
    this.smoothedRotMult += (emoProfile.rotationMultiplier - this.smoothedRotMult) * lerpFactor;
    this.smoothedAudio += (this.audioAmplitude - this.smoothedAudio) * Math.min(1, lerpFactor * 2.5);

    if (!this.assembly) return;
    applyShaderUniformsToAssembly({
      assembly: this.assembly,
      elapsedSec: this.elapsedSec,
      reducedMotion: this.qualityProfile.reducedMotion,
      emotionProfile: emoProfile,
      warmth: this.smoothedWarmth,
      rimMultiplier: this.smoothedRim,
      coronaMultiplier: this.smoothedCorona,
      audioLevel: this.smoothedAudio,
      emotion: this.currentEmotion,
      pointerX: this.pointerX,
      pointerY: this.pointerY,
      blinkEnabled: !this.paused,
    });
  }

  private applyRotationStep(dtSec: number): void {
    const def = this.activeProfile;
    const reduced = this.qualityProfile.reducedMotion;

    if (this.assembly && !reduced) {
      this.assembly.spinGroup.rotation.y +=
        def.visual.rotationSpeed * this.smoothedRotMult * dtSec;
      if (this.assembly.cloudMesh && def.visual.clouds) {
        this.assembly.cloudMesh.rotation.y +=
          def.visual.rotationSpeed *
          def.visual.clouds.speedMultiplier *
          this.smoothedRotMult *
          dtSec;
      }
      if (this.assembly.subMoonPivot && def.visual.subMoon) {
        this.assembly.subMoonPivot.rotation.y += def.visual.subMoon.orbitSpeed * dtSec;
      }
      if (this.assembly.orbitalAccentPivot && def.visual.orbitalAccent) {
        this.assembly.orbitalAccentPivot.rotation.y += def.visual.orbitalAccent.speed * dtSec;
      }
    }

    if (!reduced && dtSec > 0) {
      this.orbitOffsetYaw *= Math.max(0, 1 - dtSec * 0.45);
      this.orbitOffsetPitch *= Math.max(0, 1 - dtSec * 0.45);
    }

    this.bodyPivot.rotation.y = this.orbitOffsetYaw + this.pointerX * 0.06;
    this.bodyPivot.rotation.x = this.orbitOffsetPitch + this.pointerY * 0.04;

    if (this.introScale < 1) {
      this.introScale = reduced ? 1 : Math.min(1, this.introScale + dtSec * 1.8);
      const eased = 1 - Math.pow(1 - this.introScale, 3);
      this.bodyPivot.scale.setScalar(def.visual.scale * eased);
    } else {
      this.bodyPivot.scale.setScalar(def.visual.scale);
    }
  }

  private renderSingleFrame(): void {
    if (!this.renderer || this.disposed) return;
    this.renderer.render(this.scene, this.camera);
  }

  private startLoop(): void {
    if (this.rafId !== null || this.paused || this.disposed) return;
    if (this.qualityProfile.reducedMotion) return;

    const tick = (nowMs: number) => {
      if (this.disposed || this.paused || this.status !== 'ready') {
        this.rafId = null;
        return;
      }

      if (this.lastFrameMs === 0) {
        this.lastFrameMs = nowMs;
      }
      const deltaMs = nowMs - this.lastFrameMs;
      const minFrameMs = 1000 / this.qualityProfile.fpsCap;

      if (deltaMs >= minFrameMs) {
        const dtSec = Math.min(deltaMs / 1000, 0.1);
        this.lastFrameMs = nowMs;
        this.elapsedSec += dtSec;

        this.applyEmotionToScene(Math.min(1, dtSec * 5.0));
        this.applyRotationStep(dtSec);
        this.starfield?.update(
          this.elapsedSec,
          this.pointerX,
          this.pointerY,
          this.qualityProfile.reducedMotion
        );
        this.renderSingleFrame();
      }

      this.rafId = window.requestAnimationFrame(tick);
    };

    this.rafId = window.requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastFrameMs = 0;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    this.loadGeneration += 1;

    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
      this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    }

    if (this.assembly) {
      this.bodyPivot.remove(this.assembly.root);
      this.assembly.dispose();
      this.assembly = null;
    }
    this.bodyPivot.clear();

    if (this.starfield) {
      this.scene.remove(this.starfield.group);
      this.starfield.dispose();
      this.starfield = null;
    }

    this.textureCache.disposeAll();

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }

    if (this.canvas?.parentElement) {
      this.canvas.parentElement.removeChild(this.canvas);
    }
    this.canvas = null;
    this.container = null;
    this.setStatus('disposed');
  }
}
