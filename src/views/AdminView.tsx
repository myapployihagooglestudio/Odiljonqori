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
  LogOut, 
  CheckCircle2, 
  AlertCircle, 
  Upload, 
  Music, 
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
  Trash2,
  Server,
  KeyRound,
  ShieldAlert,
  Cloud,
  User,
  RotateCcw,
  History,
  AlertTriangle
} from 'lucide-react';

import { Surah, Ayah, AdminLog } from '../types/quran';
import { 
  getAllSurahs, 
  updateSurah, 
  getAyahsForSurahNumber, 
  saveAyahsForSurah, 
  getAdminLogs, 
  testFirestoreConnection,
  testStorageConnection,
  uploadSurahAudio,
  removeSurahAudio,
  getPendingWrites,
  retryPendingWrites,
  discardPendingWrite,
  type PendingWriteItem
} from '../services/storageService';
import { 
  firebaseConfigSource,
  firebaseConfigError,
  isFirebaseActive,
  onFirebaseLifecycleChange,
  syncServerFirebaseConfig,
  type FirebaseConfigSource
} from '../services/firebase';
import {
  getAdminAuthStatus,
  signInAdminWithGoogle,
  bootstrapPermanentAdminWithGoogle,
  loginAdminWithPassword,
  bootstrapAdminPassword,
  changeAdminPassword,
  recoverAdminPasswordWithGoogle,
  verifyPermanentAdminSession,
  logoutPermanentAdmin,
  revokeAllAdminSessions,
  fetchAdminDiagnostics,
  type VerifiedAdminIdentity,
  type AdminAuthStatus,
  type AdminServerDiagnostics
} from '../services/adminAuthService';
import {
  downloadServerBackup,
  fetchServerSnapshots,
  restoreServerBackup,
  type ServerBackupPayload,
  type ServerSnapshotSummary
} from '../services/cmsService';
import { AdminCmsPanel } from '../components/admin/AdminCmsPanel';

const CONFIG_SOURCE_LABELS: Record<FirebaseConfigSource, string> = {
  'adc-discovery': 'Cloud Run ADC (Firebase Management API)',
  'applet-config': 'firebase-applet-config.json',
  environment: 'Runtime Environment (VITE_FIREBASE_*)',
  none: 'Aniqlanmagan',
};

