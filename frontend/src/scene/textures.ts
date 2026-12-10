import * as THREE from 'three';
import type { WoodFinish } from '../types/jiaobei';

export interface JiaobeiTextureSet {
  convexMap: THREE.CanvasTexture;
  flatMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface TempleFloorTextureSet {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

function seededNoise(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Generates paired procedural CanvasTextures for Taiwanese Jiaobei wood finishes:
 * - Convex back: rich traditional lacquer (vermilion / camphor / ebony) with fine wood fibers
 * - Flat face: clearly legible warmer natural carved woodgrain so flat-up vs convex-up reads instantly
 */
export function createJiaobeiTextures(
  finish: WoodFinish,
  maxAnisotropy: number,
): JiaobeiTextureSet {
  const size = 512;

  const palettes: Record<
    WoodFinish,
    {
      convexBase: [number, number, number];
      convexGrain: [number, number, number];
      flatBase: [number, number, number];
      flatGrain: [number, number, number];
      flatTintEdge: string;
    }
  > = {
    vermilion: {
      convexBase: [168, 28, 22],
      convexGrain: [112, 16, 14],
      flatBase: [219, 173, 128],
      flatGrain: [168, 108, 66],
      flatTintEdge: 'rgba(154, 28, 22, 0.42)',
    },
    camphor: {
      convexBase: [148, 86, 44],
      convexGrain: [98, 52, 24],
      flatBase: [228, 198, 158],
      flatGrain: [176, 132, 86],
      flatTintEdge: 'rgba(128, 72, 34, 0.34)',
    },
    ebony: {
      convexBase: [52, 36, 32],
      convexGrain: [26, 18, 16],
      flatBase: [194, 162, 128],
      flatGrain: [132, 98, 68],
      flatTintEdge: 'rgba(42, 28, 24, 0.48)',
    },
  };

  const p = palettes[finish];

  // 1. Convex Lacquer Albedo Canvas
  const convexCanvas = document.createElement('canvas');
  convexCanvas.width = size;
  convexCanvas.height = size;
  const cCtx = convexCanvas.getContext('2d')!;

  cCtx.fillStyle = `rgb(${p.convexBase[0]}, ${p.convexBase[1]}, ${p.convexBase[2]})`;
  cCtx.fillRect(0, 0, size, size);

  // Subtle flowing wood fibers beneath lacquer
  for (let i = 0; i < 160; i++) {
    const y = (i / 160) * size;
    const alpha = 0.08 + seededNoise(i, 1.3) * 0.14;
    cCtx.strokeStyle = `rgba(${p.convexGrain[0]}, ${p.convexGrain[1]}, ${p.convexGrain[2]}, ${alpha.toFixed(3)})`;
    cCtx.lineWidth = 1.2 + seededNoise(i, 4.7) * 2.5;
    cCtx.beginPath();
    for (let x = 0; x <= size; x += 24) {
      const wave = Math.sin(x * 0.015 + i * 0.35) * 6 + Math.cos(x * 0.008 - i * 0.12) * 4;
      if (x === 0) cCtx.moveTo(x, y + wave);
      else cCtx.lineTo(x, y + wave);
    }
    cCtx.stroke();
  }

  // Subtle warm handcrafted sheen gradient across spine
  const sheenGrad = cCtx.createRadialGradient(size * 0.5, size * 0.5, 20, size * 0.5, size * 0.5, size * 0.55);
  sheenGrad.addColorStop(0, 'rgba(255, 214, 170, 0.11)');
  sheenGrad.addColorStop(0.7, 'rgba(255, 190, 140, 0.02)');
  sheenGrad.addColorStop(1, 'rgba(24, 6, 4, 0.24)');
  cCtx.fillStyle = sheenGrad;
  cCtx.fillRect(0, 0, size, size);

  // 2. Flat Inner Wood Albedo Canvas (distinct warm natural woodgrain)
  const flatCanvas = document.createElement('canvas');
  flatCanvas.width = size;
  flatCanvas.height = size;
  const fCtx = flatCanvas.getContext('2d')!;

  fCtx.fillStyle = `rgb(${p.flatBase[0]}, ${p.flatBase[1]}, ${p.flatBase[2]})`;
  fCtx.fillRect(0, 0, size, size);

  // Organic wood growth rings along the sliced flat plane
  for (let i = 0; i < 130; i++) {
    const y = (i / 130) * size;
    const alpha = 0.12 + seededNoise(i, 9.1) * 0.22;
    fCtx.strokeStyle = `rgba(${p.flatGrain[0]}, ${p.flatGrain[1]}, ${p.flatGrain[2]}, ${alpha.toFixed(3)})`;
    fCtx.lineWidth = 1.4 + seededNoise(i, 2.2) * 2.6;
    fCtx.beginPath();
    for (let x = 0; x <= size; x += 18) {
      const knot = Math.exp(-Math.pow((x - size * 0.52) / 140, 2)) * 18 * Math.sin(i * 0.25);
      const wave = Math.sin(x * 0.012 + i * 0.28) * 8 + knot;
      if (x === 0) fCtx.moveTo(x, y + wave);
      else fCtx.lineTo(x, y + wave);
    }
    fCtx.stroke();
  }

  // Soft lacquer bleed tint near perimeter for hand-painted Taiwanese craftsmanship feel
  const flatEdgeGrad = fCtx.createRadialGradient(size * 0.5, size * 0.5, size * 0.25, size * 0.5, size * 0.5, size * 0.52);
  flatEdgeGrad.addColorStop(0, 'rgba(255, 245, 228, 0.08)');
  flatEdgeGrad.addColorStop(0.78, 'rgba(255, 232, 200, 0.0)');
  flatEdgeGrad.addColorStop(1, p.flatTintEdge);
  fCtx.fillStyle = flatEdgeGrad;
  fCtx.fillRect(0, 0, size, size);

  // 3. Linear Bump Map Canvas
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 190; i++) {
    const y = (i / 190) * size;
    const shade = 95 + Math.floor(seededNoise(i, 7.4) * 68);
    bCtx.strokeStyle = `rgb(${shade},${shade},${shade})`;
    bCtx.lineWidth = 1.2 + seededNoise(i, 3.3) * 1.8;
    bCtx.beginPath();
    for (let x = 0; x <= size; x += 24) {
      const wave = Math.sin(x * 0.014 + i * 0.32) * 6;
      if (x === 0) bCtx.moveTo(x, y + wave);
      else bCtx.lineTo(x, y + wave);
    }
    bCtx.stroke();
  }

  const convexMap = new THREE.CanvasTexture(convexCanvas);
  convexMap.colorSpace = THREE.SRGBColorSpace;
  convexMap.anisotropy = maxAnisotropy;
  convexMap.wrapS = THREE.RepeatWrapping;
  convexMap.wrapT = THREE.RepeatWrapping;

  const flatMap = new THREE.CanvasTexture(flatCanvas);
  flatMap.colorSpace = THREE.SRGBColorSpace;
  flatMap.anisotropy = maxAnisotropy;
  flatMap.wrapS = THREE.ClampToEdgeWrapping;
  flatMap.wrapT = THREE.ClampToEdgeWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = maxAnisotropy;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return {
    convexMap,
    flatMap,
    bumpMap,
    dispose: () => {
      convexMap.dispose();
      flatMap.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Generates authentic Taiwanese temple courtyard stone & weathered terracotta tile floor textures.
 */
export function createTempleFloorTextures(maxAnisotropy: number): TempleFloorTextureSet {
  const size = 1024;
  const tiles = 6;
  const tileSize = size / tiles;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Mortar base
  cCtx.fillStyle = '#241B17';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(230,230,230)';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(60,60,60)';
  bCtx.fillRect(0, 0, size, size);

  const gap = 5;

  for (let row = 0; row < tiles; row++) {
    for (let col = 0; col < tiles; col++) {
      const n = seededNoise(col * 3.1 + 1, row * 5.7 + 2);
      const isWarmBrick = (row + col) % 2 === 0;

      // Subtle authentic Taiwanese 尺磚 / 青斗石 warm dark stone palette
      const baseR = isWarmBrick ? 72 + n * 16 : 64 + n * 14;
      const baseG = isWarmBrick ? 49 + n * 12 : 46 + n * 11;
      const baseB = isWarmBrick ? 41 + n * 10 : 40 + n * 10;

      const x = col * tileSize + gap * 0.5;
      const y = row * tileSize + gap * 0.5;
      const w = tileSize - gap;
      const h = tileSize - gap;

      cCtx.fillStyle = `rgb(${Math.round(baseR)}, ${Math.round(baseG)}, ${Math.round(baseB)})`;
      cCtx.fillRect(x, y, w, h);

      // Stone surface patina variation
      const grad = cCtx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, 'rgba(255, 224, 190, 0.05)');
      grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.0)');
      grad.addColorStop(1, 'rgba(18, 10, 8, 0.14)');
      cCtx.fillStyle = grad;
      cCtx.fillRect(x, y, w, h);

      // Mineral speckles on each stone tile
      for (let s = 0; s < 42; s++) {
        const sx = x + seededNoise(col * 31 + s, row * 17) * w;
        const sy = y + seededNoise(row * 29 + s, col * 23) * h;
        const sr = 1 + seededNoise(s, col + row) * 2.5;
        const light = seededNoise(s * 2, col * 7) > 0.5;
        cCtx.fillStyle = light ? 'rgba(220, 190, 160, 0.06)' : 'rgba(16, 10, 8, 0.11)';
        cCtx.fillRect(sx, sy, sr, sr);
      }

      // Roughness per tile (polished temple stone from decades of footsteps: ~0.58 - 0.78)
      const roughVal = Math.round(145 + n * 48);
      rCtx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
      rCtx.fillRect(x, y, w, h);

      // Bump height for tile face vs recessed mortar joint
      const bumpVal = Math.round(188 + n * 24);
      bCtx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
      bCtx.fillRect(x + 2, y + 2, w - 4, h - 4);
    }
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(5, 5);
  colorMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(5, 5);
  roughnessMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(5, 5);
  bumpMap.anisotropy = maxAnisotropy;

  return {
    colorMap,
    roughnessMap,
    bumpMap,
    dispose: () => {
      colorMap.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Soft radial shadow blob for grounded contact shadows beneath moon blocks and props.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(6, 3, 2, 0.72)');
  grad.addColorStop(0.45, 'rgba(8, 4, 3, 0.36)');
  grad.addColorStop(0.8, 'rgba(8, 4, 3, 0.08)');
  grad.addColorStop(1, 'rgba(8, 4, 3, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Wispy incense smoke particle alpha texture.
 */
export function createSmokeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, 4, size * 0.5, size * 0.5, size * 0.48);
  grad.addColorStop(0, 'rgba(245, 232, 214, 0.48)');
  grad.addColorStop(0.45, 'rgba(225, 206, 186, 0.18)');
  grad.addColorStop(1, 'rgba(210, 190, 170, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
