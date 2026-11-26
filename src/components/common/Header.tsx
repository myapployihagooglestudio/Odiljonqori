/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Top Navigation Bar (Strict 3-Zone Contract)
 * Zone 1: Single-line brand wordmark
 * Zone 2: 5 concise single-line nav links with active hairline underline
 * Zone 3: 1 primary CTA action
 */

import React from 'react';
import { BookOpen } from 'lucide-react';

export type PrimaryRoute =
  | 'home'
  | 'quran'
  | 'surah_detail'
  | 'reader'
  | 'audio'
  | 'hub'
  | 'profile'
  | 'favorites'
  | 'history'
  | 'settings'
  | 'admin';

interface HeaderProps {
  activeTab: PrimaryRoute;
  setActiveTab: (tab: PrimaryRoute) => void;
}

export const Header: React.FC<HeaderProps> = ({ activeTab, setActiveTab }) => {
  const navLinks: Array<{ id: PrimaryRoute; label: string; match: PrimaryRoute[] }> = [
    { id: 'home', label: 'Bosh sahifa', match: ['home'] },
    { id: 'quran', label: "Qur'on", match: ['quran', 'surah_detail'] },
    { id: 'audio', label: 'Tilovatlar', match: ['audio'] },
    { id: 'hub', label: 'Ilm va Ibodat', match: ['hub'] },
    { id: 'profile', label: 'Kabinet', match: ['profile', 'favorites', 'history', 'settings', 'admin'] },
  ];

  return (
    <header className="sticky top-0 z-30 h-14 sm:h-16 liquid-glass-subtle border-b border-[var(--border-subtle)] transition-colors duration-200">
      <div className="max-w-[1440px] mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className="font-display text-base sm:text-lg font-extrabold tracking-[0.06em] text-[var(--text-primary)] hover:text-[var(--text-accent)] transition-colors whitespace-nowrap shrink-0 min-h-[40px] flex items-center"
        >
          ODILJON QORI
        </button>

        {/* Zone 2: 5 Clean Single-Line Navigation Links */}
        <nav
          aria-label="Asosiy navigatsiya"
          className="hidden md:flex items-center gap-7"
        >
          {navLinks.map((item) => {
            const isActive = item.match.includes(activeTab);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-[1px] h-[2px] rounded-full bg-[var(--accent-primary)]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary Action CTA */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('reader')}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-xs sm:text-sm font-semibold hover:opacity-92 tactile-press whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>Mushaf</span>
          </button>
        </div>
      </div>
    </header>
  );
};
