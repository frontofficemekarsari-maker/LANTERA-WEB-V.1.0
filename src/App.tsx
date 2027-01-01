import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  HardDrive,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { AdminConsoleView } from './components/AdminConsoleView';
import { ApplicationDetailModal } from './components/ApplicationDetailModal';
import { ApplicationFormModal } from './components/ApplicationFormModal';
import { LoginView } from './components/LoginView';
import {
  formatDateTimeId,
  KOTA_BANJAR_LOGO,
  LETTER_DEFINITIONS,
  matchesSupervisorAssignment,
  resolveSupervisorSignatoryId,
  ROLE_LABELS,
  SIGNATORIES,
  STATUS_LABELS,
} from './constants/lantera';
import { setGoogleTokenRefresher, setSessionToken } from './lib/api';
import {
  auth,
  connectGoogleDriveForStaff,
  firebaseSignOut,
  getGoogleDriveAccessToken,
  resolveSessionFromFirebaseUser,
  signInStaffWithUsernamePassword,
  signInWithGoogleForLantera,
  syncCitizenProfileToFirestore,
  testFirestoreConnection,
} from './lib/firebase';
import {
  listActiveSupervisors,
  listLogAktivitas,
  listPermohonanForUser,
  listPetugasAccounts,
  listResetRequestsFirestore,
  resetTrialTransactions,
  subscribePermohonanForUser,
  subscribePetugasAccounts,
} from './lib/firestoreDb';
import type {
  LetterApplication,
  LogAktivitasEntry,
  PasswordResetRequest,
  SessionUser,
  SignatoryId,
  StaffAccountSummary,
} from './types/lantera';

type NavSection = 'DASHBOARD' | 'REKAP' | 'GRAFIK' | 'AKUN';

