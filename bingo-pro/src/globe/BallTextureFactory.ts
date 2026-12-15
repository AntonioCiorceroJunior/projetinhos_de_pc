import * as THREE from 'three';
import { COLUMN_COLORS, numberToLetter, TOTAL_NUMBERS, type BingoLetter } from '../types';

const TEX_WIDTH = 512;
const TEX_HEIGHT = 256;

const textureCache = new Map<number, THREE.CanvasTexture>();
const heroTextureCache = new Map<number, THREE.CanvasTexture>();
let finishMap: THREE.CanvasTexture | undefined;

interface MedallionSpec {
  /** Horizontal pixel coordinate on [0, TEX_WIDTH] */
  cx: number;
  /** Vertical pixel coordinate on [0, TEX_HEIGHT] */
  cy: number;
  /** Radius in vertical pixels */
  radius: number;
  /** Horizontal pre-stretch factor = 1 / cos(latitude) to counteract equirectangular pinch */
  stretchX: number;
  /** Optional canvas rotation in radians */
  rotation?: number;
}

/**
 * 8 medallions distributed evenly across the entire sphere so the letter & number
 * are clearly legible from every 3D tumbling angle.
 *
 * Note: In Three.js SphereGeometry (default phiStart=0, phiLength=2*PI),
 * u = 0.25 (cx = 128) maps to (0, 0, +R) — facing straight toward the +Z camera
 * when the mesh quaternion is identity.
 */
const MEDALLION_SPECS: MedallionSpec[] = [
  // 4 Equatorial medallions (latitude 0°, stretchX = 1.0)
  { cx: 128, cy: 128, radius: 42, stretchX: 1.0 }, // +Z (hero front face)
  { cx: 256, cy: 128, radius: 42, stretchX: 1.0 }, // +X
  { cx: 384, cy: 128, radius: 42, stretchX: 1.0 }, // -Z
  { cx: 0, cy: 128, radius: 42, stretchX: 1.0 },   // -X (wraps across left seam)
  { cx: 512, cy: 128, radius: 42, stretchX: 1.0 }, // -X (wraps across right seam)

  // 2 Upper-hemisphere medallions (latitude +52°, 1 / cos(52°) ≈ 1.62)
  { cx: 64, cy: 54, radius: 31, stretchX: 1.62 },
  { cx: 320, cy: 54, radius: 31, stretchX: 1.62 },

  // 2 Lower-hemisphere medallions (latitude -52°, 1 / cos(52°) ≈ 1.62)
  { cx: 192, cy: 202, radius: 31, stretchX: 1.62 },
  { cx: 448, cy: 202, radius: 31, stretchX: 1.62 },
];

// Three.js samples the green channel for roughness and red for clearcoat.
export function getBallFinishMap(): THREE.CanvasTexture {
  if (finishMap) return finishMap;
  const canvas = document.createElement('canvas');
  canvas.width = TEX_WIDTH;
  canvas.height = TEX_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#d05e00';
    ctx.fillRect(0, 0, TEX_WIDTH, TEX_HEIGHT);
    ctx.fillStyle = '#15ec00';
    for (const { cx, cy, radius, stretchX, rotation = 0 } of MEDALLION_SPECS) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, (radius + 1.5) * stretchX, radius + 1.5, rotation, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  finishMap = new THREE.CanvasTexture(canvas);
  finishMap.wrapS = THREE.RepeatWrapping;
  return finishMap;
}

