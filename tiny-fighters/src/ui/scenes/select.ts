// src/ui/scenes/select.ts — 6-portrait grid, per-player join/team/confirm.
// Join = that player's Attack; cycle team Independent→Red→Blue on Defend;
// confirm with Jump. Duplicate picks allowed. Bots auto-fill the
// remaining 8-slot roster from cycling archetypes.
//
// D4 / match-setup-screens spec: every joined player drives their own cursor
// over the 3×2 grid (their direction keys move it, their pick follows), each
// cell blits a portrait from the fighters atlas preloaded at boot (magenta
// fallback when the atlas or frame is missing), pointer clicks join the NEXT
// FREE human slot (re-picking the lowest-numbered joined player once every
// human is in), per-cell owner marks show every owner of duplicate picks, and
// confirm is gated on at least one human being joined.
import { CHAR_IDS, PLAYER_COLORS, TEAM_COLORS, el, onMenuKeys } from "../kit";
import type { Scene, SceneCtx } from "../scene-manager";
import type { Atlas } from "../../render/types";
import { cycleTeam, freshSlots, type MatchSetup, type SelectSlot } from "../flow";
import { createPadJoinWatcher, type PadJoinWatcher } from "../../input/pad-join";
import { systemSnapshot } from "../../input/gamepad";
import type { SnapshotProvider } from "../../input/gamepad";
import type { Action } from "../../input/keyboard";

const HUMAN_SLOTS = [0, 1, 2, 3];
const GRID_COLS = 3; // 6 archetypes laid out as a 3-wide × 2-row grid
const GRID_ROWS = 2;

