---
platform: web
theme_name: Sky Glass Minimal
mode: light
---

# DESIGN.md — Kit-Kat

A calm, airy, light sky-blue web interface built around frosted semi-transparent surfaces, thin hairline borders, and a disciplined pill-and-rounded-corner geometry. Soft atmospheric glass containers float over a muted slate-sky backdrop, letting crisp ink-black typography and selective luminous accents (sky blue and soft sunlit lime) carry visual hierarchy without clutter.

## Color Palette & Roles

| Token | CSS Var | Hex | Semantic Role & Contrast |
| --- | --- | --- | --- |
| Primary | `--color-primary` | `#4CC3F7` | Sky-blue accent for primary send actions, active highlights, and focus rings |
| On Primary | `--color-on-primary` | `#072233` | High-contrast ink navy text/iconography on primary (`8.8:1` approx.) |
| Secondary | `--color-secondary` | `#D6EEF7` | Soft sky-mist surface tint for secondary buttons, badges, and active chips |
| On Secondary | `--color-on-secondary` | `#122330` | Dark slate text/icons on secondary surfaces (`12.1:1` approx.) |
| Tertiary | `--color-tertiary` | `#C4F261` | Playful sunlit lime accent reserved for floating primary `+` creation FABs |
| On Tertiary | `--color-on-tertiary` | `#142605` | Deep forest ink on tertiary lime surfaces (`13.2:1` approx.) |
| Neutral | `--color-neutral` | `#5C7485` | Muted slate-sky neutral for atmospheric structure and subdued iconography |
| Frame Background | `--color-frame-bg` | `#DCEBF2` | Light sky-blue page backdrop (pairs with subtle vertical mist gradient to `#EDF5F9`) |
| Tile Background | `--color-tile-bg` | `#F4F9FC` | Icy frosted card base; render at `rgba(244, 249, 252, 0.72)` with backdrop blur for glass depth |
| Tile Border | `--color-tile-border` | `rgba(18, 43, 64, 0.10)` | Thin `1px` cool hairline border defining frosted card edges |
| Input Background | `--color-input-bg` | `rgba(255, 255, 255, 0.65)` | Semi-transparent pill input surface with blur |
| Input Border | `--color-input-border` | `rgba(18, 43, 64, 0.12)` | Thin `1px` hairline border around inputs and composers |
| Nav Background | `--color-nav-bg` | `rgba(244, 249, 252, 0.78)` | Floating translucent navigation bar surface with blur |
| Text Primary | `--color-text-primary` | `#11181F` | Ink-black headlines, body copy, and active nav glyphs (`15.8:1` on tile bg) |
| Text Muted | `--color-text-muted` | `#5B6B78` | Cool slate eyebrows, placeholders, and inactive nav labels (`5.0:1` on tile bg) |
| Inverted Background | `--color-inverted-bg` | `#12161A` | High-contrast ink-black pill CTAs (e.g., "Start Learning") |
| On Inverted | `--color-on-inverted` | `#FFFFFF` | Pure white text/iconography on inverted pill buttons (`18.1:1` approx.) |
| Destructive | `--color-destructive` | `#D93848` | Error alerts, validation states, and destructive actions |
| On Destructive | `--color-on-destructive` | `#FFFFFF` | White text/iconography on destructive controls (`4.8:1` approx.) |

## Typography Rules

Clean neo-grotesk sans-serif with tight headline tracking and calm, even body rhythm.

| Role | Font Family | Weight | Size | Line-Height | Letter-Spacing | Transform |
| --- | --- | --- | --- | --- | --- | --- |
| Headline | `Inter, ui-sans-serif, system-ui, -apple-system, sans-serif` | `600` | `1.75rem–2.25rem` (`28px–36px`) | `1.15` | `-0.025em` | `none` |
| Body | `Inter, ui-sans-serif, system-ui, -apple-system, sans-serif` | `400` | `0.9375rem–1rem` (`15px–16px`) | `1.5` | `-0.005em` | `none` |
| Label | `Inter, ui-sans-serif, system-ui, -apple-system, sans-serif` | `500` | `0.75rem–0.875rem` (`12px–14px`) | `1.3` | `0em` | `none` |
| Mono | `ui-monospace, SFMono-Regular, Menlo, monospace` | `500` | `0.8125rem` (`13px`) | `1.4` | `0em` | `none` |

## Shape, Borders & Elevation

