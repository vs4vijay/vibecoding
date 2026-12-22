// src/ui/kit.ts — DOM-overlay building blocks shared by all scenes.
// Menu navigation keys are per-player keymaps (spec §4 table): P1's Attack is
// Comma etc., so every scene listens on the document and resolves codes through
// the resolved keymap set.
import { DEFAULT_KEYMAPS } from "../input/keyboard";
import type { Action, EventTargetLike, Keymap } from "../input/keyboard";
import { PAD_ATTACK_BUTTON, systemPadSpan, systemSnapshot } from "../input/gamepad";
import type { GamepadSnapshot, SnapshotProvider } from "../input/gamepad";

export const CHAR_IDS = [
  "brawler", "swordsman", "fire-caster", "ice-caster", "ninja", "support-mage",
] as const;

export const TEAM_ORDER: readonly Team[] = ["independent", "red", "blue"];
type Team = import("../sim/types").Team;

export const TEAM_COLORS: Record<Team, string> = {
  independent: "#9AA0A6",
  red: "#E23B3B",
  blue: "#4A6FE3",
};

export const PLAYER_COLORS = ["#FFD24A", "#7BD66F", "#5AB4E8", "#F28CB1"] as const;

// Palette pairing (design D7): these TS constants mirror the :root tokens in
// src/ui/styles.css. Canvas 2D and inline styles need real strings, and a
// single source would need getComputedStyle round-trips — so the values are
// paired by comment and must be edited together:
//   PLAYER_COLORS[0..3] ↔ var(--p1)..var(--p4)  (PLAYER_COLORS[0] === --gold)
//   TEAM_COLORS.red / blue ↔ var(--team-red) / var(--team-blue)
//   TEAM_COLORS.independent ↔ the .seed color in styles.css (no token)

/**
 * Document-level keydown listener → per-slot semantic actions.
 * Returns the disposer; scenes register one and remove it on exit.
 *
 * `keymaps` (design D3): pass the shared mapper's `bindings()` so remapped
 * keys drive menu navigation. When omitted, the factory DEFAULT_KEYMAPS with
 * the P1+P3 Quote/Enter fallback is used — the exact resolveKeymaps rule —
 * so bare scenes without a SceneCtx behave as before.
 */
export function onMenuKeys(
  target: EventTargetLike,
  humanSlots: number[],
  handler: (slot: number, action: Action) => void,
  keymaps?: Keymap[],
): () => void {
  const maps: Keymap[] = keymaps ?? DEFAULT_KEYMAPS.map((m) => ({ ...m }));
  // P3 fallback mirrors resolveKeymaps so menus work identically in battle.
  // Only for the built-in defaults: mapper keymaps arrive pre-resolved.
  if (keymaps === undefined && humanSlots.includes(0) && humanSlots.includes(2)) {
    delete maps[2]!.Comma;
    delete maps[2]!.Slash;
    maps[2]!.Quote = "jump";
    maps[2]!.Enter = "defend";
  }
  const byCode = new Map<string, { slot: number; action: Action }>();
  for (const slot of humanSlots) {
    const map = maps[slot];
    if (map === undefined) continue;
    for (const [code, action] of Object.entries(map)) {
      // Duplicate codes across slots keep the FIRST claimant — P3's `,` stays
      // P1's attack until the resolveKeymaps fallback applies.
      if (!byCode.has(code)) byCode.set(code, { slot, action });
    }
  }
  const fn = (ev: unknown): void => {
    const code = (ev as KeyboardEvent).code;
    if (typeof code !== "string") return;
    const hit = byCode.get(code);
    if (hit === undefined) return;
    handler(hit.slot, hit.action);
  };
  target.addEventListener("keydown", fn);
  return () => target.removeEventListener?.("keydown", fn);
}

/** Shared menu-cursor controller (design D2, menu-navigation spec).
 * Owns the cursor over `items`, keeps exactly one item painted with
 * `.selected` at all times (from construction — never zero selected), and
 * syncs pointer hover into the same cursor so there is no separate hover
 * state. Keyboard/gamepad routing stays with the scene: map up/down/attack
 * through `onMenuKeys` onto move()/activate() (pass the shared mapper's
 * keymaps from SceneCtx so remaps drive menus). */
