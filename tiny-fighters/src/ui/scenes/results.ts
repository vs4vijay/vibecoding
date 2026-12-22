// src/ui/scenes/results.ts — winner banner (team color) plus K/D standings in
// player colors; Rematch (seed+1) / Character Select / Menu run as visible kit
// menu() items (design D6, results-presentation spec): the cursor paints
// .selected, clicks/hover select and activate, gamepads navigate via
// padMenuNavigator() polled in update(), and the attack/jump/defend keyboard
// shortcuts stay (attack confirms the selected item — REMATCH by default,
// jump returns to select, defend returns to Title).
import {
  el, menu, onMenuKeys, padMenuNavigator, PLAYER_COLORS, TEAM_COLORS,
} from "../kit";
import type { MenuController, PadMenuNavigator } from "../kit";
import type { Scene, SceneCtx } from "../scene-manager";
import { rematchSetup, type MatchSetup } from "../flow";
import type { Team } from "../../sim/types";

export interface MatchOutcome {
  winnerTeam: Team | "draw";
  /** Per-slot kills/deaths tallied by the battle scene from sim events. */
  kd: Array<{ slot: number; charId: string; team: Team; isHuman: boolean; kills: number; deaths: number }>;
}

export function createResultsScene(): Scene {
  const root = el("div", { cls: "scene results" });
  let ctx: SceneCtx | undefined;
  let disposeKeys: (() => void) | null = null;
  let pads: PadMenuNavigator | null = null;
  let setup: MatchSetup | null = null;

  const banner = el("div", { cls: "banner" });
  const standings = el("div", { cls: "standings" });

  // Visible action items (design D6): replace the old invisible key shortcuts
  // with labeled menu cards — same three destinations, same semantics.
  const menuRow = el("div", { cls: "menu-row" });
  const items = [
    el("div", { cls: "card action", text: "REMATCH" }),
    el("div", { cls: "card action", text: "CHARACTER SELECT" }),
    el("div", { cls: "card action", text: "MENU" }),
  ];
  for (const item of items) menuRow.appendChild(item);
  // On-screen hints (results-presentation spec): every action lists the input
  // that triggers it.
  const hint = el("div", {
    cls: "hint",
    text: "Up/Down = choose · Attack = rematch · Jump = change setup · Defend = menu",
  });

  function rematch(): void {
    if (ctx === undefined || setup === null) return;
    ctx.goto("battle", rematchSetup(setup)); // deterministic seed+1, rest identical
  }
  function changeSetup(): void {
    if (ctx === undefined || setup === null) return;
    ctx.goto("select", setup);
  }
  function toTitle(): void {
    if (ctx === undefined) return;
    ctx.goto("title");
  }

  const cursor: MenuController = menu(items, (i) => {
    if (i === 0) rematch();
    else if (i === 1) changeSetup();
    else toTitle();
  });

  function paint(arg: { setup: MatchSetup; outcome: MatchOutcome }): void {
    setup = arg.setup;
    const winner = arg.outcome.winnerTeam;
    banner.textContent = winner === "draw" ? "DRAW" : `${winner.toUpperCase()} WINS`;
    banner.style.color = winner === "draw" ? "#fff" : TEAM_COLORS[winner];
    standings.replaceChildren(
      ...[...arg.outcome.kd]
        .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
        .map((row) => {
          // Player colors (design D6): a slot's row wears PLAYER_COLORS — the
          // same UI-owned slot→player mapping the battle HUD uses — and slots
          // beyond the four humans fall back to their team color.
          const tr = el("div", { cls: "kd-row" });
          tr.style.color = PLAYER_COLORS[row.slot] ?? TEAM_COLORS[row.team];
          tr.appendChild(el("span", {
            text:
              `#${row.slot + 1} ${row.charId}${row.isHuman ? "" : " (CPU)"}` +
              (row.team === "independent" ? "" : ` [${row.team.toUpperCase()}]`),
          }));
          tr.appendChild(el("span", { text: `${row.kills}K / ${row.deaths}D` }));
          return tr;
        }),
    );
  }

  return {
    root,
    enter(c) {
      ctx = ctx ?? c;
      const arg = c?.gotoArg as { setup: MatchSetup; outcome: MatchOutcome } | undefined;
      if (arg !== undefined) paint(arg);
      if (root.children.length === 0) {
        root.appendChild(banner);
        root.appendChild(standings);
        root.appendChild(menuRow);
        root.appendChild(hint);
      }
      // Keyboard (P1..P4 keys drive the menu, remaps included via the shared
      // mapper): up/down move the cursor, attack confirms the selected item
      // (REMATCH by default), jump/defend keep their direct shortcuts.
      disposeKeys = onMenuKeys(globalThis.document, [0, 1, 2, 3], (_slot, action) => {
        if (action === "up") cursor.move(-1);
        else if (action === "down") cursor.move(+1);
        else if (action === "attack") cursor.activate();
        else if (action === "jump") changeSetup();
        else if (action === "defend") toTitle();
      }, ctx?.bindings?.bindings());
      // Gamepad menu nav (D6): confirm activates the selected item (REMATCH
      // by default), defend backs out to Title. No just-joined guard —
      // pad-join only runs on Fighter Select.
      pads = padMenuNavigator({
        move: (delta) => cursor.move(delta),
        confirm: () => cursor.activate(),
        back: toTitle,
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
