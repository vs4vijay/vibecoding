---
name: Vibecoding Arcade
description: "Issue 01 of a print-quality game magazine — cool newsprint, one heavy ink, CMYK press furniture, cover lines that launch games."
colors:
  paper: "#f0f1ee"
  tint: "#e7e8e2"
  ink: "#171512"
  ink-soft: "rgba(23, 21, 18, 0.26)"
  dim: "#6b675c"
  mag: "#d6106e"
  mag-hover: "#c30e64"
  mag-text: "#b00d5b"
  mag-lift: "#f0338e"
  cyan: "#0087c8"
  yel: "#f2c500"
typography:
  display:
    fontFamily: "Barlow Condensed, Arial Narrow, Arial, sans-serif"
    fontSize: "clamp(3.1rem, 9vw, 6rem)"
    fontWeight: 900
    lineHeight: 0.96
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Barlow Condensed, Arial Narrow, Arial, sans-serif"
    fontSize: "clamp(2.3rem, 4.6vw, 3.5rem)"
    fontWeight: 900
    lineHeight: 1
    letterSpacing: "0"
  title:
    fontFamily: "Barlow Condensed, Arial Narrow, Arial, sans-serif"
    fontSize: "1.72rem"
    fontWeight: 700
    lineHeight: 1.04
    letterSpacing: "0.015em"
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Helvetica Neue, Helvetica, Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "normal"
  label:
    fontFamily: "ui-monospace, SF Mono, Cascadia Code, Menlo, Consolas, Liberation Mono, monospace"
    fontSize: "0.76rem"
    fontWeight: 500
    lineHeight: 1.7
    letterSpacing: "normal"
rounded:
  none: "0"
  focus: "2px"
  key: "3px"
spacing:
  xs: "10px"
  sm: "16px"
  md: "22px"
  lg: "34px"
  xl: "44px"
  xxl: "52px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "Barlow Condensed 700, 0.95rem/1, uppercase, letter-spacing 0.2em"
    padding: "15px 24px 14px"
  button-primary-hover:
    backgroundColor: "{colors.mag-hover}"
    textColor: "{colors.paper}"
  coverline:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    padding: "13px 8px 12px 4px"
  coverline-hover:
    backgroundColor: "{colors.mag-hover}"
    textColor: "{colors.paper}"
  dept-tab:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "Barlow Condensed 700, 0.95rem/1, uppercase, letter-spacing 0.18em"
    padding: "9px 18px 8px"
  dept-tab-hover:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  play-link:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "Barlow Condensed 700, 0.88rem/1, uppercase, letter-spacing 0.22em"
    padding: "0 0 6px"
  specs-tray:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "9px 12px 10px"
---

# Design System: Vibecoding Arcade

## Overview

**Creative North Star: "Issue 01: The Procedural Issue"**

The hub is printed, not built: the first issue of a game magazine set on a cool bleached-newsprint sheet — never warm cream, never the neon arcade the category defaults to. One heavy near-black ink does all the structural work (type, rules, bands, buttons); the CMYK identity is a press system, not a UI palette — it lives in registration marks, folio color bars, misregistered plate ghosts in the artwork, and one authored load moment where the masthead's plates print into register. Density is print density: mono captions, boxed control trays, a barcode, honest counts — and the depth cue is ink itself, because nothing on the page casts a shadow.

Interaction follows light-as-state discipline: hover is a fill, never a glow. Cover lines flood process magenta and flip their text to paper; department tabs flood ink; the primary button floods the deepened magenta grade. The world refuses, and the refusal is structural: no neon glow, no CRT scanlines, no dark ground (the page ships `color-scheme: light`), no card boxes, no drop shadows, no rounded corners, no invented press history — the colophon names the repository as the archive.

> **Cited adaptation (finish review).** The issue furniture — issue line, barcode, counts — is banded in a ruled strip **beneath the centered masthead**, not set to its right as the FIRST VIEWPORT contract drew it. This is a recorded, intentional adaptation from an unattended run with an assigned direction (seed key `1eb6b939`, code-led build); the banded strip is the print convention the build committed to, and future surfaces keep it.

**Key Characteristics:**
- Cool newsprint ground paced by full-bleed band interludes (tint, then ink) between departments
- One structural ink plus three press inks used strictly as an ink system: registration marks, plate chips, ghost plates, color bars
- Barlow Condensed uppercase for all display; system sans for reading; mono confined to press furniture
- Structure by rules and bands: hairline top rules on features, 3px department heads, no card boxes, zero shadows
- Signature motion: masthead CMYK plates print into register (~1s), then re-split on hover; ink-in reveals on scroll
- Every artwork motif is a misregistered two-plate print — a cyan ghost offset under its master via `<use>`

