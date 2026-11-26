/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Phase 01 Design Token Architecture & Asset Registry
 */

export const BRAND_PALETTE = {
  midnightEmerald: '#071A16',
  deepEmerald: '#103B2E',
  jade: '#1D6650',
  luxuryGold: '#D3B477',
  warmIvory: '#F3EFE4',
  sage: '#A9B7AF',
  darkSurface: '#182621',
  oledBlack: '#000000',
} as const;

export const APPEARANCE_MODES = [
  {
    id: 'emerald-dark',
    label: 'Zumrad Tungi',
    subtitle: 'Midnight Emerald & Luxury Gold',
    swatches: ['#071A16', '#103B2E', '#D3B477', '#F3EFE4'],
  },
  {
    id: 'ivory-light',
    label: 'Fil Suyagi Yorug\'',
    subtitle: 'Warm Ivory & Deep Emerald Ink',
    swatches: ['#F3EFE4', '#FAF8F2', '#103B2E', '#8C6826'],
  },
  {
    id: 'oled-dark',
    label: 'OLED Sof Qora',
    subtitle: 'True Black batareya tejovchi rejim',
    swatches: ['#000000', '#0B1210', '#D3B477', '#F3EFE4'],
  },
  {
    id: 'auto',
    label: 'Avtomatik Moslashuv',
    subtitle: 'Qurilma tizim rejimiga mos',
    swatches: ['#071A16', '#F3EFE4', '#1D6650', '#D3B477'],
  },
] as const;

export type AppearanceMode = (typeof APPEARANCE_MODES)[number]['id'];

export const ARABIC_FONT_OPTIONS = [
  {
    id: 'amiri',
    label: 'Amiri Quran (Usmoniy)',
    sample: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ',
    className: 'font-arabic-uthmani',
    description: 'Madina Mushafi ruhidagi klassik harakatli xat',
  },
  {
    id: 'naskh',
    label: 'Noto Naskh Arabic',
    sample: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ',
    className: 'font-arabic-naskh',
    description: 'Zamonaviy ekranlarda o\'ta tiniq va ravon nasx xati',
  },
  {
    id: 'scheherazade',
    label: 'Scheherazade New',
    sample: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ',
    className: 'font-arabic-scheherazade',
    description: 'Keng harakatli va an\'anaviy qiroat xati',
  },
] as const;

export type ArabicFontChoice = (typeof ARABIC_FONT_OPTIONS)[number]['id'];

export const BRAND_ASSETS = {
  heroSanctuary: '/src/assets/images/hero_sanctuary_emerald_1795712731688.jpg',
  qariEmblem: '/src/assets/images/qari_recitation_emblem_1795712732398.jpg',
  mushafPaper: '/src/assets/images/mushaf_illuminated_banner_1795712732163.jpg',
} as const;
