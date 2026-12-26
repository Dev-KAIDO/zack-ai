/**
 * Deep-Space Milky Way Night Sky Backdrop (`SpaceBackdrop`)
 *
 * Renders a two-layer hardware-accelerated canvas backdrop:
 *  1. Static offscreen-cached Milky Way galaxy sky (diagonal sapphire/indigo
 *     nebula veil, subtle dust rifts, ~1,400 deterministic stars with realistic
 *     stellar temperatures, and crisp hero star diffraction glints).
 *  2. Lightweight transparent animation layer for organic star twinkling and
 *     multi-trajectory glowing shooting stars (meteors with tapered tails).
 *
 * Strictly pauses `requestAnimationFrame` when `reducedMotion`, OS
 * `prefers-reduced-motion: reduce`, or `document.hidden` is active while
 * keeping the full static starry Milky Way visible.
 *
 * @module renderer/components/ui/SpaceBackdrop
 */

import React, { useEffect, useRef } from 'react';

interface SpaceBackdropProps {
  reducedMotion?: boolean;
}

interface StarDef {
  x: number;
  y: number;
  radius: number;
  baseAlpha: number;
  r: number;
  g: number;
  b: number;
  isHero: boolean;
  twinkleSpeed: number;
  twinklePhase: number;
  twinkleAmp: number;
}

interface ShootingStar {
  startX: number;
  startY: number;
  dirX: number;
  dirY: number;
  distance: number;
  tailLength: number;
  startedAt: number;
  durationMs: number;
  peakAlpha: number;
  thickness: number;
  warm: boolean;
}