## Colors

A two-ink press sheet — one warm-black structural ink on cooled paper — with a true process identity (cyan/magenta/yellow) kept at arm's length from anything that must be read.

### Primary
- **Press Ink** (`#171512`, `--ink`): the structural ink. Body and display text, every rule and border, department tab fills, the primary button, the colophon band, scrollbar thumb. If it holds the page together, it prints in this ink.
- **Process Magenta** (`#d6106e`, `--mag`): the house spot color, for fills and artwork only — cover-plate and motif masters, ghost plates, barcode stripes, the editor's drop cap, colophon brand interpunct. Never carries body-size text on paper.

### Secondary
- **Press Cyan** (`#0087c8`, `--cyan`): the under-plate. Every motif's misregistered ghost, plus small artwork accents. Decorative by design; never text, never a control.
- **Press Yellow** (`#f2c500`, `--yel`): furniture and artwork detail only — plate chips and motif accents (signal rails, a setting sun). The rarest ink in the system.

### Tertiary (the functional magenta grades)
- **Interactive Magenta** (`#c30e64`, `--mag-hover`): the hover/focus fill grade — floods under paper-flipped text on cover lines and the primary button.
- **Magenta, on paper** (`#b00d5b`, `--mag-text`): the read-on-paper grade (6.06:1) for magenta *text* — genre tags, provenance highlights, the FREE stamp, desk-counter interpuncts.
- **Magenta, on ink** (`#f0338e`, `--mag-lift`): the lifted grade (4.83:1) for magenta text sitting on the ink band — feature meta bold, play links and colophon link hovers.

### Neutral
- **Cool Newsprint** (`#f0f1ee`, `--paper`): the page ground; also text and kbd faces on the ink band, and the highlight stripe inside motifs.
- **Newsprint Tint** (`#e7e8e2`, `--tint`): the full-bleed department band and the boxed cover-plate ground — one step of ink density between paper and ink.
- **Hairline Ink** (`rgba(23,21,18,.26)`, `--ink-soft`): the lightest mark the press makes — cover-line dividers and the scrollbar track rule.
- **Desk Grey** (`#6b675c`, `--dim`): captions, genre lines, control labels, provenance meta — secondary reading on paper (4.98:1) and tint (4.58:1). On the ink band, secondary text greys up to an unpinned one-off (`#b5b1a3`).

### Named Rules
**The Two-Ink Rule.** Structure prints in one ink (Press Ink) on one ground (Cool Newsprint); cyan, magenta and yellow are press identity, not UI palette — they appear as registration furniture, plate ghosts, and artwork fills, and never carry text or controls.

**The Functional Magenta Rule.** Magenta that must be read or clicked is graded to its ground: `--mag-text` on paper (6.06:1), `--mag-lift` on ink (4.83:1); the bright artwork grade (`--mag`) stays under fills, plates, and decorative arrows only.

**The Honest Furniture Rule.** Press furniture states facts and only facts — a live clock, real counts, a decorative barcode marked `aria-hidden`; nothing fakes an edition, a stat, or a back issue.

## Typography

**Display Font:** Barlow Condensed (self-hosted woff2 at weights 500/700/900, `fonts/`, SIL OFL; fallback "Arial Narrow", Arial)
**Body Font:** system sans stack (-apple-system / BlinkMacSystemFont / Segoe UI / Helvetica Neue)
**Label/Mono Font:** system ui-monospace stack (SF Mono / Cascadia Code / Menlo / Consolas)

**Character:** A condensed grotesk shouting headlines at newsprint speed over a plain, unhurried system sans; mono is the machine-room voice of the press — captions, controls, counts — set lowercase with tabular numerals.

