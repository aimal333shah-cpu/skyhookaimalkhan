import { SoundEngine } from './audio';
import { LEVELS } from './levels';
import {
  SUBSTEP_DT,
  applyImpulseToRagdoll,
  createInitialRope,
  createRagdoll,
  getRagdollCenter,
  selectBestAnchor,
  stepPhysics,
} from './physics';
import { renderFrame, type CameraState } from './renderer';
import { computeMedal, loadMuted, loadSaveData, saveLevelResult, saveMuted } from './storage';
import {
  NodeIdx,
  type AnchorState,
  type BumperState,
  type CheckpointState,
  type GamePhase,
  type HazardState,
  type HudSnapshot,
  type InputState,
  type LevelDef,
  type Particle,
  type Ragdoll,
  type RopeState,
  type SaveData,
  type StarState,
  type TrailPoint,
} from './types';

function instantiateAnchors(level: LevelDef): AnchorState[] {
  return level.anchors.map((a) => ({
    id: a.id,
    baseX: a.x,
    baseY: a.y,
    x: a.x,
    y: a.y,
    vx: 0,
    vy: 0,
    range: a.range ?? 390,
    kind: a.kind ?? 'standard',
    moveDx: a.moveDx ?? 0,
    moveDy: a.moveDy ?? 0,
    moveSpeed: a.moveSpeed ?? 1.5,
    movePhase: a.movePhase ?? 0,
    breakTime: a.breakTime ?? 1.8,
    attachedTimer: 0,
    broken: false,
    respawnTimer: 0,
    pulse: 0,
  }));
}

function instantiateBumpers(level: LevelDef): BumperState[] {
  return (level.bumpers ?? []).map((b) => ({
    ...b,
    power: b.power ?? 880,
    hitFlash: 0,
  }));
}

function instantiateHazards(level: LevelDef): HazardState[] {
  return (level.hazards ?? []).map((h) => ({
    id: h.id,
    baseX: h.x,
    baseY: h.y,
    x: h.x,
    y: h.y,
    r: h.r,
    angle: 0,
    spinSpeed: h.spinSpeed ?? 2.8,
    moveDx: h.moveDx ?? 0,
    moveDy: h.moveDy ?? 0,
    moveSpeed: h.moveSpeed ?? 1.8,
    movePhase: h.movePhase ?? 0,
  }));
}

function instantiateCheckpoints(level: LevelDef): CheckpointState[] {
  return (level.checkpoints ?? []).map((c) => ({
    ...c,
    activated: false,
    waveAnim: 0,
  }));
}

function instantiateStars(level: LevelDef): StarState[] {
  return level.stars.map((s) => ({
    ...s,
    collected: false,
    collectAnim: 0,
  }));
}

