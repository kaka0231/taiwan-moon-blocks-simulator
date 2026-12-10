import * as THREE from 'three';
import type { JiaobeiTextureSet } from './textures';

export const JIAOBEI_METRICS = {
  length: 1.66,
  maxHalfWidth: 0.29,
  domeHeight: 0.42,
  comY: 0.16,
  // Exact resting Y heights for pivot when flush on y = 0 courtyard floor:
  restHeightConvexUp: 0.175, // Flat face sits on floor (y_flat = -comY, plus rim radius ~0.015)
  restHeightFlatUp: 0.268, // Convex dome crest sits on floor (domeHeight - comY + slight settle)
  restHeightStanding: 0.30, // Balanced upright on crescent outer edge (立筊)
};

function crescentProfile(u: number): { x: number; zCenter: number; halfW: number; taper: number } {
  const clampedU = Math.max(-1, Math.min(1, u));
  const taper = Math.max(0.0001, 1 - clampedU * clampedU);
  const x = clampedU * (JIAOBEI_METRICS.length * 0.5);
  // Concave inner edge, graceful outer crescent bow; centered roughly at z = 0
  const zCenter = -0.26 + 0.44 * taper;
  const halfW = JIAOBEI_METRICS.maxHalfWidth * Math.pow(taper, 0.56);
  return { x, zCenter, halfW, taper };
}

/**
 * Builds the parametric curved convex dome geometry (+Y convex back) and
 * matching flat bottom plane (-Y flat cut face) for a traditional Taiwanese 筊杯.
 */