export default function App() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [driveConnected, setDriveConnected] = useState(false);

  const [section, setSection] = useState<NavSection>('DASHBOARD');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [applications, setApplications] = useState<LetterApplication[]>([]);
  const [supervisors, setSupervisors] = useState<
    { username: string; displayName: string; signatoryId?: SignatoryId }[]
  >([]);
  const [staffList, setStaffList] = useState<StaffAccountSummary[]>([]);
  const [resetRequests, setResetRequests] = useState<PasswordResetRequest[]>([]);
  const [logAktivitas, setLogAktivitas] = useState<LogAktivitasEntry[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [codeFilter, setCodeFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<LetterApplication | null>(null);
  const [selectedApp, setSelectedApp] = useState<LetterApplication | null>(null);

  useEffect(() => {
    testFirestoreConnection();
  }, []);

  const loadWorkspaceData = useCallback(async (activeUser: SessionUser) => {
    setLoadingData(true);
    setDataError(null);
    try {
      const [apps, supList] = await Promise.all([
        listPermohonanForUser(activeUser),
        listActiveSupervisors().catch(() => []),
      ]);
      setApplications(apps);
      setSupervisors(supList);

      if (
        activeUser.role === 'ADMIN' ||
        activeUser.role === 'MANAGER' ||
        activeUser.role === 'SUPERVISOR' ||
        activeUser.role === 'FRONT_OFFICE'
      ) {
        const logs = await listLogAktivitas(150).catch(() => []);
        setLogAktivitas(logs);
      } else {
        setLogAktivitas([]);
      }

      if (activeUser.role === 'ADMIN' || activeUser.role === 'MANAGER') {
        const stPromise = listPetugasAccounts();
        if (activeUser.role === 'ADMIN') {
          const [stRes, rstRes] = await Promise.allSettled([
            stPromise,
            listResetRequestsFirestore(),
          ]);
          if (stRes.status === 'fulfilled') {
            setStaffList(stRes.value);
          } else {
            setDataError(
              stRes.reason instanceof Error
                ? stRes.reason.message
                : 'Gagal memuat daftar akun petugas dari Firestore.'
            );
          }
          if (rstRes.status === 'fulfilled') {
            setResetRequests(rstRes.value);
          }
        } else {
          // MANAGER loads staff list read-only; degrade gracefully if temporarily unavailable
          const stRes = await Promise.allSettled([stPromise]);
          if (stRes[0].status === 'fulfilled') {
            setStaffList(stRes[0].value);
          }
        }
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Gagal memuat data layanan dari Firestore.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  const refreshStaffData = useCallback(async () => {
    if (!user || user.role !== 'ADMIN') return;
    const [stRes, rstRes, supRes, logsRes] = await Promise.allSettled([
      listPetugasAccounts(),
      listResetRequestsFirestore(),
      listActiveSupervisors(),
      listLogAktivitas(150),
    ]);
    if (stRes.status === 'fulfilled') {
      setStaffList(stRes.value);
    } else {
      setDataError(
        stRes.reason instanceof Error
          ? stRes.reason.message
          : 'Gagal memuat ulang daftar akun petugas dari Firestore.'
      );
    }
    if (rstRes.status === 'fulfilled') setResetRequests(rstRes.value);
    if (supRes.status === 'fulfilled') setSupervisors(supRes.value);
    if (logsRes.status === 'fulfilled') setLogAktivitas(logsRes.value);
  }, [user]);

  const refreshLogs = useCallback(async () => {
    if (!user) return;
    if (
      user.role === 'ADMIN' ||
      user.role === 'MANAGER' ||
      user.role === 'SUPERVISOR' ||
      user.role === 'FRONT_OFFICE'
    ) {
      const logs = await listLogAktivitas(150).catch(() => []);
      setLogAktivitas(logs);
    }
  }, [user]);

  const handleResetTrialData = useCallback(async (options?: { deleteLogs?: boolean }) => {
    if (!user || user.role !== 'ADMIN') return;
    await resetTrialTransactions(user, options);
    setApplications([]);
    setSelectedApp(null);
    await loadWorkspaceData(user);
  }, [user, loadWorkspaceData]);

  useEffect(() => {
    if (!user) return;
    loadWorkspaceData(user);
  }, [user, loadWorkspaceData]);

  // Real-time Firestore listener (cross-platform AI Studio & Vercel sync)
  useEffect(() => {
    if (!user) return;
    const unsubscribeApps = subscribePermohonanForUser(
      user,
      (items) => {
        setApplications(items);
        setSelectedApp((prev) =>
          prev ? items.find((a) => a.id === prev.id) || null : null
        );
      },
      () => {
        // Keep previously loaded data if transient snapshot error occurs
      }
    );
    const unsubscribeStaff =
      user.role === 'ADMIN'
        ? subscribePetugasAccounts(
            (items) => setStaffList(items),
            () => {
              // Keep previously loaded staff list on transient snapshot error
            }
          )
        : () => {};
    return () => {
      unsubscribeApps();
      unsubscribeStaff();
    };
  }, [user]);

  const handleLocalLogin = async (username: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const { idToken, sessionUser } = await signInStaffWithUsernamePassword(username, password);
      setGoogleTokenRefresher(() =>
        auth.currentUser ? auth.currentUser.getIdToken(true) : Promise.resolve(null)
      );
      setSessionToken(idToken);
      setUser(sessionUser);
      setDriveConnected(Boolean(getGoogleDriveAccessToken()));
      setSection('DASHBOARD');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login petugas gagal.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const { user: fbUser, idToken, accessToken } = await signInWithGoogleForLantera();
      const resolvedUser = await resolveSessionFromFirebaseUser(fbUser);
      setGoogleTokenRefresher(() =>
        auth.currentUser ? auth.currentUser.getIdToken(true) : Promise.resolve(null)
      );
      setSessionToken(idToken);
      setUser(resolvedUser);
      setDriveConnected(Boolean(accessToken));
      syncCitizenProfileToFirestore({
        uid: fbUser.uid,
        displayName: fbUser.displayName || resolvedUser.displayName,
        email: fbUser.email || resolvedUser.email || '',
      }).catch(() => {});
      setSection('DASHBOARD');
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Masuk dengan Google dibatalkan atau gagal. Pastikan pop-up diizinkan.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleConnectGoogleDriveOnly = async () => {
    try {
      const { accessToken } = await connectGoogleDriveForStaff();
      setDriveConnected(Boolean(accessToken));
    } catch (err) {
      setDataError(
        err instanceof Error ? err.message : 'Gagal menghubungkan akun Google Drive.'
      );
    }
  };

  const handleLogout = async () => {
    setGoogleTokenRefresher(null);
    setSessionToken(null);
    setUser(null);
    setApplications([]);
    setSelectedApp(null);
    setEditingApp(null);
    setFormOpen(false);
    setLogAktivitas([]);
    setStaffList([]);
    setResetRequests([]);
    setDriveConnected(false);
    try {
      await firebaseSignOut();
    } catch {
      // ignore if local-only login
    }
  };

  const visibleApplications = useMemo(() => {
    if (!user) return [];
    if (user.role === 'SUPERVISOR') {
      return applications.filter((a) => matchesSupervisorAssignment(a, user));
    }
    return applications;
  }, [applications, user]);

  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleApplications.filter((a) => {
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'ACTION_NEEDED') {
          if (!user) return false;
          if (user.role === 'KETUA_RT' && a.status !== 'SUBMITTED_TO_RT') return false;
          if (user.role === 'KETUA_RW' && a.status !== 'SUBMITTED_TO_RW') return false;
          if (
            user.role === 'FRONT_OFFICE' &&
            a.status !== 'SUBMITTED_TO_FO' &&
            a.status !== 'READY_TO_PRINT'
          ) {
            return false;
          }
          if (user.role === 'SUPERVISOR' && a.status !== 'SUBMITTED_TO_SUPERVISOR') return false;
          if (user.role === 'MANAGER') return false;
          if (user.role === 'WARGA' && !a.status.startsWith('REJECTED')) return false;
        } else if (a.status !== statusFilter) {
          return false;
        }
      }
      if (codeFilter !== 'ALL' && a.letterCode !== codeFilter) return false;
      if (!q) return true;
      return (
        a.ticketNumber.toLowerCase().includes(q) ||
        a.applicantName.toLowerCase().includes(q) ||
        a.letterTitle.toLowerCase().includes(q) ||
        a.letterCode.toLowerCase().includes(q) ||
        a.lingkungan.toLowerCase().includes(q)
      );
    });
  }, [visibleApplications, searchQuery, statusFilter, codeFilter, user]);

  const kpis = useMemo(() => {
    const total = visibleApplications.length;
    const inProcess = visibleApplications.filter(
      (a) =>
        a.status === 'SUBMITTED_TO_RT' ||
        a.status === 'SUBMITTED_TO_RW' ||
        a.status === 'SUBMITTED_TO_FO' ||
        a.status === 'SUBMITTED_TO_SUPERVISOR'
    ).length;
    const rejected = visibleApplications.filter((a) => a.status.startsWith('REJECTED')).length;
    const readyOrDone = visibleApplications.filter(
      (a) => a.status === 'READY_TO_PRINT' || a.status === 'COMPLETED'
    ).length;
    return { total, inProcess, rejected, readyOrDone };
  }, [visibleApplications]);

  if (!user) {
    return (
      <LoginView
        onLocalLogin={handleLocalLogin}
        onGoogleLogin={handleGoogleLogin}
        authError={authError}
        clearAuthError={() => setAuthError(null)}
        isBusy={authBusy}
      />
    );
  }

  const canSubmitNew =
    user.role === 'WARGA' || user.role === 'FRONT_OFFICE' || user.role === 'ADMIN';
  const canViewRecaps = user.role !== 'WARGA';
  const canViewCharts = user.role === 'ADMIN' || user.role === 'MANAGER';
  const pendingResetCount = resetRequests.filter((r) => r.status === 'PENDING').length;

  const navItems: { id: NavSection; label: string; icon: React.ReactNode; show: boolean }[] = [
    { id: 'DASHBOARD', label: 'Permohonan Surat', icon: <FileText className="w-4 h-4" />, show: true },
    {
      id: 'REKAP',
      label:
        user.role === 'ADMIN'
          ? 'Database & Rekap'
          : user.role === 'MANAGER'
          ? 'Rekap Layanan'
          : 'Rekap Layanan Saya',
      icon: <FileSpreadsheet className="w-4 h-4" />,
      show: canViewRecaps,
    },
    { id: 'GRAFIK', label: 'Grafik & Statistik', icon: <BarChart3 className="w-4 h-4" />, show: canViewCharts },
    {
      id: 'AKUN',
      label: pendingResetCount > 0 ? `Akun Petugas (${pendingResetCount})` : 'Akun Petugas',
      icon: <Users className="w-4 h-4" />,
      show: user.role === 'ADMIN',
    },
  ];

  const resolvedSupervisorSignatory =
    user.role === 'SUPERVISOR' ? resolveSupervisorSignatoryId(user) : undefined;

  const roleSubtitle =
    user.role === 'KETUA_RT'
      ? `Ketua RT ${user.rt || '-'} / RW ${user.rw || '-'}`
      : user.role === 'KETUA_RW'
      ? `Ketua RW ${user.rw || '-'}`
      : user.role === 'SUPERVISOR' && resolvedSupervisorSignatory
      ? `Supervisor · ${SIGNATORIES[resolvedSupervisorSignatory].label}`
      : user.role === 'MANAGER'
      ? 'Manager (Lurah)'
      : ROLE_LABELS[user.role] || user.role;

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile sidebar backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden no-print"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 max-w-[82vw] bg-[#0F2942] text-white flex flex-col justify-between transition-transform lg:translate-x-0 lg:static no-print ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="px-5 py-5 border-b border-white/15 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-white p-1 shrink-0">
                <img
                  src={KOTA_BANJAR_LOGO}
                  alt="Kota Banjar"
                  className="w-full h-full object-contain"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-base tracking-tight leading-none text-white truncate">
                  LANTERA
                </div>
                <div className="text-[11px] text-blue-200 mt-1 truncate">
                  Kelurahan Mekarsari
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-slate-300 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {navItems
              .filter((item) => item.show)
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    section === item.id
                      ? 'bg-white/15 text-white'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
          </nav>
        </div>

        <div className="p-4 border-t border-white/15 space-y-3">
          {(user.role === 'ADMIN' || user.role === 'FRONT_OFFICE') && (
            <button
              type="button"
              onClick={handleConnectGoogleDriveOnly}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
            >
              <HardDrive className="w-3.5 h-3.5" />
              {driveConnected ? 'Google Drive Terhubung' : 'Hubungkan Google Drive'}
            </button>
          )}
          <div className="px-1">
            <div className="text-sm font-semibold text-white truncate">{user.displayName}</div>
            <div className="text-xs text-blue-200 truncate">{roleSubtitle}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border border-white/20 text-slate-200 hover:bg-white/10"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-3 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4 no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu"
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm sm:text-lg font-bold text-slate-900 truncate">
              {section === 'DASHBOARD' && 'Daftar Permohonan Surat'}
              {section === 'REKAP' &&
                (user.role === 'ADMIN'
                  ? 'Database & Rekapitulasi Layanan'
                  : 'Rekap Akun per Jenis Layanan')}
              {section === 'GRAFIK' && 'Grafik & Statistik Kelurahan'}
              {section === 'AKUN' && 'Manajemen Akun & Reset Sandi'}
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadWorkspaceData(user)}
              className="p-2 text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
              title="Muat ulang data"
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
            </button>
            {canSubmitNew && (
              <button
                type="button"
                onClick={() => {
                  setEditingApp(null);
                  setFormOpen(true);
                }}
                className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F2942] rounded-lg hover:bg-[#173a5c] whitespace-nowrap"
              >
                <FilePlus2 className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Ajukan Surat</span>
                <span className="sm:hidden">Ajukan</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-8 max-w-[1400px] w-full mx-auto space-y-4 sm:space-y-6 no-print">
          {dataError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 no-print">
              {dataError}
            </div>
          )}

          {section === 'DASHBOARD' ? (
            <>
              {user.role === 'SUPERVISOR' && (
                <p className="text-xs text-slate-600">
                  {resolvedSupervisorSignatory
                    ? `Menampilkan khusus permohonan yang diarahkan ke ${SIGNATORIES[resolvedSupervisorSignatory].label} (${user.displayName}).`
                    : `Akun Supervisor (${user.username}) belum terpetakan ke jabatan penandatangan. Hubungi Admin untuk mengatur signatoryId.`}
                </p>
              )}

              {/* Clean single-elevation KPI strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
                {[
                  { label: 'Total Permohonan', value: kpis.total, accent: 'text-slate-900' },
                  { label: 'Dalam Proses Verifikasi', value: kpis.inProcess, accent: 'text-blue-700' },
                  { label: 'Perlu Perbaikan', value: kpis.rejected, accent: 'text-red-700' },
                  { label: 'Siap Cetak / Selesai', value: kpis.readyOrDone, accent: 'text-emerald-700' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="bg-white border border-slate-200 rounded-xl px-3.5 sm:px-5 py-3 sm:py-4"
                  >
                    <p className="text-[11px] sm:text-xs text-slate-500 font-medium leading-snug">{stat.label}</p>
                    <p className={`text-xl sm:text-3xl font-bold mt-1 tabular-nums ${stat.accent}`}>
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Filter Toolbar */}
              <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3">
                <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nomor tiket, nama pemohon, kode surat..."
                    className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="w-full sm:w-auto px-2.5 sm:px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ALL">Semua Status</option>
                    {user.role !== 'MANAGER' && (
                      <option value="ACTION_NEEDED">Perlu Tindakan Saya</option>
                    )}
                    <option value="SUBMITTED_TO_RT">Menunggu RT</option>
                    <option value="SUBMITTED_TO_RW">Menunggu RW</option>
                    <option value="SUBMITTED_TO_FO">Menunggu Front Office</option>
                    <option value="SUBMITTED_TO_SUPERVISOR">Menunggu Supervisor</option>
                    <option value="READY_TO_PRINT">Siap Cetak</option>
                    <option value="COMPLETED">Selesai</option>
                  </select>
                  <select
                    value={codeFilter}
                    onChange={(e) => setCodeFilter(e.target.value)}
                    className="w-full sm:w-auto px-2.5 sm:px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ALL">Semua Jenis Surat</option>
                    {LETTER_DEFINITIONS.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code} · {d.shortName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Applications Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="sm:hidden px-3.5 py-2 border-b border-slate-100 bg-slate-50/80 text-[11px] text-slate-500">
                  Geser tabel ke samping untuk melihat seluruh kolom &rarr;
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-xs sm:text-sm text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 sm:px-5 py-3 font-semibold">Tiket</th>
                        <th className="px-3.5 sm:px-5 py-3 font-semibold">Layanan Surat</th>
                        <th className="px-3.5 sm:px-5 py-3 font-semibold">Pemohon & Wilayah</th>
                        <th className="px-3.5 sm:px-5 py-3 font-semibold">Status Verifikasi</th>
                        <th className="px-3.5 sm:px-5 py-3 font-semibold">Diperbarui</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {loadingData && applications.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-5 py-10 text-center text-slate-500 text-xs">
                            Memuat data permohonan...
                          </td>
                        </tr>
                      ) : filteredApplications.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-5 py-12 text-center">
                            <p className="text-sm font-semibold text-slate-800">
                              Belum ada permohonan surat yang ditampilkan
                            </p>
                            <p className="text-xs text-slate-500 mt-1">
                              {canSubmitNew
                                ? 'Klik tombol "Ajukan Surat" di kanan atas untuk membuat permohonan baru.'
                                : 'Berkas yang masuk ke tahap verifikasi Anda akan muncul secara otomatis di sini.'}
                            </p>
                          </td>
                        </tr>
                      ) : (
                        filteredApplications.map((app) => {
                          const st = STATUS_LABELS[app.status];
                          return (
                            <tr
                              key={app.id}
                              onClick={() => setSelectedApp(app)}
                              className="hover:bg-slate-50 cursor-pointer transition-colors"
                            >
                              <td className="px-5 py-3.5 whitespace-nowrap">
                                <div className="font-mono font-semibold text-slate-900 text-xs tabular-nums">
                                  {app.ticketNumber}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {app.source === 'FRONT_OFFICE' ? 'Front Office' : 'Warga'}
                                </div>
                              </td>
                              <td className="px-5 py-3.5">
                                <div className="font-semibold text-slate-900 text-xs sm:text-sm">
                                  <span className="font-mono text-blue-800 mr-1.5">
                                    {app.letterCode}
                                  </span>
                                  {app.letterTitle}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {app.attachments.length} lampiran · {SIGNATORIES[app.assignedSignatoryId]?.label || app.assignedSignatoryId || '-'}
                                </div>
                              </td>
                              <td className="px-5 py-3.5">
                                <div className="font-medium text-slate-900 text-xs sm:text-sm">
                                  {app.applicantName}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  Lingkungan {app.lingkungan} · RT {app.rt} / RW {app.rw}
                                </div>
                              </td>
                              <td className="px-5 py-3.5 whitespace-nowrap">
                                <span className={`text-xs font-semibold ${st.colorClass}`}>
                                  {st.label}
                                </span>
                                {app.drivePdfUrl && (
                                  <div className="text-[11px] text-emerald-700 mt-0.5">
                                    PDF tersimpan di Drive
                                  </div>
                                )}
                              </td>
                              <td className="px-5 py-3.5 whitespace-nowrap font-mono text-[11px] text-slate-500 tabular-nums">
                                {formatDateTimeId(app.updatedAt)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <AdminConsoleView
              mode={
                section === 'GRAFIK' && !canViewCharts
                  ? 'REKAP'
                  : section === 'AKUN' && user.role !== 'ADMIN'
                  ? 'REKAP'
                  : section
              }
              currentUser={user}
              applications={visibleApplications}
              staffList={staffList}
              resetRequests={resetRequests}
              logAktivitas={logAktivitas}
              isAdmin={user.role === 'ADMIN'}
              onRefreshStaff={refreshStaffData}
              onRefreshLogs={refreshLogs}
              onResetTrial={user.role === 'ADMIN' ? handleResetTrialData : undefined}
              onSelectApp={(app) => setSelectedApp(app)}
            />
          )}
        </main>
      </div>

      {/* Application Form Modal */}
      {formOpen && (
        <ApplicationFormModal
          user={user}
          supervisors={supervisors}
          editingApp={editingApp}
          onClose={() => {
            setFormOpen(false);
            setEditingApp(null);
          }}
          onSaved={(saved) => {
            setApplications((prev) => {
              const exists = prev.some((a) => a.id === saved.id);
              return exists
                ? prev.map((a) => (a.id === saved.id ? saved : a))
                : [saved, ...prev];
            });
            setFormOpen(false);
            setEditingApp(null);
            setSelectedApp(saved);
          }}
        />
      )}

      {/* Application Detail & Verification Modal */}
      {selectedApp && (
        <ApplicationDetailModal
          application={selectedApp}
          user={user}
          supervisors={supervisors}
          onClose={() => setSelectedApp(null)}
          onUpdated={(updated) => {
            setApplications((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
            setSelectedApp(updated);
          }}
          onDeleted={(id) => {
            setApplications((prev) => prev.filter((a) => a.id !== id));
            setSelectedApp(null);
          }}
          onRequestResubmit={(appToEdit) => {
            setSelectedApp(null);
            setEditingApp(appToEdit);
            setFormOpen(true);
          }}
          onConnectGoogle={handleConnectGoogleDriveOnly}
        />
      )}
    </div>
  );
}
