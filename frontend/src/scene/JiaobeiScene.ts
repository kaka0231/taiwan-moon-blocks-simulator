import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { templeAudio } from '../audio/woodSound';
import type {
  BlockSide,
  CameraPreset,
  ThrowOutcome,
  ThrowPhase,
  WoodFinish,
} from '../types/jiaobei';
import {
  createJiaobeiRig,
  createTempleEnvironment,
  JIAOBEI_METRICS,
  type JiaobeiRig,
  type TempleEnvironmentRig,
} from './models';
import {
  createContactShadowTexture,
  createJiaobeiTextures,
  createSmokeTexture,
  createTempleFloorTextures,
  type JiaobeiTextureSet,
} from './textures';

interface BlockPhysicsState {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  quat: THREE.Quaternion;
  targetQuat: THREE.Quaternion;
  angVel: THREE.Vector3;
  targetSide: BlockSide;
  restY: number;
  bounces: number;
  settled: boolean;
  wobblePhase: number;
  wobbleAmp: number;
  pitchRatio: number;
}

export interface JiaobeiSceneCallbacks {
  onPhaseChange?: (phase: ThrowPhase) => void;
  onSettled?: (outcome: ThrowOutcome) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

const CAMERA_TARGETS: Record<CameraPreset, { pos: THREE.Vector3; look: THREE.Vector3 }> = {
  angled: {
    pos: new THREE.Vector3(0, 4.35, 5.15),
    look: new THREE.Vector3(0, 0.35, -0.35),
  },
  top: {
    pos: new THREE.Vector3(0, 6.4, 1.15),
    look: new THREE.Vector3(0, 0.1, 0.0),
  },
  closeup: {
    pos: new THREE.Vector3(0, 2.55, 3.1),
    look: new THREE.Vector3(0, 0.2, 0.1),
  },
};

const RIM_COLORS: Record<WoodFinish, number> = {
  vermilion: 0x6b1410,
  camphor: 0x61381b,
  ebony: 0x1d1412,
};

// Module-scoped scratch math helpers (zero GC inside animation loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _quatA = new THREE.Quaternion();
const _eulerA = new THREE.Euler();

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function getRestHeightForSide(side: BlockSide): number {
  if (side === 'convex') return JIAOBEI_METRICS.restHeightConvexUp;
  if (side === 'flat') return JIAOBEI_METRICS.restHeightFlatUp;
  return JIAOBEI_METRICS.restHeightStanding;
}

function computeTargetQuaternion(side: BlockSide, yaw: number): THREE.Quaternion {
  const q = new THREE.Quaternion();
  if (side === 'convex') {
    // Local +Y (convex dome) points UP (+worldY); flat side flush on ground
    _eulerA.set(0, yaw, 0, 'YXZ');
    q.setFromEuler(_eulerA);
  } else if (side === 'flat') {
    // Local -Y (flat wood face) points UP (+worldY); curved dome rests on floor
    // Slight natural 4 deg lean on convex spine for realism
    _eulerA.set(Math.PI + 0.06, yaw, 0.03, 'YXZ');
    q.setFromEuler(_eulerA);
  } else {
    // 立筊: Balanced upright on its outer crescent spine edge!
    _eulerA.set(Math.PI * 0.5, yaw, 0, 'YXZ');
    q.setFromEuler(_eulerA);
  }
  return q;
}

export class JiaobeiScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private clock: THREE.Clock;
  private isSoftwareGl: boolean;
  private callbacks: JiaobeiSceneCallbacks;

  private envTex: THREE.Texture;
  private contactShadowTex: THREE.CanvasTexture;
  private smokeTex: THREE.CanvasTexture;
  private floorTextures: ReturnType<typeof createTempleFloorTextures>;
  private woodTextures: JiaobeiTextureSet;
  private currentFinish: WoodFinish = 'vermilion';

  private templeEnv: TempleEnvironmentRig;
  private blocks: [JiaobeiRig, JiaobeiRig];
  private phys: [BlockPhysicsState, BlockPhysicsState];

  private phase: ThrowPhase = 'idle_held';
  private phaseTime = 0;
  private activeOutcome: ThrowOutcome | null = null;

  private currentPreset: CameraPreset = 'angled';
  private camPresetTarget: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  private frameId = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver;

  private handleContextLostBound: (e: Event) => void;
  private handleContextRestoredBound: () => void;

