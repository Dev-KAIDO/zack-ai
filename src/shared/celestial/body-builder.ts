/**
 * Shared Celestial Body Assembly Builder & Texture Cache
 *
 * Eliminates duplication between `CelestialSceneEngine` (active companion viewport)
 * and `OrbitalShowroomEngine` (multi-body orbital carousel) by constructing any
 * `CelestialCharacterDefinition` uniformly from catalog data + CC-BY-4.0 WebP maps.
 *
 * @module shared/celestial/body-builder
 */

import * as THREE from 'three';
import type { CelestialCharacterDefinition } from '../characters/catalog';
import type { EmotionVisualProfile } from '../characters/catalog';
import type { RenderQualityProfile, TextureResolution } from './quality';
import {
  createAtmosphereMaterial,
  createSolarCoronaMaterial,
  createSolarSurfaceMaterial,
} from './shaders';
import { createCelestialEyeRig, type CelestialEyeRig } from './eye-system';
import type { CompanionEmotion } from '../types';

export interface CelestialTextureUrls {
  albedo: string;
  normal?: string;
  roughness?: string;
  clouds?: string;
  night?: string;
  ringAlpha?: string;
}

export type TextureManifestResolver = (
  textureSet: string,
  resolution: TextureResolution
) => CelestialTextureUrls | null;

export interface DynamicMaterialHandle {
  kind: 'atmosphere' | 'solar-surface' | 'solar-corona';
  material: THREE.ShaderMaterial;
}

export interface CelestialBodyAssembly {
  profile: CelestialCharacterDefinition;
  root: THREE.Group;
  primaryMesh: THREE.Mesh;
  spinGroup: THREE.Group;
  cloudMesh: THREE.Mesh | null;
  subMoonPivot: THREE.Group | null;
  orbitalAccentPivot: THREE.Group | null;
  eyeRig: CelestialEyeRig | null;
  surfaceMaterial: THREE.MeshStandardMaterial | null;
  shaderHandles: DynamicMaterialHandle[];
  dispose: () => void;
}

export function disposeObjectSubtree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }
    const mat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      for (const m of mat) m.dispose();
    } else if (mat && typeof mat.dispose === 'function') {
      mat.dispose();
    }
  });
}

const DECODED_IMAGE_CACHE = new Map<string, HTMLImageElement>();
const PENDING_IMAGE_LOADS = new Map<string, Promise<HTMLImageElement | null>>();

export function preloadCelestialImage(url: string | undefined): Promise<HTMLImageElement | null> {
  if (!url || typeof Image === 'undefined') return Promise.resolve(null);
  const existing = DECODED_IMAGE_CACHE.get(url);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  const inFlight = PENDING_IMAGE_LOADS.get(url);
  if (inFlight) return inFlight;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const done = () => {
        DECODED_IMAGE_CACHE.set(url, img);
        PENDING_IMAGE_LOADS.delete(url);
        resolve(img);
      };
      if (typeof img.decode === 'function') {
        img.decode().then(done, done);
      } else {
        done();
      }
    };
    img.onerror = () => {
      PENDING_IMAGE_LOADS.delete(url);
      resolve(null);
    };
    img.src = url;
  });
  PENDING_IMAGE_LOADS.set(url, promise);
  return promise;
}

export class CelestialTextureCache {
  private readonly loader = new THREE.TextureLoader();
  private readonly cache = new Map<string, THREE.Texture>();

  private bindDecodedImage(
    key: string,
    img: HTMLImageElement,
    isColor: boolean,
    anisotropy: number
  ): THREE.Texture {
    const tex = new THREE.Texture(img);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = anisotropy;
    tex.needsUpdate = true;
    this.cache.set(key, tex);
    return tex;
  }

  public loadAsync(
    url: string | undefined,
    isColor: boolean,
    anisotropy: number,
    isStale: () => boolean,
    onLoaded: (tex: THREE.Texture) => void,
    onError?: (failedUrl: string) => void
  ): void {
    if (!url) return;
    const key = `${url}:${isColor ? 'srgb' : 'lin'}`;
    const existing = this.cache.get(key);
    if (existing) {
      onLoaded(existing);
      return;
    }

    const preDecoded = DECODED_IMAGE_CACHE.get(url);
    if (preDecoded && preDecoded.complete && preDecoded.naturalWidth > 0) {
      if (!isStale()) {
        onLoaded(this.bindDecodedImage(key, preDecoded, isColor, anisotropy));
      }
      return;
    }

    if (typeof Image !== 'undefined') {
      void preloadCelestialImage(url).then((img) => {
        if (isStale()) return;
        if (img) {
          onLoaded(this.bindDecodedImage(key, img, isColor, anisotropy));
        } else {
          onError?.(url);
        }
      });
      return;
    }

    this.loader.load(
      url,
      (tex) => {
        if (isStale()) {
          tex.dispose();
          return;
        }
        tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = anisotropy;
        tex.needsUpdate = true;
        this.cache.set(key, tex);
        onLoaded(tex);
      },
      undefined,
      () => {
        if (!isStale()) {
          onError?.(url);
        }
      }
    );
  }

