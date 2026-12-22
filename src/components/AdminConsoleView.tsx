import React, { useMemo, useState } from 'react';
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
import { Check, Download, Plus, RefreshCw, Trash2, UserPlus } from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  formatDateTimeId,
  getLingkunganForRw,
  getRtOptionsForRw,
  getRwOptionsForLingkungan,
  LETTER_DEFINITIONS,
  LINGKUNGAN_OPTIONS,
  ROLE_LABELS,
  RW_OPTIONS,
  SIGNATORIES,
  SIGNATORY_LIST,
  STATUS_LABELS,
  WILAYAH_DIRECTORY,
  type WilayahOfficial,
} from '../constants/lantera';
import { api } from '../lib/api';
import type {
  LetterApplication,
  PasswordResetRequest,
  SignatoryId,
  StaffAccountSummary,
  UserRole,
} from '../types/lantera';

interface AdminConsoleViewProps {
  mode: 'REKAP' | 'GRAFIK' | 'AKUN';
  applications: LetterApplication[];
  staffList: StaffAccountSummary[];
  resetRequests: PasswordResetRequest[];
  isAdmin: boolean;
  onRefreshStaff: () => Promise<void>;
  onSelectApp: (app: LetterApplication) => void;
}

const CHART_COLORS = ['#0F2942', '#1D4ED8', '#047857', '#B45309', '#4338CA', '#0E7490'];

