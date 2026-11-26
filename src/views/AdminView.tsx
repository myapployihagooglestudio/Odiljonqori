/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI QUR'ON - Hardened Admin Control Center
 * Uses genuine Firebase Authentication, strict role checks, and real Firestore & Storage persistence.
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  ShieldCheck, 
  Lock, 
  User,
  LogOut, 
  CheckCircle2, 
  AlertCircle, 
  Upload, 
  Music, 
  Clock, 
  Save, 
  Download, 
  Search, 
  Layers, 
  Sliders, 
  Activity, 
  Play, 
  Database,
  UserCheck,
  RefreshCw,
  FileAudio,
  Trash2
} from 'lucide-react';

import { Surah, Ayah, AdminLog } from '../types/quran';
import { 
  getAllSurahs, 
  updateSurah, 
  getAyahsForSurahNumber, 
  saveAyahsForSurah, 
  getAdminLogs, 
  exportFullDatabaseBackup, 
  importFullDatabaseBackup, 
  testFirestoreConnection,
  uploadSurahAudio,
  removeSurahAudio
} from '../services/storageService';
import { 
  getStoredFirebaseConfig, 
  saveStoredFirebaseConfig, 
  clearStoredFirebaseConfig,
  firebaseConfigSource,
  firebaseConfigError,
  onFirebaseLifecycleChange,
  type FirebaseRuntimeConfig,
  type FirebaseConfigSource
} from '../services/firebase';
import {
  loginPermanentAdmin,
  verifyPermanentAdminSession,
  logoutPermanentAdmin,
  type VerifiedAdminIdentity
} from '../services/adminAuthService';

