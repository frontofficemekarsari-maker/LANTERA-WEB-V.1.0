import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  History,
  Plus,
  Printer,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { OfficialRekapPrintSheet } from './OfficialRekapPrintSheet';
import {
  buildOfficialRekapRows,
  exportOfficialRekapCsv,
  exportOfficialRekapExcel,
  formatOfficialJabatan,
  formatPeriodBannerLabel,
  type OfficialRekapIdentity,
} from '../lib/rekapExport';
import {
  canMonitorAllRekap,
  formatDateTimeId,
  getLingkunganForRw,
  getRtOptionsForRw,
  getRwOptionsForLingkungan,
  isLurahManagerAccount,
  LEGACY_ARCHIVE_SIGNATORY_MAP,
  LETTER_DEFINITIONS,
  LINGKUNGAN_OPTIONS,
  matchesSupervisorAssignment,
  MONITORED_JABATAN_LIST,
  MONITORED_SUBORDINATE_JABATAN_LIST,
  normalizeStaffRole,
  resolveSupervisorSignatoryId,
  ROLE_LABELS,
  RW_OPTIONS,
  SIGNATORIES,
  STATUS_LABELS,
  SUPERVISOR_SIGNATORY_LIST,
  WILAYAH_DIRECTORY,
  type MonitoredJabatanKey,
  type WilayahOfficial,
} from '../constants/lantera';
import { sendStaffPasswordResetEmail } from '../lib/firebase';
import {
  createPetugasAccount,
  deletePetugasAccount,
  resolveResetRequestFirestore,
  TRIAL_END_LABEL,
  updatePetugasAccount,
} from '../lib/firestoreDb';
import type {
  LetterApplication,
  LogAktivitasEntry,
  PasswordResetRequest,
  SessionUser,
  SignatoryId,
  StaffAccountSummary,
  UserRole,
} from '../types/lantera';

interface AdminConsoleViewProps {
  mode: 'REKAP' | 'GRAFIK' | 'AKUN';
  currentUser: SessionUser;
  applications: LetterApplication[];
  staffList: StaffAccountSummary[];
  resetRequests: PasswordResetRequest[];
  logAktivitas: LogAktivitasEntry[];
  isAdmin: boolean;
  onRefreshStaff: () => Promise<void>;
  onRefreshLogs?: () => Promise<void>;
  onResetTrial?: (options?: { deleteLogs?: boolean }) => Promise<void>;
  onSelectApp: (app: LetterApplication) => void;
}

const CHART_COLORS = ['#0F2942', '#1D4ED8', '#047857', '#B45309', '#4338CA', '#0E7490'];

