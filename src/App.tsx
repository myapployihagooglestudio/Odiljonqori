/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Main Application Shell & Adaptive Navigation Controller (Phase 01)
 */

import React, { useState, useEffect, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { AudioProvider } from './context/AudioContext';
import { Header, PrimaryRoute } from './components/common/Header';
import { Sidebar } from './components/common/Sidebar';
import { BottomNav } from './components/common/BottomNav';
import { FloatingAudioPlayer } from './components/player/FloatingAudioPlayer';
import { FullAudioPlayerModal } from './components/player/FullAudioPlayerModal';

import { HomeView } from './views/HomeView';
import { QuranListView } from './views/QuranListView';
import { SurahDetailView } from './views/SurahDetailView';
import { QuranReaderView } from './views/QuranReaderView';
import { AudioLibraryView } from './views/AudioLibraryView';
import { IslamicHubView, HubSectionId } from './views/IslamicHubView';
import { FavoritesView } from './views/FavoritesView';
import { HistoryView } from './views/HistoryView';
import { SettingsView } from './views/SettingsView';
import { ProfileView } from './views/ProfileView';
import { AdminView } from './views/AdminView';
import { PAGE_TRANSITION, runViewTransition } from './design-system/motion';

function AppShell() {
  const { reducedMotion } = useTheme();
  const [activeTab, setActiveTab] = useState<PrimaryRoute>('home');
  const [hubSection, setHubSection] = useState<HubSectionId>('hifz');
  const [selectedSurahNumber, setSelectedSurahNumber] = useState<number>(1);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('odiljon_sidebar_collapsed') === 'true';
  });

  const navigateTo = useCallback(
    (tab: PrimaryRoute, subSection?: string) => {
      runViewTransition(() => {
        if (tab === 'hub' && subSection) {
          setHubSection(subSection as HubSectionId);
        }
        setActiveTab(tab);
      }, reducedMotion);
      window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    },
    [reducedMotion]
  );

  const handleOpenSurah = useCallback(
    (surahNumber: number) => {
      setSelectedSurahNumber(surahNumber);
      navigateTo('surah_detail');
    },
    [navigateTo]
  );

  const handleOpenInMushaf = useCallback(
    (surahNumber: number) => {
      setSelectedSurahNumber(surahNumber);
      navigateTo('reader');
    },
    [navigateTo]
  );

  const handleToggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('odiljon_sidebar_collapsed', String(next));
      return next;
    });
  };

  // Keyboard-first navigation shortcuts (Alt+1..6)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === '1') navigateTo('home');
      else if (e.key === '2') navigateTo('quran');
      else if (e.key === '3') navigateTo('reader');
      else if (e.key === '4') navigateTo('audio');
      else if (e.key === '5') navigateTo('hub');
      else if (e.key === '6') navigateTo('profile');
      else if (e.key === '7') navigateTo('settings');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigateTo]);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] aurora-canvas flex flex-col transition-colors duration-200">
      {/* Skip to Main Content (Accessibility) */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[var(--accent-primary)] focus:text-[var(--text-on-accent)] focus:font-bold"
      >
        Asosiy kontentga o'tish
      </a>

      {/* Strict 3-Zone Top Bar */}
      <Header activeTab={activeTab} setActiveTab={(tab) => navigateTo(tab)} />

      {/* Adaptive Desktop Split-Shell (Collapsible Sidebar + Generous 1440px Canvas) */}
      <div className="flex-1 flex w-full max-w-[1440px] mx-auto">
        <Sidebar
          activeTab={activeTab}
          setActiveTab={(tab) => navigateTo(tab)}
          collapsed={sidebarCollapsed}
          onToggleCollapse={handleToggleSidebar}
        />

        <main
          id="main-content"
          className="flex-1 min-w-0 px-4 sm:px-6 lg:px-10 pt-6 sm:pt-8"
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={reducedMotion ? false : PAGE_TRANSITION.initial}
              animate={PAGE_TRANSITION.animate}
              exit={reducedMotion ? undefined : PAGE_TRANSITION.exit}
            >
              {activeTab === 'home' && (
                <HomeView
                  onNavigateTab={(tab, sub) => navigateTo(tab, sub)}
                  onOpenSurah={handleOpenSurah}
                />
              )}

              {activeTab === 'quran' && (
                <QuranListView
                  onOpenSurah={handleOpenSurah}
                  onOpenReader={handleOpenInMushaf}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                />
              )}

              {activeTab === 'surah_detail' && (
                <SurahDetailView
                  surahNumber={selectedSurahNumber}
                  onBack={() => navigateTo('quran')}
                  onOpenSurah={handleOpenSurah}
                  onOpenInMushaf={handleOpenInMushaf}
                />
              )}

              {activeTab === 'reader' && (
                <QuranReaderView
                  initialSurahNumber={selectedSurahNumber}
                  onNavigateSurah={(num) => setSelectedSurahNumber(num)}
                />
              )}

              {activeTab === 'audio' && (
                <AudioLibraryView onOpenSurah={handleOpenSurah} />
              )}

              {activeTab === 'hub' && (
                <IslamicHubView
                  initialSection={hubSection}
                  onOpenSurah={handleOpenSurah}
                />
              )}

              {activeTab === 'profile' && (
                <ProfileView
                  onNavigateCabinet={(tab) => navigateTo(tab)}
                  onNavigateHub={(sub) => navigateTo('hub', sub)}
                  onOpenSurah={handleOpenSurah}
                />
              )}

              {activeTab === 'favorites' && (
                <FavoritesView
                  onOpenSurah={handleOpenSurah}
                  onNavigateCabinet={(tab) => navigateTo(tab)}
                />
              )}

              {activeTab === 'history' && (
                <HistoryView
                  onOpenSurah={handleOpenSurah}
                  onNavigateCabinet={(tab) => navigateTo(tab)}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView onNavigateCabinet={(tab) => navigateTo(tab)} />
              )}

              {activeTab === 'admin' && <AdminView />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Persistent Liquid Glass Mini Audio Bar */}
      <FloatingAudioPlayer />

      {/* Expanded Fullscreen Audio Player Modal */}
      <FullAudioPlayerModal />

      {/* Mobile Floating Liquid Glass Bottom Navigation */}
      <BottomNav activeTab={activeTab} setActiveTab={(tab) => navigateTo(tab)} />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AudioProvider>
        <AppShell />
      </AudioProvider>
    </ThemeProvider>
  );
}
