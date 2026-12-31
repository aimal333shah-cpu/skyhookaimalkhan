export type GamePhase = 'TITLE' | 'PLAYING' | 'PAUSED' | 'LEVEL_COMPLETE' | 'FAILED';

export type AnchorKind = 'standard' | 'moving' | 'timed';

export interface AnchorDef {
  id: string;
  x: number;
  y: number;
  range?: number;
  kind?: AnchorKind;
  // Moving anchor rail offset from (x, y)
  moveDx?: number;
  moveDy?: number;
  moveSpeed?: number; // cycles per second (approx rad/s multiplier)
  movePhase?: number;
  // Timed anchor hold duration in seconds before snapping
  breakTime?: number;
}

export interface AnchorState {
  id: string;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  range: number;
  kind: AnchorKind;
  moveDx: number;
  moveDy: number;
  moveSpeed: number;
  movePhase: number;
  breakTime: number;
  attachedTimer: number;
  broken: boolean;
  respawnTimer: number;
  pulse: number; // visual bounce when latched
}

export interface PlatformDef {
  x: number;
  y: number;
  w: number;
  h: number;
  style?: 'stone' | 'launch' | 'finish';
  hasPines?: boolean;
}

export interface BumperDef {
  id: string;
  x: number;
  y: number;
  r: number;
  power?: number;
  dirX?: number; // optional directional bias (normalized automatically)
  dirY?: number;
}

export interface BumperState extends BumperDef {
  power: number;
  hitFlash: number; // 0..1 squash & ring animation
}

export interface HazardDef {
  id: string;
  x: number;
  y: number;
  r: number;
  spinSpeed?: number;
  moveDx?: number;
  moveDy?: number;
  moveSpeed?: number;
  movePhase?: number;
}

export interface HazardState {
  id: string;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  r: number;
  angle: number;
  spinSpeed: number;
  moveDx: number;
  moveDy: number;
  moveSpeed: number;
  movePhase: number;
}

export interface WindZoneDef {
  x: number;
  y: number;
  w: number;
  h: number;
  forceX: number;
  forceY: number;
}

export interface CheckpointDef {
  id: string;
  x: number;
  y: number;
}

export interface CheckpointState extends CheckpointDef {
  activated: boolean;
  waveAnim: number;
}

export interface StarDef {
  id: string;
  x: number;
  y: number;
}

export interface StarState extends StarDef {
  collected: boolean;
  collectAnim: number;
}

export interface SkyPalette {
  zenith: string;
  mid: string;
  horizon: string;
  sunColor: string;
  sunGlow: string;
  sunX: number; // normalized 0..1 screen X
  sunY: number; // normalized 0..1 screen Y
  cloudTint: string;
  cloudShadow: string;
  ridgeFar: string;
  ridgeMid: string;
  ridgeNear: string;
  mist: string;
  ambientLight: string;
}

export interface LevelDef {
  id: number;
  name: string;
  subtitle: string;
  spawnX: number;
  spawnY: number;
  finishX: number;
  finishY: number; // bottom Y of flagpole on top of finish platform
  killY: number;
  goldTime: number;
  silverTime: number;
  sky: SkyPalette;
  platforms: PlatformDef[];
  anchors: AnchorDef[];
  bumpers?: BumperDef[];
  hazards?: HazardDef[];
  windZones?: WindZoneDef[];
  checkpoints?: CheckpointDef[];
  stars: StarDef[];
}

export interface VerletNode {
  x: number;
  y: number;
  oldX: number;
  oldY: number;
  radius: number;
  invMass: number;
  pinned?: boolean;
}

export interface StickConstraint {
  a: number;
  b: number;
  length: number;
  stiffness: number;
}

export const enum NodeIdx {
  Head = 0,
  Chest = 1,
  Pelvis = 2,
  ElbowL = 3,
  HandL = 4,
  ElbowR = 5,
  HandR = 6,
  KneeL = 7,
  FootL = 8,
  KneeR = 9,
  FootR = 10,
}

export interface Ragdoll {
  nodes: VerletNode[];
  sticks: StickConstraint[];
  scarf: VerletNode[];
  facing: number; // 1 right, -1 left
  grounded: boolean;
  dead: boolean;
  stunTimer: number;
  blinkTimer: number;
  lastSpeed: number;
}

export interface RopeState {
  active: boolean;
  anchorId: string | null;
  anchorX: number;
  anchorY: number;
  length: number;
  minLength: number;
  maxLength: number;
  shootProgress: number; // 0..1 snappy visual zip-in
  tension: number; // 0..1 visual stress meter
  handIdx: NodeIdx.HandL | NodeIdx.HandR;
  creakCooldown: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
  shape: 'circle' | 'spark' | 'confetti' | 'ring';
  angle: number;
  spin: number;
}

export interface TrailPoint {
  x: number;
  y: number;
  life: number;
  speed: number;
}

export interface LevelRecord {
  completed: boolean;
  bestTime: number | null;
  bestStars: number;
}

export type SaveData = Record<number, LevelRecord>;

export interface HudSnapshot {
  phase: GamePhase;
  levelIndex: number;
  levelCount: number;
  levelName: string;
  levelSubtitle: string;
  elapsedTime: number;
  progress: number; // 0..1 from spawn to finish
  starsCollected: number;
  totalStars: number;
  speedKmh: number;
  bestTime: number | null;
  isNewBest: boolean;
  medal: 'gold' | 'silver' | 'bronze' | 'none';
  goldTime: number;
  silverTime: number;
  muted: boolean;
  saveData: SaveData;
  checkpointReached: boolean;
  failReason: 'fall' | 'hazard' | null;
  grappleActive: boolean;
  hasTarget: boolean;
}

export interface InputState {
  grappleHeld: boolean;
  grappleJustPressed: boolean;
  grappleJustReleased: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  pointerScreenX: number;
  pointerScreenY: number;
  pointerWorldX: number;
  pointerWorldY: number;
  pointerActive: boolean; // mouse moved recently for manual aim bias
  touchLeft: boolean;
  touchRight: boolean;
}
