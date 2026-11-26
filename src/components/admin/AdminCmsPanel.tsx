/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Admin Ecosystem CMS & Analytics Panel
 * Manages Qari profiles, protected Prayer Times overrides, Tajwid/Hifz lessons, and real platform metrics.
 */

import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Clock,
  Lock,
  Mic2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  EducationLesson,
  PrayerTimeOverride,
  PrayerTimesSchedule,
  QariProfile,
} from '../../types/quran';
import {
  deleteEducationLesson,
  deletePrayerOverride,
  fetchAdminAnalytics,
  fetchEducationLessons,
  fetchPrayerOverrides,
  fetchQariProfiles,
  saveEducationLesson,
  savePrayerOverride,
  saveQariProfile,
  type AdminAnalyticsMetrics,
} from '../../services/cmsService';
import { CITY_PRESETS } from '../../utils/prayerTimes';

interface AdminCmsPanelProps {
  onFeedback: (text: string, isError?: boolean) => void;
}

const EMPTY_TIMES: PrayerTimesSchedule = {
  fajr: '05:15',
  sunrise: '06:40',
  dhuhr: '12:30',
  asr: '16:15',
  maghrib: '18:20',
  isha: '19:45',
};

const PRAYER_FIELDS: Array<{ key: keyof PrayerTimesSchedule; label: string }> = [
  { key: 'fajr', label: 'Bomdod (Fajr)' },
  { key: 'sunrise', label: 'Quyosh' },
  { key: 'dhuhr', label: 'Peshin (Dhuhr)' },
  { key: 'asr', label: 'Asr' },
  { key: 'maghrib', label: 'Shom (Maghrib)' },
  { key: 'isha', label: 'Xufton (Isha)' },
];

