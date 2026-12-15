import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import RAPIER from '@dimforge/rapier3d-compat';
import type { GlobeDrawPhase, GlobeTheme } from '../types';
import { getBallFinishMap, getBallTexture, getHeroBallTexture } from './BallTextureFactory';
import {
  BALL_RADIUS,
  buildBingoCage,
  CAGE_CENTER,
  CAGE_RADIUS,
  type CageRig,
} from './CageBuilder';

/** Module-level singleton guard so React StrictMode never double-inits Rapier WASM */
let rapierInitPromise: Promise<typeof RAPIER> | null = null;

function ensureRapier(): Promise<typeof RAPIER> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init()
      .then(() => RAPIER)
      .catch((err) => {
        rapierInitPromise = null;
        throw err;
      });
  }
  return rapierInitPromise;
}

export interface BingoGlobeEngineOptions {
  container: HTMLElement;
  initialTheme: GlobeTheme;
  initialRemaining: number[];
  initialCurrent: number | null;
  compact?: boolean;
  onPhaseChange?: (phase: GlobeDrawPhase) => void;
  onSpinIntensity?: (intensity: number, impactStrength?: number) => void;
  onRevealComplete?: (number: number) => void;
  onReady?: () => void;
  onError?: (error: Error) => void;
}

interface BallEntity {
  num: number;
  body: RAPIER.RigidBody;
  mesh: THREE.Mesh;
  material: THREE.MeshPhysicalMaterial;
  prevVel: THREE.Vector3;
}

type HeroMode = 'hidden' | 'spotlight' | 'settling' | 'tray' | 'fading_out';

