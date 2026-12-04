import * as THREE from 'three';
import type { CompanionEmotion } from '../types';
import type { EyeStyleDefinition } from '../characters/catalog';

export interface CelestialEyeRig {
  group: THREE.Group;
  update: (params: {
    elapsedSec: number;
    emotion: CompanionEmotion;
    pointerX: number;
    pointerY: number;
    audioLevel: number;
    reducedMotion: boolean;
    blinkEnabled?: boolean;
  }) => void;
}

interface SingleEyeRefs {
  side: -1 | 1;
  socketGroup: THREE.Group;
  gazePivot: THREE.Group;
  upperLid: THREE.Mesh;
  lowerLid: THREE.Mesh;
  scleraMat: THREE.MeshStandardMaterial;
  irisMesh: THREE.Mesh;
  pupilMesh: THREE.Mesh;
}

interface EmotionEyePose {
  upperOpenRad: number;
  lowerOpenRad: number;
  lidRollRad: number;
  pupilScale: number;
  gazeBiasY: number;
  irisEmissive: number;
}

const EMOTION_EYE_POSES: Record<CompanionEmotion, EmotionEyePose> = {
  idle: {
    upperOpenRad: -1.16,
    lowerOpenRad: 1.18,
    lidRollRad: 0.0,
    pupilScale: 1.0,
    gazeBiasY: 0.0,
    irisEmissive: 0.16,
  },
  curious: {
    upperOpenRad: -1.26,
    lowerOpenRad: 1.2,
    lidRollRad: -0.06,
    pupilScale: 1.12,
    gazeBiasY: 0.04,
    irisEmissive: 0.24,
  },
  thinking: {
    upperOpenRad: -0.94,
    lowerOpenRad: 1.04,
    lidRollRad: 0.04,
    pupilScale: 0.94,
    gazeBiasY: 0.11,
    irisEmissive: 0.2,
  },
  speaking: {
    upperOpenRad: -1.2,
    lowerOpenRad: 1.12,
    lidRollRad: 0.0,
    pupilScale: 1.06,
    gazeBiasY: 0.0,
    irisEmissive: 0.28,
  },
  happy: {
    upperOpenRad: -1.22,
    lowerOpenRad: 0.72,
    lidRollRad: -0.05,
    pupilScale: 1.12,
    gazeBiasY: 0.02,
    irisEmissive: 0.3,
  },
  concerned: {
    upperOpenRad: -0.92,
    lowerOpenRad: 1.05,
    lidRollRad: 0.19,
    pupilScale: 0.92,
    gazeBiasY: -0.04,
    irisEmissive: 0.16,
  },
  focused: {
    upperOpenRad: -1.04,
    lowerOpenRad: 0.98,
    lidRollRad: 0.06,
    pupilScale: 0.96,
    gazeBiasY: 0.0,
    irisEmissive: 0.22,
  },
  sleepy: {
    upperOpenRad: -0.58,
    lowerOpenRad: 0.94,
    lidRollRad: 0.02,
    pupilScale: 0.86,
    gazeBiasY: -0.05,
    irisEmissive: 0.1,
  },
  celebrating: {
    upperOpenRad: -1.3,
    lowerOpenRad: 0.66,
    lidRollRad: -0.08,
    pupilScale: 1.18,
    gazeBiasY: 0.05,
    irisEmissive: 0.36,
  },
  listening: {
    upperOpenRad: -1.24,
    lowerOpenRad: 1.2,
    lidRollRad: -0.02,
    pupilScale: 1.14,
    gazeBiasY: 0.02,
    irisEmissive: 0.26,
  },
  error: {
    upperOpenRad: -0.86,
    lowerOpenRad: 0.98,
    lidRollRad: 0.24,
    pupilScale: 0.84,
    gazeBiasY: -0.02,
    irisEmissive: 0.2,
  },
};

function computeBlinkAmount(elapsedSec: number): number {
  const period = 4.6;
  const phase = elapsedSec % period;
  const blinkStart = 4.22;
  const blinkDuration = 0.17;
  if (phase >= blinkStart && phase <= blinkStart + blinkDuration) {
    const t = (phase - blinkStart) / blinkDuration;
    return Math.sin(t * Math.PI);
  }
  return 0;
}

/**
 * Builds sculpted 3D orbital eyes contoured smoothly to the celestial sphere
 * surface rather than pasted flat decals. Attaches cleanly to `tiltGroup` so
 * planetary axial spin continues behind the companion's expressive gaze.
 */
