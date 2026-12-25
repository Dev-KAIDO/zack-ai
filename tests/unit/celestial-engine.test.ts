import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  buildCelestialBodyAssembly,
  CelestialComparisonEngine,
  CelestialSceneEngine,
  CelestialTextureCache,
  computeOrbitalCameraFraming,
  computeOrbitalSlotPose,
  DEFAULT_ORBITAL_LAYOUT,
  mapCharacterStateToEmotion,
  OrbitalShowroomEngine,
  resolveRenderQualityProfile,
  stepCatalogIndex,
  wrapAngleDelta,
  type SceneEngineStatus,
} from '../../src/shared/celestial';
import { CHARACTER_CATALOG, getCharacterProfile } from '../../src/shared/characters/catalog';

interface MockListenerMap {
  [event: string]: Array<(ev: { preventDefault: () => void }) => void>;
}

function createFakeDomEnv() {
  const listeners: MockListenerMap = {};
  let removedFromParent = false;

  const makeEl = (tag: string) => {
    const children: unknown[] = [];
    const el: Record<string, unknown> = {
      tagName: tag.toUpperCase(),
      className: '',
      style: {},
      clientWidth: 320,
      clientHeight: 240,
      children,
      parentElement: null as Record<string, unknown> | null,
      setAttribute: vi.fn(),
      appendChild: vi.fn((child: Record<string, unknown>) => {
        children.push(child);
        child.parentElement = el;
        return child;
      }),
      removeChild: vi.fn((child: Record<string, unknown>) => {
        removedFromParent = true;
        child.parentElement = null;
        return child;
      }),
      addEventListener: vi.fn((ev: string, fn: (ev: { preventDefault: () => void }) => void) => {
        listeners[ev] ??= [];
        listeners[ev].push(fn);
      }),
      removeEventListener: vi.fn((ev: string, fn: (ev: { preventDefault: () => void }) => void) => {
        listeners[ev] = (listeners[ev] ?? []).filter((f) => f !== fn);
      }),
      dispatchMockEvent: (ev: string) => {
        for (const fn of listeners[ev] ?? []) {
          fn({ preventDefault: vi.fn() });
        }
      },
    };
    return el;
  };

  return {
    host: makeEl('div'),
    createElement: (tag: string) => makeEl(tag),
    wasRemoved: () => removedFromParent,
  };
}