const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 3;
const MAX_BALL_SPEED = 13.5;
const IDENTITY_QUAT = new THREE.Quaternion();
const WORLD_UP = new THREE.Vector3(0, 1, 0);

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const grad = ctx.createRadialGradient(cx, cx, 8, cx, cx, cx);
    grad.addColorStop(0, 'rgba(255, 245, 200, 0.95)');
    grad.addColorStop(0.28, 'rgba(251, 191, 36, 0.62)');
    grad.addColorStop(0.58, 'rgba(245, 158, 11, 0.22)');
    grad.addColorStop(1, 'rgba(245, 158, 11, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class BingoGlobeEngine {
  private readonly container: HTMLElement;
  private disposed = false;
  private initialized = false;

  // Callbacks (mutable via updateCallbacks so React prop updates never remount WebGL)
  private onPhaseChange?: (phase: GlobeDrawPhase) => void;
  private onSpinIntensity?: (intensity: number, impactStrength?: number) => void;
  private onRevealComplete?: (number: number) => void;
  private onReady?: () => void;
  private onError?: (error: Error) => void;

  // Desired state (applied once initialized or immediately if already ready)
  private theme: GlobeTheme;
  private compact: boolean;
  private desiredRemaining: number[];
  private desiredCurrent: number | null;
  private queuedDraw: { targetNumber: number; spinDuration: number } | null = null;

  // Three.js core
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private cageRig: CageRig | null = null;
  private sharedBallGeometry: THREE.SphereGeometry | null = null;
  private shadowPlane: THREE.Mesh | null = null;

  // Lights
  private keyLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.DirectionalLight | null = null;
  private underGlowLight: THREE.PointLight | null = null;
  private heroSpotLight: THREE.PointLight | null = null;

  // Rapier physics
  private rapier: typeof RAPIER | null = null;
  private world: RAPIER.World | null = null;
  private paddleBodyA: RAPIER.RigidBody | null = null;
  private paddleBodyB: RAPIER.RigidBody | null = null;
  private paddleCollidersA: RAPIER.Collider[] = [];
  private paddleCollidersB: RAPIER.Collider[] = [];
  private paddleAxisMode: 'x' | 'z' = 'x';
  private balls = new Map<number, BallEntity>();

  // Animation & timing
  private rafId: number | null = null;
  private paused = false;
  private docHidden = false;
  private lastFrameTime = 0;
  private lastRemainingCount = 0;
  private elapsedTime = 0;
  private physicsAccumulator = 0;
  private cageAngle = 0;
  private paddleAngleA = 0;
  private paddleAngleB = 0;
  private currentSpinIntensity = 0;

  // Audio throttling
  private lastAudioReportTime = 0;
  private peakImpactSinceReport = 0;
  private lastReportedNonZeroSpin = false;

  // Camera parallax
  private pointerTarget = { x: 0, y: 0 };
  private pointerSmooth = { x: 0, y: 0 };
  private baseCameraPos = new THREE.Vector3(0, 0.56, 8.2);
  private cameraLookTarget = new THREE.Vector3(0, 0.08, 0);

  // Active draw sequence state
  private drawActive = false;
  private drawPhase: GlobeDrawPhase = 'idle';
  private drawTargetNumber: number | null = null;
  private recentlyExtractedNumber: number | null = null;
  private drawDuration = 3.2;
  private drawElapsed = 0;
  private drawRevealFired = false;
  private extractStartPos = new THREE.Vector3();
  private extractStartQuat = new THREE.Quaternion();
  private revealStartQuat = new THREE.Quaternion();
  private prevChutePos = new THREE.Vector3();

  // Hero ball & golden halo presentation
  private heroGroup: THREE.Group | null = null;
  private heroBallMesh: THREE.Mesh | null = null;
  private heroBallMaterial: THREE.MeshPhysicalMaterial | null = null;
  private heroHaloRing: THREE.Mesh | null = null;
  private heroHaloRingMat: THREE.MeshStandardMaterial | null = null;
  private heroGlowSprite: THREE.Sprite | null = null;
  private heroGlowMat: THREE.SpriteMaterial | null = null;
  private heroGlowTex: THREE.CanvasTexture | null = null;
  private heroBallNumber: number | null = null;
  private heroMode: HeroMode = 'hidden';
  private heroTimer = 0;
  private heroStartPos = new THREE.Vector3();
  private heroStartScale = 1;

  // Listeners
  private resizeObserver: ResizeObserver | null = null;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerLeave: () => void;
  private boundVisibilityChange: () => void;
  private boundContextLost: (e: Event) => void;
  private boundContextRestored: () => void;

  // Reusable scratch math objects (zero per-frame allocations)
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpVecC = new THREE.Vector3();
  private readonly tmpQuatA = new THREE.Quaternion();
  private readonly tmpQuatB = new THREE.Quaternion();

  constructor(options: BingoGlobeEngineOptions) {
    this.container = options.container;
    this.theme = options.initialTheme;
    this.compact = !!options.compact;
    this.desiredRemaining = [...options.initialRemaining];
    this.lastRemainingCount = this.desiredRemaining.length;
    this.desiredCurrent = options.initialCurrent;
    this.onPhaseChange = options.onPhaseChange;
    this.onSpinIntensity = options.onSpinIntensity;
    this.onRevealComplete = options.onRevealComplete;
    this.onReady = options.onReady;
    this.onError = options.onError;

    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerLeave = this.handlePointerLeave.bind(this);
    this.boundVisibilityChange = () => {
      this.docHidden = typeof document !== 'undefined' && document.hidden;
      this.updateLoopState();
    };
    this.boundContextLost = (e: Event) => {
      e.preventDefault();
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.onError?.(new Error('Contexto gráfico 3D suspenso pelo sistema.'));
    };
    this.boundContextRestored = () => {
      this.updateLoopState();
    };

    void this.init();
  }

  public updateCallbacks(callbacks: {
    onPhaseChange?: (phase: GlobeDrawPhase) => void;
    onSpinIntensity?: (intensity: number, impactStrength?: number) => void;
    onRevealComplete?: (number: number) => void;
  }): void {
    this.onPhaseChange = callbacks.onPhaseChange;
    this.onSpinIntensity = callbacks.onSpinIntensity;
    this.onRevealComplete = callbacks.onRevealComplete;
  }

  private async init(): Promise<void> {
    try {
      const rapier = await ensureRapier();
      if (this.disposed) return;

      this.rapier = rapier;
      this.setupThree();
      this.setupPhysics();
      this.setupHeroRig();
      this.applyThemeLighting(this.theme);
      this.syncRemainingBalls(this.desiredRemaining, false);

      if (this.desiredCurrent !== null && !this.queuedDraw) {
        this.showHeroBallAtTray(this.desiredCurrent);
      }

      this.setupResizeAndPointer();
      this.initialized = true;

      if (this.queuedDraw) {
        const { targetNumber, spinDuration } = this.queuedDraw;
        this.queuedDraw = null;
        this.startDraw(targetNumber, spinDuration);
      }

      this.lastFrameTime = performance.now();
      this.updateLoopState();
      this.onReady?.();
    } catch (err) {
      if (this.disposed) return;
      const error = err instanceof Error ? err : new Error(String(err));
      this.onError?.(error);
    }
  }

  private setupThree(): void {
    const width = Math.max(1, this.container.clientWidth || 400);
    const height = Math.max(1, this.container.clientHeight || 400);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', this.boundContextRestored);
    this.container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    this.scene = scene;

    // Procedural studio environment map for lifelike brass, chrome, glass, and glossy balls
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();
    this.envRenderTarget = envRT;

    // Broadcast-grade studio camera
    const camera = new THREE.PerspectiveCamera(37, width / height, 0.1, 60);
    this.camera = camera;
    this.updateCameraFraming(width, height);

    // Luxury Casino Chandelier 3-Point Lighting + Emerald Felt Ground Bounce + Warm Gold Rim
    const hemiLight = new THREE.HemisphereLight(0xfff8e7, 0x0d3d26, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e0, 2.45);
    keyLight.position.set(4.8, 7.4, 6.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1.5;
    keyLight.shadow.camera.far = 22;
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);
    this.keyLight = keyLight;

    const fillLight = new THREE.DirectionalLight(0xc2f5da, 0.82);
    fillLight.position.set(-5.8, 2.4, 4.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffd479, 2.05);
    rimLight.position.set(-2.5, 4.8, -6.2);
    scene.add(rimLight);
    this.rimLight = rimLight;

    const underGlow = new THREE.PointLight(0xffc966, 1.55, 9.5, 1.7);
    underGlow.position.set(0, -1.9, 1.1);
    scene.add(underGlow);
    this.underGlowLight = underGlow;

    const heroSpot = new THREE.PointLight(0xfff3d1, 0.0, 9.5, 1.55);
    scene.add(heroSpot);
    this.heroSpotLight = heroSpot;

    // Subtle grounded poker-table felt shadow receiver under the pedestal/feet
    const shadowPlaneGeo = new THREE.PlaneGeometry(11, 11);
    const shadowPlaneMat = new THREE.ShadowMaterial({ opacity: 0.34 });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -2.31;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);
    this.shadowPlane = shadowPlane;

    // Build themed 3D bingo machine cage
    this.cageRig = buildBingoCage(this.theme);
    scene.add(this.cageRig.rootGroup);

    // Shared high-resolution sphere geometry for all 75 balls
    this.sharedBallGeometry = new THREE.SphereGeometry(BALL_RADIUS, 32, 24);
  }

  private setupPhysics(): void {
    if (!this.rapier) return;
    const RAPIER_MOD = this.rapier;

    const world = new RAPIER_MOD.World({ x: 0.0, y: -14.5, z: 0.0 });
    this.world = world;

    // 1. Inward-facing geodesic spherical containment shell (320 smooth triangles)
    const ico = new THREE.IcosahedronGeometry(CAGE_RADIUS, 2);
    const posAttr = ico.getAttribute('position');
    const vertCount = posAttr.count;
    const vertices = new Float32Array(vertCount * 3);
    for (let i = 0; i < vertCount; i++) {
      vertices[i * 3] = posAttr.getX(i);
      vertices[i * 3 + 1] = posAttr.getY(i);
      vertices[i * 3 + 2] = posAttr.getZ(i);
    }
    const indices = new Uint32Array(vertCount);
    // Flip triangle winding so normals face inward toward CAGE_CENTER
    for (let i = 0; i < vertCount; i += 3) {
      indices[i] = i;
      indices[i + 1] = i + 2;
      indices[i + 2] = i + 1;
    }
    ico.dispose();

    const shellBodyDesc = RAPIER_MOD.RigidBodyDesc.fixed().setTranslation(
      CAGE_CENTER.x,
      CAGE_CENTER.y,
      CAGE_CENTER.z
    );
    const shellBody = world.createRigidBody(shellBodyDesc);
    const shellColliderDesc = RAPIER_MOD.ColliderDesc.trimesh(vertices, indices)
      .setRestitution(0.42)
      .setFriction(0.28);
    world.createCollider(shellColliderDesc, shellBody);

    // 2. Kinematic internal mixing baffles / paddles
    const paddleDescA = RAPIER_MOD.RigidBodyDesc.kinematicPositionBased().setTranslation(
      CAGE_CENTER.x,
      CAGE_CENTER.y,
      CAGE_CENTER.z
    );
    const paddleDescB = RAPIER_MOD.RigidBodyDesc.kinematicPositionBased().setTranslation(
      CAGE_CENTER.x,
      CAGE_CENTER.y,
      CAGE_CENTER.z
    );
    this.paddleBodyA = world.createRigidBody(paddleDescA);
    this.paddleBodyB = world.createRigidBody(paddleDescB);

    this.rebuildPaddleColliders(this.theme === 'classic_brass' ? 'x' : 'z');
  }

  private rebuildPaddleColliders(mode: 'x' | 'z'): void {
    if (!this.rapier || !this.world || !this.paddleBodyA || !this.paddleBodyB) return;
    const RAPIER_MOD = this.rapier;

    for (const c of this.paddleCollidersA) {
      this.world.removeCollider(c, true);
    }
    for (const c of this.paddleCollidersB) {
      this.world.removeCollider(c, true);
    }
    this.paddleCollidersA = [];
    this.paddleCollidersB = [];
    this.paddleAxisMode = mode;

    if (mode === 'x') {
      // Classic brass: internal horizontal scoop baffles rotating around X axis
      const outerRad = CAGE_RADIUS * 0.62;
      for (const sign of [-1, 1]) {
        const desc = RAPIER_MOD.ColliderDesc.cuboid(1.12, 0.055, 0.21)
          .setTranslation(0, 0, sign * outerRad)
          .setRestitution(0.48)
          .setFriction(0.32);
        this.paddleCollidersA.push(this.world.createCollider(desc, this.paddleBodyA));
      }
      const innerRad = CAGE_RADIUS * 0.42;
      for (const sign of [-1, 1]) {
        const desc = RAPIER_MOD.ColliderDesc.cuboid(0.86, 0.16, 0.05)
          .setTranslation(0, sign * innerRad, 0)
          .setRestitution(0.45)
          .setFriction(0.30);
        this.paddleCollidersB.push(this.world.createCollider(desc, this.paddleBodyB));
      }
    } else {
      // Acrylic TV & Casino Royale: dual counter-rotating paddles rotating around Z axis
      const outerRad = CAGE_RADIUS * 0.62;
      for (const sign of [-1, 1]) {
        const desc = RAPIER_MOD.ColliderDesc.cuboid(0.11, 0.30, 0.36)
          .setTranslation(0, sign * outerRad, 0.02)
          .setRestitution(0.52)
          .setFriction(0.26);
        this.paddleCollidersA.push(this.world.createCollider(desc, this.paddleBodyA));
      }
      const innerRad = CAGE_RADIUS * 0.38;
      for (const sign of [-1, 1]) {
        const desc = RAPIER_MOD.ColliderDesc.cuboid(0.22, 0.09, 0.32)
          .setTranslation(sign * innerRad, 0, 0.08)
          .setRestitution(0.50)
          .setFriction(0.26);
        this.paddleCollidersB.push(this.world.createCollider(desc, this.paddleBodyB));
      }
    }
  }

  private setupHeroRig(): void {
    if (!this.scene || !this.sharedBallGeometry) return;

    const heroGroup = new THREE.Group();
    heroGroup.name = 'HeroBallPresentation';
    heroGroup.visible = false;
    this.scene.add(heroGroup);
    this.heroGroup = heroGroup;

    const heroBallMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.86,
      roughnessMap: getBallFinishMap(),
      metalness: 0.02,
      clearcoat: 0.40,
      clearcoatMap: getBallFinishMap(),
      clearcoatRoughness: 0.28,
      envMapIntensity: 0.95,
    });
    const heroBallMesh = new THREE.Mesh(this.sharedBallGeometry, heroBallMat);
    heroBallMesh.castShadow = false;
    heroBallMesh.renderOrder = 6;
    heroGroup.add(heroBallMesh);
    this.heroBallMesh = heroBallMesh;
    this.heroBallMaterial = heroBallMat;

    // Golden metallic emissive halo ring floating right behind the hero ball
    const haloRingGeo = new THREE.TorusGeometry(BALL_RADIUS * 1.44, 0.022, 16, 64);
    const haloRingMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.2,
      metalness: 0.85,
      roughness: 0.18,
      transparent: true,
      opacity: 0.0,
    });
    const haloRing = new THREE.Mesh(haloRingGeo, haloRingMat);
    haloRing.position.z = -BALL_RADIUS * 0.65;
    haloRing.renderOrder = 5;
    heroGroup.add(haloRing);
    this.heroHaloRing = haloRing;
    this.heroHaloRingMat = haloRingMat;

    // Soft additive golden glow burst sprite behind the hero ball
    const glowTex = createGlowSpriteTexture();
    const glowMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffd570,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glowSprite = new THREE.Sprite(glowMat);
    glowSprite.scale.set(BALL_RADIUS * 6.2, BALL_RADIUS * 6.2, 1);
    glowSprite.position.z = -BALL_RADIUS * 0.95;
    glowSprite.renderOrder = 4;
    heroGroup.add(glowSprite);
    this.heroGlowTex = glowTex;
    this.heroGlowMat = glowMat;
    this.heroGlowSprite = glowSprite;
  }

  private applyThemeLighting(theme: GlobeTheme): void {
    if (!this.rimLight || !this.underGlowLight) return;

    if (theme === 'classic_brass') {
      this.rimLight.color.setHex(0xffd98e);
      this.rimLight.intensity = 2.15;
      this.underGlowLight.color.setHex(0xf5b942);
      this.underGlowLight.intensity = 1.45;
    } else if (theme === 'acrylic_tv') {
      this.rimLight.color.setHex(0x99f6e4);
      this.rimLight.intensity = 2.1;
      this.underGlowLight.color.setHex(0x34d399);
      this.underGlowLight.intensity = 1.95;
    } else {
      // casino_royale
      this.rimLight.color.setHex(0xfcd34d);
      this.rimLight.intensity = 2.5;
      this.underGlowLight.color.setHex(0xf59e0b);
      this.underGlowLight.intensity = 2.35;
    }
  }

  private setupResizeAndPointer(): void {
    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, Math.floor(entry.contentRect.width));
        const h = Math.max(1, Math.floor(entry.contentRect.height));
        this.handleResize(w, h);
      }
    });
    this.resizeObserver.observe(this.container);

    this.container.addEventListener('pointermove', this.boundPointerMove, { passive: true });
    this.container.addEventListener('pointerleave', this.boundPointerLeave, { passive: true });
    document.addEventListener('visibilitychange', this.boundVisibilityChange);
  }

  public setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.updateLoopState();
  }

  private updateLoopState(): void {
    if (this.disposed || !this.initialized) return;
    const shouldRun = !this.paused && !this.docHidden;
    if (shouldRun && this.rafId === null) {
      this.lastFrameTime = performance.now();
      this.rafId = requestAnimationFrame(this.animate);
    } else if (!shouldRun && this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private handleResize(width: number, height: number): void {
    if (!this.renderer || !this.camera || this.disposed) return;
    this.renderer.setSize(width, height, false);
    this.updateCameraFraming(width, height);
  }

  private updateCameraFraming(width: number, height: number): void {
    if (!this.camera) return;
    const aspect = width / Math.max(1, height);
    this.camera.aspect = aspect;

    // Adapt camera distance smoothly for narrow portrait or compact containers
    const aspectPullback = aspect < 0.85 ? (0.85 - aspect) * 4.2 : 0;
    const compactAdjust = this.compact ? -0.45 : 0;
    const dist = 8.15 + aspectPullback + compactAdjust;

    this.baseCameraPos.set(0, this.compact ? 0.48 : 0.56, dist);
    this.cameraLookTarget.set(0, this.compact ? 0.04 : 0.08, 0);
    this.camera.position.copy(this.baseCameraPos);
    this.camera.lookAt(this.cameraLookTarget);
    this.camera.updateProjectionMatrix();
  }

  private handlePointerMove(e: PointerEvent): void {
    const rect = this.container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    this.pointerTarget.x = Math.max(-1, Math.min(1, nx));
    this.pointerTarget.y = Math.max(-1, Math.min(1, ny));
  }

  private handlePointerLeave(): void {
    this.pointerTarget.x = 0;
    this.pointerTarget.y = 0;
  }

  // =========================================================================
  // PUBLIC CONTROL API
  // =========================================================================

  public setTheme(theme: GlobeTheme): void {
    this.theme = theme;
    if (!this.initialized) return;

    this.cageRig?.updateTheme(theme);
    this.applyThemeLighting(theme);

    const desiredAxis = theme === 'classic_brass' ? 'x' : 'z';
    if (desiredAxis !== this.paddleAxisMode) {
      this.rebuildPaddleColliders(desiredAxis);
    }
  }

  public setCompact(compact: boolean): void {
    if (this.compact === compact) return;
    this.compact = compact;
    if (this.initialized) {
      const w = Math.max(1, this.container.clientWidth || 400);
      const h = Math.max(1, this.container.clientHeight || 400);
      this.updateCameraFraming(w, h);
    }
  }

  public setRemainingNumbers(numbers: number[]): void {
    this.desiredRemaining = [...numbers];
    if (!this.initialized) return;
    this.syncRemainingBalls(numbers, true);
  }

  public setCurrentNumber(current: number | null): void {
    this.desiredCurrent = current;
    if (!this.initialized) return;

    // Do not interrupt an active draw sequence
    if (this.drawActive) return;

    if (current === null) {
      // Reset / new game: allow previously extracted ball to re-enter if present in remaining
      const wasLocked = this.recentlyExtractedNumber !== null;
      this.recentlyExtractedNumber = null;
      this.hideHeroBall();
      if (wasLocked) {
        this.syncRemainingBalls(this.desiredRemaining, true);
      }
    } else if (this.heroBallNumber !== current || this.heroMode === 'hidden') {
      this.showHeroBallAtTray(current);
    }
  }

  public startDraw(targetNumber: number, spinDuration: number): void {
    if (!this.initialized) {
      this.queuedDraw = { targetNumber, spinDuration };
      return;
    }

    this.drawActive = true;
    this.drawTargetNumber = targetNumber;
    this.recentlyExtractedNumber = null;
    this.drawDuration = Math.max(1.2, spinDuration || 3.0);
    this.drawElapsed = 0;
    this.drawRevealFired = false;
    this.setDrawPhase('spinning');

    // If a previous hero ball is resting on the foreground tray, smoothly dismiss it
    if (this.heroMode !== 'hidden' && this.heroGroup) {
      this.heroMode = 'fading_out';
      this.heroTimer = 0;
      this.heroStartScale = this.heroGroup.scale.x;
    }

    // Wake up all interior balls with a brisk initial swirl impulse
    for (const entity of this.balls.values()) {
      entity.body.wakeUp();
      entity.body.applyImpulse(
        {
          x: (Math.random() - 0.5) * 0.45,
          y: 0.35 + Math.random() * 0.4,
          z: (Math.random() - 0.5) * 0.45,
        },
        true
      );
    }
  }

  // =========================================================================
  // DYNAMIC BALL POOL MANAGEMENT
  // =========================================================================

  private syncRemainingBalls(numbers: number[], animateResetDrop: boolean): void {
    if (!this.world || !this.scene || !this.rapier || !this.sharedBallGeometry) return;

    const targetSet = new Set(numbers);

    // Clear extraction lock if committed, reset, or an Undo re-inserted a ball while idle
    if (this.recentlyExtractedNumber !== null) {
      if (
        !targetSet.has(this.recentlyExtractedNumber) ||
        numbers.length > this.balls.size + 2 ||
        (!this.drawActive && numbers.length > this.lastRemainingCount)
      ) {
        this.recentlyExtractedNumber = null;
      }
    }
    this.lastRemainingCount = numbers.length;

    // Never re-insert the extracted ball back into the interior cage during chute/reveal
    // or during the brief tick before React commits the updated remainingNumbers list.
    if (
      this.drawActive &&
      this.drawTargetNumber !== null &&
      (this.drawPhase === 'chute' || this.drawPhase === 'revealing')
    ) {
      targetSet.delete(this.drawTargetNumber);
    }
    if (this.recentlyExtractedNumber !== null) {
      targetSet.delete(this.recentlyExtractedNumber);
    }

    // 1. Remove balls no longer in remainingNumbers
    for (const [num, entity] of this.balls.entries()) {
      if (!targetSet.has(num)) {
        this.removeInteriorBall(num, entity);
      }
    }

    // 2. Collect numbers that need to be spawned
    const toSpawn: number[] = [];
    for (const num of targetSet) {
      if (!this.balls.has(num)) {
        toSpawn.push(num);
      }
    }

    if (toSpawn.length === 0) return;

    const maxSafeR = CAGE_RADIUS - BALL_RADIUS - 0.14;

    // For single/small re-insertions (Undo), drop gently from upper hemisphere to avoid bottom overlap
    if (toSpawn.length <= 3) {
      for (let i = 0; i < toSpawn.length; i++) {
        const angle = (i * 2.1) + Math.random() * 0.5;
        const rOffset = Math.min(0.55, maxSafeR * 0.35);
        const dropPos = new THREE.Vector3(
          CAGE_CENTER.x + Math.cos(angle) * rOffset,
          CAGE_CENTER.y + maxSafeR * 0.55,
          CAGE_CENTER.z + Math.sin(angle) * rOffset
        );
        this.spawnInteriorBall(toSpawn[i], dropPos);
      }
      return;
    }

    // Arrange newly spawned balls on a clean non-overlapping 3D lattice inside the sphere
    const spacing = BALL_RADIUS * 2.18;
    const spawnPositions: THREE.Vector3[] = [];

    for (let y = -maxSafeR + 0.15; y <= maxSafeR - 0.15; y += spacing) {
      for (let z = -maxSafeR + 0.15; z <= maxSafeR - 0.15; z += spacing) {
        for (let x = -maxSafeR + 0.15; x <= maxSafeR - 0.15; x += spacing) {
          const dist = Math.sqrt(x * x + y * y + z * z);
          if (dist < maxSafeR - 0.06) {
            // Avoid overlapping the inner paddle axis right at spawn
            spawnPositions.push(
              new THREE.Vector3(
                CAGE_CENTER.x + x + (Math.random() - 0.5) * 0.04,
                CAGE_CENTER.y + y + (animateResetDrop ? 0.18 : 0),
                CAGE_CENTER.z + z + (Math.random() - 0.5) * 0.04
              )
            );
          }
        }
      }
    }

    // Sort lower-hemisphere slots first so settled balls look natural right away
    spawnPositions.sort((a, b) => a.y - b.y);

    for (let i = 0; i < toSpawn.length; i++) {
      const num = toSpawn[i];
      const slot =
        spawnPositions[i % Math.max(1, spawnPositions.length)] ??
        new THREE.Vector3(
          CAGE_CENTER.x + (Math.random() - 0.5) * 1.2,
          CAGE_CENTER.y + (Math.random() - 0.5) * 1.2,
          CAGE_CENTER.z + (Math.random() - 0.5) * 1.2
        );
      this.spawnInteriorBall(num, slot);
    }
  }

  private spawnInteriorBall(num: number, pos: THREE.Vector3): void {
    if (!this.rapier || !this.world || !this.scene || !this.sharedBallGeometry) return;
    const RAPIER_MOD = this.rapier;

    // Random initial 3D orientation so balls look organically jumbled
    const initEuler = new THREE.Euler(
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2
    );
    const initQuat = new THREE.Quaternion().setFromEuler(initEuler);

    const bodyDesc = RAPIER_MOD.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y, pos.z)
      .setRotation({ x: initQuat.x, y: initQuat.y, z: initQuat.z, w: initQuat.w })
      .setLinearDamping(0.15)
      .setAngularDamping(0.18);

    const body = this.world.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER_MOD.ColliderDesc.ball(BALL_RADIUS)
      .setRestitution(0.62)
      .setFriction(0.28)
      .setDensity(1.25);
    this.world.createCollider(colliderDesc, body);

    const material = new THREE.MeshPhysicalMaterial({
      map: getBallTexture(num),
      roughness: 0.86,
      roughnessMap: getBallFinishMap(),
      metalness: 0.02,
      clearcoat: 0.40,
      clearcoatMap: getBallFinishMap(),
      clearcoatRoughness: 0.28,
      envMapIntensity: 0.95,
    });

    const mesh = new THREE.Mesh(this.sharedBallGeometry, material);
    mesh.position.copy(pos);
    mesh.quaternion.copy(initQuat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    this.balls.set(num, {
      num,
      body,
      mesh,
      material,
      prevVel: new THREE.Vector3(),
    });
  }

  private removeInteriorBall(num: number, entity: BallEntity): void {
    if (this.world) {
      this.world.removeRigidBody(entity.body);
    }
    if (this.scene) {
      this.scene.remove(entity.mesh);
    }
    entity.material.dispose();
    this.balls.delete(num);
  }

  // =========================================================================
  // HERO BALL HELPERS
  // =========================================================================

  private bindHeroTexture(num: number): void {
    if (!this.heroBallMaterial) return;
    this.heroBallNumber = num;
    this.heroBallMaterial.map = getHeroBallTexture(num);
    this.heroBallMaterial.needsUpdate = true;
  }

  private showHeroBallAtTray(num: number): void {
    if (!this.heroGroup || !this.heroBallMesh || !this.cageRig) return;
    this.bindHeroTexture(num);
    this.heroGroup.visible = true;
    this.heroGroup.position.copy(this.cageRig.restPos);
    this.heroGroup.scale.setScalar(1.78);
    this.heroBallMesh.quaternion.copy(IDENTITY_QUAT);
    this.heroMode = 'tray';
    this.heroTimer = 0;
    this.setHeroGlow(0.18, 0.25);
  }

  private hideHeroBall(): void {
    if (!this.heroGroup) return;
    this.heroGroup.visible = false;
    this.heroBallNumber = null;
    this.heroMode = 'hidden';
    this.setHeroGlow(0, 0);
  }

  private setHeroGlow(haloOpacity: number, spotIntensity: number): void {
    if (this.heroHaloRingMat) {
      this.heroHaloRingMat.opacity = Math.max(0, Math.min(1, haloOpacity));
    }
    if (this.heroGlowMat) {
      this.heroGlowMat.opacity = Math.max(0, Math.min(1, haloOpacity * 0.85));
    }
    if (this.heroSpotLight && this.heroGroup) {
      const { x, y, z } = this.heroGroup.position;
      this.heroSpotLight.position.set(x - 2.25, y + 1.55, z + 0.30);
      this.heroSpotLight.intensity = spotIntensity;
    }
  }

  private setDrawPhase(phase: GlobeDrawPhase): void {
    if (this.drawPhase === phase) return;
    this.drawPhase = phase;
    this.onPhaseChange?.(phase);
  }

  // =========================================================================
  // MAIN ANIMATION & PHYSICS LOOP (60 FPS)
  // =========================================================================

  private animate = (nowMs: number): void => {
    if (this.disposed || this.paused || this.docHidden) {
      this.rafId = null;
      return;
    }
    this.rafId = requestAnimationFrame(this.animate);

    const rawDt = (nowMs - this.lastFrameTime) / 1000;
    this.lastFrameTime = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsedTime += dt;

    // 1. Update draw sequence state machine & compute target spin intensity
    const targetSpinIntensity = this.updateDrawSequence(dt);

    // Smooth spin intensity transitions
    const spinLerp = 1 - Math.exp(-dt * (targetSpinIntensity > this.currentSpinIntensity ? 7.5 : 4.2));
    this.currentSpinIntensity += (targetSpinIntensity - this.currentSpinIntensity) * spinLerp;
    if (this.currentSpinIntensity < 0.004 && targetSpinIntensity === 0) {
      this.currentSpinIntensity = 0;
    }

    // 2. Step Rapier 3D rigid-body physics at fixed 60 Hz timestep
    this.physicsAccumulator = Math.min(this.physicsAccumulator + dt, FIXED_DT * MAX_SUBSTEPS);
    while (this.physicsAccumulator >= FIXED_DT) {
      this.stepPhysics(FIXED_DT);
      this.physicsAccumulator -= FIXED_DT;
    }

    // 3. Sync Three.js ball meshes from Rapier rigid bodies (position + 3D quaternion!)
    for (const entity of this.balls.values()) {
      const t = entity.body.translation();
      const q = entity.body.rotation();
      entity.mesh.position.set(t.x, t.y, t.z);
      entity.mesh.quaternion.set(q.x, q.y, q.z, q.w);
    }

    // 4. Sync visual cage / paddles / crank meshes to physics angles
    if (this.cageRig) {
      if (this.theme === 'classic_brass') {
        this.cageRig.cageGroup.rotation.set(this.cageAngle, 0, 0);
        this.cageRig.crankHandle.rotation.set(this.cageAngle, 0, 0);
      } else {
        this.cageRig.paddlePrimary.rotation.set(0, 0, this.paddleAngleA);
        this.cageRig.paddleSecondary.rotation.set(0, 0, this.paddleAngleB);
      }
      this.cageRig.updateEffects(this.elapsedTime, this.currentSpinIntensity);
    }

    // 5. Update hero ball idle / spotlight / fade presentation
    this.updateHeroPresentation(dt);

    // 6. Throttled audio intensity & collision impact reporting
    this.reportSpinAudio(nowMs);

    // 7. Subtle interactive mouse camera parallax
    if (this.camera) {
      const camLerp = 1 - Math.exp(-dt * 4.5);
      this.pointerSmooth.x += (this.pointerTarget.x - this.pointerSmooth.x) * camLerp;
      this.pointerSmooth.y += (this.pointerTarget.y - this.pointerSmooth.y) * camLerp;
      this.camera.position.set(
        this.baseCameraPos.x + this.pointerSmooth.x * 0.30,
        this.baseCameraPos.y - this.pointerSmooth.y * 0.18,
        this.baseCameraPos.z
      );
      this.camera.lookAt(this.cameraLookTarget);
    }

    // 8. Render frame
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  };

  private stepPhysics(dt: number): void {
    if (!this.world || !this.paddleBodyA || !this.paddleBodyB) return;

    // Advance cage / mixing paddle angles proportionally to spin intensity
    const angularSpeed = this.currentSpinIntensity * 5.6; // rad/s at full spin
    if (this.paddleAxisMode === 'x') {
      this.cageAngle += angularSpeed * dt;
      this.tmpQuatA.setFromAxisAngle(this.tmpVecA.set(1, 0, 0), this.cageAngle);
      this.paddleBodyA.setNextKinematicRotation({
        x: this.tmpQuatA.x,
        y: this.tmpQuatA.y,
        z: this.tmpQuatA.z,
        w: this.tmpQuatA.w,
      });
      this.paddleBodyB.setNextKinematicRotation({
        x: this.tmpQuatA.x,
        y: this.tmpQuatA.y,
        z: this.tmpQuatA.z,
        w: this.tmpQuatA.w,
      });
    } else {
      this.paddleAngleA += angularSpeed * 1.18 * dt;
      this.paddleAngleB -= angularSpeed * 1.48 * dt; // Counter-rotating inner blades!
      this.tmpQuatA.setFromAxisAngle(this.tmpVecA.set(0, 0, 1), this.paddleAngleA);
      this.tmpQuatB.setFromAxisAngle(this.tmpVecB.set(0, 0, 1), this.paddleAngleB);
      this.paddleBodyA.setNextKinematicRotation({
        x: this.tmpQuatA.x,
        y: this.tmpQuatA.y,
        z: this.tmpQuatA.z,
        w: this.tmpQuatA.w,
      });
      this.paddleBodyB.setNextKinematicRotation({
        x: this.tmpQuatB.x,
        y: this.tmpQuatB.y,
        z: this.tmpQuatB.z,
        w: this.tmpQuatB.w,
      });
    }

    // Apply energetic 3D tumbling / air-jet agitation impulses while spinning
    if (this.currentSpinIntensity > 0.04) {
      const power = this.currentSpinIntensity;
      for (const entity of this.balls.values()) {
        const body = entity.body;
        body.wakeUp();
        const p = body.translation();
        const rx = p.x - CAGE_CENTER.x;
        const ry = p.y - CAGE_CENTER.y;
        const rz = p.z - CAGE_CENTER.z;

        // Swirl tangential impulse + buoyant lift in lower hemisphere so balls cascade dramatically
        if (this.paddleAxisMode === 'x') {
          // Tumbling around X axis (lift up the back -Z, cascade down the front +Z)
          const tangY = -rz * 0.14 * power;
          const tangZ = ry * 0.14 * power;
          const liftY = ry < 0 ? (0.34 + Math.random() * 0.25) * power : 0;
          const jitterX = (Math.random() - 0.5) * 0.26 * power;
          body.applyImpulse({ x: jitterX * dt * 8, y: (tangY + liftY) * dt * 8, z: tangZ * dt * 8 }, true);
        } else {
          // Vortex swirling around Z axis + bottom air-jet updraft (like broadcast TV lottery machine!)
          const tangX = -ry * 0.16 * power;
          const tangY = rx * 0.16 * power;
          const jetUp =
            ry < -0.4 && Math.abs(rx) < 1.15 ? (0.62 + Math.random() * 0.45) * power : 0;
          const jitterZ = (Math.random() - 0.5) * 0.34 * power;
          body.applyImpulse({ x: tangX * dt * 8, y: (tangY + jetUp) * dt * 8, z: jitterZ * dt * 8 }, true);
        }
      }
    }

    // Step Rapier 3D world
    this.world.step();

    // Post-step radial safety clamp + velocity cap + impact energy measurement
    const maxSafeDist = CAGE_RADIUS - BALL_RADIUS - 0.015;
    const maxSafeDistSq = maxSafeDist * maxSafeDist;
    const maxSpeedSq = MAX_BALL_SPEED * MAX_BALL_SPEED;

    for (const entity of this.balls.values()) {
      const body = entity.body;
      const p = body.translation();
      const v = body.linvel();

      // Measure abrupt velocity change (collision impulse detector for clack SFX)
      const dvx = v.x - entity.prevVel.x;
      const dvy = v.y - entity.prevVel.y;
      const dvz = v.z - entity.prevVel.z;
      const deltaSpeed = Math.sqrt(dvx * dvx + dvy * dvy + dvz * dvz);
      if (deltaSpeed > 2.4) {
        const normalizedImpact = Math.min(1, (deltaSpeed - 2.4) / 7.5);
        if (normalizedImpact > this.peakImpactSinceReport) {
          this.peakImpactSinceReport = normalizedImpact;
        }
      }

      let vx = v.x;
      let vy = v.y;
      let vz = v.z;
      let velModified = false;

      // Soft radial containment clamp: guarantees ZERO ball tunneling at any spin speed
      const dx = p.x - CAGE_CENTER.x;
      const dy = p.y - CAGE_CENTER.y;
      const dz = p.z - CAGE_CENTER.z;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq > maxSafeDistSq && distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        const nz = dz / dist;

        body.setTranslation(
          {
            x: CAGE_CENTER.x + nx * maxSafeDist,
            y: CAGE_CENTER.y + ny * maxSafeDist,
            z: CAGE_CENTER.z + nz * maxSafeDist,
          },
          true
        );

        const radialVel = vx * nx + vy * ny + vz * nz;
        if (radialVel > 0) {
          const bounce = 1.48;
          vx -= bounce * radialVel * nx;
          vy -= bounce * radialVel * ny;
          vz -= bounce * radialVel * nz;
          velModified = true;
        }
      }

      // Clamp maximum linear velocity for stability
      const speedSq = vx * vx + vy * vy + vz * vz;
      if (speedSq > maxSpeedSq) {
        const scale = MAX_BALL_SPEED / Math.sqrt(speedSq);
        vx *= scale;
        vy *= scale;
        vz *= scale;
        velModified = true;
      }

      if (velModified) {
        body.setLinvel({ x: vx, y: vy, z: vz }, true);
      }

      entity.prevVel.set(vx, vy, vz);
    }
  }

  private updateDrawSequence(dt: number): number {
    if (!this.drawActive || this.drawTargetNumber === null || !this.cageRig) {
      return 0;
    }

    this.drawElapsed += dt;
    const progress = this.drawElapsed / this.drawDuration;

    const SPIN_END = 0.72;
    const CHUTE_END = 0.92;

    // ---------------------------------------------------------------------
    // PHASE 1: SPINNING (0% .. 72%)
    // ---------------------------------------------------------------------
    if (progress < SPIN_END) {
      const u = progress / SPIN_END;
      // Fast ramp up -> lively tumbling plateau -> slight ease approaching chute
      if (u < 0.18) {
        return easeInOutCubic(u / 0.18);
      }
      if (u < 0.82) {
        return 0.92 + Math.sin(u * Math.PI * 5) * 0.08;
      }
      const tail = (u - 0.82) / 0.18;
      return 1.0 - tail * 0.42;
    }

    // ---------------------------------------------------------------------
    // PHASE 2: CHUTE EXTRACTION & ROLLING (72% .. 92%)
    // ---------------------------------------------------------------------
    if (progress < CHUTE_END) {
      if (this.drawPhase !== 'chute') {
        this.beginChuteExtraction(this.drawTargetNumber);
      }

      const u = (progress - SPIN_END) / (CHUTE_END - SPIN_END);
      this.animateBallAlongChute(u);

      // Decelerate cage smoothly to a natural stop during chute roll
      return Math.max(0, 0.58 * (1 - easeOutCubic(u)));
    }

    // ---------------------------------------------------------------------
    // PHASE 3: HERO SPOTLIGHT REVEAL (92% .. 100%)
    // ---------------------------------------------------------------------
    if (this.drawPhase !== 'revealing') {
      if (this.drawPhase === 'spinning') {
        // Guard against extreme frame skips bypassing chute start
        this.beginChuteExtraction(this.drawTargetNumber);
      }
      this.revealStartQuat.copy(this.heroBallMesh?.quaternion ?? IDENTITY_QUAT);
      this.setDrawPhase('revealing');
    }

    const u = Math.min(1, (progress - CHUTE_END) / (1 - CHUTE_END));
    this.animateHeroRevealGlide(u);

    if (progress >= 1.0 && !this.drawRevealFired) {
      this.drawRevealFired = true;
      const revealedNumber = this.drawTargetNumber;
      this.drawActive = false;
      this.heroMode = 'spotlight';
      this.heroTimer = 0;
      this.onRevealComplete?.(revealedNumber);
      this.setDrawPhase('idle');
    }

    return 0;
  }

  private beginChuteExtraction(targetNumber: number): void {
    if (!this.cageRig || !this.heroGroup || !this.heroBallMesh) return;

    this.setDrawPhase('chute');
    this.recentlyExtractedNumber = targetNumber;

    // Immediately remove the exact ball's rigid body & mesh from the interior cage so
    // it physically exits into the chute with zero duplication inside the globe.
    const existing = this.balls.get(targetNumber);
    if (existing) {
      this.extractStartPos.copy(existing.mesh.position);
      this.extractStartQuat.copy(existing.mesh.quaternion);
      this.removeInteriorBall(targetNumber, existing);
    } else {
      this.extractStartPos.copy(this.cageRig.chuteMouthPos).add(new THREE.Vector3(0, 0.35, 0));
      this.extractStartQuat.copy(IDENTITY_QUAT);
    }

    this.bindHeroTexture(targetNumber);
    this.heroGroup.visible = true;
    this.heroGroup.position.copy(this.extractStartPos);
    this.heroGroup.scale.setScalar(1.0);
    this.heroBallMesh.quaternion.copy(this.extractStartQuat);
    this.prevChutePos.copy(this.extractStartPos);
    this.heroMode = 'hidden'; // Controlled directly by draw sequence until reveal completes
    this.setHeroGlow(0, 0);
  }

  private animateBallAlongChute(u: number): void {
    if (!this.cageRig || !this.heroGroup || !this.heroBallMesh) return;

    const mouthSplit = 0.24;
    let targetPos: THREE.Vector3;

    if (u < mouthSplit) {
      // Smoothly funnel from interior capture point into the bottom chute mouth
      const k = easeInOutCubic(u / mouthSplit);
      targetPos = this.tmpVecA.lerpVectors(
        this.extractStartPos,
        this.cageRig.chuteMouthPos,
        k
      );
    } else {
      // Roll along the curved exit chute with genuine rolling rotation
      const curveU = easeInOutCubic((u - mouthSplit) / (1 - mouthSplit));
      targetPos = this.cageRig.chuteCurve.getPoint(curveU, this.tmpVecA);
    }

    // Compute physical rolling rotation delta from displacement along chute
    const disp = this.tmpVecB.subVectors(targetPos, this.prevChutePos);
    const dist = disp.length();
    if (dist > 1e-4) {
      const rollAxis = this.tmpVecC.crossVectors(WORLD_UP, disp).normalize();
      if (rollAxis.lengthSq() > 0.01) {
        const rollAngle = dist / BALL_RADIUS;
        this.tmpQuatA.setFromAxisAngle(rollAxis, rollAngle);
        this.heroBallMesh.quaternion.premultiply(this.tmpQuatA);
      }
    }

    this.heroGroup.position.copy(targetPos);
    this.prevChutePos.copy(targetPos);
  }

  private animateHeroRevealGlide(u: number): void {
    if (!this.cageRig || !this.heroGroup || !this.heroBallMesh) return;

    const chuteExit = this.cageRig.chuteCurve.getPoint(1, this.tmpVecA);
    const moveK = easeOutBack(u);
    this.heroGroup.position.lerpVectors(chuteExit, this.cageRig.revealPos, moveK);

    const scaleK = easeOutCubic(u);
    const targetScale = 1.0 + (2.38 - 1.0) * scaleK;
    this.heroGroup.scale.setScalar(targetScale);

    // Framerate-independent alignment of front medallion (+Z) toward viewer
    this.heroBallMesh.quaternion.slerpQuaternions(
      this.revealStartQuat,
      IDENTITY_QUAT,
      easeOutCubic(u)
    );

    // Bloom golden halo glow & spotlight
    const glow = easeOutCubic(u);
    this.setHeroGlow(glow, glow * 2.8);
    if (this.heroHaloRing) {
      this.heroHaloRing.rotation.z = this.elapsedTime * 0.9;
      this.heroHaloRing.scale.setScalar(0.7 + glow * 0.38);
    }
  }

  private updateHeroPresentation(dt: number): void {
    if (!this.heroGroup || !this.heroBallMesh || !this.cageRig) return;
    if (this.drawActive && this.heroMode !== 'fading_out') return;

    this.heroTimer += dt;

    if (this.heroMode === 'fading_out') {
      const k = Math.min(1, this.heroTimer / 0.24);
      const s = this.heroStartScale * (1 - easeInOutCubic(k));
      this.heroGroup.scale.setScalar(Math.max(0.001, s));
      this.setHeroGlow(Math.max(0, 0.2 * (1 - k)), 0);
      if (k >= 1) {
        this.heroGroup.visible = false;
        this.heroMode = 'hidden';
      }
      return;
    }

    if (this.heroMode === 'spotlight') {
      // Celebratory damped wobble & floating hover in the foreground spotlight
      const wobbleDecay = Math.exp(-this.heroTimer * 2.1);
      const rotY = Math.sin(this.heroTimer * 6.5) * 0.22 * wobbleDecay + Math.sin(this.heroTimer * 1.1) * 0.08;
      const rotX = Math.cos(this.heroTimer * 5.2) * 0.10 * wobbleDecay + Math.cos(this.heroTimer * 0.9) * 0.04;
      const bobY = Math.sin(this.heroTimer * 2.4) * 0.04;

      this.heroGroup.position.set(
        this.cageRig.revealPos.x,
        this.cageRig.revealPos.y + bobY,
        this.cageRig.revealPos.z
      );
      this.heroBallMesh.rotation.set(rotX, rotY, 0);

      if (this.heroHaloRing) {
        this.heroHaloRing.rotation.z = this.elapsedTime * 0.75;
        const pulse = 1.06 + Math.sin(this.elapsedTime * 4.0) * 0.04;
        this.heroHaloRing.scale.setScalar(pulse);
      }
      this.setHeroGlow(0.92 + Math.sin(this.elapsedTime * 4.5) * 0.08, 2.6);

      // After 2.1s of hero celebration, gracefully glide down to the idle foreground tray
      if (this.heroTimer >= 2.1) {
        this.heroStartPos.copy(this.heroGroup.position);
        this.heroStartScale = this.heroGroup.scale.x;
        this.heroMode = 'settling';
        this.heroTimer = 0;
      }
      return;
    }

    if (this.heroMode === 'settling') {
      const k = Math.min(1, this.heroTimer / 0.72);
      const e = easeInOutCubic(k);
      this.heroGroup.position.lerpVectors(this.heroStartPos, this.cageRig.restPos, e);
      this.heroGroup.scale.setScalar(this.heroStartScale + (1.78 - this.heroStartScale) * e);
      this.heroBallMesh.rotation.set(
        Math.cos(this.elapsedTime * 0.7) * 0.05,
        Math.sin(this.elapsedTime * 0.85) * 0.12,
        0
      );
      this.setHeroGlow(0.92 * (1 - e) + 0.18 * e, 2.6 * (1 - e) + 0.35 * e);
      if (this.heroHaloRing) {
        this.heroHaloRing.rotation.z = this.elapsedTime * 0.5;
      }
      if (k >= 1) {
        this.heroMode = 'tray';
        this.heroTimer = 0;
      }
      return;
    }

    if (this.heroMode === 'tray') {
      // Gentle idle hover & subtle sheen shimmer facing the viewer so number stays crisp
      const hoverY = Math.sin(this.elapsedTime * 1.65) * 0.032;
      this.heroGroup.position.set(
        this.cageRig.restPos.x,
        this.cageRig.restPos.y + hoverY,
        this.cageRig.restPos.z
      );
      this.heroBallMesh.rotation.set(
        Math.cos(this.elapsedTime * 0.55) * 0.055,
        Math.sin(this.elapsedTime * 0.72) * 0.14,
        0
      );
      if (this.heroHaloRing) {
        this.heroHaloRing.rotation.z = this.elapsedTime * 0.35;
        this.heroHaloRing.scale.setScalar(1.0);
      }
    }
  }

  private reportSpinAudio(nowMs: number): void {
    if (!this.onSpinIntensity) return;

    const elapsedSince = nowMs - this.lastAudioReportTime;
    const isSpinningNow = this.currentSpinIntensity > 0.01;

    if (isSpinningNow && elapsedSince >= 50) {
      this.lastAudioReportTime = nowMs;
      this.lastReportedNonZeroSpin = true;
      const impact = this.peakImpactSinceReport > 0.08 ? this.peakImpactSinceReport : undefined;
      this.peakImpactSinceReport = 0;
      this.onSpinIntensity(this.currentSpinIntensity, impact);
    } else if (!isSpinningNow && this.lastReportedNonZeroSpin) {
      this.lastAudioReportTime = nowMs;
      this.lastReportedNonZeroSpin = false;
      this.peakImpactSinceReport = 0;
      this.onSpinIntensity(0, undefined);
    } else if (!isSpinningNow && this.peakImpactSinceReport > 0.35 && elapsedSince >= 90) {
      // Catch settling clacks right after cage stops or on reset drop
      this.lastAudioReportTime = nowMs;
      const impact = this.peakImpactSinceReport;
      this.peakImpactSinceReport = 0;
      this.onSpinIntensity(0, impact * 0.65);
    }
  }

  // =========================================================================
  // CLEANUP & DISPOSAL (StrictMode-Safe)
  // =========================================================================

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    this.container.removeEventListener('pointermove', this.boundPointerMove);
    this.container.removeEventListener('pointerleave', this.boundPointerLeave);
    document.removeEventListener('visibilitychange', this.boundVisibilityChange);

    // Silence any looping spin rattle sound on unmount
    if (this.lastReportedNonZeroSpin) {
      this.lastReportedNonZeroSpin = false;
      this.onSpinIntensity?.(0, undefined);
    }

    // Dispose dynamic ball meshes & materials
    for (const entity of this.balls.values()) {
      this.scene?.remove(entity.mesh);
      entity.material.dispose();
    }
    this.balls.clear();

    // Dispose hero presentation assets
    this.heroBallMaterial?.dispose();
    if (this.heroHaloRing) {
      this.heroHaloRing.geometry.dispose();
    }
    this.heroHaloRingMat?.dispose();
    this.heroGlowMat?.dispose();
    this.heroGlowTex?.dispose();

    // Dispose shadow floor
    if (this.shadowPlane) {
      this.shadowPlane.geometry.dispose();
      (this.shadowPlane.material as THREE.Material).dispose();
    }

    // Dispose shared ball geometry & cage rig
    this.sharedBallGeometry?.dispose();
    this.cageRig?.dispose();
    this.envRenderTarget?.dispose();

    // Free Rapier WASM world memory cleanly
    if (this.world) {
      this.world.free();
      this.world = null;
    }
    this.paddleBodyA = null;
    this.paddleBodyB = null;
    this.paddleCollidersA = [];
    this.paddleCollidersB = [];

    // Dispose WebGL renderer, shadow map, and detach canvas
    this.keyLight?.shadow.map?.dispose();
    this.keyLight = null;
    if (this.renderer) {
      const domEl = this.renderer.domElement;
      domEl.removeEventListener('webglcontextlost', this.boundContextLost);
      domEl.removeEventListener('webglcontextrestored', this.boundContextRestored);
      this.renderer.forceContextLoss();
      this.renderer.dispose();
      if (domEl.parentNode === this.container) {
        this.container.removeChild(domEl);
      }
      this.renderer = null;
    }

    this.scene = null;
    this.camera = null;
  }
}
