#!/usr/bin/env python3
# scripts/e2e-smoke.py — black-box browser gate for the Tiny Fighters web shell.
# Drives P1 keyboard-only through title → mode → select → stage-select →
# battle, asserts the sim is rendering (non-black canvas), opens pause,
# exercises the pause REMAP flow, and returns to title.
#
# Also pins the improve-ui-ux behavior (tasks 8.2/8.3):
#   - screenshots of the new screens (title menu + footer SOUND, select
#     portraits/cursors/chips, stage seed chip, battle HUD labels, pause menu)
#     saved under --shots (default: <tmpdir>/tiny-fighters-e2e);
#   - letterboxed scaling: a non-16:9 viewport re-fits live — canvas CSS box
#     equals the contain-fit math (960·s × 540·s, s = min(w/960, h/540)),
#     centered, with a DPR-scaled backing store and --ui-scale = s;
#   - storage-key invariant: after toggling SOUND, remapping a key and playing
#     a match, localStorage keys ⊆ {tiny.bindings.v1, tiny.muted}.
# Usage: python3 scripts/e2e-smoke.py [--url http://localhost:2000/] [--shots DIR]
import argparse
import json
import os
import tempfile

from playwright.sync_api import sync_playwright

ALLOWED_KEYS = {"tiny.bindings.v1", "tiny.muted"}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://localhost:2000/")
    ap.add_argument("--shots", default=os.path.join(tempfile.gettempdir(), "tiny-fighters-e2e"))
    args = ap.parse_args()
    errors: list[str] = []
    os.makedirs(args.shots, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch()
        page = b.new_page()
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.goto(args.url, wait_until="networkidle")
        page.wait_for_timeout(600)

        def scene() -> str:
            return page.evaluate("document.querySelector('#ui .scene')?.className ?? 'none'")

        def key(k: str) -> None:
            page.keyboard.press(k)
            page.wait_for_timeout(300)

        def storage() -> dict[str, str]:
            return page.evaluate("Object.fromEntries(Array.from({length: localStorage.length}, (_, i) => [localStorage.key(i), localStorage.getItem(localStorage.key(i))]))")

        def shot(name: str) -> None:
            page.screenshot(path=os.path.join(args.shots, name))

        assert scene().startswith("scene title"), f"boot: {scene()}"
        # Title menu (kit menu()): a visible selection the moment the scene
        # enters — no "press attack" gate anymore.
        assert page.evaluate("[...document.querySelectorAll('.title-menu .card')].some(c => c.classList.contains('selected'))"), \
            "title menu has no .selected item on entry"
        shot("01-title.png")

        # SOUND footer toggle persists exactly tiny.muted (task 8.3 exercise 1).
        page.get_by_text("SOUND: ON", exact=True).click()
        page.wait_for_timeout(150)
        assert page.get_by_text("SOUND: OFF", exact=True).count() == 1, "SOUND label did not flip to OFF"
        assert storage().get("tiny.muted") == "true", f"mute did not persist: {storage()}"
        page.get_by_text("SOUND: OFF", exact=True).click()
        page.wait_for_timeout(150)
        assert storage().get("tiny.muted") == "false", f"unmute did not persist: {storage()}"

        key("Comma")   # title: attack on selected VS MODE -> mode
        assert scene().startswith("scene mode"), f"mode: {scene()}"
        assert page.evaluate("!!document.querySelector('.mode-card.selected .mode-desc')"), \
            "selected mode card shows no description"
        shot("02-mode.png")
        key("Comma")   # mode: confirm FFA -> select
        assert scene().startswith("scene select"), f"select: {scene()}"
        key("Comma")   # select: P1 joins
        joined = page.evaluate("[...document.querySelectorAll('.chip')].some(c => c.style.display !== 'none')")
        assert joined, "P1 chip never appeared"
        # D4 select: every cell blits a portrait (or carries the magenta
        # fallback) and P1 owns a per-player cursor overlay.
        assert page.evaluate("document.querySelectorAll('.char-cell').length") == 6, "select grid is not 6 cells"
        assert page.evaluate("[...document.querySelectorAll('.char-cell')].every(c => c.querySelector('canvas.portrait') && (c.querySelector('canvas.portrait').style.display !== 'none' || c.classList.contains('portrait-fallback')))"), \
            "cell portraits missing (no canvas, no fallback)"
        assert page.evaluate("!!document.querySelector('.char-cell .player-cursor.p1')"), "P1 cursor overlay missing"
        shot("03-select.png")
        key("Period")  # select: jump-confirm -> stage-select
        assert scene().startswith("scene stage-select"), f"stage-select: {scene()}"
        # Labeled seed chip (match-setup-screens spec): never a bare number.
        assert page.evaluate("/^SEED \\d+/.test(document.querySelector('.seed-chip')?.textContent ?? '')"), \
            "seed chip missing SEED label"
        shot("04-stage-select.png")
        key("Comma")   # stage-select: confirm -> battle
        assert scene().startswith("scene battle"), f"battle: {scene()}"

        page.wait_for_timeout(2500)  # let the sim run
        non_black = page.evaluate("""(() => {
          const c = document.getElementById('game');
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          let n = 0;
          for (let i = 0; i < d.length; i += 4) if (d[i] + d[i+1] + d[i+2] > 30) n++;
          return n;
        })()""")
        assert non_black > 1000, f"battle canvas is blank (non-black px = {non_black})"
        shot("05-battle.png")

        if scene().startswith("scene battle"):  # a bot FFA may have ended already
            key("Escape")
            assert page.evaluate("!!document.querySelector('#ui .overlay')"), "pause overlay did not open"
            assert page.evaluate("[...document.querySelectorAll('#ui .overlay .card')].some(c => c.classList.contains('selected'))"), \
                "pause menu has no .selected item"
            shot("06-pause.png")

            # REMAP flow (task 8.3 exercise 2): bind P1 attack to KeyK through
            # the overlay; the shared mapper persists tiny.bindings.v1 live.
            page.get_by_text("REMAP", exact=True).click()
            page.wait_for_timeout(300)
            page.get_by_text("ATTACK", exact=True).click()
            page.wait_for_timeout(150)
            page.keyboard.press("KeyK")
            page.wait_for_timeout(150)
            bindings_raw = storage().get("tiny.bindings.v1")
            bindings = json.loads(bindings_raw) if bindings_raw else {}
            assert bindings.get("0", {}).get("attack") == "KeyK", \
                f"remap did not persist attack=KeyK for slot 0: {bindings_raw}"
            page.get_by_text("CLOSE", exact=True).click()
            page.wait_for_timeout(400)

            page.get_by_text("QUIT TO MENU", exact=True).click()
            page.wait_for_timeout(400)
            assert scene().startswith("scene title"), f"quit-to-title: {scene()}"

        # Letterboxed scaling (design D1): resize to a non-16:9 viewport — the
        # canvas must re-fit live to the contain-fit box, centered.
        page.set_viewport_size({"width": 900, "height": 700})
        page.wait_for_timeout(300)
        fit = page.evaluate("""(() => {
          const c = document.getElementById('game');
          const r = c.getBoundingClientRect();
          return {
            x: r.x, y: r.y, w: r.width, h: r.height,
            backingW: c.width, backingH: c.height,
            dpr: window.devicePixelRatio,
            uiScale: parseFloat(document.documentElement.style.getPropertyValue('--ui-scale')),
            winW: window.innerWidth, winH: window.innerHeight,
          };
        })()""")
        s = min(fit["winW"] / 960, fit["winH"] / 540)
        assert abs(fit["w"] - 960 * s) <= 1.0, f"letterbox width {fit['w']} != 960·s={960 * s}"
        assert abs(fit["h"] - 540 * s) <= 1.0, f"letterbox height {fit['h']} != 540·s={540 * s}"
        assert abs(fit["x"] + fit["w"] / 2 - fit["winW"] / 2) <= 1.0, "canvas not horizontally centered"
        assert abs(fit["y"] + fit["h"] / 2 - fit["winH"] / 2) <= 1.0, "canvas not vertically centered"
        assert abs(fit["backingW"] - round(fit["w"] * fit["dpr"])) <= 1, "backing store not DPR-scaled to CSS box"
        assert abs(fit["uiScale"] - s) < 1e-6, f"--ui-scale {fit['uiScale']} != contain-fit s={s}"
        shot("07-letterbox-900x700.png")

        # Storage-key invariant (task 8.3): the exercised session (mute toggle,
        # remap, full match flow) may only ever touch the two sanctioned keys.
        keys = set(storage().keys())
        print(f"storage keys observed: {sorted(keys)}")
        print(f"storage values: tiny.muted={storage().get('tiny.muted')!r} tiny.bindings.v1={storage().get('tiny.bindings.v1')!r}")
        assert keys <= ALLOWED_KEYS, f"unexpected localStorage keys: {sorted(keys - ALLOWED_KEYS)}"

        assert not errors, "browser errors:\n" + "\n".join(errors)
        b.close()
    print(f"E2E SMOKE: PASS (screenshots in {args.shots})")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
