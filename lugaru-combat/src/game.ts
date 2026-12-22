import * as THREE from 'three';
import { FixedLoop } from './core/loop';
import { Timescale } from './core/timescale';
import { ChaseCamera } from './render/camera';
import { createScene, type SceneBundle } from './render/scene';
import { DebugStats } from './render/debugStats';
import { FxParticles, HEAVY_LAND_MIN_FALL_MPS, WindParticles, PickupVisuals, BloodDecals } from './render/fx';
import { addBoulders, addBushes, addGrassTufts, type SwayField } from './render/scene';
import { SPECIES } from './data/species';
import { buildRig, type Rig } from './actors/skeleton';
import { ClipPlayer } from './actors/clips';
import { CharacterController } from './actors/controller';
import {
  FighterSim,
  type FighterSimWorld,
  type FighterState,
  type HitEvent,
} from './combat/stateMachine';
import { isSpecialMove } from './combat/bodymoves';
import { applyHit, applyLethalState, forwardXZ } from './combat/hitdetect';
import { ScoreLedger, type ScoreEventRecord } from './combat/scoring';
import { throwKnife } from './combat/weaponsLogic';
import {
  CONTEXT_CROUCH_PICKUP_MS,
  HITSTOP_MS,
  HITSTOP_KO_MS,
  KO_SLOWMO_SCALE,
  KO_SLOWMO_MS,
  MAX_RAGDOLLS,
  VIGNETTE_HP_FRACTION,
  LEG_CANNON_FOV_KICK_DEG,
  LEG_CANNON_FOV_RECOVER_MS,
  WORLD_RNG_SEED,
  PICKUP_REACH_M,
  RUN_STANCE_SPEED,
  THROWN_KNIFE_SPEED_MPS,
  COMBO_CHAIN_POINTS,
} from './data/tuning';
import { WEAPONS } from './data/weapons';
import { SCORE_EVENT_LOG_CAP } from './data/hud';
import { heightAt } from './world/terrain';
import { PhysicsWorld } from './world/physics';
import { WindSystem } from './world/wind';
import { InputManager, type InputFrame } from './core/input';
import { BushField, type SpawnPoint } from './world/bushes';
import { BOULDER_WALLS, nearestWall, type WallProbe } from './world/walls';
import { WeaponDrops, Projectiles, type WeaponDropClass } from './world/projectiles';
import { spawnPickups } from './world/pickups';
import { emitHearing, type HearingEvent } from './ai/perception';
import { Brain, type BrainSenses, type BrainWorld } from './ai/brain';
import { DIFFICULTY } from './ai/difficulty';
import { mulberry32 } from './core/rng';
import { spawnRagdoll, cullSettledRagdolls, type RagdollHandle } from './actors/ragdoll';

import type { Difficulty } from './types';
import { WAVES } from './data/waves';
import { MenuOverlay, type MenuCallbacks, type MenuShowConfig } from './ui/menu';
import { MenuModel } from './ui/menuModel';
import { ensureUIChrome } from './ui/dom';
import { Tutorial, type TutorialEvent } from './ui/tutorial';
import { ResultsOverlay, type ResultsCallbacks } from './ui/results';
import { DeathOverlay, type DeathCallbacks } from './ui/death';
import { PauseOverlay, type PauseCallbacks } from './ui/pause';
import { HudOverlay, writeHudData, type HudRawInput, type HudSnapshot } from './ui/hud';
import { PopupLayer, type PopupProjectFn, type PopupProjectOut } from './ui/popups';
import { SfxController } from './ui/sfx';
import { loadBests, saveBest, loadUiPrefs, saveUiPrefs, type UiPrefs } from './ui/persistence';

// ---------------------------------------------------------------------------
// MoveId → CLIPS key
// ---------------------------------------------------------------------------

const MOVE_CLIP: Record<string, string> = {
  punch: 'punchR',
  doublePunch: 'punchL',
  runningKick: 'kickFront',
  legSweep: 'sweep',
  bodyThrow: 'hurt',
  counterThrow: 'hurt',
  flip: 'hurt',
  tackle: 'hurt',
  stealthKill: 'punchR',
};

function moveClipKey(moveId: string): string {
  return MOVE_CLIP[moveId] ?? 'idle';
}

// ---------------------------------------------------------------------------
// EnemyActor — flexible actor type for arena waves + tutorial scripting
// ---------------------------------------------------------------------------

interface EnemyActor {
  sim: FighterSim;
  ctrl: CharacterController;
  rig: Rig;
  brain: Brain | null;
  /** Persistent nearest-wall probe swapped into world.wall for this actor. */
  wall: WallProbe;
  /** Last-step position for the rustle segment check. */
  prev: { x: number; z: number };
  /** KO transition consumed (slow-mo + ragdoll fired once). */
  koHandled: boolean;
  /** Scripted tutorial attacker: punch cycle timer/cadence (ms). */
  attackTimerMs: number;
  attackCycleMs: number;
  scripted: boolean;
}

function createEnemyActor(
  species: 'wolf' | 'rabbit',
  id: string,
  pos: { x: number; z: number },
  heading: number,
  makeBrain: ((sim: FighterSim) => Brain | null) | null,
  scene: THREE.Scene,
  opts?: { scripted?: boolean; attackCycleMs?: number },
): EnemyActor {
  const rig = buildRig(SPECIES[species]);
  scene.add(rig.root);
  const ctrl = new CharacterController(rig, SPECIES[species], new ClipPlayer(rig));
  const sim = new FighterSim(species, id, false);
  sim.state.pos.x = pos.x;
  sim.state.pos.z = pos.z;
  sim.state.pos.y = heightAt(pos.x, pos.z);
  sim.state.heading = heading;
  return {
    sim,
    ctrl,
    rig,
    brain: makeBrain ? makeBrain(sim) : null,
    wall: { proximityM: Infinity, awayX: 1, awayZ: 0 },
    prev: { x: pos.x, z: pos.z },
    koHandled: false,
    attackTimerMs: 0,
    attackCycleMs: opts?.attackCycleMs ?? 2500,
    scripted: opts?.scripted ?? false,
  };
}

function removeEnemyActor(scene: THREE.Scene, actor: EnemyActor): void {
  scene.remove(actor.rig.root);
  actor.rig.root.traverse((child) => {
    if (child instanceof THREE.Mesh) child.geometry.dispose();
  });
}

// ---------------------------------------------------------------------------
// Score popup pairing types
// ---------------------------------------------------------------------------

/** One drained score record paired with its world anchor [D5]. */
interface ScorePopupEvent {
  record: ScoreEventRecord;
  x: number;
  y: number;
  z: number;
}

// ---------------------------------------------------------------------------
// Game mode state machine
// ---------------------------------------------------------------------------

type GameMode = 'menu' | 'tutorial' | 'arena' | 'results' | 'paused' | 'dead';

/** Rise above the terrain for the tutorial marker ring. */
const MARKER_LIFT_M = 0.1;
/** Slow-mo ragdoll duration before the "You died" overlay (ms). */
const DEATH_SLOWMO_MS = 2000;
/** Banner duration between waves (ms). */
const WAVE_CLEAR_BANNER_MS = 3000;
/** Spawn ring radius for wave enemies (m). */
const WAVE_SPAWN_RADIUS_M = 10;
/** Distance the tutorial knife spawns in front of the player (m). */
const TUTORIAL_KNIFE_DIST_M = 3;

// ---------------------------------------------------------------------------
// Game
// ---------------------------------------------------------------------------

export class Game {
  private readonly canvas: HTMLCanvasElement;
  private readonly input: InputManager;
  private readonly sceneBundle: SceneBundle;
  private readonly camera3d: THREE.PerspectiveCamera;
  private readonly chaseCam: ChaseCamera;
  private readonly debug: DebugStats | null;

  private readonly fx: FxParticles;
  private readonly bloodDecals: BloodDecals;

  private readonly playerSim: FighterSim;
  private readonly playerRig: Rig;
  private readonly playerCtrl: CharacterController;
  /**
   * The live score sink for the player's awards [D4]. Reassigned (not just
   * swapped into the sim) in startArena so every reader — registerComboHit,
   * comboState, results, persistence — sees the same run's ledger; the sim
   * only holds a reference injected via setScoreLedger.
   */
  private ledger = new ScoreLedger();
  /**
   * Sim-time accumulator [D4]: advanced by the fixed step delta inside
   * simStep — a pure counter, never wall clock — so registerComboHit and
   * the HUD's comboState()/combo-bar calls (batches 4–5, via the simNowMs
   * getter) share one deterministic clock. Runs continuously across waves
   * and restarts; the ledger's chain state itself restarts with startArena's
   * fresh ScoreLedger.
   */
  private simNowMsAcc = 0;
  /** Read-only sim-time clock for render-path consumers [D4]. */
  get simNowMs(): number {
    return this.simNowMsAcc;
  }
  /**
   * Score events drained from the ledger, pending render-path consumption
   * [D4]. Double-buffer swap via drainScoreEvents(): simStep fills one
   * array per step, tick() drains it — zero steady-state allocation.
   */
  private scoreEvents: ScoreEventRecord[] = [];
  private scoreEventsSpare: ScoreEventRecord[] = [];
  /** Total ledger events drained into the queue this run (F3 overlay). */
  private scoreEventsDrainedTotal = 0;

