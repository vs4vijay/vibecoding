// tests/ui/pad-menu-nav.test.ts — the poll-based gamepad menu navigator
// (design D2, menu-navigation spec): direction edges with initial-delay +
// repeat cadence, stick support, attack confirm / defend back edges,
// just-joined suppression (the pad-join double-fire guard), and pad-loss reset.
import { describe, test, expect } from "bun:test";
import { padMenuNavigator } from "../../src/ui/kit";
import type { GamepadSnapshot, SnapshotProvider } from "../../src/input/gamepad";

type PadOpts = {
  up?: boolean; down?: boolean; left?: boolean; right?: boolean;
  attack?: boolean; defend?: boolean; ax?: number; ay?: number;
};

/** SnapshotProvider fixture with standard-mapping buttons 12–15 (d-pad),
 * 2 (attack), 1 (defend), plus optional stick axes; `set` mutates it live. */
function snap(o: PadOpts): SnapshotProvider & { set(next: PadOpts): void } {
  let live: PadOpts = { ...o };
  const read = (): GamepadSnapshot => ({
    axes: [live.ax ?? 0, live.ay ?? 0],
    buttons: Array.from({ length: 17 }, (_, i) => ({
      pressed:
        (i === 12 && live.up === true) || (i === 13 && live.down === true) ||
        (i === 14 && live.left === true) || (i === 15 && live.right === true) ||
        (i === 2 && live.attack === true) || (i === 1 && live.defend === true),
    })),
  });
  return Object.assign(read, { set(next: PadOpts): void { live = { ...next }; } });
}

describe("pad menu navigator", () => {
  test("d-pad down fires move(+1) on the edge, repeats after the initial delay", () => {
    const p = snap({ down: true });
    const moves: number[] = [];
    const nav = padMenuNavigator({ move: (d) => moves.push(d), confirm: () => {} }, [p]);
    p.set({ down: false });
    nav.poll(16);                       // nothing held
    expect(moves).toEqual([]);
    p.set({ down: true });
    nav.poll(16);                       // rising edge fires immediately
    expect(moves).toEqual([1]);
    for (let i = 0; i < 24; i++) nav.poll(16);   // 384 ms held — inside the delay
    expect(moves).toEqual([1]);
    nav.poll(16);                       // 400 ms — initial delay elapsed → repeat
    expect(moves).toEqual([1, 1]);
    for (let i = 0; i < 9; i++) nav.poll(16);    // 144 ms < repeat cadence
    expect(moves).toEqual([1, 1]);
    nav.poll(16);                       // ~160 ms — repeat fires
    expect(moves).toEqual([1, 1, 1]);
  });

  test("up/left move −1, the stick drives the cursor too, direction changes re-fire", () => {
    const p = snap({});
    const moves: number[] = [];
    const nav = padMenuNavigator({ move: (d) => moves.push(d), confirm: () => {} }, [p]);
    p.set({ up: true });
    nav.poll(16);
    p.set({});
    nav.poll(16);
    p.set({ left: true });
    nav.poll(16);
    p.set({ ax: 1 });                   // stick right = +1
    nav.poll(16);
    p.set({ ax: 0, ay: -1 });           // stick up = −1
    nav.poll(16);
    expect(moves).toEqual([-1, -1, 1, -1]);
  });

  test("small stick deflection stays inside the dead zone", () => {
    const p = snap({ ax: 0.2, ay: -0.3 });
    const moves: number[] = [];
    padMenuNavigator({ move: (d) => moves.push(d), confirm: () => {} }, [p]).poll(16);
    expect(moves).toEqual([]);
  });

  test("attack confirms and defend backs, one edge per press", () => {
    const p = snap({});
    const confirmed: number[] = [];
    const backed: number[] = [];
    const nav = padMenuNavigator(
      { move: () => {}, confirm: () => confirmed.push(1), back: () => backed.push(1) },
      [p],
    );
    p.set({ attack: true });
    nav.poll(16);
    nav.poll(16);                       // held — no new edge
    expect(confirmed).toEqual([1]);
    p.set({ attack: false });
    nav.poll(16);
    p.set({ attack: true });
    nav.poll(16);                       // re-press fires again
    expect(confirmed).toEqual([1, 1]);
    p.set({ attack: false, defend: true });
    nav.poll(16);
    expect(backed).toEqual([1]);
  });

  test("defend is a no-op when the screen has no back handler", () => {
    const p = snap({ defend: true });
    const nav = padMenuNavigator({ move: () => {}, confirm: () => {} }, [p]);
    expect(() => nav.poll(16)).not.toThrow();
  });

  test("justJoined pads latch edges but fire nothing (pad-join double-fire guard)", () => {
    const p = snap({ attack: true, down: true });
    const confirmed: number[] = [];
    const moves: number[] = [];
    const nav = padMenuNavigator(
      { move: (d) => moves.push(d), confirm: () => confirmed.push(1) },
      [p],
    );
    nav.poll(16, [0]);                  // the poll where pad-join claimed this pad
    expect(confirmed).toEqual([]);
    expect(moves).toEqual([]);
    nav.poll(16);                       // still held — latched, no NEW edges
    expect(confirmed).toEqual([]);
    expect(moves).toEqual([]);
    p.set({});
    nav.poll(16);                       // release
    p.set({ attack: true });
    nav.poll(16);                       // fresh press after the join frame fires
    expect(confirmed).toEqual([1]);
  });

  test("analog value ≥ 0.5 counts as pressed", () => {
    const provider = (): ReturnType<SnapshotProvider> => ({
      buttons: Array.from({ length: 17 }, (_, i) =>
        i === 2 ? { value: 0.7 } : {}),
    });
    const confirmed: number[] = [];
    const nav = padMenuNavigator({ move: () => {}, confirm: () => confirmed.push(1) }, [provider]);
    nav.poll(16);
    expect(confirmed).toEqual([1]);
  });

  test("missing snapshot resets held state; a pad missing mid-poll never crashes", () => {
    let give: ReturnType<SnapshotProvider> = null;
    const provider = (): ReturnType<SnapshotProvider> => give;
    const confirmed: number[] = [];
    const nav = padMenuNavigator({ move: () => {}, confirm: () => confirmed.push(1) }, [provider]);
    give = { buttons: [{}, {}, { pressed: true }] };
    nav.poll(16);
    expect(confirmed).toEqual([1]);
    give = null;                        // pad vanishes while attack held
    nav.poll(16);
    give = { buttons: [{}, {}, { pressed: true }] };  // reconnect, button still down
    nav.poll(16);                       // reset state → treated as a fresh edge
    expect(confirmed).toEqual([1, 1]);
  });

  test("no providers follows the live pads — headless env is a safe no-op", () => {
    const nav = padMenuNavigator({ move: () => {}, confirm: () => {} });
    expect(() => nav.poll(16)).not.toThrow();
  });
});