### Hierarchy
- **Display** (900, clamp(3.1rem, 9vw, 6rem)/0.96, tracking −0.015em, uppercase): the masthead, once per page. The cover-story title runs a step down (900, clamp(2.5rem, 5vw, 4rem)/0.98).
- **Headline** (900, clamp(2.3rem, 4.6vw, 3.5rem)/1, uppercase): department titles; the editor's desk at clamp(2rem, 4vw, 2.9rem); "Also inside" at 1.55rem with .06em tracking; colophon brand at 1.5rem.
- **Title** (700, 1.72rem/1.04, tracking .015em, uppercase): feature titles; cover-line titles at 1.42rem/1.05; the "+more" row at 1.05rem with .14em tracking.
- **Body** (400, 1rem/1.6; decks .94–1.05rem at 1.62–1.72): reading copy, measured — feature decks cap at 44ch, cover deck 66ch, desk column 68ch.
- **Label** (mono 500/700, .72–.78rem, normal tracking, lowercase, tabular numerals): folio, captions, specs trays, provenance meta, counters. Smallest functional text is 0.72rem (11.5px). Short labels — buttons, tabs, tags, tray headers — run uppercase instead: Barlow Condensed 700 at .18–.22em, or mono at .2–.24em.

### Named Rules
**The Three-Voice Rule.** Barlow Condensed owns every headline, the system sans owns every paragraph, and the mono stack owns only press furniture — folio, captions, control trays, barcode, meta lines. No fourth voice enters the issue.

**The Wide-Track Cap Rule.** Wide letter-spacing (.18–.24em) is reserved for short uppercase labels; anything that wraps or reads as a sentence keeps normal tracking and lowercase.

**The Tight Cap Rule.** Display leading stays at 0.96–1.05 — uppercase condensed type is set solid, never floated in air.

## Layout

One strict measure governs the whole issue: a single centered wrap (max-width 1240px, 28px side padding, 18px under 640px). Departments are full-bleed bands — paper, then tint, then ink — that stack vertically like folded signatures; band background is the page's pacing device. Inside a band, a 12-column grid (34px gutters) places features at span 4 (three-up), span 6 (two-up), or span 12 (a horizontal strip with a fixed 170px motif column). Every feature hangs from a 1px hairline top rule: 22px of air above the rule, 20px below it, no box around any of it.

The cover spread is a ruled 1.4fr/1fr split — cover story left, "Also inside" cover-line stack right — that collapses to one column under 980px; features reflow to span 6 at 980px and span 12 at 640px, where the strip motif stacks over its body. Section rhythm is constant: departments pad 44px top / 52px bottom; the folio, masthead strip, and close bar are simple wrapping flex rows.

### Named Rules
**The Fixed-Pitch Rule.** One wrap, one 12-column grid, one rhythm for the entire issue — features align to the pitch; nothing floats free of it.

**The Rule-Not-Box Rule.** Structure comes from ink rules (1px hairlines, 3px department heads) and band changes — never from card boxes, panels, or shadows.

## Elevation & Depth

Flat by construction: the system ships zero box shadows (and no text shadows); nothing lifts, nothing floats, hover fills instead of elevating. Depth is ink density — the eye steps from paper (`#f0f1ee`) through tint (`#e7e8e2`) into the full ink band (`#171512`) — and rule weight (1px hairlines versus 3px heads). The only illusion of depth is deliberate misregistration: cyan ghost plates offset ~(3px, 2.5px) beneath their masters, and the masthead plates splitting ±3–4px out of register.

### Named Rules
**The Ink-Density Depth Rule.** Never add a shadow to deepen; step the ink (paper → tint → ink) or thicken the rule instead.

## Shapes

Squared, machined corners. The system's only radii are 3px on `kbd` keys and 2px on `:focus-visible` outlines; every container, button, tab, tray, band, and motif area is square. Borders are the form language: 1px ink borders box the cover plate and the controls tray; 1px rules divide, 3px rules head. Arrows are 2px-stroke inline SVG lines, never glyphs or icon fonts.

### Named Rules
**The Squared Rule.** Everything is square; radius exists only as 2–3px on kbd faces and focus rings.

## Components

### The masthead
Centered Barlow Condensed 900 uppercase, built from three stacked copies of the title: two ghost plates (cyan, magenta) in `mix-blend-mode: multiply` beneath the ink text. On load (JS-gated) the plates print into register over ~1s `cubic-bezier(.16,1,.3,1)` (magenta delayed .12s); once printed, hover re-splits them ±3px,±2px in 0.5s. Without JavaScript the plates sit in register and the title simply reads. Reduced motion pins everything in register.

