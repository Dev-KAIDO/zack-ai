/**
 * Multi-Body 3D Orbital Showroom Carousel Engine
 *
 * Positions any catalog length along an inclined 3D orbital arc where the focused
 * celestial body transitions smoothly into prominent foreground center while
 * siblings orbit calmly in depth behind and beside it without rotating the UI.
 *
 * @module shared/celestial/OrbitalShowroomEngine
 */

import * as THREE from 'three';
import {
  CHARACTER_CATALOG,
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
import type { SceneEngineStatus } from './CelestialSceneEngine';
import {
  computeOrbitalCameraFraming,
  computeOrbitalSlotPose,
  DEFAULT_ORBITAL_LAYOUT,
  getSlotBaseAngle,
  wrapAngleDelta,
} from './orbital-math';
import { resolveRenderQualityProfile, type RenderQualityProfile } from './quality';
import { DeepSpaceStarfield } from './starfield';

export interface OrbitalShowroomOptions {
  catalog?: CelestialCharacterDefinition[];
  focusedCharacterId?: CharacterId | string;
  emotion?: CompanionEmotion;
  qualityTier?: QualityTier;
  reducedMotion?: boolean;
  resolveTextures?: TextureManifestResolver;
  onStatusChange?: (status: SceneEngineStatus) => void;
  onTextureError?: (url: string) => void;
  rendererFactory?: (
    canvas: HTMLCanvasElement,
    profile: RenderQualityProfile
  ) => THREE.WebGLRenderer;
}

export class OrbitalShowroomEngine {
  private readonly catalog: CelestialCharacterDefinition[];
  private container: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();

  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private ambientLight: THREE.AmbientLight;
  private starfield: DeepSpaceStarfield | null = null;
  private orbitRingMesh: THREE.Line | null = null;
  private outerTrackMesh: THREE.Line | null = null;
  private tickMarksMesh: THREE.LineSegments | null = null;

  private carouselGroup: THREE.Group;
  private assemblies: CelestialBodyAssembly[] = [];
  private textureCache = new CelestialTextureCache();
  private resolveTextures?: TextureManifestResolver;
  private onStatusChange?: (status: SceneEngineStatus) => void;
  private onTextureError?: (url: string) => void;
  private rendererFactory?: (
    canvas: HTMLCanvasElement,
    profile: RenderQualityProfile
  ) => THREE.WebGLRenderer;

  private qualityProfile: RenderQualityProfile;
  private currentEmotion: CompanionEmotion;
  private focusedIndex = 0;
  private targetWheelAngle = 0;
  private currentWheelAngle = 0;
  private dragOffsetRad = 0;
  private pointerX = 0;
  private pointerY = 0;

  private loadGeneration = 0;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private elapsedSec = 0;
  private paused = false;
  private disposed = false;
  private status: SceneEngineStatus = 'initializing';

  private readonly onContextLost = (event: Event) => {
    event.preventDefault();
    this.stopLoop();
    this.setStatus('context-lost');
  };

  private readonly onContextRestored = () => {
    if (this.disposed) return;
    this.rebuildCarouselBodies();
    this.setStatus('ready');
    this.startLoop();
  };

  constructor(options: OrbitalShowroomOptions = {}) {
    this.catalog = options.catalog?.length ? options.catalog : CHARACTER_CATALOG;
    this.currentEmotion = options.emotion ?? 'idle';
    this.resolveTextures = options.resolveTextures;
    this.onStatusChange = options.onStatusChange;
    this.onTextureError = options.onTextureError;
    this.rendererFactory = options.rendererFactory;
    this.qualityProfile = resolveRenderQualityProfile({
      tier: options.qualityTier ?? 'auto',
      reducedMotion: options.reducedMotion ?? false,
      compact: false,
    });

    const idx = Math.max(
      0,
      this.catalog.findIndex((c) => c.id === options.focusedCharacterId)
    );
    this.focusedIndex = idx;
    this.targetWheelAngle = getSlotBaseAngle(idx, this.catalog.length);
    this.currentWheelAngle = this.targetWheelAngle;

    this.scene = new THREE.Scene();
    const initialFraming = computeOrbitalCameraFraming(960, 480, DEFAULT_ORBITAL_LAYOUT);
    this.camera = new THREE.PerspectiveCamera(initialFraming.fovDeg, initialFraming.aspect, 0.1, 140);
    this.camera.position.set(0, initialFraming.cameraY, initialFraming.cameraZ);
    this.camera.lookAt(0, initialFraming.lookAtY, 0);

    this.carouselGroup = new THREE.Group();
    this.scene.add(this.carouselGroup);

    this.keyLight = new THREE.DirectionalLight('#fff5e6', 2.45);
    this.keyLight.position.set(4.8, 2.6, 4.4);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight('#6d89b8', 0.48);
    this.fillLight.position.set(-4.5, -1.2, -2.5);
    this.scene.add(this.fillLight);

    this.ambientLight = new THREE.AmbientLight('#9aa8c7', 0.28);
    this.scene.add(this.ambientLight);
  }

  public getStatus(): SceneEngineStatus {
    return this.status;
  }

  public getFocusedCharacterId(): CharacterId {
    return this.catalog[this.focusedIndex]?.id ?? 'earth';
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
            alpha: true,
            powerPreference:
              this.qualityProfile.effectiveTier === 'low' ? 'low-power' : 'high-performance',
          });

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setClearColor('#040710', 0);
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
    this.resize(container.clientWidth || 720, container.clientHeight || 340);

    this.rebuildBackdrop();
    this.rebuildCarouselBodies();
    this.updateSlotTransforms(1);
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
    const framing = computeOrbitalCameraFraming(w, h, DEFAULT_ORBITAL_LAYOUT);
    this.camera.fov = framing.fovDeg;
    this.camera.aspect = framing.aspect;
    this.camera.position.set(0, framing.cameraY, framing.cameraZ);
    this.camera.lookAt(0, framing.lookAtY, 0);
    this.camera.updateProjectionMatrix();

    if (this.paused || this.qualityProfile.reducedMotion) {
      this.renderSingleFrame();
    }
  }

  public setFocusedCharacter(characterId: CharacterId | string): void {
    const idx = this.catalog.findIndex((c) => c.id === characterId);
    if (idx < 0) return;
    this.focusedIndex = idx;
    this.targetWheelAngle = getSlotBaseAngle(idx, this.catalog.length);
    this.dragOffsetRad = 0;

    if (this.qualityProfile.reducedMotion || this.paused) {
      this.currentWheelAngle = this.targetWheelAngle;
      this.updateSlotTransforms(1);
      this.renderSingleFrame();
    }
  }

  public setDragDeltaRadians(deltaRad: number): void {
    this.dragOffsetRad = deltaRad;
    if (this.qualityProfile.reducedMotion || this.paused) {
      this.updateSlotTransforms(1);
      this.renderSingleFrame();
    }
  }

  public commitDragAndResolveIndex(): number {
    const total = this.catalog.length;
    if (total === 0) return 0;
    const stepRad = (Math.PI * 2) / total;
    const rawAngle = this.currentWheelAngle;
    this.dragOffsetRad = 0;

    let bestIndex = 0;
    let bestDist = Infinity;
    for (let i = 0; i < total; i++) {
      const slotAngle = i * stepRad;
      const dist = Math.abs(wrapAngleDelta(slotAngle, rawAngle));
      if (dist < bestDist) {
        bestDist = dist;
        bestIndex = i;
      }
    }

    this.focusedIndex = bestIndex;
    this.targetWheelAngle = getSlotBaseAngle(bestIndex, total);
    if (this.qualityProfile.reducedMotion || this.paused) {
      this.currentWheelAngle = this.targetWheelAngle;
      this.updateSlotTransforms(1);
      this.renderSingleFrame();
    }
    return bestIndex;
  }

  /**
   * Raycast normalized device coordinates [-1, 1] against orbiting bodies.
   */
  public pickBodyAtNdc(ndcX: number, ndcY: number): CharacterId | null {
    if (!this.assemblies.length) return null;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hitTargets = this.assemblies.map((a) => a.primaryMesh);
    const hits = this.raycaster.intersectObjects(hitTargets, false);
    const first = hits[0]?.object?.userData?.characterId;
    return typeof first === 'string' ? (first as CharacterId) : null;
  }

  public setEmotion(emotion: CompanionEmotion): void {
    this.currentEmotion = emotion;
    if (this.paused || this.qualityProfile.reducedMotion) {
      this.updateSlotTransforms(1);
      this.renderSingleFrame();
    }
  }

  public setQuality(tier: QualityTier, reducedMotion?: boolean): void {
    const nextReduced = reducedMotion ?? this.qualityProfile.reducedMotion;
    const nextProfile = resolveRenderQualityProfile({
      tier,
      reducedMotion: nextReduced,
      compact: false,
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
      this.resize(this.container.clientWidth || 720, this.container.clientHeight || 340);
    }
    if (starChanged && this.renderer) {
      this.rebuildBackdrop();
    }
    if (resChanged && this.renderer) {
      this.rebuildCarouselBodies();
      this.updateSlotTransforms(1);
    }
    if (nextProfile.reducedMotion) {
      this.stopLoop();
      this.currentWheelAngle = this.targetWheelAngle;
      this.updateSlotTransforms(1);
      this.renderSingleFrame();
    } else if (!this.paused && this.status === 'ready') {
      this.startLoop();
    }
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

  public setPointerNormalized(nx: number, ny: number): void {
    this.pointerX = Math.max(-1, Math.min(1, nx));
    this.pointerY = Math.max(-1, Math.min(1, ny));
  }

  private rebuildBackdrop(): void {
    if (this.starfield) {
      this.scene.remove(this.starfield.group);
      this.starfield.dispose();
      this.starfield = null;
    }
    if (this.orbitRingMesh) {
      this.scene.remove(this.orbitRingMesh);
      this.orbitRingMesh.geometry.dispose();
      (this.orbitRingMesh.material as THREE.Material).dispose();
      this.orbitRingMesh = null;
    }
    if (this.outerTrackMesh) {
      this.scene.remove(this.outerTrackMesh);
      this.outerTrackMesh.geometry.dispose();
      (this.outerTrackMesh.material as THREE.Material).dispose();
      this.outerTrackMesh = null;
    }
    if (this.tickMarksMesh) {
      this.scene.remove(this.tickMarksMesh);
      this.tickMarksMesh.geometry.dispose();
      (this.tickMarksMesh.material as THREE.Material).dispose();
      this.tickMarksMesh = null;
    }

    this.starfield = new DeepSpaceStarfield(this.qualityProfile.starCount);
    this.scene.add(this.starfield.group);

    // Primary brass orbital trajectory + subtle cool outer track & astronomical tick markers
    const pts: THREE.Vector3[] = [];
    const outerPts: THREE.Vector3[] = [];
    const tickPts: THREE.Vector3[] = [];
    const segs = 120;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const front = (Math.cos(a) + 1) * 0.5;
      const yPos = (1 - front) * DEFAULT_ORBITAL_LAYOUT.elevationY - 0.04;
      pts.push(
        new THREE.Vector3(
          Math.sin(a) * DEFAULT_ORBITAL_LAYOUT.radiusX,
          yPos,
          Math.cos(a) * DEFAULT_ORBITAL_LAYOUT.radiusZ + DEFAULT_ORBITAL_LAYOUT.centerZ
        )
      );
      outerPts.push(
        new THREE.Vector3(
          Math.sin(a) * (DEFAULT_ORBITAL_LAYOUT.radiusX * 1.07),
          yPos - 0.02,
          Math.cos(a) * (DEFAULT_ORBITAL_LAYOUT.radiusZ * 1.07) + DEFAULT_ORBITAL_LAYOUT.centerZ
        )
      );
    }
    for (let t = 0; t < 18; t++) {
      const a = (t / 18) * Math.PI * 2;
      const front = (Math.cos(a) + 1) * 0.5;
      const yPos = (1 - front) * DEFAULT_ORBITAL_LAYOUT.elevationY - 0.04;
      const tickSpan = t % 3 === 0 ? 1.07 : 1.035;
      tickPts.push(
        new THREE.Vector3(
          Math.sin(a) * DEFAULT_ORBITAL_LAYOUT.radiusX,
          yPos,
          Math.cos(a) * DEFAULT_ORBITAL_LAYOUT.radiusZ + DEFAULT_ORBITAL_LAYOUT.centerZ
        ),
        new THREE.Vector3(
          Math.sin(a) * (DEFAULT_ORBITAL_LAYOUT.radiusX * tickSpan),
          yPos - 0.01,
          Math.cos(a) * (DEFAULT_ORBITAL_LAYOUT.radiusZ * tickSpan) + DEFAULT_ORBITAL_LAYOUT.centerZ
        )
      );
    }

    const orbitGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const orbitMat = new THREE.LineBasicMaterial({
      color: '#d8a657',
      transparent: true,
      opacity: 0.28,
    });
    this.orbitRingMesh = new THREE.Line(orbitGeo, orbitMat);
    this.scene.add(this.orbitRingMesh);

    const outerGeo = new THREE.BufferGeometry().setFromPoints(outerPts);
    const outerMat = new THREE.LineBasicMaterial({
      color: '#9bb8e8',
      transparent: true,
      opacity: 0.13,
    });
    this.outerTrackMesh = new THREE.Line(outerGeo, outerMat);
    this.scene.add(this.outerTrackMesh);

    const tickGeo = new THREE.BufferGeometry().setFromPoints(tickPts);
    const tickMat = new THREE.LineBasicMaterial({
      color: '#d8a657',
      transparent: true,
      opacity: 0.22,
    });
    this.tickMarksMesh = new THREE.LineSegments(tickGeo, tickMat);
    this.scene.add(this.tickMarksMesh);
  }

  private rebuildCarouselBodies(): void {
    this.loadGeneration += 1;
    const gen = this.loadGeneration;

    for (const a of this.assemblies) {
      this.carouselGroup.remove(a.root);
      a.dispose();
    }
    this.assemblies = [];

    // Use balanced-or-requested profile cleanly across multi-body scene so VRAM & decode speed stay crisp
    const bodyQuality: RenderQualityProfile = {
      ...this.qualityProfile,
      sphereSegments: Math.min(48, this.qualityProfile.sphereSegments),
      textureResolution:
        this.qualityProfile.textureResolution === '2k'
          ? '1k'
          : this.qualityProfile.textureResolution,
    };

    for (const def of this.catalog) {
      const assembly = buildCelestialBodyAssembly({
        profile: def,
        quality: bodyQuality,
        keyLightDirection: this.keyLight.position,
        textureCache: this.textureCache,
        resolveTextures: this.resolveTextures,
        isStale: () => this.disposed || gen !== this.loadGeneration,
        onTextureReady: () => {
          if (this.paused || this.qualityProfile.reducedMotion) {
            this.renderSingleFrame();
          }
        },
        onTextureError: (url) => {
          this.onTextureError?.(url);
        },
      });
      this.carouselGroup.add(assembly.root);
      this.assemblies.push(assembly);
    }
  }

  private updateSlotTransforms(dtSec: number, instant = false): void {
    const total = this.assemblies.length;
    if (total === 0) return;

    const targetAngle = this.targetWheelAngle + this.dragOffsetRad;
    if (instant || this.qualityProfile.reducedMotion) {
      this.currentWheelAngle = targetAngle;
    } else {
      const delta = wrapAngleDelta(targetAngle, this.currentWheelAngle);
      const factor = Math.min(1, dtSec * 8.5);
      this.currentWheelAngle += delta * factor;
    }

    const reduced = this.qualityProfile.reducedMotion;

    for (let i = 0; i < total; i++) {
      const assembly = this.assemblies[i];
      const def = assembly.profile;
      const pose = computeOrbitalSlotPose(
        i,
        total,
        this.currentWheelAngle,
        def.visual.scale,
        DEFAULT_ORBITAL_LAYOUT
      );

      assembly.root.position.set(pose.x, pose.y, pose.z);
      assembly.root.scale.setScalar(pose.scale);

      const isFocused = i === this.focusedIndex;
      const emoProfile = isFocused
        ? def.emotionVisuals[this.currentEmotion] ?? def.emotionVisuals.idle
        : def.emotionVisuals.idle;

      if (!reduced && dtSec > 0) {
        const spinMult = isFocused ? emoProfile.rotationMultiplier : 0.72;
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

      if (assembly.surfaceMaterial && !def.visual.emission) {
        const tint = pose.brightness;
        if (assembly.surfaceMaterial.map) {
          assembly.surfaceMaterial.color.setRGB(tint, tint, tint);
        } else {
          assembly.surfaceMaterial.color.setHex(def.visual.primaryColor).multiplyScalar(tint);
        }
      }

      applyShaderUniformsToAssembly({
        assembly,
        elapsedSec: this.elapsedSec,
        reducedMotion: reduced,
        emotionProfile: emoProfile,
        warmth: isFocused ? emoProfile.lightWarmth : 0,
        rimMultiplier: isFocused ? emoProfile.rimIntensity : 0.65,
        coronaMultiplier: isFocused ? emoProfile.coronaMultiplier : 0.75,
        audioLevel: 0,
        depthBrightness: pose.brightness,
        emotion: isFocused ? this.currentEmotion : 'idle',
        pointerX: isFocused ? this.pointerX : 0,
        pointerY: isFocused ? this.pointerY : 0,
        blinkEnabled: !this.paused,
      });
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

        this.updateSlotTransforms(dtSec);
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

    for (const a of this.assemblies) {
      this.carouselGroup.remove(a.root);
      a.dispose();
    }
    this.assemblies = [];
    this.carouselGroup.clear();

    if (this.orbitRingMesh) {
      this.scene.remove(this.orbitRingMesh);
      this.orbitRingMesh.geometry.dispose();
      (this.orbitRingMesh.material as THREE.Material).dispose();
      this.orbitRingMesh = null;
    }
    if (this.outerTrackMesh) {
      this.scene.remove(this.outerTrackMesh);
      this.outerTrackMesh.geometry.dispose();
      (this.outerTrackMesh.material as THREE.Material).dispose();
      this.outerTrackMesh = null;
    }
    if (this.tickMarksMesh) {
      this.scene.remove(this.tickMarksMesh);
      this.tickMarksMesh.geometry.dispose();
      (this.tickMarksMesh.material as THREE.Material).dispose();
      this.tickMarksMesh = null;
    }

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
