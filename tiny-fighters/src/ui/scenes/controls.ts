// src/ui/scenes/controls.ts — Controls reference (per-player keymaps + gamepad
// mapping, REMAP opens the capture overlay) and the About panel. Both pop back
// to title on Defend/Esc; the pop is suppressed while an overlay (remap
// capture) is open so binding capture keys can't navigate away.
// Rows render the shared boot mapper's EFFECTIVE bindings (design D3,
// custom-bindings spec: defaults merged with persisted remaps — never only the
// factory table), and every entry that differs from DEFAULT_KEYMAPS carries a
// visible "customized" mark. The table refreshes on enter and after the remap
// overlay closes so it always shows what is really in effect.
import { el, onMenuKeys } from "../kit";
import { DEFAULT_KEYMAPS } from "../../input/keyboard";
import { buildRemapOverlay } from "../overlays";
import type { Scene, SceneCtx } from "../scene-manager";

const ACTION_LABELS: Record<string, string> = {
  attack: "Attack", jump: "Jump", defend: "Defend",
  up: "Up", down: "Down", left: "Left", right: "Right",
};

/** Shared behavior: Defend or Esc pops the scene, unless an overlay is open. */
function popOnBack(ctxRef: { ctx?: SceneCtx }, register: (fn: () => void) => void): () => void {
  const back = (): void => {
    const ctx = ctxRef.ctx;
    if (ctx === undefined || ctx.sm.overlayOpen) return;
    ctx.sm.pop();
  };
  const keys = onMenuKeys(globalThis.document, [0], (_slot, action) => {
    if (action === "defend") back();
  }, ctxRef.ctx?.bindings?.bindings());
  const onEsc = (ev: Event): void => {
    if ((ev as KeyboardEvent).code === "Escape") back();
  };
  globalThis.document.addEventListener("keydown", onEsc);
  register(() => {
    keys();
    globalThis.document.removeEventListener("keydown", onEsc);
  });
  return back;
}

export function createControlsScene(): Scene {
  const root = el("div", { cls: "scene controls" });
  const ctxRef: { ctx?: SceneCtx } = {};
  let dispose: (() => void) | null = null;

  const table = el("div", { cls: "controls-table" });
  const gamepadHint = el("div", {
    cls: "hint",
    text: "Gamepad (standard mapping): X = Attack · A = Jump · B = Defend · left stick / dpad = move. Press Attack on a pad in Character Select to join.",
  });

  /** Rebuild the per-player rows from the shared mapper's effective bindings
   * (falls back to the factory table only when no SceneCtx is available, e.g.
   * bare unit tests). Entries that differ from DEFAULT_KEYMAPS are marked. */
  function rebuild(): void {
    for (const child of [...table.children]) child.remove();
    const maps = ctxRef.ctx?.bindings?.bindings() ?? DEFAULT_KEYMAPS;
    maps.forEach((map, slot) => {
      const row = el("div", { cls: "controls-row" });
      row.appendChild(el("div", { cls: "controls-player", text: `P${slot + 1}` }));
      const binds = el("div", { cls: "controls-binds" });
      for (const [code, action] of Object.entries(map)) {
        const custom = DEFAULT_KEYMAPS[slot]?.[code] !== action;
        const bind = el("span", {
          cls: custom ? "bind customized" : "bind",
          text: `${code} = ${ACTION_LABELS[action] ?? action}`,
        });
        if (custom) bind.appendChild(el("span", { cls: "chip customized-mark", text: "customized" }));
        binds.appendChild(bind);
      }
      row.appendChild(binds);
      table.appendChild(row);
    });
    table.appendChild(gamepadHint);
  }

  const remapBtn = el("div", { cls: "card action", text: "REMAP KEYS" });
  remapBtn.addEventListener("click", () => {
    const ctx = ctxRef.ctx;
    if (ctx === undefined) return;
    // The shared mapper (design D3): binds mutate live bindings and persist.
    ctx.sm.overlay(buildRemapOverlay({
      onClose: () => {
        ctx.sm.closeOverlay();
        rebuild();   // overlay mutated the live bindings — show the new state
      },
    }, ctx.bindings));
  });

  return {
    root,
    enter(c) {
      if (c !== undefined) ctxRef.ctx = c;   // re-enter without ctx keeps the old one
      const back = popOnBack(ctxRef, (fn) => { dispose = fn; });
      if (root.children.length === 0) {
        root.appendChild(el("div", { cls: "panel-title", text: "CONTROLS" }));
        root.appendChild(table);
        root.appendChild(remapBtn);
        root.appendChild(el("div", { cls: "card action", text: "BACK", onClick: back }));
        root.appendChild(el("div", { cls: "hint", text: "Defend / Esc = back" }));
      }
      rebuild();
    },
    exit() {
      dispose?.();
      dispose = null;
    },
    update() {},
  };
}

export function createAboutScene(): Scene {
  const root = el("div", { cls: "scene about" });
  const ctxRef: { ctx?: SceneCtx } = {};
  let dispose: (() => void) | null = null;

  const body = el("div", { cls: "controls-binds", text:
    "A web remake of Little Fighter 2's VS mode: 6 original archetypes, 2 stages, " +
    "up to 4 local humans plus CPU bots (max 8 fighters). The simulation is fully " +
    "deterministic — every match is driven by JSON character sheets at a fixed 60 Hz, " +
    "seeded PRNG, and replayable hash-for-hash. All art and audio are CC0." });

  return {
    root,
    enter(c) {
      if (c !== undefined) ctxRef.ctx = c;   // re-enter without ctx keeps the old one
      const back = popOnBack(ctxRef, (fn) => { dispose = fn; });
      if (root.children.length === 0) {
        root.appendChild(el("div", { cls: "panel-title", text: "ABOUT" }));
        root.appendChild(body);
        root.appendChild(el("div", { cls: "card action", text: "BACK", onClick: back }));
        root.appendChild(el("div", { cls: "hint", text: "Defend / Esc = back" }));
      }
    },


    exit() {
      dispose?.();
      dispose = null;
    },
    update() {},
  };
}