export const AdminCmsPanel: React.FC<AdminCmsPanelProps> = ({ onFeedback }) => {
  const [section, setSection] = useState<'analytics' | 'prayer' | 'qaris' | 'education'>('prayer');
  const [loading, setLoading] = useState(true);

  // Analytics
  const [analytics, setAnalytics] = useState<AdminAnalyticsMetrics | null>(null);

  // Prayer overrides
  const [overrides, setOverrides] = useState<Record<string, PrayerTimeOverride>>({});
  const [selectedCityId, setSelectedCityId] = useState<string>(CITY_PRESETS[0].id);
  const [overrideDateKey, setOverrideDateKey] = useState<string>('');
  const [overrideTimes, setOverrideTimes] = useState<PrayerTimesSchedule>(EMPTY_TIMES);
  const [overrideSource, setOverrideSource] = useState<string>("O'zbekiston Musulmonlari Idorasi / Admin");
  const [overrideNote, setOverrideNote] = useState<string>('');
  const [savingPrayer, setSavingPrayer] = useState(false);

  // Qari profiles
  const [qaris, setQaris] = useState<QariProfile[]>([]);
  const [editingQari, setEditingQari] = useState<Omit<QariProfile, 'updatedAt'>>({
    id: 'odiljon-qori',
    name: 'Odiljon Qori',
    riwayah: "Hafs 'an 'Asim",
    country: "O'zbekiston",
    bio: "O'zbekistonlik Qur'on hofizi va qorisi. Tiniq talaffuz va mukammal tajvid uslubidagi tilovatlar.",
    isPrimary: true,
  });
  const [savingQari, setSavingQari] = useState(false);

  // Education lessons
  const [lessons, setLessons] = useState<EducationLesson[]>([]);
  const [editingLesson, setEditingLesson] = useState<Omit<EducationLesson, 'updatedAt'>>({
    id: '',
    category: 'tajwid',
    title: '',
    arabicTitle: '',
    letters: '',
    summary: '',
    exampleArabic: '',
    exampleNote: '',
    isPublished: true,
  });
  const [savingLesson, setSavingLesson] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    const [analyticsRes, overridesRes, qarisRes, lessonsRes] = await Promise.all([
      fetchAdminAnalytics(),
      fetchPrayerOverrides(),
      fetchQariProfiles(),
      fetchEducationLessons(),
    ]);
    if (analyticsRes.ok && analyticsRes.data) {
      setAnalytics(analyticsRes.data);
    }
    setOverrides(overridesRes);
    setQaris(qarisRes);
    if (qarisRes.length > 0) {
      const primary = qarisRes.find((q) => q.isPrimary) || qarisRes[0];
      setEditingQari({
        id: primary.id,
        name: primary.name,
        riwayah: primary.riwayah,
        country: primary.country,
        bio: primary.bio,
        isPrimary: primary.isPrimary,
      });
    }
    setLessons(lessonsRes);
    setLoading(false);
  };

  useEffect(() => {
    loadAll();
  }, []);

  // Populate prayer override form when selected city or overrides change
  useEffect(() => {
    const existing = overrides[selectedCityId];
    if (existing) {
      setOverrideDateKey(existing.dateKey || '');
      setOverrideTimes(existing.times);
      setOverrideSource(existing.sourceLabel || "Admin tasdiqlagan jadval");
      setOverrideNote(existing.note || '');
    } else {
      setOverrideDateKey('');
      setOverrideTimes(EMPTY_TIMES);
      setOverrideSource("O'zbekiston Musulmonlari Idorasi / Admin");
      setOverrideNote('');
    }
  }, [selectedCityId, overrides]);

  const handleSavePrayerOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    const city = CITY_PRESETS.find((c) => c.id === selectedCityId);
    if (!city) return;
    setSavingPrayer(true);
    const res = await savePrayerOverride(city.id, {
      cityName: city.name,
      dateKey: overrideDateKey.trim() || undefined,
      times: overrideTimes,
      note: overrideNote.trim(),
      sourceLabel: overrideSource.trim() || 'Admin tasdiqlagan',
    });
    setSavingPrayer(false);
    if (!res.ok || !res.override) {
      onFeedback(res.error || "Namoz vaqtlarini saqlab bo'lmadi.", true);
      return;
    }
    setOverrides((prev) => ({ ...prev, [city.id]: res.override! }));
    onFeedback(`${city.name} uchun tasdiqlangan namoz vaqtlari saqlandi va avtomatik qayta yozilishdan himoyalandi.`);
  };

  const handleDeletePrayerOverride = async (cityId: string) => {
    const res = await deletePrayerOverride(cityId);
    if (!res.ok) {
      onFeedback(res.error || "Override yozuvini o'chirib bo'lmadi.", true);
      return;
    }
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[cityId];
      return next;
    });
    onFeedback("Shaharning qo'lda kiritilgan namoz vaqtlari olib tashlandi (astronomik hisobga qaytdi).");
  };

  const handleSaveQari = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQari.name.trim()) {
      onFeedback('Qori nomi kiritilishi shart.', true);
      return;
    }
    setSavingQari(true);
    const res = await saveQariProfile(editingQari);
    setSavingQari(false);
    if (!res.ok || !res.qari) {
      onFeedback(res.error || "Qori profilini saqlab bo'lmadi.", true);
      return;
    }
    setQaris((prev) => {
      const exists = prev.some((q) => q.id === res.qari!.id);
      return exists
        ? prev.map((q) => (q.id === res.qari!.id ? res.qari! : q))
        : [...prev, res.qari!];
    });
    onFeedback(`${res.qari.name} profili CMS bazasiga saqlandi.`);
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    const id =
      editingLesson.id.trim() ||
      `lesson-${Date.now().toString(36)}`;
    if (!editingLesson.title.trim() || !editingLesson.summary.trim()) {
      onFeedback("Dars sarlavhasi va qisqacha izohi to'ldirilishi shart.", true);
      return;
    }
    setSavingLesson(true);
    const res = await saveEducationLesson({ ...editingLesson, id });
    setSavingLesson(false);
    if (!res.ok || !res.lesson) {
      onFeedback(res.error || "Ta'lim darsini saqlab bo'lmadi.", true);
      return;
    }
    setLessons((prev) => {
      const exists = prev.some((l) => l.id === res.lesson!.id);
      return exists
        ? prev.map((l) => (l.id === res.lesson!.id ? res.lesson! : l))
        : [res.lesson!, ...prev];
    });
    setEditingLesson({
      id: '',
      category: 'tajwid',
      title: '',
      arabicTitle: '',
      letters: '',
      summary: '',
      exampleArabic: '',
      exampleNote: '',
      isPublished: true,
    });
    onFeedback(`"${res.lesson.title}" ta'lim darsi saqlandi.`);
  };

  const handleDeleteLesson = async (id: string) => {
    const res = await deleteEducationLesson(id);
    if (!res.ok) {
      onFeedback(res.error || "Darsni o'chirib bo'lmadi.", true);
      return;
    }
    setLessons((prev) => prev.filter((l) => l.id !== id));
    onFeedback("Ta'lim darsi o'chirildi.");
  };

  const activeOverridesList = Object.values(overrides);

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'prayer', label: 'Namoz Vaqtlari Himoyasi', icon: Clock },
            { id: 'qaris', label: 'Qori Profillari', icon: Mic2 },
            { id: 'education', label: "Tajvid va Ta'lim CMS", icon: BookOpen },
            { id: 'analytics', label: 'Haqiqiy Analitika', icon: BarChart3 },
          ].map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id as any)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors ${
                  active
                    ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                    : 'surface-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="min-h-[36px] px-3 rounded-xl surface-card text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Yangilash</span>
        </button>
      </div>

      {/* SECTION 1: PROTECTED PRAYER TIME OVERRIDES */}
      {section === 'prayer' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <form
            onSubmit={handleSavePrayerOverride}
            className="lg:col-span-3 surface-card rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[var(--text-accent)]" />
                  <span>Tasdiqlangan Namoz Vaqtlarini Kiritish</span>
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
                  Admin kiritgan namoz vaqtlari avtomatik astronomik hisoblash tomonidan hech qachon qayta yozilmaydi va foydalanuvchilarga ustuvor manba sifatida ko&apos;rsatiladi.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[var(--text-muted)] mb-1 font-medium">Shahar</label>
                <select
                  value={selectedCityId}
                  onChange={(e) => setSelectedCityId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)] font-semibold focus:outline-none focus:border-[var(--accent-primary)]"
                >
                  {CITY_PRESETS.map((city) => (
                    <option key={city.id} value={city.id}>
                      {city.name} ({city.region})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-muted)] mb-1 font-medium">
                  Aniq sana (ixtiyoriy, YYYY-MM-DD)
                </label>
                <input
                  type="text"
                  value={overrideDateKey}
                  onChange={(e) => setOverrideDateKey(e.target.value)}
                  placeholder="Bo'sh qoldirilsa doimiy amal qiladi"
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              {PRAYER_FIELDS.map((field) => (
                <div key={field.key}>
                  <label className="block text-[var(--text-muted)] mb-1 font-medium">
                    {field.label}
                  </label>
                  <input
                    type="text"
                    required
                    pattern="^\d{2}:\d{2}$"
                    value={overrideTimes[field.key]}
                    onChange={(e) =>
                      setOverrideTimes((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    placeholder="05:15"
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)] font-mono font-bold focus:outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[var(--text-muted)] mb-1 font-medium">Manba yorlig&apos;i</label>
                <input
                  type="text"
                  value={overrideSource}
                  onChange={(e) => setOverrideSource(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
              <div>
                <label className="block text-[var(--text-muted)] mb-1 font-medium">Izoh (ixtiyoriy)</label>
                <input
                  type="text"
                  value={overrideNote}
                  onChange={(e) => setOverrideNote(e.target.value)}
                  placeholder="Masalan: Ramazon rasmiy taqvimi"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
              <span className="text-[11px] text-[var(--state-success)] font-medium">
                Himoya rejimi: Avtomatik qayta yozilish bloklangan
              </span>
              <button
                type="submit"
                disabled={savingPrayer}
                className="min-h-[40px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-xs font-bold flex items-center gap-2 hover:opacity-92 disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{savingPrayer ? 'Saqlanmoqda...' : 'Himoyalangan holda saqlash'}</span>
              </button>
            </div>
          </form>

          {/* Active Protected Overrides */}
          <div className="lg:col-span-2 surface-card rounded-2xl p-5 space-y-3">
            <h4 className="text-sm font-bold text-[var(--text-primary)] border-b border-[var(--border-subtle)] pb-2.5">
              Faol Himoyalangan Shaharlar ({activeOverridesList.length})
            </h4>
            {activeOverridesList.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-8 text-center">
                Hozircha qo&apos;lda kiritilgan shahar jadvallari yo&apos;q. Barcha shaharlar astronomik formula bilan hisoblanmoqda.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
                {activeOverridesList.map((ov) => (
                  <div
                    key={ov.cityId}
                    className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-[var(--text-primary)]">{ov.cityName}</span>
                        {ov.dateKey && (
                          <span className="ml-2 font-mono text-[11px] text-[var(--text-accent)]">
                            {ov.dateKey}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeletePrayerOverride(ov.cityId)}
                        className="p-1.5 rounded-lg text-[var(--state-danger)] hover:bg-[var(--state-danger-bg)]"
                        title="Olib tashlash"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      <span>B: {ov.times.fajr}</span>
                      <span>P: {ov.times.dhuhr}</span>
                      <span>A: {ov.times.asr}</span>
                      <span>Sh: {ov.times.maghrib}</span>
                      <span>X: {ov.times.isha}</span>
                      <span>Q: {ov.times.sunrise}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">{ov.sourceLabel}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 2: QARI PROFILES */}
      {section === 'qaris' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <form onSubmit={handleSaveQari} className="lg:col-span-3 surface-card rounded-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Qori Profili Tahriri
              </h3>
              <button
                type="button"
                onClick={() =>
                  setEditingQari({
                    id: `qari-${Date.now().toString(36)}`,
                    name: '',
                    riwayah: "Hafs 'an 'Asim",
                    country: "O'zbekiston",
                    bio: '',
                    isPrimary: false,
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface-muted)] text-[var(--text-accent)] font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yangi Qori</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--text-muted)] mb-1">Qori nomi</label>
                <input
                  type="text"
                  required
                  value={editingQari.name}
                  onChange={(e) => setEditingQari({ ...editingQari, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[var(--text-muted)] mb-1">Rivoyat</label>
                <input
                  type="text"
                  value={editingQari.riwayah}
                  onChange={(e) => setEditingQari({ ...editingQari, riwayah: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[var(--text-muted)] mb-1">Biografiya va qiroat tavsifi</label>
              <textarea
                rows={4}
                value={editingQari.bio}
                onChange={(e) => setEditingQari({ ...editingQari, bio: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)]"
              />
            </div>

            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingQari.isPrimary}
                  onChange={(e) => setEditingQari({ ...editingQari, isPrimary: e.target.checked })}
                  className="w-4 h-4 accent-[var(--accent-primary)]"
                />
                <span>Asosiy platforma qorisi</span>
              </label>
              <button
                type="submit"
                disabled={savingQari}
                className="min-h-[38px] px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>{savingQari ? 'Saqlanmoqda...' : 'Saqlash'}</span>
              </button>
            </div>
          </form>

          <div className="lg:col-span-2 surface-card rounded-2xl p-5 space-y-3">
            <h4 className="text-sm font-bold text-[var(--text-primary)] border-b border-[var(--border-subtle)] pb-2.5">
              Ro&apos;yxatdagi Qorilar ({qaris.length})
            </h4>
            <div className="space-y-2.5">
              {qaris.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() =>
                    setEditingQari({
                      id: q.id,
                      name: q.name,
                      riwayah: q.riwayah,
                      country: q.country,
                      bio: q.bio,
                      isPrimary: q.isPrimary,
                    })
                  }
                  className="w-full text-left p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--text-primary)]">{q.name}</span>
                    {q.isPrimary && (
                      <span className="text-[11px] font-semibold text-[var(--text-accent)]">Asosiy</span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">{q.riwayah} · {q.country}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: TAJWID & HIFZ EDUCATION CMS */}
      {section === 'education' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <form onSubmit={handleSaveLesson} className="lg:col-span-3 surface-card rounded-2xl p-5 space-y-3.5 text-xs">
            <h3 className="text-sm font-bold text-[var(--text-primary)] border-b border-[var(--border-subtle)] pb-2.5">
              {editingLesson.id ? "Darsni tahrirlash" : "Yangi Tajvid / Hifz Darsi Qo'shish"}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[var(--text-muted)] mb-1">Bo&apos;lim</label>
                <select
                  value={editingLesson.category}
                  onChange={(e) =>
                    setEditingLesson({ ...editingLesson, category: e.target.value as EducationLesson['category'] })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)]"
                >
                  <option value="tajwid">Tajvid qoidasi</option>
                  <option value="makharij">Maxrajlar</option>
                  <option value="hifz">Hifz metodikasi</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--text-muted)] mb-1">O&apos;zbekcha sarlavha</label>
                <input
                  type="text"
                  required
                  value={editingLesson.title}
                  onChange={(e) => setEditingLesson({ ...editingLesson, title: e.target.value })}
                  placeholder="Masalan: Iqlob qoidasi"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[var(--text-muted)] mb-1">Arabcha nomi</label>
                <input
                  type="text"
                  value={editingLesson.arabicTitle}
                  onChange={(e) => setEditingLesson({ ...editingLesson, arabicTitle: e.target.value })}
                  placeholder="الإقلاب"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)] font-arabic"
                />
              </div>
            </div>

            <div>
              <label className="block text-[var(--text-muted)] mb-1">Qoida tushuntirishi</label>
              <textarea
                rows={3}
                required
                value={editingLesson.summary}
                onChange={(e) => setEditingLesson({ ...editingLesson, summary: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--text-muted)] mb-1">Arabcha misol</label>
                <input
                  type="text"
                  value={editingLesson.exampleArabic}
                  onChange={(e) => setEditingLesson({ ...editingLesson, exampleArabic: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)] font-arabic"
                />
              </div>
              <div>
                <label className="block text-[var(--text-muted)] mb-1">Misol izohi</label>
                <input
                  type="text"
                  value={editingLesson.exampleNote}
                  onChange={(e) => setEditingLesson({ ...editingLesson, exampleNote: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <label className="flex items-center gap-2 text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingLesson.isPublished}
                  onChange={(e) => setEditingLesson({ ...editingLesson, isPublished: e.target.checked })}
                  className="w-4 h-4 accent-[var(--accent-primary)]"
                />
                <span>Ilovada nashr qilish</span>
              </label>
              <button
                type="submit"
                disabled={savingLesson}
                className="min-h-[38px] px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>{savingLesson ? 'Saqlanmoqda...' : 'Darsni saqlash'}</span>
              </button>
            </div>
          </form>

          <div className="lg:col-span-2 surface-card rounded-2xl p-5 space-y-3">
            <h4 className="text-sm font-bold text-[var(--text-primary)] border-b border-[var(--border-subtle)] pb-2.5">
              CMS Darslari ({lessons.length})
            </h4>
            {lessons.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                Hali maxsus CMS darslari qo&apos;shilmagan. Standart Tajvid qoidalari faol.
              </p>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto">
                {lessons.map((lesson) => (
                  <div
                    key={lesson.id}
                    className="p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] flex items-start justify-between gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setEditingLesson({
                          id: lesson.id,
                          category: lesson.category,
                          title: lesson.title,
                          arabicTitle: lesson.arabicTitle,
                          letters: lesson.letters || '',
                          summary: lesson.summary,
                          exampleArabic: lesson.exampleArabic,
                          exampleNote: lesson.exampleNote,
                          isPublished: lesson.isPublished,
                        })
                      }
                      className="text-left flex-1 min-w-0"
                    >
                      <span className="font-bold text-[var(--text-primary)] block truncate">
                        {lesson.title}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {lesson.category} · {lesson.isPublished ? 'Nashr' : 'Qoralama'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteLesson(lesson.id)}
                      className="p-1.5 rounded-lg text-[var(--state-danger)] hover:bg-[var(--state-danger-bg)] shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 4: REAL PLATFORM ANALYTICS */}
      {section === 'analytics' && (
        <div className="surface-card rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Haqiqiy Platforma Ko&apos;rsatkichlari
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Barcha raqamlar real server va Firestore holatidan olinadi (soxta ko&apos;rsatkichlar ishlatilmaydi).
              </p>
            </div>
            <span className="text-xs font-mono text-[var(--text-accent)]">
              Saqlash rejimi: {analytics?.persistenceMode || 'Tekshirilmoqda'}
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
            <div className="p-4 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
              <span className="text-xs text-[var(--text-muted)] block">Ro&apos;yxatdan o&apos;tgan foydalanuvchilar</span>
              <span className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)] mt-1 block">
                {analytics?.registeredUsersCount !== null && analytics?.registeredUsersCount !== undefined
                  ? analytics.registeredUsersCount
                  : '—'}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
              <span className="text-xs text-[var(--text-muted)] block">Firestore sura yozuvlari</span>
              <span className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)] mt-1 block">
                {analytics?.firestoreSurahsDocs !== null && analytics?.firestoreSurahsDocs !== undefined
                  ? analytics.firestoreSurahsDocs
                  : '—'}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
              <span className="text-xs text-[var(--text-muted)] block">Himoyalangan namoz jadvallari</span>
              <span className="text-2xl font-extrabold tabular-nums text-[var(--state-success)] mt-1 block">
                {analytics?.prayerOverridesCount ?? activeOverridesList.length}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
              <span className="text-xs text-[var(--text-muted)] block">Ta&apos;lim CMS darslari</span>
              <span className="text-2xl font-extrabold tabular-nums text-[var(--text-accent)] mt-1 block">
                {analytics?.educationLessonsCount ?? lessons.length}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
              <span className="text-xs text-[var(--text-muted)] block">Qori profillari</span>
              <span className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)] mt-1 block">
                {analytics?.qarisCount ?? qaris.length}
              </span>
            </div>
          </div>

          {analytics?.note && (
            <p className="text-xs text-[var(--text-muted)] bg-[var(--bg-surface-muted)] p-3.5 rounded-xl border border-[var(--border-subtle)]">
              {analytics.note}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