Consistent nesting of rounded containers (`22px–24px`) with full-pill (`9999px`) interactive controls and uniform `1px` hairline borders.

- **Radii:**
  - Frame / outer shell: `24px`
  - Tile / frosted card: `22px`
  - Buttons (all variants): `9999px` (pill)
  - Inputs / search bars: `9999px` (pill)
  - FAB: `9999px` (pill)
  - Navigation bar: `9999px` (pill)
  - Icon buttons: `9999px` (circle)
- **Borders:**
  - Tile border width: `1px` solid `var(--color-tile-border)`
  - Input border width: `1px` solid `var(--color-input-border)`
  - Outlined button border width: `1px` solid `var(--color-input-border)`
  - Inner glass highlight: subtle `inset 0 1px 0 rgba(255, 255, 255, 0.85)` paired with `backdrop-filter: blur(18px) saturate(140%)`
- **Elevation (`box-shadow`):**
  - Tile: `0 12px 32px rgba(26, 62, 89, 0.08), 0 1px 3px rgba(26, 62, 89, 0.04), inset 0 1px 0 rgba(255, 255, 255, 0.85)`
  - Button: `0 4px 14px rgba(76, 195, 247, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.55)`
  - FAB: `0 6px 20px rgba(196, 242, 97, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.65)`
  - Nav: `0 10px 28px rgba(26, 62, 89, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.8)`

## Component Stylings & Interaction States

### Buttons

All buttons use `border-radius: 9999px`, `height: 40px–44px`, horizontal padding `20px–24px`, `Label` typography (`500`, `14px`), and transition `150ms cubic-bezier(0.22, 1, 0.36, 1)`.

- **Primary (Sky Pill):** Background `--color-primary` (optional subtle top-to-bottom light sky gradient `#7DD8FA -> #4CC3F7`), text `--color-on-primary`, soft inner specular rim.
  - Default: full saturation, `--shadow-button`
  - Hover: `opacity: 0.92`, slight lift `translateY(-1px)`
  - Active / Pressed: `transform: scale(0.97)`
  - Focus-Visible: `outline: none; box-shadow: 0 0 0 2px #4CC3F7, 0 0 0 4px rgba(76, 195, 247, 0.28)`
  - Disabled: `opacity: 0.45; cursor: not-allowed; box-shadow: none`
- **Secondary (Mist Pill):** Background `--color-secondary`, text `--color-on-secondary`, border `1px solid var(--color-tile-border)`.
  - Default: flat translucent sky mist
  - Hover: darken tint slightly (`rgba(198, 229, 243, 0.92)`)
  - Active / Pressed: `transform: scale(0.97)`
  - Focus-Visible: `box-shadow: 0 0 0 2px #4CC3F7`
  - Disabled: `opacity: 0.45; cursor: not-allowed`
- **Inverted (Ink Pill):** Background `--color-inverted-bg`, text `--color-on-inverted`, border `none`. Used for high-priority editorial card CTAs.
  - Default: solid `#12161A`
  - Hover: background `#20272E`
  - Active / Pressed: `transform: scale(0.97)`
  - Focus-Visible: `box-shadow: 0 0 0 2px #FFFFFF, 0 0 0 4px #4CC3F7`
  - Disabled: `opacity: 0.4; cursor: not-allowed`
- **Outlined (Hairline Pill):** Background `rgba(255, 255, 255, 0.45)`, text `--color-text-primary`, border `1px solid var(--color-input-border)`.
  - Default: frosted hairline pill
  - Hover: background `rgba(255, 255, 255, 0.78)`
  - Active / Pressed: `transform: scale(0.97)`
  - Focus-Visible: `box-shadow: 0 0 0 2px #4CC3F7`
  - Disabled: `opacity: 0.45; cursor: not-allowed`

### Inputs

- Pill-shaped (`9999px`) with `height: 44px`, horizontal padding `18px`, `1px solid var(--color-input-border)`, background `--color-input-bg`, and `backdrop-filter: blur(14px)`.
- Default: muted placeholder `--color-text-muted`, subtle crisp hairline border.
- Hover: border darkens slightly to `rgba(18, 43, 64, 0.2)`.
- Focus-Visible: border `#4CC3F7`, `box-shadow: 0 0 0 3px rgba(76, 195, 247, 0.22)`.
- Active / Filled: text `--color-text-primary`, clean crisp icons inside left/right slots.
- Disabled: `opacity: 0.5; background: rgba(220, 235, 242, 0.5); cursor: not-allowed`.