export class SkyhookEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHud: (snapshot: HudSnapshot) => void;
  private sound: SoundEngine;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private accumulator = 0;
  private simTime = 0;
  private hudEmitTimer = 0;

  private width = 1280;
  private height = 720;
  private dpr = 1;

  private phase: GamePhase = 'TITLE';
  private levelIndex = 0;
  private level: LevelDef = LEVELS[0];
  private saveData: SaveData = {};

  private ragdoll: Ragdoll;
  private rope: RopeState;
  private anchors: AnchorState[] = [];
  private bumpers: BumperState[] = [];
  private hazards: HazardState[] = [];
  private checkpoints: CheckpointState[] = [];
  private stars: StarState[] = [];
  private targetAnchor: AnchorState | null = null;
  private particles: Particle[] = [];
  private trail: TrailPoint[] = [];

  private activeSpawnX = 0;
  private activeSpawnY = 0;
  private checkpointReached = false;

  private elapsedTime = 0;
  private runStarted = false;
  private isNewBest = false;
  private failReason: 'fall' | 'hazard' | null = null;
  private failRespawnTimer = 0;
  private slowMoTimer = 0;
  private shakeMag = 0;
  private lastReleaseTime = -10;
  private lastAnchorId: string | null = null;

  private camera: CameraState = {
    x: 420,
    y: 260,
    zoom: 1,
    shakeX: 0,
    shakeY: 0,
  };

  private input: InputState = {
    grappleHeld: false,
    grappleJustPressed: false,
    grappleJustReleased: false,
    left: false,
    right: false,
    up: false,
    down: false,
    pointerScreenX: 0,
    pointerScreenY: 0,
    pointerWorldX: 0,
    pointerWorldY: 0,
    pointerActive: false,
    touchLeft: false,
    touchRight: false,
  };

  private resizeObserver: ResizeObserver;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: () => void;
  private boundBlur: () => void;

  constructor(canvas: HTMLCanvasElement, onHud: (snapshot: HudSnapshot) => void) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.onHud = onHud;
    this.sound = new SoundEngine(loadMuted());
    this.saveData = loadSaveData();

    this.ragdoll = createRagdoll(LEVELS[0].spawnX, LEVELS[0].spawnY);
    this.rope = createInitialRope();

    this.loadLevel(0, 'TITLE');

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.canvas);
    this.handleResize();

    this.boundKeyDown = (e) => this.handleKeyDown(e);
    this.boundKeyUp = (e) => this.handleKeyUp(e);
    this.boundPointerDown = (e) => this.handlePointerDown(e);
    this.boundPointerMove = (e) => this.handlePointerMove(e);
    this.boundPointerUp = () => this.handlePointerUp();
    this.boundBlur = () => this.clearInputHolds();

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    this.canvas.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerUp);
  }

  start(): void {
    this.lastFrameMs = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastFrameMs) / 1000;
      this.lastFrameMs = now;
      const clampedDt = Math.min(0.05, Math.max(0, rawDt));
      this.update(clampedDt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
    this.emitHud();
  }

  destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerUp);
  }

  // Public UI actions
  selectLevel(index: number, startImmediately = false): void {
    const safeIdx = Math.max(0, Math.min(LEVELS.length - 1, index));
    this.sound.unlock();
    this.loadLevel(safeIdx, startImmediately ? 'PLAYING' : this.phase);
    this.emitHud();
  }

  startGame(index?: number): void {
    this.sound.unlock();
    this.loadLevel(index ?? this.levelIndex, 'PLAYING');
    this.emitHud();
  }

  restartLevel(keepCheckpoint = false): void {
    this.sound.unlock();
    if (!keepCheckpoint) {
      this.loadLevel(this.levelIndex, 'PLAYING');
    } else {
      this.respawnAtCheckpoint();
    }
    this.emitHud();
  }

  nextLevel(): void {
    this.sound.unlock();
    const nextIdx = (this.levelIndex + 1) % LEVELS.length;
    this.loadLevel(nextIdx, 'PLAYING');
    this.emitHud();
  }

  togglePause(): void {
    if (this.phase === 'PLAYING') {
      this.phase = 'PAUSED';
      this.clearInputHolds();
    } else if (this.phase === 'PAUSED') {
      this.phase = 'PLAYING';
      this.lastFrameMs = performance.now();
    }
    this.emitHud();
  }

  returnToTitle(): void {
    this.clearInputHolds();
    this.loadLevel(this.levelIndex, 'TITLE');
    this.emitHud();
  }

  toggleMute(): void {
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    saveMuted(next);
    this.emitHud();
  }

  setTouchMove(dir: 'left' | 'right', active: boolean): void {
    if (dir === 'left') this.input.touchLeft = active;
    else this.input.touchRight = active;
  }

  private handleResize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(320, rect.width || window.innerWidth);
    this.height = Math.max(320, rect.height || window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private loadLevel(index: number, phase: GamePhase): void {
    this.levelIndex = index;
    this.level = LEVELS[index];
    this.phase = phase;

    this.anchors = instantiateAnchors(this.level);
    this.bumpers = instantiateBumpers(this.level);
    this.hazards = instantiateHazards(this.level);
    this.checkpoints = instantiateCheckpoints(this.level);
    this.stars = instantiateStars(this.level);
    this.particles = [];
    this.trail = [];

    this.activeSpawnX = this.level.spawnX;
    this.activeSpawnY = this.level.spawnY;
    this.checkpointReached = false;

    this.elapsedTime = 0;
    this.runStarted = false;
    this.isNewBest = false;
    this.failReason = null;
    this.failRespawnTimer = 0;
    this.slowMoTimer = 0;
    this.shakeMag = 0;
    this.accumulator = 0;
    this.lastAnchorId = null;

    this.clearInputHolds();

    if (phase === 'TITLE') {
      // Live animated showcase: climber gently swinging on the first brass anchor!
      const heroAnchor = this.anchors[0];
      this.ragdoll = createRagdoll(heroAnchor.x - 115, heroAnchor.y + 185);
      this.rope = createInitialRope();
      this.rope.active = true;
      this.rope.anchorId = heroAnchor.id;
      this.rope.anchorX = heroAnchor.x;
      this.rope.anchorY = heroAnchor.y;
      this.rope.length = 175;
      this.rope.shootProgress = 1;
      applyImpulseToRagdoll(this.ragdoll, 260, -40);

      this.camera.x = heroAnchor.x + 120;
      this.camera.y = heroAnchor.y + 145;
      this.camera.zoom = this.computeBaseZoom() * 1.04;
    } else {
      this.ragdoll = createRagdoll(this.activeSpawnX, this.activeSpawnY);
      this.rope = createInitialRope();
      this.camera.x = this.activeSpawnX + 210;
      this.camera.y = this.activeSpawnY - 95;
      this.camera.zoom = this.computeBaseZoom();
    }
  }

  private respawnAtCheckpoint(): void {
    this.phase = 'PLAYING';
    this.failReason = null;
    this.failRespawnTimer = 0;
    this.slowMoTimer = 0;
    this.shakeMag = 0;
    this.trail = [];
    this.lastAnchorId = null;
    this.clearInputHolds();

    // Reset broken timed anchors so checkpoint retries are always fair
    for (const a of this.anchors) {
      a.broken = false;
      a.attachedTimer = 0;
      a.respawnTimer = 0;
    }

    this.ragdoll = createRagdoll(this.activeSpawnX, this.activeSpawnY);
    this.rope = createInitialRope();
    this.spawnRing(this.activeSpawnX, this.activeSpawnY - 40, '#FFFFFF', 26);
    this.camera.x = this.activeSpawnX + 180;
    this.camera.y = this.activeSpawnY - 90;
  }

  private computeBaseZoom(): number {
    // Keep roughly the same comfortable vertical & forward view across desktop and mobile
    const scale = Math.min(this.width / 1200, this.height / 720);
    return Math.max(0.62, Math.min(1.12, scale * 0.96));
  }

  private clearInputHolds(): void {
    this.input.grappleHeld = false;
    this.input.grappleJustPressed = false;
    this.input.grappleJustReleased = false;
    this.input.left = false;
    this.input.right = false;
    this.input.up = false;
    this.input.down = false;
    this.input.touchLeft = false;
    this.input.touchRight = false;
  }

  private updatePointerWorld(): void {
    this.input.pointerWorldX =
      (this.input.pointerScreenX - this.width * 0.5) / this.camera.zoom + this.camera.x;
    this.input.pointerWorldY =
      (this.input.pointerScreenY - this.height * 0.5) / this.camera.zoom + this.camera.y;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.repeat) return;
    const code = e.code;

    if (code === 'Space') {
      e.preventDefault();
      this.sound.unlock();
      if (this.phase === 'TITLE') {
        this.startGame();
        return;
      }
      if (this.phase === 'LEVEL_COMPLETE') {
        this.nextLevel();
        return;
      }
      if (this.phase === 'FAILED') {
        this.respawnAtCheckpoint();
        return;
      }
      if (this.phase === 'PLAYING') {
        this.input.pointerActive = false;
        this.input.grappleHeld = true;
        this.input.grappleJustPressed = true;
      }
    } else if (code === 'ArrowLeft' || code === 'KeyA') {
      this.input.left = true;
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      this.input.right = true;
    } else if (code === 'ArrowUp' || code === 'KeyW') {
      this.input.up = true;
    } else if (code === 'ArrowDown' || code === 'KeyS') {
      this.input.down = true;
    } else if (code === 'KeyR') {
      if (this.phase === 'PLAYING' || this.phase === 'FAILED' || this.phase === 'LEVEL_COMPLETE') {
        this.restartLevel(false);
      }
    } else if (code === 'KeyP' || code === 'Escape') {
      if (this.phase === 'PLAYING' || this.phase === 'PAUSED') {
        this.togglePause();
      }
    } else if (code === 'KeyM') {
      this.toggleMute();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    const code = e.code;
    if (code === 'Space') {
      this.input.grappleHeld = false;
      this.input.grappleJustReleased = true;
    } else if (code === 'ArrowLeft' || code === 'KeyA') {
      this.input.left = false;
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      this.input.right = false;
    } else if (code === 'ArrowUp' || code === 'KeyW') {
      this.input.up = false;
    } else if (code === 'ArrowDown' || code === 'KeyS') {
      this.input.down = false;
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.sound.unlock();
    const rect = this.canvas.getBoundingClientRect();
    this.input.pointerScreenX = e.clientX - rect.left;
    this.input.pointerScreenY = e.clientY - rect.top;
    this.input.pointerActive = e.pointerType === 'mouse';
    this.updatePointerWorld();

    if (this.phase === 'PLAYING') {
      this.input.grappleHeld = true;
      this.input.grappleJustPressed = true;
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.input.pointerScreenX = e.clientX - rect.left;
    this.input.pointerScreenY = e.clientY - rect.top;
    if (e.pointerType === 'mouse') {
      this.input.pointerActive = true;
    }
    this.updatePointerWorld();
  }

  private handlePointerUp(): void {
    if (this.input.grappleHeld) {
      this.input.grappleHeld = false;
      this.input.grappleJustReleased = true;
    }
  }

  private tryAttachGrapple(): void {
    if (this.rope.active || this.ragdoll.dead) return;
    const candidate = this.targetAnchor;
    if (!candidate || candidate.broken) return;

    // Brief cooldown prevents instantly re-latching the exact same ring on release
    if (
      this.lastAnchorId === candidate.id &&
      this.simTime - this.lastReleaseTime < 0.12
    ) {
      return;
    }

    const chest = this.ragdoll.nodes[NodeIdx.Chest];
    const handL = this.ragdoll.nodes[NodeIdx.HandL];
    const handR = this.ragdoll.nodes[NodeIdx.HandR];
    const useRight =
      Math.hypot(handR.x - candidate.x, handR.y - candidate.y) <=
      Math.hypot(handL.x - candidate.x, handL.y - candidate.y);
    const chosenHand = useRight ? handR : handL;

    this.rope.active = true;
    this.rope.anchorId = candidate.id;
    this.rope.anchorX = candidate.x;
    this.rope.anchorY = candidate.y;
    this.rope.handIdx = useRight ? NodeIdx.HandR : NodeIdx.HandL;

    const currentDist = Math.hypot(chosenHand.x - candidate.x, chosenHand.y - candidate.y);
    this.rope.length = Math.max(this.rope.minLength, Math.min(candidate.range, currentDist * 0.94));
    this.rope.maxLength = candidate.range;
    this.rope.shootProgress = 0.25;
    this.rope.tension = 0.15;

    candidate.pulse = 1;
    this.lastAnchorId = candidate.id;
    this.runStarted = true;

    // Small forward launch nudge if taking off from standing still on the launch deck
    if (this.ragdoll.grounded && Math.abs(chest.x - this.activeSpawnX) < 120) {
      applyImpulseToRagdoll(this.ragdoll, 145, -240);
    }

    this.sound.playGrappleLatch();
    this.spawnSparks(candidate.x, candidate.y, '#FFE599', 8);
    this.spawnRing(candidate.x, candidate.y, '#FFE599', 18);
  }

  private releaseGrapple(): void {
    if (!this.rope.active) return;
    this.rope.active = false;
    this.rope.anchorId = null;
    this.rope.tension = 0;
    this.lastReleaseTime = this.simTime;

    // Gentle crisp release boost along current flight vector so chaining swings feels electric
    const center = getRagdollCenter(this.ragdoll);
    if (center.vx > 140 && center.vy < 180) {
      applyImpulseToRagdoll(this.ragdoll, 85, -95);
    }

    this.sound.playRelease();
  }

  private spawnSparks(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 90 + Math.random() * 240;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 3 + Math.random() * 3,
        life: 0.25 + Math.random() * 0.22,
        maxLife: 0.45,
        color,
        gravity: 420,
        shape: 'spark',
        angle: ang,
        spin: 0,
      });
    }
  }

  private spawnDust(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * (0.1 + Math.random() * 0.8);
      const spd = 40 + Math.random() * 110;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 20,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 3.5 + Math.random() * 4.5,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        color: 'rgba(241, 236, 224, 0.85)',
        gravity: 80,
        shape: 'circle',
        angle: 0,
        spin: 0,
      });
    }
  }

  private spawnRing(x: number, y: number, color: string, size: number): void {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size,
      life: 0.28,
      maxLife: 0.28,
      color,
      gravity: 0,
      shape: 'ring',
      angle: 0,
      spin: 0,
    });
  }

  private spawnConfetti(x: number, y: number): void {
    const colors = ['#E04A32', '#F2B84B', '#16A34A', '#FFFFFF', '#3B82F6'];
    for (let i = 0; i < 42; i++) {
      const ang = -Math.PI * (0.15 + Math.random() * 0.7);
      const spd = 180 + Math.random() * 380;
      this.particles.push({
        x,
        y: y - 40,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 5 + Math.random() * 4,
        life: 1.5 + Math.random() * 1.1,
        maxLife: 2.5,
        color: colors[i % colors.length],
        gravity: 340,
        shape: 'confetti',
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 14,
      });
    }
  }

  private update(rawDt: number): void {
    if (this.phase === 'PAUSED') return;

    // Celebratory finish slow-motion effect
    let timeScale = 1;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= rawDt;
      timeScale = 0.34;
    }

    const dt = rawDt * timeScale;
    this.simTime += dt;

    // Update target anchor before handling press/hold
    this.updatePointerWorld();
    this.targetAnchor = selectBestAnchor(this.ragdoll, this.anchors, this.input);

    // Handle grapple input (with hold-to-auto-catch buffering in PLAY mode!)
    if (this.phase === 'PLAYING') {
      if (this.input.grappleJustPressed) {
        this.tryAttachGrapple();
        this.input.grappleJustPressed = false;
      } else if (this.input.grappleHeld && !this.rope.active && this.targetAnchor) {
        // Seamless catch when holding while flying into the next ring's range
        this.tryAttachGrapple();
      }
      if (this.input.grappleJustReleased) {
        this.releaseGrapple();
        this.input.grappleJustReleased = false;
      }
    } else if (this.phase === 'TITLE') {
      // Gentle breeze push so title climber swings smoothly forever
      if (Math.sin(this.simTime * 1.15) > 0.96) {
        applyImpulseToRagdoll(this.ragdoll, 10, -4);
      }
    }

    // Fixed-timestep physics accumulator
    this.accumulator += dt;
    let substeps = 0;
    while (this.accumulator >= SUBSTEP_DT && substeps < 8) {
      const dummyInput: InputState =
        this.phase === 'PLAYING'
          ? this.input
          : {
              ...this.input,
              left: false,
              right: false,
              up: false,
              down: false,
              touchLeft: false,
              touchRight: false,
            };

      stepPhysics(
        this.ragdoll,
        this.rope,
        this.anchors,
        this.level.platforms,
        this.bumpers,
        this.hazards,
        this.level.windZones ?? [],
        dummyInput,
        this.simTime,
        SUBSTEP_DT,
        this.phase === 'TITLE' ? 0.65 : 1,
        {
          onBumperHit: (b) => {
            this.sound.playBumper();
            this.shakeMag = Math.max(this.shakeMag, 6.5);
            this.spawnSparks(b.x, b.y - b.r * 0.5, '#86EFAC', 10);
            this.spawnRing(b.x, b.y, '#4ADE80', b.r + 12);
          },
          onHazardHit: (h) => {
            if (this.phase !== 'PLAYING') return;
            this.sound.playFail();
            this.shakeMag = 11;
            this.spawnSparks(h.x, h.y, '#F87171', 16);
            this.phase = 'FAILED';
            this.failReason = 'hazard';
            this.failRespawnTimer = 1.0;
            this.emitHud();
          },
          onRopeSnapTight: (tension) => {
            if (this.phase !== 'PLAYING') return;
            this.sound.playRopeCreak(tension);
            this.shakeMag = Math.max(this.shakeMag, 2.8 * tension);
            this.spawnSparks(this.rope.anchorX, this.rope.anchorY, '#FDE68A', 4);
          },
          onAnchorBreak: (a) => {
            this.sound.playAnchorBreak();
            this.shakeMag = Math.max(this.shakeMag, 5);
            this.spawnSparks(a.x, a.y, '#FCD34D', 12);
          },
          onPlatformLand: (x, y, impact) => {
            if (this.phase !== 'PLAYING') return;
            this.sound.playLand(impact);
            this.spawnDust(x, y, Math.min(8, Math.floor(impact / 90)));
          },
        }
      );

      this.accumulator -= SUBSTEP_DT;
      substeps++;
    }

    // Gameplay rules & timers
    if (this.phase === 'PLAYING') {
      if (this.runStarted) {
        this.elapsedTime += dt;
      } else if (
        this.input.left ||
        this.input.right ||
        this.input.touchLeft ||
        this.input.touchRight
      ) {
        this.runStarted = true;
      }

      const center = getRagdollCenter(this.ragdoll);

      // Collect stars
      for (let i = 0; i < this.stars.length; i++) {
        const s = this.stars[i];
        if (!s.collected && Math.hypot(center.x - s.x, center.y - s.y) < 48) {
          s.collected = true;
          s.collectAnim = 1;
          const count = this.stars.filter((st) => st.collected).length;
          this.sound.playStar(count - 1);
          this.spawnSparks(s.x, s.y, '#FDE68A', 12);
          this.spawnRing(s.x, s.y, '#F2B84B', 22);
          this.emitHud();
        }
      }

      // Checkpoints
      for (const cp of this.checkpoints) {
        if (!cp.activated && center.x >= cp.x - 24 && Math.abs(center.y - (cp.y - 45)) < 180) {
          cp.activated = true;
          this.activeSpawnX = cp.x;
          this.activeSpawnY = cp.y;
          this.checkpointReached = true;
          this.sound.playCheckpoint();
          this.spawnRing(cp.x, cp.y - 48, '#4ADE80', 26);
          this.spawnSparks(cp.x, cp.y - 52, '#86EFAC', 10);
          this.emitHud();
        }
      }

      // Finish line detection (generous vertical beam over the finish flag & podium)
      if (
        center.x >= this.level.finishX - 24 &&
        center.y <= this.level.finishY + 24 &&
        center.y >= this.level.finishY - 340
      ) {
        this.phase = 'LEVEL_COMPLETE';
        this.slowMoTimer = 0.72;
        this.releaseGrapple();
        const starsEarned = this.stars.filter((s) => s.collected).length;
        const result = saveLevelResult(this.level.id, this.elapsedTime, starsEarned);
        this.saveData = result.saveData;
        this.isNewBest = result.isNewBest;
        this.sound.playVictory();
        this.spawnConfetti(this.level.finishX, this.level.finishY - 90);
        this.emitHud();
      }

      // Fall out of canyon
      if (center.y > this.level.killY) {
        this.phase = 'FAILED';
        this.failReason = 'fall';
        this.failRespawnTimer = 0.55;
        this.rope.active = false;
        this.sound.playFail();
        this.emitHud();
      }
    } else if (this.phase === 'FAILED') {
      this.failRespawnTimer -= rawDt;
      if (this.failRespawnTimer <= 0) {
        this.respawnAtCheckpoint();
        this.emitHud();
      }
    }

    // Animate collected stars
    for (const s of this.stars) {
      if (s.collected && s.collectAnim > 0) {
        s.collectAnim = Math.max(0, s.collectAnim - rawDt * 2.8);
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= rawDt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * rawDt;
      p.x += p.vx * rawDt;
      p.y += p.vy * rawDt;
      p.angle += p.spin * rawDt;
    }

    // Update flowing motion trail behind scarf tip
    const tip = this.ragdoll.scarf[this.ragdoll.scarf.length - 1];
    this.trail.push({
      x: tip.x,
      y: tip.y,
      life: 1,
      speed: this.ragdoll.lastSpeed,
    });
    if (this.trail.length > 26) {
      this.trail.shift();
    }
    for (const t of this.trail) {
      t.life = Math.max(0, t.life - rawDt * 2.8);
    }

    // Smooth dynamic look-ahead camera with speed zoom-out
    const center = getRagdollCenter(this.ragdoll);
    if (this.phase === 'TITLE') {
      const anchor = this.anchors[0];
      const targetX = anchor.x + 125 + Math.sin(this.simTime * 0.4) * 18;
      const targetY = anchor.y + 145;
      this.camera.x += (targetX - this.camera.x) * Math.min(1, rawDt * 3.5);
      this.camera.y += (targetY - this.camera.y) * Math.min(1, rawDt * 3.5);
      this.camera.zoom += (this.computeBaseZoom() * 1.04 - this.camera.zoom) * Math.min(1, rawDt * 4);
    } else {
      const lookAheadX = Math.max(85, Math.min(290, 110 + center.vx * 0.28));
      const lookAheadY = Math.max(-90, Math.min(70, -45 + center.vy * 0.08));
      const targetX = center.x + lookAheadX;
      const targetY = Math.min(this.level.killY - 260, center.y + lookAheadY);
      const speedRatio = Math.min(1, this.ragdoll.lastSpeed / 1050);
      const targetZoom = this.computeBaseZoom() * (1 - speedRatio * 0.16);

      const smooth = Math.min(1, rawDt * 6.2);
      this.camera.x += (targetX - this.camera.x) * smooth;
      this.camera.y += (targetY - this.camera.y) * smooth;
      this.camera.zoom += (targetZoom - this.camera.zoom) * Math.min(1, rawDt * 3.2);
    }

    // Screen shake decay
    if (this.shakeMag > 0.1) {
      this.camera.shakeX = (Math.random() * 2 - 1) * this.shakeMag;
      this.camera.shakeY = (Math.random() * 2 - 1) * this.shakeMag;
      this.shakeMag *= Math.pow(0.015, rawDt);
    } else {
      this.camera.shakeX = 0;
      this.camera.shakeY = 0;
      this.shakeMag = 0;
    }

    // Emit HUD updates at ~15Hz during play
    this.hudEmitTimer += rawDt;
    if (this.hudEmitTimer >= 0.065) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private render(): void {
    renderFrame(this.ctx, {
      width: this.width,
      height: this.height,
      time: this.simTime,
      level: this.level,
      camera: this.camera,
      ragdoll: this.ragdoll,
      rope: this.rope,
      anchors: this.anchors,
      targetAnchor: this.targetAnchor,
      bumpers: this.bumpers,
      hazards: this.hazards,
      windZones: this.level.windZones ?? [],
      checkpoints: this.checkpoints,
      stars: this.stars,
      particles: this.particles,
      trail: this.trail,
      showAimHint: this.phase === 'PLAYING',
    });
  }

  private emitHud(): void {
    const center = getRagdollCenter(this.ragdoll);
    const span = Math.max(1, this.level.finishX - this.level.spawnX);
    const progress = Math.max(0, Math.min(1, (center.x - this.level.spawnX) / span));
    const starsCollected = this.stars.filter((s) => s.collected).length;
    const record = this.saveData[this.level.id];

    this.onHud({
      phase: this.phase,
      levelIndex: this.levelIndex,
      levelCount: LEVELS.length,
      levelName: this.level.name,
      levelSubtitle: this.level.subtitle,
      elapsedTime: this.elapsedTime,
      progress,
      starsCollected,
      totalStars: this.stars.length,
      speedKmh: Math.round(this.ragdoll.lastSpeed * 0.085),
      bestTime: record?.bestTime ?? null,
      isNewBest: this.isNewBest,
      medal:
        this.phase === 'LEVEL_COMPLETE'
          ? computeMedal(this.elapsedTime, this.level.goldTime, this.level.silverTime)
          : 'none',
      goldTime: this.level.goldTime,
      silverTime: this.level.silverTime,
      muted: this.sound.isMuted(),
      saveData: this.saveData,
      checkpointReached: this.checkpointReached,
      failReason: this.failReason,
      grappleActive: this.rope.active,
      hasTarget: this.targetAnchor !== null,
    });
  }
}
