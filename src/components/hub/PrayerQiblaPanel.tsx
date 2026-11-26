/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Authentic Prayer Times & Qibla Direction Module
 *
 * Strict compliance:
 *  - NEVER silently assumes Tashkent when geolocation is denied.
 *  - Requires explicit GPS grant OR explicit manual city selection.
 *  - Real astronomical calculation with selectable method & Hanafi/Shafi'i Madhhab.
 *  - Admin-entered prayer time overrides ALWAYS take precedence and are clearly attributed.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  Compass,
  MapPin,
  Clock,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  CITY_PRESETS,
  CALCULATION_METHODS,
  resolvePrayerTimes,
  getNextPrayer,
  calculateQiblaBearing,
  type CityLocation,
} from '../../utils/prayerTimes';
import { fetchPrayerOverrides } from '../../services/cmsService';
import type {
  CalculationMethodId,
  MadhhabId,
  PrayerTimeOverride,
  PrayerTimesSchedule,
} from '../../types/quran';
import { SurfaceCard } from '../ui/DesignPrimitives';

const SAVED_LOCATION_KEY = 'odiljon_prayer_location_v2';
const SAVED_METHOD_KEY = 'odiljon_prayer_method_v2';
const SAVED_MADHHAB_KEY = 'odiljon_prayer_madhhab_v2';

type LocationState =
  | { kind: 'unset' }
  | { kind: 'denied'; message: string }
  | {
      kind: 'selected';
      source: 'gps' | 'manual';
      cityId?: string;
      label: string;
      lat: number;
      lng: number;
      utcOffsetHours: number;
    };

