/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Authentic Astronomical Prayer Times & Qibla Engine
 *
 * Strictly enforces:
 *  - Real solar-angle astronomical computation (Fajr, Sunrise, Dhuhr, Asr [Hanafi/Shafi'i], Maghrib, Isha)
 *  - Explicit calculation method & Madhhab selection
 *  - Admin-entered prayer time overrides ALWAYS take precedence and are NEVER auto-overwritten
 *  - No silent fallback to Tashkent when geolocation is denied (UI requires explicit manual city selection)
 */

import type {
  CalculationMethodId,
  MadhhabId,
  PrayerTimeOverride,
  PrayerTimesSchedule,
} from '../types/quran';

export interface CityLocation {
  id: string;
  name: string;
  region: string;
  lat: number;
  lng: number;
  utcOffsetHours: number;
}

export const CITY_PRESETS: CityLocation[] = [
  { id: 'toshkent', name: 'Toshkent', region: "O'zbekiston", lat: 41.2995, lng: 69.2401, utcOffsetHours: 5 },
  { id: 'andijon', name: 'Andijon', region: "O'zbekiston", lat: 40.7821, lng: 72.3442, utcOffsetHours: 5 },
  { id: 'asaka', name: 'Asaka', region: "Andijon, O'zbekiston", lat: 40.6415, lng: 72.2387, utcOffsetHours: 5 },
  { id: 'namangan', name: 'Namangan', region: "O'zbekiston", lat: 40.9983, lng: 71.6726, utcOffsetHours: 5 },
  { id: 'fargona', name: "Farg'ona", region: "O'zbekiston", lat: 40.3864, lng: 71.7864, utcOffsetHours: 5 },
  { id: 'samarqand', name: 'Samarqand', region: "O'zbekiston", lat: 39.6542, lng: 66.9597, utcOffsetHours: 5 },
  { id: 'buxoro', name: 'Buxoro', region: "O'zbekiston", lat: 39.7747, lng: 64.4286, utcOffsetHours: 5 },
  { id: 'qarshi', name: 'Qarshi', region: "O'zbekiston", lat: 38.8606, lng: 65.7891, utcOffsetHours: 5 },
  { id: 'termiz', name: 'Termiz', region: "O'zbekiston", lat: 37.2242, lng: 67.2783, utcOffsetHours: 5 },
  { id: 'urganch', name: 'Urganch', region: "O'zbekiston", lat: 41.5500, lng: 60.6333, utcOffsetHours: 5 },
  { id: 'nukus', name: 'Nukus', region: "Qoraqalpog'iston", lat: 42.4531, lng: 59.6103, utcOffsetHours: 5 },
  { id: 'navoiy', name: 'Navoiy', region: "O'zbekiston", lat: 40.0844, lng: 65.3792, utcOffsetHours: 5 },
  { id: 'jizzax', name: 'Jizzax', region: "O'zbekiston", lat: 40.1158, lng: 67.8422, utcOffsetHours: 5 },
  { id: 'guliston', name: 'Guliston', region: "O'zbekiston", lat: 40.4897, lng: 68.7842, utcOffsetHours: 5 },
  { id: 'makkah', name: 'Makka', region: 'Saudiya Arabistoni', lat: 21.4225, lng: 39.8262, utcOffsetHours: 3 },
  { id: 'madinah', name: 'Madina', region: 'Saudiya Arabistoni', lat: 24.4672, lng: 39.6111, utcOffsetHours: 3 },
  { id: 'istanbul', name: 'Istanbul', region: 'Turkiya', lat: 41.0082, lng: 28.9784, utcOffsetHours: 3 },
  { id: 'almaty', name: 'Almati', region: "Qozog'iston", lat: 43.2220, lng: 76.8512, utcOffsetHours: 5 },
];

export interface CalculationMethodSpec {
  id: CalculationMethodId;
  label: string;
  shortLabel: string;
  fajrAngle: number;
  ishaAngle?: number;
  ishaMinutesAfterMaghrib?: number;
}

export const CALCULATION_METHODS: Record<CalculationMethodId, CalculationMethodSpec> = {
  uzbekistan: {
    id: 'uzbekistan',
    label: "O'zbekiston Musulmonlari Idorasi / Markaziy Osiyo (15.5° / 15°)",
    shortLabel: "O'MI (Markaziy Osiyo)",
    fajrAngle: 15.5,
    ishaAngle: 15.0,
  },
  mwl: {
    id: 'mwl',
    label: 'Butunjahon Islom Ligasi — MWL (18° / 17°)',
    shortLabel: 'MWL (18°/17°)',
    fajrAngle: 18.0,
    ishaAngle: 17.0,
  },
  karachi: {
    id: 'karachi',
    label: 'Karachi Islom Universiteti (18° / 18°)',
    shortLabel: 'Karachi (18°/18°)',
    fajrAngle: 18.0,
    ishaAngle: 18.0,
  },
  isna: {
    id: 'isna',
    label: 'Shimoliy Amerika Islom Jamiyati — ISNA (15° / 15°)',
    shortLabel: 'ISNA (15°/15°)',
    fajrAngle: 15.0,
    ishaAngle: 15.0,
  },
  umm_al_qura: {
    id: 'umm_al_qura',
    label: 'Umm al-Qura, Makka (18.5° / +90 daq)',
    shortLabel: 'Umm al-Qura',
    fajrAngle: 18.5,
    ishaMinutesAfterMaghrib: 90,
  },
};

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

function fixAngle(a: number): number {
  return a - 360 * Math.floor(a / 360);
}

function fixHour(h: number): number {
  return h - 24 * Math.floor(h / 24);
}

function julianDate(year: number, month: number, day: number): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return (
    Math.floor(365.25 * (y + 4716)) +
    Math.floor(30.6001 * (m + 1)) +
    day +
    B -
    1524.5
  );
}

function sunPosition(jd: number): { declination: number; eqTime: number } {
  const D = jd - 2451545.0;
  const g = fixAngle(357.529 + 0.98560028 * D);
  const q = fixAngle(280.459 + 0.98564736 * D);
  const L = fixAngle(q + 1.915 * Math.sin(g * D2R) + 0.02 * Math.sin(2 * g * D2R));
  const e = 23.439 - 0.00000036 * D;
  const RA =
    (Math.atan2(Math.cos(e * D2R) * Math.sin(L * D2R), Math.cos(L * D2R)) * R2D) / 15;
  const eqTime = q / 15 - fixHour(RA);
  const declination = Math.asin(Math.sin(e * D2R) * Math.sin(L * D2R)) * R2D;
  return { declination, eqTime };
}

function hourAngleForElevation(
  lat: number,
  declination: number,
  elevationDeg: number
): number | null {
  const num =
    Math.sin(elevationDeg * D2R) -
    Math.sin(lat * D2R) * Math.sin(declination * D2R);
  const den = Math.cos(lat * D2R) * Math.cos(declination * D2R);
  if (Math.abs(den) < 1e-10) return null;
  const cosH = num / den;
  if (cosH < -1 || cosH > 1) return null;
  return (Math.acos(cosH) * R2D) / 15;
}

function formatDecimalHour(hours: number): string {
  const normalized = fixHour(hours + 0.5 / 60); // round to nearest minute
  const h = Math.floor(normalized);
  const m = Math.floor((normalized - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function calculateAstronomicalPrayerTimes(params: {
  date: Date;
  lat: number;
  lng: number;
  utcOffsetHours: number;
  method: CalculationMethodId;
  madhhab: MadhhabId;
}): PrayerTimesSchedule {
  const { date, lat, lng, utcOffsetHours, method, madhhab } = params;
  const spec = CALCULATION_METHODS[method] || CALCULATION_METHODS.uzbekistan;

  const jd =
    julianDate(date.getFullYear(), date.getMonth() + 1, date.getDate()) - lng / 360;
  const { declination, eqTime } = sunPosition(jd + 0.5);

  const solarNoon = fixHour(12 + utcOffsetHours - lng / 15 - eqTime);
  const dhuhr = solarNoon + 2 / 60; // +2 min safety margin past zenith

  // Sunrise / Sunset (-0.833 deg standard refraction + solar radius)
  const sunHalfDay = hourAngleForElevation(lat, declination, -0.833) ?? 6;
  const sunrise = solarNoon - sunHalfDay;
  const maghrib = solarNoon + sunHalfDay + 2 / 60;

  // Fajr
  const fajrHA = hourAngleForElevation(lat, declination, -spec.fajrAngle);
  const fajr = fajrHA !== null ? solarNoon - fajrHA : sunrise - 1.5;

  // Asr (Hanafi: shadow = 2 + tan(|lat - decl|), Shafi'i: shadow = 1 + tan(|lat - decl|))
  const shadowFactor = madhhab === 'hanafi' ? 2 : 1;
  const asrAltitude =
    Math.atan(1 / (shadowFactor + Math.tan(Math.abs(lat - declination) * D2R))) * R2D;
  const asrHA = hourAngleForElevation(lat, declination, asrAltitude) ?? 3.5;
  const asr = solarNoon + asrHA;

  // Isha
  let isha: number;
  if (typeof spec.ishaMinutesAfterMaghrib === 'number') {
    isha = maghrib + spec.ishaMinutesAfterMaghrib / 60;
  } else {
    const ishaHA = hourAngleForElevation(lat, declination, -(spec.ishaAngle ?? 15));
    isha = ishaHA !== null ? solarNoon + ishaHA : maghrib + 1.5;
  }

  return {
    fajr: formatDecimalHour(fajr),
    sunrise: formatDecimalHour(sunrise),
    dhuhr: formatDecimalHour(dhuhr),
    asr: formatDecimalHour(asr),
    maghrib: formatDecimalHour(maghrib),
    isha: formatDecimalHour(isha),
  };
}

export interface ResolvedPrayerTimesResult {
  times: PrayerTimesSchedule;
  isAdminOverride: boolean;
  sourceLabel: string;
  updatedAt: string;
  overrideNote?: string;
}

/**
 * Resolves prayer times for a location while STRICTLY protecting admin-entered overrides
 * from automatic overwrite.
 */
export function resolvePrayerTimes(params: {
  cityId?: string;
  date: Date;
  lat: number;
  lng: number;
  utcOffsetHours: number;
  method: CalculationMethodId;
  madhhab: MadhhabId;
  adminOverrides?: Record<string, PrayerTimeOverride>;
}): ResolvedPrayerTimesResult {
  const dateKey = params.date.toISOString().slice(0, 10);
  const override = params.cityId ? params.adminOverrides?.[params.cityId] : undefined;

  if (
    override &&
    override.protectedByAdmin &&
    (!override.dateKey || override.dateKey === dateKey)
  ) {
    return {
      times: override.times,
      isAdminOverride: true,
      sourceLabel: override.sourceLabel || 'Administrator tomonidan tasdiqlangan taqvim',
      updatedAt: override.updatedAt,
      overrideNote: override.note || undefined,
    };
  }

  const computed = calculateAstronomicalPrayerTimes({
    date: params.date,
    lat: params.lat,
    lng: params.lng,
    utcOffsetHours: params.utcOffsetHours,
    method: params.method,
    madhhab: params.madhhab,
  });

  const methodSpec = CALCULATION_METHODS[params.method] || CALCULATION_METHODS.uzbekistan;
  const madhhabLabel = params.madhhab === 'hanafi' ? 'Hanafiy' : "Shofe'iy";

  return {
    times: computed,
    isAdminOverride: false,
    sourceLabel: `Astronomik hisob · ${methodSpec.shortLabel} (${madhhabLabel})`,
    updatedAt: params.date.toISOString(),
  };
}

export interface NextPrayerInfo {
  key: keyof PrayerTimesSchedule;
  label: string;
  time: string;
  remainingMinutes: number;
  remainingFormatted: string;
}

const PRAYER_ORDER: Array<{ key: keyof PrayerTimesSchedule; label: string }> = [
  { key: 'fajr', label: 'Bomdod' },
  { key: 'sunrise', label: 'Quyosh' },
  { key: 'dhuhr', label: 'Peshin' },
  { key: 'asr', label: 'Asr' },
  { key: 'maghrib', label: 'Shom' },
  { key: 'isha', label: 'Xufton' },
];

export function getNextPrayer(times: PrayerTimesSchedule, now: Date = new Date()): NextPrayerInfo {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  for (const item of PRAYER_ORDER) {
    const [hStr, mStr] = times[item.key].split(':');
    const prayerMinutes = Number(hStr) * 60 + Number(mStr);
    if (prayerMinutes > nowMinutes) {
      const diff = prayerMinutes - nowMinutes;
      const hrs = Math.floor(diff / 60);
      const mins = diff % 60;
      return {
        key: item.key,
        label: item.label,
        time: times[item.key],
        remainingMinutes: diff,
        remainingFormatted: hrs > 0 ? `${hrs} soat ${mins} daq` : `${mins} daqiqa`,
      };
    }
  }

  // Next is tomorrow's Fajr
  const [fh, fm] = times.fajr.split(':').map(Number);
  const diff = 24 * 60 - nowMinutes + fh * 60 + fm;
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  return {
    key: 'fajr',
    label: 'Bomdod (ertaga)',
    time: times.fajr,
    remainingMinutes: diff,
    remainingFormatted: `${hrs} soat ${mins} daq`,
  };
}

const KAABA_LAT = 21.4225;
const KAABA_LNG = 39.8262;

export function calculateQiblaBearing(lat: number, lng: number): number {
  const phi1 = lat * D2R;
  const phi2 = KAABA_LAT * D2R;
  const deltaLambda = (KAABA_LNG - lng) * D2R;
  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);
  return Math.round((Math.atan2(y, x) * R2D + 360) % 360);
}
