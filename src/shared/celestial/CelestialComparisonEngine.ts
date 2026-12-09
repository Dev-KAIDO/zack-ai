/**
 * Shared Single-Context 3D Comparison Engine.
 *
 * Renders all 6 solar-system companions sequentially onto per-card 2D display
 * canvases using ONE shared WebGLRenderer, ONE PerspectiveCamera, identical
 * lighting, and a single CelestialTextureCache — guaranteeing exact distance &
 * shader parity without exhausting Chromium's concurrent WebGL context limit.
 *
 * @module shared/celestial/CelestialComparisonEngine
 */

import * as THREE from 'three';
import {
  CHARACTER_CATALOG,
  type CharacterId,
  type CelestialCharacterDefinition,
} from '../characters/catalog';
import type { CompanionEmotion, QualityTier } from '../types';
import {
  applyShaderUniformsToAssembly,
  buildCelestialBodyAssembly,
  CelestialTextureCache,
  type CelestialBodyAssembly,
  type TextureManifestResolver,
} from './body-builder';
import type { SceneEngineStatus } from './CelestialSceneEngine';
import { resolveRenderQualityProfile, type RenderQualityProfile } from './quality';
import { DeepSpaceStarfield } from './starfield';

export interface CelestialComparisonOptions {
  catalog?: CelestialCharacterDefinition[];
  emotion?: CompanionEmotion;
  qualityTier?: QualityTier;
  reducedMotion?: boolean;
  resolveTextures?: TextureManifestResolver;
  onStatusChange?: (status: SceneEngineStatus) => void;
  rendererFactory?: (
    canvas: HTMLCanvasElement,
    profile: RenderQualityProfile
  ) => THREE.WebGLRenderer;
}

export interface ComparisonSlotTarget {
  characterId: CharacterId;
  canvas: HTMLCanvasElement;
}

export class CelestialComparisonEngine {
  private readonly catalog: CelestialCharacterDefinition[];
  private offscreenCanvas: HTMLCanvasElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private starfield: DeepSpaceStarfield | null = null;

  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private ambientLight: THREE.AmbientLight;

  private assemblies: CelestialBodyAssembly[] = [];
  private targets = new Map<CharacterId, HTMLCanvasElement>();
  private textureCache = new CelestialTextureCache();
  private resolveTextures?: TextureManifestResolver;
  private onStatusChange?: (status: SceneEngineStatus) => void;
  private rendererFactory?: (
    canvas: HTMLCanvasElement,
    profile: RenderQualityProfile
  ) => THREE.WebGLRenderer;

  private qualityProfile: RenderQualityProfile;
  private currentEmotion: CompanionEmotion;
  private status: SceneEngineStatus = 'initializing';
  private disposed = false;
  private paused = false;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private elapsedSec = 0;
  private loadGeneration = 0;
  private slotWidth = 260;
  private slotHeight = 160;

  private readonly onContextLost = (ev: Event) => {
    ev.preventDefault();
    this.stopLoop();
    this.setStatus('context-lost');
  };

  private readonly onContextRestored = () => {
    if (this.disposed) return;
    this.setStatus('ready');
    this.renderAllSlots(true);
    this.startLoop();
  };

  constructor(options: CelestialComparisonOptions = {}) {
    this.catalog = options.catalog ?? CHARACTER_CATALOG;
    this.currentEmotion = options.emotion ?? 'idle';
    this.resolveTextures = options.resolveTextures;
    this.onStatusChange = options.onStatusChange;
    this.rendererFactory = options.rendererFactory;

    const hw = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 4 : 4;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio ?? 1 : 1;
    this.qualityProfile = resolveRenderQualityProfile({
      tier: options.qualityTier ?? 'balanced',
      reducedMotion: options.reducedMotion,
      hardwareConcurrency: hw,
      devicePixelRatio: dpr,
    });

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 260 / 160, 0.1, 120);
    // Identical distance across all 6 cards so relative scale & Saturn rings fit cleanly
    this.camera.position.set(0, 0.08, 4.92);
    this.camera.lookAt(0, 0, 0);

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

