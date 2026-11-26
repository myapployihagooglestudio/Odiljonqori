# ODILJON QORI — Phase 01 Responsive Guidelines

## 1. Viewport Breakpoint Strategy
- **Smartphones (`375px–767px`)**: Single-column editorial flow, `56px` sticky header + `60px` floating Liquid Glass bottom bar (aggregate sticky footprint remains compact and thumb-reachable), `>= 44px` interactive hitboxes, and bottom-sheet drawers for verse inspection and reader typography.
- **Tablets / iPad (`768px–1279px`)**: 2-column Bento grids, full 3-zone top bar navigation, persistent floating mini-player anchored at bottom (`max-w-4xl`), and comfortable 65–75ch reading columns.
- **Desktop & Large Monitors (`>= 1280px` / `1440px` baseline)**: Full-width `1440px` shell combining the collapsible architectural `Sidebar` (`252px` / `76px`) with a generous multi-column workspace (`12-column` Bento hero & progress grids, `3-column` Surah cards, and `2-column` Dhikr/Tajwid/Qibla workspaces).

## 2. Layout Integrity & Overflow Safeguards
- Global `overflow-x: clip` prevents accidental horizontal scrollbars on all mobile and desktop widths.
- Single-line navigation links and segmented controls enforce `whitespace-nowrap shrink-0` with horizontal overflow scrolling (`scrollbar-none`) where needed.
- Generated image assets use strict aspect ratios (`16:9` hero sanctuary, `1:1` Qari emblem) with `object-cover` and contrast scrims (`>= 4.5:1`).