export function createSelectScene(): Scene {
  const root = el("div", { cls: "scene select" });
  let ctx: SceneCtx | undefined;
  let disposeKeys: (() => void) | null = null;
  let setup: MatchSetup | null = null;
  let slots: SelectSlot[] = freshSlots();
  /** Per-human-slot cursor cell index; reset to the slot's roster-order
   * default archetype whenever join state is reset (slot i → cell i%6). */
  let cursors: number[] = defaultCursors();
  let watcher: PadJoinWatcher | null = null;
  let watcherPadCount = -1;
  /** Portrait blits are attempted on every enter until one succeeds — the
   * atlas may only arrive via a later ctx (or never → magenta fallback). */
  const portraitDone: boolean[] = CHAR_IDS.map(() => false);

  const heading = el("div", { cls: "panel-title", text: "CHARACTER SELECT" });
  const grid = el("div", { cls: "char-grid" });
  const chipsRow = el("div", { cls: "chips" });
  const hint = el("div", {
    cls: "hint",
    text: "Directions move your cursor · Attack join/un-join · Defend team · Jump confirm · duplicates OK",
  });
  /** No-humans gate (match-setup-screens spec): visible while nobody has
   * joined, so a blocked confirm attempt always finds the guidance shown. */
  const joinGate = el("div", {
    cls: "hint join-gate",
    text: "NO PLAYERS JOINED — press ATTACK to join first",
  });

  function defaultCursors(): number[] {
    return HUMAN_SLOTS.map((s) => s % CHAR_IDS.length);
  }

  const cellParts = CHAR_IDS.map((id, i) => {
    const cell = el("div", { cls: "char-cell", onClick: () => pointerJoin(i) });
    const portrait = el("canvas", { cls: "portrait" });
    const name = el("span", { cls: "char-name", text: id });
    const marks = el("span", { cls: "cell-marks" });
    cell.appendChild(portrait);
    cell.appendChild(name);
    cell.appendChild(marks);
    grid.appendChild(cell);
    return { cell, portrait, marks };
  });
  const cells = cellParts.map((p) => p.cell);

  /** One cursor overlay per human slot: colored border + P# tag (D4). Lives
   * inside whichever grid cell its player currently points at. */
  const cursorEls = HUMAN_SLOTS.map((slot) => {
    const c = el("span", { cls: `player-cursor p${slot + 1}`, text: `P${slot + 1}` });
    const color = PLAYER_COLORS[slot] ?? "#fff";
    c.style.borderColor = color;
    c.style.color = color;
    // Stagger shared-cell cursors horizontally so duplicates stay legible.
    c.style.right = `${0.25 + slot * 1.9}rem`;
    return c;
  });

  const chipEls = HUMAN_SLOTS.map((slot) => {
    const chip = el("span", { cls: "chip", text: `P${slot + 1}` });
    chipsRow.appendChild(chip);
    return chip;
  });

  const confirmBtn = el("div", {
    cls: "card action",
    text: "CONFIRM",
    onClick: () => confirm(),
  });

  function setCursor(slot: number, cellIndex: number): void {
    const c = Math.max(0, Math.min(CHAR_IDS.length - 1, cellIndex));
    cursors[slot] = c;
    slots[slot]!.charId = CHAR_IDS[c]!; // the pick follows the cursor
  }

  /** Direction keys move the player's cursor, clamped to the 3×2 grid. */
  function moveCursor(slot: number, dir: "up" | "down" | "left" | "right"): void {
    const idx = cursors[slot] ?? 0;
    const col = idx % GRID_COLS;
    const row = Math.floor(idx / GRID_COLS);
    const c = dir === "left" ? Math.max(0, col - 1)
      : dir === "right" ? Math.min(GRID_COLS - 1, col + 1) : col;
    const r = dir === "up" ? Math.max(0, row - 1)
      : dir === "down" ? Math.min(GRID_ROWS - 1, row + 1) : row;
    setCursor(slot, r * GRID_COLS + c);
  }

  /**
   * Pointer joining (match-setup-screens spec): a click on a character cell
   * joins the NEXT FREE human slot; once every human slot is joined, clicks
   * re-pick for the lowest-numbered joined player. Never hardwired to P1.
   */
  function pointerJoin(cellIndex: number): void {
    const slot = HUMAN_SLOTS.find((s) => !slots[s]!.joined)
      ?? HUMAN_SLOTS.find((s) => slots[s]!.joined);
    if (slot === undefined) return;
    slots[slot]!.joined = true;
    setCursor(slot, cellIndex);
    paint();
  }

  function paint(): void {
    // Owner marks: one per joined owner, so duplicate picks show every owner.
    for (const [i, id] of CHAR_IDS.entries()) {
      const marks = cellParts[i]!.marks;
      marks.innerHTML = "";
      for (const slot of HUMAN_SLOTS) {
        const s = slots[slot]!;
        if (!s.joined || s.charId !== id) continue;
        const mark = el("span", { cls: `owner-mark p${slot + 1}`, text: `P${slot + 1}` });
        const color = PLAYER_COLORS[slot] ?? "#fff";
        mark.style.color = color;
        mark.style.borderColor = color;
        marks.appendChild(mark);
      }
    }
    // Per-player cursors ride their player's cell while joined.
    for (const slot of HUMAN_SLOTS) {
      const cur = cursorEls[slot]!;
      cur.parentElement?.removeChild(cur);
      if (slots[slot]!.joined) cells[cursors[slot] ?? 0]!.appendChild(cur);
    }
    // Chips continuously show `P# · pick · team` in the player's color.
    for (const [i, slot] of slots.entries()) {
      const chipEl = chipEls[i];
      if (chipEl === undefined) continue;
      if (!slot.joined) {
        chipEl.style.display = "none";
        continue;
      }
      chipEl.style.display = "";
      chipEl.style.borderColor = PLAYER_COLORS[i] ?? "#fff";
      chipEl.style.color = TEAM_COLORS[slot.team];
      chipEl.textContent = `P${i + 1} · ${slot.charId} · ${slot.team}`;
    }
    for (const [i, id] of CHAR_IDS.entries()) {
      const picks = slots.filter((s) => s.charId === id && s.joined);
      const cell = cells[i]!;
      cell.classList.toggle("picked", picks.length > 0);
      cell.dataset.pickedBy = picks.map((p) => `P${slots.indexOf(p) + 1}`).join(",");
    }
    const anyJoined = slots.some((s) => s.joined);
    joinGate.style.display = anyJoined ? "none" : "";
  }

  /** Blit `<charId>_idle` from the preloaded fighters atlas into each cell's
   * portrait canvas (once). Missing atlas/frame → §4 policy: magenta box. */
  function paintPortraits(): void {
    const atlas: Atlas | null = ctx?.fighters ?? null;
    for (const [i, id] of CHAR_IDS.entries()) {
      if (portraitDone[i]) continue;
      const { cell, portrait } = cellParts[i]!;
      let ok = false;
      if (atlas !== null) {
        try {
          const f = atlas.frame(`${id}_idle`);
          const canvas = portrait as HTMLCanvasElement;
          canvas.width = f.w;
          canvas.height = f.h;
          const g = canvas.getContext("2d");
          if (g !== null) {
            g.drawImage(atlas.image, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
            ok = true;
          }
        } catch {
          ok = false;
        }
      }
      portrait.style.display = ok ? "" : "none";
      cell.classList.toggle("portrait-fallback", !ok);
      portraitDone[i] = ok;
    }
  }

  function handle(slot: number, action: Action): void {
    const s = slots[slot];
    if (s === undefined) return;
    if (!s.joined) {
      if (action === "attack") s.joined = true; // cursor sits on the slot's roster default
      paint();
      return;
    }
    if (action === "defend") s.team = cycleTeam(s.team);
    else if (action === "jump") confirm();
    // Attack while joined toggles back out (un-join).
    else if (action === "attack") {
      s.joined = false;
      if (setup !== null) delete setup.padsBySlot[slot];
    }
    // Direction keys steer this player's own cursor — pick follows.
    else moveCursor(slot, action);
    paint();
  }
  function confirm(): void {
    if (ctx === undefined || setup === null) return;
    // Flow gate (match-setup-screens spec): never advance before a join.
    if (!slots.some((s) => s.joined)) {
      paint(); // keeps the join-with-ATTACK guidance on screen
      return;
    }
    // Battle builds SlotConfig[] itself; we hand over the live join state.
    setup.selectSlots = slots.map((s) => ({ ...s }));
    ctx.goto("stage-select", setup);
  }

  /**
   * Watcher span = raw getGamepads() length, NOT the connected-pad count:
   * the array is sparse (null holes for disconnected indices), so providers
   * stay positional and the watcher reports true pad indices even when index
   * 0 is absent (pad 1 must not silently become unreachable).
   */
  function padSpan(): number {
    const nav = globalThis.navigator;
    if (
      typeof nav === "object" && nav !== null && "getGamepads" in nav &&
      typeof nav.getGamepads === "function"
    ) {
      return nav.getGamepads().length;
    }
    return 0;
  }

  function ensureWatcher(): void {
    const count = padSpan();
    if (count === watcherPadCount) return;
    watcherPadCount = count;
    watcher = createPadJoinWatcher(
      Array.from({ length: count }, (_, i): SnapshotProvider => () => systemSnapshot(i)),
    );
  }

  /** First open human slot (not yet joined) takes the pad. */
  function joinPad(padIndex: number): void {
    if (setup === null) return;
    if (Object.values(setup.padsBySlot).includes(padIndex)) return; // pad already owns a slot
    const slot = HUMAN_SLOTS.find((s) => !slots[s]!.joined);
    if (slot === undefined) return;
    slots[slot]!.joined = true;
    setup.padsBySlot[slot] = padIndex;
    paint();
  }

  return {
    root,
    enter(c) {
      ctx = c ?? ctx;
      const arg = c?.gotoArg as MatchSetup | undefined;
      if (arg !== undefined) {
        setup = arg;
        slots = freshSlots(); // fresh join state on every arrival
        cursors = defaultCursors(); // …including cursor positions
        // Pad claims are join state too: a rematch handing back the SAME setup
        // object must not leave stale padsBySlot entries — joinPad's
        // includes-check would refuse a pad that joined the previous match.
        arg.padsBySlot = {};
      }
      if (root.children.length === 0) {
        root.appendChild(heading);
        root.appendChild(grid);
        root.appendChild(chipsRow);
        root.appendChild(hint);
        root.appendChild(joinGate);
        root.appendChild(confirmBtn);
      }
      paintPortraits();
      paint();
      ensureWatcher();
      disposeKeys = onMenuKeys(globalThis.document, HUMAN_SLOTS, handle, ctx?.bindings?.bindings());
    },
    exit() {
      disposeKeys?.();
      disposeKeys = null;
    },
    update() {
      ensureWatcher();
      if (watcher === null) return;
      for (const pad of watcher.poll()) joinPad(pad);
    },
  };
}