export const AdminView: React.FC = () => {
  // Single permanent administrator session state
  const [adminIdentity, setAdminIdentity] = useState<VerifiedAdminIdentity | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  
  // One-time owner bootstrap confirmation code & Username/Password auth state
  const [loginMode, setLoginMode] = useState<'password' | 'google' | 'recover'>('password');
  const [loginUsername, setLoginUsername] = useState('menageradmin');
  const [loginPassword, setLoginPassword] = useState('');
  const [bootstrapConfirmPassword, setBootstrapConfirmPassword] = useState('');
  const [bootstrapCode, setBootstrapCode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Forced & voluntary password rotation state
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmNewPasswordInput, setConfirmNewPasswordInput] = useState('');
  const [passwordChangeError, setPasswordChangeError] = useState<string | null>(null);
  const [passwordChangeSubmitting, setPasswordChangeSubmitting] = useState(false);
  const [showChangePasswordBox, setShowChangePasswordBox] = useState(false);

  // Google Owner password recovery state
  const [recoverUsername, setRecoverUsername] = useState('menageradmin');
  const [recoverNewPassword, setRecoverNewPassword] = useState('');
  const [recoverConfirmPassword, setRecoverConfirmPassword] = useState('');

  // Workspace state
  const [activeTab, setActiveTab] = useState<'surahs' | 'sync_studio' | 'firebase_backup' | 'logs' | 'cms_manage'>('surahs');
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'has_audio' | 'missing_audio' | 'published' | 'unpublished'>('all');
  const [selectedSurah, setSelectedSurah] = useState<Surah | null>(null);
  const [confirmRemoveAudio, setConfirmRemoveAudio] = useState(false);
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);

  // Unsaved pending Firestore write retry queue
  const [pendingWrites, setPendingWrites] = useState<PendingWriteItem[]>(() => getPendingWrites());
  const [isRetryingPending, setIsRetryingPending] = useState(false);

  // Server backup, audio audit & snapshot-first restore state
  const [snapshots, setSnapshots] = useState<ServerSnapshotSummary[]>([]);
  const [lastBackupAudioAudit, setLastBackupAudioAudit] = useState<ServerBackupPayload['audioIntegrity'] | null>(null);
  const [pendingRestorePayload, setPendingRestorePayload] = useState<any | null>(null);
  const [pendingRestoreFileName, setPendingRestoreFileName] = useState<string | null>(null);
  const [confirmRestoreChecked, setConfirmRestoreChecked] = useState(false);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);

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

  // Automatic Cloud Run & Firebase Diagnostic state (zero manual secret inputs)
  const [activeConfigSource, setActiveConfigSource] = useState<FirebaseConfigSource>(firebaseConfigSource);
  const [activeConfigError, setActiveConfigError] = useState<string | undefined>(firebaseConfigError);
  const [serverDiagnostics, setServerDiagnostics] = useState<AdminServerDiagnostics | null>(null);
  const [clientFirestoreStatus, setClientFirestoreStatus] = useState<{ connected: boolean; message: string; projectId?: string } | null>(null);
  const [clientStorageStatus, setClientStorageStatus] = useState<{ connected: boolean; bucket?: string; message: string } | null>(null);
  const [lastDiagnosticRunAt, setLastDiagnosticRunAt] = useState<string | null>(null);
  const [isRunningDiagnostics, setIsRunningDiagnostics] = useState(false);
  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [feedbackMessage, setFeedbackMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  // Subscribe to Firebase automatic lifecycle updates
  useEffect(() => {
    const unsubscribe = onFirebaseLifecycleChange(() => {
      setActiveConfigSource(firebaseConfigSource);
      setActiveConfigError(firebaseConfigError);
    });
    return () => unsubscribe();
  }, []);

  const refreshAuthStatus = async () => {
    const status = await getAdminAuthStatus();
    setAuthStatus(status);
    return status;
  };

  const runLiveDiagnostics = async (forceRefresh = false) => {
    setIsRunningDiagnostics(true);
    try {
      if (forceRefresh) {
        await syncServerFirebaseConfig();
      }
      const [srvRes, fsProbe, snapRes] = await Promise.all([
        fetchAdminDiagnostics(forceRefresh),
        testFirestoreConnection(),
        fetchServerSnapshots(),
      ]);
      const storageProbe = testStorageConnection();

      if (srvRes.ok && srvRes.data) {
        setServerDiagnostics(srvRes.data);
      }
      if (snapRes.ok) {
        setSnapshots(snapRes.snapshots);
      }
      setClientFirestoreStatus(fsProbe);
      setClientStorageStatus(storageProbe);
      setActiveConfigSource(firebaseConfigSource);
      setActiveConfigError(firebaseConfigError);
      if (fsProbe.connected || srvRes.data?.services.firestoreWrite?.ok) {
        setLastDiagnosticRunAt(new Date().toISOString());
      }
    } finally {
      setIsRunningDiagnostics(false);
    }
  };

  // Verify permanent admin session on mount and periodically check session expiry/revocation
  useEffect(() => {
    let mounted = true;

    const verifySession = async (isInitial: boolean) => {
      if (isInitial) setAuthLoading(true);
      const [res, status] = await Promise.all([
        verifyPermanentAdminSession(),
        isInitial ? getAdminAuthStatus() : Promise.resolve(null),
      ]);
      if (!mounted) return;

      if (status) {
        setAuthStatus(status);
      }

      if (res.authenticated && res.admin) {
        setAdminIdentity(res.admin);
        if (isInitial && !res.admin.passwordChangeRequired) {
          loadData();
          runLiveDiagnostics(false);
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

    // Re-verify session every 60 seconds (enforces server-side revocation & expiry)
    const intervalId = setInterval(() => {
      verifySession(false);
    }, 60 * 1000);

    return () => {
      mounted = false;
      clearInterval(intervalId);
    };
  }, []);

  const loadData = () => {
    getAllSurahs({ includeUnpublished: true }).then(setSurahs);
    getAdminLogs().then(setLogs);
    setPendingWrites(getPendingWrites());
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

  // Handle Server-Side Username/Password Login
  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    if (!loginUsername.trim() || !loginPassword) {
      setAuthError("Foydalanuvchi nomi va parolni kiriting.");
      return;
    }

    setAuthSubmitting(true);
    try {
      const result = await loginAdminWithPassword(loginUsername, loginPassword);
      if (result.authenticated && result.admin) {
        setLoginPassword('');
        setAdminIdentity(result.admin);
        if (!result.admin.passwordChangeRequired) {
          setFeedbackMessage({
            text: result.message || 'Boshqaruv markaziga muvaffaqiyatli kirdingiz!',
          });
          loadData();
          runLiveDiagnostics(false);
          setTimeout(() => setFeedbackMessage(null), 4000);
        }
      } else {
        if (result.passwordSetupRequired) {
          await refreshAuthStatus();
        }
        setAuthError(result.error || "Foydalanuvchi nomi yoki parol noto'g'ri.");
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  // Handle One-Time Initial Username/Password Bootstrap (never hardcoded)
  const handlePasswordBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    if (!loginUsername.trim() || loginPassword.length < 8) {
      setAuthError("Login va kamida 8 belgili dastlabki parolni kiriting.");
      return;
    }
    if (loginPassword !== bootstrapConfirmPassword) {
      setAuthError("Kiritilgan parollar bir-biriga mos kelmadi.");
      return;
    }

    setAuthSubmitting(true);
    try {
      const requireGoogleProof = Boolean(authStatus?.ownerConfigured);
      const result = await bootstrapAdminPassword(loginUsername, loginPassword, requireGoogleProof);
      if (result.authenticated && result.admin) {
        setLoginPassword('');
        setBootstrapConfirmPassword('');
        setAdminIdentity(result.admin);
        await refreshAuthStatus();
      } else {
        setAuthError(result.error || "Boshlang'ich parol hisobini sozlab bo'lmadi.");
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  // Handle Mandatory or Voluntary Strong Password Rotation
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordChangeError(null);
    if (!currentPasswordInput || !newPasswordInput) {
      setPasswordChangeError("Joriy parol va yangi kuchli parolni kiriting.");
      return;
    }
    if (newPasswordInput !== confirmNewPasswordInput) {
      setPasswordChangeError("Yangi parol va tasdiqlash paroli mos kelmadi.");
      return;
    }

    setPasswordChangeSubmitting(true);
    try {
      const result = await changeAdminPassword(currentPasswordInput, newPasswordInput);
      if (result.authenticated && result.admin) {
        setCurrentPasswordInput('');
        setNewPasswordInput('');
        setConfirmNewPasswordInput('');
        setShowChangePasswordBox(false);
        setAdminIdentity(result.admin);
        await refreshAuthStatus();
        setFeedbackMessage({
          text: result.message || 'Parol muvaffaqiyatli yangilandi va eski sessiyalar bekor qilindi!',
        });
        loadData();
        runLiveDiagnostics(true);
        setTimeout(() => setFeedbackMessage(null), 5000);
      } else {
        setPasswordChangeError(result.error || "Parolni almashtirishda xatolik yuz berdi.");
      }
    } finally {
      setPasswordChangeSubmitting(false);
    }
  };

  // Handle Verified Google Owner Password Recovery
  const handleRecoverPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    if (!recoverNewPassword || recoverNewPassword !== recoverConfirmPassword) {
      setAuthError("Yangi parol va tasdiqlash paroli bir-biriga mos bo'lishi shart.");
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await recoverAdminPasswordWithGoogle(recoverNewPassword, recoverUsername);
      if (res.success) {
        setRecoverNewPassword('');
        setRecoverConfirmPassword('');
        if (res.username) setLoginUsername(res.username);
        setAuthInfo(res.message || "Parol tiklandi. Endi yangi parol bilan kiring.");
        setLoginMode('password');
        await refreshAuthStatus();
      } else {
        setAuthError(res.error || 'Parolni tiklash rad etildi.');
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  // Handle Verified Permanent Owner Google Sign-In
  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthInfo(null);
    setAuthSubmitting(true);
    try {
      const result = await signInAdminWithGoogle();
      if (result.authenticated && result.admin) {
        setAdminIdentity(result.admin);
        setFeedbackMessage({
          text: result.message || 'Google hisobingiz orqali muvaffaqiyatli kirdingiz!',
        });
        loadData();
        runLiveDiagnostics(false);
        setTimeout(() => setFeedbackMessage(null), 4000);
      } else {
        if (result.bootstrapRequired) {
          await refreshAuthStatus();
        }
        setAuthError(result.error || "Kirish rad etildi. Faqat tasdiqlangan bosh administrator kira oladi.");
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  // Handle One-Time First-Administrator Owner Bootstrap
  const handleOwnerBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (authStatus?.bootstrapMethod === 'bootstrap_code' && !bootstrapCode.trim()) {
      setAuthError("Cloud Run server loglarida ko'rsatilgan bir martalik tasdiqlash kodini kiriting.");
      return;
    }

    setAuthSubmitting(true);
    try {
      const result = await bootstrapPermanentAdminWithGoogle(bootstrapCode);
      if (result.authenticated && result.admin) {
        setAdminIdentity(result.admin);
        setBootstrapCode('');
        await refreshAuthStatus();
        setFeedbackMessage({
          text: result.message || 'Bosh administrator muvaffaqiyatli biriktirildi!',
        });
        loadData();
        runLiveDiagnostics(true);
        setTimeout(() => setFeedbackMessage(null), 5000);
      } else {
        setAuthError(result.error || 'Bosh administratorni biriktirish rad etildi.');
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await logoutPermanentAdmin();
    setAdminIdentity(null);
    setServerDiagnostics(null);
    setAuthError(null);
    setConfirmRevokeAll(false);
    await refreshAuthStatus();
  };

  const handleRevokeAllSessions = async () => {
    const res = await revokeAllAdminSessions();
    setAdminIdentity(null);
    setServerDiagnostics(null);
    setConfirmRevokeAll(false);
    setAuthError(res.success ? null : res.message);
    if (res.success) {
      setFeedbackMessage({ text: res.message });
    }
    await refreshAuthStatus();
  };

  // Retry Pending Unsaved Firestore Writes
  const handleRetryPendingWrites = async () => {
    setIsRetryingPending(true);
    try {
      const res = await retryPendingWrites(adminIdentity);
      setPendingWrites(res.remaining);
      if (res.failed === 0 && res.succeeded > 0) {
        setFeedbackMessage({
          text: `${res.succeeded} ta kutilayotgan o'zgarish Firestore'ga muvaffaqiyatli saqlandi!`,
        });
        loadData();
      } else {
        setFeedbackMessage({
          text:
            res.lastError ||
            `${res.succeeded} ta saqlandi, ${res.failed} ta hali ham Firestore'ga yozilmadi.`,
          isError: true,
        });
      }
    } finally {
      setIsRetryingPending(false);
    }
  };

  // Surah Edit Save
  const handleSaveSurah = async () => {
    if (!selectedSurah) return;
    setFeedbackMessage({ text: "Firestore'ga saqlanmoqda..." });

    const res = await updateSurah(selectedSurah, adminIdentity);
    setPendingWrites(getPendingWrites());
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

  // Remove Audio via Firebase (inline confirmation — no window.confirm)
  const handleRemoveAudio = async () => {
    if (!selectedSurah) return;
    setConfirmRemoveAudio(false);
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
    setPendingWrites(getPendingWrites());
    if (res.success) {
      setFeedbackMessage({ text: "Oyat vaqtlari Firestore subcollection'ga muvaffaqiyatli saqlandi!" });
      loadData();
      setTimeout(() => setFeedbackMessage(null), 4000);
    } else {
      setFeedbackMessage({ text: res.error || "Oyat vaqtlarini saqlashda xatolik.", isError: true });
    }
  };

  // Refresh automatic diagnostics (ADC, IAM, Firestore Read/Write, Auth, Storage)
  const handleRefreshDiagnostics = async () => {
    setFeedbackMessage({ text: 'Cloud Run ADC va Firebase jonli diagnostikasi tekshirilmoqda...' });
    await runLiveDiagnostics(true);
    setFeedbackMessage({ text: 'Jonli 12-bandlik diagnostika yangilandi.' });
    setTimeout(() => setFeedbackMessage(null), 3500);
  };

  // Download Server Backup JSON (with Audio-Storage Integrity Audit)
  const handleDownloadBackup = async () => {
    setIsBackingUp(true);
    try {
      const res = await downloadServerBackup();
      if (!res.ok || !res.backup) {
        setFeedbackMessage({ text: res.error || "Server zaxirasini olib bo'lmadi.", isError: true });
        return;
      }

      setLastBackupAudioAudit(res.backup.audioIntegrity);
      const blob = new Blob([JSON.stringify(res.backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `odiljon_qori_server_backup_${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);

      setFeedbackMessage({
        text: `Server zaxirasi yuklab olindi (audio tekshiruvi: ${res.backup.audioIntegrity.warningsCount} ta ogohlantirish).`,
      });
      await runLiveDiagnostics(false);
    } finally {
      setIsBackingUp(false);
    }
  };

  // Parse Backup JSON File for Confirmed Snapshot-First Restore
  const handleSelectRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(String(event.target?.result || ''));
        if (!parsed || typeof parsed !== 'object' || !parsed.collections) {
          setPendingRestorePayload(null);
          setPendingRestoreFileName(null);
          setFeedbackMessage({
            text: "Yaroqsiz zaxira fayli: server backup formatidagi 'collections' bo'limi topilmadi.",
            isError: true,
          });
          return;
        }
        setPendingRestorePayload(parsed);
        setPendingRestoreFileName(file.name);
        setConfirmRestoreChecked(false);
      } catch {
        setPendingRestorePayload(null);
        setPendingRestoreFileName(null);
        setFeedbackMessage({
          text: "JSON faylni o'qib bo'lmadi. To'g'ri zaxira faylini tanlang.",
          isError: true,
        });
      }
    };
    reader.readAsText(file);
  };

  // Execute Snapshot-First Server Restore
  const handleExecuteServerRestore = async () => {
    if (!pendingRestorePayload || !confirmRestoreChecked) return;
    setIsRestoring(true);
    try {
      const res = await restoreServerBackup(pendingRestorePayload, true);
      if (res.ok) {
        setPendingRestorePayload(null);
        setPendingRestoreFileName(null);
        setConfirmRestoreChecked(false);
        setFeedbackMessage({
          text:
            res.message ||
            `Pre-restore snapshot (${res.snapshotId}) yaratilib zaxira muvaffaqiyatli tiklandi!`,
        });
        loadData();
        await runLiveDiagnostics(true);
      } else {
        setFeedbackMessage({
          text: res.error || "Zaxirani tiklashda xatolik yuz berdi.",
          isError: true,
        });
      }
    } finally {
      setIsRestoring(false);
    }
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
    const firebaseReady = Boolean(authStatus?.firebaseConfigured && isFirebaseActive);
    const isGoogleBootstrap = Boolean(authStatus?.bootstrapRequired);
    const needsInitialPasswordBootstrap = Boolean(
      authStatus && !authStatus.passwordAuthConfigured && !authStatus.envBootstrapAvailable
    );

    return (
      <div className="max-w-lg mx-auto my-10 p-6 sm:p-8 rounded-3xl surface-elevated text-[var(--text-primary)] space-y-6">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent-primary-soft)] border border-[var(--border-default)] flex items-center justify-center">
            <ShieldCheck className="w-7 h-7 text-[var(--text-accent)]" />
          </div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">
            Boshqaruv Markaziga Kirish
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            ODILJON QORI — Server-Side scrypt, HttpOnly Sessiya va Google Owner himoyasi
          </p>
        </div>

        {/* Auth Method Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-xs font-semibold">
          {[
            { id: 'password', label: 'Login & Parol' },
            { id: 'google', label: 'Google Egasi' },
            { id: 'recover', label: 'Parolni Tiklash' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setLoginMode(tab.id as any);
                setAuthError(null);
              }}
              className={`min-h-[38px] rounded-xl px-2 transition-colors ${
                loginMode === tab.id
                  ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {authInfo && (
          <div className="p-3.5 rounded-xl bg-[var(--state-success-bg)] border border-[var(--state-success)]/40 text-[var(--state-success)] text-xs flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{authInfo}</span>
          </div>
        )}

        {authError && (
          <div className="p-3.5 rounded-xl bg-[var(--state-danger-bg)] border border-[var(--state-danger)]/40 text-[var(--state-danger)] text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{authError}</span>
          </div>
        )}

        {/* TAB A: SERVER-SIDE USERNAME & PASSWORD LOGIN / ONE-TIME BOOTSTRAP */}
        {loginMode === 'password' && (
          needsInitialPasswordBootstrap ? (
            <form onSubmit={handlePasswordBootstrap} className="space-y-4">
              <div className="p-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)] space-y-1.5">
                <p className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[var(--text-accent)]" />
                  <span>Bir martalik Administrator Login/Parol sozlash</span>
                </p>
                <p className="leading-relaxed">
                  Tizimda hali parol hisobi o&apos;rnatilmagan. Yagona bosh administrator uchun foydalanuvchi nomi va dastlabki parolni o&apos;rnating — server uni <span className="font-mono">scrypt</span> bilan xeshlab saqlaydi va bu sahifa abadiy qulflanadi.
                </p>
                {authStatus?.ownerConfigured && (
                  <p className="text-[11px] text-[var(--text-accent)] font-medium">
                    Google bosh egasi allaqachon biriktirilgan: saqlashda Google egasi shaxsi qo&apos;shimcha tasdiqlanadi.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="bootstrap-admin-user" className="text-xs text-[var(--text-muted)] block mb-1.5 font-medium">
                  Administrator logini
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="bootstrap-admin-user"
                    type="text"
                    autoComplete="username"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    placeholder="menageradmin"
                    className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)]"
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="bootstrap-admin-pass" className="text-xs text-[var(--text-muted)] block mb-1.5 font-medium">
                  Dastlabki parol (kamida 8 belgi)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="bootstrap-admin-pass"
                    type="password"
                    autoComplete="new-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Dastlabki parolni kiriting"
                    className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)]"
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="bootstrap-admin-pass-confirm" className="text-xs text-[var(--text-muted)] block mb-1.5 font-medium">
                  Parolni tasdiqlang
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="bootstrap-admin-pass-confirm"
                    type="password"
                    autoComplete="new-password"
                    value={bootstrapConfirmPassword}
                    onChange={(e) => setBootstrapConfirmPassword(e.target.value)}
                    placeholder="Parolni qayta kiriting"
                    className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)]"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full min-h-[46px] py-3 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold text-sm hover:opacity-92 transition-opacity disabled:opacity-50 tactile-press flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{authSubmitting ? 'Saqlanmoqda...' : 'Bir martalik Administratorni sozlash'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handlePasswordLogin} className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)] leading-relaxed">
                Parol faqat serverda <span className="font-mono">scrypt</span> xesh bilan tekshiriladi va <span className="font-mono">HttpOnly</span> cookie sessiyasi beriladi. Birinchi kirishda kuchli parolga majburiy almashtirish talab qilinadi.
              </div>

              <div>
                <label htmlFor="admin-username" className="text-xs text-[var(--text-muted)] block mb-1.5 font-medium">
                  Foydalanuvchi nomi (Login)
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-username"
                    type="text"
                    autoComplete="username"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    placeholder="menageradmin"
                    className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)]"
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="admin-password" className="text-xs text-[var(--text-muted)] block mb-1.5 font-medium">
                  Parol
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-password"
                    type="password"
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Parolingizni kiriting"
                    className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)]"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full min-h-[46px] py-3 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold text-sm hover:opacity-92 transition-opacity disabled:opacity-50 tactile-press flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" />
                <span>{authSubmitting ? 'Tekshirilmoqda...' : 'Tizimga kirish'}</span>
              </button>
            </form>
          )
        )}

        {/* TAB B: GOOGLE PERMANENT OWNER SIGN-IN / BOOTSTRAP */}
        {loginMode === 'google' && (
          !firebaseReady ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] space-y-2.5 text-xs">
                <div className="flex items-center gap-2 font-bold text-[var(--state-warning)]">
                  <Cloud className="w-4 h-4 shrink-0" />
                  <span>Firebase Web App konfiguratsiyasi hali aniqlanmadi</span>
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  {authStatus?.discoveryMessage ||
                    activeConfigError ||
                    "Server Cloud Run ADC orqali Firebase Web App konfiguratsiyasini avtomatik aniqlashga urindi, ammo ruxsat yoki loyiha ID hali biriktirilmagan."}
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  setAuthError(null);
                  await syncServerFirebaseConfig();
                  await refreshAuthStatus();
                }}
                className="w-full min-h-[44px] py-2.5 rounded-xl surface-card border border-[var(--border-default)] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] flex items-center justify-center gap-2"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Konfiguratsiyani qayta tekshirish</span>
              </button>
            </div>
          ) : isGoogleBootstrap ? (
            <form onSubmit={handleOwnerBootstrap} className="space-y-4">
              <div className="p-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)] space-y-1.5">
                <p className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[var(--text-accent)]" />
                  <span>Bir martalik Google Egasi tasdiqlash (Owner Bootstrap)</span>
                </p>
                <p className="leading-relaxed">
                  {authStatus?.bootstrapMethod === 'owner_email'
                    ? "Belgilangan Google hisobingiz bilan kiring — ushbu hisob yagona doimiy administrator sifatida qulflanadi."
                    : "Cloud Run server loglarida ko'rsatilgan bir martalik kodni kiriting va Google hisobingiz bilan tasdiqlang."}
                </p>
              </div>

              {authStatus?.bootstrapMethod === 'bootstrap_code' && (
                <div>
                  <label htmlFor="admin-bootstrap-code" className="text-xs text-[var(--text-muted)] block mb-1.5 font-medium">
                    Bir martalik server tasdiqlash kodi (Cloud Run Logs)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="admin-bootstrap-code"
                      type="text"
                      autoComplete="off"
                      value={bootstrapCode}
                      onChange={(e) => setBootstrapCode(e.target.value)}
                      placeholder="XXXXXX-XXXXXX-XXXXXX-XXXXXX"
                      className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-sm font-mono uppercase text-[var(--text-primary)] focus:border-[var(--border-strong)]"
                      required
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full min-h-[46px] py-3 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold text-sm hover:opacity-92 transition-opacity disabled:opacity-50 tactile-press flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {authSubmitting
                    ? 'Google shaxsi tasdiqlanmoqda...'
                    : 'Google hisobi bilan Bosh Administratorni tasdiqlash'}
                </span>
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)] leading-relaxed">
                Boshqaruv markaziga biriktirilgan yagona doimiy Google egasi hisobi orqali kirish.
              </div>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={authSubmitting}
                className="w-full min-h-[46px] py-3 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold text-sm hover:opacity-92 transition-opacity disabled:opacity-50 tactile-press flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{authSubmitting ? 'Google hisobi tekshirilmoqda...' : 'Google hisobi bilan kirish'}</span>
              </button>
            </div>
          )
        )}

        {/* TAB C: VERIFIED GOOGLE OWNER PASSWORD RECOVERY */}
        {loginMode === 'recover' && (
          <form onSubmit={handleRecoverPassword} className="space-y-4">
            <div className="p-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)] leading-relaxed">
              Parolni tiklash faqat tizimga biriktirilgan <strong>tasdiqlangan Google bosh egasi</strong> shaxsi orqali ruxsat etiladi. Barcha eski sessiyalar avtomatik bekor qilinadi.
            </div>

            <div>
              <label htmlFor="recover-admin-user" className="text-xs text-[var(--text-muted)] block mb-1.5 font-medium">
                Administrator logini
              </label>
              <input
                id="recover-admin-user"
                type="text"
                value={recoverUsername}
                onChange={(e) => setRecoverUsername(e.target.value)}
                placeholder="menageradmin"
                className="w-full min-h-[44px] px-3.5 py-2.5 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label htmlFor="recover-new-pass" className="text-xs text-[var(--text-muted)] block mb-1.5 font-medium">
                Yangi kuchli parol (kamida 10 belgi, katta/kichik harf va raqam)
              </label>
              <input
                id="recover-new-pass"
                type="password"
                autoComplete="new-password"
                value={recoverNewPassword}
                onChange={(e) => setRecoverNewPassword(e.target.value)}
                placeholder="Yangi kuchli parol"
                className="w-full min-h-[44px] px-3.5 py-2.5 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-primary)]"
                required
              />
            </div>

            <div>
              <label htmlFor="recover-confirm-pass" className="text-xs text-[var(--text-muted)] block mb-1.5 font-medium">
                Yangi parolni tasdiqlang
              </label>
              <input
                id="recover-confirm-pass"
                type="password"
                autoComplete="new-password"
                value={recoverConfirmPassword}
                onChange={(e) => setRecoverConfirmPassword(e.target.value)}
                placeholder="Yangi parolni qayta kiriting"
                className="w-full min-h-[44px] px-3.5 py-2.5 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-primary)]"
                required
              />
            </div>

            <button
              type="submit"
              disabled={authSubmitting || !firebaseReady}
              className="w-full min-h-[46px] py-3 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold text-sm hover:opacity-92 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              <span>{authSubmitting ? 'Tasdiqlanmoqda...' : 'Google Egasi orqali parolni tiklash'}</span>
            </button>
          </form>
        )}
      </div>
    );
  }

  // ==========================================
  // VIEW: MANDATORY FIRST-LOGIN PASSWORD ROTATION GATE
  // ==========================================
  if (adminIdentity.passwordChangeRequired) {
    return (
      <div className="max-w-lg mx-auto my-10 p-6 sm:p-8 rounded-3xl surface-elevated text-[var(--text-primary)] space-y-6">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--state-warning-bg)] border border-[var(--state-warning)]/40 flex items-center justify-center">
            <KeyRound className="w-7 h-7 text-[var(--state-warning)]" />
          </div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">
            Majburiy Parolni Almashtirish
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Xavfsizlik qoidasiga ko&apos;ra, dastlabki parolni kuchli shaxsiy parolga almashtirmasdan boshqaruv paneli ochilmaydi.
          </p>
        </div>

        {passwordChangeError && (
          <div className="p-3.5 rounded-xl bg-[var(--state-danger-bg)] border border-[var(--state-danger)]/40 text-[var(--state-danger)] text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{passwordChangeError}</span>
          </div>
        )}

        <form onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <label htmlFor="rot-current" className="text-xs text-[var(--text-muted)] block mb-1.5 font-medium">
              Joriy (dastlabki) parol
            </label>
            <input
              id="rot-current"
              type="password"
              autoComplete="current-password"
              value={currentPasswordInput}
              onChange={(e) => setCurrentPasswordInput(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2.5 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-primary)]"
              required
            />
          </div>

          <div>
            <label htmlFor="rot-new" className="text-xs text-[var(--text-muted)] block mb-1.5 font-medium">
              Yangi kuchli parol (kamida 10 belgi, katta/kichik harf va raqam)
            </label>
            <input
              id="rot-new"
              type="password"
              autoComplete="new-password"
              value={newPasswordInput}
              onChange={(e) => setNewPasswordInput(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2.5 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-primary)]"
              required
            />
          </div>

          <div>
            <label htmlFor="rot-confirm" className="text-xs text-[var(--text-muted)] block mb-1.5 font-medium">
              Yangi parolni tasdiqlang
            </label>
            <input
              id="rot-confirm"
              type="password"
              autoComplete="new-password"
              value={confirmNewPasswordInput}
              onChange={(e) => setConfirmNewPasswordInput(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2.5 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-sm text-[var(--text-primary)]"
              required
            />
          </div>

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="submit"
              disabled={passwordChangeSubmitting}
              className="flex-1 min-h-[46px] py-3 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold text-sm hover:opacity-92 disabled:opacity-50"
            >
              {passwordChangeSubmitting ? 'Yangilanmoqda...' : 'Parolni saqlash va davom etish'}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[46px] px-4 rounded-xl bg-[var(--state-danger-bg)] text-[var(--state-danger)] border border-[var(--state-danger)]/30 text-xs font-semibold"
            >
              Chiqish
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ==========================================
  // VIEW: VERIFIED ADMIN DASHBOARD
  // ==========================================

  const diagnosticsLoaded = Boolean(serverDiagnostics || clientFirestoreStatus);
  const isServerFirestoreReady = Boolean(
    serverDiagnostics?.services.firestoreRead?.ok && serverDiagnostics?.services.firestoreWrite?.ok
  );
  const isClientFirestoreReady = Boolean(clientFirestoreStatus?.connected);
  const isFirestoreConnected = isServerFirestoreReady || isClientFirestoreReady;
  const firestoreBlocked = diagnosticsLoaded && !isFirestoreConnected;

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
              <span>
                Tasdiqlangan bosh administrator: {adminIdentity.displayName} ({adminIdentity.email})
              </span>
            </p>
            <h1 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
              ODILJON QORI — Boshqaruv Markazi
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              Cloud Run ADC, Google Identity va Firestore bilan haqiqiy sinxronlashgan boshqaruv
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          {confirmRevokeAll ? (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--state-danger-bg)] border border-[var(--state-danger)]/40 text-xs">
              <span className="text-[var(--state-danger)] font-medium">Barcha qurilmalardan chiqilsinmi?</span>
              <button
                type="button"
                onClick={handleRevokeAllSessions}
                className="px-2.5 py-1 rounded-lg bg-[var(--state-danger)] text-white font-semibold"
              >
                Tasdiqlash
              </button>
              <button
                type="button"
                onClick={() => setConfirmRevokeAll(false)}
                className="px-2 py-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Bekor
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmRevokeAll(true)}
              className="min-h-[40px] px-3.5 rounded-xl surface-card border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Barcha sessiyalarni bekor qilish</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSignOut}
            className="min-h-[40px] px-4 rounded-xl bg-[var(--state-danger-bg)] text-[var(--state-danger)] border border-[var(--state-danger)]/30 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Chiqish</span>
          </button>
        </div>
      </div>

      {/* UNMISTAKABLE FIRESTORE DISCONNECTED BANNER (NEVER CLAIM SAVED TO LOCALSTORAGE) */}
      {firestoreBlocked && (
        <div className="p-4 rounded-2xl bg-[var(--state-danger-bg)] border-2 border-[var(--state-danger)]/60 text-[var(--state-danger)] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-sm">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>FIRESTORE ULANMAGAN — MA&apos;LUMOT SAQLASH BLOKLANDI</span>
            </div>
            <button
              type="button"
              onClick={handleRefreshDiagnostics}
              disabled={isRunningDiagnostics}
              className="px-3 py-1.5 rounded-xl bg-[var(--state-danger)] text-white text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRunningDiagnostics ? 'animate-spin' : ''}`} />
              <span>Ulanishni qayta tekshirish</span>
            </button>
          </div>
          <p className="text-xs leading-relaxed">
            {serverDiagnostics?.services.firestoreWrite?.detail ||
              serverDiagnostics?.services.firestoreRead?.detail ||
              clientFirestoreStatus?.message ||
              "Firebase Firestore ma'lumotlar bazasiga yozish tasdiqlanmadi."}
          </p>
          <p className="text-[11px] font-semibold">
            Muhim: brauzer <span className="font-mono">localStorage</span> hech qachon doimiy ma&apos;lumotlar bazasi hisoblanmaydi. Firestore API va IAM (<span className="font-mono">roles/datastore.user</span>) faollashmaguncha sura/oyat saqlash tugmalari bloklangan.
          </p>
        </div>
      )}

      {/* UNSAVED PENDING FIRESTORE WRITES RETRY QUEUE */}
      {pendingWrites.length > 0 && (
        <div className="p-4 rounded-2xl bg-[var(--state-warning-bg)] border border-[var(--state-warning)]/40 text-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-[var(--state-warning)]">
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>
                Firestore&apos;ga yozilmagan {pendingWrites.length} ta kutilayotgan o&apos;zgarish mavjud (SAQLANMAGAN)
              </span>
            </div>
            <button
              type="button"
              onClick={handleRetryPendingWrites}
              disabled={isRetryingPending || firestoreBlocked}
              className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold text-xs disabled:opacity-50"
            >
              {isRetryingPending ? 'Qayta urinilmoqda...' : 'Barchasini qayta urinish (Retry)'}
            </button>
          </div>
          <div className="space-y-1.5">
            {pendingWrites.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--text-primary)] truncate">{item.label}</p>
                  <p className="text-[11px] text-[var(--state-danger)] truncate">{item.error}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingWrites(discardPendingWrite(item.key))}
                  className="text-[11px] text-[var(--text-muted)] hover:text-[var(--state-danger)] shrink-0 px-2 py-1"
                >
                  Olib tashlash
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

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
          { id: 'cms_manage', label: 'Ekotizim CMS va Statistika', icon: ShieldCheck },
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
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 surface-card p-3.5 rounded-2xl">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: 'Barchasi', count: surahs.length },
                { id: 'has_audio', label: 'Audio bor', count: totalWithAudio },
                { id: 'missing_audio', label: 'Kutilmoqda', count: 114 - totalWithAudio },
                { id: 'published', label: 'Nashr qilingan', count: surahs.filter((s) => s.isPublished).length },
                { id: 'unpublished', label: 'Qoralama', count: surahs.filter((s) => !s.isPublished).length },
              ].map((f) => {
                const isSelected = statusFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold'
                        : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)]'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span className="text-[11px] font-mono opacity-80">({f.count})</span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full md:max-w-xs">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Sura nomi yoki raqami..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left: 114 Surahs List */}
            <div className="lg:col-span-2 surface-card rounded-2xl overflow-hidden divide-y divide-[var(--border-subtle)] max-h-[620px] overflow-y-auto">
              <div className="p-3 bg-[var(--bg-surface-muted)] sticky top-0 z-10 border-b border-[var(--border-subtle)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>Suralar ro&apos;yxati ({filteredSurahs.length} ta ko&apos;rsatilmoqda)</span>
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
                    className={`p-3.5 hover:bg-[var(--bg-surface-hover)] cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                      isSelected ? 'bg-[var(--accent-primary-soft)] ring-1 ring-inset ring-[var(--accent-primary)]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-[var(--bg-surface-muted)] text-[var(--text-accent)] text-xs font-mono font-bold flex items-center justify-center border border-[var(--border-subtle)] flex-shrink-0">
                        {surah.number}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                            {surah.nameUzbek}
                          </h4>
                          <span className="font-arabic text-xs text-[var(--text-accent)] shrink-0">
                            {surah.nameArabic}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)] mt-0.5">
                          <span>{surah.revelationType === 'Makkah' ? 'Makkiy' : 'Madaniy'}</span>
                          <span>·</span>
                          <span>{surah.ayahCount} oyat</span>
                          {surah.audioDurationSeconds ? (
                            <>
                              <span>·</span>
                              <span className="text-[var(--state-success)] font-mono">
                                {formatDuration(surah.audioDurationSeconds)}
                              </span>
                            </>
                          ) : null}
                          {surah.audioFileSizeBytes ? (
                            <>
                              <span>·</span>
                              <span className="font-mono">
                                {formatBytes(surah.audioFileSizeBytes)}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0 text-[11px] font-semibold">
                      {surah.audioUrl ? (
                        <span className="text-[var(--state-success)] flex items-center gap-1">
                          <Music className="w-3 h-3" />
                          <span>{surah.audioStatus === 'verified' ? 'Tasdiqlangan' : 'Audio bor'}</span>
                        </span>
                      ) : (
                        <span className="text-[var(--state-warning)]">Kutilmoqda</span>
                      )}

                      <span
                        className={
                          surah.isPublished ? 'text-[var(--text-accent)]' : 'text-[var(--text-muted)]'
                        }
                      >
                        {surah.isPublished ? 'Nashr' : 'Qoralama'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Right: Surah & Audio Editor */}
            <div className="surface-card rounded-2xl p-5 space-y-4">
              {selectedSurah ? (
                <>
                  <div className="border-b border-[var(--border-subtle)] pb-3 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[var(--text-accent)] font-bold">
                        Surani boshqarish
                      </span>
                      <h3 className="text-base font-bold text-[var(--text-primary)]">
                        {selectedSurah.number}. {selectedSurah.nameUzbek}
                      </h3>
                    </div>
                    <span className="font-arabic text-2xl text-[var(--text-accent)]">
                      {selectedSurah.nameArabic}
                    </span>
                  </div>

                  {/* IN-LINE AUDIO PREVIEW IF ATTACHED */}
                  {selectedSurah.audioUrl && (
                    <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--state-success)]/35 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--state-success)] flex items-center gap-1.5">
                          <Music className="w-4 h-4" />
                          <span>Odiljon Qori Qiroati</span>
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)] font-mono">
                          {formatDuration(selectedSurah.audioDurationSeconds)} · {formatBytes(selectedSurah.audioFileSizeBytes)}
                        </span>
                      </div>

                      <audio
                        controls
                        src={selectedSurah.audioUrl}
                        className="w-full h-9"
                      />

                      <div className="flex items-center justify-between pt-1.5 border-t border-[var(--border-subtle)]">
                        <span
                          className="text-[11px] text-[var(--text-muted)] truncate max-w-[180px]"
                          title={selectedSurah.audioStoragePath || selectedSurah.audioUrl}
                        >
                          {selectedSurah.audioStoragePath || 'Firebase Storage'}
                        </span>

                        {confirmRemoveAudio ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={handleRemoveAudio}
                              className="text-xs px-2.5 py-1 rounded-lg bg-[var(--state-danger)] text-white font-semibold"
                            >
                              O&apos;chirish
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveAudio(false)}
                              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                              Bekor
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveAudio(true)}
                            className="text-xs text-[var(--state-danger)] flex items-center gap-1 hover:underline"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Audioni olib tashlash</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Audio Upload Box (Firebase Storage) */}
                  <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[var(--text-accent)] flex items-center gap-1.5">
                        <FileAudio className="w-4 h-4" />
                        <span>{selectedSurah.audioUrl ? "Audioni almashtirish" : "Firebase Storage'ga Audio Yuklash"}</span>
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${
                          selectedSurah.audioUrl ? 'text-[var(--state-success)]' : 'text-[var(--state-warning)]'
                        }`}
                      >
                        {selectedSurah.audioUrl ? "Bog'langan" : 'Yuklanmagan'}
                      </span>
                    </div>

                    <p className="text-[11px] text-[var(--text-muted)]">
                      Qurilmadan Odiljon Qorining MP3/M4A audio faylini tanlang (yuklashdan oldin dekodlash tekshiriladi):
                    </p>

                    <input
                      type="file"
                      accept="audio/*,.mp3,.m4a,.wav"
                      onChange={(e) => setAudioFileToUpload(e.target.files?.[0] || null)}
                      className="w-full text-xs text-[var(--text-secondary)] file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[var(--accent-primary-soft)] file:text-[var(--text-accent)] cursor-pointer"
                    />

                    {audioFileToUpload && (
                      <button
                        type="button"
                        onClick={handleAudioUpload}
                        disabled={isUploading}
                        className="w-full py-2.5 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-xs font-bold flex items-center justify-center gap-1.5 hover:opacity-92 disabled:opacity-50"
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
                        <div className="flex justify-between text-[11px] text-[var(--text-accent)]">
                          <span>Progress</span>
                          <span>{uploadProgress}%</span>
                        </div>
                        <div className="w-full bg-[var(--bg-surface)] h-2 rounded-full overflow-hidden border border-[var(--border-subtle)]">
                          <div
                            className="bg-[var(--accent-primary)] h-full transition-all duration-200"
                            style={{ width: `${uploadProgress}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {uploadError && (
                      <p className="text-[11px] text-[var(--state-danger)] bg-[var(--state-danger-bg)] p-2.5 rounded-lg border border-[var(--state-danger)]/30">
                        {uploadError}
                      </p>
                    )}
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="text-[var(--text-muted)] block mb-1">O&apos;zbekcha nomi:</label>
                      <input
                        type="text"
                        value={selectedSurah.nameUzbek}
                        onChange={(e) =>
                          setSelectedSurah({ ...selectedSurah, nameUzbek: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                      />
                    </div>

                    <div>
                      <label className="text-[var(--text-muted)] block mb-1">Arabcha nomi:</label>
                      <input
                        type="text"
                        value={selectedSurah.nameArabic}
                        onChange={(e) =>
                          setSelectedSurah({ ...selectedSurah, nameArabic: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-xs text-[var(--text-primary)] font-arabic focus:outline-none focus:border-[var(--accent-primary)] dir-rtl"
                      />
                    </div>

                    <div>
                      <label className="text-[var(--text-muted)] block mb-1">Audio URL (Firebase Storage):</label>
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
                        className="w-full px-3 py-2 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                      />
                    </div>

                    <div>
                      <label className="text-[var(--text-muted)] block mb-1">Audio holati:</label>
                      <select
                        value={selectedSurah.audioStatus}
                        onChange={(e) =>
                          setSelectedSurah({ ...selectedSurah, audioStatus: e.target.value as any })
                        }
                        className="w-full px-3 py-2 bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)] cursor-pointer"
                      >
                        <option value="missing">Audio kutilmoqda (missing)</option>
                        <option value="uploaded_unverified">Yuklangan, tekshirilmoqda (uploaded_unverified)</option>
                        <option value="verified">Tasdiqlangan (verified)</option>
                      </select>
                    </div>

                    <div className="pt-1">
                      <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] cursor-pointer hover:border-[var(--border-strong)] transition-colors">
                        <div>
                          <span className="font-bold text-[var(--text-primary)] block">Omma uchun nashr etish</span>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            Foydalanuvchilar ilovada ushbu surani ko&apos;ra oladi
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={selectedSurah.isPublished}
                          onChange={(e) =>
                            setSelectedSurah({ ...selectedSurah, isPublished: e.target.checked })
                          }
                          className="w-5 h-5 rounded accent-[var(--accent-primary)]"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveSurah}
                      disabled={firestoreBlocked}
                      title={firestoreBlocked ? "Firestore ulanmaguncha saqlash bloklangan" : undefined}
                      className="flex-1 min-h-[40px] py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold text-xs flex items-center justify-center gap-1.5 hover:opacity-92 transition-opacity disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <Save className="w-4 h-4" />
                      <span>{firestoreBlocked ? 'Firestore ulanmagan' : "Firestore'ga saqlash"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSyncSurahNumber(selectedSurah.number);
                        setActiveTab('sync_studio');
                      }}
                      className="min-h-[40px] py-2 px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)] font-bold text-xs flex items-center gap-1.5 hover:border-[var(--accent-primary)] transition-colors"
                    >
                      <Sliders className="w-4 h-4" />
                      <span>Sinxronlash</span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="py-20 text-center text-[var(--text-muted)] text-xs">
                  Tahrirlash va audio yuklash uchun chap tarafdagi ro&apos;yxatdan surani tanlang.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: AYAH AUDIO TIMESTAMP SYNCHRONIZER & TRANSLATION EDITOR */}
      {activeTab === 'sync_studio' && (
        <div className="space-y-4">
          <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[var(--text-muted)]">Sura:</span>
                <select
                  value={syncSurahNumber}
                  onChange={(e) => setSyncSurahNumber(Number(e.target.value))}
                  className="bg-[var(--bg-surface-muted)] border border-[var(--border-default)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] font-bold focus:outline-none cursor-pointer"
                >
                  {surahs.map((s) => (
                    <option key={s.number} value={s.number}>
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
                    className="h-9 max-w-xs"
                  />
                  <span className="text-xs font-mono text-[var(--text-accent)] font-semibold">
                    {studioAudioCurrentTime.toFixed(2)}s ({Math.round(studioAudioCurrentTime * 1000)}ms)
                  </span>
                </div>
              ) : (
                <div className="text-xs text-[var(--state-warning)] bg-[var(--state-warning-bg)] px-3 py-2 rounded-xl border border-[var(--state-warning)]/25">
                  Audio fayl yuklanmagan — matn va tarjimani tahrirlashingiz mumkin, sinxronlash uchun 1-tabda MP3 yuklang.
                </div>
              )}
            </div>

            {/* Ayahs List (Timestamps + Inline Uzbek Translation Editor) */}
            <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
              <div className="text-xs text-[var(--text-muted)] flex items-center justify-between pb-1">
                <span>Har bir oyatning aniq boshlanish/tugash vaqtini belgilang va o&apos;zbekcha tarjimasini tahrirlang:</span>
                <span className="font-mono">Jami: {syncAyahs.length} oyat</span>
              </div>

              {syncAyahs.map((ayah, idx) => (
                <div
                  key={ayah.id}
                  className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] space-y-2.5 text-xs"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-[var(--accent-primary-soft)] text-[var(--text-accent)] flex items-center justify-center font-bold text-xs flex-shrink-0">
                        {ayah.ayahNumber}
                      </span>
                      <p className="font-arabic text-base text-[var(--text-primary)] dir-rtl truncate max-w-xl">
                        {ayah.textArabic}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <div className="flex items-center gap-1 bg-[var(--bg-surface)] px-2 py-1 rounded-lg border border-[var(--border-subtle)]">
                        <span className="text-[11px] text-[var(--text-muted)]">Bosh:</span>
                        <input
                          type="number"
                          value={ayah.startMs ?? ''}
                          onChange={(e) => {
                            const updated = [...syncAyahs];
                            updated[idx] = {
                              ...updated[idx],
                              startMs: e.target.value ? Number(e.target.value) : null,
                            };
                            setSyncAyahs(updated);
                          }}
                          className="w-16 bg-transparent text-center font-mono text-xs text-[var(--text-accent)] border-b border-[var(--border-default)] focus:outline-none"
                          placeholder="0"
                        />
                        <span className="text-[10px] text-[var(--text-muted)]">ms</span>
                        <button
                          type="button"
                          onClick={() => markAyahTime(idx, 'start')}
                          className="px-2 py-0.5 rounded bg-[var(--accent-primary-soft)] text-[var(--text-accent)] text-[11px] font-semibold hover:bg-[var(--accent-primary)] hover:text-[var(--text-on-accent)]"
                        >
                          Hozirgi
                        </button>
                      </div>

                      <div className="flex items-center gap-1 bg-[var(--bg-surface)] px-2 py-1 rounded-lg border border-[var(--border-subtle)]">
                        <span className="text-[11px] text-[var(--text-muted)]">Tug:</span>
                        <input
                          type="number"
                          value={ayah.endMs ?? ''}
                          onChange={(e) => {
                            const updated = [...syncAyahs];
                            updated[idx] = {
                              ...updated[idx],
                              endMs: e.target.value ? Number(e.target.value) : null,
                            };
                            setSyncAyahs(updated);
                          }}
                          className="w-16 bg-transparent text-center font-mono text-xs text-[var(--text-accent)] border-b border-[var(--border-default)] focus:outline-none"
                          placeholder="0"
                        />
                        <span className="text-[10px] text-[var(--text-muted)]">ms</span>
                        <button
                          type="button"
                          onClick={() => markAyahTime(idx, 'end')}
                          className="px-2 py-0.5 rounded bg-[var(--accent-primary-soft)] text-[var(--text-accent)] text-[11px] font-semibold hover:bg-[var(--accent-primary)] hover:text-[var(--text-on-accent)]"
                        >
                          Hozirgi
                        </button>
                      </div>

                      {ayah.startMs !== null && studioAudioRef.current && (
                        <button
                          type="button"
                          onClick={() => {
                            if (studioAudioRef.current && ayah.startMs !== null) {
                              studioAudioRef.current.currentTime = ayah.startMs / 1000;
                              studioAudioRef.current.play();
                            }
                          }}
                          className="p-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--accent-primary)] text-[var(--text-secondary)] hover:text-[var(--text-on-accent)] border border-[var(--border-subtle)]"
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline Uzbek Translation & Note Editor */}
                  <input
                    type="text"
                    value={ayah.textUzbek}
                    onChange={(e) => {
                      const updated = [...syncAyahs];
                      updated[idx] = { ...updated[idx], textUzbek: e.target.value };
                      setSyncAyahs(updated);
                    }}
                    placeholder="O'zbekcha ma'nolar tarjimasi..."
                    className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] focus:text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
              <span className="text-xs text-[var(--text-muted)]">
                Tasdiqlangan vaqtlar va tarjima tahrirlari Firestore subcollection&apos;ga yoziladi.
              </span>

              <button
                type="button"
                onClick={handleSaveAyahTimestamps}
                disabled={firestoreBlocked}
                title={firestoreBlocked ? "Firestore ulanmaguncha saqlash bloklangan" : undefined}
                className="min-h-[40px] px-5 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold text-xs flex items-center gap-2 hover:opacity-92 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Save className="w-4 h-4" />
                <span>{firestoreBlocked ? 'Firestore ulanmagan' : "Firestore'ga saqlash"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: 12-POINT LIVE FIREBASE DIAGNOSTICS, PASSWORD SECURITY & SERVER BACKUP/SNAPSHOT RESTORE */}
      {activeTab === 'firebase_backup' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          
          <div className="lg:col-span-3 surface-card rounded-2xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3.5">
              <div className="flex items-center gap-2.5">
                <Server className="w-5 h-5 text-[var(--text-accent)]" />
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    12-Bandlik Jonli Firebase &amp; Cloud Run Diagnostikasi
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Haqiqiy Firestore o&apos;qish/yozish sinovlari, ADC, IAM va zaxira holati
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleRefreshDiagnostics}
                disabled={isRunningDiagnostics}
                className="min-h-[36px] px-3.5 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-xs font-bold flex items-center gap-1.5 hover:opacity-92 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRunningDiagnostics ? 'animate-spin' : ''}`} />
                <span>{isRunningDiagnostics ? 'Tekshirilmoqda...' : 'Qayta tekshirish'}</span>
              </button>
            </div>

            {/* 12-Point Real Infrastructure Diagnostic Matrix */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {/* 1. Project ID */}
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] space-y-1">
                <span className="text-[11px] text-[var(--text-muted)] block">1. Firebase Project ID</span>
                <p className="font-mono font-bold text-[var(--text-primary)]">
                  {serverDiagnostics?.project.projectId || clientFirestoreStatus?.projectId || 'Aniqlanmagan'}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Database: <span className="font-mono">{serverDiagnostics?.project.firestoreDatabaseId || '(default)'}</span>
                </p>
              </div>

              {/* 2. Web App Config */}
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[var(--text-muted)]">2. Web App Konfiguratsiyasi</span>
                  <span className={`text-[11px] font-bold ${serverDiagnostics?.project.webAppConfigured ? 'text-[var(--state-success)]' : 'text-[var(--state-danger)]'}`}>
                    {serverDiagnostics?.project.webAppConfigured ? 'Faol' : 'Aniqlanmadi'}
                  </span>
                </div>
                <p className="font-bold text-[var(--text-accent)]">
                  {CONFIG_SOURCE_LABELS[serverDiagnostics?.project.configSource || activeConfigSource]}
                </p>
              </div>

              {/* 3. Admin SDK */}
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[var(--text-muted)]">3. Firebase Admin SDK</span>
                  <span className={`text-[11px] font-bold ${serverDiagnostics?.services.firebaseAdminSdk.ok ? 'text-[var(--state-success)]' : 'text-[var(--state-danger)]'}`}>
                    {serverDiagnostics?.services.firebaseAdminSdk.ok ? 'Tayyor' : 'Ulanmagan'}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-primary)] leading-relaxed break-words">
                  {serverDiagnostics?.services.firebaseAdminSdk.detail || 'Tekshirilmoqda...'}
                </p>
              </div>

              {/* 8. Cloud Run ADC */}
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[var(--text-muted)]">8. Cloud Run ADC</span>
                  <span className={`text-[11px] font-bold ${serverDiagnostics?.runtime.adcAvailable ? 'text-[var(--state-success)]' : 'text-[var(--state-warning)]'}`}>
                    {serverDiagnostics?.runtime.adcAvailable ? 'Faol' : 'Fallback'}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-primary)] leading-relaxed break-words">
                  {serverDiagnostics?.runtime.adcDetail || 'Tekshirilmoqda...'}
                </p>
              </div>

              {/* 9. Runtime Service Account Status */}
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] space-y-1">
                <span className="text-[11px] text-[var(--text-muted)] block">9. Runtime Service Account Holati</span>
                <p className="text-[11px] text-[var(--text-primary)] leading-relaxed break-words">
                  {serverDiagnostics?.runtime.serviceAccountStatus || 'Tekshirilmoqda...'}
                </p>
              </div>

              {/* 10. Persistence Backend */}
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[var(--text-muted)]">10. Persistence Backend</span>
                  <span className={`text-[11px] font-bold ${serverDiagnostics?.sessionPersistence.restartSafe ? 'text-[var(--state-success)]' : 'text-[var(--state-danger)]'}`}>
                    {serverDiagnostics?.sessionPersistence.mode || 'Tekshirilmoqda'}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-primary)] leading-relaxed break-words">
                  {serverDiagnostics?.sessionPersistence.detail || 'Tekshirilmoqda...'}
                </p>
              </div>

              {/* 11. Last Backup */}
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[var(--text-muted)]">11. Oxirgi Server Zaxirasi (Last Backup)</span>
                  <span className="text-[11px] font-mono text-[var(--text-accent)]">
                    {serverDiagnostics?.backupStatus?.lastBackupAt
                      ? new Date(serverDiagnostics.backupStatus.lastBackupAt).toLocaleString()
                      : 'Hali olinmagan'}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {serverDiagnostics?.backupStatus?.lastBackupAt
                    ? `Mas'ul: ${serverDiagnostics.backupStatus.lastBackupBy || 'admin'} · Audio ogohlantirishlar: ${serverDiagnostics.backupStatus.audioIntegrityWarnings}`
                    : "O'ng paneldagi zaxira tugmasi orqali birinchi to'liq server nusxasini oling."}
                </p>
              </div>
            </div>

            {/* Live Service Connectivity Probes (Items 4, 5, 6, 7) */}
            <div className="space-y-2 text-xs">
              <h4 className="text-xs font-bold text-[var(--text-primary)]">
                Haqiqiy Jonli Xizmat Tekshiruvlari (4–7)
              </h4>
              {[
                {
                  name: '4. Firestore Read Test (system/healthcheck)',
                  ok: Boolean(serverDiagnostics?.services.firestoreRead?.ok),
                  detail:
                    serverDiagnostics?.services.firestoreRead
                      ? `${serverDiagnostics.services.firestoreRead.detail}${
                          serverDiagnostics.services.firestoreRead.latencyMs != null
                            ? ` (${serverDiagnostics.services.firestoreRead.latencyMs}ms)`
                            : ''
                        }`
                      : 'Tekshirilmoqda...',
                },
                {
                  name: '5. Firestore Write -> Read-Back -> Delete Test',
                  ok: Boolean(serverDiagnostics?.services.firestoreWrite?.ok),
                  detail:
                    serverDiagnostics?.services.firestoreWrite
                      ? `${serverDiagnostics.services.firestoreWrite.detail}${
                          serverDiagnostics.services.firestoreWrite.latencyMs != null
                            ? ` (${serverDiagnostics.services.firestoreWrite.latencyMs}ms)`
                            : ''
                        }`
                      : 'Tekshirilmoqda...',
                },
                {
                  name: '6. Firebase Authentication',
                  ok: Boolean(serverDiagnostics?.services.firebaseAuth.ok),
                  detail:
                    serverDiagnostics?.services.firebaseAuth.detail ||
                    'Firebase Auth holati tekshirilmoqda...',
                },
                {
                  name: '7. Firebase Storage',
                  ok: Boolean(
                    serverDiagnostics?.services.storage.ok && clientStorageStatus?.connected
                  ),
                  detail:
                    clientStorageStatus?.message ||
                    serverDiagnostics?.services.storage.detail ||
                    'Storage bucket tekshirilmoqda...',
                },
              ].map((svc) => (
                <div
                  key={svc.name}
                  className="p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] flex items-start gap-2.5"
                >
                  {svc.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-[var(--state-success)] mt-0.5 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-[var(--state-danger)] mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <span className="font-semibold text-[var(--text-primary)] block">{svc.name}</span>
                    <span className="text-[11px] text-[var(--text-muted)] leading-relaxed break-words">
                      {svc.detail}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* 12. Last Persistence Errors */}
            <div className="space-y-2 text-xs">
              <h4 className="text-xs font-bold text-[var(--text-primary)]">
                12. Oxirgi Saqlash Xatoliklari (Persistence Errors)
              </h4>
              {serverDiagnostics?.recentPersistenceErrors && serverDiagnostics.recentPersistenceErrors.length > 0 ? (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {serverDiagnostics.recentPersistenceErrors.map((errItem, idx) => (
                    <div
                      key={`${errItem.timestamp}-${idx}`}
                      className="p-2.5 rounded-xl bg-[var(--state-danger-bg)] border border-[var(--state-danger)]/30 text-[11px] text-[var(--state-danger)]"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span>{errItem.operation.toUpperCase()} · {errItem.path}</span>
                        <span>{new Date(errItem.timestamp).toLocaleTimeString()}</span>
                      </div>
                      <p className="mt-0.5 break-words">{errItem.message}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  Server saqlash xatoliklari qayd etilmagan. Oxirgi muvaffaqiyatli tekshiruv:{' '}
                  <span className="font-mono">
                    {serverDiagnostics?.lastSuccessfulCheckAt || lastDiagnosticRunAt
                      ? new Date(
                          serverDiagnostics?.lastSuccessfulCheckAt || lastDiagnosticRunAt || ''
                        ).toLocaleTimeString()
                      : 'Hali tasdiqlanmagan'}
                  </span>
                </p>
              )}
            </div>

            {/* IAM Permission Diagnostics */}
            {serverDiagnostics && serverDiagnostics.iamPermissions.length > 0 && (
              <div className="space-y-2 text-xs">
                <h4 className="text-xs font-bold text-[var(--text-primary)]">
                  IAM Ruxsatlar Diagnostikasi (Minimal Zarur Rollar)
                </h4>
                <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] overflow-hidden">
                  {serverDiagnostics.iamPermissions.map((perm) => (
                    <div key={perm.capability} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {perm.capability}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--text-accent)]">
                            {perm.role}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                          {perm.detail}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          perm.status === 'ok'
                            ? 'text-[var(--state-success)]'
                            : perm.status === 'missing_permission'
                            ? 'text-[var(--state-danger)]'
                            : 'text-[var(--state-warning)]'
                        }`}
                      >
                        {perm.status === 'ok'
                          ? 'Tasdiqlangan'
                          : perm.status === 'missing_permission'
                          ? 'Ruxsat yetishmayapti'
                          : perm.status === 'unconfigured'
                          ? 'Kutilmoqda'
                          : 'Xatolik'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: SERVER BACKUP, AUDIO INTEGRITY, SNAPSHOT RESTORE & PASSWORD UPDATE */}
          <div className="lg:col-span-2 space-y-6">
            <div className="surface-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
                <Download className="w-5 h-5 text-[var(--text-accent)]" />
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Server Zaxirasi va Snapshot Tiklash
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Tiklashdan oldin majburiy avtomatik pre-restore snapshot olinadi
                  </p>
                </div>
              </div>

              <div className="space-y-4 text-xs">
                <p className="text-[var(--text-muted)] leading-relaxed">
                  Barcha suralar, oyat subkolleksiyalari, qorilar, namoz vaqti tahrirlari, ta&apos;lim darslari va audio havolalari sinxron tekshiruvi bilan eksport qilinadi.
                </p>

                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  disabled={isBackingUp}
                  className="w-full min-h-[42px] py-2.5 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold flex items-center justify-center gap-2 hover:opacity-92 transition-opacity disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {isBackingUp ? 'Zaxira tayyorlanmoqda...' : "Server To'liq Zaxirasini Yuklab Olish (JSON)"}
                  </span>
                </button>

                {lastBackupAudioAudit && (
                  <div className="p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] space-y-1">
                    <p className="font-semibold text-[var(--text-primary)]">
                      Audio-Storage Integratsiya Tekshiruvi:{' '}
                      <span className={lastBackupAudioAudit.warningsCount === 0 ? 'text-[var(--state-success)]' : 'text-[var(--state-warning)]'}>
                        {lastBackupAudioAudit.warningsCount} ta ogohlantirish
                      </span>
                    </p>
                    {lastBackupAudioAudit.issues.slice(0, 5).map((issue, idx) => (
                      <p key={idx} className="text-[11px] text-[var(--text-muted)]">
                        • Sura #{issue.surahId}: {issue.issue}
                      </p>
                    ))}
                  </div>
                )}

                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                  <label className="text-xs font-bold text-[var(--text-primary)] block">
                    Tasdiqlangan Snapshot-First Tiklash (Restore):
                  </label>
                  <input
                    type="file"
                    accept=".json"
                    onChange={handleSelectRestoreFile}
                    className="w-full text-xs text-[var(--text-secondary)] file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-[var(--bg-surface-muted)] file:text-[var(--text-accent)] cursor-pointer"
                  />

                  {pendingRestorePayload && (
                    <div className="p-3 rounded-xl bg-[var(--state-warning-bg)] border border-[var(--state-warning)]/40 space-y-2.5">
                      <p className="font-semibold text-[var(--text-primary)]">
                        Tanlangan fayl: <span className="font-mono">{pendingRestoreFileName}</span>
                      </p>
                      <label className="flex items-start gap-2 text-[11px] text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmRestoreChecked}
                          onChange={(e) => setConfirmRestoreChecked(e.target.checked)}
                          className="mt-0.5 accent-[var(--accent-primary)]"
                        />
                        <span>
                          Server avval joriy bazaning <strong>pre-restore snapshot</strong> nusxasini saqlashini va shundan keyingina hujjat ID&apos;larini saqlab tiklashini tasdiqlayman.
                        </span>
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleExecuteServerRestore}
                          disabled={!confirmRestoreChecked || isRestoring}
                          className="flex-1 min-h-[38px] rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold text-xs disabled:opacity-45"
                        >
                          {isRestoring ? 'Tiklanmoqda...' : 'Snapshot olib tiklash'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPendingRestorePayload(null);
                            setPendingRestoreFileName(null);
                            setConfirmRestoreChecked(false);
                          }}
                          className="px-3 min-h-[38px] rounded-xl bg-[var(--bg-surface)] text-[var(--text-muted)] text-xs"
                        >
                          Bekor
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Snapshot History */}
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-[var(--text-accent)]" />
                      <span>Pre-Restore Snapshotlar ({snapshots.length})</span>
                    </span>
                  </div>
                  {snapshots.length > 0 ? (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {snapshots.map((snap) => (
                        <div
                          key={snap.id}
                          className="p-2.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-[11px]"
                        >
                          <div className="flex items-center justify-between font-mono">
                            <span className="font-bold text-[var(--text-primary)]">{snap.id}</span>
                            <span className="text-[var(--text-muted)]">
                              {new Date(snap.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-[var(--text-muted)] mt-0.5">
                            Mas&apos;ul: {snap.createdBy} · Suralar: {snap.counts?.surahs ?? 0}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Hali restore snapshot yaratilmagan.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Optional Voluntary Password Update Card */}
            {adminIdentity.authMethod === 'password' && (
              <div className="surface-card rounded-2xl p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-[var(--text-primary)]">
                    <KeyRound className="w-4 h-4 text-[var(--text-accent)]" />
                    <span>Admin Parolini Yangilash</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowChangePasswordBox(!showChangePasswordBox);
                      setPasswordChangeError(null);
                    }}
                    className="text-[11px] font-semibold text-[var(--text-accent)] hover:underline"
                  >
                    {showChangePasswordBox ? 'Yopish' : "O'zgartirish"}
                  </button>
                </div>

                {showChangePasswordBox && (
                  <form onSubmit={handleChangePassword} className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
                    {passwordChangeError && (
                      <p className="p-2.5 rounded-lg bg-[var(--state-danger-bg)] text-[var(--state-danger)] text-[11px]">
                        {passwordChangeError}
                      </p>
                    )}
                    <input
                      type="password"
                      placeholder="Joriy parol"
                      value={currentPasswordInput}
                      onChange={(e) => setCurrentPasswordInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-xs"
                      required
                    />
                    <input
                      type="password"
                      placeholder="Yangi kuchli parol (10+ belgi, katta/kichik harf, raqam)"
                      value={newPasswordInput}
                      onChange={(e) => setNewPasswordInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-xs"
                      required
                    />
                    <input
                      type="password"
                      placeholder="Yangi parolni tasdiqlang"
                      value={confirmNewPasswordInput}
                      onChange={(e) => setConfirmNewPasswordInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-xs"
                      required
                    />
                    <button
                      type="submit"
                      disabled={passwordChangeSubmitting}
                      className="w-full min-h-[38px] rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold text-xs disabled:opacity-50"
                    >
                      {passwordChangeSubmitting ? 'Saqlanmoqda...' : 'Parolni yangilash'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: AUDIT LOGS */}
      {activeTab === 'logs' && (
        <div className="surface-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Tizim o&apos;zgarishlari jurnali (Audit Logs)
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Barcha admin amallari, tahrirlar va zaxiralashlar xronologiyasi
              </p>
            </div>
            <span className="text-xs text-[var(--text-accent)] font-mono">
              {logs.length} ta yozuv
            </span>
          </div>

          {logs.length > 0 ? (
            <div className="space-y-2 max-h-[500px] overflow-y-auto">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="px-2 py-0.5 rounded bg-[var(--accent-primary-soft)] text-[var(--text-accent)] font-mono text-[10px] font-bold">
                        {log.action}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {new Date(log.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[var(--text-primary)]">{log.details}</p>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)] font-mono shrink-0">
                    {log.actor}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center text-[var(--text-muted)] text-xs">
              Hozircha tizim jurnali bo&apos;sh.
            </div>
          )}
        </div>
      )}

      {/* TAB 5: ECOSYSTEM CMS & REAL ANALYTICS */}
      {activeTab === 'cms_manage' && (
        <AdminCmsPanel
          onFeedback={(text, isError) => setFeedbackMessage({ text, isError })}
        />
      )}
    </div>
  );
};
