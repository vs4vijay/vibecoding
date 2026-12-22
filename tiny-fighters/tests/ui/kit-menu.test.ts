// tests/ui/kit-menu.test.ts — the shared menu() cursor controller (design D2,
// menu-navigation spec). Covers: exactly-one-selected from construction,
// move/setCursor (keyboard API — keymap routing is phase 2), hover-sync via
// pointerenter, click-activate, and dispose detaching pointer listeners.
import { describe, test, expect } from "bun:test";
import { FakeElement } from "./fake-dom";
import { menu } from "../../src/ui/kit";

function makeItems(n: number): FakeElement[] {
  return Array.from({ length: n }, (_, i) => {
    const e = new FakeElement("div");
    e.className = "card title-item";
    e.textContent = `item ${i}`;
    return e;
  });
}

/** FakeElement implements the surface menu() touches; cast for the API. */
function asHtml(items: FakeElement[]): HTMLElement[] {
  return items as unknown as HTMLElement[];
}

/** Indexes of items currently carrying .selected (spec: always exactly one). */
function selected(items: FakeElement[]): number[] {
  const hits: number[] = [];
  items.forEach((it, i) => {
    if (it.classList.contains("selected")) hits.push(i);
  });
  return hits;
}

describe("kit menu()", () => {
  test("exactly one item is .selected immediately on construction", () => {
    const items = makeItems(3);
    const m = menu(asHtml(items), () => {});
    expect(m.cursor).toBe(0);
    expect(selected(items)).toEqual([0]);
  });

  test("move(+1)/move(-1) shifts the single selection and clamps at the ends", () => {
    const items = makeItems(3);
    const m = menu(asHtml(items), () => {});
    m.move(1);
    expect(m.cursor).toBe(1);
    expect(selected(items)).toEqual([1]);
    m.move(1);
    m.move(1); // already on the last item — stays
    expect(m.cursor).toBe(2);
    expect(selected(items)).toEqual([2]);
    m.move(-1);
    expect(selected(items)).toEqual([1]);
    m.move(-1);
    m.move(-1); // already on the first item — stays
    expect(selected(items)).toEqual([0]);
  });

  test("setCursor(i) selects exactly item i (out of range clamps)", () => {
    const items = makeItems(4);
    const m = menu(asHtml(items), () => {});
    m.setCursor(2);
    expect(m.cursor).toBe(2);
    expect(selected(items)).toEqual([2]);
    m.setCursor(99);
    expect(m.cursor).toBe(3);
    expect(selected(items)).toEqual([3]);
    m.setCursor(-1);
    expect(m.cursor).toBe(0);
  });

  test("pointerenter moves the selection to the hovered item (hover-sync)", () => {
    const items = makeItems(3);
    const m = menu(asHtml(items), () => {});
    items[2]!.dispatch("pointerenter");
    expect(m.cursor).toBe(2);
    expect(selected(items)).toEqual([2]);
    items[0]!.dispatch("pointerenter");
    expect(selected(items)).toEqual([0]);
  });

  test("click selects and activates the clicked item", () => {
    const items = makeItems(3);
    const activated: number[] = [];
    const m = menu(asHtml(items), (i) => activated.push(i));
    items[1]!.dispatch("click");
    expect(activated).toEqual([1]);
    expect(m.cursor).toBe(1);
    expect(selected(items)).toEqual([1]);
  });

  test("activate() fires the callback with the current cursor index", () => {
    const items = makeItems(3);
    const activated: number[] = [];
    const m = menu(asHtml(items), (i) => activated.push(i));
    m.move(1);
    m.move(1);
    m.activate();
    expect(activated).toEqual([2]);
  });

  test("dispose() detaches pointer listeners; selection stays where it was", () => {
    const items = makeItems(3);
    const activated: number[] = [];
    const m = menu(asHtml(items), (i) => activated.push(i));
    m.move(1);
    m.dispose();
    items[2]!.dispatch("pointerenter");
    items[2]!.dispatch("click");
    expect(m.cursor).toBe(1);
    expect(selected(items)).toEqual([1]);
    expect(activated).toEqual([]);
  });

  test("empty item list is a safe no-op", () => {
    const activated: number[] = [];
    const m = menu([], (i) => activated.push(i));
    expect(() => m.move(1)).not.toThrow();
    expect(() => m.setCursor(0)).not.toThrow();
    expect(() => m.activate()).not.toThrow();
    expect(activated).toEqual([]);
  });
});
