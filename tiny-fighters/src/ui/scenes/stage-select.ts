// src/ui/scenes/stage-select.ts — stage cards with palette-preview strips,
// a labeled SEED chip with the rematch note, and BACK (defend/Esc/item)
// returning to Fighter Select with the SAME MatchSetup (spec: defend returns
// to select with the same MatchSetup). Attack confirms; the cursor runs on
// the kit `menu()` controller (design D2) and gamepads navigate via
// `padMenuNavigator()` polled in update().
import {
  el, menu, onMenuKeys, padMenuNavigator,
  type MenuController, type PadMenuNavigator,
} from "../kit";
import type { Scene, SceneCtx } from "../scene-manager";
import type { MatchSetup } from "../flow";

/**
 * Preview palettes: three swatches per stage sampled from that stage's layer
 * frames in public/assets/atlas/bg.png (CC0) — sky / mid / floor dominant
 * colors — so the cards preview without pulling the battle atlas into this
 * scene (no new art; spec allows "existing stage/atlas assets or their palette").
 */
const STAGES = [
  {
    id: "grassland-dojo",
    label: "GRASSLAND DOJO",
    palette: ["#BFE8F2", "#A7DADE", "#32C17D"], // sky · hills · grass
  },
  {
    id: "rooftop-night",
    label: "ROOFTOP NIGHT",
    palette: ["#141B2E", "#26304A", "#CD7C33"], // night sky · city · lit roof
  },
] as const;

export function createStageSelectScene(humanSlots: number[] = [0]): Scene {
  const root = el("div", { cls: "scene stage-select" });
  let ctx: SceneCtx | undefined;
  let disposeKeys: (() => void) | null = null;
  let disposeEsc: (() => void) | null = null;
  let pads: PadMenuNavigator | null = null;
  let setup: MatchSetup | null = null;

  const heading = el("div", { cls: "panel-title", text: "SELECT STAGE" });

  const cardEls = STAGES.map((stage) => {
    const card = el("div", { cls: "card stage-card" });
    const preview = el("div", { cls: "stage-preview" });
    for (const color of stage.palette) {
      const swatch = el("span", { cls: "stage-swatch" });
      swatch.style.background = color;
      preview.appendChild(swatch);
    }
    card.appendChild(preview);
    card.appendChild(el("div", { cls: "stage-label", text: stage.label }));
    return card;
  });
  const backBtn = el("div", { cls: "card action", text: "BACK" });
  const items: HTMLElement[] = [...cardEls, backBtn];

  // Labeled seed chip (match-setup-screens spec: never a bare number) + the
  // rematch note. The seed comes from the live MatchSetup.
  const seedChip = el("span", { cls: "chip seed-chip" });
  const seedNote = el("div", { cls: "seed", text: "rematch rolls a new seed" });
  const hint = el("div", {
    cls: "hint",
    text: "Left/Right = choose · Attack = confirm · Defend/Esc = back",
  });

  function paint(): void {
    if (setup !== null) seedChip.textContent = `SEED ${setup.seed}`;
  }

  function confirmAt(i: number): void {
    if (ctx === undefined || setup === null) return;
    setup.stageId = STAGES[i]!.id;
    ctx.goto("battle", setup);
  }

  /** Same MatchSetup object goes back to select (join state is re-entered
   * fresh there — existing select re-entry semantics). */
  function back(): void {
    if (ctx === undefined || setup === null) return;
    ctx.goto("select", setup);
  }

  const cursor: MenuController = menu(items, (i) => {
    if (i < STAGES.length) confirmAt(i);
    else back();
  });

  return {
    root,
    enter(c) {
      ctx = c ?? ctx;
      const arg = c?.gotoArg as MatchSetup | undefined;
      if (arg !== undefined) setup = arg;
      if (root.children.length === 0) {
        root.appendChild(heading);
        const row = el("div", { cls: "menu-row stage-row" });
        for (const card of cardEls) row.appendChild(card);
        root.appendChild(row);
        root.appendChild(backBtn);
        root.appendChild(seedChip);
        root.appendChild(seedNote);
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
      // No just-joined guard needed here: pad-join only runs on Fighter
      // Select, which is exited (attack long released) before this scene.
      pads = padMenuNavigator({
        move: (delta) => cursor.move(delta),
        confirm: () => cursor.activate(),
        back,
      });
      paint();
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
    },
  };
}
