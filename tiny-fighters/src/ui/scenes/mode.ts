// src/ui/scenes/mode.ts — FFA vs 2 Teams cards, each with a one-line rules
// description that shows while the card is selected (match-setup-screens
// spec: "mode cards explain themselves"). Attack locks the mode and opens
// Character Select; defend/Esc AND the explicit BACK item both return to
// Title. The cursor lives on the kit `menu()` controller (design D2) and
// gamepads navigate via `padMenuNavigator()` polled in update().
import {
  el, menu, onMenuKeys, padMenuNavigator,
  type MenuController, type PadMenuNavigator,
} from "../kit";
import type { Scene, SceneCtx } from "../scene-manager";
import { freshSlots, uiSeed, type GameMode, type MatchSetup } from "../flow";

const MODES: ReadonlyArray<{ mode: GameMode; label: string; desc: string }> = [
  { mode: "ffa", label: "FREE-FOR-ALL", desc: "Everyone for themselves — last fighter standing wins." },
  { mode: "teams", label: "2 TEAMS", desc: "Red vs Blue — cycle your team on select, bots even the sides." },
];

export function createModeScene(humanSlots: number[] = [0]): Scene {
  const root = el("div", { cls: "scene mode" });
  let ctx: SceneCtx | undefined;
  let disposeKeys: (() => void) | null = null;
  let disposeEsc: (() => void) | null = null;
  let pads: PadMenuNavigator | null = null;

  const heading = el("div", { cls: "panel-title", text: "SELECT MODE" });

  const descs = MODES.map((m) => el("div", { cls: "mode-desc", text: m.desc }));
  const cards = MODES.map((m, i) => {
    const card = el("div", { cls: "card mode-card" });
    card.appendChild(el("div", { cls: "mode-label", text: m.label }));
    card.appendChild(descs[i]!);
    return card;
  });
  const backBtn = el("div", { cls: "card action", text: "BACK" });
  const items: HTMLElement[] = [...cards, backBtn];
  const hint = el("div", {
    cls: "hint",
    text: "Left/Right = choose · Attack = confirm · Defend/Esc = back",
  });

  function choose(mode: GameMode): void {
    if (ctx === undefined) return;
    const setup: MatchSetup = {
      mode,
      selectSlots: freshSlots(),
      humans: [...humanSlots],
      padsBySlot: {},
      stageId: "grassland-dojo",
      seed: uiSeed(),
    };
    ctx.goto("select", setup);
  }

  function back(): void {
    if (ctx === undefined) return;
    ctx.goto("title");
  }

  const cursor: MenuController = menu(items, (i) => {
    if (i < MODES.length) choose(MODES[i]!.mode);
    else back();
  });

  /** Exactly the selected card shows its description (spec scenario). Runs
   * every tick so keyboard, pointer and gamepad cursor moves all stay in sync. */
  function syncDesc(): void {
    for (const [i, desc] of descs.entries()) {
      desc.style.display = cursor.cursor === i ? "" : "none";
    }
  }

  return {
    root,
    enter(c) {
      ctx = c ?? ctx;
      if (root.children.length === 0) {
        root.appendChild(heading);
        const row = el("div", { cls: "menu-row mode-row" });
        for (const card of cards) row.appendChild(card);
        root.appendChild(row);
        root.appendChild(backBtn);
        root.appendChild(hint);
      }
      disposeKeys = onMenuKeys(globalThis.document, humanSlots, (_slot, action) => {
        if (action === "left" || action === "up") cursor.move(-1);
        else if (action === "right" || action === "down") cursor.move(+1);
        else if (action === "attack") cursor.activate();
        else if (action === "defend") back();
      }, ctx?.bindings?.bindings());
      const onEsc = (ev: Event): void => {
        if ((ev as KeyboardEvent).code === "Escape") back();
      };
      globalThis.document.addEventListener("keydown", onEsc);
      disposeEsc = () => globalThis.document.removeEventListener?.("keydown", onEsc);
      pads = padMenuNavigator({
        move: (delta) => cursor.move(delta),
        confirm: () => cursor.activate(),
        back,
      });
      syncDesc();
    },
    exit() {
      disposeKeys?.();
      disposeKeys = null;
      disposeEsc?.();
      disposeEsc = null;
      pads = null;
    },
    update(dtMs: number) {
      pads?.poll(dtMs);
      syncDesc();
    },
  };
}