const STELLAR_RGB: ReadonlyArray<readonly [number, number, number]> = [
  [255, 255, 255], // crisp pure white
  [234, 240, 250], // cool silver white
  [214, 226, 246], // pale starlight silver
  [255, 240, 214], // delicate pale gold
  [255, 218, 174], // faint warm amber
  [196, 214, 244], // subtle ice glint
];

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianRand(rng: () => number): number {
  return (rng() + rng() + rng() - 1.5) / 0.866;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function buildSkyScene(
  width: number,
  height: number,
  ctx: CanvasRenderingContext2D,
  includeAnimatedOnBase = false
): StarDef[] {
  const rng = createSeededRng(20261224);
  const maxDim = Math.max(width, height);
  const minDim = Math.min(width, height);

  // 1. Calm velvety deep-space charcoal-slate base (still unmistakably space, gentler next to white text & planets)
  const skyGrad = ctx.createLinearGradient(0, 0, width * 0.72, height);
  skyGrad.addColorStop(0, '#0b0f18');
  skyGrad.addColorStop(0.42, '#0e1320');
  skyGrad.addColorStop(0.76, '#111623');
  skyGrad.addColorStop(1, '#0c101b');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, height);

  // Soft quiet reading-zone attenuation: keeps margins sparkling while clearing harsh stars behind open text
  const readingDimAt = (x: number, y: number): number => {
    const nx = (x - width * 0.42) / Math.max(1, width * 0.36);
    const ny = (y - height * 0.5) / Math.max(1, height * 0.48);
    const dist = Math.hypot(nx, ny);
    const t = clamp(dist / 1.12, 0, 1);
    return 0.16 + 0.84 * (t * t);
  };

  // Subtle deep-graphite cosmic lift so space feels airy and harmonious with colorful planets
  const glowA = ctx.createRadialGradient(
    width * 0.44,
    height * 0.46,
    minDim * 0.05,
    width * 0.44,
    height * 0.46,
    maxDim * 0.64
  );
  glowA.addColorStop(0, 'rgba(44, 54, 78, 0.22)');
  glowA.addColorStop(0.5, 'rgba(26, 33, 50, 0.14)');
  glowA.addColorStop(1, 'rgba(11, 15, 24, 0)');
  ctx.fillStyle = glowA;
  ctx.fillRect(0, 0, width, height);

  const glowHorizon = ctx.createRadialGradient(
    width * 0.52,
    height * 1.05,
    minDim * 0.05,
    width * 0.52,
    height * 1.05,
    maxDim * 0.55
  );
  glowHorizon.addColorStop(0, 'rgba(34, 42, 62, 0.20)');
  glowHorizon.addColorStop(0.55, 'rgba(18, 24, 38, 0.10)');
  glowHorizon.addColorStop(1, 'rgba(11, 15, 24, 0)');
  ctx.fillStyle = glowHorizon;
  ctx.fillRect(0, 0, width, height);

  // 2. Diagonal Milky Way silver-smoke galactic band (restraint keeps sky deeply black!)
  const spineStart = { x: -width * 0.06, y: height * 0.2 };
  const spineEnd = { x: width * 1.08, y: height * 0.78 };
  const dx = spineEnd.x - spineStart.x;
  const dy = spineEnd.y - spineStart.y;
  const spineLen = Math.hypot(dx, dy) || 1;
  const perpX = -dy / spineLen;
  const perpY = dx / spineLen;

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Faint cosmic dust veil in cool silver-slate & muted indigo
  for (let i = 0; i < 24; i++) {
    const t = i / 23;
    const bx = spineStart.x + dx * t + (rng() - 0.5) * width * 0.09;
    const by = spineStart.y + dy * t + (rng() - 0.5) * height * 0.12;
    const rad = maxDim * (0.14 + rng() * 0.12);
    const coreWeight = Math.sin(t * Math.PI);
    const alpha = 0.022 + coreWeight * 0.032;
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, rad);
    const warmDust = rng() > 0.72;
    if (warmDust) {
      g.addColorStop(0, `rgba(92, 86, 108, ${alpha.toFixed(3)})`);
      g.addColorStop(0.5, `rgba(42, 44, 62, ${(alpha * 0.45).toFixed(3)})`);
    } else {
      g.addColorStop(0, `rgba(74, 88, 118, ${alpha.toFixed(3)})`);
      g.addColorStop(0.5, `rgba(34, 42, 62, ${(alpha * 0.48).toFixed(3)})`);
    }
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }

  // Soft silver starlight ridge puffs along galactic core
  for (let i = 0; i < 30; i++) {
    const t = 0.14 + rng() * 0.74;
    const spread = gaussianRand(rng) * minDim * 0.06;
    const bx = spineStart.x + dx * t + perpX * spread;
    const by = spineStart.y + dy * t + perpY * spread;
    const rad = maxDim * (0.045 + rng() * 0.08);
    const centerBell = Math.exp(-Math.pow((t - 0.52) / 0.28, 2));
    const alpha = 0.014 + centerBell * 0.032;
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, rad);
    g.addColorStop(0, `rgba(176, 188, 214, ${alpha.toFixed(3)})`);
    g.addColorStop(0.4, `rgba(88, 102, 132, ${(alpha * 0.48).toFixed(3)})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }

  // Ultra-subtle warm pearl heart near galactic center
  for (let i = 0; i < 6; i++) {
    const t = 0.44 + (rng() - 0.5) * 0.22;
    const spread = gaussianRand(rng) * minDim * 0.032;
    const bx = spineStart.x + dx * t + perpX * spread;
    const by = spineStart.y + dy * t + perpY * spread;
    const rad = maxDim * (0.04 + rng() * 0.04);
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, rad);
    g.addColorStop(0, 'rgba(220, 214, 206, 0.038)');
    g.addColorStop(0.5, 'rgba(130, 136, 158, 0.018)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();

  // 3. Soft dark dust rift wisps carving photographic depth across the band
  ctx.save();
  for (let i = 0; i < 16; i++) {
    const t = 0.16 + rng() * 0.68;
    const spread = (rng() - 0.46) * minDim * 0.06;
    const bx = spineStart.x + dx * t + perpX * spread;
    const by = spineStart.y + dy * t + perpY * spread;
    const rad = maxDim * (0.035 + rng() * 0.055);
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, rad);
    g.addColorStop(0, 'rgba(9, 13, 22, 0.36)');
    g.addColorStop(0.6, 'rgba(11, 15, 24, 0.16)');
    g.addColorStop(1, 'rgba(11, 15, 24, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();

  // 4. Astronomical starfield (~1,150–1,600 crisp stars scaled smoothly by viewport area)
  const areaScale = clamp((width * height) / (1366 * 768), 0.72, 1.45);
  const fieldCount = Math.round(680 * areaScale);
  const bandCount = Math.round(720 * areaScale);
  const brightCount = Math.round(92 * areaScale);
  const heroCount = Math.round(16 * areaScale);

  const animatedStars: StarDef[] = [];

  const drawDot = (
    x: number,
    y: number,
    radius: number,
    alpha: number,
    rgb: readonly [number, number, number],
    haloScale = 0,
    diffraction = false
  ) => {
    const [r, g, b] = rgb;
    if (haloScale > 0) {
      const hRad = radius * haloScale;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, hRad);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${Math.min(1, alpha * 0.65).toFixed(3)})`);
      grad.addColorStop(0.35, `rgba(${r}, ${g}, ${b}, ${(alpha * 0.22).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, hRad, 0, Math.PI * 2);
      ctx.fill();
    }

    if (diffraction) {
      const spikeLen = radius * 5.2;
      ctx.save();
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(alpha * 0.30).toFixed(3)})`;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(x - spikeLen, y);
      ctx.lineTo(x + spikeLen, y);
      ctx.moveTo(x, y - spikeLen);
      ctx.lineTo(x, y + spikeLen);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  };

  // A. Full-sky field pinpoint stars (~15% live twinkle off/on, rest deep static dust)
  for (let i = 0; i < fieldCount; i++) {
    const x = rng() * width;
    const y = rng() * height;
    const mag = Math.pow(rng(), 2.2);
    const radius = 0.45 + mag * 0.85;
    const dim = readingDimAt(x, y);
    const alpha = (0.24 + mag * 0.54) * dim;
    const rgb = STELLAR_RGB[Math.floor(rng() * STELLAR_RGB.length)];
    const twinkles = rng() < 0.28;
    if (twinkles && !includeAnimatedOnBase) {
      animatedStars.push({
        x,
        y,
        radius: radius + 0.12,
        baseAlpha: Math.min(0.95, (alpha + 0.16 * dim)),
        r: rgb[0],
        g: rgb[1],
        b: rgb[2],
        isHero: false,
        twinkleSpeed: 0.72 + rng() * 1.65,
        twinklePhase: rng() * Math.PI * 2,
        twinkleAmp: 0.85,
      });
    } else {
      drawDot(x, y, radius, alpha, rgb);
    }
  }

  // B. Dense galactic star cloud aligned with the Milky Way diagonal band
  for (let i = 0; i < bandCount; i++) {
    const t = rng() * 1.1 - 0.05;
    const spread = gaussianRand(rng) * minDim * 0.16;
    const x = spineStart.x + dx * t + perpX * spread;
    const y = spineStart.y + dy * t + perpY * spread;
    if (x < -4 || x > width + 4 || y < -4 || y > height + 4) continue;
    const mag = Math.pow(rng(), 2.0);
    const radius = 0.45 + mag * 0.88;
    const alpha = (0.22 + mag * 0.44) * readingDimAt(x, y);
    const rgb = STELLAR_RGB[Math.floor(rng() * (STELLAR_RGB.length - 1))];
    drawDot(x, y, radius, alpha, rgb);
  }

  // C. Crisp twinkling medium-bright stars (drawn strictly on fxCanvas when animating so they genuinely dim & brighten)
  for (let i = 0; i < brightCount; i++) {
    const onBand = rng() < 0.55;
    let x: number;
    let y: number;
    if (onBand) {
      const t = rng();
      const spread = gaussianRand(rng) * minDim * 0.22;
      x = spineStart.x + dx * t + perpX * spread;
      y = spineStart.y + dy * t + perpY * spread;
    } else {
      x = rng() * width;
      y = rng() * height;
    }
    if (x < 4 || x > width - 4 || y < 4 || y > height - 4) continue;
    const dim = readingDimAt(x, y);
    const radius = 1.05 + rng() * 0.62;
    const baseAlpha = (0.64 + rng() * 0.26) * dim;
    const rgb = STELLAR_RGB[Math.floor(rng() * STELLAR_RGB.length)];
    if (includeAnimatedOnBase) {
      drawDot(x, y, radius, baseAlpha, rgb, 3.0, false);
    }
    animatedStars.push({
      x,
      y,
      radius,
      baseAlpha,
      r: rgb[0],
      g: rgb[1],
      b: rgb[2],
      isHero: false,
      twinkleSpeed: 0.7 + rng() * 1.5,
      twinklePhase: rng() * Math.PI * 2,
      twinkleAmp: 0.82,
    });
  }

  // D. Hero focal stars with soft halo + fine 4-point diffraction cross (alive breathing scintillation)
  for (let i = 0; i < heroCount; i++) {
    const x = width * (0.06 + rng() * 0.88);
    const y = height * (0.06 + rng() * 0.86);
    const dim = readingDimAt(x, y);
    const radius = 1.55 + rng() * 0.55;
    const baseAlpha = (0.82 + rng() * 0.14) * (0.45 + 0.55 * dim);
    const rgb = STELLAR_RGB[Math.floor(rng() * 5)];
    if (includeAnimatedOnBase) {
      drawDot(x, y, radius, baseAlpha, rgb, 5.0, dim > 0.72);
    }
    animatedStars.push({
      x,
      y,
      radius,
      baseAlpha,
      r: rgb[0],
      g: rgb[1],
      b: rgb[2],
      isHero: dim > 0.72,
      twinkleSpeed: 0.55 + rng() * 0.95,
      twinklePhase: rng() * Math.PI * 2,
      twinkleAmp: 0.76,
    });
  }

  // Calm center reading scrim so white/warm-white prose stays effortlessly legible over space
  const calmZone = ctx.createRadialGradient(
    width * 0.42,
    height * 0.5,
    minDim * 0.1,
    width * 0.42,
    height * 0.5,
    maxDim * 0.52
  );
  calmZone.addColorStop(0, 'rgba(11, 15, 24, 0.56)');
  calmZone.addColorStop(0.62, 'rgba(11, 15, 24, 0.28)');
  calmZone.addColorStop(1, 'rgba(11, 15, 24, 0)');
  ctx.fillStyle = calmZone;
  ctx.fillRect(0, 0, width, height);

  // Gentle vignette edges keeping visual frame grounded
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.46,
    minDim * 0.36,
    width * 0.5,
    height * 0.5,
    maxDim * 0.8
  );
  vig.addColorStop(0, 'rgba(11, 15, 24, 0)');
  vig.addColorStop(1, 'rgba(7, 10, 18, 0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  return animatedStars;
}

