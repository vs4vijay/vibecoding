# DRFT — Clean Slate identity

Chosen direction (round 1, option C). The visual reference is `branding/index.html`;
other directions explored are in `branding/explorations.html`.

## Idea

Fresh snow over footprints. The mark is a solid stem (what stays: you) and a
bowl of dots that shrink and come loose, drifting right. That is what Erase does
to a session, and the erase animation reuses it.

## Mark

- 100-unit grid. Stem `27,21` 11 × 58, radius 2. Bowl: seven dots on a 26-unit arc
  centred at `40,50`, radius stepping 5.4 → 2.8. Drift: four dots at 70–28% opacity.
- Geometry lives only in `branding/scripts/build.mjs` (`GEOMETRY`). Every SVG,
  VectorDrawable and PNG is generated from it: `rtk bun branding/scripts/build.mjs`.
- Adaptive foreground: scale 0.72 on the 108dp canvas, inside the 66dp safe circle.
- Below 24px use the opaque white silhouette (`ic_notification_drft`).
- Wordmark: lowercase `drft`, Albert Sans Light 300, tracking +0.04em. Clear space
  equals the stem width.

## Colour

Restrained: navy and powder do most of the work. Drift blue means protection and
focus. Thaw appears only on Erase — red on screen means something gets deleted.

| Token | Light | Dark | Role |
|---|---|---|---|
| `drft_ground` | `#F5F8FB` Powder | `#0B1530` Polar night | App background |
| `drft_surface` | `#FFFFFF` | `#14213F` | Bars, sheets |
| `drft_line` | `#CFE0F0` Glacier | `#253758` | Outlines |
| `drft_ink` | `#0E1B3D` Polar navy (15.9:1) | `#E8EEF6` Frost (15.5:1) | Text, mark |
| `drft_muted` | `#4A5878` (6.7:1) | `#9AAAC6` (7.7:1) | Secondary text |
| `drft_drift` | `#2F6FD6` (4.5:1) | `#7AA8F5` (7.5:1) | Shield, focus, links |
| `drft_thaw` | `#D92648`, white label 4.9:1 | `#FF5C77`, night label 6.1:1 | Erase only |
| `drft_icon_bg` | `#FFFFFF` | `#FFFFFF` | Adaptive icon background |

Contrast is measured against the matching ground.

## Type

Albert Sans (OFL), bundled. Display Light 300 40/44 −3%; Title SemiBold 600 20/26;
Body Regular 400 15/22; Label Bold 700 13/16. Weight carries hierarchy.

## Shape and motion

- Pills for the address bar and Erase (radius = height / 2); 14px for toasts and sheets.
- One easing: `cubic-bezier(.16, 1, .3, 1)`. Nothing bounces.
- Erase: text blurs out while ~120 dots appear in its place and drift right, the leading
  edge first (≈1.2s). The start screen and the "Session erased. Nothing kept." toast
  arrive at 1s. With Reduce Motion on, a 200ms crossfade.

## Settings

Same quiet system as the browser. Structure follows Focus at the pinned revision:
General, Privacy & security, Search, Advanced, and About DRFT (replaces "Mozilla").

- Screen: Powder ground; top bar with back arrow and 20sp SemiBold title. No
  collapsing headers or gradients.
- Groups: Surface cards, 16dp radius, 12dp apart, 1px soft dividers
  (`#E6EEF6` / `#1C2B4A`). Never a card inside a card.
- Category labels: 12.5sp SemiBold, Drift, sentence case; 20dp above, 8dp below.
- Rows: min 56dp. Title 14.5sp Medium ink; summary 12sp muted, one sentence.
  Leading 36dp icons only on the root screen; navigation rows end in a muted chevron.
- Switches: off = Glacier track + slate thumb; on = Drift track + surface thumb.
- Radios: Drift ring and dot. Theme applies immediately, no Save.
- Tip: one tinted card with the Drift shield, top of Privacy & security only.
- Red never appears in settings. A destructive confirmation is a dialog whose
  action button is Thaw.
- Copy names the effect and any breakage: "May break some videos and pages".
- No telemetry: there is no Data choices category and no crash-report row, prompt,
  or setting. About DRFT says so in one line: "DRFT collects no usage data and
  sends no crash reports."
- Data: there is no data-sharing setting because DRFT shares nothing. Never add
  telemetry toggles, study opt-ins, or crash-report prompts.

### Focus colour mapping

`android/res/values{,-night}/drft_focus_overrides.xml` (generated) gives 61 Focus
colour resources DRFT values. Names were checked against `values{,-night}/colors.xml`
at the pinned `FIREFOX_REV`. Pink accents (`accent`, `accentBright`,
`colorAccentSettings`, `focusContrastPink`) become Drift. `colorErase`,
`destructive` and `error` become Thaw. Home and header gradients go flat to the
ground. Unlisted resources keep upstream values; recheck the list when the pin
moves. Settings text stays Roboto until a font patch exists.

## Voice

Plain, calm, specific. Say what happened and what was removed. No fear, no hype,
no exclamation marks. Tagline: "Every session starts clean."

## Integration status

Assets are not wired into the build. Per `AGENTS.md`, branding and application-ID
patches wait for the Phase 9 gates (upstream baseline proven on device and in CI).
Firefox and Firefox Focus marks and colours must not be used.
