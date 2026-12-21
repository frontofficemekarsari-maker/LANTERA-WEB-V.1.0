import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '../lib/api';

interface WilayahOption {
  code: string;
  name: string;
  postalCode?: string;
}

interface F11AlamatKtpFieldsProps {
  formData: Record<string, string>;
  onPatch: (patch: Record<string, string>) => void;
}

function composeLine1(dusun: string, rtVal: string, rwVal: string): string {
  const parts: string[] = [];
  if (dusun.trim()) parts.push(dusun.trim());
  const rtRw: string[] = [];
  if (rtVal.trim()) rtRw.push(`RT. ${rtVal.trim().padStart(3, '0')}`);
  if (rwVal.trim()) rtRw.push(`RW. ${rwVal.trim().padStart(3, '0')}`);
  if (rtRw.length > 0) parts.push(rtRw.join(' '));
  return parts.join(' ');
}

function matchByName(options: WilayahOption[], targetName?: string): WilayahOption | undefined {
  if (!targetName) return undefined;
  const norm = targetName.trim().toLowerCase();
  if (!norm) return undefined;
  return (
    options.find((o) => o.name.toLowerCase() === norm) ||
    options.find((o) => o.name.toLowerCase().includes(norm) || norm.includes(o.name.toLowerCase()))
  );
}

