// src/ui/overlays.ts — transient overlay builders: Pause menu and the key
// remap capture screen (spec §4 Options, reachable from Title and Pause).
// Overlays ride SceneManager's overlay stack; they are never scenes.
import { el, menu, onMenuKeys, PLAYER_COLORS } from "./kit";
import type { MenuController } from "./kit";
import type { Mapper } from "../input/mapper";
import type { Action, EventTargetLike, Keymap } from "../input/keyboard";

const ACTIONS: readonly Action[] = ["attack", "jump", "defend", "up", "down", "left", "right"];

function storage(): Storage | undefined {
  return typeof localStorage === "undefined" ? undefined : localStorage;
}

/** Pause overlay carrier: the root rides SceneManager's overlay stack, the
 * cursor is exposed for gamepad navigation (polled by the battle scene), and
 * dispose() detaches the overlay's document key + pointer listeners. */
export interface PauseOverlay {
  root: HTMLElement;
  cursor: MenuController;
  dispose(): void;
}

/**
 * Pause overlay on the shared kit menu() controller (design D6, battle-hud
 * spec): RESUME is selected from construction, keyboard (remap-aware keymaps)
 * moves/confirms, click activates. RESUME and the pause key itself (handled by
 * the battle scene's togglePause close path) both resume; REMAP and QUIT keep
 * their behavior. MUTE calls ctx.audio.toggleMute() — persistence lives in
 * audio.ts under exactly tiny.muted — and the label reflects the state
 * (initial paint from isMuted, then from toggleMute's return).
 */
export function buildPauseOverlay(deps: {
  audio: { toggleMute(): boolean; isMuted?(): boolean };
  onResume(): void;
  onRemap(): void;
  onQuit(): void;
  /** Shared mapper's effective keymaps (design D3) so remaps drive the menu. */
  keymaps?: Keymap[];
}): PauseOverlay {
  const root = el("div", { cls: "overlay pause" });
  root.appendChild(el("div", { cls: "panel-title", text: "PAUSED" }));

  const paintMute = (muted: boolean): void => {
    items[2]!.textContent = `SOUND: ${muted ? "OFF" : "ON"}`;
  };
  const items = [
    el("div", { cls: "card action", text: "RESUME" }),
    el("div", { cls: "card action", text: "REMAP" }),
    el("div", { cls: "card action", text: "SOUND: ON" }),
    el("div", { cls: "card action", text: "QUIT TO MENU" }),
  ];
  paintMute(deps.audio.isMuted?.() ?? false);

  const cursor = menu(items, (i) => {
    if (i === 0) deps.onResume();
    else if (i === 1) deps.onRemap();
    else if (i === 2) paintMute(deps.audio.toggleMute());
    else deps.onQuit();
  });
  for (const item of items) root.appendChild(item);

  // Any human's keys drive the menu (battle-hud spec: escapable/resumable
  // from every device); slots 0..3 = the mapper's human slot universe.
  const disposeKeys = onMenuKeys(globalThis.document, [0, 1, 2, 3], (_slot, action) => {
    if (action === "up") cursor.move(-1);
    else if (action === "down") cursor.move(+1);
    else if (action === "attack") cursor.activate();
  }, deps.keymaps);

  return {
    root,
    cursor,
    dispose() {
      disposeKeys();
      cursor.dispose();
    },
  };
}

/**
 * Remap capture overlay: pick a player, then an action; the next keydown
 * binds into the CALLER'S mapper (design D3 — the shared boot instance), so
 * gameplay/menus/Controls see the change immediately with no reload. The
 * duplicate guard is unchanged: cross-slot duplicate codes are flagged inline
 * via mapper.duplicateErrors() evaluated on the final state (the mapper's
 * rule releases the old claims within the slot; cross-slot dupes only warn).
 * Close discards nothing — every successful bind persists immediately under
 * tiny.bindings.v1.
 */
export function buildRemapOverlay(handlers: { onClose(): void }, mapper: Mapper): HTMLElement {
  const root = el("div", { cls: "overlay remap" });
  const store = storage();

  const status = el("div", { cls: "hint", text: "Pick player, then action; press a key to bind." });
  let selectedSlot = 0;

  const playerRow = el("div", { cls: "menu-row" });
  const playerBtns = PLAYER_COLORS.map((color, i) => {
    const btn = el("div", {
      cls: "card action",
      text: `P${i + 1}`,
      onClick: () => {
        selectedSlot = i;
        paint();
      },
    });
    playerRow.appendChild(btn);
    return btn;
  });

  const actionRow = el("div", { cls: "menu-row" });
  let pendingAction: Action | null = null;
  const capture = (ev: Event): void => {
    const code = (ev as KeyboardEvent).code;
    if (typeof code !== "string" || code === "Escape") return;
    ev.preventDefault();
    if (pendingAction === null) return;
    mapper.remap(selectedSlot, pendingAction, code);   // bind into the shared mapper
    pendingAction = null;
    paint();                                           // status shows the final bindings
    const dups = mapper.duplicateErrors();             // unchanged guard, final state
    if (dups.length > 0) status.textContent += ` ⚠ ${dups.join("; ")}`;
    if (store !== undefined) mapper.persistBindings(store);
  };

  for (const action of ACTIONS) {
    actionRow.appendChild(
      el("div", {
        cls: "card action",
        text: action.toUpperCase(),
        onClick: () => {
          pendingAction = action;
          status.textContent = `Press a key for P${selectedSlot + 1} ${action}…`;
        },
      }),
    );
  }

  function paint(): void {
    for (const [i, btn] of playerBtns.entries()) {
      btn.classList.toggle("selected", i === selectedSlot);
      btn.style.borderColor = PLAYER_COLORS[i] ?? "#fff";
    }
    const bound = mapper.bindings()[selectedSlot];
    status.textContent =
      `P${selectedSlot + 1}: ` +
      ACTIONS.map((a) => `${a}=${bound?.[a] ?? "-"}`).join(" ");
  }

  const closeBtn = el("div", { cls: "card action", text: "CLOSE", onClick: () => {
    globalThis.document.removeEventListener("keydown", capture);
    handlers.onClose();
  } });

  root.append(playerRow, actionRow, status, closeBtn);
  globalThis.document.addEventListener("keydown", capture);
  return root;
}

/** Keydown disposer helper shared by battle-scene global keys. */
export function onDocumentKeys(target: EventTargetLike, fn: (ev: KeyboardEvent) => void): () => void {
  const listener = (ev: unknown): void => fn(ev as KeyboardEvent);
  target.addEventListener("keydown", listener);
  return () => target.removeEventListener?.("keydown", listener);
}
