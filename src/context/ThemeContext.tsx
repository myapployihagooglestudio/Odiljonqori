/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — 4-Mode Appearance & Reading Typography Context
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { AppearanceMode, ArabicFontChoice } from '../design-system/tokens';

export type ThemeMode = 'dark' | 'light';
export type ArabicFont = ArabicFontChoice;
export type FontSize = 'normal' | 'large' | 'xlarge';
export type MushafSurfaceMode = 'theme' | 'warm-paper' | 'emerald' | 'oled';

interface ThemeContextType {
  // 4-mode appearance API
  appearanceMode: AppearanceMode;
  resolvedTheme: 'emerald-dark' | 'ivory-light' | 'oled-dark';
  setAppearanceMode: (mode: AppearanceMode) => void;

  // Backward-compatible light/dark helpers
  theme: ThemeMode;
  setTheme: (t: ThemeMode) => void;
  toggleTheme: () => void;

  // Quran typography & reader settings
  arabicFont: ArabicFont;
  setArabicFont: (f: ArabicFont) => void;
  fontSize: FontSize;
  setFontSize: (s: FontSize) => void;
  showTranslation: boolean;
  setShowTranslation: (val: boolean) => void;
  showTransliteration: boolean;
  setShowTransliteration: (val: boolean) => void;
  autoScroll: boolean;
  setAutoScroll: (val: boolean) => void;
  mushafSurface: MushafSurfaceMode;
  setMushafSurface: (val: MushafSurfaceMode) => void;
  reducedMotion: boolean;
  setReducedMotion: (val: boolean) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function resolveMode(mode: AppearanceMode): 'emerald-dark' | 'ivory-light' | 'oled-dark' {
  if (mode === 'auto') {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
      return 'ivory-light';
    }
    return 'emerald-dark';
  }
  return mode;
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [appearanceMode, setAppearanceModeState] = useState<AppearanceMode>(() => {
    const saved = localStorage.getItem('odiljon_theme_mode');
    if (saved === 'emerald-dark' || saved === 'ivory-light' || saved === 'oled-dark' || saved === 'auto') {
      return saved;
    }
    const legacy = localStorage.getItem('odiljon_theme');
    if (legacy === 'light') return 'ivory-light';
    return 'emerald-dark';
  });

  const [resolvedTheme, setResolvedTheme] = useState<'emerald-dark' | 'ivory-light' | 'oled-dark'>(() =>
    resolveMode(appearanceMode)
  );

  const [arabicFont, setArabicFontState] = useState<ArabicFont>(() => {
    const saved = localStorage.getItem('odiljon_arabic_font');
    if (saved === 'amiri' || saved === 'naskh' || saved === 'scheherazade') return saved;
    return 'amiri';
  });

  const [fontSize, setFontSizeState] = useState<FontSize>(() => {
    const saved = localStorage.getItem('odiljon_font_size');
    if (saved === 'normal' || saved === 'large' || saved === 'xlarge') return saved;
    return 'large';
  });

  const [showTranslation, setShowTranslationState] = useState<boolean>(() => {
    const raw = localStorage.getItem('odiljon_show_translation');
    return raw !== null ? raw === 'true' : true;
  });

  const [showTransliteration, setShowTransliterationState] = useState<boolean>(() => {
    const raw = localStorage.getItem('odiljon_show_transliteration');
    return raw !== null ? raw === 'true' : false;
  });

  const [autoScroll, setAutoScrollState] = useState<boolean>(() => {
    const raw = localStorage.getItem('odiljon_auto_scroll');
    return raw !== null ? raw === 'true' : true;
  });

  const [mushafSurface, setMushafSurfaceState] = useState<MushafSurfaceMode>(() => {
    const raw = localStorage.getItem('odiljon_mushaf_surface');
    if (raw === 'theme' || raw === 'warm-paper' || raw === 'emerald' || raw === 'oled') return raw;
    return 'theme';
  });

  const [reducedMotion, setReducedMotionState] = useState<boolean>(() => {
    const raw = localStorage.getItem('odiljon_reduced_motion');
    if (raw !== null) return raw === 'true';
    return typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      : false;
  });

