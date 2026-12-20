import React, { useMemo, useState } from 'react';
import { FileUp, Plus, Trash2, X } from 'lucide-react';
import {
  ATTACHMENT_LABELS,
  composePelaporAlamat,
  F13_SUBTYPES,
  findRtOfficial,
  findRwOfficial,
  getLingkunganForRw,
  getRtOptionsForRw,
  getRwOptionsForLingkungan,
  LETTER_DEFINITIONS,
  LETTER_MAP,
  LINGKUNGAN_OPTIONS,
  numberToIndonesianWords,
  SIGNATORY_LIST,
  WARGA_DECLARATION_TEXT,
} from '../constants/lantera';
import { api } from '../lib/api';
import { syncApplicationToFirestore } from '../lib/firebase';
import { parseTtlValue, TtlFieldInput } from './TtlFieldInput';
import type {
  AttachmentCategory,
  F13SubType,
  FamilyMemberRow,
  LetterApplication,
  LetterCode,
  SessionUser,
  SignatoryId,
} from '../types/lantera';

interface ApplicationFormModalProps {
  user: SessionUser;
  supervisors: { username: string; displayName: string; signatoryId?: SignatoryId }[];
  editingApp?: LetterApplication | null;
  onClose: () => void;
  onSaved: (app: LetterApplication) => void;
}