### The issue strip and folio
The masthead's issue strip bands the issue line, a barcode (ink bars with magenta stripes, `aria-hidden`), and the truthful-count stats line between a 3px top rule and a 1px bottom rule beneath the centered title. The top folio is its own 1px-ruled row — site URL, registration marks flanking a small CMYK plate chip (13px squares: cyan, magenta, yellow, ink), and a live press-time clock (mono, tabular numerals) with a magenta FREE stamp. This folio furniture — a second, small CMYK color bar plus the running clock — is OWN-WORLD press furniture, recorded exactly as shipped. The close bar repeats the plate chip at 24×12px beside the department tabs.

### Cover lines
Direct play links in a ruled stack (1px ink top rule, soft hairline dividers). Each row is a two-column grid: condensed uppercase title over a mono genre line, arrow at the right. Hover/focus floods the row Interactive Magenta and flips title, genre, and arrow to paper; the arrow nudges 5px right. The "+9 more" variant floods ink instead, its arrow turning bright magenta.

### Buttons
- **Shape:** square (0 radius)
- **Primary ("Play free"):** Press Ink block with paper text; Barlow Condensed 700 0.95rem uppercase at .2em tracking; padding 15px 24px 14px; 2px-stroke SVG arrow.
- **Hover / Focus:** floods to Interactive Magenta (`#c30e64`) in 0.16s; focus ring is 2px ink, offset 3px (paper-colored on the ink band).
- **Play link (feature-level):** no fill — a heavy 3px ink underline beneath condensed caps at .22em tracking; hover flips text and underline to `--mag-text` (`--mag-lift` on the ink band) and nudges the arrow 5px.

### Department tab strip
Condensed 700 caps at .18em tracking, separated and closed by 1px ink borders; hover/focus fills Press Ink and flips the label to paper. Sits in the close bar beside the plate chip.

### Feature blocks
A hairline top rule, then a motif SVG (128px tall; 110px in the strip layout): every motif is a two-plate print — a cyan `<use>` ghost at translate(3, 2.5) under a magenta or ink master, aria-labelled, with corner registration marks on the cover plate. Below: feature title (condensed 700), deck (≤44ch), a boxed CONTROLS tray (1px ink border, .24em mono uppercase label, `kbd` keys), a mono provenance meta line ("0 art assets · verbs"), and the heavy-underline play link. On the ink band every token inverts: paper rules and text, `#b5b1a3` captions, paper-bordered trays, ink kbd faces with paper keys, lifted magenta for text accents.

### Editor's desk and colophon
The desk sets a 68ch system-sans column opened by a Process Magenta drop cap (4.6rem, weight 900) and closes with a mono counter line using magenta interpuncts. The colophon is the ink band's second use: paper mono text, links underlined in magenta that lift to `--mag-lift` on hover, and a condensed brand line. It names the repository as the archive — no fabricated back issues.

## Do's and Don'ts

### Do:
- **Do** set every display line in Barlow Condensed uppercase at 0.96–1.05 leading, and hand anything longer than a line to the system sans.
- **Do** express hover as an ink fill that flips the text color (cover lines → `#c30e64` with paper text; tabs and the "+more" row → ink), never as a glow, lift, or shadow.
- **Do** build new artwork as misregistered two-plate SVGs: a cyan `<use>` ghost at translate(3, 2.5) under a magenta/ink master, with an `aria-label` on the svg and no raster assets.
- **Do** keep mono furniture lowercase with normal tracking and tabular numerals; reserve wide-tracked uppercase (0.18–0.24em) for short labels only.
- **Do** invert honestly on ink bands: paper rules and text, `#b5b1a3` captions, `--mag-lift` for magenta text, paper-colored focus outlines.
- **Do** gate all motion behind the `.js` class and `prefers-reduced-motion` — no-JS and reduced-motion visitors get the full issue, static and in register.

### Don't:
- **Don't** reintroduce the arcade default: no neon glow, no CRT scanlines, no dark ground — the issue prints `color-scheme: light` on cool newsprint.
- **Don't** add box shadows, lifted cards, or rounded corners; depth is ink density and corners are square (2–3px exists only on kbd/focus).
- **Don't** set readable text in bright artwork magenta (`#d6106e`) or yellow (`#f2c500`); use the graded magentas (`--mag-text` on paper, `--mag-lift` on ink).
- **Don't** let cyan or yellow carry text, controls, or meaning-bearing lines — they are plate ghosts, artwork, and furniture only.
- **Don't** fake press facts: no invented back issues, stats, or stamps — the colophon names the repository as the archive.
- **Don't** break the fixed pitch: no off-grid floaters, no second container width, and never a warm cream ground — newsprint stays cool.
