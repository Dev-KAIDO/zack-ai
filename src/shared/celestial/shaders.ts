/**
 * Custom Celestial GLSL Shaders — Atmospheric Limb Scattering, Solar Convection,
 * and Corona Halo materials for Three.js.
 *
 * Designed for physical plausibility and calm deep-space elegance without neon wash.
 *
 * @module shared/celestial/shaders
 */

import * as THREE from 'three';

/**
 * View-space Fresnel limb atmosphere shader (Earth Rayleigh rim, Mars dust limb, Moon exosphere).
 */
export function createAtmosphereMaterial(params: {
  color: string;
  auroraColor?: string;
  rimStrength: number;
  lightDirection: THREE.Vector3;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.AddEquation,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uColor: { value: new THREE.Color(params.color) },
      uAuroraColor: { value: new THREE.Color(params.auroraColor ?? params.color) },
      uHasAurora: { value: params.auroraColor ? 1.0 : 0.0 },
      uRimStrength: { value: params.rimStrength },
      uEmotionMultiplier: { value: 1.0 },
      uAudioLevel: { value: 0.0 },
      uTime: { value: 0.0 },
      uLightDir: { value: params.lightDirection.clone().normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      void main() {
        vLocalPos = position;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uAuroraColor;
      uniform float uHasAurora;
      uniform float uRimStrength;
      uniform float uEmotionMultiplier;
      uniform float uAudioLevel;
      uniform float uTime;
      uniform vec3 uLightDir;

      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      void main() {
        float ndotv = clamp(dot(normalize(vWorldNormal), normalize(vViewDir)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 3.2);
        float daySide = smoothstep(-0.35, 0.55, dot(normalize(vWorldNormal), normalize(uLightDir)));
        float twilightBand = mix(0.24, 1.0, daySide);

        float pulse = 1.0 + uAudioLevel * 0.28 + sin(uTime * 1.4) * 0.03;
        float polarMask = smoothstep(0.62, 0.92, abs(normalize(vLocalPos).y));
        float auroraShimmer = 0.5 + 0.5 * sin(vLocalPos.x * 5.0 + uTime * 0.8);
        vec3 baseCol = mix(
          uColor,
          uAuroraColor,
          uHasAurora * polarMask * auroraShimmer * 0.45 * (1.0 - daySide * 0.5)
        );

        float alpha = clamp(fresnel * uRimStrength * uEmotionMultiplier * twilightBand * pulse * 0.82, 0.0, 0.92);
        gl_FragColor = vec4(baseCol * (0.95 + uAudioLevel * 0.2), alpha);
      }
    `,
  });
}

/**
 * Solar photosphere convection shader combining the real Solar System Scope map
 * with animated granulation cells, limb darkening, and warm flare activity.
 */
export function createSolarSurfaceMaterial(baseMap: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: baseMap },
      uHasMap: { value: baseMap ? 1.0 : 0.0 },
      uTime: { value: 0.0 },
      uWarmth: { value: 0.0 },
      uActivity: { value: 1.0 },
      uAudioLevel: { value: 0.0 },
      uBaseColor: { value: new THREE.Color('#f4a242') },
      uHotColor: { value: new THREE.Color('#fff1c4') },
      uCoolColor: { value: new THREE.Color('#b83e16') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      void main() {
        vUv = uv;
        vLocalPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform float uTime;
      uniform float uWarmth;
      uniform float uActivity;
      uniform float uAudioLevel;
      uniform vec3 uBaseColor;
      uniform vec3 uHotColor;
      uniform vec3 uCoolColor;

      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
              mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
              mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise3(p);
          p *= 2.08;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        float t = uTime * 0.14 * uActivity;
        float gran = fbm(vLocalPos * 5.4 + vec3(t, -t * 0.7, t * 0.45));
        float fineGran = noise3(vLocalPos * 16.5 - vec3(t * 1.4));
        float plasma = mix(gran, fineGran, 0.34);
        float sunspots = 1.0 - 0.38 * smoothstep(0.26, 0.09, gran);

        vec3 procCol = mix(uCoolColor, uBaseColor, smoothstep(0.24, 0.62, plasma));
        procCol = mix(procCol, uHotColor, smoothstep(0.58, 0.88, plasma));

        vec3 texCol = uHasMap > 0.5 ? texture2D(uMap, vUv).rgb : procCol;
        vec3 surface = mix(texCol, texCol * (0.76 + plasma * 0.50), 0.55) * sunspots;

        // Physical solar limb darkening + warm chromosphere rim (controlled center so eyes remain crisp)
        float mu = clamp(dot(normalize(vNormalWorld), normalize(vViewDir)), 0.0, 1.0);
        float limbDarkening = pow(mu, 0.46);
        vec3 edgeTint = mix(vec3(0.86, 0.28, 0.06), vec3(1.0, 0.84, 0.54), limbDarkening);

        float boost = 0.94 + uWarmth * 0.20 + uAudioLevel * 0.24;
        vec3 finalCol = clamp(surface * edgeTint * boost, 0.0, 1.12);
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
}

/**
 * Soft radial coronal envelope shader (renders back-side glow without harsh polygon edges).
 */
export function createSolarCoronaMaterial(coronaColor: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.AddEquation,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uColor: { value: new THREE.Color(coronaColor) },
      uTime: { value: 0.0 },
      uStrength: { value: 0.9 },
      uAudioLevel: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      void main() {
        vLocalPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uStrength;
      uniform float uAudioLevel;

      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      void main() {
        float facing = clamp(-dot(normalize(vNormalWorld), normalize(vViewDir)), 0.0, 1.0);
        float flareA = sin(vLocalPos.x * 7.2 + uTime * 1.15) * cos(vLocalPos.y * 6.4 - uTime * 0.85);
        float flareB = sin(vLocalPos.y * 10.4 + vLocalPos.z * 5.2 - uTime * 1.6);
        float streamer = 0.84 + 0.12 * flareA + 0.06 * flareB;
        float outerFade = smoothstep(0.06, 0.44, facing);
        float glow = pow(facing, 3.1) * outerFade * uStrength * streamer * (1.0 + uAudioLevel * 0.30);
        float alpha = clamp(glow * 0.84, 0.0, 0.84);
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });
}