  private setStatus(next: SceneEngineStatus): void {
    if (this.status !== next) {
      this.status = next;
      this.onStatusChange?.(next);
    }
  }

  public mount(): boolean {
    if (this.disposed) return false;

    const canvas = document.createElement('canvas');
    this.offscreenCanvas = canvas;

    try {
      const renderer = this.rendererFactory
        ? this.rendererFactory(canvas, this.qualityProfile)
        : new THREE.WebGLRenderer({
            canvas,
            antialias: this.qualityProfile.antialias,
            alpha: false,
            powerPreference:
              this.qualityProfile.effectiveTier === 'low' ? 'low-power' : 'high-performance',
          });

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setClearColor('#05060a', 1);
      this.renderer = renderer;
    } catch {
      this.offscreenCanvas = null;
      this.renderer = null;
      this.setStatus('fallback-2d');
      return false;
    }

    canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);

    this.rebuildStageAndBodies();
    this.resize(this.slotWidth, this.slotHeight);
    this.setStatus('ready');
    this.renderAllSlots(true);
    this.startLoop();
    return true;
  }

  public setSlotTargets(slots: ComparisonSlotTarget[]): void {
    this.targets.clear();
    for (const s of slots) {
      this.targets.set(s.characterId, s.canvas);
    }
    this.resize(this.slotWidth, this.slotHeight);
    this.renderAllSlots(true);
  }

  public resize(width: number, height: number): void {
    if (this.disposed) return;
    const w = Math.max(120, Math.round(width));
    const h = Math.max(96, Math.round(height));
    this.slotWidth = w;
    this.slotHeight = h;

    if (!this.renderer) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderAllSlots(true);
  }

  public setEmotion(emotion: CompanionEmotion): void {
    if (this.currentEmotion === emotion) return;
    this.currentEmotion = emotion;
    if (this.paused || this.qualityProfile.reducedMotion) {
      this.renderAllSlots(true);
    }
  }

  public setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      this.stopLoop();
    } else if (this.status === 'ready') {
      this.lastFrameMs = 0;
      this.startLoop();
    }
  }

  public setQuality(tier: QualityTier, reducedMotion: boolean): void {
    const hw = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 4 : 4;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio ?? 1 : 1;
    const next = resolveRenderQualityProfile({
      tier,
      reducedMotion,
      hardwareConcurrency: hw,
      devicePixelRatio: dpr,
    });
    const needsRebuild =
      next.textureResolution !== this.qualityProfile.textureResolution ||
      next.sphereSegments !== this.qualityProfile.sphereSegments;
    this.qualityProfile = next;

    if (needsRebuild && !this.disposed && this.renderer) {
      this.rebuildStageAndBodies();
      this.renderAllSlots(true);
    }

    if (next.reducedMotion) {
      this.stopLoop();
      this.renderAllSlots(true);
    } else if (!this.paused && this.status === 'ready') {
      this.startLoop();
    }
  }

  private rebuildStageAndBodies(): void {
    this.loadGeneration += 1;
    const gen = this.loadGeneration;

    if (this.starfield) {
      this.scene.remove(this.starfield.group);
      this.starfield.dispose();
      this.starfield = null;
    }

    for (const a of this.assemblies) {
      this.scene.remove(a.root);
      a.dispose();
    }
    this.assemblies = [];

    this.starfield = new DeepSpaceStarfield(Math.min(180, this.qualityProfile.starCount));
    this.scene.add(this.starfield.group);

    const compareQuality: RenderQualityProfile = {
      ...this.qualityProfile,
      sphereSegments: Math.min(40, this.qualityProfile.sphereSegments),
      textureResolution: '512',
    };

    for (const def of this.catalog) {
      const assembly = buildCelestialBodyAssembly({
        profile: def,
        quality: compareQuality,
        keyLightDirection: this.keyLight.position,
        textureCache: this.textureCache,
        resolveTextures: this.resolveTextures,
        isStale: () => this.disposed || gen !== this.loadGeneration,
        onTextureReady: () => {
          if (!this.disposed && this.renderer) {
            this.renderSingleSlot(def.id, 0);
          }
        },
      });
      assembly.root.visible = false;
      this.scene.add(assembly.root);
      this.assemblies.push(assembly);
    }
  }

  private updateAndDrawAssembly(assembly: CelestialBodyAssembly, dtSec: number): void {
    const def = assembly.profile;
    const emoProfile = def.emotionVisuals[this.currentEmotion] ?? def.emotionVisuals.idle;

    if (!this.qualityProfile.reducedMotion && dtSec > 0) {
      const spinMult = emoProfile.rotationMultiplier;
      assembly.spinGroup.rotation.y += def.visual.rotationSpeed * spinMult * dtSec;
      if (assembly.cloudMesh && def.visual.clouds) {
        assembly.cloudMesh.rotation.y +=
          def.visual.rotationSpeed * def.visual.clouds.speedMultiplier * spinMult * dtSec;
      }
      if (assembly.subMoonPivot && def.visual.subMoon) {
        assembly.subMoonPivot.rotation.y += def.visual.subMoon.orbitSpeed * dtSec;
      }
      if (assembly.orbitalAccentPivot && def.visual.orbitalAccent) {
        assembly.orbitalAccentPivot.rotation.y += def.visual.orbitalAccent.speed * dtSec;
      }
    }

    assembly.root.scale.setScalar(def.visual.scale);

    applyShaderUniformsToAssembly({
      assembly,
      elapsedSec: this.elapsedSec,
      reducedMotion: this.qualityProfile.reducedMotion,
      emotionProfile: emoProfile,
      warmth: emoProfile.lightWarmth,
      rimMultiplier: emoProfile.rimIntensity,
      coronaMultiplier: emoProfile.coronaMultiplier,
      audioLevel: this.currentEmotion === 'speaking' ? 0.32 : 0,
      depthBrightness: 1.0,
      emotion: this.currentEmotion,
      pointerX: 0,
      pointerY: 0,
      blinkEnabled: !this.paused,
    });
  }

  private renderSingleSlot(characterId: CharacterId, dtSec: number): void {
    if (!this.renderer || !this.offscreenCanvas || this.disposed) return;
    const targetCanvas = this.targets.get(characterId);
    if (!targetCanvas) return;

    const assembly = this.assemblies.find((a) => a.profile.id === characterId);
    if (!assembly) return;

    this.updateAndDrawAssembly(assembly, dtSec);
    assembly.root.visible = true;
    this.renderer.render(this.scene, this.camera);
    assembly.root.visible = false;

    const ctx = targetCanvas.getContext('2d');
    if (ctx) {
      const w = this.offscreenCanvas.width;
      const h = this.offscreenCanvas.height;
      if (targetCanvas.width !== w || targetCanvas.height !== h) {
        targetCanvas.width = w;
        targetCanvas.height = h;
      }
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(this.offscreenCanvas, 0, 0, w, h);
    }
  }

  private renderAllSlots(staticPose = false): void {
    if (!this.renderer || this.disposed) return;
    const dt = staticPose ? 0 : 0.042;
    for (const a of this.assemblies) {
      this.renderSingleSlot(a.profile.id, dt);
    }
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
      if (deltaMs >= 42) {
        const dtSec = Math.min(deltaMs / 1000, 0.1);
        this.lastFrameMs = nowMs;
        this.elapsedSec += dtSec;

        this.starfield?.update(this.elapsedSec, 0, 0, this.qualityProfile.reducedMotion);
        for (const a of this.assemblies) {
          this.renderSingleSlot(a.profile.id, dtSec);
        }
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

    if (this.offscreenCanvas) {
      this.offscreenCanvas.removeEventListener('webglcontextlost', this.onContextLost);
      this.offscreenCanvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    }

    for (const a of this.assemblies) {
      this.scene.remove(a.root);
      a.dispose();
    }
    this.assemblies = [];

    if (this.starfield) {
      this.scene.remove(this.starfield.group);
      this.starfield.dispose();
      this.starfield = null;
    }

    this.textureCache.disposeAll();
    this.targets.clear();

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
    this.offscreenCanvas = null;
    this.setStatus('disposed');
  }
}