export const AdminView: React.FC = () => {
  // Single permanent administrator session state
  const [adminIdentity, setAdminIdentity] = useState<VerifiedAdminIdentity | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  
  // Login form state (Strictly Username & Password only)
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Workspace state
  const [activeTab, setActiveTab] = useState<'surahs' | 'sync_studio' | 'firebase_backup' | 'logs' | 'architecture'>('surahs');
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'has_audio' | 'missing_audio' | 'published' | 'unpublished'>('all');
  const [selectedSurah, setSelectedSurah] = useState<Surah | null>(null);

  // Audio Upload state
  const [audioFileToUpload, setAudioFileToUpload] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Sync Studio state
  const [syncSurahNumber, setSyncSurahNumber] = useState<number>(1);
  const [syncAyahs, setSyncAyahs] = useState<Ayah[]>([]);
  const [studioAudioCurrentTime, setStudioAudioCurrentTime] = useState<number>(0);
  const studioAudioRef = useRef<HTMLAudioElement | null>(null);

  // Firebase & Backup state
  const [firebaseConfig, setFirebaseConfig] = useState<Partial<FirebaseRuntimeConfig>>(() => {
    return getStoredFirebaseConfig() || {};
  });
  const [activeConfigSource, setActiveConfigSource] = useState<FirebaseConfigSource>(firebaseConfigSource);
  const [activeConfigError, setActiveConfigError] = useState<string | undefined>(firebaseConfigError);
  const [firestoreStatus, setFirestoreStatus] = useState<{ connected: boolean; message: string; projectId?: string } | null>(null);
  const [isTestingDb, setIsTestingDb] = useState(false);
  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [feedbackMessage, setFeedbackMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  // Subscribe to Firebase dynamic re-initialization events
  useEffect(() => {
    const unsubscribe = onFirebaseLifecycleChange(() => {
      setActiveConfigSource(firebaseConfigSource);
      setActiveConfigError(firebaseConfigError);
      setFirebaseConfig(getStoredFirebaseConfig() || {});
    });
    return () => unsubscribe();
  }, []);

  // Verify permanent admin session on mount and periodically check session expiry
  useEffect(() => {
    let mounted = true;

    const verifySession = async (isInitial: boolean) => {
      if (isInitial) setAuthLoading(true);
      const res = await verifyPermanentAdminSession();
      if (!mounted) return;

      if (res.authenticated && res.admin) {
        setAdminIdentity(res.admin);
        if (isInitial) {
          loadData();
        }
      } else {
        setAdminIdentity(null);
        if (res.expired || res.error) {
          setAuthError(res.error || 'Sessiya muddati tugadi. Iltimos, qaytadan tizimga kiring.');
        }
      }
      if (isInitial) setAuthLoading(false);
    };

    verifySession(true);

    // Check session validity every 60 seconds
    const intervalId = setInterval(() => {
      verifySession(false);
    }, 60 * 1000);

    return () => {
      mounted = false;
      clearInterval(intervalId);
    };
  }, []);

  const loadData = () => {
    getAllSurahs().then(setSurahs);
    getAdminLogs().then(setLogs);
  };

  useEffect(() => {
    if (syncSurahNumber && adminIdentity) {
      getAyahsForSurahNumber(syncSurahNumber).then(setSyncAyahs);
    }
  }, [syncSurahNumber, adminIdentity]);

  // Audio time update in studio
  useEffect(() => {
    const audio = studioAudioRef.current;
    if (!audio) return;
    const handleTime = () => setStudioAudioCurrentTime(audio.currentTime);
    audio.addEventListener('timeupdate', handleTime);
    return () => audio.removeEventListener('timeupdate', handleTime);
  }, [studioAudioRef.current]);

  // Handle Single Permanent Admin Login (Username & Password verified on server)
  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (!username.trim() || !password) {
      setAuthError("Foydalanuvchi nomi va parol kiritilishi shart.");
      return;
    }

    setAuthSubmitting(true);
    try {
      const result = await loginPermanentAdmin(username, password);
      if (result.authenticated && result.admin) {
        setAdminIdentity(result.admin);
        setPassword('');
        setFeedbackMessage({
          text: result.message || "Tizimga muvaffaqiyatli kirdingiz!",
        });
        loadData();
        setTimeout(() => setFeedbackMessage(null), 4000);
      } else {
        setAuthError(result.error || "Foydalanuvchi nomi yoki maxfiy parol noto'g'ri.");
      }
    } catch (err: any) {
      setAuthError(`Server bilan ulanishda xatolik: ${err?.message || "Tarmoq xatosi"}`);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await logoutPermanentAdmin();
    setAdminIdentity(null);
    setPassword('');
    setAuthError(null);
  };

  // Surah Edit Save
  const handleSaveSurah = async () => {
    if (!selectedSurah) return;
    setFeedbackMessage({ text: "Firestore'ga saqlanmoqda..." });

    const res = await updateSurah(selectedSurah, adminIdentity);
    if (res.success) {
      setFeedbackMessage({ text: "Sura ma'lumotlari haqiqiy Firestore bazasiga muvaffaqiyatli saqlandi!" });
      loadData();
      setTimeout(() => setFeedbackMessage(null), 4000);
    } else {
      setFeedbackMessage({ text: res.error || "Saqlashda xatolik yuz berdi.", isError: true });
    }
  };

  // Upload Audio via Firebase Storage
  const handleAudioUpload = async () => {
    if (!selectedSurah || !audioFileToUpload) return;
    setIsUploading(true);
    setUploadError(null);
    setUploadProgress(0);

    const res = await uploadSurahAudio(
      selectedSurah.number,
      audioFileToUpload,
      adminIdentity,
      (pct) => setUploadProgress(pct)
    );

    setIsUploading(false);

    if (res.success && res.downloadUrl) {
      setSelectedSurah({
        ...selectedSurah,
        audioUrl: res.downloadUrl,
        audioStoragePath: res.storagePath || null,
        audioDurationSeconds: res.durationSeconds || selectedSurah.audioDurationSeconds,
        audioStatus: 'uploaded_unverified',
      });
      setAudioFileToUpload(null);
      setFeedbackMessage({ text: "Audio fayl Firebase Storage'ga muvaffaqiyatli yuklandi va havola suraga bog'landi!" });
      loadData();
    } else {
      setUploadError(res.error || "Audio faylni yuklashda xatolik yuz berdi.");
    }
  };

  // Remove Audio via Firebase
  const handleRemoveAudio = async () => {
    if (!selectedSurah) return;
    if (!confirm(`«${selectedSurah.nameUzbek}» surasining audio faylini o'chirishni tasdiqlaysizmi?`)) {
      return;
    }

    setFeedbackMessage({ text: "Audio fayl olib tashlanmoqda..." });
    const res = await removeSurahAudio(selectedSurah.number, adminIdentity);
    if (res.success) {
      setSelectedSurah({
        ...selectedSurah,
        audioUrl: null,
        audioStoragePath: null,
        audioDurationSeconds: null,
        audioFileSizeBytes: null,
        audioStatus: 'missing',
        timestampsVerified: false,
      });
      setFeedbackMessage({ text: "Audio muvaffaqiyatli olib tashlandi va Firestore'ga yozildi." });
      loadData();
    } else {
      setFeedbackMessage({ text: res.error || "Audioni o'chirishda xatolik.", isError: true });
    }
  };

  const formatDuration = (secs?: number | null) => {
    if (!secs || isNaN(secs)) return '—';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const formatBytes = (bytes?: number | null) => {
    if (!bytes || isNaN(bytes)) return '—';
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  // Mark timestamps in studio
  const markAyahTime = (ayahIndex: number, type: 'start' | 'end') => {
    const timeMs = Math.round(studioAudioCurrentTime * 1000);
    const updated = [...syncAyahs];
    if (type === 'start') {
      updated[ayahIndex].startMs = timeMs;
    } else {
      updated[ayahIndex].endMs = timeMs;
    }

    if (updated[ayahIndex].startMs !== null && updated[ayahIndex].endMs !== null) {
      updated[ayahIndex].timestampStatus = 'verified';
    }
    setSyncAyahs(updated);
  };

  // Save Synchronized Ayahs to Firestore
  const handleSaveAyahTimestamps = async () => {
    setFeedbackMessage({ text: "Oyatlar vaqti Firestore'ga yozilmoqda..." });
    const res = await saveAyahsForSurah(syncSurahNumber, syncAyahs, adminIdentity);
    if (res.success) {
      setFeedbackMessage({ text: "Oyat vaqtlari Firestore subcollection'ga muvaffaqiyatli saqlandi!" });
      loadData();
      setTimeout(() => setFeedbackMessage(null), 4000);
    } else {
      setFeedbackMessage({ text: res.error || "Oyat vaqtlarini saqlashda xatolik.", isError: true });
    }
  };

  // Firebase config update, dynamic re-initialization & real Firestore server probe
  const handleSaveFirebaseConfig = async () => {
    setIsTestingDb(true);
    setFirestoreStatus(null);
    setFeedbackMessage({ text: "Firebase qayta ishga tushirilmoqda va server bilan aloqa tekshirilmoqda..." });

    const initResult = await saveStoredFirebaseConfig(firebaseConfig);
    setActiveConfigSource(firebaseConfigSource);
    setActiveConfigError(firebaseConfigError);

    if (!initResult.isConfigured) {
      const errMsg =
        initResult.error ||
        firebaseConfigError ||
        "Firebase konfiguratsiyasi to'liq emas yoki noto'g'ri.";
      setFirestoreStatus({
        connected: false,
        message: errMsg,
      });
      setFeedbackMessage({ text: errMsg, isError: true });
      setIsTestingDb(false);
      return;
    }

    const status = await testFirestoreConnection();
    setFirestoreStatus(status);
    setFeedbackMessage({
      text: status.message,
      isError: !status.connected,
    });
    if (status.connected) {
      loadData();
    }
    setIsTestingDb(false);
  };

  const handleResetFirebaseConfig = async () => {
    setIsTestingDb(true);
    await clearStoredFirebaseConfig();
    const envCfg = getStoredFirebaseConfig() || {};
    setFirebaseConfig(envCfg);
    setActiveConfigSource(firebaseConfigSource);
    setActiveConfigError(firebaseConfigError);
    const status = await testFirestoreConnection();
    setFirestoreStatus(status);
    setIsTestingDb(false);
    setFeedbackMessage({
      text: "Brauzer xotirasidagi sozlamalar tozalandi va Environment konfiguratsiyasidan qayta yuklandi.",
    });
  };

  // Download Backup JSON
  const handleDownloadBackup = async () => {
    const jsonStr = await exportFullDatabaseBackup();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `odiljon_qori_quran_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Import Backup JSON
  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const content = event.target?.result as string;
      const res = await importFullDatabaseBackup(content, adminIdentity);
      setFeedbackMessage({ text: res.message, isError: !res.success });
      if (res.success) {
        loadData();
      }
    };
    reader.readAsText(file);
  };

  // ==========================================
  // VIEW: SINGLE PERMANENT ADMIN LOGIN GATE
  // ==========================================

  if (authLoading) {
    return (
      <div className="py-24 text-center text-[var(--text-muted)] flex flex-col items-center gap-3">
        <RefreshCw className="w-8 h-8 text-[var(--text-accent)] animate-spin" />
        <span className="text-sm">Xavfsiz admin sessiyasi tekshirilmoqda...</span>
      </div>
    );
  }

  // Strictly require verified server-authenticated permanent admin session
  if (!adminIdentity) {
    return (
      <div className="max-w-md mx-auto my-10 p-6 sm:p-8 rounded-3xl surface-elevated text-[var(--text-primary)]">
        <div className="text-center space-y-2 mb-6">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent-primary-soft)] border border-[var(--border-default)] flex items-center justify-center">
            <ShieldCheck className="w-7 h-7 text-[var(--text-accent)]" />
          </div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">Boshqaruv Markaziga Kirish</h2>
          <p className="text-xs text-[var(--text-muted)]">
            ODILJON QORI — Yagona doimiy administrator tizimi
          </p>
        </div>

        {authError && (
          <div className="mb-5 p-3.5 rounded-xl bg-[var(--state-danger-bg)] border border-[var(--state-danger)]/40 text-[var(--state-danger)] text-xs flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{authError}</span>
          </div>
        )}

        <form onSubmit={handleAdminLogin} className="space-y-4" noValidate>
          <div>
            <label htmlFor="admin-username-input" className="text-xs text-[var(--text-muted)] block mb-1.5 font-medium">
              Foydalanuvchi nomi (Login)
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="admin-username-input"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Foydalanuvchi nomini kiriting"
                className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)]"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="admin-password-input" className="text-xs text-[var(--text-muted)] block mb-1.5 font-medium">
              Maxfiy parol
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="admin-password-input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)]"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={authSubmitting}
            className="w-full min-h-[46px] py-3 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold text-sm hover:opacity-92 transition-opacity disabled:opacity-50 tactile-press"
          >
            {authSubmitting ? "Serverda tekshirilmoqda..." : "Tizimga kirish"}
          </button>
        </form>
      </div>
    );
  }

  // ==========================================
  // VIEW: VERIFIED ADMIN DASHBOARD
  // ==========================================

  const totalWithAudio = surahs.filter((s) => Boolean(s.audioUrl)).length;
  const totalVerifiedSync = surahs.filter((s) => s.timestampsVerified).length;
  const filteredSurahs = surahs.filter((s) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const match = (
        s.nameUzbek.toLowerCase().includes(q) ||
        s.nameArabic.includes(q) ||
        s.number.toString() === q
      );
      if (!match) return false;
    }

    if (statusFilter === 'has_audio' && !s.audioUrl) return false;
    if (statusFilter === 'missing_audio' && s.audioUrl) return false;
    if (statusFilter === 'published' && !s.isPublished) return false;
    if (statusFilter === 'unpublished' && s.isPublished) return false;

    return true;
  });

  const syncTargetSurah = surahs.find((s) => s.number === syncSurahNumber) || surahs[0];

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-28 text-[var(--text-primary)]">
      
      {/* Top Header Bar */}
      <div className="surface-elevated rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[var(--accent-primary-soft)] border border-[var(--border-default)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-[var(--text-accent)]" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[var(--state-success)] inline-flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5" />
              <span>Tasdiqlangan administrator: {adminIdentity.username}</span>
            </p>
            <h1 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
              ODILJON QORI — Boshqaruv Markazi
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              Firestore va Firebase Storage bilan haqiqiy sinxronlashgan boshqaruv
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="min-h-[40px] px-4 rounded-xl bg-[var(--state-danger-bg)] text-[var(--state-danger)] border border-[var(--state-danger)]/30 text-xs font-semibold flex items-center gap-1.5 transition-colors self-start md:self-auto"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Chiqish</span>
        </button>
      </div>

      {/* Global Feedback Banner */}
      {feedbackMessage && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            feedbackMessage.isError
              ? 'bg-[var(--state-danger-bg)] border-[var(--state-danger)]/40 text-[var(--state-danger)]'
              : 'bg-[var(--state-success-bg)] border-[var(--state-success)]/40 text-[var(--state-success)]'
          }`}
        >
          {feedbackMessage.isError ? (
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          )}
          <span>{feedbackMessage.text}</span>
        </div>
      )}

      {/* Overview Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl surface-card">
          <span className="text-xs text-[var(--text-muted)] block">Jami Suralar</span>
          <span className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)] mt-1 block">
            {surahs.length} / 114
          </span>
        </div>
        <div className="p-4 rounded-2xl surface-card">
          <span className="text-xs text-[var(--text-muted)] block">Audio yuklangan</span>
          <span className="text-2xl font-extrabold tabular-nums text-[var(--state-success)] mt-1 block">
            {totalWithAudio} ta
          </span>
        </div>
        <div className="p-4 rounded-2xl surface-card">
          <span className="text-xs text-[var(--text-muted)] block">Audio kutilmoqda</span>
          <span className="text-2xl font-extrabold tabular-nums text-[var(--state-warning)] mt-1 block">
            {114 - totalWithAudio} ta
          </span>
        </div>
        <div className="p-4 rounded-2xl surface-card">
          <span className="text-xs text-[var(--text-muted)] block">Sinxron tekshirilgan</span>
          <span className="text-2xl font-extrabold tabular-nums text-[var(--text-accent)] mt-1 block">
            {totalVerifiedSync} ta sura
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-3 overflow-x-auto scrollbar-none">
        {[
          { id: 'surahs', label: '114 ta Sura va Audio', icon: Layers },
          { id: 'sync_studio', label: 'Oyat Sinxronlash', icon: Sliders },
          { id: 'firebase_backup', label: 'Firebase va Zaxira', icon: Database },
          { id: 'logs', label: 'Audit Jurnali', icon: Activity },
          { id: 'architecture', label: 'Ekotizim Modullari', icon: ShieldCheck },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-2 px-4 min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                isActive
                  ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                  : 'surface-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: SURAHS & AUDIO UPLOAD */}
      {activeTab === 'surahs' && (
        <div className="space-y-4">
          {/* Filters & Search */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[#061d15] p-3.5 rounded-2xl border border-[#d4af37]/20">
            {/* Filter buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: 'Barchasi', count: surahs.length },
                { id: 'has_audio', label: 'Audio bor', count: totalWithAudio, color: 'text-emerald-400' },
                { id: 'missing_audio', label: 'Kutilmoqda', count: 114 - totalWithAudio, color: 'text-amber-400' },
                { id: 'published', label: 'Nashr qilingan', count: surahs.filter((s) => s.isPublished).length, color: 'text-[#d4af37]' },
                { id: 'unpublished', label: 'Qoralama', count: surahs.filter((s) => !s.isPublished).length, color: 'text-zinc-400' },
              ].map((f) => {
                const isSelected = statusFilter === f.id;
                return (
                  <button
                    key={f.id}
                    onClick={() => setStatusFilter(f.id as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                      isSelected
                        ? 'bg-[#d4af37] text-[#041510] font-bold shadow-md'
                        : 'bg-[#041510] text-[#8fa89e] hover:text-[#f8f6f0] border border-[#d4af37]/20'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                        isSelected
                          ? 'bg-[#041510] text-[#d4af37]'
                          : 'bg-[#061d15] text-[#8fa89e]'
                      }`}
                    >
                      {f.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Search Input */}
            <div className="relative w-full md:max-w-xs">
              <Search className="w-4 h-4 text-[#8fa89e] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Surani nomi yoki raqami..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-[#041510] border border-[#d4af37]/30 text-xs text-[#f8f6f0] focus:outline-none focus:border-[#d4af37]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left: 114 Surahs List */}
            <div className="lg:col-span-2 bg-[#061d15] border border-[#d4af37]/20 rounded-2xl overflow-hidden divide-y divide-[#d4af37]/10 max-h-[620px] overflow-y-auto">
              <div className="p-3 bg-[#041510]/80 sticky top-0 z-10 border-b border-[#d4af37]/20 flex items-center justify-between text-[11px] text-[#8fa89e]">
                <span>Surah ro'yxati ({filteredSurahs.length} ta ko'rsatilmoqda)</span>
                <span>Audio va Nashr holati</span>
              </div>

              {filteredSurahs.map((surah) => {
                const isSelected = selectedSurah?.number === surah.number;
                return (
                  <div
                    key={surah.id}
                    onClick={() => {
                      setSelectedSurah(surah);
                      setAudioFileToUpload(null);
                      setUploadError(null);
                    }}
                    className={`p-3.5 hover:bg-[#092b21] cursor-pointer flex items-center justify-between transition-colors ${
                      isSelected ? 'bg-[#124e3b]/60 ring-1 ring-inset ring-[#d4af37]/60' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-lg bg-[#041510] text-[#d4af37] text-xs font-mono font-bold flex items-center justify-center border border-[#d4af37]/20 flex-shrink-0">
                        {surah.number}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-xs sm:text-sm font-bold text-[#f8f6f0]">
                            {surah.nameUzbek}
                          </h4>
                          <span className="font-arabic text-xs text-[#d4af37]">
                            {surah.nameArabic}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-[#8fa89e] mt-0.5">
                          <span>{surah.revelationType === 'Makkah' ? 'Makkiy' : 'Madaniy'}</span>
                          <span>•</span>
                          <span>{surah.ayahCount} oyat</span>
                          {surah.audioDurationSeconds ? (
                            <>
                              <span>•</span>
                              <span className="text-emerald-400 font-mono">
                                {formatDuration(surah.audioDurationSeconds)}
                              </span>
                            </>
                          ) : null}
                          {surah.audioFileSizeBytes ? (
                            <>
                              <span>•</span>
                              <span className="font-mono text-[#8fa89e]">
                                {formatBytes(surah.audioFileSizeBytes)}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Audio Badge */}
                      {surah.audioUrl ? (
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border flex items-center gap-1 ${
                            surah.audioStatus === 'verified'
                              ? 'bg-emerald-950 text-emerald-300 border-emerald-500/30'
                              : 'bg-teal-950 text-teal-300 border-teal-500/30'
                          }`}
                        >
                          <Music className="w-3 h-3" />
                          <span>{surah.audioStatus === 'verified' ? 'Tasdiqlangan' : 'Audio bor'}</span>
                        </span>
                      ) : (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-950 text-amber-300 border border-amber-500/30">
                          Kutilmoqda
                        </span>
                      )}

                      {/* Publish Badge */}
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full border ${
                          surah.isPublished
                            ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/30'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-700/40'
                        }`}
                      >
                        {surah.isPublished ? 'Nashr' : 'Qoralama'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Right: Surah & Audio Editor */}
            <div className="bg-[#061d15] border border-[#d4af37]/30 rounded-2xl p-5 space-y-4">
              {selectedSurah ? (
                <>
                  <div className="border-b border-[#d4af37]/20 pb-3 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[#d4af37] font-bold">
                        Surani boshqarish
                      </span>
                      <h3 className="text-base font-bold text-[#f8f6f0]">
                        {selectedSurah.number}. {selectedSurah.nameUzbek}
                      </h3>
                    </div>
                    <span className="font-arabic text-2xl text-[#d4af37]">
                      {selectedSurah.nameArabic}
                    </span>
                  </div>

                  {/* IN-LINE AUDIO PREVIEW IF ATTACHED */}
                  {selectedSurah.audioUrl && (
                    <div className="p-3.5 rounded-xl bg-[#041510] border border-emerald-500/30 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          <Music className="w-4 h-4" />
                          <span>Odiljon Qori Qiroati (Tinglab tekshirish)</span>
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 font-mono">
                          {formatDuration(selectedSurah.audioDurationSeconds)} • {formatBytes(selectedSurah.audioFileSizeBytes)}
                        </span>
                      </div>

                      <audio
                        controls
                        src={selectedSurah.audioUrl}
                        className="w-full h-8 accent-[#d4af37]"
                      />

                      <div className="flex items-center justify-between pt-1 border-t border-[#d4af37]/10">
                        <span
                          className="text-[10px] text-[#8fa89e] truncate max-w-[180px]"
                          title={selectedSurah.audioStoragePath || selectedSurah.audioUrl}
                        >
                          {selectedSurah.audioStoragePath || 'Firebase Storage'}
                        </span>

                        <button
                          type="button"
                          onClick={handleRemoveAudio}
                          className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1 hover:underline transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Audioni olib tashlash</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Audio Upload Box (Firebase Storage) */}
                  <div className="p-3.5 rounded-xl bg-[#041510] border border-[#d4af37]/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#d4af37] flex items-center gap-1.5">
                        <FileAudio className="w-4 h-4" />
                        <span>{selectedSurah.audioUrl ? "Audioni almashtirish / Qayta yuklash" : "Firebase Storage'ga Audio Yuklash"}</span>
                      </span>
                      {selectedSurah.audioUrl ? (
                        <span className="text-[10px] text-emerald-400 font-semibold">Bog'langan</span>
                      ) : (
                        <span className="text-[10px] text-amber-400 font-semibold">Yuklanmagan</span>
                      )}
                    </div>

                    <p className="text-[11px] text-[#8fa89e]">
                      Qurilmadan (telefon yoki kompyuter) Odiljon Qorining MP3 audio faylini tanlang:
                    </p>

                    <input
                      type="file"
                      accept="audio/*,.mp3,.m4a,.wav"
                      onChange={(e) => setAudioFileToUpload(e.target.files?.[0] || null)}
                      className="w-full text-xs text-[#8fa89e] file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#124e3b] file:text-[#f3e5ab] hover:file:bg-[#d4af37] hover:file:text-[#041510] cursor-pointer"
                    />

                    {audioFileToUpload && (
                      <button
                        onClick={handleAudioUpload}
                        disabled={isUploading}
                        className="w-full py-2.5 rounded-xl bg-[#124e3b] hover:bg-[#d4af37] text-[#f3e5ab] hover:text-[#041510] border border-[#d4af37]/30 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 shadow-md"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {isUploading
                            ? `Yuklanmoqda (${uploadProgress}%)...`
                            : `Firebase Storage'ga yuklash (${(audioFileToUpload.size / (1024 * 1024)).toFixed(1)} MB)`}
                        </span>
                      </button>
                    )}

                    {uploadProgress !== null && isUploading && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] text-[#d4af37]">
                          <span>Progress</span>
                          <span>{uploadProgress}%</span>
                        </div>
                        <div className="w-full bg-[#061d15] h-2 rounded-full overflow-hidden border border-[#d4af37]/20">
                          <div
                            className="bg-gradient-to-r from-[#d4af37] to-[#f3e5ab] h-full transition-all duration-200"
                            style={{ width: `${uploadProgress}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {uploadError && (
                      <p className="text-[11px] text-rose-300 bg-rose-950/60 p-2 rounded-lg border border-rose-500/30">
                        {uploadError}
                      </p>
                    )}
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="text-[#8fa89e] block mb-1">O'zbekcha nomi:</label>
                      <input
                        type="text"
                        value={selectedSurah.nameUzbek}
                        onChange={(e) =>
                          setSelectedSurah({ ...selectedSurah, nameUzbek: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-[#041510] border border-[#d4af37]/30 rounded-xl text-xs text-[#f8f6f0] focus:outline-none focus:border-[#d4af37]"
                      />
                    </div>

                    <div>
                      <label className="text-[#8fa89e] block mb-1">Arabcha nomi:</label>
                      <input
                        type="text"
                        value={selectedSurah.nameArabic}
                        onChange={(e) =>
                          setSelectedSurah({ ...selectedSurah, nameArabic: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-[#041510] border border-[#d4af37]/30 rounded-xl text-xs text-[#f8f6f0] font-arabic focus:outline-none focus:border-[#d4af37] dir-rtl"
                      />
                    </div>

                    <div>
                      <label className="text-[#8fa89e] block mb-1">Audio URL (Firebase Storage download URL):</label>
                      <input
                        type="text"
                        value={selectedSurah.audioUrl || ''}
                        onChange={(e) =>
                          setSelectedSurah({
                            ...selectedSurah,
                            audioUrl: e.target.value.trim() || null,
                            audioStatus: e.target.value.trim() ? 'uploaded_unverified' : 'missing',
                          })
                        }
                        placeholder="https://firebasestorage.googleapis.com/..."
                        className="w-full px-3 py-2 bg-[#041510] border border-[#d4af37]/30 rounded-xl font-mono text-xs text-[#f8f6f0] focus:outline-none focus:border-[#d4af37]"
                      />
                    </div>

                    <div>
                      <label className="text-[#8fa89e] block mb-1">Audio holati:</label>
                      <select
                        value={selectedSurah.audioStatus}
                        onChange={(e) =>
                          setSelectedSurah({ ...selectedSurah, audioStatus: e.target.value as any })
                        }
                        className="w-full px-3 py-2 bg-[#041510] border border-[#d4af37]/30 rounded-xl text-xs text-[#f8f6f0] focus:outline-none focus:border-[#d4af37] cursor-pointer"
                      >
                        <option value="missing">Audio kutilmoqda (missing)</option>
                        <option value="uploaded_unverified">Yuklangan, tekshirilmoqda (uploaded_unverified)</option>
                        <option value="verified">Tasdiqlangan (verified)</option>
                      </select>
                    </div>

                    <div className="pt-2">
                      <label className="flex items-center justify-between p-3 rounded-xl bg-[#041510] border border-[#d4af37]/20 cursor-pointer hover:border-[#d4af37]/40 transition-colors">
                        <div>
                          <span className="font-bold text-[#f8f6f0] block">Omma uchun nashr etish</span>
                          <span className="text-[10px] text-[#8fa89e]">
                            Foydalanuvchilar ilovada ushbu surani ko'ra oladi
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={selectedSurah.isPublished}
                          onChange={(e) =>
                            setSelectedSurah({ ...selectedSurah, isPublished: e.target.checked })
                          }
                          className="w-5 h-5 rounded accent-[#d4af37]"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#d4af37]/20 flex items-center gap-2">
                    <button
                      onClick={handleSaveSurah}
                      className="flex-1 py-2.5 rounded-xl bg-[#d4af37] text-[#041510] font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-[#f3e5ab] transition-colors shadow-md"
                    >
                      <Save className="w-4 h-4" />
                      <span>Firestore'ga saqlash</span>
                    </button>

                    <button
                      onClick={() => {
                        setSyncSurahNumber(selectedSurah.number);
                        setActiveTab('sync_studio');
                      }}
                      className="py-2.5 px-3 rounded-xl bg-[#124e3b] text-[#f3e5ab] font-bold text-xs flex items-center gap-1.5 hover:bg-[#d4af37] hover:text-[#041510] transition-colors"
                    >
                      <Sliders className="w-4 h-4" />
                      <span>Sinxronlash</span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="py-20 text-center text-[#8fa89e] text-xs">
                  Tahrirlash va audio yuklash uchun chap tarafdagi ro'yxatdan surani tanlang.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: AYAH AUDIO TIMESTAMP SYNCHRONIZER STUDIO */}
      {activeTab === 'sync_studio' && (
        <div className="space-y-4">
          <div className="bg-[#061d15] border border-[#d4af37]/30 rounded-2xl p-4 sm:p-5 shadow-xl space-y-4">
            
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#d4af37]/20">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#8fa89e]">Sura:</span>
                <select
                  value={syncSurahNumber}
                  onChange={(e) => setSyncSurahNumber(Number(e.target.value))}
                  className="bg-[#041510] border border-[#d4af37]/30 rounded-xl px-3 py-1.5 text-xs text-[#f8f6f0] font-bold focus:outline-none cursor-pointer"
                >
                  {surahs.map((s) => (
                    <option key={s.number} value={s.number} className="bg-[#061d15]">
                      {s.number}. {s.nameUzbek} ({s.nameArabic}) — {s.ayahCount} oyat
                    </option>
                  ))}
                </select>
              </div>

              {syncTargetSurah?.audioUrl ? (
                <div className="flex items-center gap-3">
                  <audio
                    ref={studioAudioRef}
                    src={syncTargetSurah.audioUrl}
                    controls
                    className="h-8 max-w-xs"
                  />
                  <span className="text-xs font-mono text-[#d4af37]">
                    {studioAudioCurrentTime.toFixed(2)}s ({Math.round(studioAudioCurrentTime * 1000)}ms)
                  </span>
                </div>
              ) : (
                <div className="text-xs text-amber-300 bg-amber-950/60 px-3 py-1.5 rounded-xl border border-amber-500/20">
                  Ushbu sura uchun audio link mavjud emas. Avval 1-tabda audio faylni yuklang.
                </div>
              )}
            </div>

            {/* Ayahs List */}
            <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
              <div className="text-[11px] text-[#8fa89e] flex items-center justify-between pb-1">
                <span>Audioni tinglang va tegishli tugmani bosing:</span>
                <span>Jami: {syncAyahs.length} ta oyat</span>
              </div>

              {syncAyahs.map((ayah, idx) => (
                <div
                  key={ayah.id}
                  className="p-3 rounded-xl bg-[#041510] border border-[#d4af37]/20 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#124e3b] text-[#d4af37] flex items-center justify-center font-bold text-[11px] flex-shrink-0">
                      {ayah.ayahNumber}
                    </span>
                    <p className="font-arabic text-sm text-[#f8f6f0] max-w-md truncate">
                      {ayah.textArabic}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                    <div className="flex items-center gap-1 bg-[#061d15] px-2 py-1 rounded-lg border border-[#d4af37]/20">
                      <span className="text-[10px] text-[#8fa89e]">Boshlanishi:</span>
                      <input
                        type="number"
                        value={ayah.startMs ?? ''}
                        onChange={(e) => {
                          const updated = [...syncAyahs];
                          updated[idx].startMs = e.target.value ? Number(e.target.value) : null;
                          setSyncAyahs(updated);
                        }}
                        className="w-16 bg-[#041510] text-center font-mono text-xs text-[#d4af37] border-b border-[#d4af37]/40 focus:outline-none"
                        placeholder="0"
                      />
                      <span className="text-[10px] text-[#8fa89e]">ms</span>
                      <button
                        onClick={() => markAyahTime(idx, 'start')}
                        className="px-1.5 py-0.5 rounded bg-[#124e3b] text-[#f3e5ab] text-[10px] hover:bg-[#d4af37] hover:text-[#041510]"
                      >
                        Hozirgi
                      </button>
                    </div>

                    <div className="flex items-center gap-1 bg-[#061d15] px-2 py-1 rounded-lg border border-[#d4af37]/20">
                      <span className="text-[10px] text-[#8fa89e]">Tugashi:</span>
                      <input
                        type="number"
                        value={ayah.endMs ?? ''}
                        onChange={(e) => {
                          const updated = [...syncAyahs];
                          updated[idx].endMs = e.target.value ? Number(e.target.value) : null;
                          setSyncAyahs(updated);
                        }}
                        className="w-16 bg-[#041510] text-center font-mono text-xs text-[#d4af37] border-b border-[#d4af37]/40 focus:outline-none"
                        placeholder="0"
                      />
                      <span className="text-[10px] text-[#8fa89e]">ms</span>
                      <button
                        onClick={() => markAyahTime(idx, 'end')}
                        className="px-1.5 py-0.5 rounded bg-[#124e3b] text-[#f3e5ab] text-[10px] hover:bg-[#d4af37] hover:text-[#041510]"
                      >
                        Hozirgi
                      </button>
                    </div>

                    {ayah.startMs !== null && studioAudioRef.current && (
                      <button
                        onClick={() => {
                          if (studioAudioRef.current && ayah.startMs !== null) {
                            studioAudioRef.current.currentTime = ayah.startMs / 1000;
                            studioAudioRef.current.play();
                          }
                        }}
                        className="p-1.5 rounded-lg bg-[#061d15] hover:bg-[#d4af37] text-[#8fa89e] hover:text-[#041510] border border-[#d4af37]/20"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-[#d4af37]/20 flex items-center justify-between">
              <span className="text-xs text-[#8fa89e]">
                Oyatlar Firestore subcollection'ga yoziladi.
              </span>

              <button
                onClick={handleSaveAyahTimestamps}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#b8952b] text-[#041510] font-bold text-xs flex items-center gap-2 hover:opacity-95"
              >
                <Save className="w-4 h-4" />
                <span>Firestore'ga saqlash</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FIREBASE & BACKUP */}
      {activeTab === 'firebase_backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          <div className="bg-[#061d15] border border-[#d4af37]/30 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#d4af37]/20 pb-3">
              <div className="flex items-center gap-2">
                <Database className="w-5 h-5 text-[#d4af37]" />
                <div>
                  <h3 className="text-sm font-bold text-[#f8f6f0]">
                    Firebase Firestore & Storage Sozlamalari
                  </h3>
                  <p className="text-[11px] text-[#8fa89e]">
                    Bulutli xizmatlar kalitlari va manba ustuvorligi
                  </p>
                </div>
              </div>

              {/* Source Badge */}
              <span
                className={`text-[10px] px-2.5 py-1 rounded-full font-semibold border ${
                  activeConfigSource === 'environment'
                    ? 'bg-emerald-950 text-emerald-300 border-emerald-500/40'
                    : activeConfigSource === 'localStorage'
                    ? 'bg-teal-950 text-teal-300 border-teal-500/40'
                    : 'bg-amber-950 text-amber-300 border-amber-500/40'
                }`}
              >
                {activeConfigSource === 'environment'
                  ? 'Manba: Environment (.env / Secrets)'
                  : activeConfigSource === 'localStorage'
                  ? 'Manba: localStorage'
                  : 'Manba: Kiritilmagan'}
              </span>
            </div>

            {activeConfigError && (
              <div className="p-3 rounded-xl bg-amber-950/70 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 mt-0.5 flex-shrink-0" />
                <div>
                  <span className="font-bold block">Konfiguratsiya holati:</span>
                  <span className="text-[11px] leading-relaxed">{activeConfigError}</span>
                </div>
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[#8fa89e] block mb-1">1. Firebase Project ID (VITE_FIREBASE_PROJECT_ID):</label>
                <input
                  type="text"
                  placeholder="odiljon-qori-quran"
                  value={firebaseConfig.projectId || ''}
                  onChange={(e) =>
                    setFirebaseConfig({ ...firebaseConfig, projectId: e.target.value.trim() })
                  }
                  className="w-full px-3 py-2 bg-[#041510] border border-[#d4af37]/30 rounded-xl font-mono text-xs text-[#f8f6f0] focus:outline-none focus:border-[#d4af37]"
                />
              </div>

              <div>
                <label className="text-[#8fa89e] block mb-1">2. Firebase API Key (VITE_FIREBASE_API_KEY):</label>
                <input
                  type="password"
                  placeholder="AIzaSy..."
                  value={firebaseConfig.apiKey || ''}
                  onChange={(e) =>
                    setFirebaseConfig({ ...firebaseConfig, apiKey: e.target.value.trim() })
                  }
                  className="w-full px-3 py-2 bg-[#041510] border border-[#d4af37]/30 rounded-xl font-mono text-xs text-[#f8f6f0] focus:outline-none focus:border-[#d4af37]"
                />
              </div>

              <div>
                <label className="text-[#8fa89e] block mb-1">3. Auth Domain (VITE_FIREBASE_AUTH_DOMAIN):</label>
                <input
                  type="text"
                  placeholder="odiljon-qori-quran.firebaseapp.com"
                  value={firebaseConfig.authDomain || ''}
                  onChange={(e) =>
                    setFirebaseConfig({ ...firebaseConfig, authDomain: e.target.value.trim() })
                  }
                  className="w-full px-3 py-2 bg-[#041510] border border-[#d4af37]/30 rounded-xl font-mono text-xs text-[#f8f6f0] focus:outline-none focus:border-[#d4af37]"
                />
              </div>

              <div>
                <label className="text-[#8fa89e] block mb-1">4. Storage Bucket (VITE_FIREBASE_STORAGE_BUCKET):</label>
                <input
                  type="text"
                  placeholder="odiljon-qori-quran.firebasestorage.app"
                  value={firebaseConfig.storageBucket || ''}
                  onChange={(e) =>
                    setFirebaseConfig({ ...firebaseConfig, storageBucket: e.target.value.trim() })
                  }
                  className="w-full px-3 py-2 bg-[#041510] border border-[#d4af37]/30 rounded-xl font-mono text-xs text-[#f8f6f0] focus:outline-none focus:border-[#d4af37]"
                />
              </div>

              <div>
                <label className="text-[#8fa89e] block mb-1">5. Messaging Sender ID (VITE_FIREBASE_MESSAGING_SENDER_ID):</label>
                <input
                  type="text"
                  placeholder="123456789012"
                  value={firebaseConfig.messagingSenderId || ''}
                  onChange={(e) =>
                    setFirebaseConfig({ ...firebaseConfig, messagingSenderId: e.target.value.trim() })
                  }
                  className="w-full px-3 py-2 bg-[#041510] border border-[#d4af37]/30 rounded-xl font-mono text-xs text-[#f8f6f0] focus:outline-none focus:border-[#d4af37]"
                />
              </div>

              <div>
                <label className="text-[#8fa89e] block mb-1">6. App ID (VITE_FIREBASE_APP_ID):</label>
                <input
                  type="text"
                  placeholder="1:123456789012:web:abcdef123456"
                  value={firebaseConfig.appId || ''}
                  onChange={(e) =>
                    setFirebaseConfig({ ...firebaseConfig, appId: e.target.value.trim() })
                  }
                  className="w-full px-3 py-2 bg-[#041510] border border-[#d4af37]/30 rounded-xl font-mono text-xs text-[#f8f6f0] focus:outline-none focus:border-[#d4af37]"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  onClick={handleSaveFirebaseConfig}
                  disabled={isTestingDb}
                  className="flex-1 py-2.5 rounded-xl bg-[#d4af37] text-[#041510] font-bold text-xs flex items-center justify-center gap-2 hover:bg-[#f3e5ab] transition-colors"
                >
                  {isTestingDb ? 'Tekshirilmoqda...' : 'Saqlash va Ulanishni Tekshirish'}
                </button>

                <button
                  type="button"
                  onClick={handleResetFirebaseConfig}
                  title="Brauzer keshidagi sozlamalarni tozalab, environment (Secrets) qiymatlariga qaytish"
                  className="py-2.5 px-3 rounded-xl bg-[#041510] hover:bg-rose-950/60 text-[#8fa89e] hover:text-rose-300 border border-[#d4af37]/20 text-xs font-semibold transition-colors"
                >
                  Keshni tozalash
                </button>
              </div>

              {firestoreStatus && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                    firestoreStatus.connected
                      ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                      : 'bg-amber-950/60 border-amber-500/40 text-amber-200'
                  }`}
                >
                  {firestoreStatus.connected ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-400 mt-0.5 flex-shrink-0" />
                  )}
                  <div>
                    <span className="font-bold block">
                      {firestoreStatus.connected ? "Firestore muvaffaqiyatli ulandi!" : "Ulanish xatosi:"}
                    </span>
                    <span>{firestoreStatus.message}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="bg-[#061d15] border border-[#d4af37]/30 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex items-center gap-2 border-b border-[#d4af37]/20 pb-3">
              <Download className="w-5 h-5 text-[#d4af37]" />
              <div>
                <h3 className="text-sm font-bold text-[#f8f6f0]">
                  Zaxiralash va Tiklash (Disaster Recovery)
                </h3>
                <p className="text-[11px] text-[#8fa89e]">
                  Ma'lumotlar yo'qolishidan 100% himoya
                </p>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              <p className="text-[#8fa89e] leading-relaxed">
                Tizimdagi barcha 114 sura, oyat matnlari, sinxron vaqtlar va sozlamalarni JSON formatida zaxira nusxa qilib yuklab olishingiz mumkin.
              </p>

              <button
                onClick={handleDownloadBackup}
                className="w-full py-2.5 rounded-xl bg-[#124e3b] hover:bg-[#d4af37] text-[#f3e5ab] hover:text-[#041510] border border-[#d4af37]/30 font-bold flex items-center justify-center gap-2 transition-all shadow-md"
              >
                <Download className="w-4 h-4" />
                <span>To'liq Zaxira Faylini Yuklab Olish (JSON)</span>
              </button>

              <div className="pt-3 border-t border-[#d4af37]/20 space-y-2">
                <label className="text-xs font-bold text-[#f8f6f0] block">
                  Avvalgi zaxira nusxasini tiklash (Import):
                </label>
                <input
                  type="file"
                  accept=".json"
                  onChange={handleImportBackup}
                  className="w-full text-xs text-[#8fa89e] file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-[#041510] file:text-[#d4af37] hover:file:bg-[#124e3b]"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: AUDIT LOGS */}
      {activeTab === 'logs' && (
        <div className="bg-[#061d15] border border-[#d4af37]/30 rounded-2xl p-5 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-[#d4af37]/20 pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#f8f6f0]">
                Tizim o'zgarishlari jurnali (Audit Logs)
              </h3>
              <p className="text-[11px] text-[#8fa89e]">
                Barcha admin amallari, tahrirlar va zaxiralashlar xronologiyasi
              </p>
            </div>
            <span className="text-xs text-[#d4af37] font-mono">
              {logs.length} ta yozuv
            </span>
          </div>

          {logs.length > 0 ? (
            <div className="space-y-2 max-h-[500px] overflow-y-auto">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl bg-[#041510] border border-[#d4af37]/15 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="px-2 py-0.5 rounded bg-[#124e3b] text-[#d4af37] font-mono text-[10px] font-bold">
                        {log.action}
                      </span>
                      <span className="text-[11px] text-[#8fa89e]">
                        {new Date(log.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[#f8f6f0]">{log.details}</p>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-[#061d15] text-[#8fa89e] border border-[#d4af37]/20">
                    {log.actor}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center text-[#8fa89e] text-xs">
              Hozircha tizim jurnali bo'sh.
            </div>
          )}
        </div>
      )}

      {/* TAB 5: PHASE 01 ADMIN INTERFACE DESIGN FOUNDATION */}
      {activeTab === 'architecture' && (
        <div className="space-y-4">
          <div className="surface-card rounded-2xl p-6 space-y-2">
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              Boshqaruv Markazi Ekotizim Arxitekturasi
            </h3>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed max-w-2xl">
              Mavjud 114 sura boshqaruvi, Firebase Storage audio yuklash, oyat sinxronlash, zaxira nusxalar va audit jurnali to'liq ishlamoqda. Quyidagi kengaytirilgan boshqaruv modullari 2-bosqich backend integratsiyasi uchun dizayn tizimiga tayyorlandi:
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                name: 'Qori Boshqaruvi',
                status: 'Faol (Odiljon Qori)',
                desc: 'Qori biografiyasi, rivoyat ma\'lumotlari va audio sifat standartlari.',
              },
              {
                name: 'Sura va Audio Boshqaruvi',
                status: 'Faol (Firebase)',
                desc: '114 sura MP3 yuklash, almashtirish, davomiylik va nashr holati.',
              },
              {
                name: 'Tarjimalar va Tafsir',
                status: '2-bosqich rejasi',
                desc: "Ko'p tilli tarjimalar va tasdiqlangan tafsir matnlarini tahrirlash.",
              },
              {
                name: 'Foydalanuvchilar va Analitika',
                status: '2-bosqich rejasi',
                desc: 'Tinglash statistikasi, eng ko\'p o\'qilgan suralar va obunachilar tahlili.',
              },
              {
                name: 'Bildirishnomalar Markazi',
                status: '2-bosqich rejasi',
                desc: 'Juma va Ramazon eslatmalari hamda yangi yuklangan tilovat xabarnomalari.',
              },
              {
                name: 'Storage va Tizim Salomatligi',
                status: 'Faol (Firestore Probe)',
                desc: 'Firestore jonli ulanish tekshiruvi, kesh nazorati va JSON zaxira eksporti.',
              },
            ].map((mod) => (
              <div key={mod.name} className="surface-card rounded-2xl p-5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-[var(--text-primary)]">{mod.name}</h4>
                  <span className="text-[11px] font-semibold text-[var(--text-accent)] shrink-0">
                    {mod.status}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{mod.desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