export interface MenuController {
  /** Index of the currently selected item. */
  readonly cursor: number;
  /** Move the cursor `delta` items; clamped to the first/last item. */
  move(delta: number): void;
  /** Select item `i` (clamped to range); pointer hover routes here. */
  setCursor(i: number): void;
  /** Invoke the activate callback for the currently selected item. */
  activate(): void;
  /** Detach the controller's pointer listeners from the items. */
  dispose(): void;
}

/**
 * Build a menu controller over already-created item elements. Click on an
 * item selects it and activates it — exactly as if attack were pressed while
 * it was selected — so scenes should not add their own per-item click
 * handlers. `onActivate(index)` receives the selected index.
 */
export function menu(
  items: readonly HTMLElement[],
  onActivate: (index: number) => void,
): MenuController {
  const count = items.length;
  let cursor = 0;
  const paint = (): void => {
    for (const [i, item] of items.entries()) item.classList.toggle("selected", i === cursor);
  };
  const setCursor = (i: number): void => {
    if (count === 0) return;
    cursor = Math.min(count - 1, Math.max(0, i));
    paint();
  };
  const activate = (): void => {
    if (count === 0) return;
    onActivate(cursor);
  };
  const removers: Array<() => void> = [];
  for (const [i, item] of items.entries()) {
    const onEnter = (): void => setCursor(i);
    const onClick = (): void => {
      setCursor(i);
      activate();
    };
    item.addEventListener("pointerenter", onEnter);
    item.addEventListener("click", onClick);
    removers.push(() => {
      item.removeEventListener?.("pointerenter", onEnter);
      item.removeEventListener?.("click", onClick);
    });
  }
  paint(); // visible selection from construction (menu-navigation spec)
  return {
    get cursor() {
      return cursor;
    },
    move(delta) {
      setCursor(cursor + delta);
    },
    setCursor,
    activate,
    dispose() {
      for (const remove of removers) remove();
    },
  };
}

// --- gamepad menu navigation (design D2, menu-navigation spec) ---------------

const PAD_DEFEND_BUTTON = 1; // standard mapping B (mirrors gamepad.ts source)
const PAD_DPAD_UP = 12;
const PAD_DPAD_DOWN = 13;
const PAD_DPAD_LEFT = 14;
const PAD_DPAD_RIGHT = 15;
const PAD_DEAD_ZONE = 0.5; // mirrors gamepad.ts DEAD_ZONE
const PAD_MENU_INITIAL_DELAY_MS = 400;
const PAD_MENU_REPEAT_MS = 150;

/** Callbacks a scene wires onto its menu controller. `back` is omitted on
 * screens with no back (Title is the only one — match-setup-screens spec). */
export interface PadMenuNavHandlers {
  /** Cursor shift: d-pad/stick down or right = +1, up or left = −1. */
  move(delta: number): void;
  /** Attack (X) rising edge confirms. */
  confirm(): void;
  /** Defend (B) rising edge backs out where the screen allows. */
  back?(): void;
}

export interface PadMenuNavigator {
  /**
   * Poll once per scene update(). `justJoined`: pad indices that pad-join
   * claimed THIS poll (design risk note) — their edges are still latched so a
   * held button cannot fire later, but all callbacks are suppressed for that
   * poll, so one attack press can't both join and confirm.
   */
  poll(dtMs: number, justJoined?: readonly number[]): void;
}

/**
 * Poll-based gamepad menu navigator (design D2): d-pad/left-stick edges move
 * the cursor with an initial delay + repeat cadence, attack confirms, defend
 * backs. Reads the same raw `systemSnapshot` pads battle and pad-join poll.
 * Pass `providers` to pin pad sources (tests); omit to follow the live pads.
 * Every connected pad drives the same shared cursor.
 */