  // --- Score popups [D5] -----------------------------------------------------
  // Pairing mechanism: ledger records reach tick() via scoreEvents; popups
  // additionally need a world anchor per record. landHit pushes one anchor
  // ring slot per PLAYER strike BEFORE the strike's ledger appends (named
  // bonuses fire inside applySpecialStrike/applyHit, then the combo hit —
  // so slot order == record order); the knife bridge pushes one per thrown-
  // knife impact. The end-of-step drain walk pairs FIFO:
  // - a 'combo' record consumes the front slot (it terminates the strike
  //   group),
  // - a 'named' record PEEKS the front slot when it belongs to a strike
  //   group (expectsCombo) and CONSUMES it when it is a knife impact's
  //   single NINJA_THROW record (expectsCombo = false),
  // - a named record with no slot fired outside any hit context (REVERSAL /
  //   REVERSAL_KO / STEALTH_KILL fire inside sim.update) and anchors at the
  //   player's position — all of those happen in melee contact, so the
  //   exchange still reads correctly.
  // Whiffed strikes / non-fatal knife impacts invalidate their (tail) slot;
  // the walk skips dead slots. Ring capacity mirrors SCORE_EVENT_LOG_CAP
  // (the ledger's own drop-oldest bound) so neither side of the pairing can
  // overtake the other; overflow on either side drops the oldest likewise.
  private readonly anchorRingX = new Float64Array(SCORE_EVENT_LOG_CAP);
  private readonly anchorRingY = new Float64Array(SCORE_EVENT_LOG_CAP);
  private readonly anchorRingZ = new Float64Array(SCORE_EVENT_LOG_CAP);
  /** 1 = strike group (a combo record will consume it); 0 = single named. */
  private readonly anchorRingCombo = new Uint8Array(SCORE_EVENT_LOG_CAP);
  private readonly anchorRingValid = new Uint8Array(SCORE_EVENT_LOG_CAP);
  private anchorHead = 0;
  private anchorCount = 0;
  /** Preallocated pairing-output objects (never reallocated, wrapped). */
  private readonly popupEventPool: ScorePopupEvent[] = [];
  private popupEventPoolNext = 0;
  /** Paired events pending render-path consumption (swap-buffer drain). */
  private popupEvents: ScorePopupEvent[] = [];
  private popupEventsSpare: ScorePopupEvent[] = [];
  /** World-anchored score popup layer [D5] — render path only. */
  private readonly popups: PopupLayer;
  /** Projection scratch for the popup layer (render path, no allocation). */
  private readonly popupProjectVec = new THREE.Vector3();
  private readonly projectPopup: PopupProjectFn = (
    x: number,
    y: number,
    z: number,
    out: PopupProjectOut,
  ): void => {
    const v = this.popupProjectVec.set(x, y, z);
    v.applyMatrix4(this.camera3d.matrixWorldInverse);
    if (v.z > -0.05) {
      out.visible = false;
      return;
    }
    v.applyMatrix4(this.camera3d.projectionMatrix);
    out.x = (v.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (0.5 - v.y * 0.5) * window.innerHeight;
    out.visible = true;
  };

  // --- Combat HUD [D3] ---
  private readonly hud: HudOverlay;
  /**
   * Preallocated snapshot + raw-input objects mutated every rendered frame
   * in syncHud() — the render path never allocates for the HUD in steady
   * state (strings build only when a displayed value changes; the overlay
   * diffs before writing).
   */
  private readonly hudRaw: HudRawInput = {
    hp: 0,
    maxHp: 1,
    waveIndex: -1,
    wavesTotal: 0,
    enemiesTotal: 0,
    enemiesDowned: 0,
    score: 0,
    comboActive: false,
    comboHits: 0,
    comboTier: 0,
    comboWindowRemainingMs: 0,
    weapon: null,
    durability: null,
    weaponMaxDurability: null,
    runMs: 0,
    visible: false,
    dim: false,
  };
  private readonly hudSnapshot: HudSnapshot = {
    visible: false,
    dim: false,
    hpFraction: 0,
    lowHp: false,
    showWave: false,
    waveNumber: 0,
    wavesTotal: 0,
    enemiesAlive: 0,
    score: 0,
    comboActive: false,
    comboHits: 0,
    comboTier: 0,
    comboWindowRemainingMs: 0,
    comboWindowTotalMs: 0,
    weapon: null,
    durability: null,
    weaponMaxDurability: null,
    runMs: 0,
  };

  // --- SFX [D7; audio-feedback spec] -----------------------------------------
  /**
   * Procedural sound layer — render-path ONLY. simStep never calls it:
   * combat signals reach it as drained score events (tick) or as edge flags
   * written by landHit, read here. Muted state initializes from persisted
   * prefs (reload starts muted); the AudioContext is created lazily on the
   * first user gesture inside the controller.
   */
  private readonly sfx = new SfxController();
  /** landHit → tick: the player took a landed hit (hurt thud). One-shot. */
  private playerHurtSfxPending = false;
  /** Last downed-fighter count (enemies + tutorial actors) for KO edges. */
  private lastKoCount = 0;
  /** Player KO rising-edge latch for the KO sting. */
  private playerKoSfxSeen = false;
  /** Shared banner element visibility, for the banner-sound rising edge. */
  private bannerWasVisible = false;

  private readonly simLoop: FixedLoop;
  private readonly timescale: Timescale;
  private readonly world: FighterSimWorld;

  private physics: PhysicsWorld | null = null;
  private projectiles: Projectiles | null = null;
  private readonly ragdolls: RagdollHandle[] = [];
  /** The player's own ragdoll handle — dropped on respawn so a settled
   *  corpse never overwrites the revived rig's matrices. */
  private playerRagdoll: RagdollHandle | null = null;
  private lastHitDir = { x: 0, y: 0.4, z: -1 };

  private frame: InputFrame;
  private clickHandler: (() => void) | null = null;
  private animationId = 0;
  private resizeHandler: (() => void) | null = null;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private blurHandler: (() => void) | null = null;
  private pointerLockHandler: (() => void) | null = null;
  /** Delegated overlay-button hover handler (SFX [D7]) — see constructor. */
  private uiHoverHandler: ((e: PointerEvent) => void) | null = null;

  private lastMs = 0;
  private running = false;

  // --- Mode machine ---
  private mode: GameMode = 'menu';
  private paused = false;
  private suspendedMode: GameMode = 'menu'; // mode we paused from
  private difficulty: Difficulty = 'normal';
  private godMode = false;

  // --- Arena state ---
  private enemies: EnemyActor[] = [];
  private waveIndex = 0;
  private waveState: 'spawning' | 'fighting' | 'cleared' = 'spawning';
  private clearedTimerMs = 0;
  private runElapsedMs = 0;
  /**
   * Deaths on the CURRENT wave, shown by the death overlay as
   * "Wave N — Attempt M" [endgame-screens spec]. Incremented in
   * handlePlayerDeath (so the count includes the death being reported),
   * reset when a NEW wave or run starts — deliberately NOT on the R-retry
   * of the same wave, so retries climb (die on wave 2 three times →
   * "Attempt 3").
   */
  private waveAttempts = 0;
  private drops: WeaponDrops | null = null;

  // --- Tutorial ---
  private tutorialActors: EnemyActor[] = [];
  private tutorialEvents: TutorialEvent[] = [];
  private lastPlayerPhase = 'idle';
  private prevPlayerWeapon: string | null = null;
  /**
   * Set when the tutorial run ends (completed OR skipped) so the next
   * startArena() shows the "Tutorial complete" banner over wave 1
   * [tutorial-guidance spec: Completion handoff]. The spec names the
   * banner text for both paths, so skip shows the same text.
   */
  private tutorialHandoffPending = false;

  // --- Death state ---
  private deathState: 'none' | 'slowmo' | 'dead' = 'none';
  private deathTimerMs = 0;
  private playerKoHandled = false;

  // --- UI overlays ---
  /**
   * Menu selection state machine [D6] — pure module. One instance for the
   * Game's lifetime: seeded from stored prefs at boot, updated on every
   * menu selection, so in-session picks survive menu hides AND the most
   * recent session's picks are preselected after a reload. START launches
   * from this model — menu clicks never do.
   */
  private readonly menuModel: MenuModel;
  /** Persisted UI prefs (mute flag + last selection), written on change. */
  private uiPrefs: UiPrefs;
  private readonly menuOverlay: MenuOverlay;
  private readonly tutorialOverlay: Tutorial;
  private readonly resultsOverlay: ResultsOverlay;
  private readonly pauseOverlay: PauseOverlay;
  private readonly deathOverlay: DeathOverlay;
  private readonly vignetteOverlay: HTMLDivElement;
  private lastSatStr = '';
  private readonly clearedBanner: HTMLDivElement;
  private readonly markerMesh: THREE.Mesh;

  // --- Arena dressing ---
  private readonly wind: WindSystem;
  readonly bushField: BushField;
  private readonly heardEvents: HearingEvent[] = [];
  private readonly senses: BrainSenses;
  private readonly brainWorld: BrainWorld;
  private readonly wallPlayer: WallProbe = { proximityM: Infinity, awayX: 1, awayZ: 0 };
  private readonly prevPlayerPos = { x: 0, z: 0 };
  private readonly dropProbe: {
    id: number;
    weaponClass: WeaponDropClass;
    pos: { x: number; y: number; z: number };
  } = { id: 0, weaponClass: 'knife', pos: { x: 0, y: 0, z: 0 } };
  private lastPlayerMoveId: string | undefined = undefined;
  private crouchHoldMs = 0;
  private crouchContextArmed = true;
  private readonly synthFrame: InputFrame = {
    moveX: 0, moveZ: 0, lookDX: 0, lookDY: 0,
    pressed: { attack: false, jump: false, crouch: false },
    held: { attack: false, jump: false, crouch: false },
  };

  private readonly bushSway: SwayField;
  private readonly grassSway: SwayField;
  private readonly windFx: WindParticles;
  private readonly pickupFx: PickupVisuals;
  private visualTimeSec = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    // --- Scene & camera ---
    this.sceneBundle = createScene(canvas);
    this.camera3d = new THREE.PerspectiveCamera(60, 1, 0.1, 300);
    this.chaseCam = new ChaseCamera(this.camera3d);

    this.wind = new WindSystem(mulberry32(WORLD_RNG_SEED));
    const spawns: SpawnPoint[] = [
      { x: 0, z: 0 },
      { x: 0, z: -3 },
      { x: -6, z: -3 },
    ];
    this.bushField = new BushField(mulberry32(WORLD_RNG_SEED + 1), spawns);
    addBoulders(this.sceneBundle.scene);
    this.bushSway = addBushes(this.sceneBundle.scene, this.bushField.bushes, mulberry32(WORLD_RNG_SEED + 3));
    this.grassSway = addGrassTufts(this.sceneBundle.scene, mulberry32(WORLD_RNG_SEED + 4));
    this.windFx = new WindParticles(this.sceneBundle.scene);
    this.pickupFx = new PickupVisuals(this.sceneBundle.scene);

    this.debug = import.meta.env.DEV
      ? new DebugStats(
          document.getElementById('app')!,
          () => this.playerSim.scoreTotal,
          () => this.debugInfo(),
        )
      : null;

    this.fx = new FxParticles(this.sceneBundle.scene);
    this.bloodDecals = new BloodDecals(this.sceneBundle.scene);

    // --- Input ---
    this.input = new InputManager();
    this.input.attach(canvas);
    this.clickHandler = () => {
      // Only lock the pointer while actually fighting.
      if ((this.mode === 'arena' || this.mode === 'tutorial') && !this.paused && this.deathState === 'none') {
        this.input.requestPointerLock();
      }
    };
    canvas.addEventListener('click', this.clickHandler);

    // --- Player (rabbit) ---
    this.playerRig = buildRig(SPECIES.rabbit);
    this.sceneBundle.scene.add(this.playerRig.root);
    this.playerCtrl = new CharacterController(this.playerRig, SPECIES.rabbit, new ClipPlayer(this.playerRig));
    this.playerSim = new FighterSim('rabbit', 'player', true);
    this.playerSim.setScoreLedger(this.ledger);

    // --- Shared world snapshot ---
    this.world = {
      fighters: [this.playerSim.state],
      downedBodyNearby: false,
      weaponOnGroundNearby: false,
    };
    this.senses = { heard: this.heardEvents, wind: this.wind, scent: null };
    this.brainWorld = {
      enemies: [this.playerSim.state],
      allies: [],
      bushes: this.bushField.bushes,
      allyEngageCount: 0,
    };
    this.simLoop = new FixedLoop(1000 / 60, (dt) => this.simStep(dt));
    this.timescale = new Timescale();
    this.frame = this.input.sample();

    // --- UI overlays ---
    const uiRoot = document.getElementById('ui-root')!;
    // Cinematic chrome [aaa-ui-polish D2] — created ONCE here at UI boot,
    // before every other UI layer, so DOM order mirrors z-order (chrome 4
    // < popups 5 < HUD 6 < overlays 10). Static forever afterwards: the
    // guarded singleton in dom.ts can never duplicate it.
    ensureUIChrome(uiRoot);
    // Menu prefs [D6]: last selection seeds the model (invalid values are
    // rejected defensively inside MenuModel), mute flag feeds show().
    this.uiPrefs = loadUiPrefs();
    // SFX [D7; audio-feedback spec]: initialize muted from persisted prefs
    // (a reload starts muted when persisted muted), then arm the one-time
    // gesture listener that lazily creates the AudioContext.
    this.sfx.setMuted(this.uiPrefs.muted);
    this.sfx.initGestureListener(window);
    this.menuModel = new MenuModel({
      mode: this.uiPrefs.lastMode,
      difficulty: this.uiPrefs.lastDifficulty,
    });
    this.menuOverlay = new MenuOverlay(uiRoot);
    this.tutorialOverlay = new Tutorial();
    this.tutorialOverlay.hide();
    // Step-success sting [design D7 names the 'stepSuccess' patch].
    this.tutorialOverlay.onStepSuccess = () => {
      this.sfx.stepSuccess();
    };
    this.resultsOverlay = new ResultsOverlay(uiRoot);
    this.pauseOverlay = new PauseOverlay(uiRoot);
    // Combat HUD [D3] — z-index below the overlays, pointer-events none.
    this.hud = new HudOverlay(uiRoot);
    // World-anchored score popups [D5] — pooled layer, sibling of the HUD
    // root, z 5 (above canvas, below HUD chrome and overlays).
    this.popups = new PopupLayer(uiRoot);

    // Death overlay [D9] — extracted to ui/death.ts; R/Esc stay on this
    // class's global key handler, the buttons forward the same intents.
    this.deathOverlay = new DeathOverlay(uiRoot);

    // Hover SFX [audio-feedback spec: UI interaction sounds] — one delegated
    // pointerover listener on the persistent ui-root covers every overlay's
    // buttons (overlays rebuild their DOM on show()); the related-target
    // check fires once per button ENTRY, and sfx throttles the repeats.
    this.uiHoverHandler = (e: PointerEvent): void => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      const button = target.closest('button');
      if (button === null) return;
      if (e.relatedTarget instanceof Node && button.contains(e.relatedTarget)) return;
      this.sfx.hover();
    };
    uiRoot.addEventListener('pointerover', this.uiHoverHandler);