function spawnShootingStar(
  width: number,
  height: number,
  nowMs: number,
  rng: () => number,
  laneIndex: number
): ShootingStar {
  // Varied graceful trajectories across upper & mid sky so meteors feel natural
  const lanes = [
    { x0: 0.08, y0: 0.12, angleDeg: 24, dist: 0.34 },
    { x0: 0.62, y0: 0.07, angleDeg: 148, dist: 0.32 },
    { x0: 0.28, y0: 0.06, angleDeg: 31, dist: 0.36 },
    { x0: 0.86, y0: 0.18, angleDeg: 152, dist: 0.30 },
  ];
  const lane = lanes[laneIndex % lanes.length];
  const jitterX = (rng() - 0.5) * 0.1;
  const jitterY = (rng() - 0.5) * 0.06;
  const angleRad = ((lane.angleDeg + (rng() - 0.5) * 6) * Math.PI) / 180;

  return {
    startX: width * clamp(lane.x0 + jitterX, 0.04, 0.94),
    startY: height * clamp(lane.y0 + jitterY, 0.04, 0.38),
    dirX: Math.cos(angleRad),
    dirY: Math.sin(angleRad),
    distance: Math.max(width, height) * (lane.dist + (rng() - 0.5) * 0.08),
    tailLength: 145 + rng() * 95,
    startedAt: nowMs,
    durationMs: 950 + rng() * 480,
    peakAlpha: 0.82 + rng() * 0.16,
    thickness: 1.7 + rng() * 0.8,
    warm: rng() > 0.65,
  };
}

