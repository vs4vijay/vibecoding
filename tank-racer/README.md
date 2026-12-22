# TANK RACER

A 3D tank racing game for the browser — a homage to *Tank Racer* (1997). Race
three AI tanks over three laps of a closed circuit — pick from **DUST BOWL**
(desert), **CANYON RUN** (mesa country), **GLACIER LOOP** (an icy, extra-wide
circuit with slippery ice patches) or **METRO RUSH** (a night-city circuit):
blast rivals with your cannon, dodge incoming shells, grab power-up crates, and
hit the boost pads on the straights. Low-poly PS1-era look, pure client-side
TypeScript + Three.js, no assets (all audio is synthesized with WebAudio
oscillators).

![Tank Racer — racing Dust Bowl against three AI tanks](public/screenshot.png)

## Controls

| Key            | Action              |
| -------------- | ------------------- |
| `W` / `↑`      | Accelerate          |
| `S` / `↓`      | Brake / reverse     |
| `A` `D` / `←` `→` | Steer            |
| `Space`        | Fire shell          |
| `Enter`        | Start race (title)  |
| `R`            | Restart (results; also while paused) |
| `P` / `Esc`    | Pause / resume (race) |
| `M`            | Mute / unmute       |
| `C`            | Toggle 1 PLAYER / 2 PLAYERS (title) |
| `V`            | Toggle SINGLE RACE / CHAMPIONSHIP (title) |
| `G`            | Toggle ghost-car replay (title) |

**Perfect start** — tap the gas inside the short window around "GO!" (from
~0.4s before to just after): a fresh press there launches you with a brief
boost and a +50 bonus. Holding early, or pressing too late, starts you
normally.

### 2-Player split-screen

Press `C` on the title screen (or `Y` on a gamepad) to switch to **2 PLAYERS**.
The mode is remembered in localStorage. In 2P the screen splits into two halves,
each with its own chase camera and color-coded HUD (P1 cyan, P2 orange), plus
one shared minimap highlighting both players:

| Player | Drive            | Fire  |
| ------ | ---------------- | ----- |
| **P1** | `W` `A` `S` `D`  | Space |
| **P2** | Arrow keys       | Enter |

In 2P the arrow keys drive P2 exclusively — they no longer steer P1. The grid
stays at four tanks: P1, P2, then two AI. Results wait until both players have
finished and highlight both rows; each human finisher is eligible for best-time
records. Touch devices and gamepad users are 1P-only: trying to enable 2P while
touch controls or a gamepad are active shows a toast instead.

### Gamepad (standard mapping)

Connects automatically on any button press ("🎮 CONNECTED" toast); keyboard
and touch still work — last input wins each frame.

| Pad input                  | Action                                   |
| -------------------------- | ---------------------------------------- |
| Left stick X               | Steer (deadzone 0.15, curved response)   |
| A (bottom) or RT           | Accelerate                               |
| B (right) or LT            | Brake / reverse                          |
| X (left) or RB             | Fire shell                               |
| Start                      | Pause / resume                           |
| D-pad / left stick         | Cycle track (◀ ▶) and tank (▲ ▼) on menus |
| A (bottom)                 | Confirm (= Enter / R)                    |
| Y (top)                    | Toggle 1P / 2P mode (title)              |

## Tracks

- **DUST BOWL** — the original desert circuit: long straight, twin hairpins.
- **CANYON RUN** — mesa slabs and cholla fields; big sweepers plus a chicane.
- **GLACIER LOOP** — snow banks under an ice-blue sky, ~16u-wide road built
  for sliding, and three pale-blue **ice patches**: while you're on one,
  lateral grip drops to ×0.35 and acceleration to ×0.6, so ease off before
  the sweepers. The AI reads local grip and slows down too.
- **METRO RUSH** — a night-city circuit: dark asphalt under a deep navy
  sky/fog, lit by neon window-box buildings and streetlight glows. The
  tightest layout of the four — short straights and quick direction changes.

Cycle tracks with `←`/`→`, tanks with `↑`/`↓` on the title screen; best lap
and total times are saved per track in localStorage.