  public disposeAll(): void {
    for (const tex of this.cache.values()) {
      tex.dispose();
    }
    this.cache.clear();
  }
}

export function buildCelestialBodyAssembly(params: {
  profile: CelestialCharacterDefinition;
  quality: RenderQualityProfile;
  keyLightDirection: THREE.Vector3;
  textureCache: CelestialTextureCache;
  resolveTextures?: TextureManifestResolver;
  isStale: () => boolean;
  onTextureReady?: () => void;
  onTextureError?: (url: string) => void;
}): CelestialBodyAssembly {
  const {
    profile,
    quality,
    keyLightDirection,
    textureCache,
    resolveTextures,
    isStale,
    onTextureReady,
    onTextureError,
  } = params;
  const { visual } = profile;

  const root = new THREE.Group();
  root.userData.characterId = profile.id;

  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.z = THREE.MathUtils.degToRad(visual.orbitTilt);
  root.add(tiltGroup);

  const spinGroup = new THREE.Group();
  spinGroup.rotation.y = profile.id === 'earth' ? -1.85 : profile.id === 'moon' ? -1.4 : -0.8;
  tiltGroup.add(spinGroup);

  const sphereGeo = new THREE.SphereGeometry(
    1.0,
    quality.sphereSegments,
    Math.max(24, Math.round(quality.sphereSegments * 0.75))
  );

  const texUrls = resolveTextures?.(visual.textureSet, quality.textureResolution) ?? null;
  const anisotropy = quality.effectiveTier === 'low' ? 1 : 4;
  const shaderHandles: DynamicMaterialHandle[] = [];

  let primaryMesh: THREE.Mesh;
  let surfaceMaterial: THREE.MeshStandardMaterial | null = null;
  let cloudMesh: THREE.Mesh | null = null;
  let subMoonPivot: THREE.Group | null = null;

  if (visual.emission) {
    const solarMat = createSolarSurfaceMaterial(null);
    primaryMesh = new THREE.Mesh(sphereGeo, solarMat);
    primaryMesh.userData.characterId = profile.id;
    spinGroup.add(primaryMesh);
    shaderHandles.push({ kind: 'solar-surface', material: solarMat });

    textureCache.loadAsync(
      texUrls?.albedo,
      true,
      anisotropy,
      isStale,
      (tex) => {
        solarMat.uniforms.uMap.value = tex;
        solarMat.uniforms.uHasMap.value = 1.0;
        onTextureReady?.();
      },
      onTextureError
    );

    if (quality.enableCorona) {
      const coronaGeo = new THREE.SphereGeometry(1.24, Math.min(48, quality.sphereSegments), 32);
      const coronaMat = createSolarCoronaMaterial(visual.emission.coronaColor);
      const coronaMesh = new THREE.Mesh(coronaGeo, coronaMat);
      tiltGroup.add(coronaMesh);
      shaderHandles.push({ kind: 'solar-corona', material: coronaMat });
    }
  } else {
    surfaceMaterial = new THREE.MeshStandardMaterial({
      color: visual.primaryColor,
      roughness: visual.material.roughness,
      metalness: visual.material.metalness,
      bumpScale: visual.bumpScale,
    });

    primaryMesh = new THREE.Mesh(sphereGeo, surfaceMaterial);
    primaryMesh.userData.characterId = profile.id;
    spinGroup.add(primaryMesh);

    const activeSurfaceMat = surfaceMaterial;

    if (quality.textureResolution === '2k') {
      const fastAlbedoUrl = resolveTextures?.(visual.textureSet, '1k')?.albedo;
      if (fastAlbedoUrl && fastAlbedoUrl !== texUrls?.albedo) {
        textureCache.loadAsync(fastAlbedoUrl, true, anisotropy, isStale, (fastTex) => {
          if (!activeSurfaceMat.map) {
            activeSurfaceMat.map = fastTex;
            activeSurfaceMat.color.setHex(0xffffff);
            if (visual.hasCraters && visual.bumpScale > 0) {
              activeSurfaceMat.bumpMap = fastTex;
            }
            activeSurfaceMat.needsUpdate = true;
            onTextureReady?.();
          }
        });
      }
    }

    textureCache.loadAsync(
      texUrls?.albedo,
      true,
      anisotropy,
      isStale,
      (tex) => {
        activeSurfaceMat.map = tex;
        activeSurfaceMat.color.setHex(0xffffff);
        if (visual.hasCraters && visual.bumpScale > 0) {
          activeSurfaceMat.bumpMap = tex;
        }
        activeSurfaceMat.needsUpdate = true;
        onTextureReady?.();
      },
      onTextureError
    );

    if (quality.enableNormalMap && visual.hasNormalMap && texUrls?.normal) {
      textureCache.loadAsync(texUrls.normal, false, anisotropy, isStale, (tex) => {
        activeSurfaceMat.normalMap = tex;
        activeSurfaceMat.normalScale = new THREE.Vector2(1.35, 1.35);
        activeSurfaceMat.needsUpdate = true;
        onTextureReady?.();
      });
    }

    if (visual.hasRoughnessMap && texUrls?.roughness) {
      textureCache.loadAsync(texUrls.roughness, false, anisotropy, isStale, (tex) => {
        activeSurfaceMat.roughnessMap = tex;
        activeSurfaceMat.roughness = 1.0;
        activeSurfaceMat.needsUpdate = true;
        onTextureReady?.();
      });
    }

    if (visual.hasNightMap && texUrls?.night) {
      textureCache.loadAsync(texUrls.night, true, anisotropy, isStale, (tex) => {
        activeSurfaceMat.emissiveMap = tex;
        activeSurfaceMat.emissive = new THREE.Color('#f2b661');
        activeSurfaceMat.emissiveIntensity = 0.28;
        activeSurfaceMat.needsUpdate = true;
        onTextureReady?.();
      });
    }

    if (quality.enableClouds && visual.clouds && texUrls?.clouds) {
      const cloudsGeo = new THREE.SphereGeometry(1.008, quality.sphereSegments, 36);
      const cloudsMat = new THREE.MeshStandardMaterial({
        color: '#f5f8fc',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        roughness: 0.95,
        metalness: 0.0,
      });
      cloudMesh = new THREE.Mesh(cloudsGeo, cloudsMat);
      tiltGroup.add(cloudMesh);

      textureCache.loadAsync(texUrls.clouds, false, anisotropy, isStale, (tex) => {
        cloudsMat.alphaMap = tex;
        cloudsMat.opacity = visual.clouds!.opacity;
        cloudsMat.needsUpdate = true;
        onTextureReady?.();
      });
    }
  }

  if (quality.enableAtmosphereShader && visual.atmosphere && !visual.emission) {
    const atmoGeo = new THREE.SphereGeometry(
      1.0 + visual.atmosphere.thickness * 0.42,
      Math.min(48, quality.sphereSegments),
      32
    );
    const atmoMat = createAtmosphereMaterial({
      color: visual.atmosphere.color,
      auroraColor: visual.atmosphere.auroraAccent,
      rimStrength: visual.atmosphere.rimStrength,
      lightDirection: keyLightDirection,
    });
    const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
    tiltGroup.add(atmoMesh);
    shaderHandles.push({ kind: 'atmosphere', material: atmoMat });
  }

  if (visual.rings) {
    const ringGeo = new THREE.RingGeometry(
      visual.rings.innerRadius,
      visual.rings.outerRadius,
      96,
      2
    );
    const pos = ringGeo.attributes.position;
    const uv = ringGeo.attributes.uv;
    const v3 = new THREE.Vector3();
    const span = Math.max(0.001, visual.rings.outerRadius - visual.rings.innerRadius);
    for (let i = 0; i < pos.count; i++) {
      v3.fromBufferAttribute(pos, i);
      const u = THREE.MathUtils.clamp((v3.length() - visual.rings.innerRadius) / span, 0, 1);
      uv.setXY(i, u, 0.5);
    }
    uv.needsUpdate = true;

    const ringMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(visual.rings.color),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: visual.rings.opacity,
      roughness: 0.78,
      metalness: 0.04,
      depthWrite: false,
      alphaTest: 0.015,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = Math.PI / 2 - visual.rings.tiltRad;
    tiltGroup.add(ringMesh);

    if (texUrls?.ringAlpha) {
      textureCache.loadAsync(texUrls.ringAlpha, true, anisotropy, isStale, (tex) => {
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        ringMat.map = tex;
        ringMat.needsUpdate = true;
        onTextureReady?.();
      });
    }
  }

  let orbitalAccentPivot: THREE.Group | null = null;
  if (visual.orbitalAccent) {
    const accent = visual.orbitalAccent;
    const accentGroup = new THREE.Group();
    accentGroup.rotation.x = accent.tiltRad;
    accentGroup.rotation.z = -0.14;

    const trackGeo = new THREE.RingGeometry(accent.innerRadius, accent.outerRadius, 72);
    const trackMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(accent.color),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: accent.opacity,
      depthWrite: false,
    });
    const trackMesh = new THREE.Mesh(trackGeo, trackMat);
    trackMesh.rotation.x = Math.PI / 2;
    accentGroup.add(trackMesh);

    const moonletRadius = (accent.innerRadius + accent.outerRadius) * 0.5;
    const moonletCount = Math.max(1, accent.moonletCount);
    for (let i = 0; i < moonletCount; i++) {
      const angle = (i * Math.PI * 2) / moonletCount + 0.4;
      const mGeo = new THREE.SphereGeometry(0.042, 12, 10);
      const mMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(accent.color),
        roughness: 0.9,
      });
      const mMesh = new THREE.Mesh(mGeo, mMat);
      mMesh.position.set(
        Math.cos(angle) * moonletRadius,
        0,
        Math.sin(angle) * moonletRadius
      );
      accentGroup.add(mMesh);
    }

    tiltGroup.add(accentGroup);
    orbitalAccentPivot = accentGroup;
  }

  let eyeRig: CelestialEyeRig | null = null;
  if (visual.eyes) {
    eyeRig = createCelestialEyeRig(visual.eyes, Boolean(visual.emission));
    tiltGroup.add(eyeRig.group);
  }

  if (quality.enableSubMoon && visual.subMoon) {
    const subPivot = new THREE.Group();
    subPivot.rotation.z = 0.22;
    const moonGeo = new THREE.SphereGeometry(visual.subMoon.radius, 18, 14);
    const moonMat = new THREE.MeshStandardMaterial({
      color: visual.subMoon.color,
      roughness: 0.92,
    });
    const subMesh = new THREE.Mesh(moonGeo, moonMat);
    subMesh.position.set(visual.subMoon.distance, 0.14, 0);
    subPivot.add(subMesh);
    root.add(subPivot);
    subMoonPivot = subPivot;
  }

    return {
    profile,
    root,
    primaryMesh,
    spinGroup,
    cloudMesh,
    subMoonPivot,
    orbitalAccentPivot,
    eyeRig,
    surfaceMaterial,
    shaderHandles,
    dispose: () => {
      disposeObjectSubtree(root);
      root.clear();
    },
  };
}

