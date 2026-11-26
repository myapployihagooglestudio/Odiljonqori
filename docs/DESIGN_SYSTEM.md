# ODILJON QORI — Phase 01 Design System

## 1. Brand Positioning & Visual Identity
**ODILJON QORI — The Ultimate Quran Experience** is an independent Islamic digital Quran ecosystem designed around spiritual stillness, typographic dignity, and modern craftsmanship.

## 2. Primary Color Palette
| Token | Hex | Role |
|---|---|---|
| `--brand-midnight-emerald` | `#071A16` | Default Dark Emerald canvas background |
| `--brand-deep-emerald` | `#103B2E` | Primary structural emerald & light-mode primary CTA |
| `--brand-jade` | `#1D6650` | Interactive emerald hover & subtle aurora depth |
| `--brand-luxury-gold` | `#D3B477` | Dark/OLED primary accent, Quranic ayah medallions, focus ring |
| `--brand-warm-ivory` | `#F3EFE4` | Light-mode archival paper canvas & dark-mode primary ink |
| `--brand-sage` | `#A9B7AF` | Secondary tranquil text |
| `--brand-dark-surface` | `#182621` | Elevated card surface in Dark Emerald mode |

## 3. Four Coordinated Appearance Modes
Implemented via `data-theme` on `<html>`, Tailwind v4 `@custom-variant dark`, and zero-flash synchronous pre-hydration in `index.html`:
1. **Zumrad Tungi (`emerald-dark`)** — Default luxury midnight emerald canvas with gold accents.
2. **Fil Suyagi Yorug' (`ivory-light`)** — Warm archival ivory (`#F3EFE4`) with deep emerald ink (`#071A16`) and antique gold (`#8C6826`) verified for WCAG AA contrast.
3. **OLED Sof Qora (`oled-dark`)** — True black (`#000000`) canvas for nighttime reading and OLED power efficiency.
4. **Avtomatik Moslashuv (`auto`)** — Syncs automatically with OS `prefers-color-scheme`.

## 4. Typography System
- **Interface Body**: `Manrope` (weights 400–800) with `tabular-nums` for all surah numbers, durations, timestamps, and KPI counts.
- **Display Headings**: `Plus Jakarta Sans` with `text-wrap: balance`.
- **Arabic Quran Scripts** (zero letter-spacing, full `kern`/`liga`/`calt`/`mark`/`mkmk` shaping):
  - `Amiri Quran` / `Amiri` (default Uthmani style)
  - `Noto Naskh Arabic` (high-clarity screen Naskh)
  - `Scheherazade New` (classic broad diacritics)

## 5. Component Primitives (`src/components/ui/DesignPrimitives.tsx`)
- `SurfaceCard` (single-elevation hairline surface)
- `SectionHeader` (editorial eyebrow + balanced heading + single action)
- `SegmentedControl` (keyboard-accessible animated tab switcher)
- `BottomSheet` (detent modal drawer with Escape handling & mobile grab handle)
- `ProgressRing` (SVG circular progress indicator)
- `EmptyState`, `LoadingSkeleton`, `FeedbackBanner`