export default function SpaceBackdrop({ reducedMotion = false }: SpaceBackdropProps) {
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const baseCanvas = baseCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!baseCanvas || !fxCanvas) return;

    const baseCtx = baseCanvas.getContext('2d');
    const fxCtx = fxCanvas.getContext('2d');
    if (!baseCtx || !fxCtx) return;

    let width = window.innerWidth || 1366;
    let height = window.innerHeight || 768;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let stars: StarDef[] = [];
    let rafId: number | null = null;
    let activeMeteors: ShootingStar[] = [];
    let laneCursor = 0;
    const meteorRng = createSeededRng(Date.now() & 0xffff);
    let nextMeteorAt = performance.now() + 900;
    let targetPx = 0;
    let targetPy = 0;
    let smoothPx = 0;
    let smoothPy = 0;

    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animate = !reducedMotion && !prefersReduced;

    const resizeAndPaintBase = () => {
      width = Math.max(1, window.innerWidth || 1366);
      height = Math.max(1, window.innerHeight || 768);
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      baseCanvas.width = Math.round(width * dpr);
      baseCanvas.height = Math.round(height * dpr);
      baseCanvas.style.width = `${width}px`;
      baseCanvas.style.height = `${height}px`;
      baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      fxCanvas.width = Math.round(width * dpr);
      fxCanvas.height = Math.round(height * dpr);
      fxCanvas.style.width = `${width}px`;
      fxCanvas.style.height = `${height}px`;
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      stars = buildSkyScene(width, height, baseCtx, !animate);
      if (!animate) {
        fxCtx.clearRect(0, 0, width, height);
      }
    };

    // Pre-bake reusable soft glow sprites (zero per-frame gradient allocations -> super silky!)
    const makeGlowSprite = (rgb: string) => {
      const sp = document.createElement('canvas');
      sp.width = 64;
      sp.height = 64;
      const sctx = sp.getContext('2d');
      if (sctx) {
        const g = sctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, `rgba(${rgb}, 0.72)`);
        g.addColorStop(0.36, `rgba(${rgb}, 0.24)`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        sctx.fillStyle = g;
        sctx.fillRect(0, 0, 64, 64);
      }
      return sp;
    };
    const glowWhite = makeGlowSprite('255,255,255');
    const glowSilver = makeGlowSprite('210,226,250');
    const glowGold = makeGlowSprite('255,228,176');

    const drawFrame = (nowMs: number) => {
      fxCtx.clearRect(0, 0, width, height);

      // Gentle interactive cosmic depth shift following pointer softly
      smoothPx += (targetPx - smoothPx) * 0.05;
      smoothPy += (targetPy - smoothPy) * 0.05;

      // 1. Authentic twinkling stars: genuinely dim down and vividly sparkle using cached glow sprites!
      const tSec = nowMs * 0.001;
      for (const s of stars) {
        const wave = 0.5 + 0.5 * Math.sin(tSec * s.twinkleSpeed + s.twinklePhase);
        const crest = Math.pow(wave, 1.38);
        const brightness = 0.12 + crest * 0.88;
        const alpha = s.baseAlpha * brightness;
        const parallaxScale = s.isHero ? 6.5 : 3.2;
        const sx = s.x + smoothPx * parallaxScale;
        const sy = s.y + smoothPy * parallaxScale;

        if (brightness > 0.3) {
          const haloR = s.radius * (s.isHero ? 5.8 : 3.6);
          const sprite = s.b < s.r - 12 ? glowGold : s.b > s.r + 6 ? glowSilver : glowWhite;
          fxCtx.globalAlpha = Math.min(1, alpha * 0.92);
          fxCtx.drawImage(sprite, sx - haloR, sy - haloR, haloR * 2, haloR * 2);
        }

        if (s.isHero && brightness > 0.48) {
          const spike = s.radius * (4.8 + brightness * 5.8);
          fxCtx.globalAlpha = Math.min(1, alpha * 0.52);
          fxCtx.strokeStyle = `rgb(${s.r}, ${s.g}, ${s.b})`;
          fxCtx.lineWidth = 0.8;
          fxCtx.beginPath();
          fxCtx.moveTo(sx - spike, sy);
          fxCtx.lineTo(sx + spike, sy);
          fxCtx.moveTo(sx, sy - spike);
          fxCtx.lineTo(sx, sy + spike);
          fxCtx.stroke();
        }

        fxCtx.globalAlpha = Math.min(1, alpha);
        fxCtx.fillStyle = `rgb(${s.r}, ${s.g}, ${s.b})`;
        fxCtx.beginPath();
        fxCtx.arc(sx, sy, s.radius * (0.76 + brightness * 0.28), 0, Math.PI * 2);
        fxCtx.fill();
      }
      fxCtx.globalAlpha = 1;

      // 2. Multi-trajectory shooting stars (meteors)
      if (nowMs >= nextMeteorAt && activeMeteors.length < 2) {
        activeMeteors.push(spawnShootingStar(width, height, nowMs, meteorRng, laneCursor));
        laneCursor += 1;
        nextMeteorAt = nowMs + 2800 + meteorRng() * 3400;
      }

      activeMeteors = activeMeteors.filter((m) => {
        const p = (nowMs - m.startedAt) / m.durationMs;
        if (p >= 1) return false;

        const eased = 1 - Math.pow(1 - p, 1.55);
        const headX = m.startX + m.dirX * m.distance * eased;
        const headY = m.startY + m.dirY * m.distance * eased;
        const tailLen = m.tailLength * Math.min(1, p * 3.4);
        const tailX = headX - m.dirX * tailLen;
        const tailY = headY - m.dirY * tailLen;
        const alpha = Math.sin(p * Math.PI) * m.peakAlpha;

        fxCtx.save();
        const tailGrad = fxCtx.createLinearGradient(tailX, tailY, headX, headY);
        tailGrad.addColorStop(0, 'rgba(220, 230, 255, 0)');
        tailGrad.addColorStop(
          0.58,
          m.warm
            ? `rgba(255, 224, 178, ${(alpha * 0.36).toFixed(3)})`
            : `rgba(224, 234, 252, ${(alpha * 0.38).toFixed(3)})`
        );
        tailGrad.addColorStop(1, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);

        fxCtx.strokeStyle = tailGrad;
        fxCtx.lineWidth = m.thickness;
        fxCtx.lineCap = 'round';
        fxCtx.beginPath();
        fxCtx.moveTo(tailX, tailY);
        fxCtx.lineTo(headX, headY);
        fxCtx.stroke();

        // Soft outer plasma glow along trail tip
        const headHalo = fxCtx.createRadialGradient(headX, headY, 0, headX, headY, 13);
        headHalo.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
        headHalo.addColorStop(
          0.3,
          m.warm
            ? `rgba(255, 224, 178, ${(alpha * 0.52).toFixed(3)})`
            : `rgba(162, 214, 255, ${(alpha * 0.55).toFixed(3)})`
        );
        headHalo.addColorStop(1, 'rgba(120, 180, 255, 0)');
        fxCtx.fillStyle = headHalo;
        fxCtx.beginPath();
        fxCtx.arc(headX, headY, 13, 0, Math.PI * 2);
        fxCtx.fill();
        fxCtx.restore();
        return true;
      });
    };

    const tick = (nowMs: number) => {
      if (document.hidden) {
        rafId = null;
        return;
      }
      drawFrame(nowMs);
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (!animate || rafId !== null || document.hidden) return;
      rafId = requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!animate) return;
      targetPx = (e.clientX / Math.max(1, width) - 0.5) * -2;
      targetPy = (e.clientY / Math.max(1, height) - 0.5) * -2;
    };

    resizeAndPaintBase();
    startLoop();

    window.addEventListener('resize', resizeAndPaintBase);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      stopLoop();
      window.removeEventListener('resize', resizeAndPaintBase);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [reducedMotion]);

  return (
    <div className="space-backdrop" data-space-backdrop="canvas" aria-hidden="true">
      <canvas ref={baseCanvasRef} className="space-backdrop-canvas" />
      <canvas ref={fxCanvasRef} className="space-backdrop-fx" />
    </div>
  );
}