export const PrayerQiblaPanel: React.FC = () => {
  const [locationState, setLocationState] = useState<LocationState>(() => {
    try {
      const saved = localStorage.getItem(SAVED_LOCATION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed.lat === 'number' && typeof parsed.lng === 'number') {
          return { kind: 'selected', ...parsed };
        }
      }
    } catch {
      // ignore
    }
    return { kind: 'unset' };
  });

  const [geoLoading, setGeoLoading] = useState(false);
  const [method, setMethod] = useState<CalculationMethodId>(() => {
    const saved = localStorage.getItem(SAVED_METHOD_KEY) as CalculationMethodId | null;
    return saved && CALCULATION_METHODS[saved] ? saved : 'uzbekistan';
  });
  const [madhhab, setMadhhab] = useState<MadhhabId>(() => {
    return localStorage.getItem(SAVED_MADHHAB_KEY) === 'shafii' ? 'shafii' : 'hanafi';
  });
  const [adminOverrides, setAdminOverrides] = useState<Record<string, PrayerTimeOverride>>({});
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    fetchPrayerOverrides().then(setAdminOverrides);
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const handleSelectManualCity = (city: CityLocation) => {
    const selected: LocationState = {
      kind: 'selected',
      source: 'manual',
      cityId: city.id,
      label: `${city.name}, ${city.region}`,
      lat: city.lat,
      lng: city.lng,
      utcOffsetHours: city.utcOffsetHours,
    };
    setLocationState(selected);
    try {
      localStorage.setItem(SAVED_LOCATION_KEY, JSON.stringify(selected));
    } catch {}
  };

  const handleRequestGps = () => {
    if (!navigator.geolocation) {
      setLocationState({
        kind: 'denied',
        message:
          "Brauzeringizda geolokatsiya qo'llab-quvvatlanmaydi. Iltimos, quyidagi ro'yxatdan shahringizni qo'lda tanlang.",
      });
      return;
    }

    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        const tzOffsetHours = -new Date().getTimezoneOffset() / 60;

        // Match nearest known city within ~25km to preserve admin overrides for that city
        const nearbyCity = CITY_PRESETS.find(
          (c) => Math.hypot(c.lat - lat, c.lng - lng) < 0.25
        );

        const selected: LocationState = {
          kind: 'selected',
          source: 'gps',
          cityId: nearbyCity?.id,
          label: nearbyCity
            ? `${nearbyCity.name} (GPS: ${lat.toFixed(2)}°N, ${lng.toFixed(2)}°E)`
            : `GPS joylashuv (${lat.toFixed(2)}°N, ${lng.toFixed(2)}°E)`,
          lat,
          lng,
          utcOffsetHours: nearbyCity ? nearbyCity.utcOffsetHours : tzOffsetHours,
        };
        setLocationState(selected);
        try {
          localStorage.setItem(SAVED_LOCATION_KEY, JSON.stringify(selected));
        } catch {}
        setGeoLoading(false);
      },
      () => {
        // STRICT RULE: Never silently assume Tashkent when permission is denied!
        setLocationState({
          kind: 'denied',
          message:
            "Joylashuvga ruxsat berilmadi. Aniq namoz vaqtlari uchun hech qanday shahar avtomatik tanlanmadi — iltimos, o'zingiz turgan shaharni qo'lda tanlang.",
        });
        setGeoLoading(false);
      },
      { timeout: 9000, enableHighAccuracy: false }
    );
  };

  const handleChangeMethod = (next: CalculationMethodId) => {
    setMethod(next);
    try {
      localStorage.setItem(SAVED_METHOD_KEY, next);
    } catch {}
  };

  const handleChangeMadhhab = (next: MadhhabId) => {
    setMadhhab(next);
    try {
      localStorage.setItem(SAVED_MADHHAB_KEY, next);
    } catch {}
  };

  const resolved = useMemo(() => {
    if (locationState.kind !== 'selected') return null;
    return resolvePrayerTimes({
      cityId: locationState.cityId,
      date: now,
      lat: locationState.lat,
      lng: locationState.lng,
      utcOffsetHours: locationState.utcOffsetHours,
      method,
      madhhab,
      adminOverrides,
    });
  }, [locationState, now, method, madhhab, adminOverrides]);

  const nextPrayer = useMemo(() => {
    if (!resolved) return null;
    return getNextPrayer(resolved.times, now);
  }, [resolved, now]);

  const qiblaBearing = useMemo(() => {
    if (locationState.kind !== 'selected') return null;
    return calculateQiblaBearing(locationState.lat, locationState.lng);
  }, [locationState]);

  const prayerRows: Array<{
    key: keyof PrayerTimesSchedule;
    name: string;
    arabic: string;
    desc: string;
  }> = [
    { key: 'fajr', name: 'Bomdod (Fajr)', arabic: 'الفجر', desc: 'Subhi sodiqdan quyosh chiqquncha' },
    { key: 'sunrise', name: 'Quyosh (Shuruq)', arabic: 'الشروق', desc: 'Bomdod vaqtining tugashi' },
    { key: 'dhuhr', name: 'Peshin (Zuhr)', arabic: 'الظهر', desc: 'Quyosh zavoldan oqqandan boshlab' },
    {
      key: 'asr',
      name: 'Asr',
      arabic: 'العصر',
      desc: madhhab === 'hanafi' ? 'Hanafiy mazhabi (ikki barobar soya)' : "Shofe'iy mazhabi (bir barobar soya)",
    },
    { key: 'maghrib', name: "Shom (Mag'rib)", arabic: 'المغرب', desc: 'Quyosh botishi bilan' },
    { key: 'isha', name: 'Xufton (Isho)', arabic: 'العشاء', desc: "Shafaq yo'qolgandan so'ng" },
  ];

  return (
    <div className="space-y-6">
      {/* Location Selection & Permission Bar */}
      <SurfaceCard elevated padding="md" className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--text-accent)] inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" />
              <span>Joylashuv va hisoblash asoslari</span>
            </p>
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              {locationState.kind === 'selected'
                ? locationState.label
                : "Shahringizni tanlang yoki GPS ruxsatini bering"}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleRequestGps}
              disabled={geoLoading}
              className="min-h-[42px] px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-xs font-bold inline-flex items-center gap-2 tactile-press disabled:opacity-60"
            >
              {geoLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />}
              <span>GPS orqali aniqlash</span>
            </button>

            <select
              aria-label="Shaharni qo'lda tanlash"
              value={locationState.kind === 'selected' ? locationState.cityId || '' : ''}
              onChange={(e) => {
                const found = CITY_PRESETS.find((c) => c.id === e.target.value);
                if (found) handleSelectManualCity(found);
              }}
              className="min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-xs font-semibold text-[var(--text-primary)]"
            >
              <option value="">Shaharni qo&apos;lda tanlang...</option>
              {CITY_PRESETS.map((city) => (
                <option key={city.id} value={city.id} className="bg-[var(--bg-surface-elevated)]">
                  {city.name} ({city.region})
                </option>
              ))}
            </select>
          </div>
        </div>

        {locationState.kind === 'denied' && (
          <div className="p-3.5 rounded-xl bg-[var(--state-warning-bg)] border border-[var(--state-warning)]/40 text-xs text-[var(--state-warning)] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{locationState.message}</span>
          </div>
        )}

        {/* Quick Uzbekistan City Chips when unset or denied */}
        {locationState.kind !== 'selected' && (
          <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
            <p className="text-xs text-[var(--text-muted)]">
              Tezkor tanlov (faqat siz tanlagan shahar asosida hisoblanadi):
            </p>
            <div className="flex flex-wrap gap-2">
              {CITY_PRESETS.slice(0, 10).map((city) => (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => handleSelectManualCity(city)}
                  className="min-h-[36px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--accent-primary-soft)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] transition-colors"
                >
                  {city.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Method & Madhhab Explicit Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[var(--border-subtle)]">
          <div>
            <label
              htmlFor="prayer-method-select"
              className="text-[11px] font-semibold text-[var(--text-muted)] block mb-1"
            >
              Hisoblash usuli
            </label>
            <select
              id="prayer-method-select"
              value={method}
              onChange={(e) => handleChangeMethod(e.target.value as CalculationMethodId)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]"
            >
              {Object.values(CALCULATION_METHODS).map((m) => (
                <option key={m.id} value={m.id} className="bg-[var(--bg-surface-elevated)]">
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="text-[11px] font-semibold text-[var(--text-muted)] block mb-1">
              Asr vaqti (Mazhab)
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'hanafi', label: 'Hanafiy (standart)' },
                  { id: 'shafii', label: "Shofe'iy / Jumhur" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleChangeMadhhab(m.id)}
                  className={`min-h-[40px] rounded-xl text-xs font-semibold border transition-colors ${
                    madhhab === m.id
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] border-transparent'
                      : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </SurfaceCard>

      {/* Main Prayer Schedule + Qibla Compass (Only rendered once location is explicitly chosen) */}
      {locationState.kind === 'selected' && resolved && nextPrayer && qiblaBearing !== null && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Prayer Times Table */}
          <SurfaceCard padding="lg" className="lg:col-span-7 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
              <div>
                <p className="text-xs font-semibold text-[var(--text-accent)]">
                  Keyingi namoz · {nextPrayer.label}
                </p>
                <div className="flex items-baseline gap-3 mt-1">
                  <span className="text-3xl sm:text-4xl font-extrabold tabular-nums text-[var(--text-primary)]">
                    {nextPrayer.time}
                  </span>
                  <span className="text-xs font-semibold text-[var(--text-accent)] tabular-nums">
                    ({nextPrayer.remainingFormatted} qoldi)
                  </span>
                </div>
              </div>

              <div className="text-right text-xs text-[var(--text-muted)] tabular-nums">
                <p className="font-semibold text-[var(--text-primary)]">
                  {now.toLocaleDateString('uz-UZ', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </p>
                <p className="inline-flex items-center gap-1 mt-0.5">
                  <Clock className="w-3.5 h-3.5 text-[var(--text-accent)]" />
                  <span>UTC{locationState.utcOffsetHours >= 0 ? '+' : ''}{locationState.utcOffsetHours}</span>
                </p>
              </div>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {prayerRows.map((row) => {
                const isNext = nextPrayer.key === row.key;
                return (
                  <div
                    key={row.key}
                    className={`py-3.5 px-3 -mx-3 rounded-xl flex items-center justify-between gap-4 transition-colors ${
                      isNext ? 'bg-[var(--accent-primary-soft)]' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold text-[var(--text-primary)]">{row.name}</p>
                        <span className="font-arabic-uthmani text-base text-[var(--text-accent)]">
                          {row.arabic}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-muted)]">{row.desc}</p>
                    </div>
                    <span
                      className={`text-lg sm:text-xl font-extrabold font-mono tabular-nums shrink-0 ${
                        isNext ? 'text-[var(--text-accent)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {resolved.times[row.key]}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Source & Admin Override Protection Attribution */}
            <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                {resolved.isAdminOverride ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-[var(--state-success)] shrink-0" />
                    <strong className="text-[var(--state-success)]">
                      {resolved.sourceLabel} (avtomatik qayta yozilishdan himoyalangan)
                    </strong>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[var(--text-accent)] shrink-0" />
                    <span>Manba: {resolved.sourceLabel}</span>
                  </>
                )}
              </span>
              <span className="tabular-nums">
                Yangilangan: {new Date(resolved.updatedAt).toLocaleDateString()}
              </span>
            </div>
            {resolved.overrideNote && (
              <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-surface-muted)] p-3 rounded-xl">
                Admin izohi: {resolved.overrideNote}
              </p>
            )}
          </SurfaceCard>

          {/* Qibla Bearing Compass */}
          <SurfaceCard elevated padding="lg" className="lg:col-span-5 flex flex-col items-center text-center space-y-5">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--text-accent)] inline-flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5" />
                <span>Ka&apos;ba yo&apos;nalishi (Qibla)</span>
              </p>
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {locationState.label}
              </h3>
              <p className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
                {locationState.lat.toFixed(4)}°N · {locationState.lng.toFixed(4)}°E
              </p>
            </div>

            <div className="relative w-52 h-52 rounded-full border-2 border-[var(--border-default)] bg-[var(--bg-surface-muted)] flex items-center justify-center">
              <span className="absolute top-2.5 text-[11px] font-bold text-[var(--text-muted)]">N</span>
              <span className="absolute right-3 text-[11px] font-bold text-[var(--text-muted)]">E</span>
              <span className="absolute bottom-2.5 text-[11px] font-bold text-[var(--text-muted)]">S</span>
              <span className="absolute left-3 text-[11px] font-bold text-[var(--text-muted)]">W</span>

              <div
                style={{ transform: `rotate(${qiblaBearing}deg)` }}
                className="w-1 h-32 relative transition-transform duration-500"
              >
                <div className="w-0 h-0 border-l-[8px] border-l-transparent border-r-[8px] border-r-transparent border-b-[18px] border-b-[var(--accent-primary)] absolute -top-2 left-1/2 -translate-x-1/2" />
                <div className="w-0.5 h-16 bg-[var(--accent-primary)] mx-auto mt-2" />
              </div>

              <div className="absolute w-16 h-16 rounded-full bg-[var(--bg-surface-elevated)] border border-[var(--border-default)] flex flex-col items-center justify-center">
                <span className="text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                  {qiblaBearing}°
                </span>
              </div>
            </div>

            <p className="text-xs text-[var(--text-muted)] leading-relaxed max-w-xs">
              Shimoldan (0°) soat strelkasi bo&apos;ylab <strong className="text-[var(--text-primary)] tabular-nums">{qiblaBearing}°</strong> burchak Makka shahridagi Ka&apos;batulloh tomonini ko&apos;rsatadi.
            </p>
          </SurfaceCard>
        </div>
      )}
    </div>
  );
};