  const applyThemeToDocument = useCallback((resolved: 'emerald-dark' | 'ivory-light' | 'oled-dark') => {
    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (resolved === 'ivory-light') {
      root.classList.remove('dark');
      root.style.backgroundColor = '#F3EFE4';
      root.style.colorScheme = 'light';
      metaTheme?.setAttribute('content', '#F3EFE4');
    } else if (resolved === 'oled-dark') {
      root.classList.add('dark');
      root.style.backgroundColor = '#000000';
      root.style.colorScheme = 'dark';
      metaTheme?.setAttribute('content', '#000000');
    } else {
      root.classList.add('dark');
      root.style.backgroundColor = '#071A16';
      root.style.colorScheme = 'dark';
      metaTheme?.setAttribute('content', '#071A16');
    }
  }, []);

  useEffect(() => {
    const nextResolved = resolveMode(appearanceMode);
    setResolvedTheme(nextResolved);
    applyThemeToDocument(nextResolved);

    localStorage.setItem('odiljon_theme_mode', appearanceMode);
    localStorage.setItem('odiljon_theme', nextResolved === 'ivory-light' ? 'light' : 'dark');

    if (appearanceMode === 'auto' && typeof window !== 'undefined' && window.matchMedia) {
      const media = window.matchMedia('(prefers-color-scheme: light)');
      const handleChange = () => {
        const updated = resolveMode('auto');
        setResolvedTheme(updated);
        applyThemeToDocument(updated);
      };
      media.addEventListener('change', handleChange);
      return () => media.removeEventListener('change', handleChange);
    }
  }, [appearanceMode, applyThemeToDocument]);

  useEffect(() => {
    document.documentElement.setAttribute('data-reduced-motion', String(reducedMotion));
    localStorage.setItem('odiljon_reduced_motion', String(reducedMotion));
  }, [reducedMotion]);

  const setAppearanceMode = (mode: AppearanceMode) => setAppearanceModeState(mode);

  const theme: ThemeMode = resolvedTheme === 'ivory-light' ? 'light' : 'dark';

  const setTheme = (t: ThemeMode) => {
    setAppearanceModeState(t === 'light' ? 'ivory-light' : 'emerald-dark');
  };

  const toggleTheme = () => {
    setAppearanceModeState((prev) => {
      const currentResolved = resolveMode(prev);
      return currentResolved === 'ivory-light' ? 'emerald-dark' : 'ivory-light';
    });
  };

  const setArabicFont = (f: ArabicFont) => {
    setArabicFontState(f);
    localStorage.setItem('odiljon_arabic_font', f);
  };

  const setFontSize = (s: FontSize) => {
    setFontSizeState(s);
    localStorage.setItem('odiljon_font_size', s);
  };

  const setShowTranslation = (val: boolean) => {
    setShowTranslationState(val);
    localStorage.setItem('odiljon_show_translation', String(val));
  };

  const setShowTransliteration = (val: boolean) => {
    setShowTransliterationState(val);
    localStorage.setItem('odiljon_show_transliteration', String(val));
  };

  const setAutoScroll = (val: boolean) => {
    setAutoScrollState(val);
    localStorage.setItem('odiljon_auto_scroll', String(val));
  };

  const setMushafSurface = (val: MushafSurfaceMode) => {
    setMushafSurfaceState(val);
    localStorage.setItem('odiljon_mushaf_surface', val);
  };

  const setReducedMotion = (val: boolean) => {
    setReducedMotionState(val);
  };

  return (
    <ThemeContext.Provider
      value={{
        appearanceMode,
        resolvedTheme,
        setAppearanceMode,
        theme,
        setTheme,
        toggleTheme,
        arabicFont,
        setArabicFont,
        fontSize,
        setFontSize,
        showTranslation,
        setShowTranslation,
        showTransliteration,
        setShowTransliteration,
        autoScroll,
        setAutoScroll,
        mushafSurface,
        setMushafSurface,
        reducedMotion,
        setReducedMotion,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within ThemeProvider');
  return context;
};
