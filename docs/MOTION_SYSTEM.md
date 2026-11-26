# ODILJON QORI — Phase 01 Motion Design System

## 1. Core Principles
- **GPU-Composited Only**: Animations restrict motion strictly to `transform` and `opacity` (never animating layout geometry on scroll/hover).
- **Routine Feedback Budget**: Tactile presses, hover shifts, and route changes settle within `160ms–240ms` using `cubic-bezier(0.16, 1, 0.3, 1)` (`MOTION_EASE.expoOut`).
- **Interruptible Spring Physics**: `SegmentedControl` indicators and `BottomSheet` drawers use interruptible spring parameters defined in `src/design-system/motion.ts`.
- **Zero-Latency Content**: Essential Quran text and audio controls never wait on scroll-reveal triggers.

## 2. Implemented Motion Utilities (`src/design-system/motion.ts`)
- `MOTION_SPRINGS`: `tactile`, `sheet`, `navIndicator`.
- `PAGE_TRANSITION`: Lightweight route opacity + subtle vertical settling via `motion/react` `AnimatePresence`.
- `runViewTransition`: Progressive enhancement wrapper around `document.startViewTransition()` when available and motion is enabled.
- `triggerHaptic`: Safe `navigator.vibrate()` wrapper (`light`, `medium`, `success`) for tactile Tasbih clicks, goal completions, and play/pause controls.

## 3. Accessibility & Low-Power Compliance
- Honors OS `@media (prefers-reduced-motion: reduce)` automatically in `src/index.css`.
- Provides an explicit in-app **Animatsiyalarni kamaytirish (Reduced Motion)** toggle in `SettingsView` wired to `document.documentElement[data-reduced-motion="true"]` and `AppShell`.