describe('Phase 4 Celestial Scene Engine, Quality Tiers & Assets', () => {
  let origDocument: unknown;
  let origWindow: unknown;

  beforeEach(() => {
    origDocument = globalThis.document;
    origWindow = globalThis.window;
  });

  afterEach(() => {
    globalThis.document = origDocument as Document;
    globalThis.window = origWindow as Window & typeof globalThis;
    vi.restoreAllMocks();
  });

  it('resolves hardware-appropriate quality tiers and reduced-motion profiles', () => {
    const lowAuto = resolveRenderQualityProfile({
      tier: 'auto',
      hardwareConcurrency: 2,
      devicePixelRatio: 1,
    });
    expect(lowAuto.effectiveTier).toBe('low');
    expect(lowAuto.textureResolution).toBe('512');
    expect(lowAuto.enableClouds).toBe(false);
    expect(lowAuto.fpsCap).toBe(30);

    const highExplicit = resolveRenderQualityProfile({
      tier: 'high',
      hardwareConcurrency: 16,
      devicePixelRatio: 2,
      reducedMotion: true,
    });
    expect(highExplicit.effectiveTier).toBe('high');
    expect(highExplicit.textureResolution).toBe('2k');
    expect(highExplicit.reducedMotion).toBe(true);
    expect(highExplicit.enableClouds).toBe(true);

    expect(mapCharacterStateToEmotion('talking')).toBe('speaking');
    expect(mapCharacterStateToEmotion('sad')).toBe('concerned');
    expect(mapCharacterStateToEmotion('excited')).toBe('celebrating');
    expect(mapCharacterStateToEmotion('sleeping')).toBe('sleepy');
    expect(mapCharacterStateToEmotion('listening')).toBe('listening');
  });

  it('mounts cleanly, swaps celestial bodies, recovers from context loss, and disposes resources (AUD-013)', () => {
    const dom = createFakeDomEnv();
    globalThis.document = {
      createElement: dom.createElement,
    } as unknown as Document;

    let nextRafId = 1;
    globalThis.window = {
      devicePixelRatio: 1.5,
      requestAnimationFrame: vi.fn(() => nextRafId++),
      cancelAnimationFrame: vi.fn(),
    } as unknown as Window & typeof globalThis;

    const rendererDispose = vi.fn();
    const rendererRender = vi.fn();
    const statuses: SceneEngineStatus[] = [];

    const engine = new CelestialSceneEngine({
      characterId: 'zack', // Option A migration check
      qualityTier: 'balanced',
      onStatusChange: (s) => statuses.push(s),
      rendererFactory: () =>
        ({
          outputColorSpace: '',
          toneMapping: 0,
          toneMappingExposure: 1,
          setClearColor: vi.fn(),
          setPixelRatio: vi.fn(),
          setSize: vi.fn(),
          render: rendererRender,
          dispose: rendererDispose,
        }) as unknown as THREE.WebGLRenderer,
    });

    expect(engine.getActiveCharacterId()).toBe('earth');
    expect(engine.mount(dom.host as unknown as HTMLElement)).toBe(true);
    expect(engine.getStatus()).toBe('ready');
    expect(rendererRender).toHaveBeenCalled();

    // Hot-swap across Moon, Sun, Mars, Saturn, Neptune cleanly
    engine.setCharacter('moon');
    expect(engine.getActiveCharacterId()).toBe('moon');
    engine.setCharacter('sun');
    expect(engine.getActiveCharacterId()).toBe('sun');
    engine.setCharacter('saturn');
    expect(engine.getActiveCharacterId()).toBe('saturn');
    engine.setCharacter('neptune');
    expect(engine.getActiveCharacterId()).toBe('neptune');
    engine.setEmotion('speaking');
    engine.setAudioAmplitude(0.65);
    engine.nudgeOrbit(0.25, -0.1);
    engine.setQuality('low', true);
    expect(engine.getQualityProfile().effectiveTier).toBe('low');

    engine.setPaused(true);
    engine.setPaused(false);

    // Simulate WebGL context lost & restored on canvas
    const canvas = (dom.host.children as Array<Record<string, unknown>>)[0];
    (canvas.dispatchMockEvent as (ev: string) => void)('webglcontextlost');
    expect(engine.getStatus()).toBe('context-lost');

    (canvas.dispatchMockEvent as (ev: string) => void)('webglcontextrestored');
    expect(engine.getStatus()).toBe('ready');

    engine.dispose();
    expect(engine.isDisposed()).toBe(true);
    expect(engine.getStatus()).toBe('disposed');
    expect(rendererDispose).toHaveBeenCalledTimes(1);
    expect(dom.wasRemoved()).toBe(true);
    expect(statuses).toEqual(['ready', 'context-lost', 'ready', 'disposed']);
  });

  it('activates accessible 2D fallback cleanly if WebGL context creation throws', () => {
    const dom = createFakeDomEnv();
    globalThis.document = {
      createElement: dom.createElement,
    } as unknown as Document;

    const statuses: SceneEngineStatus[] = [];
    const engine = new CelestialSceneEngine({
      characterId: 'moon',
      onStatusChange: (s) => statuses.push(s),
      rendererFactory: () => {
        throw new Error('WebGL disabled in environment');
      },
    });

    const mounted = engine.mount(dom.host as unknown as HTMLElement);
    expect(mounted).toBe(false);
    expect(engine.getStatus()).toBe('fallback-2d');
    expect(statuses).toContain('fallback-2d');
    engine.dispose();
  });

  it('verifies all CC-BY-4.0 planetary WebP texture files and ASSET_SOURCES.md provenance exist', () => {
    const root = path.resolve(__dirname, '../..');
    const docPath = path.join(root, 'docs/assets/ASSET_SOURCES.md');
    expect(fs.existsSync(docPath)).toBe(true);
    const provenance = fs.readFileSync(docPath, 'utf8');
    expect(provenance).toContain('CC BY 4.0');
    expect(provenance).toContain('Solar System Scope');

    const expectedAssets = [
      'sun/albedo_2k.webp',
      'sun/albedo_1k.webp',
      'sun/albedo_512.webp',
      'moon/albedo_2k.webp',
      'moon/albedo_1k.webp',
      'moon/albedo_512.webp',
      'earth/albedo_2k.webp',
      'earth/albedo_1k.webp',
      'earth/albedo_512.webp',
      'earth/normal_1k.webp',
      'earth/roughness_1k.webp',
      'earth/clouds_1k.webp',
      'earth/night_1k.webp',
      'mars/albedo_2k.webp',
      'mars/albedo_1k.webp',
      'mars/albedo_512.webp',
      'saturn/albedo_2k.webp',
      'saturn/albedo_1k.webp',
      'saturn/albedo_512.webp',
      'saturn/ring_1k.webp',
      'neptune/albedo_2k.webp',
      'neptune/albedo_1k.webp',
      'neptune/albedo_512.webp',
    ];

    expect(provenance).toContain('2k_saturn_ring_alpha.png');
    expect(provenance).toContain('2k_neptune.jpg');

    for (const rel of expectedAssets) {
      const full = path.join(root, 'src/renderer/assets/celestial', rel);
      expect(fs.existsSync(full), `Missing asset: ${rel}`).toBe(true);
      expect(fs.statSync(full).size).toBeGreaterThan(1000);
    }
  });

  it('builds 3D eye rigs across all companions, radial ring UVs on Saturn, and orbital accent on Mars', () => {
    const cache = new CelestialTextureCache();
    const quality = resolveRenderQualityProfile({ tier: 'balanced', compact: false });
    const lightDir = new THREE.Vector3(4, 2, 3);

    const saturn = buildCelestialBodyAssembly({
      profile: getCharacterProfile('saturn'),
      quality,
      keyLightDirection: lightDir,
      textureCache: cache,
      isStale: () => false,
    });
    expect(saturn.eyeRig).not.toBeNull();
    expect(saturn.orbitalAccentPivot).toBeNull();

    // Verify radial UV mapping on Saturn's ring mesh (u spans 0..1 linearly from inner to outer edge)
    const ringMesh = saturn.root.children[0].children.find(
      (obj) => (obj as THREE.Mesh).geometry instanceof THREE.RingGeometry
    ) as THREE.Mesh | undefined;
    expect(ringMesh).toBeDefined();
    const uvAttr = ringMesh!.geometry.attributes.uv;
    let minU = 1;
    let maxU = 0;
    for (let i = 0; i < uvAttr.count; i++) {
      minU = Math.min(minU, uvAttr.getX(i));
      maxU = Math.max(maxU, uvAttr.getX(i));
    }
    expect(minU).toBeCloseTo(0, 2);
    expect(maxU).toBeCloseTo(1, 2);

    // Exercise eye animation across open/curious and blink phases without throwing
    saturn.eyeRig!.update({
      elapsedSec: 0.5,
      emotion: 'curious',
      pointerX: 0.7,
      pointerY: -0.3,
      audioLevel: 0.4,
      reducedMotion: false,
    });
    saturn.eyeRig!.update({
      elapsedSec: 4.3,
      emotion: 'happy',
      pointerX: -0.5,
      pointerY: 0.2,
      audioLevel: 0,
      reducedMotion: false,
    });
    saturn.dispose();

    const mars = buildCelestialBodyAssembly({
      profile: getCharacterProfile('mars'),
      quality,
      keyLightDirection: lightDir,
      textureCache: cache,
      isStale: () => false,
    });
    expect(mars.eyeRig).not.toBeNull();
    expect(mars.orbitalAccentPivot).not.toBeNull();
    mars.dispose();

    // Verify per-character eye calibration differs across the 6 celestial bodies cleanly
    const ids = ['sun', 'moon', 'earth', 'mars', 'saturn', 'neptune'] as const;
    const eyeSignatures = new Set(
      ids.map((id) => {
        const p = getCharacterProfile(id);
        return `${p.visual.eyes.eyeScale}:${p.visual.eyes.separationRad}:${p.visual.eyes.elevationRad}`;
      })
    );
    expect(eyeSignatures.size).toBe(6);

    for (const id of ids) {
      const profile = getCharacterProfile(id);
      expect(profile.visual.eyes.eyeScale).toBeLessThanOrEqual(1.02);
      expect(profile.visual.eyes.irisRatio ?? 0).toBeGreaterThanOrEqual(0.58);
      expect(profile.visual.eyes.scleraColor.toLowerCase()).not.toBe('#ffffff');
      const asm = buildCelestialBodyAssembly({
        profile,
        quality,
        keyLightDirection: lightDir,
        textureCache: cache,
        isStale: () => false,
      });
      expect(asm.eyeRig?.group.children.length).toBe(2);
      asm.dispose();
    }

    // Saturn eye elevation clears tilted equatorial rings cleanly above iris midline
    expect(getCharacterProfile('saturn').visual.eyes.elevationRad).toBeGreaterThan(
      getCharacterProfile('earth').visual.eyes.elevationRad
    );
  });

  it('prevents sin(120°) back-row bodies from stacking directly behind sin(60°) flanking rims', () => {
    const side60 = computeOrbitalSlotPose(1, 6, 0, 1.0);
    const back120 = computeOrbitalSlotPose(2, 6, 0, 1.0);
    expect(Math.abs(back120.x)).toBeLessThan(Math.abs(side60.x) - 0.15);
    expect(back120.y).toBeGreaterThan(side60.y + 0.15);
  });

  it('computes curved orbital perspective poses, shortest-path wrapping, and index steps', () => {
    expect(stepCatalogIndex(0, -1, 6)).toBe(5);
    expect(stepCatalogIndex(5, 1, 6)).toBe(0);
    expect(wrapAngleDelta(0.1, Math.PI * 2 - 0.1)).toBeCloseTo(0.2, 4);

    // Focused index 0 sits at foreground center with highest scale & depth
    const front = computeOrbitalSlotPose(0, 6, 0, 1.0);
    const sideRight = computeOrbitalSlotPose(1, 6, 0, 1.0);
    const farBack = computeOrbitalSlotPose(3, 6, 0, 1.0);

    expect(front.x).toBeCloseTo(0, 4);
    expect(front.z).toBeGreaterThan(sideRight.z);
    expect(sideRight.z).toBeGreaterThan(farBack.z);
    expect(front.scale).toBeGreaterThan(sideRight.scale);
    expect(sideRight.scale).toBeGreaterThan(farBack.scale);
    expect(front.brightness).toBeGreaterThan(farBack.brightness);

    // Stage-responsive camera framing guarantees hero & Saturn rings fit unclipped across aspect ratios
    const fNarrow = computeOrbitalCameraFraming(960, 420, DEFAULT_ORBITAL_LAYOUT);
    const fWide = computeOrbitalCameraFraming(1600, 560, DEFAULT_ORBITAL_LAYOUT);
    const fSquare = computeOrbitalCameraFraming(620, 460, DEFAULT_ORBITAL_LAYOUT);
    expect(fNarrow.cameraZ).toBeGreaterThan(DEFAULT_ORBITAL_LAYOUT.radiusZ + DEFAULT_ORBITAL_LAYOUT.centerZ + 6);
    expect(fSquare.cameraZ).toBeGreaterThanOrEqual(fWide.cameraZ);
    const frontDistWide = fWide.cameraZ - (DEFAULT_ORBITAL_LAYOUT.radiusZ + DEFAULT_ORBITAL_LAYOUT.centerZ);
    const halfVertSpan = frontDistWide * Math.tan((fWide.fovDeg * Math.PI) / 360);
    expect(halfVertSpan).toBeGreaterThan(DEFAULT_ORBITAL_LAYOUT.maxScale * 1.3);
  });

  it('mounts OrbitalShowroomEngine, transitions focus, handles drag snap, fallback, and disposal', () => {
    const dom = createFakeDomEnv();
    globalThis.document = {
      createElement: dom.createElement,
    } as unknown as Document;

    let rafId = 1;
    globalThis.window = {
      devicePixelRatio: 1.25,
      requestAnimationFrame: vi.fn(() => rafId++),
      cancelAnimationFrame: vi.fn(),
    } as unknown as Window & typeof globalThis;

    const rendererDispose = vi.fn();
    const rendererRender = vi.fn();

    const showroom = new OrbitalShowroomEngine({
      focusedCharacterId: 'earth',
      qualityTier: 'balanced',
      rendererFactory: () =>
        ({
          outputColorSpace: '',
          toneMapping: 0,
          toneMappingExposure: 1,
          setClearColor: vi.fn(),
          setPixelRatio: vi.fn(),
          setSize: vi.fn(),
          render: rendererRender,
          dispose: rendererDispose,
        }) as unknown as THREE.WebGLRenderer,
    });

    expect(showroom.getFocusedCharacterId()).toBe('earth');
    expect(showroom.mount(dom.host as unknown as HTMLElement)).toBe(true);
    expect(showroom.getStatus()).toBe('ready');

    showroom.setFocusedCharacter('moon');
    expect(showroom.getFocusedCharacterId()).toBe('moon');

    showroom.setQuality('low', true);
    showroom.setFocusedCharacter('mars');
    expect(showroom.getFocusedCharacterId()).toBe('mars');

    showroom.setDragDeltaRadians(0.15);
    const snapped = showroom.commitDragAndResolveIndex();
    expect(snapped).toBe(CHARACTER_CATALOG.findIndex((c) => c.id === 'mars'));

    showroom.setFocusedCharacter('saturn');
    expect(showroom.getFocusedCharacterId()).toBe('saturn');
    showroom.setFocusedCharacter('neptune');
    expect(showroom.getFocusedCharacterId()).toBe('neptune');

    showroom.dispose();
    expect(showroom.isDisposed()).toBe(true);
    expect(showroom.getStatus()).toBe('disposed');
    expect(rendererDispose).toHaveBeenCalledTimes(1);

    // Verify 2D fallback when WebGL initialization throws
    const fallbackShowroom = new OrbitalShowroomEngine({
      rendererFactory: () => {
        throw new Error('No WebGL');
      },
    });
    expect(fallbackShowroom.mount(dom.host as unknown as HTMLElement)).toBe(false);
    expect(fallbackShowroom.getStatus()).toBe('fallback-2d');
    fallbackShowroom.dispose();
  });

  it('mounts single-context CelestialComparisonEngine cleanly and handles fallback + disposal', () => {
    const dom = createFakeDomEnv();
    globalThis.document = {
      createElement: dom.createElement,
    } as unknown as Document;

    let rafId = 1;
    globalThis.window = {
      devicePixelRatio: 1,
      requestAnimationFrame: vi.fn(() => rafId++),
      cancelAnimationFrame: vi.fn(),
    } as unknown as Window & typeof globalThis;

    const rendererDispose = vi.fn();
    const rendererRender = vi.fn();

    const cmp = new CelestialComparisonEngine({
      emotion: 'curious',
      qualityTier: 'balanced',
      rendererFactory: () =>
        ({
          outputColorSpace: '',
          toneMapping: 0,
          toneMappingExposure: 1,
          setClearColor: vi.fn(),
          setPixelRatio: vi.fn(),
          setSize: vi.fn(),
          render: rendererRender,
          dispose: rendererDispose,
        }) as unknown as THREE.WebGLRenderer,
    });

    expect(cmp.mount()).toBe(true);
    expect(cmp.getStatus()).toBe('ready');
    cmp.setEmotion('speaking');
    cmp.setPaused(true);
    cmp.setPaused(false);
    cmp.dispose();
    expect(cmp.getStatus()).toBe('disposed');
    expect(rendererDispose).toHaveBeenCalledTimes(1);

    const cmpFallback = new CelestialComparisonEngine({
      rendererFactory: () => {
        throw new Error('No WebGL');
      },
    });
    expect(cmpFallback.mount()).toBe(false);
    expect(cmpFallback.getStatus()).toBe('fallback-2d');
    cmpFallback.dispose();
  });
});