function drawMedallion(
  ctx: CanvasRenderingContext2D,
  spec: MedallionSpec,
  letter: BingoLetter,
  ballNumber: number,
  ringColor: string,
  letterColor: string
): void {
  const { cx, cy, radius, stretchX, rotation = 0 } = spec;

  ctx.save();
  ctx.translate(cx, cy);
  if (rotation !== 0) {
    ctx.rotate(rotation);
  }
  ctx.scale(stretchX, 1);

  // Subtle dark outer halo for sharp contrast against glossy colored resin
  ctx.beginPath();
  ctx.arc(0, 0, radius + 3.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 12, 24, 0.42)';
  ctx.fill();

  // Crisp outer white/metallic rim
  ctx.beginPath();
  ctx.arc(0, 0, radius + 1.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Pearl-white glossy medallion face
  const discGrad = ctx.createRadialGradient(
    -radius * 0.25,
    -radius * 0.28,
    radius * 0.08,
    0,
    0,
    radius
  );
  discGrad.addColorStop(0, '#ffffff');
  discGrad.addColorStop(0.78, '#f8fafc');
  discGrad.addColorStop(1, '#e2e8f0');
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = discGrad;
  ctx.fill();

  // Colored inner accent ring
  ctx.beginPath();
  ctx.arc(0, 0, radius - 3.2, 0, Math.PI * 2);
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = Math.max(2.2, radius * 0.078);
  ctx.stroke();

  // Inner thin hairline for broadcast luxury finish
  ctx.beginPath();
  ctx.arc(0, 0, radius - 6.8, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.10)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Letter (top)
  const letterFontSize = Math.round(radius * 0.44);
  ctx.font = `900 ${letterFontSize}px "Inter", "Segoe UI", system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.6, radius * 0.055);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.strokeText(letter, 0, -radius * 0.40);
  ctx.fillStyle = letterColor;
  ctx.fillText(letter, 0, -radius * 0.40);

  // Number (bold center-bottom)
  const numStr = String(ballNumber);
  const numFontSize = Math.round(radius * (numStr.length > 1 ? 0.86 : 0.96));
  ctx.font = `900 ${numFontSize}px "Inter", "Segoe UI", system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Crisp subtle dark outline + rich ink fill for maximum readability at all angles
  ctx.lineWidth = Math.max(2.0, radius * 0.065);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.strokeText(numStr, 0, radius * 0.19);

  ctx.fillStyle = '#0b1220';
  ctx.fillText(numStr, 0, radius * 0.19);

  // Authentic orientation bar under 6 / 9 / 19 / 61 / 66 / 69
  if (
    ballNumber === 6 ||
    ballNumber === 9 ||
    ballNumber === 19 ||
    ballNumber === 61 ||
    ballNumber === 66 ||
    ballNumber === 69
  ) {
    ctx.beginPath();
    ctx.roundRect(-radius * 0.28, radius * 0.62, radius * 0.56, Math.max(2.2, radius * 0.065), 2);
    ctx.fillStyle = ringColor;
    ctx.fill();
  }

  ctx.restore();
}

function createBallCanvasTexture(ballNumber: number, scale = 1): THREE.CanvasTexture {
  const letter = numberToLetter(ballNumber);
  const palette = COLUMN_COLORS[letter];
  const isN = letter === 'N';

  const canvas = document.createElement('canvas');
  canvas.width = TEX_WIDTH * scale;
  canvas.height = TEX_HEIGHT * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallback = new THREE.CanvasTexture(canvas);
    fallback.colorSpace = THREE.SRGBColorSpace;
    return fallback;
  }
  if (scale !== 1) {
    ctx.scale(scale, scale);
  }

  // 1. Rich vertical gradient base mimicking glossy lacquered lottery resin
  const baseGrad = ctx.createLinearGradient(0, 0, 0, TEX_HEIGHT);
  if (isN) {
    // Ivory/pearl base with royal champagne warmth
    baseGrad.addColorStop(0, '#f5eedc');
    baseGrad.addColorStop(0.22, '#fffdf7');
    baseGrad.addColorStop(0.5, '#f8f4e8');
    baseGrad.addColorStop(0.78, '#efe7d2');
    baseGrad.addColorStop(1, '#dfd2b5');
  } else {
    baseGrad.addColorStop(0, palette.dark);
    baseGrad.addColorStop(0.2, palette.primary);
    baseGrad.addColorStop(0.5, palette.light);
    baseGrad.addColorStop(0.55, palette.primary);
    baseGrad.addColorStop(0.85, palette.primary);
    baseGrad.addColorStop(1, palette.dark);
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, TEX_WIDTH, TEX_HEIGHT);

  // 2. Subtle satin sheen band along the upper-middle hemisphere
  const sheenGrad = ctx.createLinearGradient(0, 32, 0, 128);
  sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.0)');
  sheenGrad.addColorStop(0.5, isN ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.14)');
  sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = sheenGrad;
  ctx.fillRect(0, 32, TEX_WIDTH, 96);

  // 3. Signature equatorial band & pinstripes
  if (isN) {
    // Bold royal gold equatorial band for N-column balls
    const goldBand = ctx.createLinearGradient(0, 88, 0, 168);
    goldBand.addColorStop(0, '#9a6b12');
    goldBand.addColorStop(0.16, '#f6d365');
    goldBand.addColorStop(0.5, '#d49a1a');
    goldBand.addColorStop(0.84, '#f8dc7e');
    goldBand.addColorStop(1, '#8c5e0e');
    ctx.fillStyle = goldBand;
    ctx.fillRect(0, 90, TEX_WIDTH, 76);

    // Crisp dark-gold edge lines
    ctx.fillStyle = 'rgba(72, 46, 5, 0.45)';
    ctx.fillRect(0, 88, TEX_WIDTH, 2.5);
    ctx.fillRect(0, 165.5, TEX_WIDTH, 2.5);
  } else {
    // Classic casino double equatorial racing stripes
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(0, 102, TEX_WIDTH, 5);
    ctx.fillRect(0, 149, TEX_WIDTH, 5);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.fillRect(0, 107, TEX_WIDTH, 2);
    ctx.fillRect(0, 147, TEX_WIDTH, 2);
  }

  // 4. Subtle polar accent caps so top & bottom look finished
  ctx.fillStyle = isN ? 'rgba(212, 154, 26, 0.25)' : 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(0, 0, TEX_WIDTH, 14);
  ctx.fillRect(0, TEX_HEIGHT - 14, TEX_WIDTH, 14);

  // 5. Draw all 8 medallions (9 specs including seam wrap at x=0 and x=512)
  const ringColor = isN ? '#c68b12' : palette.primary;
  const letterColor = isN ? '#9a6508' : palette.dark;

  for (const spec of MEDALLION_SPECS) {
    drawMedallion(ctx, spec, letter, ballNumber, ringColor, letterColor);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  return texture;
}