## Score & combo

Every race scores your driving, and every payout runs through one combo chain:

| Event                                     | Points |
| ----------------------------------------- | ------ |
| Shell hit on a rival                      | +150   |
| Wrecking a rival                          | +300   |
| Near miss (close pass, no contact)        | +100   |
| Drift tick (per 0.5s of sustained slide)  | +25    |
| Perfect start (see [Controls](#controls)) | +50    |

Each payout is multiplied by the current combo multiplier: discrete scoring
events climb it in ×0.5 steps from ×1 up to a ×5 cap, and it decays back to
×1 after ~3 seconds without an event (drift ticks refresh the window but
never grow the chain; being wrecked resets it instantly). A near miss arms
when you pass within ~3u of a rival with both tanks at speed, then pays once
you've cleanly separated — with a short cooldown per rival. Drifts pay while
you hold throttle through a slide at speed; a spin-out ends the chain. The
live score/combo readout sits above the health bar (per half in 2P), and the
per-track best score is saved alongside your best times.

## Medals

Single races (not championship) award each human finisher a medal against the
track's total-time targets — at or under the time wins the tier:

| Track        | Gold  | Silver | Bronze |
| ------------ | ----- | ------ | ------ |
| DUST BOWL    | 1:32  | 1:38   | 1:45   |
| CANYON RUN   | 1:53  | 1:59   | 2:06   |
| GLACIER LOOP | 1:48  | 1:54   | 2:01   |
| METRO RUSH   | 2:07  | 2:14   | 2:21   |

The tier shows on your results row (each player keeps their own in 2P), and
your best tier per track appears in the title screen's goals block.

## Title screen

The title is an attract mode: the camera flies a slow lap of the selected
circuit while the card shows that track's schematic map, its goals (best lap,
best total, best score and best medal) and your day-streak pill. Starting a
race blends the camera straight from the flyover onto the starting grid.

## Day streak

Finishing any race (single, 2P or championship) on consecutive calendar days
counts them up on a "DAY n STREAK" pill on the title screen — display only:
it never gates or alters gameplay. Same-day re-finishes leave the count
unchanged and a missed day resets it to 1.

## Championship

Press `V` on the title screen to switch SINGLE RACE → CHAMPIONSHIP: all four
tracks in a fixed order against three AI, scoring 10 / 7 / 5 / 3 points by
finishing position. Standings are shown after each race and a podium closes
the series after race 4 — ties are broken by total time, then wins. Series
progress survives a reload; `Esc` on the between-race screen abandons it.

## Ghost car

Beat your best lap on a track and that line is saved locally; the next race
on the same track sends a translucent ghost around it as you drive. `G` on
the title screen toggles the replay. Ghosts are per-track, purely cosmetic
(no collisions), and in 2P the ghost follows P1's line.

## Pause

Press `P` or `Esc` during a race to freeze the entire simulation — physics,
timers, lap logic, AI, shells and power-up respawn clocks all stop, and all
audio suspends. The same key resumes exactly where you left off; `R` while
paused restarts the race.

## Touch controls

On touch devices (detected via `pointer: coarse` or the first touch), overlay
buttons appear during the countdown and race:

- **Auto-throttle** is always on — no accelerate button needed
- **◀ ▶** buttons (lower-left) steer; multi-touch safe, so you can steer and fire together
- **FIRE** button (lower-right) shoots one shell per press

Title/results screens are tappable (tap = Enter/R equivalent). Desktop keyboard
flow is completely unchanged.

Boost pads on the track give an automatic speed burst. Power-up crates grant a
random pickup: Speed Boost (auto), Shield (absorbs one hit), or Triple-Shot
(next 3 trigger pulls fire a spread).

## Race feedback

The race answers everything you do with a flash, a pop, or a sound:

- **Countdown** — animated **3 / 2 / 1 / GO!**, the "GO!" landing in gold
- **Laps** — the lap counter flashes, a lap-time pop floats up, and a chime
  rings on every completed lap
- **Positions** — the POS readout pulses with a **▲ / ▼** chip on every
  overtake (yours or theirs)
- **Damage** — a red vignette flashes on each hit, then pulses continuously
  below 30% health
- **Wrong way** — a flashing **WRONG WAY!** banner while driving backwards
- **Sliding** — skid marks appear under hard cornering and spin-outs
- **Boosting** — exhaust flames trail the tank while boosting
- **Pickups** — each plays its own sound: shield and triple-shot chime
  distinctly from the boost whoosh

In 2-player split-screen every effect is per-half — each player only sees
their own countdown, vignettes, and banners. If the OS requests reduced
motion, all of these animations degrade to simple opacity fades (no scale,
no strobe).

## Run it

Requires [bun](https://bun.sh).

```sh
bun install     # install dependencies
bun run dev     # dev server with HMR
bun run build   # typecheck + production build into dist/
```

## Project layout

- `src/game.ts` — state machine (`title → countdown → race → results`),
  orchestration, chase/title cameras, camera juice
- `src/track.ts` — spline-defined circuit, road/walls mesh, boost pads, lap
  + checkpoint logic
- `src/spline.ts` — pure Catmull-Rom closed-loop math (point/tangent/closest)
- `src/tank.ts` — tank mesh factory + shared arcade driving physics
- `src/player.ts` — keyboard → tank input mapping
- `src/ai.ts` — spline-following driver brains with rubber-banding and firing
- `src/weapons.ts` — shells, hits, spin-outs, wrecks + respawns
- `src/powerups.ts` — crates, pickups, shield bubbles
- `src/hud.ts` — DOM HUD (speed, health, power-up slot, lap/pos/time,
  score/combo, minimap)
- `src/screens.ts` — title / countdown / banner / results overlays
- `src/score.ts` — pure skill-score math: combo multiplier, drift ticks,
  near-miss arm/confirm, perfect-start window, medal/streak helpers
- `src/audio.ts` — WebAudio oscillator SFX + engine hum (created on first key
  press to satisfy autoplay policies), plus a procedural music loop and
  pause/resume via AudioContext suspension
- `src/juice.ts` — cheap particle juice: drift dust, impact sparks, wreck bursts
- `src/style.css` — the AAA presentation layer: DIN-style system-font
  typography (no bundled webfonts), the shared chamfered-panel system, HUD
  instrument framing and cinematic screen motion — pure CSS + inline SVG, so
  the zero-binary-assets rule still holds

## scripts/sim-ai.ts

A headless sanity harness for the AI (no rendering): runs the three driver
brains against real tank physics on a real circuit (including ice-patch grip)
and prints finish times, per-lap splits, and wall-contact stats.

```sh
bun scripts/sim-ai.ts               # all tracks
bun scripts/sim-ai.ts glacier-loop  # one track
```

## Deploy (GitHub Pages)

The game is plain static output, so it deploys straight to GitHub Pages.
Because it lives in a subdirectory of the repo, builds are **subpath-aware**:
set `BASE_PATH` and Vite prefixes every asset URL with it.

```sh
# local check of a subpath build
BASE_PATH=/vibecoding/tank-racer/ bun run build
bun run preview   # note: serve dist/ under the same prefix when testing
```

CI does this automatically via [`../.github/workflows/tank-racer-deploy.yml`](../.github/workflows/tank-racer-deploy.yml):

1. **Trigger:** push to `main` touching `tank-racer/**` (plus manual
   `workflow_dispatch`).
2. `actions/checkout`, then `oven-sh/setup-bun`.
3. `bun install --frozen-lockfile` + `BASE_PATH=/<repo>/tank-racer/ bun run build`
   inside `tank-racer/`.
4. `actions/configure-pages` → stage `tank-racer/dist` into `site/tank-racer/` →
   `actions/upload-pages-artifact` (`path: site`) → `actions/deploy-pages`.

The job declares `permissions: pages: write` + `id-token: write`, targets the
`github-pages` environment, and uses a `pages` concurrency group so only one
deploy runs at a time. Pages must be set to **GitHub Actions** as its build
source (repo *Settings → Pages*); after the first successful run the game is
served at `https://<user>.github.io/<repo>/tank-racer/`.
