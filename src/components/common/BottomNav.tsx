/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Floating Liquid Glass Mobile Bottom Navigation
 * Thumb-zone ergonomic navigation with >= 44px touch targets & <= 15% viewport height cap.
 */

import React from 'react';
import { Home, BookOpen, Headphones, Compass, User } from 'lucide-react';
import { PrimaryRoute } from './Header';
import { triggerHaptic } from '../../design-system/motion';

interface BottomNavProps {
  activeTab: PrimaryRoute;
  setActiveTab: (tab: PrimaryRoute) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, setActiveTab }) => {
  const tabs: Array<{
    id: PrimaryRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    match: PrimaryRoute[];
  }> = [
    { id: 'home', label: 'Asosiy', icon: Home, match: ['home'] },
    { id: 'quran', label: "Qur'on", icon: BookOpen, match: ['quran', 'surah_detail', 'reader'] },
    { id: 'audio', label: 'Tilovat', icon: Headphones, match: ['audio'] },
    { id: 'hub', label: 'Ibodat', icon: Compass, match: ['hub'] },
    { id: 'profile', label: 'Kabinet', icon: User, match: ['profile', 'favorites', 'history', 'settings', 'admin'] },
  ];

  return (
    <nav
      aria-label="Mobil navigatsiya"
      className="md:hidden fixed bottom-2.5 left-3 right-3 z-30 pb-safe pointer-events-none"
    >
      <div className="pointer-events-auto max-w-md mx-auto h-[60px] rounded-2xl liquid-glass px-1.5 grid grid-cols-5 items-center">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.match.includes(activeTab);
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setActiveTab(tab.id);
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[46px] flex flex-col items-center justify-center rounded-xl transition-colors relative tactile-press ${
                isActive
                  ? 'text-[var(--text-accent)] bg-[var(--accent-primary-soft)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="w-[20px] h-[20px]" />
              <span className="text-[10px] mt-0.5 font-semibold tracking-tight whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