export const AdminConsoleView: React.FC<AdminConsoleViewProps> = ({
  mode,
  currentUser,
  applications,
  staffList,
  resetRequests,
  logAktivitas,
  isAdmin,
  onRefreshStaff,
  onRefreshLogs,
  onResetTrial,
  onSelectApp,
}) => {
  const canMonitorAll = isAdmin || canMonitorAllRekap(currentUser.role);

  // Recap filters
  const [period, setPeriod] = useState<'HARIAN' | 'BULANAN' | 'TAHUNAN'>('BULANAN');
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [selectedYear, setSelectedYear] = useState(() => String(new Date().getFullYear()));
  const [filterCode, setFilterCode] = useState('ALL');
  const [filterRw, setFilterRw] = useState('ALL');
  const [filterLingk, setFilterLingk] = useState('ALL');
  const [filterJabatan, setFilterJabatan] = useState<'ALL' | MonitoredJabatanKey>('ALL');
  const [recapRoleFilter, setRecapRoleFilter] = useState<'ALL' | 'FRONT_OFFICE' | 'SUPERVISOR' | 'MANAGER' | 'KETUA_RW' | 'KETUA_RT'>('ALL');
  const [recapSearch, setRecapSearch] = useState('');
  const [expandedAccountKeys, setExpandedAccountKeys] = useState<Record<string, boolean>>({});
  const [selectedOfficialAccountKey, setSelectedOfficialAccountKey] = useState<string>('__GLOBAL__');
  const [excelExportBusy, setExcelExportBusy] = useState(false);
  const [isPrintingRekap, setIsPrintingRekap] = useState(false);

  useEffect(() => {
    const handleAfterPrint = () => setIsPrintingRekap(false);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  // Staff creation form
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<Exclude<UserRole, 'WARGA'>>('KETUA_RT');
  const [newRt, setNewRt] = useState('001');
  const [newRw, setNewRw] = useState('001');
  const [newLingk, setNewLingk] = useState(LINGKUNGAN_OPTIONS[0]);
  const [newSignatory, setNewSignatory] = useState<SignatoryId>('SEKLUR');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [staffNotice, setStaffNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [resettingUser, setResettingUser] = useState<StaffAccountSummary | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [resetTrialOpen, setResetTrialOpen] = useState(false);
  const [resetTrialConfirmText, setResetTrialConfirmText] = useState('');
  const [resetConfirmCheckMain, setResetConfirmCheckMain] = useState(false);
  const [resetConfirmCheckLogs, setResetConfirmCheckLogs] = useState(false);
  const [resetTrialBusy, setResetTrialBusy] = useState(false);
  const [archivePeriod, setArchivePeriod] = useState<'HARIAN' | 'BULANAN' | 'TAHUNAN' | 'SEMUA'>('SEMUA');
  const [archiveDate, setArchiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [archiveMonth, setArchiveMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [archiveYear, setArchiveYear] = useState(() => String(new Date().getFullYear()));
  const [archiveExportBusy, setArchiveExportBusy] = useState(false);
  const [archiveNotice, setArchiveNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [dirSearch, setDirSearch] = useState('');
  const [dirFilter, setDirFilter] = useState<'ALL' | 'RW' | 'RT'>('ALL');

  const filteredDirectory = useMemo(() => {
    const q = dirSearch.trim().toLowerCase();
    return WILAYAH_DIRECTORY.filter((w) => {
      if (dirFilter !== 'ALL' && w.role !== dirFilter) return false;
      if (!q) return true;
      return (
        w.kodeWilayah.toLowerCase().includes(q) ||
        w.nama.toLowerCase().includes(q) ||
        w.jabatan.toLowerCase().includes(q) ||
        w.noHp.toLowerCase().includes(q) ||
        getLingkunganForRw(w.rw).toLowerCase().includes(q)
      );
    });
  }, [dirSearch, dirFilter]);

  const handlePrefillFromDirectory = (entry: WilayahOfficial) => {
    setShowAddStaff(true);
    setNewRole(entry.role === 'RW' ? 'KETUA_RW' : 'KETUA_RT');
    setNewRw(entry.rw);
    setNewLingk(getLingkunganForRw(entry.rw));
    setNewRt(entry.rt || '001');
    setNewDisplayName(entry.nama);
    setNewPhone(entry.noHp);
    setNewUsername(
      entry.role === 'RW' ? `rw${entry.rw}` : `rw${entry.rw}_rt${entry.rt || '001'}`
    );
    setNewPassword('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const normalizeActorKey = (raw?: string): string =>
    (raw || '').trim().toLowerCase().replace(/\s+/g, ' ');

  const isInSelectedPeriod = (iso?: string): boolean => {
    const value = iso || '';
    if (period === 'HARIAN') return value.slice(0, 10) === selectedDate;
    if (period === 'BULANAN') return value.slice(0, 7) === selectedMonth;
    return value.slice(0, 4) === selectedYear;
  };

  const resolveScopeLabel = (acc: {
    role: UserRole;
    username: string;
    rt?: string;
    rw?: string;
    lingkungan?: string;
    signatoryId?: SignatoryId;
  }): string => {
    if (acc.role === 'FRONT_OFFICE') return 'Layanan Loket';
    if (acc.role === 'MANAGER') return 'Pimpinan / Lurah';
    if (acc.role === 'SUPERVISOR') {
      const sigId = resolveSupervisorSignatoryId(acc);
      return sigId ? SIGNATORIES[sigId].label : 'Supervisor';
    }
    if (acc.role === 'KETUA_RW') {
      return `RW ${acc.rw || '-'}${acc.lingkungan ? ` · ${acc.lingkungan}` : ''}`;
    }
    if (acc.role === 'KETUA_RT') {
      return `RT ${acc.rt || '-'} / RW ${acc.rw || '-'}`;
    }
    return ROLE_LABELS[acc.role] || acc.role;
  };

  type ServiceStatusCounts = {
    belumDiproses: number;
    disetujui: number;
    dikembalikan: number;
    selesai: number;
    total: number;
  };

  type AccountRecapRow = {
    key: string;
    id: string;
    username: string;
    displayName: string;
    role: Exclude<UserRole, 'WARGA'>;
    scopeLabel: string;
    rt?: string;
    rw?: string;
    signatoryId?: SignatoryId;
    active: boolean;
    byLetterCode: Record<string, ServiceStatusCounts>;
    statusTotals: ServiceStatusCounts;
    totalSurat: number;
    apps: LetterApplication[];
  };

  const createEmptyServiceCounts = (): ServiceStatusCounts => ({
    belumDiproses: 0,
    disetujui: 0,
    dikembalikan: 0,
    selesai: 0,
    total: 0,
  });

  const classifyStatusForRole = (
    role: Exclude<UserRole, 'WARGA'>,
    status: LetterApplication['status']
  ): keyof Omit<ServiceStatusCounts, 'total'> => {
    if (status.startsWith('REJECTED')) return 'dikembalikan';
    if (status === 'READY_TO_PRINT' || status === 'COMPLETED') return 'selesai';
    if (role === 'KETUA_RT') {
      return status === 'SUBMITTED_TO_RT' ? 'belumDiproses' : 'disetujui';
    }
    if (role === 'KETUA_RW') {
      return status === 'SUBMITTED_TO_RW' ? 'belumDiproses' : 'disetujui';
    }
    if (role === 'FRONT_OFFICE') {
      if (
        status === 'SUBMITTED_TO_FO' ||
        status === 'SUBMITTED_TO_RT' ||
        status === 'SUBMITTED_TO_RW'
      ) {
        return 'belumDiproses';
      }
      return 'disetujui';
    }
    if (role === 'SUPERVISOR') {
      return status === 'SUBMITTED_TO_SUPERVISOR' ? 'belumDiproses' : 'disetujui';
    }
    if (role === 'MANAGER') {
      return 'disetujui';
    }
    return 'belumDiproses';
  };

  const roleSortOrder: Record<Exclude<UserRole, 'WARGA'>, number> = {
    FRONT_OFFICE: 1,
    SUPERVISOR: 2,
    MANAGER: 3,
    KETUA_RW: 4,
    KETUA_RT: 5,
    ADMIN: 6,
  };

  const classifyFoSlot = (raw?: string): 'FO_1' | 'FO_2' | null => {
    const val = (raw || '').trim();
    if (!val) return null;
    const lower = val.toLowerCase();
    if (
      lower === 'front.office_01' ||
      lower === 'front.office.01' ||
      lower.includes('office_01') ||
      lower.includes('office 01') ||
      lower.includes('office 1') ||
      /\bfo\s*0?1\b/.test(lower)
    ) {
      return 'FO_1';
    }
    if (
      lower === 'front.office_02' ||
      lower === 'front.office.02' ||
      lower.includes('office_02') ||
      lower.includes('office 02') ||
      lower.includes('office 2') ||
      /\bfo\s*0?2\b/.test(lower)
    ) {
      return 'FO_2';
    }
    const jab = formatOfficialJabatan({ role: 'FRONT_OFFICE', username: val });
    if (jab === 'Front Office 1') return 'FO_1';
    if (jab === 'Front Office 2') return 'FO_2';
    return null;
  };

  // Lookup map to map permohonan history entries to exact Firebase Auth UID via log_aktivitas
  const logActorUidLookup = useMemo(() => {
    const exact = new Map<string, string>();
    const byName = new Map<string, string>();
    for (const log of logAktivitas) {
      if (!log.actorUid) continue;
      if (log.applicationId && log.action && log.timestampIso) {
        exact.set(`${log.applicationId}|${log.action}|${log.timestampIso}`, log.actorUid);
      }
      if (log.applicationId && log.action && log.actorName) {
        byName.set(`${log.applicationId}|${log.action}|${normalizeActorKey(log.actorName)}`, log.actorUid);
      }
    }
    return { exact, byName };
  }, [logAktivitas]);

  // Strict per-account per-letter-code recap (never leaks other accounts or global totals to non-ADMIN)
  const { accountRecapRows, touchedAppIdsForCurrentUser } = useMemo(() => {
    const seedAccounts: AccountRecapRow[] = [];
    const byKey = new Map<string, AccountRecapRow>();
    const byUid = new Map<string, AccountRecapRow>();
    const byRoleName = new Map<string, AccountRecapRow>();
    const byRwOnly = new Map<string, AccountRecapRow[]>();
    const byRtRw = new Map<string, AccountRecapRow[]>();

    const registerAccount = (row: AccountRecapRow) => {
      byKey.set(row.key, row);
      seedAccounts.push(row);
      if (row.id) byUid.set(row.id, row);
      const dispKey = `${row.role}|${normalizeActorKey(row.displayName)}`;
      const userKey = `${row.role}|${normalizeActorKey(row.username)}`;
      if (normalizeActorKey(row.displayName) && !byRoleName.has(dispKey)) byRoleName.set(dispKey, row);
      if (normalizeActorKey(row.username) && !byRoleName.has(userKey)) byRoleName.set(userKey, row);
      if (row.role === 'KETUA_RW' && row.rw) {
        const list = byRwOnly.get(row.rw) || [];
        list.push(row);
        byRwOnly.set(row.rw, list);
      }
      if (row.role === 'KETUA_RT' && row.rw && row.rt) {
        const tKey = `${row.rw}|${row.rt}`;
        const list = byRtRw.get(tKey) || [];
        list.push(row);
        byRtRw.set(tKey, list);
      }
    };

    if (canMonitorAll) {
      for (const s of staffList) {
        const normalizedRole = normalizeStaffRole(s.role);
        if (normalizedRole === 'ADMIN') continue;
        const resolvedSig =
          normalizedRole === 'SUPERVISOR'
            ? resolveSupervisorSignatoryId({ username: s.username, signatoryId: s.signatoryId })
            : undefined;
        registerAccount({
          key: s.id || `${normalizedRole}:${s.username}`,
          id: s.id,
          username: s.username,
          displayName: s.displayName || s.username,
          role: normalizedRole,
          scopeLabel: resolveScopeLabel({
            role: normalizedRole,
            username: s.username,
            rt: s.rt,
            rw: s.rw,
            lingkungan: s.lingkungan,
            signatoryId: resolvedSig,
          }),
          rt: s.rt,
          rw: s.rw,
          signatoryId: resolvedSig,
          active: s.active !== false,
          byLetterCode: {},
          statusTotals: createEmptyServiceCounts(),
          totalSurat: 0,
          apps: [],
        });
      }
    } else if (currentUser.role !== 'WARGA') {
      const normalizedRole = normalizeStaffRole(currentUser.role);
      const resolvedSig =
        normalizedRole === 'SUPERVISOR' ? resolveSupervisorSignatoryId(currentUser) : undefined;
      registerAccount({
        key: currentUser.id || `${normalizedRole}:${currentUser.username}`,
        id: currentUser.id,
        username: currentUser.username,
        displayName: currentUser.displayName || currentUser.username,
        role: normalizedRole,
        scopeLabel: resolveScopeLabel({
          role: normalizedRole,
          username: currentUser.username,
          rt: currentUser.rt,
          rw: currentUser.rw,
          lingkungan: currentUser.lingkungan,
          signatoryId: resolvedSig,
        }),
        rt: currentUser.rt,
        rw: currentUser.rw,
        signatoryId: resolvedSig,
        active: true,
        byLetterCode: {},
        statusTotals: createEmptyServiceCounts(),
        totalSurat: 0,
        apps: [],
      });
    }

    const touchedIds = new Set<string>();
    const countedAppIdsPerRow = new Map<string, Set<string>>();

    const addAppToRow = (row: AccountRecapRow, app: LetterApplication) => {
      let seen = countedAppIdsPerRow.get(row.key);
      if (!seen) {
        seen = new Set<string>();
        countedAppIdsPerRow.set(row.key, seen);
      }
      if (seen.has(app.id)) return;
      seen.add(app.id);

      const code = app.letterCode;
      if (!row.byLetterCode[code]) {
        row.byLetterCode[code] = createEmptyServiceCounts();
      }
      const bucket = classifyStatusForRole(row.role, app.status);
      row.byLetterCode[code][bucket] += 1;
      row.byLetterCode[code].total += 1;
      row.statusTotals[bucket] += 1;
      row.statusTotals.total += 1;
      row.totalSurat += 1;
      row.apps.push(app);

      if (!canMonitorAll && row.key === seedAccounts[0]?.key) {
        touchedIds.add(app.id);
      }
    };

    const resolveFrontOfficeHistoryTarget = (
      app: LetterApplication,
      entry: LetterApplication['history'][number]
    ): AccountRecapRow | null => {
      if (normalizeStaffRole(entry.actorRole) !== 'FRONT_OFFICE' || entry.actorRole !== 'FRONT_OFFICE') {
        return null;
      }
      const normName = normalizeActorKey(entry.actorName);
      const mappedUid =
        logActorUidLookup.exact.get(`${app.id}|${entry.action}|${entry.timestamp}`) ||
        logActorUidLookup.byName.get(`${app.id}|${entry.action}|${normName}`);

      if (mappedUid) {
        const hit = byUid.get(mappedUid);
        if (hit && hit.role === 'FRONT_OFFICE') return hit;
        if (!canMonitorAll) return null;
      }

      const nameHit = byRoleName.get(`FRONT_OFFICE|${normName}`);
      if (nameHit) return nameHit;

      if (!canMonitorAll) return null;

      if (normName) {
        const fallbackKey = `hist:FRONT_OFFICE:${normName}`;
        const existingFallback = byKey.get(fallbackKey);
        if (existingFallback) return existingFallback;
        const fallbackRow: AccountRecapRow = {
          key: fallbackKey,
          id: '',
          username: entry.actorName || '-',
          displayName: entry.actorName || '-',
          role: 'FRONT_OFFICE',
          scopeLabel: 'Layanan Loket',
          active: true,
          byLetterCode: {},
          statusTotals: createEmptyServiceCounts(),
          totalSurat: 0,
          apps: [],
        };
        registerAccount(fallbackRow);
        return fallbackRow;
      }
      return null;
    };

    const getOrCreateSupervisorFallback = (
      usernameRaw?: string,
      displayNameRaw?: string,
      signatoryIdRaw?: SignatoryId
    ): AccountRecapRow | null => {
      if (!canMonitorAll) return null;
      const cleanUser = (usernameRaw || '').trim();
      const normUser = normalizeActorKey(cleanUser);
      const resolvedSig =
        signatoryIdRaw && signatoryIdRaw in SIGNATORIES
          ? signatoryIdRaw
          : normUser in LEGACY_ARCHIVE_SIGNATORY_MAP
          ? LEGACY_ARCHIVE_SIGNATORY_MAP[normUser]
          : undefined;
      if (!normUser && !resolvedSig) return null;
      const fallbackKey = `hist:SUPERVISOR:${normUser || resolvedSig}`;
      const existingFallback = byKey.get(fallbackKey);
      if (existingFallback) return existingFallback;
      const sigLabel = resolvedSig ? SIGNATORIES[resolvedSig].label : 'Supervisor';
      const isLurahDocSignatory = resolvedSig === 'LURAH';
      const fallbackRow: AccountRecapRow = {
        key: fallbackKey,
        id: '',
        username: cleanUser || (isLurahDocSignatory ? 'Lurah-mekarsari' : resolvedSig || 'arsip'),
        displayName: isLurahDocSignatory
          ? SIGNATORIES.LURAH.name
          : (displayNameRaw || cleanUser || sigLabel).trim(),
        role: isLurahDocSignatory ? 'MANAGER' : 'SUPERVISOR',
        scopeLabel: isLurahDocSignatory ? sigLabel : `${sigLabel} (Arsip)`,
        signatoryId: resolvedSig,
        active: isLurahDocSignatory,
        byLetterCode: {},
        statusTotals: createEmptyServiceCounts(),
        totalSurat: 0,
        apps: [],
      };
      registerAccount(fallbackRow);
      return fallbackRow;
    };

    for (const app of applications) {
      if (filterCode !== 'ALL' && app.letterCode !== filterCode) continue;
      if (canMonitorAll) {
        if (filterRw !== 'ALL' && app.rw !== filterRw) continue;
        if (filterLingk !== 'ALL' && app.lingkungan !== filterLingk) continue;
      } else {
        if (currentUser.role === 'SUPERVISOR' && !matchesSupervisorAssignment(app, currentUser)) continue;
        if (currentUser.role === 'KETUA_RW' && app.rw !== currentUser.rw) continue;
        if (
          currentUser.role === 'KETUA_RT' &&
          (app.rt !== currentUser.rt || app.rw !== currentUser.rw)
        ) {
          continue;
        }
      }

      // Territorial / signatory accounts: count each distinct application in their scope created in selected period
      if (isInSelectedPeriod(app.createdAt)) {
        let matchedSupervisorRow = false;
        for (const row of seedAccounts) {
          if (row.role === 'SUPERVISOR' && matchesSupervisorAssignment(app, row)) {
            addAppToRow(row, app);
            matchedSupervisorRow = true;
          } else if (row.role === 'KETUA_RW' && row.rw && app.rw === row.rw) {
            addAppToRow(row, app);
          } else if (
            row.role === 'KETUA_RT' &&
            row.rw &&
            row.rt &&
            app.rw === row.rw &&
            app.rt === row.rt
          ) {
            addAppToRow(row, app);
          }
        }
        // Keep historical / deleted SPV assignments safely visible in recap for Admin & Manager
        if (canMonitorAll && !matchedSupervisorRow && (app.assignedSignatoryId || app.assignedSupervisorUsername)) {
          const sigRaw = app.assignedSignatoryId && app.assignedSignatoryId in SIGNATORIES
            ? (app.assignedSignatoryId as SignatoryId)
            : undefined;
          const fallbackSup = getOrCreateSupervisorFallback(
            app.assignedSupervisorUsername,
            app.assignedSupervisorUsername || (sigRaw ? SIGNATORIES[sigRaw].label : 'Supervisor Lama'),
            sigRaw
          );
          if (fallbackSup) addAppToRow(fallbackSup, app);
        }
      }

      // Front Office accounts: count each distinct application handled/submitted by that exact FO account in selected period
      if (app.source === 'FRONT_OFFICE' && isInSelectedPeriod(app.createdAt)) {
        const foOwner = byUid.get(app.applicantUid);
        if (foOwner && foOwner.role === 'FRONT_OFFICE') {
          addAppToRow(foOwner, app);
        }
      }

      for (const entry of app.history || []) {
        if (!isInSelectedPeriod(entry.timestamp)) continue;
        if (entry.actorRole === 'FRONT_OFFICE') {
          const target = resolveFrontOfficeHistoryTarget(app, entry);
          if (target) addAppToRow(target, app);
        } else if (canMonitorAll && entry.actorRole === 'SUPERVISOR') {
          const normName = normalizeActorKey(entry.actorName);
          const mappedUid =
            logActorUidLookup.exact.get(`${app.id}|${entry.action}|${entry.timestamp}`) ||
            logActorUidLookup.byName.get(`${app.id}|${entry.action}|${normName}`);
          const hit = (mappedUid ? byUid.get(mappedUid) : undefined) || byRoleName.get(`SUPERVISOR|${normName}`);
          if (hit && hit.role === 'SUPERVISOR') {
            addAppToRow(hit, app);
          } else {
            const sigRaw = app.assignedSignatoryId && app.assignedSignatoryId in SIGNATORIES
              ? (app.assignedSignatoryId as SignatoryId)
              : undefined;
            const fallbackSup = getOrCreateSupervisorFallback(entry.actorName, entry.actorName, sigRaw);
            if (fallbackSup) addAppToRow(fallbackSup, app);
          }
        }
      }
    }

    seedAccounts.sort((a, b) => {
      const roleDiff = roleSortOrder[a.role] - roleSortOrder[b.role];
      if (roleDiff !== 0) return roleDiff;
      return a.username.localeCompare(b.username, undefined, { numeric: true, sensitivity: 'base' });
    });

    return { accountRecapRows: seedAccounts, touchedAppIdsForCurrentUser: touchedIds };
  }, [
    applications,
    canMonitorAll,
    currentUser,
    filterCode,
    filterLingk,
    filterRw,
    logActorUidLookup,
    period,
    selectedDate,
    selectedMonth,
    selectedYear,
    staffList,
  ]);

  const displayedAccountRecapRows = useMemo(() => {
    if (!canMonitorAll) return accountRecapRows;
    const q = recapSearch.trim().toLowerCase();
    return accountRecapRows.filter((row) => {
      if (recapRoleFilter !== 'ALL' && row.role !== recapRoleFilter) return false;
      if (filterJabatan !== 'ALL') {
        if (filterJabatan === 'LURAH') {
          if (row.role !== 'MANAGER' && !isLurahManagerAccount(row) && row.signatoryId !== 'LURAH') {
            return false;
          }
        } else if (filterJabatan === 'FO_1' || filterJabatan === 'FO_2') {
          if (row.role !== 'FRONT_OFFICE' || classifyFoSlot(row.username) !== filterJabatan) {
            if (row.role !== 'FRONT_OFFICE' || classifyFoSlot(row.displayName) !== filterJabatan) {
              return false;
            }
          }
        } else {
          if (row.role !== 'SUPERVISOR') return false;
          const sigId = resolveSupervisorSignatoryId(row);
          if (sigId !== filterJabatan) return false;
        }
      }
      if (!q) return true;
      return (
        row.username.toLowerCase().includes(q) ||
        row.displayName.toLowerCase().includes(q) ||
        row.scopeLabel.toLowerCase().includes(q) ||
        (ROLE_LABELS[row.role] || row.role).toLowerCase().includes(q)
      );
    });
  }, [accountRecapRows, canMonitorAll, filterJabatan, recapRoleFilter, recapSearch]);

  const appMatchesJabatan = (app: LetterApplication, jabatan: MonitoredJabatanKey): boolean => {
    if (jabatan === 'FO_1' || jabatan === 'FO_2') {
      if (app.source === 'FRONT_OFFICE') {
        const owner = staffList.find((s) => s.id === app.applicantUid);
        if (owner && (classifyFoSlot(owner.username) === jabatan || classifyFoSlot(owner.displayName) === jabatan)) {
          return true;
        }
      }
      for (const entry of app.history || []) {
        if (entry.actorRole !== 'FRONT_OFFICE') continue;
        const normName = normalizeActorKey(entry.actorName);
        const mappedUid =
          logActorUidLookup.exact.get(`${app.id}|${entry.action}|${entry.timestamp}`) ||
          logActorUidLookup.byName.get(`${app.id}|${entry.action}|${normName}`);
        if (mappedUid) {
          const staff = staffList.find((s) => s.id === mappedUid);
          if (staff && (classifyFoSlot(staff.username) === jabatan || classifyFoSlot(staff.displayName) === jabatan)) {
            return true;
          }
        }
        const matchedByName = staffList.find(
          (s) =>
            normalizeStaffRole(s.role) === 'FRONT_OFFICE' &&
            (normalizeActorKey(s.displayName) === normName || normalizeActorKey(s.username) === normName)
        );
        if (matchedByName && (classifyFoSlot(matchedByName.username) === jabatan || classifyFoSlot(matchedByName.displayName) === jabatan)) {
          return true;
        }
        if (classifyFoSlot(entry.actorName) === jabatan) return true;
      }
      return false;
    }
    const appSig = (app.assignedSignatoryId || '').trim();
    if (appSig === jabatan) return true;
    const supUname = (app.assignedSupervisorUsername || '').trim().toLowerCase();
    if (supUname && LEGACY_ARCHIVE_SIGNATORY_MAP[supUname] === jabatan) return true;
    return false;
  };

  const basePeriodApps = useMemo(() => {
    return applications.filter((a) => {
      if (!canMonitorAll) {
        if (currentUser.role === 'SUPERVISOR' && !matchesSupervisorAssignment(a, currentUser)) return false;
        if (currentUser.role === 'KETUA_RW' && a.rw !== currentUser.rw) return false;
        if (
          currentUser.role === 'KETUA_RT' &&
          (a.rt !== currentUser.rt || a.rw !== currentUser.rw)
        ) {
          return false;
        }
        if (currentUser.role === 'FRONT_OFFICE') {
          if (filterCode !== 'ALL' && a.letterCode !== filterCode) return false;
          return touchedAppIdsForCurrentUser.has(a.id);
        }
      }
      if (!isInSelectedPeriod(a.createdAt)) return false;
      if (filterCode !== 'ALL' && a.letterCode !== filterCode) return false;
      if (canMonitorAll && filterRw !== 'ALL' && a.rw !== filterRw) return false;
      if (canMonitorAll && filterLingk !== 'ALL' && a.lingkungan !== filterLingk) return false;
      return true;
    });
  }, [
    applications,
    canMonitorAll,
    currentUser,
    filterCode,
    filterLingk,
    filterRw,
    period,
    selectedDate,
    selectedMonth,
    selectedYear,
    touchedAppIdsForCurrentUser,
  ]);

  const filteredApps = useMemo(() => {
    if (!canMonitorAll || filterJabatan === 'ALL') return basePeriodApps;
    return basePeriodApps.filter((a) => appMatchesJabatan(a, filterJabatan));
  }, [basePeriodApps, canMonitorAll, filterJabatan, logActorUidLookup, staffList]);

  const jabatanSummaryRows = useMemo(() => {
    if (!canMonitorAll) return [];
    return MONITORED_JABATAN_LIST.map((item) => {
      const counts = createEmptyServiceCounts();
      if (item.category === 'MANAGER') {
        for (const app of basePeriodApps) {
          if (app.status.startsWith('REJECTED')) counts.dikembalikan += 1;
          else if (app.status === 'READY_TO_PRINT' || app.status === 'COMPLETED') counts.selesai += 1;
          else counts.belumDiproses += 1;
          counts.total += 1;
        }
        const activeMgr =
          staffList.find((s) => s.active !== false && isLurahManagerAccount(s)) ||
          (isLurahManagerAccount(currentUser) ? currentUser : undefined);
        return {
          ...item,
          counts,
          isActive: Boolean(activeMgr),
          holderText: activeMgr
            ? `${activeMgr.displayName || activeMgr.username} (${activeMgr.username})`
            : `Belum ada akun aktif · ${SIGNATORIES.LURAH.name}`,
        };
      }
      const matchingApps = basePeriodApps.filter((a) => appMatchesJabatan(a, item.key));
      for (const app of matchingApps) {
        const bucket = classifyStatusForRole(item.category, app.status);
        counts[bucket] += 1;
        counts.total += 1;
      }
      let holderText = 'Belum ada akun aktif';
      let isActive = false;
      if (item.category === 'FRONT_OFFICE') {
        const foStaff = staffList.find(
          (s) =>
            s.active !== false &&
            normalizeStaffRole(s.role) === 'FRONT_OFFICE' &&
            (classifyFoSlot(s.username) === item.key || classifyFoSlot(s.displayName) === item.key)
        );
        if (foStaff) {
          holderText = foStaff.displayName || foStaff.username;
          isActive = true;
        }
      } else if (item.signatoryId) {
        const supStaff = staffList.find(
          (s) =>
            s.active !== false &&
            normalizeStaffRole(s.role) === 'SUPERVISOR' &&
            !isLurahManagerAccount(s) &&
            resolveSupervisorSignatoryId(s) === item.signatoryId
        );
        if (supStaff) {
          holderText = supStaff.displayName || supStaff.username;
          isActive = true;
        } else {
          holderText = `Belum ada akun aktif · ${SIGNATORIES[item.signatoryId].name}`;
        }
      }
      return {
        ...item,
        counts,
        isActive,
        holderText,
      };
    });
  }, [basePeriodApps, canMonitorAll, currentUser, logActorUidLookup, staffList]);

  const globalRecapKpis = useMemo(() => {
    if (!canMonitorAll) return { total: 0, inProcess: 0, rejected: 0, readyOrDone: 0 };
    const total = filteredApps.length;
    const inProcess = filteredApps.filter(
      (a) =>
        a.status === 'SUBMITTED_TO_RT' ||
        a.status === 'SUBMITTED_TO_RW' ||
        a.status === 'SUBMITTED_TO_FO' ||
        a.status === 'SUBMITTED_TO_SUPERVISOR'
    ).length;
    const rejected = filteredApps.filter((a) => a.status.startsWith('REJECTED')).length;
    const readyOrDone = filteredApps.filter(
      (a) => a.status === 'READY_TO_PRINT' || a.status === 'COMPLETED'
    ).length;
    return { total, inProcess, rejected, readyOrDone };
  }, [canMonitorAll, filteredApps]);

  const visibleLogAktivitas = useMemo(() => {
    if (canMonitorAll) return logAktivitas;
    if (currentUser.role === 'FRONT_OFFICE' || currentUser.role === 'SUPERVISOR') {
      return logAktivitas.filter((entry) => entry.actorUid === currentUser.id);
    }
    return [];
  }, [canMonitorAll, currentUser.id, currentUser.role, logAktivitas]);

  // Analytics datasets
  const byServiceData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const def of LETTER_DEFINITIONS) counts.set(def.code, 0);
    for (const app of applications) {
      counts.set(app.letterCode, (counts.get(app.letterCode) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([code, jumlah]) => ({ code, jumlah }));
  }, [applications]);

  const byRwData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const app of applications) {
      const label = `RW ${app.rw}`;
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([rw, jumlah]) => ({ rw, jumlah }));
  }, [applications]);

  const byLingkunganData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const app of applications) {
      const key = app.lingkungan || 'Lainnya';
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([lingkungan, jumlah]) => ({ lingkungan, jumlah }));
  }, [applications]);

  const exportRows = () =>
    filteredApps.map((a, idx) => ({
      No: idx + 1,
      'No. Tiket': a.ticketNumber,
      'Kode Surat': a.letterCode,
      'Jenis Surat': a.letterTitle,
      'Nama Pemohon': a.applicantName,
      NIK: a.applicantNik || '-',
      Pekerjaan:
        a.formData?.pekerjaan ||
        a.formData?.pelaporPekerjaan ||
        a.formData?.jenazahPekerjaan ||
        '-',
      'No. WhatsApp': a.applicantPhone,
      Lingkungan: a.lingkungan,
      RT: a.rt,
      RW: a.rw,
      Sumber: a.source,
      Status: STATUS_LABELS[a.status]?.label || a.status,
      Penandatangan: SIGNATORIES[a.assignedSignatoryId]?.label || a.assignedSignatoryId,
      'Tanggal Pengajuan': formatDateTimeId(a.createdAt),
      'Link Google Drive': a.drivePdfUrl || '-',
    }));

  const handleDownloadExcel = () => {
    const ws = XLSX.utils.json_to_sheet(exportRows());
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap LANTERA');
    const tag =
      period === 'HARIAN' ? selectedDate : period === 'BULANAN' ? selectedMonth : selectedYear;
    XLSX.writeFile(wb, `Rekap_LANTERA_Mekarsari_${period}_${tag}.xlsx`);
  };

  const handleDownloadCsv = () => {
    const ws = XLSX.utils.json_to_sheet(exportRows());
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const tag =
      period === 'HARIAN' ? selectedDate : period === 'BULANAN' ? selectedMonth : selectedYear;
    a.download = `Rekap_LANTERA_Mekarsari_${period}_${tag}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const toggleExpandAccount = (key: string) => {
    setExpandedAccountKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeOfficialReport = useMemo<{
    identity: OfficialRekapIdentity;
    rows: ReturnType<typeof buildOfficialRekapRows>;
  }>(() => {
    const periodLabel = formatPeriodBannerLabel(period, selectedDate, selectedMonth, selectedYear);
    const fileTag = `${period}_${period === 'HARIAN' ? selectedDate : period === 'BULANAN' ? selectedMonth : selectedYear}`;

    if (canMonitorAll && selectedOfficialAccountKey === '__GLOBAL__') {
      return {
        identity: {
          fullName: currentUser.displayName || currentUser.username || 'Administrator',
          jabatan: formatOfficialJabatan({
            role: currentUser.role,
            username: currentUser.username,
          }),
          username: currentUser.username || 'admin',
          role: currentUser.role,
          periodLabel,
          fileTag,
        },
        rows: buildOfficialRekapRows(filteredApps),
      };
    }

    const targetRow = canMonitorAll
      ? accountRecapRows.find((r) => r.key === selectedOfficialAccountKey)
      : accountRecapRows[0];

    if (targetRow) {
      return {
        identity: {
          fullName: targetRow.displayName || targetRow.username,
          jabatan: formatOfficialJabatan({
            role: targetRow.role,
            username: targetRow.username,
            rt: targetRow.rt,
            rw: targetRow.rw,
            signatoryId: targetRow.signatoryId,
          }),
          username: targetRow.username,
          role: targetRow.role,
          periodLabel,
          fileTag,
        },
        rows: buildOfficialRekapRows(targetRow.apps),
      };
    }

    return {
      identity: {
        fullName: currentUser.displayName || currentUser.username,
        jabatan: formatOfficialJabatan(currentUser),
        username: currentUser.username,
        role: currentUser.role,
        periodLabel,
        fileTag,
      },
      rows: buildOfficialRekapRows(canMonitorAll ? filteredApps : []),
    };
  }, [
    accountRecapRows,
    canMonitorAll,
    currentUser,
    filteredApps,
    period,
    selectedDate,
    selectedMonth,
    selectedOfficialAccountKey,
    selectedYear,
  ]);

  const handleDownloadAccountRecapExcel = async () => {
    setExcelExportBusy(true);
    try {
      await exportOfficialRekapExcel(activeOfficialReport.identity, activeOfficialReport.rows);
    } catch (err) {
      console.error('Gagal mengekspor Excel resmi:', err);
    } finally {
      setExcelExportBusy(false);
    }
  };

  const handleDownloadAccountRecapCsv = () => {
    exportOfficialRekapCsv(activeOfficialReport.identity, activeOfficialReport.rows);
  };

  const handlePrintOfficialRekap = () => {
    setIsPrintingRekap(true);
    window.setTimeout(() => {
      window.print();
    }, 80);
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffNotice(null);
    try {
      const created = await createPetugasAccount(currentUser, {
        username: newUsername.trim(),
        password: newPassword,
        displayName: newDisplayName.trim(),
        role: newRole,
        email: newEmail.trim() || undefined,
        rt: newRole === 'KETUA_RT' ? newRt : undefined,
        rw: newRole === 'KETUA_RT' || newRole === 'KETUA_RW' ? newRw : undefined,
        lingkungan: newRole === 'KETUA_RT' || newRole === 'KETUA_RW' ? newLingk : undefined,
        signatoryId: newRole === 'SUPERVISOR' ? newSignatory : undefined,
        phone: newPhone.trim() || undefined,
      });
      setNewUsername('');
      setNewPassword('');
      setNewDisplayName('');
      setNewPhone('');
      setNewEmail('');
      setShowAddStaff(false);
      await onRefreshStaff();
      setStaffNotice({
        type: 'ok',
        text: `Akun petugas "${created.username}" terkonfirmasi tersimpan di Firebase Auth & server Firestore (koleksi permanen petugas).`,
      });
    } catch (err) {
      setStaffNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambah akun petugas.',
      });
    }
  };

  const handleSendResetEmail = async (staff: StaffAccountSummary) => {
    const targetEmail =
      staff.email?.trim() ||
      (staff.authEmail && !staff.authEmail.endsWith('@petugas.lantera.local')
        ? staff.authEmail
        : '');
    if (!targetEmail) return;
    setStaffNotice(null);
    try {
      await sendStaffPasswordResetEmail(targetEmail);
      setResettingUser(null);
      setStaffNotice({
        type: 'ok',
        text: `Tautan reset kata sandi Firebase Auth telah dikirim ke ${targetEmail}.`,
      });
    } catch (err) {
      setStaffNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengirim tautan reset kata sandi.',
      });
    }
  };

  const handleToggleActive = async (staff: StaffAccountSummary) => {
    try {
      await updatePetugasAccount(currentUser, staff.id, { active: !staff.active });
      await onRefreshStaff();
    } catch (err) {
      setStaffNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah status akun.',
      });
    }
  };

  const handleDeleteStaff = async (staff: StaffAccountSummary) => {
    try {
      await deletePetugasAccount(currentUser, staff.id);
      setConfirmDeleteId(null);
      await onRefreshStaff();
      setStaffNotice({
        type: 'ok',
        text: `Profil petugas ${staff.username} berhasil dihapus dari koleksi petugas.`,
      });
    } catch (err) {
      setStaffNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus akun.',
      });
    }
  };

  const handleResolveReset = async (reqId: string) => {
    try {
      await resolveResetRequestFirestore(currentUser, reqId);
      await onRefreshStaff();
    } catch (err) {
      setStaffNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menandai permintaan selesai.',
      });
    }
  };

  const trialArchiveData = useMemo<{
    identity: OfficialRekapIdentity;
    rows: ReturnType<typeof buildOfficialRekapRows>;
    filteredCount: number;
  }>(() => {
    const filtered = applications.filter((a) => {
      if (archivePeriod === 'SEMUA') return true;
      const d = new Date(a.createdAt);
      if (Number.isNaN(d.getTime())) return false;
      const y = String(d.getFullYear());
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      if (archivePeriod === 'HARIAN') return `${y}-${m}-${day}` === archiveDate;
      if (archivePeriod === 'BULANAN') return `${y}-${m}` === archiveMonth;
      return y === archiveYear;
    });

    const periodLabel =
      archivePeriod === 'SEMUA'
        ? 'ARSIP SEMUA DATA UJI COBA'
        : `ARSIP ${formatPeriodBannerLabel(archivePeriod, archiveDate, archiveMonth, archiveYear)}`;
    const fileTag =
      archivePeriod === 'SEMUA'
        ? `ARSIP_UJI_COBA_SEMUA_${new Date().toISOString().slice(0, 10)}`
        : `ARSIP_UJI_COBA_${archivePeriod}_${
            archivePeriod === 'HARIAN'
              ? archiveDate
              : archivePeriod === 'BULANAN'
              ? archiveMonth
              : archiveYear
          }`;

    return {
      identity: {
        fullName: currentUser.displayName || currentUser.username || 'Administrator',
        jabatan: formatOfficialJabatan({
          role: 'ADMIN',
          username: currentUser.username,
        }),
        username: currentUser.username || 'admin',
        role: 'ADMIN',
        periodLabel,
        fileTag,
      },
      rows: buildOfficialRekapRows(filtered),
      filteredCount: filtered.length,
    };
  }, [applications, archiveDate, archiveMonth, archivePeriod, archiveYear, currentUser]);

  const handleExportTrialArchiveExcel = async () => {
    if (!isAdmin) return;
    setArchiveExportBusy(true);
    setArchiveNotice(null);
    try {
      await exportOfficialRekapExcel(trialArchiveData.identity, trialArchiveData.rows);
      setArchiveNotice({
        type: 'ok',
        text: `Arsip Rekap Uji Coba (.xlsx, 3 sheet) berhasil diekspor (${trialArchiveData.filteredCount} permohonan · ${trialArchiveData.identity.periodLabel}).`,
      });
    } catch (err) {
      setArchiveNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengekspor arsip Excel.',
      });
    } finally {
      setArchiveExportBusy(false);
    }
  };

  const handleExportTrialArchiveCsv = () => {
    if (!isAdmin) return;
    setArchiveNotice(null);
    try {
      exportOfficialRekapCsv(trialArchiveData.identity, trialArchiveData.rows);
      setArchiveNotice({
        type: 'ok',
        text: `Arsip Rekap Uji Coba (.csv) berhasil diekspor (${trialArchiveData.filteredCount} permohonan · ${trialArchiveData.identity.periodLabel}).`,
      });
    } catch (err) {
      setArchiveNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengekspor arsip CSV.',
      });
    }
  };

  const handleConfirmResetTrial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !onResetTrial ||
      !resetConfirmCheckMain ||
      resetTrialConfirmText.trim().toUpperCase() !== 'RESET'
    ) {
      return;
    }
    const willDeleteLogs = resetConfirmCheckLogs;
    setResetTrialBusy(true);
    setStaffNotice(null);
    try {
      await onResetTrial({ deleteLogs: willDeleteLogs });
      setResetTrialOpen(false);
      setResetTrialConfirmText('');
      setResetConfirmCheckMain(false);
      setResetConfirmCheckLogs(false);
      setStaffNotice({
        type: 'ok',
        text: willDeleteLogs
          ? 'Data uji coba (permohonan, rekap, counters, dan log_aktivitas) berhasil direset. Koleksi permanen (petugas, admins, supervisors, users) tetap aman.'
          : 'Data uji coba (permohonan, rekap, dan counters) berhasil direset. Riwayat log_aktivitas serta koleksi permanen (petugas, admins, supervisors, users) tetap aman.',
      });
    } catch (err) {
      setStaffNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mereset data uji coba.',
      });
    } finally {
      setResetTrialBusy(false);
    }
  };

  if (mode === 'GRAFIK' && canMonitorAll) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-base font-bold text-slate-900">
              Statistik per Jenis Pelayanan
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-5">
              Distribusi seluruh permohonan surat F.07 sampai F.38.
            </p>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byServiceData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="jumlah" name="Jumlah Surat" radius={[4, 4, 0, 0]}>
                    {byServiceData.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-base font-bold text-slate-900">Statistik per RW</h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-5">
              Jumlah layanan administrasi berdasarkan wilayah Rukun Warga.
            </p>
            {byRwData.length === 0 ? (
              <div className="h-72 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                Belum ada data permohonan untuk ditampilkan.
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byRwData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="rw" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="jumlah" name="Jumlah Surat" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>

        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="text-base font-bold text-slate-900">Statistik per Lingkungan</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-5">
            Rekapitulasi pengajuan surat berdasarkan lingkungan di Kelurahan Mekarsari.
          </p>
          {byLingkunganData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Belum ada data permohonan untuk ditampilkan.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={byLingkunganData}
                  layout="vertical"
                  margin={{ top: 4, right: 24, left: 24, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis
                    type="category"
                    dataKey="lingkungan"
                    width={120}
                    tick={{ fontSize: 11, fill: '#334155' }}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="jumlah" name="Jumlah Surat" fill="#0F2942" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>
    );
  }

  if (mode === 'AKUN' && isAdmin) {
    return (
      <div className="space-y-6">
        {staffNotice && (
          <div
            className={`p-3 rounded-lg text-xs border ${
              staffNotice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {staffNotice.text}
          </div>
        )}

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Manajemen Akun Petugas (Koleksi Permanen: <span className="font-mono">petugas</span>)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Menyimpan permanen akun Admin, Ketua RT, Ketua RW, Front Office, dan Supervisor. Tidak ikut terhapus saat data uji coba direset.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRefreshStaff}
                className="p-2 text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
                title="Muat ulang"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowAddStaff((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F2942] rounded-lg hover:bg-[#173a5c]"
              >
                <UserPlus className="w-4 h-4" />
                Tambah Akun
              </button>
            </div>
          </div>

          {showAddStaff && (
            <form
              onSubmit={handleCreateStaff}
              className="p-6 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
            >
              <input
                type="text"
                required
                placeholder="Username (misal: rt001_rw002)"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Nama Lengkap Petugas"
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Password (min. 6 karakter)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as Exclude<UserRole, 'WARGA'>)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="KETUA_RT">Ketua RT</option>
                <option value="KETUA_RW">Ketua RW</option>
                <option value="FRONT_OFFICE">Front Office</option>
                <option value="SUPERVISOR">Supervisor</option>
                <option value="MANAGER">Manager (Lurah / Pimpinan)</option>
                <option value="ADMIN">Admin</option>
              </select>

              {(newRole === 'KETUA_RT' || newRole === 'KETUA_RW') && (
                <>
                  <select
                    value={newLingk}
                    onChange={(e) => {
                      const nextLingk = e.target.value;
                      setNewLingk(nextLingk);
                      const allowedRws = getRwOptionsForLingkungan(nextLingk);
                      const nextRw = allowedRws.includes(newRw) ? newRw : allowedRws[0] || '001';
                      setNewRw(nextRw);
                      const allowedRts = getRtOptionsForRw(nextRw);
                      if (!allowedRts.includes(newRt)) setNewRt(allowedRts[0] || '001');
                    }}
                    className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    {LINGKUNGAN_OPTIONS.map((l) => (
                      <option key={l} value={l}>Lingkungan {l}</option>
                    ))}
                  </select>
                  <select
                    value={newRw}
                    onChange={(e) => {
                      const nextRw = e.target.value;
                      setNewRw(nextRw);
                      setNewLingk(getLingkunganForRw(nextRw));
                      const allowedRts = getRtOptionsForRw(nextRw);
                      if (!allowedRts.includes(newRt)) setNewRt(allowedRts[0] || '001');
                    }}
                    className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                  >
                    {getRwOptionsForLingkungan(newLingk).map((r) => (
                      <option key={r} value={r}>RW {r}</option>
                    ))}
                  </select>
                  {newRole === 'KETUA_RT' && (
                    <select
                      value={newRt}
                      onChange={(e) => setNewRt(e.target.value)}
                      className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                    >
                      {getRtOptionsForRw(newRw).map((r) => (
                        <option key={r} value={r}>RT {r}</option>
                      ))}
                    </select>
                  )}
                </>
              )}

              {newRole === 'SUPERVISOR' && (
                <div className="sm:col-span-2 flex flex-col gap-1">
                  <select
                    value={newSignatory}
                    onChange={(e) => setNewSignatory(e.target.value as SignatoryId)}
                    className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg w-full"
                  >
                    {SUPERVISOR_SIGNATORY_LIST.map((s) => (
                      <option key={s.id} value={s.id}>
                        Pejabat: {s.label} — {s.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500">
                    Username bebas. Akun otomatis terhubung ke pejabat penandatangan / verifikator yang dipilih. Lurah didaftarkan sebagai peran Manager.
                  </p>
                </div>
              )}

              {newRole === 'MANAGER' && (
                <p className="sm:col-span-2 text-[11px] text-slate-600 bg-blue-50/70 border border-blue-200/70 rounded-lg px-3 py-2">
                  Peran <strong>Manager</strong> (misal username <span className="font-mono">Lurah-mekarsari</span> / <span className="font-mono">manager</span>) khusus untuk monitoring rekap &amp; progres kerja FO 1, FO 2, Seklur, Kasi Pemerintahan, Kasi Ekbang, dan Kasi Kesmas (hanya baca, tanpa hak verifikasi/persetujuan atau hapus berkas).
                </p>
              )}

              <input
                type="tel"
                placeholder="No. WhatsApp (opsional)"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <input
                type="email"
                placeholder="Email pemulihan (opsional)"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />

              <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddStaff(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Simpan Akun
                </button>
              </div>
            </form>
          )}

          {resettingUser && (
            <div className="p-4 bg-amber-50 border-b border-amber-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-amber-950 font-semibold">
                  Reset Kata Sandi — {resettingUser.username} ({resettingUser.displayName})
                </span>
                <button
                  type="button"
                  onClick={() => setResettingUser(null)}
                  className="text-xs font-medium text-amber-900 hover:underline"
                >
                  Tutup
                </button>
              </div>
              {resettingUser.email ||
              (resettingUser.authEmail &&
                !resettingUser.authEmail.endsWith('@petugas.lantera.local')) ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-amber-900">
                    Kirim tautan reset sandi resmi Firebase Auth ke{' '}
                    <span className="font-mono font-semibold">
                      {resettingUser.email || resettingUser.authEmail}
                    </span>
                    .
                  </p>
                  <button
                    type="button"
                    onClick={() => handleSendResetEmail(resettingUser)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-800 rounded-lg hover:bg-amber-900"
                  >
                    Kirim Email Reset
                  </button>
                </div>
              ) : (
                <p className="text-xs text-amber-900 leading-relaxed">
                  Pada paket Starter Tier, password akun internal ({resettingUser.authEmail || `${resettingUser.username}@petugas.lantera.local`}) dikelola langsung oleh Firebase Auth. Admin dapat menghapus &amp; membuat ulang akun ini, atau mereset sandinya melalui <strong>Firebase Console → Authentication → Users</strong> pada proyek <span className="font-mono">gen-lang-client-0003579823</span>.
                </p>
              )}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Username</th>
                  <th className="px-4 py-3 font-semibold">Nama Petugas</th>
                  <th className="px-4 py-3 font-semibold">Peran</th>
                  <th className="px-4 py-3 font-semibold">Wilayah / Jabatan</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffList.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900">{s.username}</td>
                    <td className="px-4 py-3 text-slate-800">{s.displayName}</td>
                    <td className="px-4 py-3 text-slate-700">{ROLE_LABELS[s.role] || s.role}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {s.role === 'KETUA_RT'
                        ? `RT ${s.rt || '-'} / RW ${s.rw || '-'} · ${s.lingkungan || '-'}`
                        : s.role === 'KETUA_RW'
                        ? `RW ${s.rw || '-'} · ${s.lingkungan || '-'}`
                        : s.role === 'SUPERVISOR' && s.signatoryId
                        ? SIGNATORIES[s.signatoryId].label
                        : s.role === 'MANAGER'
                        ? 'Manager (Lurah)'
                        : 'Kelurahan Mekarsari'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={s.active ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                        {s.active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => setResettingUser(s)}
                        className="text-blue-700 hover:underline font-medium"
                      >
                        Reset Sandi
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(s)}
                        className="text-slate-600 hover:underline font-medium"
                      >
                        {s.active ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      {confirmDeleteId === s.id ? (
                        <span className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteStaff(s)}
                            className="px-2 py-0.5 text-[11px] font-semibold text-white bg-red-700 rounded"
                          >
                            Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-0.5 text-[11px] text-slate-600"
                          >
                            Batal
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(s.id)}
                          className="text-red-600 hover:text-red-800 inline-flex items-center align-middle"
                          title="Hapus akun"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Forgot Password Requests */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="text-base font-bold text-slate-900">
              Permintaan Lupa Kata Sandi ({resetRequests.filter((r) => r.status === 'PENDING').length} menunggu)
            </h3>
          </div>
          {resetRequests.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 text-center">
              Tidak ada permintaan reset kata sandi saat ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Waktu</th>
                    <th className="px-4 py-2.5 font-semibold">Username</th>
                    <th className="px-4 py-2.5 font-semibold">Kontak</th>
                    <th className="px-4 py-2.5 font-semibold">Catatan</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {resetRequests.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500">
                        {formatDateTimeId(r.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                        {r.username}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">{r.contact}</td>
                      <td className="px-4 py-2.5 text-slate-600">{r.note || '-'}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={
                            r.status === 'PENDING'
                              ? 'text-amber-700 font-semibold'
                              : 'text-emerald-700'
                          }
                        >
                          {r.status === 'PENDING' ? 'Menunggu' : 'Selesai'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {r.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => handleResolveReset(r.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Tandai Selesai
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Official Directory of 25 RW & 99 RT */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Direktori Ketua RW & RT Kelurahan Mekarsari
              </h3>
              <p className="text-xs text-slate-500">
                5 Lingkungan · 25 RW · 99 RT. Klik &ldquo;Buat Akun&rdquo; untuk mengisi formulir akun petugas secara otomatis.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['ALL', 'RW', 'RT'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setDirFilter(f)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md ${
                      dirFilter === f
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f === 'ALL' ? 'Semua (124)' : f === 'RW' ? 'RW (25)' : 'RT (99)'}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
                placeholder="Cari kode, nama, no. HP..."
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-48"
              />
            </div>
          </div>
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Kode</th>
                  <th className="px-4 py-2.5 font-semibold">Lingkungan</th>
                  <th className="px-4 py-2.5 font-semibold">Jabatan</th>
                  <th className="px-4 py-2.5 font-semibold">Nama</th>
                  <th className="px-4 py-2.5 font-semibold">No. HP</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDirectory.map((entry) => {
                  const suggestedUsername =
                    entry.role === 'RW'
                      ? `rw${entry.rw}`
                      : `rw${entry.rw}_rt${entry.rt || '001'}`;
                  const alreadyExists = staffList.some(
                    (s) => s.username.toLowerCase() === suggestedUsername.toLowerCase()
                  );
                  return (
                    <tr key={entry.kodeWilayah} className="hover:bg-slate-50">
                      <td className="px-4 py-2 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {entry.kodeWilayah}
                      </td>
                      <td className="px-4 py-2 text-slate-600 whitespace-nowrap">
                        {getLingkunganForRw(entry.rw)}
                      </td>
                      <td className="px-4 py-2 text-slate-700 whitespace-nowrap">{entry.jabatan}</td>
                      <td className="px-4 py-2 text-slate-900">{entry.nama}</td>
                      <td className="px-4 py-2 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {entry.noHp || '-'}
                      </td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        {alreadyExists ? (
                          <span className="text-emerald-700 font-semibold">Terdaftar</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handlePrefillFromDirectory(entry)}
                            className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                          >
                            Buat Akun
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Arsip Rekap Uji Coba & Safe Trial Data Reset Section */}
        <section className="bg-white border border-amber-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
                <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
                <span>Arsip Rekap Uji Coba &amp; Reset Data Transaksi (s.d. {TRIAL_END_LABEL})</span>
              </div>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Ekspor arsip rekap uji coba terlebih dahulu untuk periode yang dipilih sebelum melakukan reset. Proses reset <strong>HANYA</strong> menyasar koleksi transaksi (<span className="font-mono">permohonan</span>, <span className="font-mono">rekap</span>, <span className="font-mono">counters</span>, serta <span className="font-mono">log_aktivitas</span> dengan konfirmasi ganda) dan <strong>TIDAK pernah menyentuh</strong> koleksi permanen (<span className="font-mono">petugas</span>, <span className="font-mono">admins</span>, <span className="font-mono">supervisors</span>, <span className="font-mono">users</span>).
              </p>
            </div>
            {onResetTrial && (
              <button
                type="button"
                onClick={() => {
                  setResetTrialConfirmText('');
                  setResetConfirmCheckMain(false);
                  setResetConfirmCheckLogs(false);
                  setResetTrialOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 whitespace-nowrap"
              >
                <AlertTriangle className="w-4 h-4" />
                Reset Data Uji Coba
              </button>
            )}
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 sm:gap-4">
            <div className="flex flex-wrap items-end gap-3 w-full lg:w-auto">
              <div className="w-full sm:w-auto">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Periode Arsip Uji Coba
                </label>
                <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  {(['SEMUA', 'HARIAN', 'BULANAN', 'TAHUNAN'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setArchivePeriod(p)}
                      className={`px-2.5 py-1.5 sm:py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        archivePeriod === p
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {p === 'SEMUA'
                        ? 'Semua Data'
                        : p === 'HARIAN'
                        ? 'Harian'
                        : p === 'BULANAN'
                        ? 'Bulanan'
                        : 'Tahunan'}
                    </button>
                  ))}
                </div>
              </div>

              {archivePeriod === 'HARIAN' && (
                <div className="w-full sm:w-auto">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    value={archiveDate}
                    onChange={(e) => setArchiveDate(e.target.value)}
                    className="w-full sm:w-auto px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono bg-white"
                  />
                </div>
              )}
              {archivePeriod === 'BULANAN' && (
                <div className="w-full sm:w-auto">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Bulan
                  </label>
                  <input
                    type="month"
                    value={archiveMonth}
                    onChange={(e) => setArchiveMonth(e.target.value)}
                    className="w-full sm:w-auto px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono bg-white"
                  />
                </div>
              )}
              {archivePeriod === 'TAHUNAN' && (
                <div className="w-full sm:w-auto">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Tahun
                  </label>
                  <input
                    type="number"
                    min={2020}
                    max={2035}
                    value={archiveYear}
                    onChange={(e) => setArchiveYear(e.target.value)}
                    className="w-full sm:w-24 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono bg-white"
                  />
                </div>
              )}

              <div className="pb-0.5 sm:pb-1.5 text-xs text-slate-600">
                Jumlah data periode ini:{' '}
                <strong className="font-mono text-slate-900">
                  {trialArchiveData.filteredCount}
                </strong>{' '}
                permohonan
              </div>
            </div>

            <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
              <button
                type="button"
                onClick={handleExportTrialArchiveCsv}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Ekspor Arsip CSV (;)
              </button>
              <button
                type="button"
                disabled={archiveExportBusy}
                onClick={handleExportTrialArchiveExcel}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                {archiveExportBusy ? 'Menyiapkan Excel...' : 'Ekspor Arsip Excel (.xlsx)'}
              </button>
            </div>
          </div>

          {archiveNotice && (
            <div
              className={`px-3.5 py-2.5 rounded-lg text-xs border ${
                archiveNotice.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {archiveNotice.text}
            </div>
          )}
        </section>

        {resetTrialOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-4 mb-3">
                <div className="flex items-center gap-2 text-red-700">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <h3 className="text-base font-bold text-slate-900">
                    Konfirmasi Ganda Reset Data Uji Coba
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={resetTrialBusy}
                  onClick={() => setResetTrialOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed mb-3">
                Pastikan Anda sudah mengunduh <strong>Arsip Rekap Uji Coba</strong> sebelum melanjutkan. Tindakan ini hanya menyasar koleksi transaksi:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-4 text-[11px]">
                <div className="border border-red-200 bg-red-50/60 rounded-lg p-3">
                  <div className="font-bold text-red-800 mb-1">Koleksi Transaksi (Direset)</div>
                  <div className="font-mono text-red-900 space-y-0.5">
                    <div>• permohonan</div>
                    <div>• rekap</div>
                    <div>• counters/permohonan → 001</div>
                    <div>• log_aktivitas (opsional, centang di bawah)</div>
                  </div>
                </div>
                <div className="border border-emerald-200 bg-emerald-50/60 rounded-lg p-3">
                  <div className="font-bold text-emerald-800 mb-1">Koleksi Permanen (Aman)</div>
                  <div className="font-mono text-emerald-900 space-y-0.5">
                    <div>• petugas</div>
                    <div>• admins</div>
                    <div>• supervisors</div>
                    <div>• users</div>
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] text-slate-600">
                  Belum ekspor arsip ({trialArchiveData.filteredCount} permohonan)?
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={resetTrialBusy}
                    onClick={handleExportTrialArchiveCsv}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
                  >
                    <Download className="w-3 h-3" />
                    Arsip CSV
                  </button>
                  <button
                    type="button"
                    disabled={resetTrialBusy || archiveExportBusy}
                    onClick={handleExportTrialArchiveExcel}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 rounded hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <Download className="w-3 h-3" />
                    Arsip Excel
                  </button>
                </div>
              </div>

              <form onSubmit={handleConfirmResetTrial} className="space-y-3">
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={resetConfirmCheckMain}
                    onChange={(e) => setResetConfirmCheckMain(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-red-700"
                  />
                  <span>
                    <strong>Konfirmasi 1 (wajib):</strong> Saya sudah mengekspor Arsip Rekap Uji Coba dan memahami koleksi <span className="font-mono">permohonan</span>, <span className="font-mono">rekap</span>, serta <span className="font-mono">counters</span> akan direset permanen.
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none bg-amber-50/70 border border-amber-200 rounded-lg p-2.5">
                  <input
                    type="checkbox"
                    checked={resetConfirmCheckLogs}
                    onChange={(e) => setResetConfirmCheckLogs(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-amber-700"
                  />
                  <span>
                    <strong>Konfirmasi 2 (khusus log):</strong> Hapus juga seluruh riwayat pada koleksi <span className="font-mono">log_aktivitas</span>. Jika tidak dicentang, riwayat <span className="font-mono">log_aktivitas</span> tetap disimpan.
                  </span>
                </label>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ketik <span className="font-mono text-red-700">RESET</span> untuk mengonfirmasi akhir
                  </label>
                  <input
                    type="text"
                    required
                    value={resetTrialConfirmText}
                    onChange={(e) => setResetTrialConfirmText(e.target.value)}
                    placeholder="RESET"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={resetTrialBusy}
                    onClick={() => setResetTrialOpen(false)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={
                      resetTrialBusy ||
                      !resetConfirmCheckMain ||
                      resetTrialConfirmText.trim().toUpperCase() !== 'RESET'
                    }
                    className="px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50"
                  >
                    {resetTrialBusy ? 'Menghapus Transaksi...' : 'Reset Data Transaksi'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Default: REKAP database view
  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 sm:gap-4">
        <div className="flex flex-wrap items-end gap-2.5 sm:gap-3 w-full lg:w-auto">
          <div className="w-full sm:w-auto">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Periode Rekap</label>
            <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['HARIAN', 'BULANAN', 'TAHUNAN'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    period === p
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p === 'HARIAN' ? 'Harian' : p === 'BULANAN' ? 'Bulanan' : 'Tahunan'}
                </button>
              ))}
            </div>
          </div>

          {period === 'HARIAN' && (
            <div className="w-full sm:w-auto">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal</label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full sm:w-auto px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
          )}
          {period === 'BULANAN' && (
            <div className="w-full sm:w-auto">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Bulan</label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full sm:w-auto px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
          )}
          {period === 'TAHUNAN' && (
            <div className="w-full sm:w-auto">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tahun</label>
              <input
                type="number"
                min={2020}
                max={2035}
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-full sm:w-24 px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
          )}

          <div className="w-full sm:w-auto">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jenis Surat</label>
            <select
              value={filterCode}
              onChange={(e) => setFilterCode(e.target.value)}
              className="w-full sm:w-auto px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Surat</option>
              {LETTER_DEFINITIONS.map((d) => (
                <option key={d.code} value={d.code}>{d.code} - {d.shortName}</option>
              ))}
            </select>
          </div>

          {canMonitorAll && (
            <div className="grid grid-cols-2 sm:flex sm:items-end gap-2 w-full sm:w-auto">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jabatan</label>
                <select
                  value={filterJabatan}
                  onChange={(e) => setFilterJabatan(e.target.value as 'ALL' | MonitoredJabatanKey)}
                  className="w-full sm:w-auto px-2.5 sm:px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Jabatan</option>
                  {MONITORED_SUBORDINATE_JABATAN_LIST.map((j) => (
                    <option key={j.key} value={j.key}>{j.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Lingkungan</label>
                <select
                  value={filterLingk}
                  onChange={(e) => {
                    const nextLingk = e.target.value;
                    setFilterLingk(nextLingk);
                    if (
                      nextLingk !== 'ALL' &&
                      filterRw !== 'ALL' &&
                      !getRwOptionsForLingkungan(nextLingk).includes(filterRw)
                    ) {
                      setFilterRw('ALL');
                    }
                  }}
                  className="w-full sm:w-auto px-2.5 sm:px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua</option>
                  {LINGKUNGAN_OPTIONS.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">RW</label>
                <select
                  value={filterRw}
                  onChange={(e) => {
                    const nextRw = e.target.value;
                    setFilterRw(nextRw);
                    if (nextRw !== 'ALL') {
                      setFilterLingk(getLingkunganForRw(nextRw));
                    }
                  }}
                  className="w-full sm:w-auto px-2.5 sm:px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
                >
                  <option value="ALL">Semua</option>
                  {(filterLingk === 'ALL' ? RW_OPTIONS : getRwOptionsForLingkungan(filterLingk)).map((r) => (
                    <option key={r} value={r}>RW {r}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
          <button
            type="button"
            onClick={handlePrintOfficialRekap}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold text-[#0F2942] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Cetak / Print</span>
            <span className="sm:hidden">Cetak</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadAccountRecapCsv}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            CSV
          </button>
          <button
            type="button"
            disabled={excelExportBusy}
            onClick={handleDownloadAccountRecapExcel}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{excelExportBusy ? 'Menyiapkan Excel...' : 'Unduh Excel (.xlsx)'}</span>
            <span className="sm:hidden">{excelExportBusy ? 'Proses...' : 'Excel'}</span>
          </button>
        </div>
      </div>

      {/* Rekap Global Kelurahan — tampil untuk ADMIN & MANAGER */}
      {canMonitorAll && (
        <section className="space-y-4">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                {isAdmin ? 'Rekap Global Kelurahan' : 'Monitoring Global Kelurahan'}
              </h3>
              <span className="text-[11px] font-mono text-slate-500">
                {filterJabatan === 'ALL'
                  ? `Agregat seluruh permohonan · Periode: ${period}`
                  : `Filter Jabatan: ${MONITORED_JABATAN_LIST.find((j) => j.key === filterJabatan)?.label} · Periode: ${period}`}
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Total Permohonan', value: globalRecapKpis.total, accent: 'text-slate-900' },
                { label: 'Dalam Proses Verifikasi', value: globalRecapKpis.inProcess, accent: 'text-blue-700' },
                { label: 'Perlu Perbaikan / Ditolak', value: globalRecapKpis.rejected, accent: 'text-red-700' },
                { label: 'Siap Cetak / Selesai', value: globalRecapKpis.readyOrDone, accent: 'text-emerald-700' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="bg-white border border-slate-200 rounded-xl px-5 py-4"
                >
                  <p className="text-xs text-slate-500 font-medium">{stat.label}</p>
                  <p className={`text-2xl sm:text-3xl font-bold mt-1 tabular-nums ${stat.accent}`}>
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Ringkasan Status per Jabatan
              </h3>
              {filterJabatan !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setFilterJabatan('ALL')}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Tampilkan Semua Jabatan
                </button>
              )}
            </div>
            <div className="space-y-3">
              {/* Front Office 1 & 2 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {jabatanSummaryRows
                  .filter((item) => item.category === 'FRONT_OFFICE')
                  .map((item) => {
                    const isSelected = filterJabatan === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          setFilterJabatan((prev) => (prev === item.key ? 'ALL' : item.key))
                        }
                        className={`text-left rounded-xl border p-4 transition-colors ${
                          isSelected
                            ? 'bg-[#0F2942] border-[#0F2942] text-white'
                            : 'bg-white border-slate-200 hover:border-slate-300 text-slate-900'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className={`text-sm font-bold truncate ${isSelected ? 'text-white' : 'text-slate-900'}`}>
                              {item.label}
                            </p>
                            <p className={`text-[11px] truncate mt-0.5 ${isSelected ? 'text-slate-200' : 'text-slate-500'}`}>
                              {item.holderText}
                            </p>
                          </div>
                          <span
                            className={`text-xl font-bold font-mono tabular-nums shrink-0 ${
                              isSelected ? 'text-white' : 'text-[#0F2942]'
                            }`}
                          >
                            {item.counts.total}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 mt-3 pt-2.5 border-t border-current/15 text-[11px]">
                          <div>
                            <p className={isSelected ? 'text-slate-200' : 'text-slate-500'}>Menunggu</p>
                            <p className={`font-bold font-mono tabular-nums ${isSelected ? 'text-amber-300' : 'text-amber-700'}`}>
                              {item.counts.belumDiproses}
                            </p>
                          </div>
                          <div>
                            <p className={isSelected ? 'text-slate-200' : 'text-slate-500'}>Selesai</p>
                            <p className={`font-bold font-mono tabular-nums ${isSelected ? 'text-emerald-300' : 'text-emerald-700'}`}>
                              {item.counts.disetujui + item.counts.selesai}
                            </p>
                          </div>
                          <div>
                            <p className={isSelected ? 'text-slate-200' : 'text-slate-500'}>Kembali</p>
                            <p className={`font-bold font-mono tabular-nums ${isSelected ? 'text-red-300' : 'text-red-700'}`}>
                              {item.counts.dikembalikan}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
              </div>

              {/* Supervisor Verifikator (Seklur, Kasi Pemerintahan, Kasi Ekbang, Kasi Kesmas) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {jabatanSummaryRows
                  .filter((item) => item.category === 'SUPERVISOR')
                  .map((item) => {
                    const isSelected = filterJabatan === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          setFilterJabatan((prev) => (prev === item.key ? 'ALL' : item.key))
                        }
                        className={`text-left rounded-xl border p-4 transition-colors ${
                          isSelected
                            ? 'bg-[#0F2942] border-[#0F2942] text-white'
                            : 'bg-white border-slate-200 hover:border-slate-300 text-slate-900'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className={`text-sm font-bold truncate ${isSelected ? 'text-white' : 'text-slate-900'}`}>
                              {item.label}
                            </p>
                            <p className={`text-[11px] truncate mt-0.5 ${isSelected ? 'text-slate-200' : 'text-slate-500'}`}>
                              {item.holderText}
                            </p>
                          </div>
                          <span
                            className={`text-xl font-bold font-mono tabular-nums shrink-0 ${
                              isSelected ? 'text-white' : 'text-[#0F2942]'
                            }`}
                          >
                            {item.counts.total}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 mt-3 pt-2.5 border-t border-current/15 text-[11px]">
                          <div>
                            <p className={isSelected ? 'text-slate-200' : 'text-slate-500'}>Menunggu</p>
                            <p className={`font-bold font-mono tabular-nums ${isSelected ? 'text-amber-300' : 'text-amber-700'}`}>
                              {item.counts.belumDiproses}
                            </p>
                          </div>
                          <div>
                            <p className={isSelected ? 'text-slate-200' : 'text-slate-500'}>Selesai</p>
                            <p className={`font-bold font-mono tabular-nums ${isSelected ? 'text-emerald-300' : 'text-emerald-700'}`}>
                              {item.counts.disetujui + item.counts.selesai}
                            </p>
                          </div>
                          <div>
                            <p className={isSelected ? 'text-slate-200' : 'text-slate-500'}>Kembali</p>
                            <p className={`font-bold font-mono tabular-nums ${isSelected ? 'text-red-300' : 'text-red-700'}`}>
                              {item.counts.dikembalikan}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Rekap Akun per Jenis Layanan — strictly scoped by role */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-3.5 sm:px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">Rekap Akun per Jenis Layanan</h3>
            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
              {canMonitorAll
                ? 'Ringkasan jumlah surat per jenis layanan (F.07–F.38) untuk setiap akun Front Office, Supervisor, Manager, Ketua RW, dan Ketua RT (termasuk arsip akun lama).'
                : `Menampilkan khusus rekap akun ${currentUser.displayName} (${currentUser.username}) berdasarkan jenis layanan.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {canMonitorAll && (
              <>
                <select
                  value={recapRoleFilter}
                  onChange={(e) =>
                    setRecapRoleFilter(
                      e.target.value as 'ALL' | 'FRONT_OFFICE' | 'SUPERVISOR' | 'MANAGER' | 'KETUA_RW' | 'KETUA_RT'
                    )
                  }
                  className="flex-1 sm:flex-none px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Peran</option>
                  <option value="FRONT_OFFICE">Front Office</option>
                  <option value="SUPERVISOR">Supervisor</option>
                  <option value="MANAGER">Manager</option>
                  <option value="KETUA_RW">Ketua RW</option>
                  <option value="KETUA_RT">Ketua RT</option>
                </select>
                <input
                  type="text"
                  value={recapSearch}
                  onChange={(e) => setRecapSearch(e.target.value)}
                  placeholder="Cari akun / nama / wilayah..."
                  className="w-full sm:w-48 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </>
            )}
            {isAdmin && (
              <button
                type="button"
                disabled={filteredApps.length === 0}
                onClick={handleDownloadExcel}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                title="Unduh database mentah seluruh permohonan"
              >
                <Download className="w-3 h-3" />
                Database Mentah
              </button>
            )}
            <button
              type="button"
              onClick={handlePrintOfficialRekap}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0F2942] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Printer className="w-3 h-3" />
              Cetak
            </button>
            <button
              type="button"
              onClick={handleDownloadAccountRecapCsv}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              CSV
            </button>
            <button
              type="button"
              disabled={excelExportBusy}
              onClick={handleDownloadAccountRecapExcel}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              Excel (.xlsx)
            </button>
          </div>
        </div>
        <div className="p-3 sm:p-4 bg-slate-50/70 border-b border-slate-200 space-y-3">
          {canMonitorAll && (
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
                <label className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                  Akun Laporan Resmi:
                </label>
                <select
                  value={selectedOfficialAccountKey}
                  onChange={(e) => setSelectedOfficialAccountKey(e.target.value)}
                  className="w-full sm:w-auto sm:max-w-xs px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="__GLOBAL__">
                    Global Kelurahan ({currentUser.displayName} — {formatOfficialJabatan(currentUser)})
                  </option>
                  {accountRecapRows.map((row) => (
                    <option key={row.key} value={row.key}>
                      {row.displayName} — {formatOfficialJabatan(row)} ({row.totalSurat})
                    </option>
                  ))}
                </select>
              </div>
              <span className="text-[11px] text-slate-500">
                Excel memuat 3 sheet: Rekap Jenis Layanan, Ringkasan Jenis (SUMIF + %), &amp; Panduan Jabatan.
              </span>
            </div>
          )}
          <OfficialRekapPrintSheet
            identity={activeOfficialReport.identity}
            rows={activeOfficialReport.rows}
            onRowClick={(appId) => {
              const found = applications.find((a) => a.id === appId);
              if (found) onSelectApp(found);
            }}
          />
        </div>
        <div className="sm:hidden px-3.5 py-2 border-b border-slate-100 bg-slate-50/80 text-[11px] text-slate-500">
          Geser tabel ke samping untuk melihat seluruh kolom &rarr;
        </div>
        <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
          <table className="w-full min-w-[680px] text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0 z-10">
              <tr>
                <th className="px-4 py-3 font-semibold min-w-[180px]">Nama / Akun</th>
                <th className="px-4 py-3 font-semibold min-w-[170px]">Peran & Wilayah</th>
                <th className="px-4 py-3 font-semibold">Rincian Jenis Layanan</th>
                <th className="px-4 py-3 font-semibold text-right whitespace-nowrap w-28">
                  Total Surat
                </th>
                <th className="px-4 py-3 font-semibold text-right whitespace-nowrap w-48">
                  Detail
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedAccountRecapRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Tidak ada akun yang cocok dengan filter pencarian.
                  </td>
                </tr>
              ) : (
                displayedAccountRecapRows.map((row) => {
                  const activeServices = LETTER_DEFINITIONS.filter(
                    (def) => (row.byLetterCode[def.code]?.total || 0) > 0
                  );
                  const isExpanded = Boolean(expandedAccountKeys[row.key]);
                  return (
                    <React.Fragment key={row.key}>
                      <tr
                        onClick={() => toggleExpandAccount(row.key)}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3 align-top">
                          <div className="font-semibold text-slate-900">{row.displayName}</div>
                          <div className="font-mono text-[11px] text-slate-500">{row.username}</div>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="font-medium text-slate-800 whitespace-nowrap">
                            {ROLE_LABELS[row.role] || row.role}
                          </div>
                          <div className="text-[11px] text-slate-500 whitespace-nowrap">
                            {row.scopeLabel}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top">
                          {activeServices.length === 0 ? (
                            <span className="text-slate-400">Belum ada surat pada periode ini</span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {activeServices.map((def) => {
                                const cnt = row.byLetterCode[def.code]?.total || 0;
                                return (
                                  <span
                                    key={def.code}
                                    title={`${def.code} - ${def.shortName}: ${cnt} surat`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] text-slate-700"
                                  >
                                    <span className="font-mono font-semibold text-slate-900">
                                      {def.code}:
                                    </span>
                                    <span className="font-mono font-bold text-[#0F2942] tabular-nums">
                                      {cnt}
                                    </span>
                                    <span className="text-slate-500 hidden sm:inline">
                                      ({def.shortName})
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-right font-mono text-sm font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {row.totalSurat}
                        </td>
                        <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canMonitorAll && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedOfficialAccountKey(row.key);
                                }}
                                className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                                  selectedOfficialAccountKey === row.key
                                    ? 'bg-[#0F2942] text-white border-[#0F2942]'
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                {selectedOfficialAccountKey === row.key ? 'Aktif' : 'Laporan'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpandAccount(row.key);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0F2942] bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                            >
                              {isExpanded ? (
                                <>
                                  Tutup
                                  <ChevronUp className="w-3.5 h-3.5" />
                                </>
                              ) : (
                                <>
                                  Lihat Detail
                                  <ChevronDown className="w-3.5 h-3.5" />
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={5} className="px-5 py-4">
                            {activeServices.length === 0 ? (
                              <div className="text-xs text-slate-500 py-2">
                                Belum ada surat dalam cakupan akun ini pada periode yang dipilih.
                              </div>
                            ) : (
                              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                                <div className="px-4 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                                  <span className="font-semibold text-slate-800">
                                    Rincian Status per Jenis Layanan — {row.displayName}
                                  </span>
                                  <span className="font-mono">Periode: {period}</span>
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-xs text-left">
                                    <thead className="border-b border-slate-200 text-slate-600 bg-white">
                                      <tr>
                                        <th className="px-4 py-2 font-semibold">Jenis Layanan</th>
                                        <th className="px-4 py-2 font-semibold text-right">
                                          Belum Diproses
                                        </th>
                                        <th className="px-4 py-2 font-semibold text-right">
                                          Disetujui
                                        </th>
                                        <th className="px-4 py-2 font-semibold text-right">
                                          Dikembalikan
                                        </th>
                                        <th className="px-4 py-2 font-semibold text-right">
                                          Selesai
                                        </th>
                                        <th className="px-4 py-2 font-semibold text-right">
                                          Total
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {activeServices.map((def) => {
                                        const st = row.byLetterCode[def.code];
                                        return (
                                          <tr key={def.code}>
                                            <td className="px-4 py-2 text-slate-800">
                                              <span className="font-mono font-semibold text-slate-900 mr-1.5">
                                                {def.code}
                                              </span>
                                              {def.shortName}
                                            </td>
                                            <td className="px-4 py-2 text-right font-mono tabular-nums text-amber-700">
                                              {st.belumDiproses}
                                            </td>
                                            <td className="px-4 py-2 text-right font-mono tabular-nums text-blue-700">
                                              {st.disetujui}
                                            </td>
                                            <td className="px-4 py-2 text-right font-mono tabular-nums text-red-700">
                                              {st.dikembalikan}
                                            </td>
                                            <td className="px-4 py-2 text-right font-mono tabular-nums text-emerald-700">
                                              {st.selesai}
                                            </td>
                                            <td className="px-4 py-2 text-right font-mono tabular-nums font-bold text-slate-900">
                                              {st.total}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                    <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold">
                                      <tr>
                                        <td className="px-4 py-2 text-slate-800">Total Akun</td>
                                        <td className="px-4 py-2 text-right font-mono tabular-nums text-amber-800">
                                          {row.statusTotals.belumDiproses}
                                        </td>
                                        <td className="px-4 py-2 text-right font-mono tabular-nums text-blue-800">
                                          {row.statusTotals.disetujui}
                                        </td>
                                        <td className="px-4 py-2 text-right font-mono tabular-nums text-red-800">
                                          {row.statusTotals.dikembalikan}
                                        </td>
                                        <td className="px-4 py-2 text-right font-mono tabular-nums text-emerald-800">
                                          {row.statusTotals.selesai}
                                        </td>
                                        <td className="px-4 py-2 text-right font-mono tabular-nums font-bold text-slate-900">
                                          {row.totalSurat}
                                        </td>
                                      </tr>
                                    </tfoot>
                                  </table>
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 text-xs text-slate-600 flex justify-between">
          <span>
            {canMonitorAll ? 'Daftar Permohonan · ' : 'Berkas dalam Cakupan Akun Saya · '}
            Menampilkan <strong className="text-slate-900 tabular-nums">{filteredApps.length}</strong> berkas
          </span>
          <span className="font-mono text-slate-500">Periode: {period}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">No. Tiket</th>
                <th className="px-4 py-3 font-semibold">Tanggal</th>
                <th className="px-4 py-3 font-semibold">Kode / Layanan</th>
                <th className="px-4 py-3 font-semibold">Pemohon</th>
                <th className="px-4 py-3 font-semibold">Wilayah</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Drive PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredApps.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    Tidak ada data permohonan pada periode dan filter yang dipilih.
                  </td>
                </tr>
              ) : (
                filteredApps.map((app) => (
                  <tr
                    key={app.id}
                    onClick={() => onSelectApp(app)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {app.ticketNumber}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTimeId(app.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-slate-800">
                      <span className="font-mono font-semibold">{app.letterCode}</span> · {app.letterTitle}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{app.applicantName}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {app.lingkungan} · RT {app.rt}/RW {app.rw}
                    </td>
                    <td className={`px-4 py-3 font-semibold whitespace-nowrap ${STATUS_LABELS[app.status].colorClass}`}>
                      {STATUS_LABELS[app.status].label}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {app.drivePdfUrl ? (
                        <span className="text-emerald-700 font-semibold">Tersimpan</span>
                      ) : (
                        <span className="text-slate-400">Belum</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Activity Log Table: ADMIN & MANAGER see global logs; FO & SPV see ONLY their own logs; RT/RW hidden */}
      {(canMonitorAll || currentUser.role === 'FRONT_OFFICE' || currentUser.role === 'SUPERVISOR') && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-slate-600" />
              <h3 className="text-sm font-bold text-slate-900">
                {canMonitorAll ? (
                  <>
                    Log Aktivitas Terbaru (<span className="font-mono text-xs">log_aktivitas</span>)
                  </>
                ) : (
                  'Log Aktivitas Akun Saya'
                )}
              </h3>
            </div>
            {onRefreshLogs && (
              <button
                type="button"
                onClick={onRefreshLogs}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <RefreshCw className="w-3 h-3" />
                Muat Ulang
              </button>
            )}
          </div>
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Waktu</th>
                  <th className="px-4 py-2.5 font-semibold">Pelaku</th>
                  <th className="px-4 py-2.5 font-semibold">Aksi</th>
                  <th className="px-4 py-2.5 font-semibold">Tiket / Kode</th>
                  <th className="px-4 py-2.5 font-semibold">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleLogAktivitas.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Belum ada catatan aktivitas untuk ditampilkan.
                    </td>
                  </tr>
                ) : (
                  visibleLogAktivitas.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateTimeId(entry.timestampIso)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-800 whitespace-nowrap">
                        <span className="font-semibold">{entry.actorName}</span>{' '}
                        <span className="text-slate-500">({ROLE_LABELS[entry.actorRole] || String(entry.actorRole || 'Petugas')})</span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {entry.action}
                        {entry.isBypass ? ' (BYPASS)' : ''}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {entry.ticketNumber || '-'}
                        {entry.letterCode ? ` · ${entry.letterCode}` : ''}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{entry.note || '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {isPrintingRekap &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="print-only">
            <OfficialRekapPrintSheet
              identity={activeOfficialReport.identity}
              rows={activeOfficialReport.rows}
              isPrintPortal
            />
          </div>,
          document.body
        )}
    </div>
  );
};