    // Damage vignette — radial gradient darkening + desaturation [spec §3.4].
    this.vignetteOverlay = document.createElement('div');
    Object.assign(this.vignetteOverlay.style, {
      position: 'absolute', inset: '0', pointerEvents: 'none',
      background: 'radial-gradient(ellipse at center, transparent 50%, rgba(80,0,0,0.8) 100%)',
      opacity: '0', zIndex: '5', transition: 'opacity 0.15s',
    });
    uiRoot.appendChild(this.vignetteOverlay);

    this.clearedBanner = document.createElement('div');
    this.clearedBanner.className = 'lg-banner hidden';
    this.clearedBanner.textContent = 'Wave cleared';
    uiRoot.appendChild(this.clearedBanner);

    const markerGeo = new THREE.RingGeometry(0.4, 0.6, 32);
    const markerMat = new THREE.MeshBasicMaterial({ color: 0x50ff80, side: THREE.DoubleSide });
    this.markerMesh = new THREE.Mesh(markerGeo, markerMat);
    this.markerMesh.rotation.x = -Math.PI / 2;
    this.markerMesh.visible = false;
    this.sceneBundle.scene.add(this.markerMesh);

    // --- Resize ---
    this.resizeHandler = this.resize.bind(this);
    window.addEventListener('resize', this.resizeHandler);
    this.resize();

    // --- Global key / blur / pointer-lock handlers ---
    this.keyHandler = this.onKey.bind(this);
    window.addEventListener('keydown', this.keyHandler);
    this.blurHandler = this.onBlur.bind(this);
    window.addEventListener('blur', this.blurHandler);
    this.pointerLockHandler = this.onPointerLockChange.bind(this);
    document.addEventListener('pointerlockchange', this.pointerLockHandler);
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.sceneBundle.renderer.setSize(w, h, false);
    this.sceneBundle.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.camera3d.aspect = w / h;
    this.camera3d.updateProjectionMatrix();
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  async start(mode: 'menu' | 'sandbox' = 'menu'): Promise<void> {
    if (this.running) return;
    this.physics = await PhysicsWorld.create(heightAt);
    for (const box of BOULDER_WALLS) this.physics.addBox(box.center, box.halfExtents);
    this.drops = new WeaponDrops(this.physics);
    this.projectiles = new Projectiles(this.physics);
    this.godMode = new URLSearchParams(window.location.search).get('debug') === 'god';
    this.running = true;
    this.lastMs = performance.now();

    if (mode === 'sandbox') {
      // Legacy sandbox for dev verification: two patrolling wolves + pickups.
      spawnPickups(this.drops);
      this.spawnSandboxEnemies();
      this.setMode('arena');
    } else {
      this.setMode('menu');
    }

    this.tick();
  }

  dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.animationId);
    if (this.resizeHandler) {
      window.removeEventListener('resize', this.resizeHandler);
      this.resizeHandler = null;
    }
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
    if (this.blurHandler) {
      window.removeEventListener('blur', this.blurHandler);
      this.blurHandler = null;
    }
    if (this.pointerLockHandler) {
      document.removeEventListener('pointerlockchange', this.pointerLockHandler);
      this.pointerLockHandler = null;
    }
    if (this.uiHoverHandler) {
      const uiRoot = document.getElementById('ui-root');
      uiRoot?.removeEventListener('pointerover', this.uiHoverHandler);
      this.uiHoverHandler = null;
    }
    this.sfx.dispose();
    this.input.detach();
    this.fx.dispose();
    this.bloodDecals.dispose();
    this.windFx.dispose();
    this.pickupFx.dispose();
    this.bushSway.dispose();
    this.grassSway.dispose();
    this.sceneBundle.renderer.dispose();
    this.sceneBundle.scene.clear();
    this.tutorialOverlay.dispose();
  }

  // -------------------------------------------------------------------------
  // Mode machine
  // -------------------------------------------------------------------------
  private setMode(m: GameMode): void {
    // Remember what we're pausing from.
    if (m === 'paused' && (this.mode === 'arena' || this.mode === 'tutorial')) {
      this.suspendedMode = this.mode;
    }
    this.mode = m;
    // Single owner of the paused flag [D9]: true exactly while the mode is
    // 'paused'. Previously only resume() cleared it, so leaving the overlay
    // via RESTART/MENU kept the sim frozen after the next start.
    this.paused = m === 'paused';
    switch (m) {
      case 'menu': {
        // Explicit-start flow [D6; menu-flow spec]: the overlay only
        // forwards selection intents (each persisted immediately), and
        // START launches from the model. Bests are re-read on every show —
        // a finished run may have updated them.
        const menuShow: MenuShowConfig = {
          selection: this.menuModel.getSelection(),
          bests: loadBests(),
          muted: this.uiPrefs.muted,
        };
        const menuCallbacks: MenuCallbacks = {
          onSelectMode: (mode) => {
            this.sfx.click();
            this.menuModel.selectMode(mode);
            this.saveSelectionPrefs();
          },
          onSelectDifficulty: (difficulty) => {
            this.sfx.click();
            this.menuModel.selectDifficulty(difficulty);
            this.saveSelectionPrefs();
          },
          onStart: () => {
            this.sfx.click();
            this.startSelectedMode();
          },
          // Mute flips FIRST (persisting + the live sfx state), then the
          // click — audible only when this gesture UNMUTES [D7].
          onToggleMute: (muted) => {
            this.setUiMuted(muted);
            this.sfx.click();
          },
        };
        this.menuOverlay.show(menuShow, menuCallbacks);
        this.tutorialOverlay.hide();
        this.resultsOverlay.hide();
        this.pauseOverlay.hide();
        this.deathOverlay.hide();
        this.clearedBanner.classList.add('hidden');
        this.markerMesh.visible = false;
        this.popups.clear();
        this.clearAllActors();
        break;
      }
      case 'tutorial':
        this.menuOverlay.hide();
        this.resultsOverlay.hide();
        this.pauseOverlay.hide();
        this.deathOverlay.hide();
        this.clearedBanner.classList.add('hidden');
        break;
      case 'arena':
        this.menuOverlay.hide();
        this.tutorialOverlay.hide();
        this.resultsOverlay.hide();
        this.pauseOverlay.hide();
        this.deathOverlay.hide();
        break;
      case 'results':
        this.menuOverlay.hide();
        this.tutorialOverlay.hide();
        this.pauseOverlay.hide();
        this.deathOverlay.hide();
        this.clearedBanner.classList.add('hidden');
        this.markerMesh.visible = false;
        this.popups.clear();
        break;
      case 'paused': {
        // Mute state re-read per show so the chip mirrors current prefs;
        // onToggleMute shares setUiMuted with the menu [D9, task 7.1].
        const pauseCallbacks: PauseCallbacks = {
          onResume: () => {
            this.sfx.click();
            this.resume();
          },
          onRestart: () => {
            this.sfx.click();
            this.exitPointerLock();
            this.startArena();
          },
          onMenu: () => {
            this.sfx.click();
            this.exitPointerLock();
            this.setMode('menu');
          },
          // Mute-first ordering — see the menu callbacks above.
          onToggleMute: (muted) => {
            this.setUiMuted(muted);
            this.sfx.click();
          },
        };
        this.pauseOverlay.show({ muted: this.uiPrefs.muted }, pauseCallbacks);
        break;
      }
      case 'dead':
        break;
    }
  }

  private resume(): void {
    if (this.mode !== 'paused') return;
    this.pauseOverlay.hide();
    // Return to the mode we suspended (arena or tutorial). setMode clears
    // the paused flag (single owner — see setMode).
    const resumeMode = this.suspendedMode;
    this.suspendedMode = 'menu';
    if (resumeMode === 'tutorial' && this.tutorialOverlay.done) {
      this.tutorialHandoffPending = true;
      this.startArena();
    } else {
      this.setMode(resumeMode);
    }
    if (resumeMode === 'arena' || resumeMode === 'tutorial') {
      this.input.requestPointerLock();
    }
  }


  private exitPointerLock(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // -------------------------------------------------------------------------
  // Menu flow [D6; menu-flow spec]
  // -------------------------------------------------------------------------

  /** Menu selection changed → persist it so the next show/session preselects. */
  private saveSelectionPrefs(): void {
    const sel = this.menuModel.getSelection();
    this.uiPrefs.lastMode = sel.mode;
    this.uiPrefs.lastDifficulty = sel.difficulty;
    saveUiPrefs(this.uiPrefs);
  }

  /**
   * Mute toggle flipped on the menu or pause overlay — persists the flag
   * AND flips the live SFX layer [D7; audio-feedback spec: mute toggle].
   * Callers play their click AFTER this, so a mute toggle's own click is
   * audible only when it UNMUTES — while muted zero audio is ever scheduled.
   */
  private setUiMuted(muted: boolean): void {
    this.uiPrefs.muted = muted;
    saveUiPrefs(this.uiPrefs);
    this.sfx.setMuted(muted);
  }

  /** START activated — the only path that launches from the menu [D6]. */
  private startSelectedMode(): void {
    const sel = this.menuModel.getSelection();
    this.difficulty = sel.difficulty;
    if (sel.mode === 'tutorial') this.startTutorial();
    else this.startArena();
  }

  // -------------------------------------------------------------------------
  // Arena start / wave management
  // -------------------------------------------------------------------------

  private startArena(): void {
    this.exitPointerLock();
    this.waveIndex = 0;
    this.waveAttempts = 0;
    this.runElapsedMs = 0;
    this.deathState = 'none';
    this.deathTimerMs = 0;
    this.playerKoHandled = false;
    this.clearedBanner.classList.add('hidden');
    // Fresh ledger per arena run — assigned here (not only injected into the
    // sim) so this.ledger stays THE live sink [D4]; drop stale popups events.
    this.ledger = new ScoreLedger();
    this.playerSim.setScoreLedger(this.ledger);
    this.scoreEvents.length = 0;
    this.scoreEventsSpare.length = 0;
    this.scoreEventsDrainedTotal = 0;
    // Fresh SFX edge state for the new run (stale KO counts must not sting).
    this.playerHurtSfxPending = false;
    this.lastKoCount = 0;
    this.playerKoSfxSeen = false;
    // Fresh pairing state for the popup layer [D5] — stale anchors must not
    // survive into the new run, and on-screen popups die with the run.
    this.anchorHead = 0;
    this.anchorCount = 0;
    this.anchorRingValid.fill(0);
    this.popups.clear();
    this.resetPlayer();
    this.clearAllActors();
    this.canvas.style.filter = '';
    this.lastSatStr = '';
    this.vignetteOverlay.style.opacity = '0';
    if (this.drops) spawnPickups(this.drops);
    this.startWave(0);
    this.setMode('arena');
    // Tutorial handoff banner [tutorial-guidance spec: Completion handoff]:
    // completing or skipping flows into arena wave 1 with a "Tutorial
    // complete" banner — same wave-banner element, text set at show time.
    // Spec names the text for both paths, so skip shows it too.
    if (this.tutorialHandoffPending) {
      this.tutorialHandoffPending = false;
      this.clearedBanner.textContent = 'Tutorial complete';
      this.clearedBanner.classList.remove('hidden');
    } else {
      this.clearedBanner.classList.add('hidden');
    }
  }

  private startWave(index: number): void {
    this.clearActors(this.enemies);
    this.enemies = [];
    this.waveState = 'spawning';
    this.clearedTimerMs = 0;

    const cfg = WAVES[index];
    let spawnIndex = 0;
    const totalEnemies = cfg.enemies.reduce((s, e) => s + e.count, 0);
    for (const entry of cfg.enemies) {
      for (let i = 0; i < entry.count; i++) {
        const angle = (spawnIndex / Math.max(totalEnemies, 1)) * Math.PI * 2 + 0.3;
        const x = Math.cos(angle) * WAVE_SPAWN_RADIUS_M;
        const z = Math.sin(angle) * WAVE_SPAWN_RADIUS_M;
        const id = `${cfg.id}_${spawnIndex}`;
        this.enemies.push(
          createEnemyActor(
            entry.species, id, { x, z }, Math.atan2(-x, -z),
            (sim) => new Brain(sim, DIFFICULTY[this.difficulty], mulberry32(WORLD_RNG_SEED + 100 + index * 10 + spawnIndex)),
            this.sceneBundle.scene,
          ),
        );
        this.fx.spawnDustRing({ x, y: heightAt(x, z), z });
        spawnIndex++;
      }
    }
    this.rebuildWorld();
  }

  private isWaveCleared(): boolean {
    return this.enemies.length > 0 && this.enemies.every((e) => e.sim.state.phase.t === 'ko');
  }

  private advanceToNextWave(): void {
    this.clearedBanner.classList.add('hidden');
    this.waveIndex++;
    if (this.waveIndex >= WAVES.length) {
      this.showResults();
    } else {
      // New wave → fresh attempt count (R-retries of the SAME wave do not
      // reset it — see waveAttempts) [endgame-screens spec].
      this.waveAttempts = 0;
      this.startWave(this.waveIndex);
    }
  }

  private showResults(): void {
    const total = this.ledger.total();
    // Read the PREVIOUS best BEFORE saving so the overlay can tell a NEW
    // BEST from a shortfall [endgame-screens spec]. saveBest keeps its own
    // only-overwrite-on-improve rule — key/format/behavior unchanged; only
    // this read moved ahead of the write.
    const previousBest = loadBests()?.[this.difficulty] ?? null;
    saveBest(this.difficulty, total);
    // Results mode first: exiting the pointer lock while still in 'arena'
    // would trip the pointer-lock auto-pause. Retry focus lands in show()
    // and re-asserts from onPointerLockChange once the unlock settles [D9].
    this.setMode('results');
    this.exitPointerLock();
    this.resultsOverlay.show(
      {
        total,
        breakdown: this.ledger.breakdown(),
        elapsedMs: this.runElapsedMs,
        previousBest,
        difficulty: this.difficulty,
      },
      this.resultsCallbacks(),
    );
  }

  /** Results overlay intents — Retry restarts the same mode + difficulty. */
  private resultsCallbacks(): ResultsCallbacks {
    return {
      onRetry: () => {
        this.sfx.click();
        this.exitPointerLock();
        this.startArena();
      },
      onMenu: () => {
        this.sfx.click();
        this.exitPointerLock();
        this.setMode('menu');
      },
      // NEW BEST celebration sting [audio-feedback spec: transition sounds].
      // onShown stays unwired: the heartbeat gate (updateSfx) stops the loop
      // on the mode change to 'results' already.
      onNewBest: () => this.sfx.newBest(),
    };
  }

  /** Death overlay intents — same semantics as the R / Esc keys. */
  private deathCallbacks(): DeathCallbacks {
    return {
      onRetry: () => {
        this.sfx.click();
        if (this.mode === 'tutorial') this.startTutorial();
        else {
          this.resetPlayer();
          this.startWave(this.waveIndex);
        }
      },
      onMenu: () => {
        this.sfx.click();
        this.exitPointerLock();
        this.setMode('menu');
      },
    };
  }

  // -------------------------------------------------------------------------
  // Tutorial
  // -------------------------------------------------------------------------

  private startTutorial(): void {
    this.exitPointerLock();
    this.resetPlayer();
    this.clearAllActors();
    this.popups.clear();
    // Fresh attempt count for this tutorial session (deaths report it).
    this.waveAttempts = 0;
    // Fresh run state so the HUD timer starts at 00:00 (results still read
    // the arena-only counter, which startArena resets again).
    this.runElapsedMs = 0;
    this.waveState = 'spawning';
    this.tutorialEvents = [];
    this.lastPlayerPhase = 'idle';
    this.prevPlayerWeapon = null;
    this.tutorialOverlay.show();
    this.setMode('tutorial');
  }

  private spawnTutorialActors(stepId: string): void {
    this.clearActors(this.tutorialActors);
    this.tutorialActors = [];

    switch (stepId) {
      case 'punch':
      case 'legCannon': {
        // Standing dummy at a fixed position, facing the player spawn.
        this.tutorialActors.push(
          createEnemyActor('wolf', 'tut_dummy', { x: 3, z: 3 }, Math.PI, null, this.sceneBundle.scene),
        );
        break;
      }
      case 'reversal': {
        // Scripted attacker that telegraphs punches on a slow cycle.
        this.tutorialActors.push(
          createEnemyActor(
            'wolf', 'tut_attacker', { x: 0, z: -3 }, Math.PI,
            null, this.sceneBundle.scene,
            { scripted: true, attackCycleMs: 2600 },
          ),
        );
        break;
      }
      case 'knife': {
        const px = this.playerSim.state.pos.x;
        const pz = this.playerSim.state.pos.z;
        const kx = px + TUTORIAL_KNIFE_DIST_M;
        this.drops?.spawnDrop('knife', { x: kx, y: heightAt(kx, pz) + 0.4, z: pz });
        break;
      }
      case 'stealth': {
        // Brainless sleeper: unaware so the stealth window stays open, and
        // standing still facing -Z means the player must approach from +Z.
        this.tutorialActors.push(
          createEnemyActor('wolf', 'tut_sleeper', { x: 0, z: 5 }, 0, null, this.sceneBundle.scene),
        );
        break;
      }
    }
    this.rebuildWorld();
  }

  // -------------------------------------------------------------------------
  // Death handling
  // -------------------------------------------------------------------------

  private handlePlayerDeath(): void {
    if (this.deathState !== 'none') return;
    this.deathState = 'slowmo';
    this.deathTimerMs = 0;
    // Count this death before the overlay appears (2s later, at the end of
    // the slow-mo) so the context line includes it [endgame-screens spec].
    this.waveAttempts++;
    this.timescale.slowmo(KO_SLOWMO_SCALE, KO_SLOWMO_MS);
    if (this.physics) {
      this.playerRagdoll = spawnRagdoll(this.physics, this.playerRig, {
        dir: this.lastHitDir,
        force: SPECIES.rabbit.massKg * 1.5,
      });
      this.ragdolls.push(this.playerRagdoll);
    }
    this.fx.spawnDustRing(this.playerSim.state.pos);
  }

  private resetPlayer(): void {
    const s = this.playerSim.state;
    s.hp = SPECIES.rabbit.maxHp;
    s.pos.x = 0;
    s.pos.z = 0;
    s.pos.y = heightAt(0, 0);
    s.heading = 0;
    s.velY = 0;
    s.phase = { t: 'idle', phaseMsLeft: Infinity };
    s.weapon = null;
    s.durability = undefined;
    s.bloodiedWeapon = undefined;
    s.flags = { bleeding: false, limping: false, unconscious: false, invulnerableAirFlipMs: 0 };
    this.canvas.style.filter = '';
    this.lastSatStr = '';
    this.vignetteOverlay.style.opacity = '0';
    // Drop the previous ragdoll handle so a settled corpse can't keep
    // writing the revived rig's bone matrices.
    if (this.playerRagdoll) {
      const i = this.ragdolls.indexOf(this.playerRagdoll);
      if (i >= 0) {
        this.ragdolls.splice(i, 1);
        this.playerRagdoll.dispose();
      }
      this.playerRagdoll = null;
    }
    this.playerKoHandled = false;
    this.deathState = 'none';
    this.deathTimerMs = 0;
    // A pending hurt-thud from the fatal blow must not thud on the retry.
    this.playerHurtSfxPending = false;
    this.deathOverlay.hide();
    // A stale handoff/wave banner must not survive a reset (R-restart path).
    this.clearedBanner.classList.add('hidden');
    this.lastPlayerMoveId = undefined;
    this.lastPlayerPhase = 'idle';
    this.prevPlayerWeapon = null;
  }

  // -------------------------------------------------------------------------
  // Global input (Esc / R / blur / pointer-lock)
  // -------------------------------------------------------------------------

  private onKey(e: KeyboardEvent): void {
    if (e.code === 'Escape') {
      if (this.mode === 'arena' || this.mode === 'tutorial') {
        if (this.deathState === 'dead') {
          this.exitPointerLock();
          this.setMode('menu');
        } else if (this.deathState === 'slowmo') {
          return; // don't cancel the death cinematic
        } else if (this.mode === 'tutorial') {
          this.tutorialOverlay.skipAll(); // ESC skips all tutorial steps
        } else {
          this.exitPointerLock();
          this.setMode('paused'); // setMode owns the paused flag [D9]
        }
      } else if (this.mode === 'paused') {
        this.resume();
      }
    }
    if (e.code === 'KeyR') {
      if (this.deathState === 'dead') {
        if (this.mode === 'tutorial') {
          this.startTutorial();
        } else {
          this.resetPlayer();
          this.startWave(this.waveIndex);
        }
      }
    }
  }

  private onBlur(): void {
    if ((this.mode === 'arena' || this.mode === 'tutorial') && !this.paused && this.deathState === 'none') {
      this.exitPointerLock();
      this.setMode('paused');
    }
  }

  private onPointerLockChange(): void {
    if (!this.input.isLocked && (this.mode === 'arena' || this.mode === 'tutorial') && !this.paused && this.deathState === 'none') {
      this.setMode('paused');
    } else if (this.mode === 'paused' && !this.input.isLocked) {
      // The Esc/blur-initiated unlock settled after the overlay opened —
      // claim Resume focus now that the pointer is actually unlocked [D9].
      this.pauseOverlay.focusResume();
    } else if (this.deathState === 'dead') {
      // Unlock initiated at the death overlay's show() settled — claim
      // Retry focus [D9; endgame-screens spec].
      this.deathOverlay.focusRetry();
    } else if (this.mode === 'results') {
      // Same for the results Retry [D9; endgame-screens spec].
      this.resultsOverlay.focusRetry();
    }
  }

  // -------------------------------------------------------------------------
  // Render loop
  // -------------------------------------------------------------------------

  private tick(): void {
    if (!this.running) return;
    this.animationId = requestAnimationFrame(() => this.tick());

    const nowMs = performance.now();
    const realDtMs = Math.min(nowMs - this.lastMs, 100);
    this.lastMs = nowMs;

    this.frame = this.input.sample();
    const scale = this.timescale.update(realDtMs);

    if (!this.paused && this.deathState !== 'dead' && this.mode !== 'menu' && this.mode !== 'results') {
      this.simLoop.advance(realDtMs * scale);
    }

    const dtSec = (realDtMs * scale) / 1000;
    if (this.physics && dtSec > 0) {
      this.physics.step(dtSec);
      for (const rd of this.ragdolls) rd.update();
    }

    // Knife flight bridge (Rapier projectiles → combat sim).
    if (this.projectiles && dtSec > 0) {
      const knifeEvents = this.projectiles.step(dtSec * 1000, this.world.fighters);
      for (const ev of knifeEvents) {
        if (ev.type === 'hit' && ev.targetId !== undefined) {
          const victim = this.world.fighters.find((f) => f.id === ev.targetId);
          if (victim) {
            // Anchor the NINJA_THROW award this impact may append at the
            // victim [D5]. A non-fatal impact appends nothing — its slot is
            // invalidated (invalidation is synchronous with the push, so
            // dead slots only ever sit ahead of later pushes at the tail).
            this.pushStrikeAnchor(victim.pos, false);
            const outcome = this.playerSim.applyThrownKnifeImpact(victim, this.playerSim.state);
            if (outcome === null || !outcome.fatal) this.invalidateStrikeAnchor();
          }
        } else if (ev.type === 'rest' && ev.at) {
          this.drops?.spawnDrop('knife', ev.at);
        }
      }
    }

    this.fx.update(realDtMs * scale);

    // Death slow-mo → "You died" overlay [D9].
    if (this.deathState === 'slowmo') {
      this.deathTimerMs += realDtMs;
      if (this.deathTimerMs >= DEATH_SLOWMO_MS) {
        this.deathState = 'dead';
        // Free the pointer so Retry is reachable/focusable; deathState is
        // no longer 'none', so the unlock cannot trip the auto-pause.
        this.exitPointerLock();
        this.deathOverlay.show(
          {
            waveNumber: this.mode === 'tutorial' ? null : this.waveIndex + 1,
            attempt: this.waveAttempts,
          },
          this.deathCallbacks(),
        );
      }
    }

    // Wave-clear banner countdown.
    if (this.waveState === 'cleared' && this.mode === 'arena') {
      this.clearedTimerMs += realDtMs;
      if (this.clearedTimerMs >= WAVE_CLEAR_BANNER_MS) {
        this.advanceToNextWave();
      }
    }

    // Run timer [combat-hud spec]: accumulates only while a run is active,
    // unpaused, and the player is alive — frozen during pause, death, and
    // results. Same source the results overlay reads (elapsedMs), so HUD
    // and results always agree.
    if ((this.mode === 'arena' || this.mode === 'tutorial') && !this.paused && this.deathState === 'none' && this.waveState !== 'cleared') {
      this.runElapsedMs += realDtMs;
    }

    // Dressing animation (scaled clock — hitstop freezes the sway).
    this.visualTimeSec += dtSec;
    const windVec = this.wind.vector;
    this.bushSway.update(this.visualTimeSec, windVec);
    this.grassSway.update(this.visualTimeSec, windVec);
    this.windFx.update(realDtMs * scale, windVec, this.playerSim.state.pos);
    if (this.drops !== null) this.pickupFx.update(this.visualTimeSec, this.drops);

    // Tutorial marker.
    if (this.mode === 'tutorial') {
      const marker = this.tutorialOverlay.marker;
      if (marker) {
        const mh = heightAt(marker.x, marker.z);
        this.markerMesh.position.set(marker.x, mh + MARKER_LIFT_M, marker.z);
        this.markerMesh.rotation.z = this.visualTimeSec * 2;
        this.markerMesh.visible = true;
      } else {
        this.markerMesh.visible = false;
      }
    } else {
      this.markerMesh.visible = false;
    }

    // Blood decals fade.
    this.bloodDecals.update(realDtMs * scale);

    // Damage vignette + desaturation [spec §3.4].
    const hpFrac = Math.max(0, this.playerSim.state.hp) / SPECIES.rabbit.maxHp;
    const vDepth = hpFrac <= VIGNETTE_HP_FRACTION ? 1 - hpFrac / VIGNETTE_HP_FRACTION : 0;
    const alpha = vDepth * 0.85;
    const alphaStr = alpha.toFixed(3);
    if (alphaStr !== this.lastSatStr) {
      this.lastSatStr = alphaStr;
      this.vignetteOverlay.style.opacity = alphaStr;
      const sat = 1 - vDepth * 0.55;
      this.canvas.style.filter = sat < 0.99 ? `saturate(${sat.toFixed(3)})` : '';
    }

    // Ragdoll culling — oldest settled beyond cap removed [Task 20].
    cullSettledRagdolls(this.ragdolls, MAX_RAGDOLLS);

    this.consumeScorePopups();

    // Combat HUD sync [D3] — render path only, once per rendered frame.
    this.syncHud();

    // SFX [D7; audio-feedback spec] — render-path consumption of sim-produced
    // signals (drained score events, hurt/KO edges, banner visibility, HUD
    // lowHp). Never called from simStep; runs every frame so the heartbeat
    // loop also stops on menu/results/death transitions.
    this.updateSfx();

    this.updateRender(realDtMs * scale);
    // Score popups [D5]: project against the CURRENT frame camera, so this
    // runs after updateRender's chase-cam update and before the draw.
    // Aging uses the scaled frame delta (slow-mo stretches popups too) and
    // freezes while paused/dead — matching the HUD run-timer contract.
    this.updatePopups(realDtMs * scale);
    this.debug?.frame(realDtMs);
    this.sceneBundle.renderer.render(this.sceneBundle.scene, this.camera3d);
  }

  // -------------------------------------------------------------------------
  // Sim step (fixed 60 Hz)
  // -------------------------------------------------------------------------

  private simStep(dtMs: number): void {
    // Sim-time clock [D4]: pure accumulator on the fixed step — the only
    // clock combo registration (landHit) and comboState() readers use.
    this.simNowMsAcc += dtMs;
    const playerVy = this.playerSim.state.velY;
    const enemyVys = this.enemies.map((e) => e.sim.state.velY);

    this.playerSim.state.alerted = true;
    this.wind.update(dtMs);

    this.heardEvents.length = 0;
    this.rustleFor(this.playerSim.state, this.prevPlayerPos, dtMs);
    for (const e of this.enemies) this.rustleFor(e.sim.state, e.prev, dtMs);
    for (const a of this.tutorialActors) this.rustleFor(a.sim.state, a.prev, dtMs);

    for (const e of this.enemies) {
      if (e.brain) {
        for (const evt of e.brain.collectEvents()) {
          evt.sourceId = e.sim.state.id;
          emitHearing(this.heardEvents, evt);
        }
      }
    }
    for (const a of this.tutorialActors) {
      if (a.brain) {
        for (const evt of a.brain.collectEvents()) {
          evt.sourceId = a.sim.state.id;
          emitHearing(this.heardEvents, evt);
        }
      }
    }

    // Player step.
    this.world.wall = this.probeWall(this.playerSim.state.pos, this.wallPlayer);
    this.playerSim.update(dtMs, this.playerInput(dtMs), this.world);

    // Tutorial event detection on the player.
    if (this.mode === 'tutorial') {
      const nowPhase = this.playerSim.state.phase.t;
      if (nowPhase === 'reverseAttempt' && this.lastPlayerPhase !== 'reverseAttempt') {
        this.tutorialEvents.push({ type: 'reversal' });
      }
      const nowWeapon = this.playerSim.state.weapon;
      if (nowWeapon === 'knife' && this.prevPlayerWeapon !== 'knife') {
        this.tutorialEvents.push({ type: 'knifePicked' });
      }
      this.lastPlayerPhase = nowPhase;
      this.prevPlayerWeapon = nowWeapon;

      // Knife throw: crouch-tap while holding a knife (context button).
      if (
        this.tutorialOverlay.currentStepId === 'knife' &&
        this.frame.pressed.crouch &&
        this.playerSim.isCrouching &&
        this.playerSim.state.weapon === 'knife'
      ) {
        const fwd = forwardXZ(this.playerSim.state.heading);
        const ev = throwKnife(this.playerSim.state, fwd);
        if (ev) {
          this.playerSim.state.weapon = null;
          this.playerSim.state.durability = undefined;
          if (this.projectiles) {
            this.projectiles.throwKnife(ev.from, { x: fwd.x, y: 0.3, z: fwd.z }, THROWN_KNIFE_SPEED_MPS);
          }
          this.tutorialEvents.push({ type: 'knifeThrown' });
        }
      }
    }

    // God-mode invulnerability (dev cheat).
    if (this.godMode) this.playerSim.state.hp = SPECIES.rabbit.maxHp;

    // Enemy brains + scripted or dummy updates.
    for (const e of this.enemies) this.updateEnemyStep(e, dtMs);
    for (const a of this.tutorialActors) this.updateEnemyStep(a, dtMs);

    // Collect + apply hits: player → all non-player fighters.
    const allTargets = [...this.enemies, ...this.tutorialActors];
    const allTargetStates = allTargets.map((t) => t.sim.state);
    this.world.wall = this.probeWall(this.playerSim.state.pos, this.wallPlayer);
    const pHits = this.playerSim.collectHits(allTargetStates);
    for (const hit of pHits) this.landHit(hit, this.playerSim);

    for (const e of this.enemies) {
      this.world.wall = this.probeWall(e.sim.state.pos, e.wall);
      const hits = e.sim.collectHits([this.playerSim.state]);
      for (const hit of hits) this.landHit(hit, e.sim);
    }
    for (const a of this.tutorialActors) {
      this.world.wall = this.probeWall(a.sim.state.pos, a.wall);
      const hits = a.sim.collectHits([this.playerSim.state]);
      for (const hit of hits) this.landHit(hit, a.sim);
    }

    // Drain ledger score events into the render-path queue [D4] — every
    // step, after hit application, so a frame catching up several sim steps
    // still observes every event. Records are ledger-allocated; only the
    // array capacity here is reused (swap drained in tick()). Each record
    // is ALSO paired with its strike anchor for the popup layer [D5] —
    // field writes only, see the anchor-ring notes on the class fields.
    const drainedScoreEvents = this.ledger.drainEvents();
    for (let i = 0; i < drainedScoreEvents.length; i++) {
      const ev: ScoreEventRecord = drainedScoreEvents[i];
      this.scoreEvents.push(ev);
      this.pairScoreEvent(ev);
    }
    this.scoreEventsDrainedTotal += drainedScoreEvents.length;

    this.updatePlayerPickup();

    this.prevPlayerPos.x = this.playerSim.state.pos.x;
    this.prevPlayerPos.z = this.playerSim.state.pos.z;
    for (const e of this.enemies) {
      e.prev.x = e.sim.state.pos.x;
      e.prev.z = e.sim.state.pos.z;
    }
    for (const a of this.tutorialActors) {
      a.prev.x = a.sim.state.pos.x;
      a.prev.z = a.sim.state.pos.z;
    }

    if (playerVy <= -HEAVY_LAND_MIN_FALL_MPS && this.playerSim.state.velY === 0) {
      this.fx.spawnDustRing(this.playerSim.state.pos);
    }
    for (let i = 0; i < this.enemies.length; i++) {
      if (enemyVys[i] <= -HEAVY_LAND_MIN_FALL_MPS && this.enemies[i].sim.state.velY === 0) {
        this.fx.spawnDustRing(this.enemies[i].sim.state.pos);
      }
    }

    // Enemy/tutorial-actor KO → slow-mo + ragdoll.
    for (const e of allTargets) {
      if (e.koHandled || e.sim.state.phase.t !== 'ko') continue;
      e.koHandled = true;
      this.timescale.slowmo(KO_SLOWMO_SCALE, KO_SLOWMO_MS);
      if (this.physics) {
        const rd = spawnRagdoll(this.physics, e.rig, {
          dir: this.lastHitDir,
          force: SPECIES[e.sim.state.species].massKg * 1.5,
        });
        this.ragdolls.push(rd);
        this.fx.spawnDustRing(e.sim.state.pos);
      }
    }

    // Player KO → death cinematic.
    if (this.playerSim.state.phase.t === 'ko' && !this.playerKoHandled) {
      this.playerKoHandled = true;
      this.handlePlayerDeath();
    }

    // Wave state transitions (arena only).
    if (this.mode === 'arena') {
      if (this.waveState === 'spawning') {
        if (this.isWaveCleared()) {
          this.showClearedBanner();
        } else {
          this.waveState = 'fighting';
        }
      } else if (this.waveState === 'fighting' && this.isWaveCleared()) {
        this.showClearedBanner();
      }
    }

    // God-mode one-hit kills (dev verify).
    if (this.godMode) {
      for (const e of this.enemies) {
        if (e.sim.state.hp < SPECIES[e.sim.state.species].maxHp && e.sim.state.phase.t !== 'ko') {
          applyLethalState(e.sim.state);
        }
      }
    }

    // Tutorial progression.
    if (this.mode === 'tutorial') {
      const prevStep = this.tutorialOverlay.currentStepIndex;
      const result = this.tutorialOverlay.update(
        this.tutorialEvents,
        { x: this.playerSim.state.pos.x, z: this.playerSim.state.pos.z },
        this.simNowMs, // sim-time accumulator drives the confirm beat [D10]
      );
      this.tutorialEvents = [];
      if (result.done || this.tutorialOverlay.done) {
        // Completed or skipped → straight into arena wave 1 with the
        // "Tutorial complete" banner [tutorial-guidance spec].
        this.tutorialHandoffPending = true;
        this.startArena();
        return;
      }
      if (this.tutorialOverlay.currentStepIndex !== prevStep) {
        this.spawnTutorialActors(this.tutorialOverlay.currentStepId);
      }
    }
  }

  /** One brain/scripted/dummy enemy's fixed step. */
  private updateEnemyStep(actor: EnemyActor, dtMs: number): void {
    if (actor.brain) {
      const aiFrame = actor.brain.update(dtMs, this.senses, this.brainWorld);
      actor.sim.state.alerted = actor.brain.state !== 'patrol';
      this.world.wall = this.probeWall(actor.sim.state.pos, actor.wall);
      actor.sim.update(dtMs, aiFrame, this.world);
    } else {
      this.world.wall = this.probeWall(actor.sim.state.pos, actor.wall);
      actor.sim.update(dtMs, null, this.world);
      // Scripted tutorial attacker: slow telegraph cycle.
      if (actor.scripted && actor.sim.state.phase.t === 'idle') {
        actor.attackTimerMs += dtMs;
        if (actor.attackTimerMs >= actor.attackCycleMs) {
          actor.attackTimerMs = 0;
          const dx = this.playerSim.state.pos.x - actor.sim.state.pos.x;
          const dz = this.playerSim.state.pos.z - actor.sim.state.pos.z;
          actor.sim.state.heading = Math.atan2(-dx, -dz);
          const frame: InputFrame = {
            moveX: 0, moveZ: 0, lookDX: 0, lookDY: 0,
            pressed: { attack: true, jump: false, crouch: false },
            held: { attack: false, jump: false, crouch: false },
          };
          actor.sim.update(dtMs, frame, this.world);
        }
      }
    }
  }

  private showClearedBanner(): void {
    this.clearedTimerMs = 0;
    this.waveState = 'cleared';
    // Text set at show time — the same element carries the "Tutorial
    // complete" handoff banner earlier in the run.
    this.clearedBanner.textContent = 'Wave cleared';
    this.clearedBanner.classList.remove('hidden');
  }

  private rustleFor(state: FighterState, prev: { x: number; z: number }, dtMs: number): void {
    const speed = Math.hypot(state.pos.x - prev.x, state.pos.z - prev.z) / (dtMs / 1000);
    const event = this.bushField.rustleCheck(state.pos, prev, speed > RUN_STANCE_SPEED);
    if (event !== null) {
      event.sourceId = state.id;
      emitHearing(this.heardEvents, event);
    }
  }

  private probeWall(pos: { x: number; z: number }, out: WallProbe): WallProbe | undefined {
    return nearestWall(pos, BOULDER_WALLS, out) ? out : undefined;
  }

  private updatePlayerPickup(): void {
    if (this.drops === null) return;
    const s = this.playerSim.state;
    const found = this.drops.nearestInto(s.pos, PICKUP_REACH_M, this.dropProbe);
    this.world.weaponOnGroundNearby = found;

    const moveId = s.phase.moveId;
    const dispatched = moveId === 'pickupOrContext' && this.lastPlayerMoveId !== 'pickupOrContext';
    this.lastPlayerMoveId = moveId;
    if (!found || !dispatched) return;

    this.drops.remove(this.dropProbe.id);
    const def = WEAPONS[this.dropProbe.weaponClass];
    s.weapon = def.id;
    s.durability = def.durability;
  }

  private playerInput(dtMs: number): InputFrame {
    const f = this.frame;
    if (!f.held.crouch) {
      this.crouchHoldMs = 0;
      this.crouchContextArmed = true;
      return f;
    }
    this.crouchHoldMs += dtMs;
    if (
      !this.crouchContextArmed ||
      this.crouchHoldMs < CONTEXT_CROUCH_PICKUP_MS ||
      !this.playerSim.isCrouching ||
      !this.world.weaponOnGroundNearby ||
      f.pressed.crouch
    ) {
      return f;
    }
    const s = this.synthFrame;
    s.moveX = f.moveX;
    s.moveZ = f.moveZ;
    s.lookDX = f.lookDX;
    s.lookDY = f.lookDY;
    s.pressed.attack = f.pressed.attack;
    s.pressed.jump = f.pressed.jump;
    s.pressed.crouch = true;
    s.held.attack = f.held.attack;
    s.held.jump = f.held.jump;
    s.held.crouch = true;
    this.crouchContextArmed = false;
    return s;
  }

  private debugInfo(): string {
    const w = this.wind.vector;
    const deg = ((Math.atan2(w.z, w.x) * 180) / Math.PI + 360) % 360;
    const wall = this.wallPlayer;
    const wallLine = wall.proximityM < Infinity
      ? `${wall.proximityM.toFixed(2)}m away(${wall.awayX.toFixed(2)}, ${wall.awayZ.toFixed(2)})`
      : 'open';
    const enemyLine = this.enemies
      .map((e) => `${e.sim.state.id}${e.brain ? '=' + e.brain.state : ''}${e.sim.state.alerted ? '!' : ''}`)
      .join(' ');
    return [
      `mode: ${this.mode} diff: ${this.difficulty}${this.godMode ? ' GOD' : ''}`,
      `wind: ${deg.toFixed(0)}deg str ${this.wind.strength.toFixed(2)}  wall: ${wallLine}`,
      `rev: ${this.playerSim.reversalStats.successes}/${this.playerSim.reversalStats.attempts}`,
      `events: ${this.scoreEventsDrainedTotal} drained, ${this.scoreEvents.length} queued  simNow: ${(this.simNowMs / 1000).toFixed(1)}s`,
      `enemies: ${enemyLine}`,
    ].join('\n');
  }

  // -------------------------------------------------------------------------
  // Hit application
  // -------------------------------------------------------------------------

  /**
   * Render-path consumer API for drained score events [D4]: hands out every
   * record the ledger appended since the previous call and recycles the
   * buffer (double-buffer swap — zero steady-state allocation). Returns the
   * FILLED buffer (the swap twin becomes the next fill target and starts
   * empty) — the same contract as drainScorePopups(). Call once per tick();
   * updateSfx() does exactly that (the records are ledger-allocated and
   * only need to stay valid for the frame that consumes them).
   */
  drainScoreEvents(): readonly ScoreEventRecord[] {
    const filled = this.scoreEvents;
    this.scoreEvents = this.scoreEventsSpare;
    this.scoreEventsSpare = filled;
    // The buffer that becomes the next fill target starts empty — its old
    // contents were handed out above.
    this.scoreEvents.length = 0;
    return filled;
  }

  /**
   * Render-path consumer API for PAIRED score popup events [D5]: every
   * record drainScoreEvents() hands out, together with the world anchor the
   * drain walk associated it with (victim position, or the player's
   * position for awards that fired outside any hit context). Double-buffer
   * swap — zero steady-state allocation; unlike drainScoreEvents() (whose
   * return value is unused — it drains for bounding only) this hands back
   * the FILLED buffer. Call once per tick(); consumeScorePopups() does
   * exactly that.
   */
  private drainScorePopups(): readonly ScorePopupEvent[] {
    const filled = this.popupEvents;
    this.popupEvents = this.popupEventsSpare;
    this.popupEventsSpare = filled;
    // The buffer that becomes the next fill target starts empty — its old
    // contents were consumed by the previous frame's spawn loop.
    this.popupEvents.length = 0;
    return filled;
  }

  /**
   * Spawn popups from the drained pair queue [D5]. Render path only — the
   * popup layer owns all DOM concerns; this just forwards scalars.
   */
  private consumeScorePopups(): void {
    const events = this.drainScorePopups();
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      const rec = e.record;
      this.popups.spawn(rec.label, rec.points, rec.kind, rec.hits ?? 0, e.x, e.y, e.z);
    }
  }

  /**
   * Age + project the popup layer for one rendered frame [D5]. Refreshes
   * the camera's world matrices first so projection reads THIS frame's
   * pose (renderer.render() otherwise leaves last frame's inverse in
   * matrixWorldInverse). dtMs is forced to 0 outside an active run so
   * popups freeze under pause/death like the HUD run timer.
   */
  private updatePopups(dtMs: number): void {
    const aging =
      (this.mode === 'arena' || this.mode === 'tutorial') &&
      !this.paused &&
      this.deathState !== 'dead';
    this.camera3d.updateMatrixWorld();
    this.camera3d.matrixWorldInverse.copy(this.camera3d.matrixWorld).invert();
    this.popups.update(aging ? dtMs : 0, this.projectPopup);
  }

  // -------------------------------------------------------------------------
  // SFX consumption [D7; audio-feedback spec] — render path ONLY
  // -------------------------------------------------------------------------

  /**
   * Drive the sound layer from sim-produced signals, consumed here on the
   * render path (simStep never calls sfx):
   *  - combo records drained from the ledger → hit tick (pitch = combo tier),
   *  - the landHit hurt flag → low thud,
   *  - rising edges of downed-fighter counts and the player KO → KO sting
   *    (plain KOs append no ledger record, so phase-count edges are the
   *    reliable signal),
   *  - the shared banner element's visibility edge → banner whoosh (covers
   *    both "Wave cleared" and the "Tutorial complete" handoff),
   *  - the HUD snapshot's lowHp flag → heartbeat loop, stopped when health
   *    recovers or on death/results/menu/pause.
   */
  private updateSfx(): void {
    // Landed player strikes: every one appends a 'combo' record carrying the
    // chain length AFTER the hit; the tier indexes COMBO_CHAIN_POINTS exactly
    // like comboState().tier does (hits 1..5 → tiers 0..4).
    const events = this.drainScoreEvents();
    for (let i = 0; i < events.length; i++) {
      const rec = events[i];
      if (rec.kind === 'combo' && rec.hits !== undefined) {
        this.sfx.hitTick(Math.min(rec.hits, COMBO_CHAIN_POINTS.length) - 1);
      }
    }

    // Player took a landed hit (flag set in landHit).
    if (this.playerHurtSfxPending) {
      this.playerHurtSfxPending = false;
      this.sfx.hurtThud();
    }

    // KO sting on the downed-count rising edge (enemies + tutorial actors).
    let koCount = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].sim.state.phase.t === 'ko') koCount++;
    }
    for (let i = 0; i < this.tutorialActors.length; i++) {
      if (this.tutorialActors[i].sim.state.phase.t === 'ko') koCount++;
    }
    if (koCount > this.lastKoCount) this.sfx.koSting();
    this.lastKoCount = koCount;

    // The player's own KO stings too (once, on the rising edge).
    const playerKo = this.playerSim.state.phase.t === 'ko';
    if (playerKo && !this.playerKoSfxSeen) this.sfx.koSting();
    this.playerKoSfxSeen = playerKo;

    // Banner sound: rising edge of the shared banner element's visibility.
    const bannerVisible = !this.clearedBanner.classList.contains('hidden');
    if (bannerVisible && !this.bannerWasVisible) this.sfx.banner();
    this.bannerWasVisible = bannerVisible;

    // Low-health heartbeat loop [audio-feedback spec]: start on the rising
    // edge of lowHp while a live run is on, stop on recovery or when the run
    // ends (death/results/menu/pause). start/stop are idempotent edges.
    const heartbeatWanted =
      (this.mode === 'arena' || this.mode === 'tutorial') &&
      !this.paused &&
      this.deathState === 'none' &&
      !playerKo &&
      this.hudSnapshot.lowHp;
    if (heartbeatWanted) this.sfx.heartbeatStart();
    else this.sfx.heartbeatStop();
  }

  // -------------------------------------------------------------------------
  // Score popup anchor pairing [D5]
  // -------------------------------------------------------------------------

  /**
   * Push one anchor slot for an upcoming player-dealt award group. Field
   * writes only — safe on the fixed step. `expectsCombo` marks a strike
   * group (its named records peek the slot, its combo record consumes it);
   * a knife impact passes false (its single NINJA_THROW record consumes).
   */
  private pushStrikeAnchor(pos: { x: number; y: number; z: number }, expectsCombo: boolean): void {
    if (this.anchorCount >= SCORE_EVENT_LOG_CAP) {
      // Defensive, mirrors the ledger's drop-oldest overflow: stay aligned.
      this.anchorHead = (this.anchorHead + 1) % SCORE_EVENT_LOG_CAP;
      this.anchorCount--;
    }
    const idx = (this.anchorHead + this.anchorCount) % SCORE_EVENT_LOG_CAP;
    this.anchorRingX[idx] = pos.x;
    this.anchorRingY[idx] = pos.y;
    this.anchorRingZ[idx] = pos.z;
    this.anchorRingCombo[idx] = expectsCombo ? 1 : 0;
    this.anchorRingValid[idx] = 1;
    this.anchorCount++;
  }

  /**
   * Kill the most recent push — a whiffed strike or a non-fatal knife
   * impact appended no ledger records, so its slot must not anchor
   * anything. Only ever called synchronously with the push, so the dead
   * slot sits at the ring tail; the drain walk skips dead front slots.
   */
  private invalidateStrikeAnchor(): void {
    if (this.anchorCount === 0) return;
    const idx = (this.anchorHead + this.anchorCount - 1) % SCORE_EVENT_LOG_CAP;
    this.anchorRingValid[idx] = 0;
  }

  /** Absolute index of the front VALID slot (dead fronts are dropped), or −1. */
  private peekStrikeAnchor(): number {
    while (this.anchorCount > 0 && this.anchorRingValid[this.anchorHead] === 0) {
      this.anchorHead = (this.anchorHead + 1) % SCORE_EVENT_LOG_CAP;
      this.anchorCount--;
    }
    return this.anchorCount > 0 ? this.anchorHead : -1;
  }

  /** peekStrikeAnchor() + pop. */
  private consumeStrikeAnchor(): number {
    const idx = this.peekStrikeAnchor();
    if (idx >= 0) {
      this.anchorHead = (this.anchorHead + 1) % SCORE_EVENT_LOG_CAP;
      this.anchorCount--;
    }
    return idx;
  }

  /**
   * Pair one drained ledger record with its anchor and stage it for the
   * render path. See the anchor-ring field notes for the FIFO rules; the
   * fallback for records with no slot is the player's position at drain
   * time (reversals, counter-throw KOs and stealth kills all resolve in
   * melee contact, so the exchange reads correctly).
   */
  private pairScoreEvent(ev: ScoreEventRecord): void {
    const p = this.playerSim.state.pos;
    let x = p.x;
    let y = p.y;
    let z = p.z;
    if (ev.kind === 'combo') {
      const idx = this.consumeStrikeAnchor();
      if (idx >= 0) {
        x = this.anchorRingX[idx];
        y = this.anchorRingY[idx];
        z = this.anchorRingZ[idx];
      }
    } else {
      const idx = this.peekStrikeAnchor();
      if (idx >= 0) {
        if (this.anchorRingCombo[idx] === 0) {
          // Knife group: the single NINJA_THROW record ends it — consume.
          this.consumeStrikeAnchor();
        }
        x = this.anchorRingX[idx];
        y = this.anchorRingY[idx];
        z = this.anchorRingZ[idx];
      }
    }
    const e = this.nextPopupEvent();
    e.record = ev;
    e.x = x;
    e.y = y;
    e.z = z;
    this.popupEvents.push(e);
  }

  /** Next pooled ScorePopupEvent — objects are preallocated and wrapped. */
  private nextPopupEvent(): ScorePopupEvent {
    const next = this.popupEventPoolNext;
    this.popupEventPoolNext = (next + 1) % SCORE_EVENT_LOG_CAP;
    if (next < this.popupEventPool.length) return this.popupEventPool[next];
    const e: ScorePopupEvent = { record: { kind: 'named', label: '', points: 0 }, x: 0, y: 0, z: 0 };
    this.popupEventPool.push(e);
    return e;
  }

  /**
   * Build the HUD snapshot from sim state and push it at the overlay [D3].
   * Runs on the RENDER path (tick) only — simStep is never touched here.
   * Mutates the preallocated hudRaw/hudSnapshot objects; the overlay diffs
   * before writing, and value strings are built only on change.
   *
   * Visibility [combat-hud spec]: visible in arena/tutorial (and while the
   * pause overlay covers them — dimmed, still readable), hidden in menu and
   * results. Death keeps the HUD up but dimmed under the "You died" overlay
   * for continuity; the timer is frozen by the deathState check either way.
   */
  private syncHud(): void {
    const raw = this.hudRaw;
    const s = this.playerSim.state;
    const visible =
      this.mode === 'arena' || this.mode === 'tutorial' || this.mode === 'paused';
    raw.visible = visible;
    raw.dim = this.mode === 'paused' || (visible && this.deathState !== 'none');

    raw.hp = s.hp;
    raw.maxHp = s.maxHp;
    raw.score = this.ledger.total();
    raw.runMs = this.runElapsedMs;
    const heldWeapon = s.weapon !== null && s.weapon !== 'none' ? s.weapon : null;
    raw.weapon = heldWeapon;
    raw.durability = s.durability ?? null;
    raw.weaponMaxDurability = heldWeapon !== null ? WEAPONS[heldWeapon].durability ?? null : null;

    if (visible) {
      const combo = this.ledger.comboState(this.simNowMs);
      raw.comboActive = combo.active;
      raw.comboHits = combo.hits;
      raw.comboTier = combo.tier;
      raw.comboWindowRemainingMs = combo.windowRemainingMs;
      // Waves are arena state; the tutorial has no wave to show.
      raw.waveIndex = this.mode === 'tutorial' ? -1 : this.waveIndex;
      raw.wavesTotal = WAVES.length;
      raw.enemiesTotal = this.enemies.length;
      let downed = 0;
      for (let i = 0; i < this.enemies.length; i++) {
        if (this.enemies[i].sim.state.phase.t === 'ko') downed++;
      }
      raw.enemiesDowned = downed;
    } else {
      raw.comboActive = false;
      raw.comboHits = 0;
      raw.comboTier = 0;
      raw.comboWindowRemainingMs = 0;
      raw.waveIndex = -1;
      raw.wavesTotal = WAVES.length;
      raw.enemiesTotal = 0;
      raw.enemiesDowned = 0;
    }

    writeHudData(this.hudSnapshot, raw);
    this.hud.sync(this.hudSnapshot);
  }

  private landHit(hit: HitEvent, attackerSim: FighterSim): void {
    const fighters = this.world.fighters;
    let victim: FighterState | undefined;
    for (let i = 0; i < fighters.length && victim === undefined; i++) {
      if (fighters[i].id === hit.victimId) victim = fighters[i];
    }
    if (victim === undefined) return;
    const wasBleeding = victim.flags.bleeding;
    // Player strikes anchor their score popups at the victim [D5]. The slot
    // is pushed BEFORE application so it precedes every ledger record this
    // strike is about to append (named bonuses inside applySpecialStrike /
    // applyHit, then the combo hit) — ring order equals record order. A
    // whiff appends nothing, so its slot is invalidated below.
    const isPlayerStrike = attackerSim === this.playerSim;
    if (isPlayerStrike) this.pushStrikeAnchor(victim.pos, true);
    let applied = true;
    if (isSpecialMove(hit.moveId)) {
      applied = attackerSim.applySpecialStrike(hit, this.world.fighters) !== null;
    } else {
      applyHit(hit, this.world.fighters);
    }
    if (!applied) {
      if (isPlayerStrike) this.invalidateStrikeAnchor();
      return;
    }
    // Landed player strike → advance the combo chain [D4]. Named awards for
    // this strike (reversal/leg cannon/ninja throw/…) were applied above via
    // the sim's ledger; the combo hit follows in award order. Enemy strikes
    // never extend the chain. Timestamped with the sim accumulator so the
    // chain and every comboState() reader share one clock.
    if (isPlayerStrike) {
      this.ledger.registerComboHit(this.simNowMs);
    }
    // Landed hit ON the player → hurt-thud flag [D7]. The sim step only
    // writes the flag; tick()'s updateSfx() consumes it (never calls sfx
    // from inside simStep).
    if (victim === this.playerSim.state) {
      this.playerHurtSfxPending = true;
    }
    this.lastHitDir = { x: hit.dirVector.x, y: 0, z: hit.dirVector.z };
    // KO hits get extra hitstop [Task 20: 140ms vs 90ms standard].
    const isKoHit = victim.hp <= 0;
    this.timescale.hitstop(isKoHit ? HITSTOP_KO_MS : HITSTOP_MS);
    if (victim.flags.bleeding && !wasBleeding) {
      this.fx.spawnBloodPuff(victim.pos);
      this.bloodDecals.spawn(victim.pos);
    }

    // Leg cannon FOV kick [Task 20].
    if (hit.moveId === 'legCannon') {
      this.chaseCam.kickFov(LEG_CANNON_FOV_KICK_DEG, LEG_CANNON_FOV_RECOVER_MS);
    }

    if (this.mode === 'tutorial' && hit.attackerId === this.playerSim.state.id) {
      if (hit.moveId === 'punch' || hit.moveId === 'doublePunch') {
        this.tutorialEvents.push({ type: 'punch' });
      } else if (hit.moveId === 'legCannon') {
        this.tutorialEvents.push({ type: 'legCannon' });
      } else if (hit.moveId === 'stealthKill') {
        this.tutorialEvents.push({ type: 'stealthKill' });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Render sync
  // -------------------------------------------------------------------------

  private updateRender(dtMs: number): void {
    if (!this.playerKoHandled) {
      this.copySimToCtrl(this.playerSim.state, this.playerCtrl, this.playerSim);
      this.applyPhaseClip(this.playerSim.state, this.playerCtrl);
      this.playerCtrl.updateFromSim(dtMs, this.chaseCam.yaw);
    }
    this.chaseCam.update(
      dtMs / 1000,
      this.playerSim.state.pos,
      this.playerSim.state.heading,
      this.frame.lookDX,
      this.frame.lookDY,
    );

    for (const e of this.enemies) {
      if (e.koHandled) continue;
      this.copySimToCtrl(e.sim.state, e.ctrl, e.sim);
      this.applyPhaseClip(e.sim.state, e.ctrl);
      e.ctrl.updateFromSim(dtMs, 0);
    }
    for (const a of this.tutorialActors) {
      if (a.koHandled) continue;
      this.copySimToCtrl(a.sim.state, a.ctrl, a.sim);
      this.applyPhaseClip(a.sim.state, a.ctrl);
      a.ctrl.updateFromSim(dtMs, 0);
    }
  }

  private copySimToCtrl(sim: FighterState, ctrl: CharacterController, simRef: FighterSim): void {
    ctrl.pos.set(sim.pos.x, sim.pos.y, sim.pos.z);
    ctrl.vel.set(simRef.horizontalVelX, sim.velY, simRef.horizontalVelZ);
    ctrl.heading = sim.heading;
    ctrl.stance = sim.stance === 'downed' ? 'standing' : sim.stance;
    ctrl.grounded = sim.stance !== 'airborne' && sim.stance !== 'downed';
    ctrl.crouching = simRef.isCrouching;
    ctrl.downed = sim.phase.t === 'downed';
  }

  private applyPhaseClip(sim: FighterState, ctrl: CharacterController): void {
    const phase = sim.phase.t;
    const moveId = sim.phase.moveId;
    switch (phase) {
      case 'startup':
      case 'active':
      case 'recovery':
        if (moveId) ctrl.setPhaseOverride(moveClipKey(moveId));
        else ctrl.clearPhaseOverride();
        break;
      case 'hitstun':
      case 'downed':
      case 'reverseAttempt':
        ctrl.setPhaseOverride('hurt');
        break;
      case 'ko':
        ctrl.setPhaseOverride('koFlail');
        break;
      default:
        ctrl.clearPhaseOverride();
        break;
    }
  }

  // -------------------------------------------------------------------------
  // Actor management
  // -------------------------------------------------------------------------

  private clearActors(arr: EnemyActor[]): void {
    for (const a of arr) removeEnemyActor(this.sceneBundle.scene, a);
    arr.length = 0;
  }

  private clearAllActors(): void {
    this.clearActors(this.enemies);
    this.clearActors(this.tutorialActors);
    this.rebuildWorld();
  }

  private spawnSandboxEnemies(): void {
    // Legacy sandbox: two patrolling wolves (Task 17/18 verify layout).
    this.enemies.push(
      createEnemyActor(
        'wolf', 'dummy', { x: 0, z: -3 }, Math.PI,
        (sim) => new Brain(sim, DIFFICULTY.normal, mulberry32(WORLD_RNG_SEED + 2)),
        this.sceneBundle.scene,
      ),
      createEnemyActor(
        'wolf', 'wolf2', { x: -6, z: -3 }, Math.PI,
        (sim) => new Brain(sim, DIFFICULTY.normal, mulberry32(WORLD_RNG_SEED + 5)),
        this.sceneBundle.scene,
      ),
    );
    this.rebuildWorld();
  }

  private rebuildWorld(): void {
    this.world.fighters = [
      this.playerSim.state,
      ...this.enemies.map((e) => e.sim.state),
      ...this.tutorialActors.map((a) => a.sim.state),
    ];
    this.brainWorld.allies = this.enemies.filter((e) => e.brain !== null).map((e) => e.sim.state);
    this.brainWorld.enemies = [this.playerSim.state];
  }

  // -------------------------------------------------------------------------
  // Dev handles
  // -------------------------------------------------------------------------

  get devHandles(): {
    chaseCam: ChaseCamera;
    playerSim: FighterSim;
    dummySim: FighterSim | undefined;
    timescale: Timescale;
    ragdolls: readonly RagdollHandle[];
    world: FighterSimWorld;
    fx: FxParticles;
    bloodDecals: BloodDecals;
    wind: WindSystem;
    bushField: BushField;
    brain: Brain | undefined;
    drops: WeaponDrops | null;
    enemies: readonly EnemyActor[];
    /** Arena mode switch for browser tooling. */
    startArena: () => void;
    startTutorial: () => void;
    /**
     * Browser-verification helper: queue a synthetic tutorial event for the
     * next sim step (drives step-success headless). No-op outside tutorial.
     */
    pushTutorialEvent: (type: TutorialEvent['type']) => void;
  } {
    return {
      chaseCam: this.chaseCam,
      playerSim: this.playerSim,
      dummySim: this.enemies[0]?.sim,
      timescale: this.timescale,
      ragdolls: this.ragdolls,
      world: this.world,
      fx: this.fx,
      bloodDecals: this.bloodDecals,
      wind: this.wind,
      bushField: this.bushField,
      brain: this.enemies[0]?.brain ?? undefined,
      drops: this.drops,
      enemies: this.enemies,
      startArena: () => this.startArena(),
      startTutorial: () => this.startTutorial(),
      pushTutorialEvent: (type: TutorialEvent['type']) => {
        if (this.mode === 'tutorial') this.tutorialEvents.push({ type });
      },
    };
  }
}