export const F11AlamatKtpFields: React.FC<F11AlamatKtpFieldsProps> = ({
  formData,
  onPatch,
}) => {
  const [provinces, setProvinces] = useState<WilayahOption[]>([]);
  const [regencies, setRegencies] = useState<WilayahOption[]>([]);
  const [districts, setDistricts] = useState<WilayahOption[]>([]);
  const [villages, setVillages] = useState<WilayahOption[]>([]);

  const [loadingProv, setLoadingProv] = useState(false);
  const [loadingReg, setLoadingReg] = useState(false);
  const [loadingDist, setLoadingDist] = useState(false);
  const [loadingVill, setLoadingVill] = useState(false);

  const [offlineMode, setOfflineMode] = useState(false);

  const provCode = formData.provinsiAsalCode || '';
  const regCode = formData.kotaAsalCode || '';
  const distCode = formData.kecamatanAsalCode || '';
  const villCode = formData.desaAsalCode || '';

  // Load Provinces on mount
  useEffect(() => {
    let active = true;
    setLoadingProv(true);
    api
      .getWilayahProvinces()
      .then((res) => {
        if (!active) return;
        setProvinces(res.data || []);
        setOfflineMode(false);
      })
      .catch(() => {
        if (!active) return;
        setOfflineMode(true);
      })
      .finally(() => {
        if (active) setLoadingProv(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Auto-resolve code from legacy text provinsiAsal
  useEffect(() => {
    if (!provCode && formData.provinsiAsal && provinces.length > 0) {
      const match = matchByName(provinces, formData.provinsiAsal);
      if (match) {
        onPatch({ provinsiAsalCode: match.code, provinsiAsal: match.name });
      }
    }
  }, [provinces, provCode, formData.provinsiAsal]);

  // Load Regencies when Province changes
  useEffect(() => {
    if (!provCode) {
      setRegencies([]);
      return;
    }
    let active = true;
    setLoadingReg(true);
    api
      .getWilayahRegencies(provCode)
      .then((res) => {
        if (!active) return;
        setRegencies(res.data || []);
        setOfflineMode(false);
      })
      .catch(() => {
        if (!active) return;
        setOfflineMode(true);
      })
      .finally(() => {
        if (active) setLoadingReg(false);
      });
    return () => {
      active = false;
    };
  }, [provCode]);

  // Auto-resolve code from legacy text kotaAsal
  useEffect(() => {
    if (!regCode && formData.kotaAsal && regencies.length > 0) {
      const match = matchByName(regencies, formData.kotaAsal);
      if (match) {
        onPatch({ kotaAsalCode: match.code, kotaAsal: match.name });
      }
    }
  }, [regencies, regCode, formData.kotaAsal]);

  // Load Districts when Regency changes
  useEffect(() => {
    if (!regCode) {
      setDistricts([]);
      return;
    }
    let active = true;
    setLoadingDist(true);
    api
      .getWilayahDistricts(regCode)
      .then((res) => {
        if (!active) return;
        setDistricts(res.data || []);
        setOfflineMode(false);
      })
      .catch(() => {
        if (!active) return;
        setOfflineMode(true);
      })
      .finally(() => {
        if (active) setLoadingDist(false);
      });
    return () => {
      active = false;
    };
  }, [regCode]);

  // Auto-resolve code from legacy text kecamatanAsal
  useEffect(() => {
    if (!distCode && formData.kecamatanAsal && districts.length > 0) {
      const match = matchByName(districts, formData.kecamatanAsal);
      if (match) {
        onPatch({ kecamatanAsalCode: match.code, kecamatanAsal: match.name });
      }
    }
  }, [districts, distCode, formData.kecamatanAsal]);

  // Load Villages when District changes
  useEffect(() => {
    if (!distCode) {
      setVillages([]);
      return;
    }
    let active = true;
    setLoadingVill(true);
    api
      .getWilayahVillages(distCode)
      .then((res) => {
        if (!active) return;
        setVillages(res.data || []);
        setOfflineMode(false);
      })
      .catch(() => {
        if (!active) return;
        setOfflineMode(true);
      })
      .finally(() => {
        if (active) setLoadingVill(false);
      });
    return () => {
      active = false;
    };
  }, [distCode]);

  // Auto-resolve code from legacy text desaAsal (and backfill kodePosAsal if empty)
  useEffect(() => {
    if (villages.length === 0) return;
    if (!villCode && formData.desaAsal) {
      const match = matchByName(villages, formData.desaAsal);
      if (match) {
        onPatch({
          desaAsalCode: match.code,
          desaAsal: match.name,
          kodePosAsal: formData.kodePosAsal?.trim() || match.postalCode || '',
        });
      }
      return;
    }
    if (villCode && !formData.kodePosAsal?.trim()) {
      const current = villages.find((v) => v.code === villCode);
      if (current?.postalCode) {
        onPatch({ kodePosAsal: current.postalCode });
      }
    }
  }, [villages, villCode, formData.desaAsal, formData.kodePosAsal]);

  const handleDusunRtRw = (key: 'alamatAsalDusun' | 'alamatAsalRt' | 'alamatAsalRw', value: string) => {
    const nextDusun = key === 'alamatAsalDusun' ? value : formData.alamatAsalDusun || '';
    const nextRt = key === 'alamatAsalRt' ? value : formData.alamatAsalRt || '';
    const nextRw = key === 'alamatAsalRw' ? value : formData.alamatAsalRw || '';
    onPatch({
      [key]: value,
      alamatAsal: composeLine1(nextDusun, nextRt, nextRw),
    });
  };

  return (
    <div className="sm:col-span-2 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-800">
          Alamat Asal (Sesuai E-KTP) *
        </span>
      </div>

      {/* Baris 1: Dusun / Lingkungan, RT, RW */}
      <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
        <div className="sm:col-span-4">
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Dusun / Lingkungan *
          </label>
          <input
            type="text"
            required
            value={formData.alamatAsalDusun || ''}
            placeholder="Contoh: Sukarame / Jl. Tentara Pelajar"
            onChange={(e) => handleDusunRtRw('alamatAsalDusun', e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div className="sm:col-span-1">
          <label className="block text-xs font-semibold text-slate-700 mb-1">RT *</label>
          <input
            type="text"
            required
            inputMode="numeric"
            maxLength={3}
            value={formData.alamatAsalRt || ''}
            placeholder="001"
            onChange={(e) =>
              handleDusunRtRw('alamatAsalRt', e.target.value.replace(/[^\d]/g, ''))
            }
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div className="sm:col-span-1">
          <label className="block text-xs font-semibold text-slate-700 mb-1">RW *</label>
          <input
            type="text"
            required
            inputMode="numeric"
            maxLength={3}
            value={formData.alamatAsalRw || ''}
            placeholder="001"
            onChange={(e) =>
              handleDusunRtRw('alamatAsalRw', e.target.value.replace(/[^\d]/g, ''))
            }
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      </div>

      {/* Baris 2: Provinsi, Kabupaten/Kota, Kecamatan, Desa/Kelurahan, Kode Pos */}
      {offlineMode ? (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Provinsi *</label>
            <input
              type="text"
              required
              value={formData.provinsiAsal || ''}
              placeholder="Contoh: Jawa Barat"
              onChange={(e) => onPatch({ provinsiAsal: e.target.value, provinsiAsalCode: '' })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="sm:col-span-6">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Kabupaten / Kota *
            </label>
            <input
              type="text"
              required
              value={formData.kotaAsal || ''}
              placeholder="Contoh: Kota Banjar"
              onChange={(e) => onPatch({ kotaAsal: e.target.value, kotaAsalCode: '' })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kecamatan *</label>
            <input
              type="text"
              required
              value={formData.kecamatanAsal || ''}
              placeholder="Contoh: Banjar"
              onChange={(e) => onPatch({ kecamatanAsal: e.target.value, kecamatanAsalCode: '' })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Desa / Kelurahan *
            </label>
            <input
              type="text"
              required
              value={formData.desaAsal || ''}
              placeholder="Contoh: Mekarsari"
              onChange={(e) => onPatch({ desaAsal: e.target.value, desaAsalCode: '' })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Pos *</label>
            <input
              type="text"
              required
              inputMode="numeric"
              maxLength={5}
              value={formData.kodePosAsal || ''}
              placeholder="46321"
              onChange={(e) =>
                onPatch({ kodePosAsal: e.target.value.replace(/[^\d]/g, '').slice(0, 5) })
              }
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <p className="sm:col-span-12 text-[11px] text-amber-700">
            Daftar wilayah otomatis sedang tidak dapat diakses. Anda tetap dapat mengetik nama
            wilayah dan kode pos secara manual.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          {/* Provinsi */}
          <div className="sm:col-span-6">
            <label className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1">
              <span>Provinsi *</span>
              {loadingProv && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />}
            </label>
            <select
              required
              value={provCode}
              disabled={loadingProv}
              onChange={(e) => {
                const code = e.target.value;
                const selected = provinces.find((p) => p.code === code);
                onPatch({
                  provinsiAsalCode: code,
                  provinsiAsal: selected?.name || '',
                  kotaAsalCode: '',
                  kotaAsal: '',
                  kecamatanAsalCode: '',
                  kecamatanAsal: '',
                  desaAsalCode: '',
                  desaAsal: '',
                  kodePosAsal: '',
                });
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100"
            >
              <option value="">-- Pilih Provinsi --</option>
              {provinces.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Kabupaten / Kota */}
          <div className="sm:col-span-6">
            <label className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1">
              <span>Kabupaten / Kota *</span>
              {loadingReg && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />}
            </label>
            <select
              required
              value={regCode}
              disabled={!provCode || loadingReg}
              onChange={(e) => {
                const code = e.target.value;
                const selected = regencies.find((r) => r.code === code);
                onPatch({
                  kotaAsalCode: code,
                  kotaAsal: selected?.name || '',
                  kecamatanAsalCode: '',
                  kecamatanAsal: '',
                  desaAsalCode: '',
                  desaAsal: '',
                  kodePosAsal: '',
                });
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-400"
            >
              <option value="">
                {provCode ? '-- Pilih Kabupaten / Kota --' : 'Pilih provinsi terlebih dahulu'}
              </option>
              {regencies.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          {/* Kecamatan */}
          <div className="sm:col-span-4">
            <label className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1">
              <span>Kecamatan *</span>
              {loadingDist && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />}
            </label>
            <select
              required
              value={distCode}
              disabled={!regCode || loadingDist}
              onChange={(e) => {
                const code = e.target.value;
                const selected = districts.find((d) => d.code === code);
                onPatch({
                  kecamatanAsalCode: code,
                  kecamatanAsal: selected?.name || '',
                  desaAsalCode: '',
                  desaAsal: '',
                  kodePosAsal: '',
                });
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-400"
            >
              <option value="">
                {regCode ? '-- Pilih Kecamatan --' : 'Pilih kabupaten/kota terlebih dahulu'}
              </option>
              {districts.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          {/* Desa / Kelurahan */}
          <div className="sm:col-span-5">
            <label className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1">
              <span>Desa / Kelurahan *</span>
              {loadingVill && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />}
            </label>
            <select
              required
              value={villCode}
              disabled={!distCode || loadingVill}
              onChange={(e) => {
                const code = e.target.value;
                const selected = villages.find((v) => v.code === code);
                onPatch({
                  desaAsalCode: code,
                  desaAsal: selected?.name || '',
                  kodePosAsal: selected?.postalCode || '',
                });
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-400"
            >
              <option value="">
                {distCode ? '-- Pilih Desa / Kelurahan --' : 'Pilih kecamatan terlebih dahulu'}
              </option>
              {villages.map((v) => (
                <option key={v.code} value={v.code}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          {/* Kode Pos (otomatis terisi saat memilih Desa / Kelurahan) */}
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Kode Pos *
            </label>
            <input
              type="text"
              required
              inputMode="numeric"
              maxLength={5}
              value={formData.kodePosAsal || ''}
              placeholder={villCode ? 'Isi kode pos' : 'Otomatis'}
              onChange={(e) =>
                onPatch({ kodePosAsal: e.target.value.replace(/[^\d]/g, '').slice(0, 5) })
              }
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      )}
    </div>
  );
};