const ATTACHMENT_CATEGORIES: AttachmentCategory[] = [
  'PENGANTAR_RT_RW',
  'E_KTP',
  'KARTU_KELUARGA',
  'DOKUMEN_OPSIONAL',
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export const ApplicationFormModal: React.FC<ApplicationFormModalProps> = ({
  user,
  supervisors,
  editingApp,
  onClose,
  onSaved,
}) => {
  const isResubmit = Boolean(editingApp);
  const isStaffEntry = user.role === 'FRONT_OFFICE' || user.role === 'ADMIN';

  const [letterCode, setLetterCode] = useState<LetterCode>(editingApp?.letterCode || 'F.07');
  const [f13SubType, setF13SubType] = useState<F13SubType>(editingApp?.f13SubType || 'PT');
  const [applicantName, setApplicantName] = useState(
    editingApp?.applicantName || (user.role === 'WARGA' ? user.displayName : '')
  );
  const [applicantNik, setApplicantNik] = useState(editingApp?.applicantNik || '');
  const [applicantPhone, setApplicantPhone] = useState(editingApp?.applicantPhone || user.phone || '');
  const initialLingkungan =
    editingApp?.lingkungan && LINGKUNGAN_OPTIONS.includes(editingApp.lingkungan)
      ? editingApp.lingkungan
      : getLingkunganForRw((editingApp?.rw || user.rw || '001').padStart(3, '0'));
  const initialAllowedRws = getRwOptionsForLingkungan(initialLingkungan);
  const rawInitialRw = (editingApp?.rw || user.rw || initialAllowedRws[0] || '001').padStart(3, '0');
  const initialRw = initialAllowedRws.includes(rawInitialRw)
    ? rawInitialRw
    : initialAllowedRws[0] || '001';
  const initialAllowedRts = getRtOptionsForRw(initialRw);
  const rawInitialRt = (editingApp?.rt || user.rt || '001').padStart(3, '0');
  const initialRt = initialAllowedRts.includes(rawInitialRt)
    ? rawInitialRt
    : initialAllowedRts[0] || '001';

  const [rw, setRw] = useState(initialRw);
  const [rt, setRt] = useState(initialRt);
  const [lingkungan, setLingkungan] = useState(initialLingkungan);
  const [assignedSignatoryId, setAssignedSignatoryId] = useState<SignatoryId>(
    editingApp?.assignedSignatoryId || LETTER_MAP[editingApp?.letterCode || 'F.07'].defaultSignatoryId
  );
  const [assignedSupervisorUsername, setAssignedSupervisorUsername] = useState(
    editingApp?.assignedSupervisorUsername || ''
  );

  const [formData, setFormData] = useState<Record<string, string>>(() => {
    if (editingApp) return { ...editingApp.formData };
    const def = LETTER_MAP['F.07'];
    const initial: Record<string, string> = {};
    for (const f of def.fields) {
      if (f.defaultValue) initial[f.key] = f.defaultValue;
    }
    return initial;
  });

  const [familyMembers, setFamilyMembers] = useState<FamilyMemberRow[]>(
    editingApp?.familyMembers && editingApp.familyMembers.length > 0
      ? editingApp.familyMembers
      : [{ nama: '', ttl: '', shdk: 'Kepala Keluarga', ket: '' }]
  );

  const [sameAsApplicant, setSameAsApplicant] = useState(() => {
    if (!editingApp?.applicantName) return false;
    const key = editingApp.letterCode === 'F.09' ? 'pelaporNama' : 'nama';
    return (editingApp.formData[key] || '').trim() === editingApp.applicantName.trim();
  });
  const [pelaporSameAddr, setPelaporSameAddr] = useState(
    () => editingApp?.formData?.pelaporAlamatSama === 'true'
  );
  const [pendingFiles, setPendingFiles] = useState<Partial<Record<AttachmentCategory, File>>>({});
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const currentDef = LETTER_MAP[letterCode];

  const alamatDetailField = useMemo(() => {
    return currentDef.fields.find((f) => f.key === 'alamatDetail') || null;
  }, [currentDef]);

  const visibleFields = useMemo(() => {
    return currentDef.fields.filter((f) => {
      if (f.key === 'alamatDetail') return false;
      if (currentDef.hasF13SubTypes && f.f13SubTypes) {
        return f.f13SubTypes.includes(f13SubType);
      }
      return true;
    });
  }, [currentDef, f13SubType]);

  const buildSyncedPelaporFields = (
    targetLingk: string,
    targetRt: string,
    targetRw: string,
    targetJenazahAlamat: string
  ) => {
    const cleanJenazah = (targetJenazahAlamat || '').trim();
    const dusunVal = cleanJenazah
      ? cleanJenazah.toLowerCase().includes(targetLingk.toLowerCase())
        ? cleanJenazah
        : `${cleanJenazah} Lingkungan ${targetLingk}`
      : `Lingkungan ${targetLingk}`;
    const composed = composePelaporAlamat({
      dusun: dusunVal,
      rt: targetRt,
      rw: targetRw,
      desa: 'Kelurahan Mekarsari',
      kecamatan: 'Banjar',
      kabKota: 'Kota Banjar',
      sameAsAlmarhum: true,
    });
    return {
      pelaporDusun: dusunVal,
      pelaporRt: targetRt,
      pelaporRw: targetRw,
      pelaporDesa: 'Kelurahan Mekarsari',
      pelaporKecamatan: 'Banjar',
      pelaporKabKota: 'Kota Banjar',
      pelaporAlamat: composed,
      pelaporAlamatSama: 'true',
    };
  };

  const handleLingkunganChange = (nextLingk: string) => {
    setLingkungan(nextLingk);
    const allowedRws = getRwOptionsForLingkungan(nextLingk);
    const nextRw = allowedRws.includes(rw) ? rw : allowedRws[0] || '001';
    if (nextRw !== rw) {
      setRw(nextRw);
    }
    const allowedRts = getRtOptionsForRw(nextRw);
    const nextRt = allowedRts.includes(rt) ? rt : allowedRts[0] || '001';
    if (nextRt !== rt) {
      setRt(nextRt);
    }
    if (letterCode === 'F.09' && pelaporSameAddr) {
      setFormData((prev) => ({
        ...prev,
        ...buildSyncedPelaporFields(nextLingk, nextRt, nextRw, prev.jenazahAlamat || ''),
      }));
    }
  };

  const handleRwChange = (nextRw: string) => {
    const nextLingk = getLingkunganForRw(nextRw);
    setRw(nextRw);
    setLingkungan(nextLingk);
    const allowedRts = getRtOptionsForRw(nextRw);
    const nextRt = allowedRts.includes(rt) ? rt : allowedRts[0] || '001';
    if (nextRt !== rt) {
      setRt(nextRt);
    }
    if (letterCode === 'F.09' && pelaporSameAddr) {
      setFormData((prev) => ({
        ...prev,
        ...buildSyncedPelaporFields(nextLingk, nextRt, nextRw, prev.jenazahAlamat || ''),
      }));
    }
  };

  const handleRtChange = (nextRt: string) => {
    setRt(nextRt);
    if (letterCode === 'F.09' && pelaporSameAddr) {
      setFormData((prev) => ({
        ...prev,
        ...buildSyncedPelaporFields(lingkungan, nextRt, rw, prev.jenazahAlamat || ''),
      }));
    }
  };

  const handleTogglePelaporSameAddr = (checked: boolean) => {
    setPelaporSameAddr(checked);
    if (checked) {
      setFormData((prev) => ({
        ...prev,
        ...buildSyncedPelaporFields(lingkungan, rt, rw, prev.jenazahAlamat || ''),
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        pelaporAlamatSama: 'false',
      }));
    }
  };

  const handlePelaporAddrPartChange = (
    partKey:
      | 'pelaporDusun'
      | 'pelaporRt'
      | 'pelaporRw'
      | 'pelaporDesa'
      | 'pelaporKecamatan'
      | 'pelaporKabKota',
    value: string
  ) => {
    if (pelaporSameAddr) setPelaporSameAddr(false);
    setFormData((prev) => {
      const next = {
        ...prev,
        [partKey]: value,
        pelaporAlamatSama: 'false',
      };
      next.pelaporAlamat = composePelaporAlamat({
        dusun: next.pelaporDusun,
        rt: next.pelaporRt,
        rw: next.pelaporRw,
        desa: next.pelaporDesa,
        kecamatan: next.pelaporKecamatan,
        kabKota: next.pelaporKabKota,
      });
      return next;
    });
  };

  const handleSelectLetter = (nextCode: LetterCode) => {
    setLetterCode(nextCode);
    setSameAsApplicant(false);
    setPelaporSameAddr(false);
    const def = LETTER_MAP[nextCode];
    setAssignedSignatoryId(def.defaultSignatoryId);
    const initial: Record<string, string> = {};
    for (const f of def.fields) {
      if (f.defaultValue) initial[f.key] = f.defaultValue;
    }
    setFormData(initial);
  };

  const handleApplicantNameChange = (value: string) => {
    setApplicantName(value);
    if (sameAsApplicant) {
      const targetKey = letterCode === 'F.09' ? 'pelaporNama' : 'nama';
      setFormData((prev) => ({ ...prev, [targetKey]: value }));
    }
  };

  const handleToggleSameAsApplicant = (targetKey: string, checked: boolean) => {
    setSameAsApplicant(checked);
    if (checked) {
      setFormData((prev) => ({ ...prev, [targetKey]: applicantName }));
    }
  };

  const handleFieldChange = (key: string, value: string) => {
    if ((key === 'nama' || key === 'pelaporNama') && sameAsApplicant && value !== applicantName) {
      setSameAsApplicant(false);
    }
    setFormData((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'nik' && !isResubmit) {
        setApplicantNik(value);
      }
      if (key === 'jenazahAlamat' && letterCode === 'F.09' && pelaporSameAddr) {
        Object.assign(next, buildSyncedPelaporFields(lingkungan, rt, rw, value));
      }
      if (key === 'penghasilanNominal' && letterCode === 'F.23') {
        const numeric = Number(value.replace(/[^\d]/g, ''));
        if (numeric > 0) {
          next.penghasilanTerbilang = numberToIndonesianWords(numeric);
        }
      }
      return next;
    });
  };

  const handleFilePick = (cat: AttachmentCategory, file: File | null) => {
    if (!file) return;
    const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!allowed.includes(file.type)) {
      setError('Format lampiran harus berupa PDF, JPG, atau PNG.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Ukuran setiap file lampiran maksimal 5 MB.');
      return;
    }
    setError(null);
    setPendingFiles((prev) => ({ ...prev, [cat]: file }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!declarationAccepted) {
      setError(
        'Mohon centang pernyataan kebenaran data dan peraturan perundang-undangan sebelum mengirim permohonan.'
      );
      return;
    }

    const effectiveName = (applicantName || formData.nama || formData.pelaporNama || formData.namaEntitas || '').trim();
    if (!effectiveName || !applicantPhone.trim()) {
      setError('Nama pemohon dan nomor WhatsApp aktif wajib diisi.');
      return;
    }

    for (const field of visibleFields) {
      if ((field.key === 'ttl' || field.key.endsWith('Ttl')) && field.required) {
        const parsed = parseTtlValue(formData[field.key] || '');
        if (!parsed.place || !parsed.isoDate) {
          setError(`Mohon lengkapi Tempat Lahir dan Tanggal Lahir pada kolom ${field.label}.`);
          return;
        }
      }
    }

    if (letterCode === 'F.09') {
      const missingPart =
        !formData.pelaporDusun?.trim() ||
        !formData.pelaporRt?.trim() ||
        !formData.pelaporRw?.trim() ||
        !formData.pelaporDesa?.trim() ||
        !formData.pelaporKecamatan?.trim() ||
        !formData.pelaporKabKota?.trim();
      if (missingPart) {
        setError(
          'Mohon lengkapi seluruh 6 kolom Alamat Pelapor atau centang "Sama dengan alamat Almarhum/Almarhumah".'
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      let saved: LetterApplication;
      if (isResubmit && editingApp) {
        const res = await api.resubmitApplication(editingApp.id, {
          applicantName: effectiveName,
          applicantNik: applicantNik.trim() || formData.nik || undefined,
          applicantPhone: applicantPhone.trim(),
          rt,
          rw,
          lingkungan,
          formData,
          familyMembers: currentDef.hasFamilyTable ? familyMembers : undefined,
          declarationAccepted: true,
        });
        saved = res.application;
      } else {
        const res = await api.createApplication({
          letterCode,
          letterTitle: currentDef.fullName,
          f13SubType: currentDef.hasF13SubTypes ? f13SubType : undefined,
          applicantName: effectiveName,
          applicantNik: applicantNik.trim() || formData.nik || undefined,
          applicantPhone: applicantPhone.trim(),
          rt,
          rw,
          lingkungan,
          assignedSignatoryId,
          assignedSupervisorUsername: assignedSupervisorUsername || undefined,
          formData,
          familyMembers: currentDef.hasFamilyTable ? familyMembers : undefined,
          declarationAccepted: true,
        });
        saved = res.application;
      }

      // Upload any picked attachments
      for (const cat of ATTACHMENT_CATEGORIES) {
        const file = pendingFiles[cat];
        if (!file) continue;
        const base64 = await fileToBase64(file);
        const attRes = await api.uploadAttachment(saved.id, {
          category: cat,
          fileName: file.name,
          mimeType: file.type,
          contentBase64: base64,
        });
        saved = {
          ...saved,
          attachments: [
            ...saved.attachments.filter((a) => a.category !== cat || cat === 'DOKUMEN_OPSIONAL'),
            attRes.attachment,
          ],
        };
      }

      // Best-effort compact sync to Firestore for Google-authenticated sessions
      if (user.authProvider === 'GOOGLE') {
        syncApplicationToFirestore({
          id: saved.id,
          ticketNumber: saved.ticketNumber,
          letterCode: saved.letterCode,
          letterTitle: saved.letterTitle,
          applicantUid: saved.applicantUid,
          applicantName: saved.applicantName,
          applicantPhone: saved.applicantPhone,
          rt: saved.rt,
          rw: saved.rw,
          lingkungan: saved.lingkungan,
          status: saved.status,
          source: saved.source,
          declarationAccepted: saved.declarationAccepted,
          drivePdfUrl: saved.drivePdfUrl,
        }).catch(() => {});
      }

      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan permohonan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {isResubmit
                ? `Perbaiki & Ajukan Ulang (${editingApp?.ticketNumber})`
                : isStaffEntry
                ? 'Input Permohonan Baru (Front Office)'
                : 'Ajukan Permohonan Surat Baru'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isStaffEntry && !isResubmit
                ? 'Permohonan dari Front Office langsung diteruskan ke Supervisor / Pejabat Penandatangan yang dipilih.'
                : 'Permohonan warga akan diverifikasi berjenjang mulai dari Ketua RT → Ketua RW → Front Office → Supervisor.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 p-6 space-y-6">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {/* Letter selector */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Jenis Layanan Surat
              </label>
              <select
                value={letterCode}
                disabled={isResubmit}
                onChange={(e) => handleSelectLetter(e.target.value as LetterCode)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100"
              >
                {LETTER_DEFINITIONS.map((def) => (
                  <option key={def.code} value={def.code}>
                    {def.code} — {def.fullName}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-500">{currentDef.description}</p>
            </div>

            {currentDef.hasF13SubTypes && (
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Kategori F.13 (Domisili Lembaga / Usaha / Instansi)
                </label>
                <div className="flex flex-wrap gap-2">
                  {F13_SUBTYPES.map((sub) => (
                    <button
                      key={sub.value}
                      type="button"
                      disabled={isResubmit}
                      onClick={() => setF13SubType(sub.value)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                        f13SubType === sub.value
                          ? 'bg-[#0F2942] text-white border-[#0F2942]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Wilayah & Kontak */}
          <div className="pt-4 border-t border-slate-200">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              {letterCode === 'F.09'
                ? 'Kontak Pemohon / Pelapor'
                : 'Kontak Pemohon & Wilayah Domisili'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Pemohon / Penanggung Jawab *
                </label>
                <input
                  type="text"
                  required
                  value={applicantName}
                  onChange={(e) => handleApplicantNameChange(e.target.value)}
                  placeholder="Nama sesuai E-KTP"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nomor WhatsApp Aktif (untuk notifikasi) *
                </label>
                <input
                  type="tel"
                  required
                  value={applicantPhone}
                  onChange={(e) => setApplicantPhone(e.target.value)}
                  placeholder="08xxxxxxxxxx"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              {letterCode !== 'F.09' && (
                <>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Lingkungan *
                    </label>
                    <select
                      value={lingkungan}
                      onChange={(e) => handleLingkunganChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {LINGKUNGAN_OPTIONS.map((l) => (
                        <option key={l} value={l}>
                          Lingkungan {l}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">RW *</label>
                    <select
                      value={rw}
                      onChange={(e) => handleRwChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {getRwOptionsForLingkungan(lingkungan).map((r) => (
                        <option key={r} value={r}>
                          RW {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">RT *</label>
                    <select
                      value={rt}
                      onChange={(e) => handleRtChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {getRtOptionsForRw(rw).map((r) => (
                        <option key={r} value={r}>
                          RT {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  {alamatDetailField && (
                    <div className="sm:col-span-2 lg:col-span-4">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {alamatDetailField.label}{' '}
                        <span className="font-normal text-slate-400">(Opsional)</span>
                      </label>
                      <input
                        type="text"
                        value={formData.alamatDetail || ''}
                        placeholder={alamatDetailField.placeholder || 'Contoh: Jl. Gotong Royong No. 12'}
                        onChange={(e) => handleFieldChange('alamatDetail', e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  )}
                  <div className="sm:col-span-2 lg:col-span-4 text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      Ketua RT {rt}/{rw}:{' '}
                      <strong className="text-slate-900">
                        {findRtOfficial(rw, rt)?.nama || '-'}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Ketua RW {rw}:{' '}
                      <strong className="text-slate-900">
                        {findRwOfficial(rw)?.nama || '-'}
                      </strong>
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Dynamic Letter Fields */}
          <div className="pt-4 border-t border-slate-200">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              Rincian Isi Surat ({currentDef.code})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {visibleFields.map((field) => {
                const isTtlField = field.key === 'ttl' || field.key.endsWith('Ttl');
                if (isTtlField) {
                  return (
                    <div key={`${field.key}-${field.label}`} className="sm:col-span-2">
                      <TtlFieldInput
                        label={field.label}
                        value={formData[field.key] || ''}
                        required={field.required}
                        onChange={(combined) => handleFieldChange(field.key, combined)}
                      />
                    </div>
                  );
                }
                if (letterCode === 'F.09' && field.key === 'jenazahAlamat') {
                  return (
                    <div
                      key={`${field.key}-${field.label}`}
                      className="sm:col-span-2 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
                    >
                      <span className="block text-xs font-semibold text-slate-800">
                        Alamat Lengkap Almarhum/Almarhumah *
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Lingkungan *
                          </label>
                          <select
                            value={lingkungan}
                            onChange={(e) => handleLingkunganChange(e.target.value)}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                          >
                            {LINGKUNGAN_OPTIONS.map((l) => (
                              <option key={l} value={l}>
                                Lingkungan {l}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            RW *
                          </label>
                          <select
                            value={rw}
                            onChange={(e) => handleRwChange(e.target.value)}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                          >
                            {getRwOptionsForLingkungan(lingkungan).map((r) => (
                              <option key={r} value={r}>
                                RW {r}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            RT *
                          </label>
                          <select
                            value={rt}
                            onChange={(e) => handleRtChange(e.target.value)}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                          >
                            {getRtOptionsForRw(rw).map((r) => (
                              <option key={r} value={r}>
                                RT {r}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-4">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Alamat Jalan / Dusun{' '}
                            <span className="font-normal text-slate-400">(Opsional)</span>
                          </label>
                          <input
                            type="text"
                            value={formData.jenazahAlamat || ''}
                            placeholder="Contoh: Jl. Gotong Royong No. 12"
                            onChange={(e) => handleFieldChange('jenazahAlamat', e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="sm:col-span-4 text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                          <span>
                            Ketua RT {rt}/{rw}:{' '}
                            <strong className="text-slate-900">
                              {findRtOfficial(rw, rt)?.nama || '-'}
                            </strong>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Ketua RW {rw}:{' '}
                            <strong className="text-slate-900">
                              {findRwOfficial(rw)?.nama || '-'}
                            </strong>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }
                if (letterCode === 'F.09' && field.key === 'pelaporAlamat') {
                  return (
                    <div
                      key={`${field.key}-${field.label}`}
                      className="sm:col-span-2 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800">
                          Alamat Pelapor *
                        </span>
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={pelaporSameAddr}
                            onChange={(e) => handleTogglePelaporSameAddr(e.target.checked)}
                            className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                          />
                          <span>Sama dengan alamat Almarhum/Almarhumah</span>
                        </label>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                        <div className="sm:col-span-4">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Dusun / Lingkungan *
                          </label>
                          <input
                            type="text"
                            required
                            value={formData.pelaporDusun || ''}
                            placeholder="Contoh: Sukarame / Jl. Gotong Royong"
                            onChange={(e) =>
                              handlePelaporAddrPartChange('pelaporDusun', e.target.value)
                            }
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="sm:col-span-1">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            RT *
                          </label>
                          <input
                            type="text"
                            required
                            value={formData.pelaporRt || ''}
                            placeholder="001"
                            onChange={(e) =>
                              handlePelaporAddrPartChange('pelaporRt', e.target.value)
                            }
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="sm:col-span-1">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            RW *
                          </label>
                          <input
                            type="text"
                            required
                            value={formData.pelaporRw || ''}
                            placeholder="001"
                            onChange={(e) =>
                              handlePelaporAddrPartChange('pelaporRw', e.target.value)
                            }
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Desa / Kelurahan *
                          </label>
                          <input
                            type="text"
                            required
                            value={formData.pelaporDesa || ''}
                            placeholder="Contoh: Mekarsari"
                            onChange={(e) =>
                              handlePelaporAddrPartChange('pelaporDesa', e.target.value)
                            }
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Kecamatan *
                          </label>
                          <input
                            type="text"
                            required
                            value={formData.pelaporKecamatan || ''}
                            placeholder="Contoh: Banjar"
                            onChange={(e) =>
                              handlePelaporAddrPartChange('pelaporKecamatan', e.target.value)
                            }
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Kabupaten / Kota *
                          </label>
                          <input
                            type="text"
                            required
                            value={formData.pelaporKabKota || ''}
                            placeholder="Contoh: Kota Banjar"
                            onChange={(e) =>
                              handlePelaporAddrPartChange('pelaporKabKota', e.target.value)
                            }
                            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                      </div>
                    </div>
                  );
                }
                return (
                  <div
                    key={`${field.key}-${field.label}`}
                    className={
                      field.key === 'keperluan' ||
                      field.key === 'alamatUsaha' ||
                      field.key === 'dimakamkanDi' ||
                      field.key === 'jenazahPekerjaan' ||
                      field.key === 'pelaporPekerjaan' ||
                      field.key === 'hubunganPelapor'
                        ? 'sm:col-span-2'
                        : ''
                    }
                  >
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {field.label} {field.required ? '*' : ''}
                    </label>
                    {field.type === 'select' ? (
                      <select
                        required={field.required}
                        value={formData[field.key] || ''}
                        onChange={(e) => handleFieldChange(field.key, e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="">Pilih {field.label}</option>
                        {(field.options || []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : field.type === 'textarea' ? (
                      <textarea
                        required={field.required}
                        rows={2}
                        value={formData[field.key] || ''}
                        placeholder={field.placeholder}
                        onChange={(e) => handleFieldChange(field.key, e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    ) : (
                      <input
                        type={field.type === 'number' ? 'number' : 'text'}
                        required={field.required}
                        value={formData[field.key] || ''}
                        placeholder={field.placeholder}
                        onChange={(e) => handleFieldChange(field.key, e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    )}
                    {(field.key === 'nama' || (letterCode === 'F.09' && field.key === 'pelaporNama')) && (
                      <label className="mt-1.5 inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={sameAsApplicant}
                          onChange={(e) => handleToggleSameAsApplicant(field.key, e.target.checked)}
                          className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                        />
                        <span>Sama dengan nama pemohon / penanggung jawab</span>
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* F.07 Family Members Table */}
          {currentDef.hasFamilyTable && (
            <div className="pt-4 border-t border-slate-200">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Daftar Anggota Keluarga (Lampiran Tabel F.07)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Cantumkan seluruh anggota keluarga sesuai Kartu Keluarga.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setFamilyMembers((prev) => [
                      ...prev,
                      { nama: '', ttl: '', shdk: 'Anak', ket: '' },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Anggota
                </button>
              </div>
              <div className="space-y-3">
                {familyMembers.map((row, idx) => (
                  <div
                    key={idx}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        placeholder="Nama Lengkap"
                        value={row.nama}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFamilyMembers((prev) =>
                            prev.map((m, i) => (i === idx ? { ...m, nama: val } : m))
                          );
                        }}
                        className="sm:col-span-5 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        placeholder="SHDK (cth: Istri / Anak)"
                        value={row.shdk}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFamilyMembers((prev) =>
                            prev.map((m, i) => (i === idx ? { ...m, shdk: val } : m))
                          );
                        }}
                        className="sm:col-span-3 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        placeholder="Keterangan"
                        value={row.ket}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFamilyMembers((prev) =>
                            prev.map((m, i) => (i === idx ? { ...m, ket: val } : m))
                          );
                        }}
                        className="sm:col-span-3 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                      <button
                        type="button"
                        disabled={familyMembers.length === 1}
                        onClick={() =>
                          setFamilyMembers((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="sm:col-span-1 p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 flex justify-center"
                        title="Hapus anggota"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <TtlFieldInput
                      compact
                      value={row.ttl}
                      onChange={(combined) => {
                        setFamilyMembers((prev) =>
                          prev.map((m, i) => (i === idx ? { ...m, ttl: combined } : m))
                        );
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Document Uploads */}
          <div className="pt-4 border-t border-slate-200">
            <h3 className="text-sm font-bold text-slate-900 mb-1">Unggah Dokumen Lampiran</h3>
            <p className="text-xs text-slate-500 mb-3">
              Seluruh lampiran akan digabung otomatis dengan surat siap cetak menjadi 1 file PDF saat
              diarsipkan ke Google Drive.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ATTACHMENT_CATEGORIES.map((cat) => {
                const info = ATTACHMENT_LABELS[cat];
                const picked = pendingFiles[cat];
                const existing = editingApp?.attachments.find((a) => a.category === cat);
                return (
                  <label
                    key={cat}
                    className="flex items-start gap-3 p-3 border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors"
                  >
                    <FileUp className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-900">
                        {info.label}
                        {info.required ? ' *' : ''}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {picked
                          ? `Terpilih: ${picked.name}`
                          : existing
                          ? `Tersimpan: ${existing.originalName} (klik untuk ganti)`
                          : info.hint}
                      </div>
                    </div>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      className="sr-only"
                      onChange={(e) => handleFilePick(cat, e.target.files?.[0] || null)}
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* Signatory selection for Front Office / Admin */}
          {isStaffEntry && (
            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-sm font-bold text-slate-900 mb-3">
                Pejabat Penandatangan
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pilih Pejabat Penandatangan *
                  </label>
                  <select
                    value={assignedSignatoryId}
                    onChange={(e) => setAssignedSignatoryId(e.target.value as SignatoryId)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {SIGNATORY_LIST.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                {supervisors.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Akun Supervisor (Opsional)
                    </label>
                    <select
                      value={assignedSupervisorUsername}
                      onChange={(e) => setAssignedSupervisorUsername(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="">Otomatis sesuai pejabat</option>
                      {supervisors.map((sup) => (
                        <option key={sup.username} value={sup.username}>
                          {sup.displayName} ({sup.username})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Mandatory Legal Declaration Checkbox */}
          <div className="pt-4 border-t border-slate-200">
            <label className="flex items-start gap-3 p-4 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={declarationAccepted}
                onChange={(e) => setDeclarationAccepted(e.target.checked)}
                className="mt-1 rounded border-slate-300 text-blue-700 focus:ring-blue-600 shrink-0"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                <strong className="text-slate-900 block mb-1">
                  Pernyataan Kebenaran Data & Dasar Hukum
                </strong>
                {WARGA_DECLARATION_TEXT}
              </span>
            </label>
          </div>

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0F2942] rounded-lg hover:bg-[#173a5c] disabled:opacity-60"
            >
              {submitting
                ? 'Menyimpan...'
                : isResubmit
                ? 'Kirim Perbaikan Permohonan'
                : 'Kirim Permohonan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