### Cards & Stacked Shells

- Outer frosted glass shell (`border-radius: 24px`, `padding: 12px–16px`, subtle cool translucent fill + `1px` hairline border) may wrap an inner elevated light tile (`border-radius: 20px–22px`, `padding: 20px–24px`, `var(--shadow-tile)`) to establish gentle layered hierarchy without heavy drop shadows.
- Default: crisp frosted surface, hairline edge.
- Hover (interactive cards only): subtle border brighten `rgba(255, 255, 255, 0.95)` and shadow lift.
- Active / Pressed: `transform: scale(0.99)`.
- Focus-Visible: `box-shadow: 0 0 0 2px #4CC3F7`.
- Disabled: `opacity: 0.55; pointer-events: none`.

### Navigation

- Floating frosted pill bar (`border-radius: 9999px`, background `--color-nav-bg`, `backdrop-filter: blur(20px)`, `1px solid var(--color-tile-border)`, `var(--shadow-nav)`).
- Active item uses ink-black `--color-text-primary` solid icon + label; inactive items use `--color-text-muted`.
- Hover: transition icon/label color toward `--color-text-primary`.
- Active / Pressed: `transform: scale(0.96)`.
- Focus-Visible: `box-shadow: 0 0 0 2px #4CC3F7`.
- Disabled: `opacity: 0.4; pointer-events: none`.

### Floating Action Button (FAB)

- Oversized horizontal pill or circle (`border-radius: 9999px`, min-height `48px`, min-width `68px` for pill or `48px` for circular icon), tinted with `--color-tertiary` (`#C4F261` sunlit lime) or `--color-primary` (`#4CC3F7` sky blue), dark crisp icon, `var(--shadow-fab)`.
- Hover: `opacity: 0.94; transform: translateY(-1px)`.
- Active / Pressed: `transform: scale(0.96)`.
- Focus-Visible: `box-shadow: 0 0 0 2px #142605, 0 0 0 4px rgba(196, 242, 97, 0.5)`.
- Disabled: `opacity: 0.45; cursor: not-allowed; box-shadow: none`.

## Layout Principles

- **Grid & Structure:** Single-column or 12-column CSS Grid (`gap: 16px` mobile/compact, `24px` desktop) inside a max-width container (`max-width: 1120px`, horizontal padding `20px–32px`).
- **Spacing Scale:** `4px` base unit — `4 / 8 / 12 / 16 / 20 / 24 / 32 / 48px`. Generous internal breathing room (`20px–24px` card padding) preserves minimalism.
- **Responsive Breakpoints:**
  - `< 640px` (mobile): stacked cards, compact `16px` gutters, floating bottom pill nav.
  - `640px–1023px` (tablet): 2-column Bento grid, `20px` gutters.
  - `>= 1024px` (desktop): 3-column or 12-column asymmetric Bento layout, `24px` gutters, top or floating centered pill navigation.
- **Atmospheric Backdrop:** Soft vertical linear gradient from muted sky slate (`#8EB3C6` at top) into pale airy ice (`#DCEBF2` -> `#EDF5F9`) so translucent cards visibly frost and separate cleanly.

## Do / Don't

- **Do:** Pair translucent surfaces (`rgba` + `backdrop-filter: blur(18px)`) with crisp `1px` hairline borders and a subtle white top inner highlight.
- **Do:** Keep corners strictly consistent — large rounded radii (`22px–24px`) for containers/cards and full pills (`9999px`) for buttons, inputs, FABs, and nav bars.
- **Do:** Anchor light sky-blue translucency with crisp ink-black typography (`#11181F`) and inverted black pill CTAs for strong scannability.
- **Do:** Use the sunlit lime tertiary (`#C4F261`) sparingly — reserve it for one signature floating creation action per view.
- **Don't:** Use thick borders (`>= 2px`), hard neo-brutalist offset shadows, or sharp `0px` corners that break the soft pill aesthetic.
- **Don't:** Use pure flat `#FFFFFF` backgrounds behind glass cards; frosted blur needs a soft sky-blue atmospheric backdrop underneath to read properly.
- **Don't:** Stack white text directly onto light sky blue (`#4CC3F7`) or lime (`#C4F261`); always use the dark ink `on_*` tokens for accessible contrast.
- **Don't:** Introduce heavy textures, cluttered badges, or competing neon accents that distract from the minimal, airy mood.
