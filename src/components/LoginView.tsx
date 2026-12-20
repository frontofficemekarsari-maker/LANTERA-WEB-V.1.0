import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Heart, KeyRound, Lock, ShieldCheck, User as UserIcon, X } from 'lucide-react';
import { KOTA_BANJAR_LOGO } from '../constants/lantera';
import { api } from '../lib/api';

interface LoginViewProps {
  onLocalLogin: (username: string, password: string, rememberMe: boolean) => Promise<void>;
  onGoogleLogin: () => Promise<void>;
  onAdminSetup: (username: string, password: string, displayName: string) => Promise<void>;
  authError: string | null;
  clearAuthError: () => void;
  isBusy: boolean;
}

const REMEMBER_KEY = 'lantera_remembered_username';

export const LoginView: React.FC<LoginViewProps> = ({
  onLocalLogin,
  onGoogleLogin,
  onAdminSetup,
  authError,
  clearAuthError,
  isBusy,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [showSetupForm, setShowSetupForm] = useState(false);
  const [setupUsername, setSetupUsername] = useState('Admin');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupDisplayName, setSetupDisplayName] = useState('Administrator LANTERA');

  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotUsername, setForgotUsername] = useState('');
  const [forgotContact, setForgotContact] = useState('');
  const [forgotNote, setForgotNote] = useState('');
  const [forgotStatus, setForgotStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [forgotBusy, setForgotBusy] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(REMEMBER_KEY);
      if (saved) {
        setUsername(saved);
        setRememberMe(true);
      }
    } catch {
      // ignore storage errors
    }

    api
      .getSetupStatus()
      .then((res) => {
        setNeedsAdminSetup(res.needsAdminSetup);
        if (res.adminUsernameHint) setSetupUsername(res.adminUsernameHint);
      })
      .catch(() => {
        // ignore setup probe error
      });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    try {
      if (rememberMe && username.trim()) {
        localStorage.setItem(REMEMBER_KEY, username.trim());
      } else {
        localStorage.removeItem(REMEMBER_KEY);
      }
    } catch {
      // ignore
    }
    await onLocalLogin(username.trim(), password, rememberMe);
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    await onAdminSetup(setupUsername.trim() || 'Admin', setupPassword, setupDisplayName.trim());
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotBusy(true);
    setForgotStatus(null);
    try {
      const res = await api.submitForgotPassword({
        username: forgotUsername.trim(),
        contact: forgotContact.trim(),
        note: forgotNote.trim() || undefined,
      });
      setForgotStatus({ type: 'ok', text: res.message });
      setForgotUsername('');
      setForgotContact('');
      setForgotNote('');
    } catch (err) {
      setForgotStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengirim permintaan reset sandi.',
      });
    } finally {
      setForgotBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left civic identity panel */}
      <aside className="lg:w-[54%] bg-[#0F2942] text-white flex flex-col justify-between p-8 sm:p-12 lg:p-16">
        <div>
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-lg bg-white p-1.5 flex items-center justify-center shrink-0">
              <img
                src={KOTA_BANJAR_LOGO}
                alt="Lambang Kota Banjar"
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div>
              <p className="text-xs font-medium tracking-wide text-blue-200">
                Pemerintah Kota Banjar · Kecamatan Banjar
              </p>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                LANTERA Kelurahan Mekarsari
              </h1>
            </div>
          </div>

          <div className="mt-12 max-w-xl">
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-white text-balance">
              Layanan Administrasi Terpadu yang Cepat, Transparan, dan Terlacak
            </h2>
            <p className="mt-4 text-sm sm:text-base text-slate-300 leading-relaxed">
              Ajukan surat keterangan secara mandiri dari rumah, pantau verifikasi berjenjang
              mulai dari Ketua RT, Ketua RW, dan Front Office secara real-time,
              dan terima notifikasi WhatsApp saat dokumen siap diambil.
            </p>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/15 text-xs text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
          <span>Jl. Tentara Pelajar No. 12, Banjar 46321</span>
          <span aria-hidden="true">·</span>
          <span>Telp. (0265) 744323</span>
          <span aria-hidden="true">·</span>
          <span>kelurahanmekarsari.banjarkota.go.id</span>
        </div>
      </aside>

      {/* Right login card panel */}
      <main className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <div className="mb-7">
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              {showSetupForm ? 'Aktivasi Awal Akun Admin' : 'Masuk ke LANTERA'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              {showSetupForm
                ? 'Tetapkan kata sandi pertama untuk akun Admin Kelurahan Mekarsari.'
                : 'Warga masuk menggunakan Google. Perangkat RT/RW dan petugas masuk dengan username & password.'}
            </p>
          </div>

          {needsAdminSetup && !showSetupForm && (
            <div className="mb-5 p-3.5 rounded-lg bg-amber-50 border border-amber-200 flex items-start justify-between gap-3">
              <div className="text-xs text-amber-900 leading-relaxed">
                <p className="font-semibold">Akun Admin lokal belum diaktifkan</p>
                <p className="mt-0.5">
                  Aktifkan sekali untuk membuat kata sandi login Admin, atau masuk langsung
                  dengan Google menggunakan akun resmi kelurahan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setShowSetupForm(true);
                }}
                className="shrink-0 px-3 py-1.5 text-xs font-semibold rounded-md bg-amber-700 text-white hover:bg-amber-800 whitespace-nowrap"
              >
                Aktifkan
              </button>
            </div>
          )}

          {authError && (
            <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {authError}
            </div>
          )}

          {showSetupForm ? (
            <form onSubmit={handleSetupSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Username Admin
                </label>
                <input
                  type="text"
                  required
                  value={setupUsername}
                  onChange={(e) => setSetupUsername(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Tampilan
                </label>
                <input
                  type="text"
                  required
                  value={setupDisplayName}
                  onChange={(e) => setSetupDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Password Baru (min. 5 karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={5}
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="Masukkan password Admin"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSetupForm(false)}
                  className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap"
                >
                  Kembali
                </button>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F2942] rounded-lg hover:bg-[#173a5c] disabled:opacity-60 whitespace-nowrap"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Simpan & Masuk Admin
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Official Google Sign-In button for Warga & Google Drive archive */}
              <button
                type="button"
                disabled={isBusy}
                onClick={onGoogleLogin}
                className="w-full flex items-center justify-center gap-3 px-4 py-2.5 bg-white border border-slate-300 rounded-lg text-sm font-semibold text-slate-800 hover:bg-slate-50 hover:border-slate-400 transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>Masuk menggunakan Google (Warga)</span>
              </button>

              <div className="my-6 h-px bg-slate-200" />

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Username
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Masukkan username petugas"
                      className="w-full pl-9 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan password"
                      className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span>Ingat saya</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotStatus(null);
                      setForgotOpen(true);
                    }}
                    className="font-semibold text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap"
                  >
                    Lupa sandi?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full py-2.5 px-4 bg-[#0F2942] hover:bg-[#173a5c] text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
                >
                  {isBusy ? 'Memproses...' : 'Masuk'}
                </button>
              </form>

              <p className="mt-6 text-xs text-slate-500 flex items-center justify-center gap-1.5">
                <span>Made With</span>
                <Heart className="w-3.5 h-3.5 text-red-500 fill-red-500 shrink-0" aria-label="love" />
                <span>Kelurahan Mekarsari</span>
              </p>
            </>
          )}
        </div>
      </main>

      {/* Forgot Password Modal */}
      {forgotOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-5 h-5 text-blue-700 shrink-0" />
                <h3 className="text-lg font-bold text-slate-900">Lupa Kata Sandi</h3>
              </div>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Masukkan username dan nomor WhatsApp/email aktif Anda. Permintaan reset sandi akan
              diteruskan ke Admin Kelurahan Mekarsari.
            </p>
            {forgotStatus && (
              <div
                className={`mb-4 p-3 rounded-lg text-xs border ${
                  forgotStatus.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {forgotStatus.text}
              </div>
            )}
            <form onSubmit={handleForgotSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                <input
                  type="text"
                  required
                  value={forgotUsername}
                  onChange={(e) => setForgotUsername(e.target.value)}
                  placeholder="Contoh: rt001_rw001"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nomor WhatsApp / Email Aktif
                </label>
                <input
                  type="text"
                  required
                  value={forgotContact}
                  onChange={(e) => setForgotContact(e.target.value)}
                  placeholder="0812xxxxxxxx atau email"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Keterangan Tambahan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={forgotNote}
                  onChange={(e) => setForgotNote(e.target.value)}
                  placeholder="Contoh: Ketua RT 001 RW 002 Lingkungan Sukarame"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setForgotOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={forgotBusy}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                >
                  {forgotBusy ? 'Mengirim...' : 'Kirim Permintaan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