  constructor(container: HTMLElement, callbacks: JiaobeiSceneCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.clock = new THREE.Clock();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // WebGL Context Safety
    this.handleContextLostBound = (e: Event) => {
      e.preventDefault();
      this.callbacks.onContextLost?.();
    };
    this.handleContextRestoredBound = () => {
      this.callbacks.onContextRestored?.();
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLostBound);
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.handleContextRestoredBound,
    );

    // Scene & Temple Atmosphere
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x160f0d);
    this.scene.fog = new THREE.FogExp2(0x160f0d, 0.068);

    // Procedural Studio Environment Map for brass & lacquer PBR reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.65;
    pmrem.dispose();

    // Camera (responsive FOV & distance for portrait mobile screens)
    const aspect = width / height;
    const initialCam = this.computeResponsiveCamera('angled', aspect);
    this.camera = new THREE.PerspectiveCamera(initialCam.fov, aspect, 0.1, 60);
    this.camera.position.copy(initialCam.pos);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(initialCam.look);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 13.5;
    this.controls.minPolarAngle = 0.15;
    this.controls.maxPolarAngle = Math.PI * 0.44;
    this.controls.addEventListener('start', () => {
      // Cancel scripted camera transition so we never fight manual user orbiting
      this.camPresetTarget = null;
    });
    this.controls.update();

    // 3-Point Warm Temple / Cool Night Courtyard Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0x8fa4c4, 0x4d2a1c, 0.72);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffdfb8, 2.35);
    keyLight.position.set(3.8, 7.6, 4.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 22;
    const d = 5.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xffb169, 0.95);
    rimLight.position.set(-4.5, 4.2, -5.0);
    this.scene.add(rimLight);

    // Procedural Textures
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.contactShadowTex = createContactShadowTexture();
    this.smokeTex = createSmokeTexture();
    this.floorTextures = createTempleFloorTextures(maxAniso);
    this.woodTextures = createJiaobeiTextures(this.currentFinish, maxAniso);

    // Temple Environment Props
    this.templeEnv = createTempleEnvironment(
      this.floorTextures,
      this.smokeTex,
      this.contactShadowTex,
    );
    this.scene.add(this.templeEnv.group);

    // Pair of Sculpted 3D Taiwanese Jiaobei Moon Blocks
    const leftRig = createJiaobeiRig(
      this.woodTextures,
      this.contactShadowTex,
      RIM_COLORS[this.currentFinish],
      1,
    );
    const rightRig = createJiaobeiRig(
      this.woodTextures,
      this.contactShadowTex,
      RIM_COLORS[this.currentFinish],
      -1,
    );
    this.blocks = [leftRig, rightRig];
    this.scene.add(leftRig.group, leftRig.shadowMesh, rightRig.group, rightRig.shadowMesh);

    this.phys = [
      this.createDefaultPhysState(-0.72, 0.96),
      this.createDefaultPhysState(0.72, 1.07),
    ];
    this.poseIdleHeld(0);

    // Pre-warm shaders on GPU devices
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Resize handling
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.startLoop();
  }

  private createDefaultPhysState(x: number, pitchRatio: number): BlockPhysicsState {
    return {
      pos: new THREE.Vector3(x, 1.15, 0.35),
      vel: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      targetQuat: new THREE.Quaternion(),
      angVel: new THREE.Vector3(),
      targetSide: 'convex',
      restY: JIAOBEI_METRICS.restHeightConvexUp,
      bounces: 0,
      settled: false,
      wobblePhase: 0,
      wobbleAmp: 0,
      pitchRatio,
    };
  }

  private computeResponsiveCamera(
    preset: CameraPreset,
    aspect: number,
  ): { pos: THREE.Vector3; look: THREE.Vector3; fov: number } {
    const base = CAMERA_TARGETS[preset];
    const look = base.look.clone();

    if (aspect >= 1.0) {
      return { pos: base.pos.clone(), look, fov: 40 };
    }

    // Portrait mobile / narrow viewport: widen FOV and pull camera back along view ray
    const clampedAspect = Math.max(0.45, aspect);
    const portraitFactor = (1.0 - clampedAspect) / 0.55; // 0 at square -> 1 on tall phone
    const fov = 40 + portraitFactor * 14; // up to 54 deg on narrow phones
    const distScale = 1.0 + portraitFactor * 0.45; // up to 1.45x farther back

    const offset = base.pos.clone().sub(look).multiplyScalar(distScale);
    // Slightly shift look target down on portrait so blocks stay framed above bottom dock
    look.y -= portraitFactor * 0.18;
    const pos = look.clone().add(offset);
    return { pos, look, fov };
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;
    const responsive = this.computeResponsiveCamera(this.currentPreset, aspect);
    this.camera.fov = responsive.fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  public setWoodFinish(finish: WoodFinish): void {
    if (finish === this.currentFinish) return;
    this.currentFinish = finish;
    const oldTex = this.woodTextures;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.woodTextures = createJiaobeiTextures(finish, maxAniso);
    this.blocks.forEach((b) => b.applyTextures(this.woodTextures, RIM_COLORS[finish]));
    oldTex.dispose();
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.currentPreset = preset;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const responsive = this.computeResponsiveCamera(preset, width / height);
    this.camera.fov = responsive.fov;
    this.camera.updateProjectionMatrix();
    this.camPresetTarget = {
      pos: responsive.pos,
      look: responsive.look,
    };
  }

  public prepareBlocks(): void {
    if (this.phase === 'tossing') return;
    this.activeOutcome = null;
    this.setPhase('idle_held');
    templeAudio.playPrepareTap();
  }

  /**
   * Immediately start lifting the blocks into prayer pose while waiting for backend RNG response.
   */
  public beginLift(): void {
    if (this.phase === 'tossing' || this.phase === 'lifting') return;
    this.activeOutcome = null;
    this.setPhase('lifting');
    templeAudio.playPrepareTap();
  }

  /**
   * Triggers a physically choreographed 3D Taiwanese Jiaobei toss toward the predetermined authentic outcome.
   */
  public throwBlocks(outcome: ThrowOutcome): void {
    if (this.phase === 'tossing') return;

    const alreadyLifting = this.phase === 'lifting' && this.activeOutcome === null;
    this.activeOutcome = outcome;
    if (!alreadyLifting) {
      this.setPhase('lifting');
      templeAudio.playPrepareTap();
    }

    const sides: [BlockSide, BlockSide] = [outcome.leftSide, outcome.rightSide];

    // Pick crisp, non-overlapping landing yaw angles
    const baseYawLeft = -0.35 + (Math.random() - 0.5) * 1.4;
    const baseYawRight = 0.45 + (Math.random() - 0.5) * 1.4;
    const yaws = [baseYawLeft, baseYawRight];

    for (let i = 0; i < 2; i++) {
      const p = this.phys[i];
      p.targetSide = sides[i];
      p.restY = getRestHeightForSide(sides[i]);
      p.targetQuat.copy(computeTargetQuaternion(sides[i], yaws[i]));
      p.bounces = 0;
      p.settled = false;
      p.wobblePhase = Math.random() * Math.PI * 2;
      p.wobbleAmp = sides[i] === 'flat' ? 0.14 : sides[i] === 'convex' ? 0.045 : 0.025;
    }
  }

  private launchTossPhysics(): void {
    for (let i = 0; i < 2; i++) {
      const p = this.phys[i];
      const sideSign = i === 0 ? -1 : 1;

      // Start from respectful lifted prayer height, slightly separated
      p.pos.set(sideSign * 0.42, 1.95, 0.95);

      // Arc gently forward & slightly outward onto the octagonal temple stone mat
      const spreadX = sideSign * (0.68 + Math.random() * 0.52);
      const forwardZ = -(1.15 + Math.random() * 0.58);
      const liftY = 2.45 + Math.random() * 0.55;
      p.vel.set(spreadX, liftY, forwardZ);

      // Lively authentic tumbling spin
      p.angVel.set(
        (Math.random() > 0.5 ? 1 : -1) * (9.5 + Math.random() * 5.0),
        (Math.random() - 0.5) * 6.5,
        (Math.random() - 0.5) * 7.0,
      );
    }
  }

  private setPhase(next: ThrowPhase): void {
    this.phase = next;
    this.phaseTime = 0;
    this.callbacks.onPhaseChange?.(next);
  }

  private poseIdleHeld(elapsed: number): void {
    // Respectful "合掌捧筊" held floating pose awaiting prayer & toss
    const hover = Math.sin(elapsed * 2.1) * 0.055;

    // Left block tilted gently inward
    this.phys[0].pos.set(-0.36, 1.32 + hover, 0.65);
    _eulerA.set(0.32, 0.25, -1.18, 'YXZ');
    this.phys[0].quat.setFromEuler(_eulerA);

    // Right block paired symmetrically facing left block's flat plane
    this.phys[1].pos.set(0.36, 1.32 + hover, 0.65);
    _eulerA.set(0.32, -0.25, 1.18, 'YXZ');
    this.phys[1].quat.setFromEuler(_eulerA);
  }

  private syncBlockTransforms(): void {
    for (let i = 0; i < 2; i++) {
      const rig = this.blocks[i];
      const p = this.phys[i];

      rig.group.position.copy(p.pos);
      rig.group.quaternion.copy(p.quat);

      // Grounded contact shadow tracks X/Z and softens/scales with height above stone floor
      const heightAboveFloor = Math.max(0, p.pos.y - p.restY);
      const shadowScale = 1.0 + heightAboveFloor * 0.32;
      rig.shadowMesh.position.set(p.pos.x, 0.006, p.pos.z);
      rig.shadowMesh.scale.set(shadowScale, shadowScale, 1);
      // Extract rough Y yaw for shadow elongation alignment
      _eulerA.setFromQuaternion(p.quat, 'YXZ');
      rig.shadowMesh.rotation.y = _eulerA.y;
      const shadowOpacity = Math.max(0.08, 0.52 * Math.exp(-heightAboveFloor * 0.62));
      (rig.shadowMesh.material as THREE.MeshBasicMaterial).opacity = shadowOpacity;
    }
  }

  private stepSimulation(dt: number, elapsed: number): void {
    this.phaseTime += dt;

    if (this.phase === 'idle_held') {
      this.poseIdleHeld(elapsed);
    } else if (this.phase === 'lifting') {
      // Short 240ms respectful bow & lift before tossing
      const t = Math.min(1, this.phaseTime / 0.24);
      const ease = 1 - Math.pow(1 - t, 3);
      for (let i = 0; i < 2; i++) {
        const sign = i === 0 ? -1 : 1;
        this.phys[i].pos.set(
          sign * THREE.MathUtils.lerp(0.36, 0.42, ease),
          THREE.MathUtils.lerp(1.32, 1.95, ease),
          THREE.MathUtils.lerp(0.65, 0.95, ease),
        );
        _eulerA.set(0.32 - ease * 0.5, sign * -0.25, sign * (1.18 - ease * 0.28), 'YXZ');
        this.phys[i].quat.setFromEuler(_eulerA);
      }
      if (t >= 1 && this.activeOutcome !== null) {
        this.launchTossPhysics();
        this.setPhase('tossing');
      }
    } else if (this.phase === 'tossing') {
      const gravity = -15.6;
      let allReadyToSettle = true;

      for (let i = 0; i < 2; i++) {
        const p = this.phys[i];
        if (p.settled) continue;

        p.vel.y += gravity * dt;
        p.pos.addScaledVector(p.vel, dt);

        // Keep gently inside the temple courtyard medallion bounds
        const maxR = 2.18;
        const rSq = p.pos.x * p.pos.x + p.pos.z * p.pos.z;
        if (rSq > maxR * maxR) {
          const r = Math.sqrt(rSq);
          p.pos.x = (p.pos.x / r) * maxR;
          p.pos.z = (p.pos.z / r) * maxR;
          p.vel.x *= -0.45;
          p.vel.z *= -0.45;
        }

        // Integrate angular velocity while airborne; blend smoothly toward target orientation after 1st bounce
        if (p.bounces === 0) {
          const speed = p.angVel.length();
          if (speed > 0.001) {
            _vec3A.copy(p.angVel).divideScalar(speed);
            _quatA.setFromAxisAngle(_vec3A, speed * dt);
            p.quat.premultiply(_quatA).normalize();
          }
        } else {
          // After impact, wood blocks naturally orient toward their landing face with diminishing tumble
          const blendRate = p.bounces === 1 ? 5.5 : 10.5;
          p.quat.slerp(p.targetQuat, 1 - Math.exp(-blendRate * dt));
        }

        // Floor collision & bounce with wood-on-stone clack sound!
        if (p.pos.y <= p.restY) {
          p.pos.y = p.restY;
          const impactSpeed = Math.abs(p.vel.y);

          if (impactSpeed > 0.72 && p.bounces < 3) {
            p.bounces += 1;
            const restitution = p.bounces === 1 ? 0.44 : p.bounces === 2 ? 0.3 : 0.2;
            p.vel.y = impactSpeed * restitution;
            p.vel.x *= 0.64;
            p.vel.z *= 0.64;
            p.angVel.multiplyScalar(0.55);

            // Trigger authentic velocity-scaled wood clack sound!
            const soundIntensity = Math.min(1, impactSpeed / 6.2);
            templeAudio.playWoodClack(soundIntensity, p.pitchRatio);
          } else {
            // Final touchdown
            if (p.bounces === 0 || impactSpeed > 0.28) {
              templeAudio.playWoodClack(0.35, p.pitchRatio);
            }
            p.vel.set(0, 0, 0);
            p.settled = true;
          }
        }

        if (!p.settled) {
          allReadyToSettle = false;
        }
      }

      // Soft block-to-block separation so the two wooden blocks never overlap/clip each other
      const dx = this.phys[1].pos.x - this.phys[0].pos.x;
      const dz = this.phys[1].pos.z - this.phys[0].pos.z;
      const distSq = dx * dx + dz * dz;
      const minSep = 1.24;
      if (distSq < minSep * minSep && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const overlap = (minSep - dist) * 0.5;
        const nx = dx / dist;
        const nz = dz / dist;
        this.phys[0].pos.x -= nx * overlap * 0.45;
        this.phys[0].pos.z -= nz * overlap * 0.45;
        this.phys[1].pos.x += nx * overlap * 0.45;
        this.phys[1].pos.z += nz * overlap * 0.45;
      }

      if (allReadyToSettle || this.phaseTime > 2.6) {
        for (let i = 0; i < 2; i++) {
          this.phys[i].pos.y = this.phys[i].restY;
          this.phys[i].vel.set(0, 0, 0);
          this.phys[i].settled = true;
        }
        this.setPhase('settling');
      }
    } else if (this.phase === 'settling') {
      // Natural curved-wood rocking wobble on the stone courtyard before full rest
      const settleDur = 0.55;
      const t = Math.min(1, this.phaseTime / settleDur);
      const decay = Math.exp(-5.2 * t);

      for (let i = 0; i < 2; i++) {
        const p = this.phys[i];
        p.pos.y = THREE.MathUtils.damp(p.pos.y, p.restY, 12, dt);

        // Rock subtly along local axis (especially visible when flat-up resting on the convex curve!)
        const rockAngle = Math.sin(this.phaseTime * 22 + p.wobblePhase) * p.wobbleAmp * decay;
        _eulerA.set(rockAngle, 0, rockAngle * 0.5);
        _quatA.setFromEuler(_eulerA);
        _quatA.premultiply(p.targetQuat);
        p.quat.slerp(_quatA, 1 - Math.exp(-16 * dt));
      }

      if (t >= 1) {
        for (let i = 0; i < 2; i++) {
          this.phys[i].quat.copy(this.phys[i].targetQuat);
          this.phys[i].pos.y = this.phys[i].restY;
        }
        this.setPhase('settled');
        if (this.activeOutcome) {
          this.callbacks.onSettled?.(this.activeOutcome);
        }
      }
    }

    this.syncBlockTransforms();
  }

  private stepCameraPreset(dt: number): void {
    if (!this.camPresetTarget) return;
    const lambda = 5.5;
    this.camera.position.x = THREE.MathUtils.damp(
      this.camera.position.x,
      this.camPresetTarget.pos.x,
      lambda,
      dt,
    );
    this.camera.position.y = THREE.MathUtils.damp(
      this.camera.position.y,
      this.camPresetTarget.pos.y,
      lambda,
      dt,
    );
    this.camera.position.z = THREE.MathUtils.damp(
      this.camera.position.z,
      this.camPresetTarget.pos.z,
      lambda,
      dt,
    );

    this.controls.target.x = THREE.MathUtils.damp(
      this.controls.target.x,
      this.camPresetTarget.look.x,
      lambda,
      dt,
    );
    this.controls.target.y = THREE.MathUtils.damp(
      this.controls.target.y,
      this.camPresetTarget.look.y,
      lambda,
      dt,
    );
    this.controls.target.z = THREE.MathUtils.damp(
      this.controls.target.z,
      this.camPresetTarget.look.z,
      lambda,
      dt,
    );

    _vec3B.copy(this.camera.position).sub(this.camPresetTarget.pos);
    if (_vec3B.lengthSq() < 0.0004) {
      this.camera.position.copy(this.camPresetTarget.pos);
      this.controls.target.copy(this.camPresetTarget.look);
      this.camPresetTarget = null;
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const elapsed = this.clock.elapsedTime;

      this.stepSimulation(dt, elapsed);
      this.stepCameraPreset(dt);
      this.templeEnv.update(elapsed, dt);
      this.controls.update();

      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    tick();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLostBound);
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.handleContextRestoredBound,
    );

    this.controls.dispose();
    this.blocks.forEach((b) => b.dispose());
    this.templeEnv.dispose();
    this.woodTextures.dispose();
    this.floorTextures.dispose();
    this.contactShadowTex.dispose();
    this.smokeTex.dispose();
    this.envTex.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
