# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Existing codebase answers this: the hub is a single static `games-hub/index.html` with no build step — `.github/workflows/games-pages-deploy.yml` copies `games-hub/.` verbatim to the Pages site root. Any revamp must ship as static files in `games-hub/` (inline CSS/JS/SVG, no external origins, inline SVG data-URI favicon).

## Users

- **Casual visitors** *(inferred — probe went unanswered; the hub's own copy "Click a cabinet and play" and the shared-link URL pattern point here)*: people who land on `https://vs4vijay.github.io/vibecoding/` from a shared link, a README, or a game's own back-link, and want to pick a game and play instantly in the browser. No installs, no accounts.
- **Dev / AI-curious visitors** *(inferred — the repo's public identity is "browser games built with AI")*: people who care that every game is AI-built in one monorepo with zero art assets, and will click through to GitHub.

## Product Purpose

Vibecoding Arcade is the front door of the vibecoding monorepo's GitHub Pages site: one page indexing every shipped browser game (currently 15 cabinets — 14 playable online, 1 — Dustline — run-locally). Success is a visitor landing, understanding the catalog at a glance, and being in a game within seconds; secondarily, communicating the "AI-built, procedural everything" story and routing people to the repo.

## Positioning

Every game on this shelf was built with AI in one repo ("vibecoding"), is fully procedural — zero art assets, every sprite/sound/texture synthesized in code — needs no install, and runs free in any browser. A games portal or itch.io page cannot truthfully claim that mechanism.

## Operating Context

- Served at the **site root** `https://vs4vijay.github.io/vibecoding/` by ONE deploy workflow; each game lives at `/vibecoding/<slug>/`.
- Concurrent sessions commit to `main`; the hub must stay valid, self-contained HTML — it has no build step, so HTML/CSS breakage ships silently (documented gotcha in docs/GAMES.md).
- Every deployed game **must** have a card; new games get registered here (docs/GAMES.md checklist).
- Stale copy observed and to be fixed in any revamp: hero said "11 cabinets online · 1 runs locally" (actual: 14 + 1), and an "In development: Subway Surfers-like" chip (that game shipped as Metro Dash; docs/GAMES.md lists in-development: none).

## Capabilities and Constraints

- 15 games, each with: title, genre tagline, one-paragraph description, controls, and a Play URL (absolute `https://vs4vijay.github.io/vibecoding/<slug>/`); Dustline links to GitHub instead ("Run locally").
- Product truth to preserve: all game names, URLs, descriptions, and controls verbatim (factual copy — confirmed from docs/GAMES.md and the incumbent hub).
- No external origins: system font stacks, inline SVG motifs and favicon (data-URI), zero network requests beyond the page itself.
- Dark scheme (`color-scheme: dark`) matches every game in the catalog.
- Accessibility floor in the incumbent: labelled SVGs, `aria-labelledby` cards, `:focus-visible` styles, `prefers-reduced-motion` support — must survive the revamp.
- Responsive: current grid is 1/2/3 columns at 680/1020px; traffic includes phones (several games advertise touch controls).

## Brand Commitments

- Name **"Vibecoding Arcade"** — used in `<title>`, README, and deploy docs. *(Treated as binding on repo evidence; rename question went unanswered.)*
- Pitch **"browser games built with AI — procedural everything, zero assets, no installs"** — meta description copy. *(Treated as binding on the same evidence.)*

## Evidence on Hand

- 15 real games with live URLs, controls, and descriptions: the incumbent `games-hub/index.html` + the live-games table in docs/GAMES.md.
- Reference screenshots of the games themselves exist in some game folders (e.g. `lugaru-combat/shots/`), but nothing curated for marketing use — do not fabricate testimonials, player counts, ratings, or press.

## Product Principles

1. **Play is one click away** — the shelf exists to get visitors into a game, not to keep them on the hub.
2. **Every cabinet is real** — only shipped games get cards; counts and links stay truthful.
3. **The catalog is the content** — 15 distinct games with distinct identities; the hub should make the breadth legible.
4. **Self-contained by construction** — no build step, no external origins, no binary assets.

## Accessibility & Inclusion

Preserve the incumbent floor: keyboard-reachable cards and links, visible focus, reduced-motion opt-out, labelled motifs, sufficient contrast on dark ground. Touch users are first-class (several games are touch-first).
