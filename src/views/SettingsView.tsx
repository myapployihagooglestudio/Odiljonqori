/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Settings, 4-Mode Appearance Switcher, Notifications Center & Accessibility
 */

import React, { useState } from 'react';
import {
  Check,
  Trash2,
  Info,
  ShieldCheck,
  Bell,
  BellRing,
  Clock,
  User,
} from 'lucide-react';
import { useTheme, MushafSurfaceMode } from '../context/ThemeContext';
import { APPEARANCE_MODES, ARABIC_FONT_OPTIONS } from '../design-system/tokens';
import { SurfaceCard, FeedbackBanner } from '../components/ui/DesignPrimitives';
import { PrimaryRoute } from '../components/common/Header';
import { triggerHaptic } from '../design-system/motion';
import {
  getNotificationPreferences,
  saveNotificationPreferences,
} from '../services/storageService';
import type { NotificationPreferences } from '../types/quran';

interface SettingsViewProps {
  onNavigateCabinet?: (tab: PrimaryRoute) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ onNavigateCabinet }) => {
  const {
    appearanceMode,
    setAppearanceMode,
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
  } = useTheme();

  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(() =>
    getNotificationPreferences()
  );
  const [browserPermission, setBrowserPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  const updateNotifPref = <K extends keyof NotificationPreferences>(
    key: K,
    value: NotificationPreferences[K]
  ) => {
    setNotifPrefs((prev) => {
      const next = { ...prev, [key]: value };
      saveNotificationPreferences(next);
      return next;
    });
    setStatusMessage('Bildirishnoma sozlamalari saqlandi.');
  };

  const handleRequestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setStatusMessage("Ushbu brauzer tizim bildirishnomalarini qo'llab-quvvatlamaydi.");
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setBrowserPermission(perm);
      if (perm === 'granted') {
        new Notification("ODILJON QORI — Eslatmalar faollashtirildi", {
          body: `Kunlik Hifz va mutolaa eslatmasi (${notifPrefs.reminderTime}) tayyor.`,
        });
        setStatusMessage("Brauzer bildirishnomalari muvaffaqiyatli ruxsat etildi.");
      } else {
        setStatusMessage("Brauzer bildirishnomalariga ruxsat berilmadi. Brauzer sozlamalaridan yoqishingiz mumkin.");
      }
    } catch {
      setStatusMessage("Bildirishnoma ruxsatini so'rashda xatolik yuz berdi.");
    }
  };

  const handleClearCache = () => {
    localStorage.removeItem('odiljon_qori_history');
    localStorage.removeItem('odiljon_qori_surahs_cache');
    setConfirmClearCache(false);
    setStatusMessage("Mahalliy kesh muvaffaqiyatli tozalandi. Yangilangan ma'lumotlar bazadan yuklanadi.");
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-28">
      {/* Personal Cabinet Sub-Navigation */}
      {onNavigateCabinet && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          {(
            [
              { id: 'profile', label: 'Profil va Statistika' },
              { id: 'favorites', label: 'Sevimlilar' },
              { id: 'history', label: 'Tinglash tarixi' },
              { id: 'settings', label: 'Bildirishnomalar va Sozlamalar' },
              { id: 'admin', label: 'Boshqaruv Markazi' },
            ] as Array<{ id: PrimaryRoute; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigateCabinet(item.id)}
              className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                item.id === 'settings'
                  ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                  : 'surface-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Header */}
      <div className="space-y-1">
        <p className="text-xs font-semibold text-[var(--text-accent)]">
          Shaxsiy kabinet · Bildirishnomalar, Ko&apos;rinish va Qulaylik
        </p>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)]">
          Bildirishnomalar va Ilova Sozlamalari
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          Eslatmalar jadvali, to&apos;rt xil vizual mavzu, Qur&apos;on xati va mutolaa sozlamalari
        </p>
      </div>

      {statusMessage && (
        <FeedbackBanner
          type="success"
          message={statusMessage}
          onDismiss={() => setStatusMessage(null)}
        />
      )}

      {/* 1. Notifications & Reminders Center */}
      <SurfaceCard elevated padding="md" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--text-accent)] inline-flex items-center gap-1.5">
              <BellRing className="w-3.5 h-3.5" />
              <span>Bildirishnomalar markazi</span>
            </p>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Namoz, Hifz va kunlik mutolaa eslatmalari
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Brauzer holati:{' '}
              <strong className="text-[var(--text-primary)]">
                {browserPermission === 'granted'
                  ? 'Ruxsat berilgan'
                  : browserPermission === 'denied'
                  ? 'Bloklangan'
                  : browserPermission === 'unsupported'
                  ? "Qo'llab-quvvatlanmaydi"
                  : "So'ralmagan"}
              </strong>
            </p>
          </div>

          <button
            type="button"
            onClick={handleRequestBrowserNotifications}
            disabled={browserPermission === 'unsupported'}
            className="min-h-[40px] px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-xs font-bold inline-flex items-center gap-2 tactile-press disabled:opacity-50"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>
              {browserPermission === 'granted'
                ? 'Sinov bildirishnomasini yuborish'
                : 'Brauzer ruxsatini yoqish'}
            </span>
          </button>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] pt-1">
          {[
            {
              key: 'prayerReminders' as const,
              title: 'Namoz vaqtlari eslatmasi',
              desc: 'Tanlangan shahringiz bo‘yicha keyingi namoz kirishidan oldin eslatish',
            },
            {
              key: 'hifzReviewReminder' as const,
              title: "Hifz va Muroja'a takrorlash eslatmasi",
              desc: "Muddati yetgan suralarni o'z vaqtida takrorlash haqida xabar",
            },
            {
              key: 'dailyWirdReminder' as const,
              title: "Kunlik Qur'on mutolaasi (Vird)",
              desc: "Har kuni belgilangan soatda mutolaa qilishni yodga solish",
            },
            {
              key: 'quietHoursEnabled' as const,
              title: 'Tungi sokin soatlar (23:00 — 04:30)',
              desc: 'Tungi vaqtda ortiqcha bildirishnomalarni vaqtincha cheklash',
            },
          ].map((item) => (
            <label
              key={item.key}
              className="py-3 flex items-center justify-between gap-4 cursor-pointer"
            >
              <div>
                <span className="text-sm font-semibold text-[var(--text-primary)] block">
                  {item.title}
                </span>
                <span className="text-xs text-[var(--text-muted)]">{item.desc}</span>
              </div>
              <input
                type="checkbox"
                checked={notifPrefs[item.key]}
                onChange={(e) => updateNotifPref(item.key, e.target.checked)}
                className="w-5 h-5 rounded accent-[var(--accent-primary)] shrink-0"
              />
            </label>
          ))}
        </div>

        <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <Clock className="w-4 h-4 text-[var(--text-accent)]" />
            <span>Asosiy kunlik eslatma vaqti:</span>
          </div>
          <input
            type="time"
            aria-label="Kunlik eslatma vaqti"
            value={notifPrefs.reminderTime}
            onChange={(e) => updateNotifPref('reminderTime', e.target.value)}
            className="min-h-[40px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-sm font-mono tabular-nums text-[var(--text-primary)]"
          />
        </div>
      </SurfaceCard>

      {/* 2. Four Coordinated Appearance Modes */}
      <SurfaceCard padding="md" className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            Ko&apos;rinish rejimi (4 xil mavzu)
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            O&apos;zgarishlar oq miltillashsiz darhol barcha sahifalarga qo&apos;llanadi
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {APPEARANCE_MODES.map((mode) => {
            const active = appearanceMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setAppearanceMode(mode.id);
                }}
                className={`p-4 rounded-2xl border text-left transition-all flex items-start justify-between gap-3 tactile-press ${
                  active
                    ? 'bg-[var(--accent-primary-soft)] border-[var(--border-strong)]'
                    : 'bg-[var(--bg-surface-muted)] border-[var(--border-subtle)] hover:border-[var(--border-default)]'
                }`}
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center gap-1.5">
                    {mode.swatches.map((hex, i) => (
                      <span
                        key={i}
                        style={{ backgroundColor: hex }}
                        className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[var(--text-primary)]">{mode.label}</p>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">{mode.subtitle}</p>
                  </div>
                </div>

                {active && (
                  <span className="w-6 h-6 rounded-full bg-[var(--accent-primary)] text-[var(--text-on-accent)] flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </SurfaceCard>

      {/* 3. Quran Typography & Mushaf Reading Comfort */}
      <SurfaceCard padding="md" className="space-y-5">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            Qur&apos;on xati va Mushaf ko&apos;rinishi
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Harakatlar, ligaturalar va satr oralig&apos;i mukammal ko&apos;rinishi uchun optimallashtirilgan
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {ARABIC_FONT_OPTIONS.map((opt) => {
            const active = arabicFont === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setArabicFont(opt.id)}
                className={`p-4 rounded-2xl border text-center transition-colors space-y-2 ${
                  active
                    ? 'bg-[var(--accent-primary-soft)] border-[var(--border-strong)]'
                    : 'bg-[var(--bg-surface-muted)] border-[var(--border-subtle)] hover:border-[var(--border-default)]'
                }`}
              >
                <span className={`${opt.className} text-2xl text-[var(--text-primary)] block leading-relaxed`}>
                  الْقُرْآنُ الْكَرِيمُ
                </span>
                <span className="text-xs font-bold text-[var(--text-primary)] block">
                  {opt.label}
                </span>
                <span className="text-[11px] text-[var(--text-muted)] block">
                  {opt.description}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-subtle)]">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--text-muted)]">Matn o&apos;lchami</p>
            <div className="grid grid-cols-3 gap-2">
              {(['normal', 'large', 'xlarge'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setFontSize(sz)}
                  className={`min-h-[40px] rounded-xl text-xs font-bold border transition-colors ${
                    fontSize === sz
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] border-transparent'
                      : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  {sz === 'normal' ? 'Kichik' : sz === 'large' ? "O'rta" : 'Katta'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--text-muted)]">Mushaf sahifa foni</p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'theme', label: 'Tizim mavzusi' },
                  { id: 'warm-paper', label: "Mushaf qog'ozi" },
                  { id: 'emerald', label: 'Zumrad tun' },
                  { id: 'oled', label: 'OLED qora' },
                ] as Array<{ id: MushafSurfaceMode; label: string }>
              ).map((surf) => (
                <button
                  key={surf.id}
                  type="button"
                  onClick={() => setMushafSurface(surf.id)}
                  className={`min-h-[40px] rounded-xl text-xs font-semibold border transition-colors ${
                    mushafSurface === surf.id
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] border-transparent'
                      : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  {surf.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </SurfaceCard>

      {/* 4. Reading & Accessibility Preferences */}
      <SurfaceCard padding="md" className="space-y-3">
        <h2 className="text-base font-bold text-[var(--text-primary)] mb-1">
          Mutolaa va Harakat Sozlamalari
        </h2>

        <div className="divide-y divide-[var(--border-subtle)]">
          {[
            {
              title: "O'zbekcha tarjimani ko'rsatish",
              desc: "Har bir oyat ostida o'zbekcha ma'nolar tarjimasi ko'rsatiladi",
              checked: showTranslation,
              onChange: setShowTranslation,
            },
            {
              title: "Lotincha transkripsiyani ko'rsatish",
              desc: "O'qishni o'rganayotganlar uchun talaffuz yordamchisi",
              checked: showTransliteration,
              onChange: setShowTransliteration,
            },
            {
              title: 'Audio bilan avtomatik siljish (Auto-scroll)',
              desc: "Qiroat yangi oyatga o'tganda ekran avtomatik markazlashtiriladi",
              checked: autoScroll,
              onChange: setAutoScroll,
            },
            {
              title: 'Animatsiyalarni kamaytirish (Reduced Motion)',
              desc: "Past quvvatli qurilmalar va sokin harakat uchun soddalashtirilgan o'tishlar",
              checked: reducedMotion,
              onChange: setReducedMotion,
            },
          ].map((item) => (
            <label
              key={item.title}
              className="py-3.5 flex items-center justify-between gap-4 cursor-pointer"
            >
              <div>
                <span className="text-sm font-semibold text-[var(--text-primary)] block">
                  {item.title}
                </span>
                <span className="text-xs text-[var(--text-muted)]">{item.desc}</span>
              </div>
              <input
                type="checkbox"
                checked={item.checked}
                onChange={(e) => item.onChange(e.target.checked)}
                className="w-5 h-5 rounded accent-[var(--accent-primary)] shrink-0"
              />
            </label>
          ))}
        </div>
      </SurfaceCard>

      {/* 5. Profile Link, Admin Access & Cache Controls */}
      <SurfaceCard padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-primary-soft)] text-[var(--text-accent)] flex items-center justify-center">
              <User className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[var(--text-primary)]">Shaxsiy kabinet va Boshqaruv</p>
              <p className="text-xs text-[var(--text-muted)]">
                Statistika, bulutli sinxronlash va administrator boshqaruv markazi
              </p>
            </div>
          </div>

          {onNavigateCabinet && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigateCabinet('profile')}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-default)] text-xs font-semibold text-[var(--text-primary)]"
              >
                Profil va Statistika
              </button>
              <button
                type="button"
                onClick={() => onNavigateCabinet('admin')}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-default)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-2"
              >
                <ShieldCheck className="w-4 h-4 text-[var(--text-accent)]" />
                <span>Boshqaruv Markazi</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-start gap-2.5 text-xs text-[var(--text-muted)] leading-relaxed">
          <Info className="w-4 h-4 text-[var(--text-accent)] shrink-0 mt-0.5" />
          <p>
            <strong className="text-[var(--text-primary)]">ODILJON QORI</strong> — 114 sura,
            Usmoniy xatdagi asl Qur&apos;oni Karim matni, oyatma-oyat audio sinxronizatsiya, Hifz,
            Namoz vaqtlari va AI ilmiy yordamchiga ega mustaqil raqamli Qur&apos;on ekotizimi.
          </p>
        </div>

        <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
          <span>ODILJON QORI · 2026 Premium Ekotizim</span>

          {confirmClearCache ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearCache}
                className="px-3 py-1.5 rounded-lg bg-[var(--state-danger-bg)] text-[var(--state-danger)] font-bold"
              >
                Tasdiqlash
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearCache(false)}
                className="px-3 py-1.5 rounded-lg surface-card text-[var(--text-secondary)]"
              >
                Bekor qilish
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearCache(true)}
              className="text-[var(--state-danger)] hover:underline inline-flex items-center gap-1.5 font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Keshni tozalash</span>
            </button>
          )}
        </div>
      </SurfaceCard>
    </div>
  );
};