export function padMenuNavigator(
  handlers: PadMenuNavHandlers,
  providers?: readonly SnapshotProvider[],
): PadMenuNavigator {
  interface PadState {
    delta: number; // held direction (net −1/0/+1); 0 = none
    timer: number; // ms until the next repeat fires
    attack: boolean;
    defend: boolean;
  }
  const pads: PadState[] = [];
  const snapAt = (i: number): GamepadSnapshot | null | undefined =>
    providers !== undefined ? providers[i]?.() : systemSnapshot(i);
  const padCount = (): number => providers !== undefined ? providers.length : systemPadSpan();

  return {
    poll(dtMs, justJoined) {
      const count = Math.max(padCount(), pads.length);
      for (let i = 0; i < count; i++) {
        const snap = snapAt(i);
        const st = pads[i] ?? (pads[i] = { delta: 0, timer: 0, attack: false, defend: false });
        if (snap === null || snap === undefined) {
          // Pad gone: forget its held state so a reconnect starts clean.
          st.delta = 0;
          st.timer = 0;
          st.attack = false;
          st.defend = false;
          continue;
        }
        const ignored = justJoined?.includes(i) === true;
        const btn = (idx: number): boolean => {
          const b = snap.buttons?.[idx];
          if (b === undefined) return false;
          return b.pressed === true || (b.value !== undefined && b.value >= PAD_DEAD_ZONE);
        };
        const axis = (v: number | undefined): number =>
          v !== undefined && Number.isFinite(v)
            ? v > PAD_DEAD_ZONE ? 1 : v < -PAD_DEAD_ZONE ? -1 : 0
            : 0;
        // Stick axes + d-pad combined then clamped (down/right = +1); opposing
        // cardinals cancel, like opposing keys on one keyboard.
        const raw = axis(snap.axes?.[1]) + axis(snap.axes?.[0])
          + (btn(PAD_DPAD_DOWN) ? 1 : 0) - (btn(PAD_DPAD_UP) ? 1 : 0)
          + (btn(PAD_DPAD_RIGHT) ? 1 : 0) - (btn(PAD_DPAD_LEFT) ? 1 : 0);
        const delta = Math.max(-1, Math.min(1, raw));
        if (delta !== 0) {
          if (delta !== st.delta) {
            // Fresh press (or direction change): fire once, arm the delay.
            st.delta = delta;
            st.timer = PAD_MENU_INITIAL_DELAY_MS;
            if (!ignored) handlers.move(delta);
          } else {
            st.timer -= dtMs;
            if (st.timer <= 0) {
              st.timer += PAD_MENU_REPEAT_MS;
              if (!ignored) handlers.move(delta);
            }
          }
        } else {
          st.delta = 0;
          st.timer = 0;
        }
        const attack = btn(PAD_ATTACK_BUTTON);
        if (attack && !st.attack && !ignored) handlers.confirm();
        st.attack = attack;
        const defend = btn(PAD_DEFEND_BUTTON);
        if (defend && !st.defend && handlers.back !== undefined && !ignored) handlers.back();
        st.defend = defend;
      }
    },
  };
}

export interface ElOpts {
  cls?: string;
  text?: string;
  html?: string;
  onClick?: () => void;
}

/** Create an element with optional class/text/html/click handler. */
export function el(tag: string, opts: ElOpts = {}): HTMLElement {
  const e = globalThis.document.createElement(tag);
  if (opts.cls !== undefined) e.className = opts.cls;
  if (opts.text !== undefined) e.textContent = opts.text;
  if (opts.html !== undefined) e.innerHTML = opts.html;
  e.addEventListener("click", () => opts.onClick?.());
  return e;
}

/** Panel with heading + content column; returns root and body refs. */
export function panel(title: string, subtitle?: string): { root: HTMLElement; body: HTMLElement } {
  const root = el("div", { cls: "panel" });
  const h = el("div", { cls: "panel-title", text: title });
  root.appendChild(h);
  if (subtitle !== undefined) root.appendChild(el("div", { cls: "panel-sub", text: subtitle }));
  const body = el("div", { cls: "panel-body" });
  root.appendChild(body);
  return { root, body };
}
