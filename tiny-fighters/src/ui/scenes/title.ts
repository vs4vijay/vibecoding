// src/ui/scenes/title.ts — logo, immediate menu (VS MODE / CONTROLS / ABOUT),
// footer SOUND toggle. The menu runs on the shared kit `menu()` controller
// (design D2): cursor state, hover-sync and the always-visible `.selected`
// paint live there. P1 keys (up/down/attack) map onto move()/activate() and
// connected gamepads navigate too via `padMenuNavigator()` polled in update()
// (menu-navigation spec). There is deliberately NO "press attack" gate — the
// menu is operable the moment the scene enters. Title is the only screen where
// defend/Esc does NOT navigate back, so the navigator gets no `back` handler.
import {
  el, menu, onMenuKeys, padMenuNavigator,
  type MenuController, type PadMenuNavigator,
} from "../kit";
import type { Scene, SceneCtx } from "../scene-manager";
import { createControlsScene, createAboutScene } from "./controls";

const ITEMS = ["VS MODE", "CONTROLS", "ABOUT"] as const;

export function createTitleScene(humanSlots: number[] = [0]): Scene {
  const root = el("div", { cls: "scene title" });
  let ctx: SceneCtx | undefined;
  let disposeKeys: (() => void) | null = null;
  let pads: PadMenuNavigator | null = null;

  const logo = el("div", { cls: "logo", text: "TINY FIGHTERS" });
  const menuRow = el("div", { cls: "menu-row title-menu" });
  const items = ITEMS.map((label) => el("div", { cls: "card title-item", text: label }));
  for (const item of items) menuRow.appendChild(item);

  const footer = el("div", { cls: "menu-row title-footer" });
  const soundBtn = el("div", { cls: "card action", text: "SOUND: ON" });
  footer.appendChild(soundBtn);
  footer.appendChild(el("div", {
    cls: "hint",
    text: "Up/Down or stick = move · Attack = select",
  }));

  function chooseAt(i: number): void {
    if (ctx === undefined) return;
    if (i === 0) ctx.goto("mode");
    else if (i === 1) ctx.sm.push(createControlsScene());
    else ctx.sm.push(createAboutScene());
  }

  function paintSound(muted: boolean): void {
    soundBtn.textContent = `SOUND: ${muted ? "OFF" : "ON"}`;
  }

  const cursor: MenuController = menu(items, chooseAt);

  // Footer mute toggle (design D6): existing persistence inside audio.ts
  // (tiny.muted) applies — no storage code here. Label reflects the returned
  // state; the initial label comes from the engine's current flag.
  soundBtn.addEventListener("click", () => {
    if (ctx === undefined) return;
    paintSound(ctx.audio.toggleMute());
  });

  return {
    root,
    enter(c) {
      ctx = c ?? ctx;
      if (root.children.length === 0) {
        root.appendChild(logo);
        root.appendChild(menuRow);
        root.appendChild(footer);
      }
      paintSound(ctx?.audio.isMuted?.() ?? false);
      disposeKeys = onMenuKeys(globalThis.document, humanSlots, (_slot, action) => {
        if (action === "up") cursor.move(-1);
        else if (action === "down") cursor.move(+1);
        else if (action === "attack") cursor.activate();
      }, ctx?.bindings?.bindings());
      // Gamepad menu nav (D2). No `back`: Title never navigates back. No
      // just-joined guard needed — pad-join only runs on Fighter Select.
      pads = padMenuNavigator({
        move: (delta) => cursor.move(delta),
        confirm: () => cursor.activate(),
      });
    },
    exit() {
      disposeKeys?.();
      disposeKeys = null;
      pads = null;
    },
    update(dtMs: number) {
      pads?.poll(dtMs);
    },
  };
}