export function applyShaderUniformsToAssembly(params: {
  assembly: CelestialBodyAssembly;
  elapsedSec: number;
  reducedMotion: boolean;
  emotionProfile: EmotionVisualProfile;
  warmth: number;
  rimMultiplier: number;
  coronaMultiplier: number;
  audioLevel: number;
  depthBrightness?: number;
  emotion?: CompanionEmotion;
  pointerX?: number;
  pointerY?: number;
  blinkEnabled?: boolean;
}): void {
  const {
    assembly,
    elapsedSec,
    reducedMotion,
    emotionProfile,
    warmth,
    rimMultiplier,
    coronaMultiplier,
    audioLevel,
    depthBrightness = 1,
    emotion = 'idle',
    pointerX = 0,
    pointerY = 0,
    blinkEnabled = true,
  } = params;

  assembly.eyeRig?.update({
    elapsedSec,
    emotion,
    pointerX,
    pointerY,
    audioLevel,
    reducedMotion,
    blinkEnabled,
  });

  const pulseWave = reducedMotion ? 0 : Math.sin(elapsedSec * emotionProfile.pulseSpeed) * 0.04;

  for (const handle of assembly.shaderHandles) {
    if (handle.kind === 'atmosphere') {
      handle.material.uniforms.uEmotionMultiplier.value =
        (rimMultiplier + pulseWave) * depthBrightness;
      handle.material.uniforms.uAudioLevel.value = audioLevel;
      handle.material.uniforms.uTime.value = elapsedSec;
    } else if (handle.kind === 'solar-surface') {
      handle.material.uniforms.uWarmth.value = warmth;
      handle.material.uniforms.uActivity.value = coronaMultiplier * depthBrightness;
      handle.material.uniforms.uAudioLevel.value = audioLevel;
      handle.material.uniforms.uTime.value = elapsedSec;
    } else if (handle.kind === 'solar-corona') {
      handle.material.uniforms.uStrength.value =
        (0.85 * coronaMultiplier + pulseWave * 1.4) * depthBrightness;
      handle.material.uniforms.uAudioLevel.value = audioLevel;
      handle.material.uniforms.uTime.value = elapsedSec;
    }
  }
}