export const AdminConsoleView: React.FC<AdminConsoleViewProps> = ({
  mode,
  applications,
  staffList,
  resetRequests,
  isAdmin,
  onRefreshStaff,
  onSelectApp,
}) => {
  // Recap filters
  const [period, setPeriod] = useState<'HARIAN' | 'BULANAN' | 'TAHUNAN'>('BULANAN');
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [selectedYear, setSelectedYear] = useState(() => String(new Date().getFullYear()));
  const [filterCode, setFilterCode] = useState('ALL');
  const [filterRw, setFilterRw] = useState('ALL');
  const [filterLingk, setFilterLingk] = useState('ALL');

  // Staff creation form
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<Exclude<UserRole, 'WARGA'>>('KETUA_RT');
  const [newRt, setNewRt] = useState('001');
  const [newRw, setNewRw] = useState('001');
  const [newLingk, setNewLingk] = useState(LINGKUNGAN_OPTIONS[0]);
  const [newSignatory, setNewSignatory] = useState<SignatoryId>('LURAH');
  const [newPhone, setNewPhone] = useState('');
  const [staffNotice, setStaffNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [resettingUser, setResettingUser] = useState<StaffAccountSummary | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState('');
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

  const filteredApps = useMemo(() => {
    return applications.filter((a) => {
      const iso = a.createdAt || '';
      if (period === 'HARIAN' && iso.slice(0, 10) !== selectedDate) return false;
      if (period === 'BULANAN' && iso.slice(0, 7) !== selectedMonth) return false;
      if (period === 'TAHUNAN' && iso.slice(0, 4) !== selectedYear) return false;
      if (filterCode !== 'ALL' && a.letterCode !== filterCode) return false;
      if (filterRw !== 'ALL' && a.rw !== filterRw) return false;
      if (filterLingk !== 'ALL' && a.lingkungan !== filterLingk) return false;
      return true;
    });
  }, [applications, period, selectedDate, selectedMonth, selectedYear, filterCode, filterRw, filterLingk]);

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

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffNotice(null);
    try {
      await api.createStaff({
        username: newUsername.trim(),
        password: newPassword,
        displayName: newDisplayName.trim(),
        role: newRole,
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
      setShowAddStaff(false);
      await onRefreshStaff();
      setStaffNotice({ type: 'ok', text: 'Akun petugas berhasil ditambahkan.' });
    } catch (err) {
      setStaffNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambah akun petugas.',
      });
    }
  };

  const handleSaveResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resettingUser) return;
    setStaffNotice(null);
    try {
      await api.updateStaff(resettingUser.id, { newPassword: resetNewPassword });
      setResettingUser(null);
      setResetNewPassword('');
      await onRefreshStaff();
      setStaffNotice({ type: 'ok', text: 'Kata sandi akun berhasil diperbarui.' });
    } catch (err) {
      setStaffNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mereset kata sandi.',
      });
    }
  };

  const handleToggleActive = async (staff: StaffAccountSummary) => {
    try {
      await api.updateStaff(staff.id, { active: !staff.active });
      await onRefreshStaff();
    } catch (err) {
      setStaffNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah status akun.',
      });
    }
  };

  const handleDeleteStaff = async (staff: StaffAccountSummary) => {
    if (!window.confirm(`Hapus akun ${staff.username} (${staff.displayName})?`)) return;
    try {
      await api.deleteStaff(staff.id);
      await onRefreshStaff();
    } catch (err) {
      setStaffNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus akun.',
      });
    }
  };

  const handleResolveReset = async (reqId: string) => {
    try {
      await api.resolveResetRequest(reqId);
      await onRefreshStaff();
    } catch (err) {
      setStaffNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menandai permintaan selesai.',
      });
    }
  };

  if (mode === 'GRAFIK') {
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
              <h3 className="text-base font-bold text-slate-900">Manajemen Akun Petugas</h3>
              <p className="text-xs text-slate-500">
                Kelola akun Ketua RT, Ketua RW, Front Office, Supervisor, dan Admin.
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
                minLength={4}
                placeholder="Password (min. 4 karakter)"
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
                <select
                  value={newSignatory}
                  onChange={(e) => setNewSignatory(e.target.value as SignatoryId)}
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg sm:col-span-2"
                >
                  {SIGNATORY_LIST.map((s) => (
                    <option key={s.id} value={s.id}>
                      Pejabat: {s.label} — {s.name}
                    </option>
                  ))}
                </select>
              )}

              <input
                type="tel"
                placeholder="No. WhatsApp (opsional)"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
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
            <form
              onSubmit={handleSaveResetPassword}
              className="p-4 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center gap-3"
            >
              <span className="text-xs text-amber-900 font-semibold">
                Reset sandi untuk {resettingUser.username}:
              </span>
              <input
                type="password"
                required
                minLength={4}
                placeholder="Password baru (min. 4 karakter)"
                value={resetNewPassword}
                onChange={(e) => setResetNewPassword(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-amber-300 rounded-lg"
              />
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-800 rounded-lg"
              >
                Simpan Sandi
              </button>
              <button
                type="button"
                onClick={() => setResettingUser(null)}
                className="px-3 py-1.5 text-xs text-amber-900"
              >
                Batal
              </button>
            </form>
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
                    <td className="px-4 py-3 text-slate-700">{ROLE_LABELS[s.role]}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {s.role === 'KETUA_RT'
                        ? `RT ${s.rt || '-'} / RW ${s.rw || '-'} · ${s.lingkungan || '-'}`
                        : s.role === 'KETUA_RW'
                        ? `RW ${s.rw || '-'} · ${s.lingkungan || '-'}`
                        : s.role === 'SUPERVISOR' && s.signatoryId
                        ? SIGNATORIES[s.signatoryId].label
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
                        onClick={() => {
                          setResettingUser(s);
                          setResetNewPassword('');
                        }}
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
                      <button
                        type="button"
                        onClick={() => handleDeleteStaff(s)}
                        className="text-red-600 hover:text-red-800 inline-flex items-center align-middle"
                        title="Hapus akun"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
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
      </div>
    );
  }

  // Default: REKAP database view
  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Periode Rekap</label>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['HARIAN', 'BULANAN', 'TAHUNAN'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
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
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal</label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
          )}
          {period === 'BULANAN' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Bulan</label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
          )}
          {period === 'TAHUNAN' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tahun</label>
              <input
                type="number"
                min={2020}
                max={2035}
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-24 px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jenis Surat</label>
            <select
              value={filterCode}
              onChange={(e) => setFilterCode(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Surat</option>
              {LETTER_DEFINITIONS.map((d) => (
                <option key={d.code} value={d.code}>{d.code} - {d.shortName}</option>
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
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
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
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
            >
              <option value="ALL">Semua</option>
              {(filterLingk === 'ALL' ? RW_OPTIONS : getRwOptionsForLingkungan(filterLingk)).map((r) => (
                <option key={r} value={r}>RW {r}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={filteredApps.length === 0}
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            disabled={filteredApps.length === 0}
            onClick={handleDownloadExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Excel (.xlsx)
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 text-xs text-slate-600 flex justify-between">
          <span>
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
    </div>
  );
};
