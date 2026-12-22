// Phase 5: title / countdown / results overlay logic.
//
// Pure DOM: builds overlays inside #screens (index.html), shows/hides them on
// demand. game.ts owns the state machine and calls in; this module never reads
// game state. All elements are created lazily and reused (no per-frame DOM).

import type { Medal } from "./score";
import { TRACK_DEFS, buildOutline, drawTrackOutline } from "./track";

export interface ResultRow {
  name: string;
  /** CSS color for the little tank swatch. */
  color: string;
  isPlayer: boolean;
  /** Phase 13: second human player row (highlighted in P2 orange). */
  isPlayerTwo?: boolean;
  /** Preformatted total race time, or "—" if the racer didn't finish. */
  time: string;
  /** Reward-loop 5.1: preformatted "+0.84s" gap to the finisher directly
   * above; absent on the winner (total is the reference) and on DNFs. */
  gap?: string;
  /** Preformatted best lap, or "—" if no lap was completed. */
  best: string;
  /** Reward-loop 5.3: this human finisher's medal tier (null/absent = no
   * medal, a DNF, an AI row, or a championship race — medals are single-race
   * only). 2P policy: EACH human keeps their own tier on their own row —
   * rows are the only per-racer slots on the shared results card. */
  medal?: Medal;
}

/** Which stored records the player beat this race (Phase 7 + skill-score 3.5). */
export interface NewBest {
  lap: boolean;
  total: boolean;
  /** Per-track best score beaten (or first recorded). Undefined = not eligible. */
  score?: boolean;
}

/** Title-screen stat card contents for one selectable tank (Phase 7). */
export interface TankStatsView {
  name: string;
  blurb: string;
  color: string;
  /** Bar fills, all normalized 0..1. */
  speed: number;
  armor: number;
  fire: number;
}

/** One row of the championship standings table (Phase 15). */
export interface ChampStandingRow {
  pos: number;
  name: string;
  color: string;
  points: number;
  isPlayer: boolean;
  isPlayerTwo?: boolean;
}

/** Championship sidebar shown under the RACE result (Phase 15). */
export interface ChampResultsView {
  /** Number of races completed so far (the one just raced included). */
  afterRace: number;
  totalRaces: number;
  /** Preformatted continue prompt ("PRESS ENTER — …"). */
  prompt: string;
  standings: ChampStandingRow[];
}

/** One podium/finals-table entry with series totals (Phase 15). */
export interface PodiumEntry extends ChampStandingRow {
  /** Preformatted sum of finished race totals, "—" if none were finished. */
  time: string;
  wins: number;
}

/** Final screen data after the last championship race (Phase 15). */
export interface ChampPodiumView {
  /** Sorted 1st → 4th; screens renders top 3 as podium steps. */
  entries: PodiumEntry[];
}

export interface Screens {
  showTitle(subtitle?: string): void;
  /** Title-screen track picker: updates the displayed circuit name. */
  setTrackName(name: string): void;
  /** Title-screen best times for the displayed circuit (null = no record).
   * Drives the BEST LAP / BEST TOTAL rows of the goals block (6.3). */
  setBestTimes(lap: string | null, total: string | null): void;
  /** Title-screen best score for the displayed circuit (skill-score 3.5 data
   * hook; null = no record). Stashed on the card's dataset (read by tests)
   * AND rendered as the BEST SCORE row of the goals block (6.3). */
  setBestScore(score: number | null): void;
  /** Title-screen best medal for the displayed circuit (reward-loop 5.3 data
   * hook; null = no medal record). Stashed on the card's dataset (read by
   * tests) AND rendered as the MEDAL row of the goals block (6.3). */
  setMedal(tier: Medal | null): void;
  /** Title-screen play-streak pill (title-attract 6.4). A count of 1+ shows
   * "DAY n STREAK"; null/0 hides the pill entirely (first-ever player). */
  setStreak(count: number | null): void;
  /** Title-screen tank picker: name, blurb and stat bars (Phase 7). */
  setTankCard(stats: TankStatsView): void;
  /** Phase 13: title-screen mode display ("1 PLAYER" / "2 PLAYERS") +
   * per-player control hints in 2P. */
  setMode(twoPlayer: boolean): void;
  /** Phase 14: title-screen ghost toggle display ("GHOST ON" / "GHOST OFF"). */
  setGhost(on: boolean): void;
  /** Phase 15: title-screen series pill + track-picker enable/disable. */
  setChampMode(championship: boolean): void;
  /** Phase 15: "RACE n/4" line under the track name (null hides it). */
  setChampRace(text: string | null): void;
  /** Tank name shown under the big countdown text (Phase 7). */
  showCountdownTag(text: string): void;
  showCountdown(text: string): void;
  hideCountdown(): void;
  /** Center banner ("FINAL LAP") that auto-fades via CSS animation. */
  flashBanner(text: string): void;
  showResults(
    rows: ResultRow[],
    trackName: string,
    newBest?: NewBest,
    champ?: ChampResultsView,
  ): void;
  hideResults(): void;
  /** Phase 15: final championship screen (gold/silver/bronze podium). */
  showPodium(view: ChampPodiumView): void;
  /** Small bottom-center notice (mute toggle). Auto-fades. */
  toast(text: string): void;
  /** PAUSED overlay while the sim is frozen (Phase 9). */
  showPaused(): void;
  hidePaused(): void;
}