export function createCelestialEyeRig(
  style: EyeStyleDefinition,
  isEmissiveHost = false
): CelestialEyeRig {
  const group = new THREE.Group();
  group.name = 'CelestialEyeRig';

  const rEye = 0.148 * style.eyeScale;
  const zSquash = 0.36;
  const forwardAxis = new THREE.Vector3(0, 0, 1);

  const socketMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(style.socketColor),
    emissive: new THREE.Color(style.socketColor),
    emissiveIntensity: isEmissiveHost ? 0.16 : 0.08,
    roughness: 0.62,
    metalness: 0.08,
  });

  const lidMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(style.socketColor),
    emissive: new THREE.Color(style.socketColor),
    emissiveIntensity: isEmissiveHost ? 0.14 : 0.06,
    roughness: 0.56,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  const irisMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(style.irisColor),
    emissive: new THREE.Color(style.irisColor),
    emissiveIntensity: 0.18,
    roughness: 0.32,
    metalness: 0.08,
  });

  const pupilMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#090c14'),
    roughness: 0.22,
    metalness: 0.1,
  });

  const highlightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(style.highlightColor),
  });

  // Shared geometries across both eyes (all disposed cleanly via disposeObjectSubtree)
  const bezelGeo = new THREE.TorusGeometry(rEye * 1.03, rEye * 0.095, 10, 28);
  const scleraGeo = new THREE.SphereGeometry(rEye, 24, 18);
  scleraGeo.scale(1.0, 1.09, zSquash);

  const upperLidGeo = new THREE.SphereGeometry(
    rEye * 1.055,
    22,
    12,
    0,
    Math.PI,
    0,
    Math.PI * 0.52
  );
  upperLidGeo.scale(1.03, 1.11, zSquash * 1.05);

  const lowerLidGeo = new THREE.SphereGeometry(
    rEye * 1.055,
    22,
    12,
    0,
    Math.PI,
    Math.PI * 0.48,
    Math.PI * 0.52
  );
  lowerLidGeo.scale(1.03, 1.11, zSquash * 1.05);

  const irisGeo = new THREE.CircleGeometry(rEye * 0.57, 24);
  const pupilGeo = new THREE.CircleGeometry(rEye * 0.31, 20);
  const sparkMainGeo = new THREE.CircleGeometry(rEye * 0.135, 14);
  const sparkSubGeo = new THREE.CircleGeometry(rEye * 0.068, 12);

  const eyes: SingleEyeRefs[] = [];
  let smoothedUpper = EMOTION_EYE_POSES.idle.upperOpenRad;
  let smoothedLower = EMOTION_EYE_POSES.idle.lowerOpenRad;
  let smoothedRoll = 0;
  let smoothedGazeX = 0;
  let smoothedGazeY = 0;
  let smoothedPupilScale = 1;

  for (const side of [-1, 1] as const) {
    const azimuth = side * style.separationRad;
    const elevation = style.elevationRad;

    const normalDir = new THREE.Vector3(
      Math.sin(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      Math.cos(azimuth) * Math.cos(elevation)
    ).normalize();

    const socketGroup = new THREE.Group();
    socketGroup.position.copy(normalDir).multiplyScalar(0.994);
    socketGroup.quaternion.setFromUnitVectors(forwardAxis, normalDir);

    const bezelMesh = new THREE.Mesh(bezelGeo, socketMat);
    bezelMesh.position.set(0, 0, rEye * 0.055);
    bezelMesh.scale.set(1.0, 1.09, 0.62);
    socketGroup.add(bezelMesh);

    const scleraMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(style.scleraColor),
      emissive: new THREE.Color(style.scleraColor),
      emissiveIntensity: isEmissiveHost ? 0.32 : 0.14,
      roughness: 0.28,
      metalness: 0.02,
    });
    const scleraMesh = new THREE.Mesh(scleraGeo, scleraMat);
    socketGroup.add(scleraMesh);

    // Pivot chosen behind eye cap so rotated iris glides tangent to scaled sclera dome
    const gazePivot = new THREE.Group();
    gazePivot.position.set(0, 0, -rEye * 0.65);

    const irisMesh = new THREE.Mesh(irisGeo, irisMat);
    irisMesh.position.set(0, 0, rEye * (0.65 + zSquash + 0.018));

    const pupilMesh = new THREE.Mesh(pupilGeo, pupilMat);
    pupilMesh.position.set(0, 0, rEye * 0.008);
    irisMesh.add(pupilMesh);

    const sparkMain = new THREE.Mesh(sparkMainGeo, highlightMat);
    sparkMain.position.set(rEye * 0.18, rEye * 0.19, rEye * 0.015);
    irisMesh.add(sparkMain);

    const sparkSub = new THREE.Mesh(sparkSubGeo, highlightMat);
    sparkSub.position.set(-rEye * 0.15, -rEye * 0.15, rEye * 0.015);
    irisMesh.add(sparkSub);

    gazePivot.add(irisMesh);
    socketGroup.add(gazePivot);

    const upperLid = new THREE.Mesh(upperLidGeo, lidMat);
    upperLid.rotation.x = EMOTION_EYE_POSES.idle.upperOpenRad;
    socketGroup.add(upperLid);

    const lowerLid = new THREE.Mesh(lowerLidGeo, lidMat);
    lowerLid.rotation.x = EMOTION_EYE_POSES.idle.lowerOpenRad;
    socketGroup.add(lowerLid);

    group.add(socketGroup);
    eyes.push({
      side,
      socketGroup,
      gazePivot,
      upperLid,
      lowerLid,
      scleraMat,
      irisMesh,
      pupilMesh,
    });
  }

  return {
    group,
    update: ({
      elapsedSec,
      emotion,
      pointerX,
      pointerY,
      audioLevel,
      reducedMotion,
      blinkEnabled = true,
    }) => {
      const target = EMOTION_EYE_POSES[emotion] ?? EMOTION_EYE_POSES.idle;
      const lerpFactor = reducedMotion ? 1 : 0.14;

      const clampedPx = Math.max(-1, Math.min(1, pointerX));
      const clampedPy = Math.max(-1, Math.min(1, pointerY));

      const curiousLift =
        !reducedMotion && emotion === 'curious' ? Math.sin(elapsedSec * 2.1) * 0.035 : 0;
      const idleMicroScan =
        !reducedMotion && emotion === 'idle' ? Math.sin(elapsedSec * 0.65) * 0.025 : 0;

      const targetGazeX = THREE.MathUtils.clamp(
        clampedPx * 0.15 + idleMicroScan,
        -0.17,
        0.17
      );
      const targetGazeY = THREE.MathUtils.clamp(
        -clampedPy * 0.11 + target.gazeBiasY + curiousLift,
        -0.15,
        0.15
      );

      smoothedUpper += (target.upperOpenRad - smoothedUpper) * lerpFactor;
      smoothedLower += (target.lowerOpenRad - smoothedLower) * lerpFactor;
      smoothedRoll += (target.lidRollRad - smoothedRoll) * lerpFactor;
      smoothedGazeX += (targetGazeX - smoothedGazeX) * lerpFactor;
      smoothedGazeY += (targetGazeY - smoothedGazeY) * lerpFactor;
      smoothedPupilScale += (target.pupilScale - smoothedPupilScale) * lerpFactor;

      const blink = reducedMotion || !blinkEnabled ? 0 : computeBlinkAmount(elapsedSec);
      const speechLift =
        !reducedMotion && emotion === 'speaking' ? audioLevel * 0.09 : 0;

      const activeUpper = THREE.MathUtils.lerp(
        smoothedUpper - speechLift,
        0.06,
        blink
      );
      const activeLower = THREE.MathUtils.lerp(
        smoothedLower + speechLift * 0.6,
        -0.02,
        blink
      );

      irisMat.emissiveIntensity = target.irisEmissive + audioLevel * 0.18;

      for (const eye of eyes) {
        // Subtle asymmetric curiosity on curious emotion
        const asymmetricDelta = emotion === 'curious' && eye.side === 1 ? -0.1 : 0;
        eye.upperLid.rotation.x = activeUpper + asymmetricDelta;
        eye.upperLid.rotation.z = eye.side * smoothedRoll;
        eye.lowerLid.rotation.x = activeLower;

        eye.gazePivot.rotation.y = smoothedGazeX;
        eye.gazePivot.rotation.x = -smoothedGazeY;

        eye.pupilMesh.scale.setScalar(smoothedPupilScale);
        eye.irisMesh.scale.setScalar(
          1 + (emotion === 'celebrating' ? 0.06 : 0) + audioLevel * 0.04
        );
      }
    },
  };
}