function buildJiaobeiGeometries(): {
  convexGeo: THREE.BufferGeometry;
  flatGeo: THREE.BufferGeometry;
  rimGeo: THREE.TubeGeometry;
  ridgeGeo: THREE.TubeGeometry;
} {
  const uSegs = 40;
  const vSegs = 22;
  const comY = JIAOBEI_METRICS.comY;
  const domeH = JIAOBEI_METRICS.domeHeight;

  // 1. Convex Dome Surface (+Y outward normals)
  const topPositions: number[] = [];
  const topUvs: number[] = [];
  const topIndices: number[] = [];

  for (let i = 0; i <= uSegs; i++) {
    const u = (i / uSegs) * 2 - 1;
    const { x, zCenter, halfW, taper } = crescentProfile(u);
    const longArch = Math.pow(taper, 0.52);

    for (let j = 0; j <= vSegs; j++) {
      const v = (j / vSegs) * 2 - 1;
      const z = zCenter + v * halfW;
      const crossArch = Math.pow(Math.max(0, 1 - v * v), 0.62);
      const y = domeH * longArch * crossArch - comY;

      topPositions.push(x, y, z);
      topUvs.push(i / uSegs, j / vSegs);
    }
  }

  for (let i = 0; i < uSegs; i++) {
    for (let j = 0; j < vSegs; j++) {
      const a = i * (vSegs + 1) + j;
      const b = (i + 1) * (vSegs + 1) + j;
      const c = i * (vSegs + 1) + (j + 1);
      const d = (i + 1) * (vSegs + 1) + (j + 1);
      // Winding for +Y normals since du=(+X), dv=(+Z), (+Z)x(+X)=(+Y)
      topIndices.push(a, c, b);
      topIndices.push(b, c, d);
    }
  }

  const convexGeo = new THREE.BufferGeometry();
  convexGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPositions, 3));
  convexGeo.setAttribute('uv', new THREE.Float32BufferAttribute(topUvs, 2));
  convexGeo.setIndex(topIndices);
  convexGeo.computeVertexNormals();

  // 2. Flat Inner Wood Cut Plane (-Y outward normals)
  const flatPositions: number[] = [];
  const flatUvs: number[] = [];
  const flatIndices: number[] = [];

  for (let i = 0; i <= uSegs; i++) {
    const u = (i / uSegs) * 2 - 1;
    const { x, zCenter, halfW } = crescentProfile(u);
    for (let j = 0; j <= vSegs; j++) {
      const v = (j / vSegs) * 2 - 1;
      const z = zCenter + v * halfW * 0.99;
      flatPositions.push(x, -comY, z);
      flatUvs.push(i / uSegs, j / vSegs);
    }
  }

  for (let i = 0; i < uSegs; i++) {
    for (let j = 0; j < vSegs; j++) {
      const a = i * (vSegs + 1) + j;
      const b = (i + 1) * (vSegs + 1) + j;
      const c = i * (vSegs + 1) + (j + 1);
      const d = (i + 1) * (vSegs + 1) + (j + 1);
      // Winding for -Y normals: (+X)x(+Z)=(-Y)
      flatIndices.push(a, b, c);
      flatIndices.push(b, d, c);
    }
  }

  const flatGeo = new THREE.BufferGeometry();
  flatGeo.setAttribute('position', new THREE.Float32BufferAttribute(flatPositions, 3));
  flatGeo.setAttribute('uv', new THREE.Float32BufferAttribute(flatUvs, 2));
  flatGeo.setIndex(flatIndices);
  flatGeo.computeVertexNormals();

  // 3. Beveled Perimeter Rim Collar (closed smooth tube tracing crescent lip)
  const rimPts: THREE.Vector3[] = [];
  const rimSamples = 32;
  // Outer edge from -1 to +1
  for (let i = 0; i <= rimSamples; i++) {
    const u = -0.985 + (i / rimSamples) * 1.97;
    const { x, zCenter, halfW } = crescentProfile(u);
    rimPts.push(new THREE.Vector3(x, -comY + 0.008, zCenter + halfW));
  }
  // Inner edge back from +1 to -1
  for (let i = rimSamples; i >= 0; i--) {
    const u = -0.985 + (i / rimSamples) * 1.97;
    const { x, zCenter, halfW } = crescentProfile(u);
    rimPts.push(new THREE.Vector3(x, -comY + 0.008, zCenter - halfW));
  }
  const rimCurve = new THREE.CatmullRomCurve3(rimPts, true, 'centripetal', 0.4);
  const rimGeo = new THREE.TubeGeometry(rimCurve, 84, 0.017, 10, true);

  // 4. Subtle Gilded Temple Crest Spine along the Convex Back
  const ridgePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 18; i++) {
    const u = -0.52 + (i / 18) * 1.04;
    const { x, zCenter, taper } = crescentProfile(u);
    const y = domeH * Math.pow(taper, 0.52) - comY + 0.004;
    ridgePts.push(new THREE.Vector3(x, y, zCenter));
  }
  const ridgeCurve = new THREE.CatmullRomCurve3(ridgePts, false);
  const ridgeGeo = new THREE.TubeGeometry(ridgeCurve, 28, 0.009, 8, false);

  return { convexGeo, flatGeo, rimGeo, ridgeGeo };
}

export interface JiaobeiRig {
  group: THREE.Group;
  convexMat: THREE.MeshPhysicalMaterial;
  flatMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  crestMat: THREE.MeshStandardMaterial;
  shadowMesh: THREE.Mesh;
  applyTextures: (tex: JiaobeiTextureSet, rimHex: number) => void;
  dispose: () => void;
}

