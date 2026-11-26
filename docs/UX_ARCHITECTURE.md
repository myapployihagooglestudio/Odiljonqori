# ODILJON QORI — Phase 01 UX & Navigation Architecture

## 1. Adaptive Navigation Shell
- **Top Navigation Bar (`src/components/common/Header.tsx`)**: Follows a strict single-row 3-zone contract:
  1. Single-line `ODILJON QORI` wordmark.
  2. 5 primary destinations (`Bosh sahifa`, `Qur'on`, `Tilovatlar`, `Ilm va Ibodat`, `Kabinet`).
  3. Single primary CTA (`Mushaf`).
- **Collapsible Desktop Sidebar (`src/components/common/Sidebar.tsx`)**: Shown on `xl:` (`>= 1280px`), supports collapse/expand persistence (`252px` / `76px`), section grouping, and instant 4-mode theme switching.
- **Floating Liquid Glass Bottom Bar (`src/components/common/BottomNav.tsx`)**: Shown on mobile (`< 768px`), thumb-zone anchored, `60px` height with `>= 46px` touch targets.
- **Keyboard Shortcuts**: `Alt+1` (Home), `Alt+2` (Quran Directory), `Alt+3` (Mushaf Reader), `Alt+4` (Audio Library), `Alt+5` (Islamic Hub), `Alt+6` (Settings), plus `Escape` to dismiss sheets/modals and a Skip-to-Content link.

## 2. Complete Screen & Module Map
- **Home Dashboard (`HomeView`)**: Editorial sanctuary hero, Odiljon Qori continuation card, interactive daily worship goals checklist, daily Ayah reflection, Hifz/Cabinet snapshot, ecosystem shortcuts, featured surahs, and recent history/bookmarks.
- **Quran Hub (`QuranListView`, `SurahDetailView`, `QuranReaderView`)**:
  - 114 Surah Directory (grid/list, sort by Mushaf/revelation/ayah count, Makkiy/Madaniy/Audio/Juz filters).
  - 30 Juz Directory.
  - Uncluttered Mushaf Sanctuary with dedicated paper/emerald/OLED reading surface modes, verse-by-verse mode, tap-to-inspect Ayah BottomSheet, bookmarks, copy, and live audio sync.
- **Audio Library & Qari Profile (`AudioLibraryView`, `FloatingAudioPlayer`, `FullAudioPlayerModal`)**: Genuine Odiljon Qori availability status (no fabricated audio), persistent mini-player, and expanded album-style player with synced Ayah queue, speed (`0.75x`–`2x`), repeat modes, and MediaSession integration.
- **Islamic Ecosystem (`IslamicHubView`)**: Hifz & Muroja'a 114-surah tracker, tactile Dhikr counter, Tajwid rules & real 114-surah Quran Quiz, authentic Quranic/Prophetic Duas & Sahih Hadiths, Qibla bearing compass (spherical trigonometry to Kaaba) + Prayer Times structure, and Phase 01 AI Assistant architectural preview.
- **Personal Cabinet (`FavoritesView`, `HistoryView`, `SettingsView`)**: Bookmarks, history resume/clear, 4-theme switcher, typography & Mushaf controls, reduced-motion override, notifications toggle, and cache management.
- **Admin Control Center (`AdminView`)**: Preserves 100% of server-verified single permanent admin authentication, 114-surah management, Firebase Storage audio upload, Ayah Timestamp Sync Studio, Firestore live connectivity probe, JSON backup/restore, Audit Logs, and adds the Phase 01 Admin Modules architectural roadmap tab.