/**
 * Returns a cached high-resolution equirectangular CanvasTexture for ball 1..75.
 */
export function getBallTexture(ballNumber: number): THREE.CanvasTexture {
  const clamped = Math.max(1, Math.min(TOTAL_NUMBERS, Math.round(ballNumber)));
  const existing = textureCache.get(clamped);
  if (existing) {
    return existing;
  }
  const created = createBallCanvasTexture(clamped, 1);
  textureCache.set(clamped, created);
  return created;
}

/**
 * Returns a crisp 1024x512 CanvasTexture for the foreground hero ball (bounded LRU).
 */
export function getHeroBallTexture(ballNumber: number): THREE.CanvasTexture {
  const clamped = Math.max(1, Math.min(TOTAL_NUMBERS, Math.round(ballNumber)));
  const existing = heroTextureCache.get(clamped);
  if (existing) {
    heroTextureCache.delete(clamped);
    heroTextureCache.set(clamped, existing);
    return existing;
  }
  const created = createBallCanvasTexture(clamped, 2);
  heroTextureCache.set(clamped, created);
  if (heroTextureCache.size > 10) {
    const oldestKey = heroTextureCache.keys().next().value;
    if (oldestKey !== undefined && oldestKey !== clamped) {
      heroTextureCache.get(oldestKey)?.dispose();
      heroTextureCache.delete(oldestKey);
    }
  }
  return created;
}

/**
 * Optionally pre-warms the cache for all 75 balls.
 */
export function preloadAllBallTextures(): void {
  for (let n = 1; n <= TOTAL_NUMBERS; n++) {
    getBallTexture(n);
  }
}

/**
 * Disposes all cached CanvasTextures and clears the map.
 */
export function disposeAllTextures(): void {
  for (const tex of textureCache.values()) {
    tex.dispose();
  }
  textureCache.clear();
  for (const tex of heroTextureCache.values()) {
    tex.dispose();
  }
  heroTextureCache.clear();
  finishMap?.dispose();
  finishMap = undefined;
}