export function createJiaobeiRig(
  textures: JiaobeiTextureSet,
  contactShadowTex: THREE.CanvasTexture,
  rimHex: number,
  mirrorSign = 1,
): JiaobeiRig {
  const { convexGeo, flatGeo, rimGeo, ridgeGeo } = buildJiaobeiGeometries();

  const convexMat = new THREE.MeshPhysicalMaterial({
    map: textures.convexMap,
    bumpMap: textures.bumpMap,
    bumpScale: 0.01,
    roughness: 0.28,
    metalness: 0.04,
    clearcoat: 0.58,
    clearcoatRoughness: 0.22,
  });

  // Distinct matte natural wood roughness (delta >= 0.42 vs convex lacquer)
  const flatMat = new THREE.MeshStandardMaterial({
    map: textures.flatMap,
    bumpMap: textures.bumpMap,
    bumpScale: 0.014,
    roughness: 0.72,
    metalness: 0.0,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: rimHex,
    roughness: 0.46,
    metalness: 0.08,
  });

  const crestMat = new THREE.MeshStandardMaterial({
    color: 0xd4a456,
    roughness: 0.3,
    metalness: 0.78,
  });

  const group = new THREE.Group();

  const convexMesh = new THREE.Mesh(convexGeo, convexMat);
  convexMesh.castShadow = true;
  convexMesh.receiveShadow = true;

  const flatMesh = new THREE.Mesh(flatGeo, flatMat);
  flatMesh.castShadow = true;
  flatMesh.receiveShadow = true;

  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.castShadow = true;
  rimMesh.receiveShadow = true;

  const crestMesh = new THREE.Mesh(ridgeGeo, crestMat);
  crestMesh.castShadow = false;

  // Inner carved wood oval seal ring on flat face (adds 5th authentic craft detail)
  const sealGeo = new THREE.RingGeometry(0.11, 0.135, 32);
  sealGeo.rotateX(Math.PI / 2); // faces -Y (outward from flat cut plane)
  const sealMat = new THREE.MeshStandardMaterial({
    color: 0x8a4526,
    roughness: 0.8,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const sealMesh = new THREE.Mesh(sealGeo, sealMat);
  sealMesh.position.set(0, -JIAOBEI_METRICS.comY - 0.001, 0.16);

  const innerGroup = new THREE.Group();
  innerGroup.add(convexMesh, flatMesh, rimMesh, crestMesh, sealMesh);
  if (mirrorSign < 0) {
    // Symmetric companion half of the crescent pair via Y rotation so vertex normals stay outward
    innerGroup.rotation.y = Math.PI;
  }
  group.add(innerGroup);

  // Soft grounded contact shadow plane that tracks the block on the stone floor
  const shadowGeo = new THREE.PlaneGeometry(2.15, 1.35);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.006;

  return {
    group,
    convexMat,
    flatMat,
    rimMat,
    crestMat,
    shadowMesh,
    applyTextures: (newTex: JiaobeiTextureSet, newRimHex: number) => {
      convexMat.map = newTex.convexMap;
      convexMat.bumpMap = newTex.bumpMap;
      convexMat.needsUpdate = true;

      flatMat.map = newTex.flatMap;
      flatMat.bumpMap = newTex.bumpMap;
      flatMat.needsUpdate = true;

      rimMat.color.setHex(newRimHex);
    },
    dispose: () => {
      convexGeo.dispose();
      flatGeo.dispose();
      rimGeo.dispose();
      ridgeGeo.dispose();
      sealGeo.dispose();
      shadowGeo.dispose();
      convexMat.dispose();
      flatMat.dispose();
      rimMat.dispose();
      crestMat.dispose();
      sealMat.dispose();
      shadowMat.dispose();
    },
  };
}

export interface TempleEnvironmentRig {
  group: THREE.Group;
  candleFlames: THREE.Mesh[];
  candleLights: THREE.PointLight[];
  smokeParticles: { sprite: THREE.Sprite; baseX: number; baseZ: number; phase: number; speed: number }[];
  update: (elapsed: number, delta: number) => void;
  dispose: () => void;
}

/**
 * Builds the surrounding Taiwanese temple courtyard environment:
 * - Stone & terracotta brick courtyard floor
 * - Octagonal granite prayer mat border
 * - Composite 10-part Brass Tripod Incense Burner (香爐) with glowing incense sticks & smoke
 * - Flanking composite 6-part Brass Candlesticks with flickering red temple pillar candles (紅燭臺)
 */
export function createTempleEnvironment(
  floorTextures: { colorMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture },
  smokeTex: THREE.CanvasTexture,
  contactShadowTex: THREE.CanvasTexture,
): TempleEnvironmentRig {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const candleFlames: THREE.Mesh[] = [];
  const candleLights: THREE.PointLight[] = [];
  const smokeParticles: TempleEnvironmentRig['smokeParticles'] = [];

  // 1. Courtyard Stone Floor
  const floorGeo = new THREE.PlaneGeometry(36, 36);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTextures.colorMap,
    roughnessMap: floorTextures.roughnessMap,
    bumpMap: floorTextures.bumpMap,
    bumpScale: 0.035,
    roughness: 0.85,
    metalness: 0.04,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);
  disposables.push(floorGeo, floorMat);

  // 2. Central Octagonal Carved Stone Throwing Medallion Border (廟埕八角石紋)
  const stoneCurbMat = new THREE.MeshStandardMaterial({
    color: 0x5c473e,
    roughness: 0.72,
    metalness: 0.06,
  });
  const goldInlayMat = new THREE.MeshStandardMaterial({
    color: 0xb88b4a,
    roughness: 0.36,
    metalness: 0.76,
  });
  disposables.push(stoneCurbMat, goldInlayMat);

  const outerRingGeo = new THREE.RingGeometry(2.85, 3.04, 8);
  outerRingGeo.rotateX(-Math.PI / 2);
  outerRingGeo.rotateY(Math.PI / 8);
  const outerRing = new THREE.Mesh(outerRingGeo, stoneCurbMat);
  outerRing.position.y = 0.012;
  outerRing.receiveShadow = true;
  group.add(outerRing);

  const innerGoldGeo = new THREE.RingGeometry(2.74, 2.78, 8);
  innerGoldGeo.rotateX(-Math.PI / 2);
  innerGoldGeo.rotateY(Math.PI / 8);
  const innerGold = new THREE.Mesh(innerGoldGeo, goldInlayMat);
  innerGold.position.y = 0.014;
  group.add(innerGold);
  disposables.push(outerRingGeo, innerGoldGeo);

  // 3. Composite Brass Tripod Incense Burner (天公爐 / 香爐) in upper background (z = -4.2)
  const burnerGroup = new THREE.Group();
  burnerGroup.position.set(0, 0, -4.15);

  const darkStoneMat = new THREE.MeshStandardMaterial({
    color: 0x3b312d,
    roughness: 0.82,
    metalness: 0.05,
  });
  const agedBronzeMat = new THREE.MeshStandardMaterial({
    color: 0x7b562b,
    roughness: 0.34,
    metalness: 0.82,
  });
  const brightBrassMat = new THREE.MeshStandardMaterial({
    color: 0xc99a4b,
    roughness: 0.24,
    metalness: 0.88,
  });
  const ashMat = new THREE.MeshStandardMaterial({
    color: 0x9b9288,
    roughness: 0.96,
    metalness: 0.0,
  });
  disposables.push(darkStoneMat, agedBronzeMat, brightBrassMat, ashMat);

  // Stone plinth (grounded at y = 0)
  const plinthGeo = new THREE.CylinderGeometry(1.15, 1.28, 0.34, 8);
  const plinth = new THREE.Mesh(plinthGeo, darkStoneMat);
  plinth.position.y = 0.17;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  burnerGroup.add(plinth);
  disposables.push(plinthGeo);

  // 3 Curved Tripod Legs
  const legGeo = new THREE.CylinderGeometry(0.11, 0.075, 0.56, 12);
  disposables.push(legGeo);
  for (let k = 0; k < 3; k++) {
    const angle = (k / 3) * Math.PI * 2 + Math.PI / 6;
    const leg = new THREE.Mesh(legGeo, agedBronzeMat);
    leg.position.set(Math.cos(angle) * 0.52, 0.56, Math.sin(angle) * 0.52);
    leg.rotation.z = -Math.cos(angle) * 0.16;
    leg.rotation.x = Math.sin(angle) * 0.16;
    leg.castShadow = true;
    burnerGroup.add(leg);
  }

  // Lathe-turned Cauldron Belly
  const bellyPts = [
    new THREE.Vector2(0.0, 0.66),
    new THREE.Vector2(0.55, 0.68),
    new THREE.Vector2(0.84, 0.92),
    new THREE.Vector2(0.88, 1.24),
    new THREE.Vector2(0.76, 1.48),
    new THREE.Vector2(0.86, 1.62),
    new THREE.Vector2(0.78, 1.66),
    new THREE.Vector2(0.68, 1.54),
  ];
  const bellyGeo = new THREE.LatheGeometry(bellyPts, 32);
  const belly = new THREE.Mesh(bellyGeo, agedBronzeMat);
  belly.castShadow = true;
  belly.receiveShadow = true;
  burnerGroup.add(belly);
  disposables.push(bellyGeo);

  // Raised Gold Decorative Band around belly
  const bandGeo = new THREE.TorusGeometry(0.86, 0.036, 10, 36);
  bandGeo.rotateX(Math.PI / 2);
  const band = new THREE.Mesh(bandGeo, brightBrassMat);
  band.position.y = 1.18;
  burnerGroup.add(band);
  disposables.push(bandGeo);

  // Two Sculpted Dragon-Ear Handles
  const earGeo = new THREE.TorusGeometry(0.24, 0.052, 10, 20, Math.PI * 1.15);
  disposables.push(earGeo);
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(earGeo, brightBrassMat);
    ear.position.set(side * 0.88, 1.45, 0);
    ear.rotation.z = side * -0.45;
    ear.castShadow = true;
    burnerGroup.add(ear);
  });

  // Recessed Incense Ash Bed
  const ashGeo = new THREE.CylinderGeometry(0.69, 0.62, 0.1, 24);
  const ash = new THREE.Mesh(ashGeo, ashMat);
  ash.position.y = 1.52;
  burnerGroup.add(ash);
  disposables.push(ashGeo);

  // 3 Traditional Taiwanese Red-Stemmed Incense Sticks (清香三炷)
  const stickGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.88, 8);
  const redStemGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.24, 8);
  const emberGeo = new THREE.SphereGeometry(0.02, 8, 8);
  const stickMat = new THREE.MeshStandardMaterial({ color: 0xb78b56, roughness: 0.9 });
  const redStemMat = new THREE.MeshStandardMaterial({ color: 0xb22220, roughness: 0.6 });
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xff6222 });
  disposables.push(stickGeo, redStemGeo, emberGeo, stickMat, redStemMat, emberMat);

  const stickOffsets = [
    { x: -0.11, z: 0.03, tiltZ: 0.07 },
    { x: 0.0, z: -0.02, tiltZ: 0.0 },
    { x: 0.11, z: 0.03, tiltZ: -0.07 },
  ];
  stickOffsets.forEach((off, idx) => {
    const sGroup = new THREE.Group();
    sGroup.position.set(off.x, 1.55, off.z);
    sGroup.rotation.z = off.tiltZ;

    const stem = new THREE.Mesh(redStemGeo, redStemMat);
    stem.position.y = 0.1;
    const stick = new THREE.Mesh(stickGeo, stickMat);
    stick.position.y = 0.48;
    const ember = new THREE.Mesh(emberGeo, emberMat);
    ember.position.y = 0.92;

    sGroup.add(stem, stick, ember);
    burnerGroup.add(sGroup);

    // 4 Wispy rising smoke sprites per stick
    for (let m = 0; m < 4; m++) {
      const spMat = new THREE.SpriteMaterial({
        map: smokeTex,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(spMat);
      sp.scale.set(0.32, 0.32, 1);
      const wx = off.x - off.tiltZ * 0.9;
      const wz = -4.15 + off.z;
      sp.position.set(wx, 2.55 + m * 0.45, wz);
      group.add(sp);
      disposables.push(spMat);
      smokeParticles.push({
        sprite: sp,
        baseX: wx,
        baseZ: wz,
        phase: idx * 2.1 + m * 1.45,
        speed: 0.32 + m * 0.05,
      });
    }
  });

  // Ground contact shadow beneath incense burner
  const burnerShadowGeo = new THREE.PlaneGeometry(3.2, 3.2);
  burnerShadowGeo.rotateX(-Math.PI / 2);
  const burnerShadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const burnerShadow = new THREE.Mesh(burnerShadowGeo, burnerShadowMat);
  burnerShadow.position.set(0, 0.008, -4.15);
  group.add(burnerShadow);
  disposables.push(burnerShadowGeo, burnerShadowMat);

  group.add(burnerGroup);

  // 4. Flanking Brass Temple Candlesticks with Red Pillar Candles (龍鳳紅燭臺)
  const waxMat = new THREE.MeshStandardMaterial({
    color: 0xa71c1c,
    roughness: 0.44,
    metalness: 0.02,
  });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffc668 });
  const wickMat = new THREE.MeshStandardMaterial({ color: 0x1e1816, roughness: 0.9 });
  disposables.push(waxMat, flameMat, wickMat);

  const standPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.36, 0.0),
    new THREE.Vector2(0.32, 0.1),
    new THREE.Vector2(0.14, 0.18),
    new THREE.Vector2(0.11, 0.72),
    new THREE.Vector2(0.28, 0.82),
    new THREE.Vector2(0.26, 0.88),
    new THREE.Vector2(0.12, 0.84),
  ];
  const standGeo = new THREE.LatheGeometry(standPts, 24);
  const candleGeo = new THREE.CylinderGeometry(0.115, 0.125, 0.95, 20);
  const wickGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.08, 6);
  const flameGeo = new THREE.ConeGeometry(0.048, 0.19, 12);
  disposables.push(standGeo, candleGeo, wickGeo, flameGeo);

  [-2.65, 2.65].forEach((xPos) => {
    const cGroup = new THREE.Group();
    cGroup.position.set(xPos, 0, -3.75);

    const stand = new THREE.Mesh(standGeo, brightBrassMat);
    stand.castShadow = true;
    stand.receiveShadow = true;

    const candle = new THREE.Mesh(candleGeo, waxMat);
    candle.position.y = 1.32;
    candle.castShadow = true;

    const wick = new THREE.Mesh(wickGeo, wickMat);
    wick.position.y = 1.82;

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.y = 1.94;
    candleFlames.push(flame);

    const light = new THREE.PointLight(0xff9b42, 3.2, 11, 1.7);
    light.position.set(0, 2.15, 0.15);
    candleLights.push(light);

    cGroup.add(stand, candle, wick, flame, light);
    group.add(cGroup);
  });

  const update = (elapsed: number, delta: number) => {
    // Gentle organic candlelight flicker
    candleFlames.forEach((flame, idx) => {
      const flicker =
        1.0 +
        Math.sin(elapsed * 7.5 + idx * 1.9) * 0.07 +
        Math.sin(elapsed * 13.2 + idx * 3.1) * 0.04;
      flame.scale.set(1 / Math.sqrt(flicker), flicker, 1 / Math.sqrt(flicker));
      candleLights[idx].intensity = 3.1 * flicker;
    });

    // Soft rising temple incense wisps
    for (let i = 0; i < smokeParticles.length; i++) {
      const p = smokeParticles[i];
      p.phase += delta * p.speed;
      const cycle = p.phase % 1;
      const y = 2.48 + cycle * 2.1;
      const driftX = Math.sin(elapsed * 0.9 + i * 1.3) * 0.22 * cycle;
      const driftZ = Math.cos(elapsed * 0.7 + i * 0.9) * 0.14 * cycle;
      p.sprite.position.set(p.baseX + driftX, y, p.baseZ + driftZ);
      const s = 0.22 + cycle * 0.68;
      p.sprite.scale.set(s, s, 1);
      const fadeIn = Math.min(1, cycle * 4);
      const fadeOut = Math.max(0, 1 - cycle);
      (p.sprite.material as THREE.SpriteMaterial).opacity = 0.2 * fadeIn * fadeOut;
    }
  };

  const dispose = () => {
    disposables.forEach((d) => d.dispose());
  };

  return {
    group,
    candleFlames,
    candleLights,
    smokeParticles,
    update,
    dispose,
  };
}
