/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Collapsible Desktop Navigation Sidebar
 * Adaptive architectural rail with keyboard-first access & 4-mode theme switcher.
 */

import React from 'react';
import {
  Home,
  BookOpen,
  BookMarked,
  Headphones,
  Compass,
  Bookmark,
  History,
  Settings,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  Sparkles,
  Monitor,
  User,
} from 'lucide-react';
import { PrimaryRoute } from './Header';
import { useTheme } from '../../context/ThemeContext';
import { AppearanceMode } from '../../design-system/tokens';

interface SidebarProps {
  activeTab: PrimaryRoute;
  setActiveTab: (tab: PrimaryRoute) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  collapsed,
  onToggleCollapse,
}) => {
  const { appearanceMode, setAppearanceMode } = useTheme();

  const sections: Array<{
    title: string;
    items: Array<{ id: PrimaryRoute; label: string; icon: React.ComponentType<{ className?: string }> }>;
  }> = [
    {
      title: "Qur'on va Tilovat",
      items: [
        { id: 'home', label: 'Bosh sahifa', icon: Home },
        { id: 'quran', label: '114 ta Sura va Juz', icon: BookOpen },
        { id: 'reader', label: 'Mushaf Mutolaa', icon: BookMarked },
        { id: 'audio', label: 'Odiljon Qori Audio', icon: Headphones },
      ],
    },
    {
      title: 'Ilm va Ibodat',
      items: [{ id: 'hub', label: 'Hifz, Zikr va Namoz', icon: Compass }],
    },
    {
      title: 'Shaxsiy Kabinet',
      items: [
        { id: 'profile', label: 'Profil va Statistika', icon: User },
        { id: 'favorites', label: 'Sevimlilar', icon: Bookmark },
        { id: 'history', label: 'Tinglash tarixi', icon: History },
        { id: 'settings', label: 'Sozlamalar', icon: Settings },
        { id: 'admin', label: 'Boshqaruv Markazi', icon: ShieldCheck },
      ],
    },
  ];

  const themeChoices: Array<{ id: AppearanceMode; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'emerald-dark', label: 'Zumrad', icon: Moon },
    { id: 'ivory-light', label: 'Yorug\'', icon: Sun },
    { id: 'oled-dark', label: 'OLED', icon: Sparkles },
    { id: 'auto', label: 'Avto', icon: Monitor },
  ];

  return (
    <aside
      aria-label="Yon navigatsiya paneli"
      className={`hidden xl:flex flex-col shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-canvas-alt)]/70 transition-[width] duration-200 sticky top-16 h-[calc(100vh-4rem)] ${
        collapsed ? 'w-[76px]' : 'w-[252px]'
      }`}
    >
      <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        {sections.map((section) => (
          <div key={section.title} className="space-y-1">
            {!collapsed && (
              <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-[var(--text-muted)]">
                {section.title}
              </p>
            )}
            {section.items.map((item) => {
              const Icon = item.icon;
              const isActive =
                activeTab === item.id || (item.id === 'quran' && activeTab === 'surah_detail');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={collapsed ? item.label : undefined}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[42px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    collapsed ? 'justify-center' : ''
                  } ${
                    isActive
                      ? 'bg-[var(--accent-primary-soft)] text-[var(--text-accent)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* Bottom Theme Mode Switcher & Collapse Control */}
      <div className="p-3 border-t border-[var(--border-subtle)] space-y-2.5">
        {!collapsed && (
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            {themeChoices.map((mode) => {
              const Icon = mode.icon;
              const active = appearanceMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setAppearanceMode(mode.id)}
                  title={mode.label}
                  className={`flex flex-col items-center justify-center py-1.5 rounded-lg text-[10px] font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 mb-0.5" />
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Panelni kengaytirish' : 'Panelni yig\'ish'}
          className={`w-full flex items-center gap-2.5 px-3 py-2 min-h-[40px] rounded-xl text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors ${
            collapsed ? 'justify-center' : ''
          }`}
        >
          {collapsed ? (
            <PanelLeftOpen className="w-4 h-4 shrink-0" />
          ) : (
            <>
              <PanelLeftClose className="w-4 h-4 shrink-0" />
              <span>Panelni yig'ish</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
};
