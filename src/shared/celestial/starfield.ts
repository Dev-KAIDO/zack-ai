/**
 * Layered Deep-Space Starfield & Nebula Backdrop for CelestialSceneEngine.
 *
 * Creates two depth shells of circular stellar points with temperature-varied
 * colors (gold, warm white, cool silver-blue) and subtle pointer parallax.
 *
 * @module shared/celestial/starfield
 */

import * as THREE from 'three';

function createDeterministicRng(seed = 20261129): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export class DeepSpaceStarfield {
  public readonly group: THREE.Group;
  private readonly nearPoints: THREE.Points;
  private readonly farPoints: THREE.Points;
  private readonly nearGeo: THREE.BufferGeometry;
  private readonly farGeo: THREE.BufferGeometry;
  private readonly nearMat: THREE.ShaderMaterial;
  private readonly farMat: THREE.ShaderMaterial;

  constructor(starCount: number) {
    this.group = new THREE.Group();

    const nearCount = Math.max(40, Math.round(starCount * 0.35));
    const farCount = Math.max(80, starCount - nearCount);

    const { geometry: nGeo, material: nMat } = this.buildLayer(nearCount, 12, 22, 2.3, 0.88, 101);
    const { geometry: fGeo, material: fMat } = this.buildLayer(farCount, 24, 48, 1.5, 0.62, 707);

    this.nearGeo = nGeo;
    this.farGeo = fGeo;
    this.nearMat = nMat;
    this.farMat = fMat;

    this.nearPoints = new THREE.Points(this.nearGeo, this.nearMat);
    this.farPoints = new THREE.Points(this.farGeo, this.farMat);

    this.group.add(this.farPoints);
    this.group.add(this.nearPoints);
  }

  private buildLayer(
    count: number,
    minRadius: number,
    maxRadius: number,
    pointSize: number,
    opacity: number,
    seed: number
  ): { geometry: THREE.BufferGeometry; material: THREE.ShaderMaterial } {
    const rng = createDeterministicRng(seed);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const scales = new Float32Array(count);

    const stellarPalette = [
      new THREE.Color('#f4f1ea'), // warm white
      new THREE.Color('#e9d2a6'), // pale gold
      new THREE.Color('#b8cbe8'), // cool silver-blue
      new THREE.Color('#d8e2f4'), // lunar blue-white
      new THREE.Color('#e0a87d'), // faint orange dwarf
    ];

    for (let i = 0; i < count; i++) {
      const u = rng();
      const v = rng();
      const theta = u * 2.0 * Math.PI;
      const phi = Math.acos(2.0 * v - 1.0);
      const radius = minRadius + rng() * (maxRadius - minRadius);

      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = radius * Math.cos(phi) - 6.0;

      const c = stellarPalette[Math.floor(rng() * stellarPalette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      scales[i] = 0.55 + rng() * 0.9;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      uniforms: {
        uPointSize: { value: pointSize },
        uOpacity: { value: opacity },
      },
      vertexShader: /* glsl */ `
        attribute float aScale;
        varying vec3 vColor;
        uniform float uPointSize;

        void main() {
          vColor = color;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(uPointSize * aScale * (22.0 / max(1.0, -mvPosition.z)), 1.0, 5.5);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        uniform float uOpacity;

        void main() {
          vec2 cxy = 2.0 * gl_PointCoord - 1.0;
          float r = dot(cxy, cxy);
          if (r > 1.0) discard;
          float alpha = pow(1.0 - r, 1.8) * uOpacity;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
    });

    return { geometry, material };
  }

  public update(elapsedSec: number, parallaxX: number, parallaxY: number, reducedMotion: boolean): void {
    if (reducedMotion) {
      this.nearPoints.rotation.set(parallaxY * 0.02, parallaxX * 0.03, 0);
      this.farPoints.rotation.set(parallaxY * 0.01, parallaxX * 0.015, 0);
      return;
    }
    this.nearPoints.rotation.y = elapsedSec * 0.004 + parallaxX * 0.06;
    this.nearPoints.rotation.x = parallaxY * 0.04;
    this.farPoints.rotation.y = elapsedSec * 0.0018 + parallaxX * 0.025;
    this.farPoints.rotation.x = parallaxY * 0.018;
  }

  public dispose(): void {
    this.nearGeo.dispose();
    this.farGeo.dispose();
    this.nearMat.dispose();
    this.farMat.dispose();
  }
}