/** Final countdown label that gets the accent-colored "GO!" styling.
 * Must match the last entry of COUNTDOWN_LABELS in src/game.ts. */
const GO_LABEL = "GO!";

export function createScreens(rootId = "screens"): Screens {
  const rootEl = document.getElementById(rootId);
  if (!rootEl) throw new Error(`#${rootId} missing from index.html`);
  const root: HTMLElement = rootEl;

  // --- Title -----------------------------------------------------------------
  let title: HTMLDivElement | null = null;
  let trackNameEl: HTMLDivElement | null = null;
  let trackSelEl: HTMLDivElement | null = null;
  let bestTimesEl: HTMLDivElement | null = null;
  let streakEl: HTMLDivElement | null = null;
  let champRaceEl: HTMLDivElement | null = null;
  let tankNameEl: HTMLDivElement | null = null;
  let statsCardEl: HTMLDivElement | null = null;
  let modeEl: HTMLDivElement | null = null;
  let ghostEl: HTMLDivElement | null = null;
  let champEl: HTMLDivElement | null = null;
  let controlsEl: HTMLDivElement | null = null;

  /** Track map preview backing store (title-attract-mode D7). CSS scales it
   * down on phone, exactly like #hud-minimap's 170px store. */
  const TRACK_MAP_SIZE = 176;
  let trackMapCanvas: HTMLCanvasElement | null = null;

  /**
   * AAA-ui-overhaul 3.3/3.4: edge-only backdrop vignette on #screens, driven
   * by the existing show/hide path (no new state). ON while the title card is
   * the active screen (the attract flyover stays the star — the vignette only
   * darkens the frame edges); OFF the moment a countdown/results/podium takes
   * over, so no leftover darkening survives into the race (3.4).
   */
  function setTitleBackdrop(on: boolean): void {
    root.classList.toggle("title-backdrop", on);
  }

  /**
   * Draw the map preview for the circuit whose name was just set on the card.
   * The name → def lookup reads static TRACK_DEFS data only (this module never
   * touches game state); game.ts already calls setTrackName on every track
   * change, which makes that call the redraw hook.
   */
  function drawTrackMap(name: string): void {
    if (!trackMapCanvas) return;
    const def = TRACK_DEFS.find((d) => d.name === name);
    if (!def) return; // unknown name — keep the last map up
    const ctx = trackMapCanvas.getContext("2d")!;
    ctx.clearRect(0, 0, trackMapCanvas.width, trackMapCanvas.height);
    // Same rounded panel backing as the minimap so the schematic reads on the
    // translucent card over the bright attract-mode flyover.
    ctx.fillStyle = "rgba(10, 14, 20, 0.55)";
    ctx.beginPath();
    ctx.roundRect(0, 0, trackMapCanvas.width, trackMapCanvas.height, 8);
    ctx.fill();
    drawTrackOutline(ctx, buildOutline(def.points), trackMapCanvas.width, {
      startLine: true,
    });
  }

  // --- Goals block state (title-attract 6.3) ----------------------------------
  /** Empty marker for an absent record. The em-dash is the repo's convention
   * for "didn't finish / no record" (results rows, formatGap). */
  const NO_RECORD = "—";

  // The four per-circuit goal values. Each setter updates its slice and
  // rebuilds the block; a track cycle calls all three setters back-to-back
  // (showBestTimesForTrack), so the last render is always the full picture.
  let goalLap: string | null = null;
  let goalTotal: string | null = null;
  let goalScore: number | null = null;
  let goalMedal: Medal | null = null;

  /** Rebuild the goals rows. Absent records keep their row with a dimmed
   * em-dash; an absent medal shows the plain marker WITHOUT the colored
   * medal glyph (the dot belongs to earned tiers only). */
  function renderGoals(): void {
    if (!bestTimesEl) return;
    bestTimesEl.textContent = "";
    const entries: Array<{ label: string; value: string; medal?: Medal }> = [
      { label: "BEST LAP", value: goalLap ?? NO_RECORD },
      { label: "BEST TOTAL", value: goalTotal ?? NO_RECORD },
      {
        label: "BEST SCORE",
        value: goalScore === null ? NO_RECORD : String(goalScore),
      },
      { label: "MEDAL", value: goalMedal ?? NO_RECORD, medal: goalMedal ?? undefined },
    ];
    for (const entry of entries) {
      const row = document.createElement("div");
      row.className = "goal-row";
      const label = document.createElement("span");
      label.className = "goal-label";
      label.textContent = entry.label;
      const value = document.createElement("span");
      if (entry.medal) {
        // Earned tier: small colored dot + text, podium accent tokens.
        value.className = `goal-medal ${entry.medal}`;
        value.textContent = entry.medal.toUpperCase();
      } else {
        value.className = "goal-value";
        value.textContent = entry.value;
        if (entry.value === NO_RECORD) row.classList.add("empty");
      }
      row.appendChild(label);
      row.appendChild(value);
      bestTimesEl.appendChild(row);
    }
  }

  function ensureTitle(): HTMLDivElement {
    if (title) return title;
    title = document.createElement("div");
    title.id = "screen-title";
    title.className = "screen-overlay";
    const card = document.createElement("div");
    card.className = "title-card";

    const h1 = document.createElement("h1");
    h1.textContent = "TANK RACER";
    const sub = document.createElement("p");
    sub.className = "subtitle";
    // Base line only — game.ts replaces it at boot with the dynamic
    // "<n> CIRCUITS · <laps> LAPS · <tanks> TANKS" subtitle (showTitle).
    sub.textContent = "3 LAPS · 3 TANKS";
    card.appendChild(h1);
    card.appendChild(sub);

    // Track selector (Phase 6): LEFT/RIGHT cycles circuits.
    // Phase 15: dimmed + inert while championship mode is active (fixed order).
    const trackSel = document.createElement("div");
    trackSel.className = "track-select";
    trackSelEl = trackSel;
    const prevArrow = document.createElement("span");
    prevArrow.className = "track-arrow";
    prevArrow.textContent = "◀";
    trackNameEl = document.createElement("div");
    trackNameEl.id = "screen-track-name";
    trackNameEl.textContent = "";
    const nextArrow = document.createElement("span");
    nextArrow.className = "track-arrow";
    nextArrow.textContent = "▶";
    trackSel.appendChild(prevArrow);
    trackSel.appendChild(trackNameEl);
    trackSel.appendChild(nextArrow);
    card.appendChild(trackSel);

    // Track map preview (title-attract-mode 6.1/D7): canvas schematic of the
    // selected circuit with a start-line tick, drawn by setTrackName. CSS
    // pins it beside the track selector on wide screens and lets it join the
    // flow right under the name on narrow ones.
    // AAA-ui-overhaul 3.3: canvases can't carry the chamfer system's
    // ::before/::after edge layers (replaced elements don't render pseudos),
    // so a decorative frame div owns the plaque treatment while the canvas
    // keeps its id, class and backing store (drawTrackMap is untouched).
    trackMapCanvas = document.createElement("canvas");
    trackMapCanvas.id = "screen-track-map";
    trackMapCanvas.className = "title-track-map";
    trackMapCanvas.width = TRACK_MAP_SIZE;
    trackMapCanvas.height = TRACK_MAP_SIZE;
    const mapFrame = document.createElement("div");
    mapFrame.className = "title-track-map-frame chamfer-plaque";
    mapFrame.appendChild(trackMapCanvas);
    card.appendChild(mapFrame);

    // Goals block for the selected circuit (title-attract 6.3): best lap,
    // best total, best score, medal — one compact row each, rendered by
    // renderGoals() from the goal* state below. #screen-best-times keeps its
    // id (it is the same slot setBestTimes has always driven) and gains the
    // score/medal rows that used to ride the card as stash-only data hooks.
    // AAA-ui-overhaul 3.3: the block joins the chamfered plaque system.
    bestTimesEl = document.createElement("div");
    bestTimesEl.id = "screen-best-times";
    bestTimesEl.className = "chamfer-plaque";
    bestTimesEl.textContent = "";
    card.appendChild(bestTimesEl);

    // Play-streak pill (title-attract 6.4): "DAY n STREAK", filled by
    // setStreak. Empty text + the CSS :empty rule hide it entirely so a
    // first-ever player (no finished race yet) sees no pill at all.
    // AAA-ui-overhaul 3.3: gold-edged plaque treatment.
    streakEl = document.createElement("div");
    streakEl.id = "screen-title-streak";
    streakEl.className = "chamfer-plaque";
    streakEl.textContent = "";
    card.appendChild(streakEl);

    // Phase 15: "RACE n OF 4" series line (championship mode only)
    champRaceEl = document.createElement("div");
    champRaceEl.id = "screen-champ-race";
    card.appendChild(champRaceEl);

    // Tank selector (Phase 7): UP/DOWN cycles tanks
    const tankSel = document.createElement("div");
    tankSel.className = "track-select";
    const upArrow = document.createElement("span");
    upArrow.className = "track-arrow";
    upArrow.textContent = "▲";
    tankNameEl = document.createElement("div");
    tankNameEl.id = "screen-tank-name";
    tankNameEl.textContent = "";
    const downArrow = document.createElement("span");
    downArrow.className = "track-arrow";
    downArrow.textContent = "▼";
    tankSel.appendChild(upArrow);
    tankSel.appendChild(tankNameEl);
    tankSel.appendChild(downArrow);
    card.appendChild(tankSel);

    // Stat bars for the selected tank (Phase 7)
    statsCardEl = document.createElement("div");
    statsCardEl.id = "screen-tank-stats";
    card.appendChild(statsCardEl);

    // Phase 13: mode toggle — C (or gamepad Y) flips 1 PLAYER / 2 PLAYERS.
    // AAA-ui-overhaul 3.2/3.3: the toggle pills join the plaque system; the
    // active side lights up via the .two/.on class hooks (set by the setters
    // below — no new state).
    modeEl = document.createElement("div");
    modeEl.id = "screen-mode-select";
    modeEl.className = "chamfer-plaque";
    card.appendChild(modeEl);

    // Phase 14: ghost toggle — G flips the replay ghost on/off (persisted)
    ghostEl = document.createElement("div");
    ghostEl.id = "screen-ghost-select";
    ghostEl.className = "chamfer-plaque";
    card.appendChild(ghostEl);

    // Phase 15: series toggle — V flips SINGLE RACE / CHAMPIONSHIP (persisted)
    champEl = document.createElement("div");
    champEl.id = "screen-champ-select";
    champEl.className = "chamfer-plaque";
    card.appendChild(champEl);

    // Controls listing: rebuilt per mode by renderControls() (setMode)
    controlsEl = document.createElement("div");
    controlsEl.className = "controls";
    card.appendChild(controlsEl);

    const press = document.createElement("p");
    press.className = "press blink";
    press.textContent = "PRESS ENTER TO RACE";
    card.appendChild(press);

    title.appendChild(card);
    root.appendChild(title);
    return title;
  }

  // --- Countdown -------------------------------------------------------------
  let countdown: HTMLDivElement | null = null;
  function ensureCountdown(): HTMLDivElement {
    if (!countdown) {
      countdown = document.createElement("div");
      countdown.id = "screen-countdown";
      root.appendChild(countdown);
    }
    return countdown;
  }

  /** Tank name under the countdown numbers (Phase 7). */
  let countdownTag: HTMLDivElement | null = null;
  function ensureCountdownTag(): HTMLDivElement {
    if (!countdownTag) {
      countdownTag = document.createElement("div");
      countdownTag.id = "screen-countdown-tag";
      root.appendChild(countdownTag);
    }
    return countdownTag;
  }

  // --- Banner + toast share one fading element style --------------------------
  let banner: HTMLDivElement | null = null;
  let toastEl: HTMLDivElement | null = null;
  let paused: HTMLDivElement | null = null;

  /** Restart a CSS fade animation by force-reflowing between class toggles. */
  function replayAnimation(el: HTMLElement, text: string): void {
    el.textContent = text;
    el.classList.remove("show");
    void el.offsetWidth; // reflow so the animation can restart
    el.classList.add("show");
  }

  /** Restart the one-shot card entrance (.card-enter in style.css) with the
   * same remove → reflow → add idiom, so every show of a card replays the
   * entrance while a single show plays it exactly once. */
  function playCardEnter(card: HTMLElement): void {
    card.classList.remove("card-enter");
    void card.offsetWidth; // reflow so the animation can restart
    card.classList.add("card-enter");
  }

  /** Restart the countdown pop animation (scale-in + fade-out, CSS-side).
   * `go` recolors/repunches the final "GO!" step via the extra class. */
  function countdownPop(el: HTMLElement, text: string, go: boolean): void {
    el.textContent = text;
    el.classList.remove("pop", "go");
    void el.offsetWidth; // reflow so the animation can restart
    el.classList.add("pop");
    if (go) el.classList.add("go");
  }

  // --- Results -----------------------------------------------------------------
  let results: HTMLDivElement | null = null;
  function ensureResults(): HTMLDivElement {
    if (results) return results;
    results = document.createElement("div");
    results.id = "screen-results";
    results.className = "screen-overlay dim";
    root.appendChild(results);
    return results;
  }

  // Local hide helpers — usable from any method below.
  function hideResultsNow(): void {
    if (results) {
      results.remove();
      results = null;
    }
  }

  // --- Phase 15: podium overlay -------------------------------------------------
  let podium: HTMLDivElement | null = null;
  function ensurePodium(): HTMLDivElement {
    if (!podium) {
      podium = document.createElement("div");
      podium.id = "screen-podium";
      podium.className = "screen-overlay dim";
      root.appendChild(podium);
    }
    return podium;
  }
  function hidePodiumNow(): void {
    if (podium) {
      podium.remove();
      podium = null;
    }
  }
  function hideCountdownNow(): void {
    if (countdown) {
      countdown.textContent = "";
      // Belt and braces: drop the animation classes too so a stale pop never
      // persists into the next race and the first step re-triggers cleanly.
      countdown.classList.remove("pop", "go");
    }
    if (countdownTag) countdownTag.textContent = "";
  }

  /** Rebuild the stat-bar card for one tank definition view. */
  function renderStatsCard(stats: TankStatsView): void {    const el = statsCardEl!;
    el.textContent = "";
    for (const [label, fill] of [
      ["SPEED", stats.speed],
      ["ARMOR", stats.armor],
      ["FIRE", stats.fire],
    ] as const) {
      const row = document.createElement("div");
      row.className = "stat-row";
      const name = document.createElement("span");
      name.className = "stat-label";
      name.textContent = label;
      const bar = document.createElement("span");
      bar.className = "stat-bar";
      const barFill = document.createElement("span");
      barFill.className = "stat-fill";
      barFill.style.width = `${Math.round(Math.max(0, Math.min(1, fill)) * 100)}%`;
      barFill.style.background = stats.color;
      bar.appendChild(barFill);
      row.appendChild(name);
      row.appendChild(bar);
      el.appendChild(row);
    }
    const blurb = document.createElement("div");
    blurb.id = "screen-tank-blurb";
    blurb.textContent = stats.blurb;
    el.appendChild(blurb);
  }

  /** One "KEY — action" row of the controls listing. */
  function controlsRow(key: string, action: string): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "controls-row";
    const k = document.createElement("span");
    k.className = "key";
    k.textContent = key;
    const a = document.createElement("span");
    a.textContent = action;
    row.appendChild(k);
    row.appendChild(a);
    return row;
  }

  /**
   * Phase 13: rebuild the title-screen controls listing for the active mode.
   * 1P keeps the classic single list; 2P swaps it for side-by-side per-player
   * columns so both humans can see their keys at a glance.
   */
  function renderControls(twoPlayer: boolean): void {
    const el = controlsEl!;
    el.textContent = "";
    if (!twoPlayer) {
      for (const [key, action] of [
        ["W / ↑", "accelerate"],
        ["S / ↓", "brake / reverse"],
        ["A D / ← →", "steer"],
        ["SPACE", "fire shell"],
        ["P / ESC", "pause"],
        ["M", "mute"],
        ["← →", "choose track"],
        ["↑ ↓", "choose tank"],
        ["C", "toggle 2P mode"],
        ["V", "single / championship"],
        ["G", "toggle ghost"],
      ] as const) {
        el.appendChild(controlsRow(key, action));
      }
      return;
    }
    // 2P: two color-coded player columns + shared rows underneath
    const cols = document.createElement("div");
    cols.className = "controls-cols";
    for (const [tag, label, drive, fire] of [
      ["p1", "P1", "W A S D", "SPACE"],
      ["p2", "P2", "ARROW KEYS", "ENTER"],
    ] as const) {
      const col = document.createElement("div");
      col.className = `p-col ${tag}`;
      const h3 = document.createElement("h3");
      h3.textContent = label;
      col.appendChild(h3);
      col.appendChild(controlsRow(drive, "drive"));
      col.appendChild(controlsRow(fire, "fire"));
      cols.appendChild(col);
    }
    el.appendChild(cols);
    for (const [key, action] of [
      ["P / ESC", "pause"],
      ["M", "mute"],
      ["← →", "choose track"],
      ["↑ ↓", "choose tank (P1)"],
      ["C", "toggle mode"],
      ["V", "single / championship"],
      ["G", "toggle ghost"],
    ] as const) {
      el.appendChild(controlsRow(key, action));
    }
  }

  return {
    showTitle(subtitle?: string) {
      hideResultsNow();
      hidePodiumNow();
      hideCountdownNow();
      setTitleBackdrop(true); // 3.3: edge vignette frames the attract flyover
      const card = ensureTitle();
      if (subtitle) {
        const sub = card.querySelector<HTMLElement>(".subtitle");
        // Replace (never prepend) so the circuit/lap/tank counts stay exact
        // no matter how often the title is shown.
        if (sub) sub.textContent = subtitle;
      }
      card.style.display = "";
      // Entrance plays once per show — returning to the title replays it.
      const titleCard = card.querySelector<HTMLElement>(".title-card");
      if (titleCard) playCardEnter(titleCard);
    },
    setTrackName(name: string) {
      ensureTitle(); // build the title card if needed so the element exists
      if (trackNameEl) trackNameEl.textContent = name;
      drawTrackMap(name); // map preview follows every track change (D7)
    },
    setBestTimes(lap, total) {
      ensureTitle();
      goalLap = lap;
      goalTotal = total;
      renderGoals();
    },
    setBestScore(score: number | null) {
      // Dataset stash kept for tests/debuggability (empty string = no
      // record); the row itself is rendered by the goals block (6.3).
      ensureTitle().dataset.bestScore = score === null ? "" : String(score);
      goalScore = score;
      renderGoals();
    },
    setMedal(tier: Medal | null) {
      // Dataset stash mirrors setBestScore; the MEDAL row renders it (6.3).
      ensureTitle().dataset.medal = tier ?? "";
      goalMedal = tier;
      renderGoals();
    },
    setStreak(count: number | null) {
      ensureTitle();
      if (streakEl) {
        streakEl.textContent =
          count !== null && count > 0 ? `DAY ${count} STREAK` : "";
      }
    },
    setTankCard(stats: TankStatsView) {
      ensureTitle();
      if (tankNameEl) tankNameEl.textContent = stats.name;
      if (statsCardEl) renderStatsCard(stats);
    },
    setMode(twoPlayer: boolean) {
      ensureTitle(); // build the card so the elements exist
      if (modeEl) {
        modeEl.textContent = twoPlayer ? "2 PLAYERS — SPLIT SCREEN" : "1 PLAYER";
        modeEl.classList.toggle("two", twoPlayer);
      }
      renderControls(twoPlayer);
    },
    setGhost(on: boolean) {
      ensureTitle();
      if (ghostEl) {
        ghostEl.textContent = on ? "GHOST ON" : "GHOST OFF";
        ghostEl.classList.toggle("on", on);
      }
    },
    // Phase 15: series pill + track picker availability
    setChampMode(championship: boolean) {
      ensureTitle();
      if (champEl) {
        champEl.textContent = championship ? "CHAMPIONSHIP" : "SINGLE RACE";
        champEl.classList.toggle("on", championship);
      }
      if (trackSelEl) trackSelEl.classList.toggle("disabled", championship);
    },
    setChampRace(text: string | null) {
      ensureTitle();
      if (champRaceEl) champRaceEl.textContent = text ?? "";
    },
    showCountdownTag(text: string) {
      ensureCountdownTag().textContent = text;
    },
    showCountdown(text: string) {
      const el = ensureCountdown();
      setTitleBackdrop(false); // 3.4: vignette gone entirely before the blend
      // Leaving the title card: a starting race must not keep it on screen
      // (showTitle restores visibility when returning to the title).
      if (title) title.style.display = "none";
      countdownPop(el, text, text === GO_LABEL);
    },
    hideCountdown() {
      hideCountdownNow();
    },
    flashBanner(text: string) {
      if (!banner) {
        banner = document.createElement("div");
        banner.id = "screen-banner";
        root.appendChild(banner);
      }
      replayAnimation(banner, text);
    },
    toast(text: string) {
      if (!toastEl) {
        toastEl = document.createElement("div");
        toastEl.id = "screen-toast";
        // 4.3: the toast joins the panel system as a small plaque — the
        // utility class carries the chamfer/edge/fill treatment (style.css
        // sizes and positions it). The .show auto-fade below is untouched.
        toastEl.className = "chamfer-plaque";
        root.appendChild(toastEl);
      }
      replayAnimation(toastEl, text);
    },
    showResults(
      rows: ResultRow[],
      trackName: string,
      newBest?: NewBest,
      champ?: ChampResultsView,
    ) {
      const el = ensureResults();
      setTitleBackdrop(false); // results has its own .dim; never the vignette
      el.textContent = ""; // rebuild rows each race

      const card = document.createElement("div");
      card.className = "results-card";

      const h2 = document.createElement("h2");
      h2.textContent = "RACE COMPLETE";
      card.appendChild(h2);

      const track = document.createElement("div");
      track.className = "results-track";
      track.textContent = trackName;
      card.appendChild(track);

      // Phase 7: highlight records broken this race. 4.1: both badges carry
      // the .callout chip (plaque + one-shot shine sweep, style.css); the card
      // is rebuilt fresh below, so each show plays each sweep exactly once.
      if (newBest?.lap || newBest?.total) {
        const badge = document.createElement("div");
        badge.id = "screen-new-best";
        badge.className = "callout";
        const parts: string[] = [];
        if (newBest.lap) parts.push("NEW BEST LAP!");
        if (newBest.total) parts.push("NEW BEST TOTAL!");
        badge.textContent = parts.join(" · ");
        card.appendChild(badge);
      }

      // Skill-score 3.5: distinct celebration when the per-track best score
      // fell (or was first recorded). Own element + id so both callouts can
      // show together and tests can target either one.
      if (newBest?.score) {
        const scoreBadge = document.createElement("div");
        scoreBadge.id = "screen-new-best-score";
        scoreBadge.className = "callout";
        scoreBadge.textContent = "NEW BEST SCORE!";
        card.appendChild(scoreBadge);
      }

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const line = document.createElement("div");
        // 4.1 class hooks: .winner = race winner emphasis (gold ordinal +
        // brightness step), .stripe = zebra backing on every second row (a
        // build-time class, since nth-child can't be used — badges, divider
        // and standings share the card's child list).
        line.className =
          "result-row" +
          (row.isPlayer ? " player" : "") +
          (row.isPlayerTwo ? " player-two" : "") +
          (i === 0 ? " winner" : "") +
          (i % 2 === 1 ? " stripe" : "");

        const pos = document.createElement("span");
        pos.className = "result-pos";
        pos.textContent = `${i + 1}${ORDINALS[i] ?? "th"}`;

        const swatch = document.createElement("span");
        swatch.className = "result-swatch";
        swatch.style.background = row.color;

        const name = document.createElement("span");
        name.className = "result-name";
        name.textContent = row.name;

        // Reward-loop 5.3: this human's medal tier — colored CSS dot + text
        // (no assets), tier color via .gold/.silver/.bronze tokens. Absent on
        // AI/DNF rows and championship races, so callouts stay untouched.
        if (row.medal) {
          const medal = document.createElement("span");
          medal.className = `result-medal callout ${row.medal}`;
          medal.textContent = `${row.medal.toUpperCase()} MEDAL`;
          line.appendChild(medal);
        }

        // Time column: total on top, gap-to-ahead caption underneath
        // (reward-loop 5.1). The wrapper keeps .result-time's rule intact.
        const timeCol = document.createElement("span");
        timeCol.className = "result-time-col";
        const time = document.createElement("span");
        time.className = "result-time";
        time.textContent = row.time;
        timeCol.appendChild(time);
        if (row.gap) {
          const gap = document.createElement("span");
          gap.className = "result-gap callout";
          gap.textContent = row.gap;
          timeCol.appendChild(gap);
        }

        const best = document.createElement("span");
        best.className = "result-best";
        best.textContent = row.best === "—" ? "" : `best ${row.best}`;

        line.appendChild(pos);
        line.appendChild(swatch);
        line.appendChild(name);
        line.appendChild(best);
        line.appendChild(timeCol);
        card.appendChild(line);
      }

      // Phase 15: championship standings under the race result. Kept compact
      // (smaller font, tighter rows) so both tables fit on one screen.
      // 4.1: sidebar position/content unchanged — rows only gain the zebra
      // .stripe hook (players keep their accent-bar classes).
      if (champ) {
        const divider = document.createElement("div");
        divider.className = "champ-divider";
        divider.textContent = `CHAMPIONSHIP STANDINGS · AFTER RACE ${champ.afterRace}/${champ.totalRaces}`;
        card.appendChild(divider);

        for (let i = 0; i < champ.standings.length; i++) {
          const row = champ.standings[i];
          const line = document.createElement("div");
          line.className =
            "champ-row" +
            (row.isPlayer ? " player" : "") +
            (row.isPlayerTwo ? " player-two" : "") +
            (i % 2 === 1 ? " stripe" : "");

          const pos = document.createElement("span");
          pos.className = "champ-pos";
          pos.textContent = `${row.pos}.`;

          const swatch = document.createElement("span");
          swatch.className = "result-swatch";
          swatch.style.background = row.color;

          const name = document.createElement("span");
          name.className = "result-name";
          name.textContent = row.name;

          const pts = document.createElement("span");
          pts.className = "champ-pts";
          pts.textContent = `${row.points} PTS`;

          line.appendChild(pos);
          line.appendChild(swatch);
          line.appendChild(name);
          line.appendChild(pts);
          card.appendChild(line);
        }
      }

      const press = document.createElement("p");
      press.className = "press blink";
      press.textContent = champ ? champ.prompt : "PRESS R TO RESTART";
      card.appendChild(press);

      el.appendChild(card);
      // Fresh element per race, so one add is the whole one-shot; the helper
      // keeps the idiom uniform across all three cards.
      playCardEnter(card);
    },
    hideResults() {
      hideResultsNow();
    },
    // --- Phase 15: final podium -------------------------------------------------
    showPodium(view: ChampPodiumView) {
      hideResultsNow();
      const el = ensurePodium();
      setTitleBackdrop(false); // podium has its own .dim; never the vignette
      // Cover the title card completely when the series ends straight from boot
      if (title) title.style.display = "none";
      el.textContent = "";

      const card = document.createElement("div");
      card.className = "results-card podium-card";

      const h2 = document.createElement("h2");
      h2.textContent = "CHAMPIONSHIP COMPLETE";
      card.appendChild(h2);

      const sub = document.createElement("div");
      sub.className = "podium-champion-line";
      const champEntry = view.entries[0];
      const star = document.createElement("span");
      star.className = "podium-star";
      star.textContent = "★ ";
      sub.appendChild(star);
      sub.appendChild(document.createTextNode(`${champEntry.name} TAKES THE TITLE`));
      card.appendChild(sub);

      // Steps rendered 2nd / 1st / 3rd so the champion stands center + tall
      const steps = document.createElement("div");
      steps.className = "podium-steps";
      const layout: Array<{ entryIdx: number; cls: "gold" | "silver" | "bronze" }> = [
        { entryIdx: 1, cls: "silver" },
        { entryIdx: 0, cls: "gold" },
        { entryIdx: 2, cls: "bronze" },
      ];
      for (const { entryIdx, cls } of layout) {
        const entry = view.entries[entryIdx];
        if (!entry) continue;
        const step = document.createElement("div");
        step.className = `podium-step ${cls}` + (entryIdx === 0 ? " champion" : "");

        const pos = document.createElement("div");
        pos.className = "podium-pos";
        pos.textContent = ["1ST", "2ND", "3RD"][entry.pos - 1] ?? `${entry.pos}TH`;

        const swatch = document.createElement("span");
        swatch.className = "result-swatch";
        swatch.style.background = entry.color;

        const name = document.createElement("div");
        name.className = "podium-name";
        name.textContent = entry.name;

        const pts = document.createElement("div");
        pts.className = "podium-pts";
        pts.textContent = `${entry.points} PTS · ${entry.wins} WIN${entry.wins === 1 ? "" : "S"}`;

        step.appendChild(pos);
        step.appendChild(swatch);
        step.appendChild(name);
        step.appendChild(pts);
        if (entryIdx === 0) {
          const crown = document.createElement("div");
          crown.className = "podium-crown";
          crown.textContent = "★ CHAMPION ★";
          step.appendChild(crown);
        }
        steps.appendChild(step);
      }
      card.appendChild(steps);

      // Full final table (4th place included) — same zebra hook as the
      // standings sidebar (4.1)
      for (let i = 0; i < view.entries.length; i++) {
        const entry = view.entries[i];
        const line = document.createElement("div");
        line.className =
          "champ-row" +
          (entry.isPlayer ? " player" : "") +
          (entry.isPlayerTwo ? " player-two" : "") +
          (i % 2 === 1 ? " stripe" : "");
        const pos = document.createElement("span");
        pos.className = "champ-pos";
        pos.textContent = `${entry.pos}.`;
        const swatch = document.createElement("span");
        swatch.className = "result-swatch";
        swatch.style.background = entry.color;
        const name = document.createElement("span");
        name.className = "result-name";
        name.textContent = entry.name;
        const meta = document.createElement("span");
        meta.className = "champ-meta";
        meta.textContent = `${entry.time} · ${entry.wins}W`;
        const pts = document.createElement("span");
        pts.className = "champ-pts";
        pts.textContent = `${entry.points} PTS`;
        line.appendChild(pos);
        line.appendChild(swatch);
        line.appendChild(name);
        line.appendChild(meta);
        line.appendChild(pts);
        card.appendChild(line);
      }

      const press = document.createElement("p");
      press.className = "press blink";
      press.textContent = "PRESS ENTER FOR TITLE · ESC ABANDONS";
      card.appendChild(press);

      el.appendChild(card);
      playCardEnter(card); // one-shot podium entrance (see showResults)
    },
    showPaused() {
      if (!paused) {
        paused = document.createElement("div");
        paused.id = "screen-paused";
        paused.className = "screen-overlay dim";
        const card = document.createElement("div");
        card.className = "results-card";
        const h2 = document.createElement("h2");
        h2.textContent = "PAUSED";
        const press = document.createElement("p");
        press.className = "press blink";
        press.textContent = "P / ESC RESUME · R RESTART";
        card.appendChild(h2);
        card.appendChild(press);
          paused.appendChild(card);
        root.appendChild(paused);
      }
      paused.style.display = "";
      // 5.2 entrance pass: the pause card joins the shared card entrance so
      // pause never hard-cuts in (and re-pausing replays it). It is built as
      // .results-card, so the shared child-stagger rules reach its rows too.
      const pauseCard = paused.querySelector<HTMLElement>(".results-card");
      if (pauseCard) playCardEnter(pauseCard);
    },
    hidePaused() {
      if (paused) paused.style.display = "none";
    },
  };
}

const ORDINALS = ["st", "nd", "rd"] as const;
