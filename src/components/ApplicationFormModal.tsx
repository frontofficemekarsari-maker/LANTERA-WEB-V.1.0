import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Eye, FileUp, Loader2, Plus, Trash2, Usb, X } from 'lucide-react';
import {
  AGAMA_OPTIONS,
  composePelaporAlamat,
  F09_HUBUNGAN_PELAPOR_OPTIONS,
  F09_PENYEBAB_WAFAT_OPTIONS,
  F09_TEMPAT_WAFAT_OPTIONS,
  F13_SUBTYPES,
  findRtOfficial,
  findRwOfficial,
  formatSignatoryDropdownLabel,
  getAttachmentInfo,
  getF20StatusFromGender,
  getFullAddress,
  getLingkunganForRw,
  getRtOptionsForRw,
  getRwOptionsForLingkungan,
  isFrontOffice1Or2,
  isValidSignatoryId,
  JENIS_KELAMIN_OPTIONS,
  LETTER_DEFINITIONS,
  LETTER_MAP,
  LINGKUNGAN_OPTIONS,
  numberToIndonesianWords,
  SIGNATORY_LIST,
  STATUS_PERKAWINAN_OPTIONS,
  WARGA_DECLARATION_TEXT,
} from '../constants/lantera';
import { api, getSessionToken } from '../lib/api';
import {
  addPermohonanAttachmentMeta,
  createPermohonan,
  loadAttachmentBlob,
  resubmitPermohonan,
} from '../lib/firestoreDb';
import { CameraCaptureModal } from './CameraCaptureModal';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { DayDateFieldInput, parseDayDateValue } from './DayDateFieldInput';
import { F11AlamatKtpFields } from './F11AlamatKtpFields';
import { JenisPekerjaanInput } from './JenisPekerjaanInput';
import { parseTtlValue, TtlFieldInput } from './TtlFieldInput';
import type {
  AttachmentCategory,
  AttachmentMeta,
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

const GROUP_A_CODES: LetterCode[] = ['F.19', 'F.20', 'F.23', 'F.24', 'F.27', 'F.38'];
const F11_STYLE_CODES: LetterCode[] = ['F.11', 'F.13', 'F.28'];
const HIDE_PHONE_NIK_CODES: LetterCode[] = [
  'F.09',
  'F.13',
  'F.19',
  'F.20',
  'F.22',
  'F.23',
  'F.24',
  'F.27',
  'F.28',
  'F.38',
];
const F09_OTHER_OPTION_MAP: Record<string, string[]> = {
  hubunganPelapor: F09_HUBUNGAN_PELAPOR_OPTIONS.filter((o) => o !== 'Lainnya'),
  penyebabWafat: F09_PENYEBAB_WAFAT_OPTIONS.filter((o) => o !== 'Lainnya'),
  tempatWafat: F09_TEMPAT_WAFAT_OPTIONS.filter((o) => o !== 'Lainnya'),
};

function makeAttachmentId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `att-${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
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
  const [applicantNik, setApplicantNik] = useState(
    editingApp?.applicantNik ||
      editingApp?.formData?.nik ||
      (editingApp?.letterCode === 'F.07' ? editingApp.familyMembers?.[0]?.nik || '' : '')
  );
  const [applicantPhone, setApplicantPhone] = useState(
    editingApp ? editingApp.applicantPhone || '' : user.phone || ''
  );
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
  const rawInitialSignatory =
    editingApp?.assignedSignatoryId || LETTER_MAP[editingApp?.letterCode || 'F.07'].defaultSignatoryId;
  const [assignedSignatoryId, setAssignedSignatoryId] = useState<SignatoryId>(
    isValidSignatoryId(rawInitialSignatory) ? rawInitialSignatory : 'SEKLUR'
  );
  const [assignedSupervisorUsername, setAssignedSupervisorUsername] = useState(
    editingApp?.assignedSupervisorUsername || ''
  );
  const activeSupervisorOptions = supervisors.filter((sup) => {
    const uname = (sup.username || '').trim().toLowerCase();
    if (sup.signatoryId === 'LURAH') return false;
    if (uname === 'lurah-mekarsari' || uname === 'lurah_mekarsari' || (uname.includes('lurah') && uname.includes('mekarsari'))) {
      return false;
    }
    return true;
  });

  const [formData, setFormData] = useState<Record<string, string>>(() => {
    if (editingApp) {
      if (editingApp.letterCode === 'F.07') {
        const firstMember = editingApp.familyMembers?.[0];
        return {
          ...editingApp.formData,
          ttl: editingApp.formData?.ttl || firstMember?.ttl || '',
          ket:
            editingApp.formData?.ket === 'Tidak Aktif' || firstMember?.ket === 'Tidak Aktif'
              ? 'Tidak Aktif'
              : editingApp.formData?.ket === 'Baru' || firstMember?.ket === 'Baru'
              ? 'Baru'
              : '',
        };
      }
      if (editingApp.letterCode === 'F.20') {
        const autoStatus = getF20StatusFromGender(editingApp.formData?.jenisKelamin);
        return {
          ...editingApp.formData,
          statusJandaDuda: autoStatus || editingApp.formData?.statusJandaDuda || '',
        };
      }
      return { ...editingApp.formData };
    }
    const def = LETTER_MAP['F.07'];
    const initial: Record<string, string> = { ket: '' };
    for (const f of def.fields) {
      if (f.defaultValue) initial[f.key] = f.defaultValue;
    }
    return initial;
  });

  const [f09OtherValues, setF09OtherValues] = useState<
    Record<string, { choice: string; custom: string }>
  >(() => {
    const init: Record<string, { choice: string; custom: string }> = {};
    for (const [k, presets] of Object.entries(F09_OTHER_OPTION_MAP)) {
      const existingVal =
        editingApp?.letterCode === 'F.09' ? (editingApp.formData?.[k] || '').trim() : '';
      if (!existingVal) {
        init[k] = { choice: '', custom: '' };
      } else if (presets.includes(existingVal)) {
        init[k] = { choice: existingVal, custom: '' };
      } else {
        init[k] = { choice: 'Lainnya', custom: existingVal };
      }
    }
    return init;
  });

  const [familyMembers, setFamilyMembers] = useState<FamilyMemberRow[]>(() => {
    if (editingApp?.letterCode === 'F.07') {
      return (editingApp.familyMembers || []).slice(1).map((m) => ({
        ...m,
        ket: m.ket === 'Tidak Aktif' ? 'Tidak Aktif' : m.ket === 'Baru' ? 'Baru' : '',
      }));
    }
    if (editingApp?.familyMembers && editingApp.familyMembers.length > 0) {
      return editingApp.familyMembers.map((m) => ({
        ...m,
        ket: m.ket === 'Tidak Aktif' ? 'Tidak Aktif' : m.ket === 'Baru' ? 'Baru' : '',
      }));
    }
    return [];
  });

  const [sameAsApplicant, setSameAsApplicant] = useState(() => {
    if (!editingApp?.applicantName) return false;
    const key = editingApp.letterCode === 'F.09' ? 'pelaporNama' : 'nama';
    return (editingApp.formData[key] || '').trim() === editingApp.applicantName.trim();
  });
  const [jenazahSameAddr, setJenazahSameAddr] = useState(
    () => editingApp?.formData?.jenazahAlamatSama === 'true'
  );
  const [usahaSameAddr, setUsahaSameAddr] = useState(
    () => editingApp?.formData?.usahaAlamatSama === 'true'
  );
  const [pendingFiles, setPendingFiles] = useState<Partial<Record<AttachmentCategory, File>>>({});
  const [cameraTarget, setCameraTarget] = useState<AttachmentCategory | null>(null);
  const [usbScannerStatus, setUsbScannerStatus] = useState<'checking' | 'ready' | 'offline'>(
    'checking'
  );
  const [usbScanningCat, setUsbScanningCat] = useState<AttachmentCategory | null>(null);
  const usbScanInFlightRef = useRef(false);
  const [liveUploadedAttachments, setLiveUploadedAttachments] = useState<
    Partial<Record<AttachmentCategory, AttachmentMeta>>
  >({});
  const [removedAttachmentIds, setRemovedAttachmentIds] = useState<string[]>([]);
  const [dragOverCat, setDragOverCat] = useState<AttachmentCategory | null>(null);
  const [uploadFeedback, setUploadFeedback] = useState<{
    cat: AttachmentCategory;
    message: string;
    isError?: boolean;
  } | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    fileName: string;
    mimeType: string;
    url: string;
  } | null>(null);
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const currentDef = LETTER_MAP[letterCode];
  const hidePhoneAndNik =
    isFrontOffice1Or2(user) && HIDE_PHONE_NIK_CODES.includes(letterCode);

  const alamatDetailField = useMemo(() => {
    return currentDef.fields.find((f) => f.key === 'alamatDetail') || null;
  }, [currentDef]);

  const visibleFields = useMemo(() => {
    return currentDef.fields.filter((f) => {
      if (f.key === 'alamatDetail') return false;
      if (letterCode === 'F.22' && hidePhoneAndNik && f.key === 'anakNik') return false;
      if (currentDef.hasF13SubTypes && f.f13SubTypes) {
        return f.f13SubTypes.includes(f13SubType);
      }
      return true;
    });
  }, [currentDef, f13SubType, hidePhoneAndNik, letterCode]);

  const computeJenazahFromPelapor = (
    pelaporDusun?: string,
    pelaporRt?: string,
    pelaporRw?: string
  ) => {
    const cleanDusun = (pelaporDusun || '').trim();
    const rawRw = (pelaporRw || '').trim().replace(/[^\d]/g, '').padStart(3, '0');
    const rawRt = (pelaporRt || '').trim().replace(/[^\d]/g, '').padStart(3, '0');

    let nextLingk = lingkungan;
    const matchedLingk = LINGKUNGAN_OPTIONS.find((l) =>
      cleanDusun.toLowerCase().includes(l.toLowerCase())
    );
    if (matchedLingk) {
      nextLingk = matchedLingk;
    }

    let nextRw = rw;
    if (rawRw !== '000') {
      const rwLingk = getLingkunganForRw(rawRw);
      if (getRwOptionsForLingkungan(rwLingk).includes(rawRw)) {
        nextRw = rawRw;
        nextLingk = rwLingk;
      }
    } else if (matchedLingk) {
      const allowedRws = getRwOptionsForLingkungan(matchedLingk);
      if (!allowedRws.includes(nextRw)) {
        nextRw = allowedRws[0] || nextRw;
      }
    }

    let nextRt = rt;
    if (rawRt !== '000') {
      if (getRtOptionsForRw(nextRw).includes(rawRt)) {
        nextRt = rawRt;
      }
    } else {
      const validRts = getRtOptionsForRw(nextRw);
      if (!validRts.includes(nextRt)) {
        nextRt = validRts[0] || nextRt;
      }
    }

    const stripped = cleanDusun.replace(/^Lingkungan\s+/i, '').trim();
    const isOnlyLingkName =
      stripped.toLowerCase() === nextLingk.toLowerCase() || stripped === '';

    return {
      nextLingk,
      nextRw,
      nextRt,
      fields: {
        jenazahAlamat: isOnlyLingkName ? '' : cleanDusun,
        jenazahAlamatSama: 'true',
        pelaporAlamatSama: 'false',
      },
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
    if (letterCode === 'F.09' && jenazahSameAddr) {
      setJenazahSameAddr(false);
      setFormData((prev) => ({ ...prev, jenazahAlamatSama: 'false' }));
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
    if (letterCode === 'F.09' && jenazahSameAddr) {
      setJenazahSameAddr(false);
      setFormData((prev) => ({ ...prev, jenazahAlamatSama: 'false' }));
    }
  };

  const handleRtChange = (nextRt: string) => {
    setRt(nextRt);
    if (letterCode === 'F.09' && jenazahSameAddr) {
      setJenazahSameAddr(false);
      setFormData((prev) => ({ ...prev, jenazahAlamatSama: 'false' }));
    }
  };

  const handleToggleJenazahSameAddr = (checked: boolean) => {
    setJenazahSameAddr(checked);
    if (checked) {
      const synced = computeJenazahFromPelapor(
        formData.pelaporDusun,
        formData.pelaporRt,
        formData.pelaporRw
      );
      setLingkungan(synced.nextLingk);
      setRw(synced.nextRw);
      setRt(synced.nextRt);
      setFormData((prev) => ({
        ...prev,
        ...synced.fields,
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        jenazahAlamatSama: 'false',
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
    const next = {
      ...formData,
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
    if (
      jenazahSameAddr &&
      (partKey === 'pelaporDusun' || partKey === 'pelaporRt' || partKey === 'pelaporRw')
    ) {
      const synced = computeJenazahFromPelapor(
        next.pelaporDusun,
        next.pelaporRt,
        next.pelaporRw
      );
      setLingkungan(synced.nextLingk);
      setRw(synced.nextRw);
      setRt(synced.nextRt);
      Object.assign(next, synced.fields);
    }
    setFormData(next);
  };

  const handleSelectLetter = (nextCode: LetterCode) => {
    setLetterCode(nextCode);
    setSameAsApplicant(false);
    setJenazahSameAddr(false);
    setUsahaSameAddr(false);
    const def = LETTER_MAP[nextCode];
    setAssignedSignatoryId(
      isValidSignatoryId(def.defaultSignatoryId) ? def.defaultSignatoryId : 'SEKLUR'
    );
    const initial: Record<string, string> = nextCode === 'F.07' ? { ket: '' } : {};
    for (const f of def.fields) {
      if (f.defaultValue) initial[f.key] = f.defaultValue;
    }
    setFormData(initial);
    setF09OtherValues({
      hubunganPelapor: { choice: '', custom: '' },
      penyebabWafat: { choice: '', custom: '' },
      tempatWafat: { choice: '', custom: '' },
    });
    setFamilyMembers([]);
  };

  const handleApplicantNameChange = (value: string) => {
    setApplicantName(value);
    if (letterCode === 'F.09') {
      setFormData((prev) => ({ ...prev, pelaporNama: value }));
    } else if (
      GROUP_A_CODES.includes(letterCode) ||
      letterCode === 'F.22' ||
      letterCode === 'F.28' ||
      letterCode === 'F.11' ||
      sameAsApplicant
    ) {
      setFormData((prev) => ({ ...prev, nama: value }));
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
      if (key === 'jenazahAlamat' && letterCode === 'F.09' && jenazahSameAddr) {
        setJenazahSameAddr(false);
        next.jenazahAlamatSama = 'false';
      }
      if (key === 'alamatUsaha' && letterCode === 'F.28' && usahaSameAddr) {
        setUsahaSameAddr(false);
        next.usahaAlamatSama = 'false';
      }
      if (key === 'jenisKelamin' && letterCode === 'F.20') {
        next.statusJandaDuda = getF20StatusFromGender(value);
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

  const handleF09SelectChange = (key: string, choice: string) => {
    setF09OtherValues((prev) => {
      const currentCustom = prev[key]?.custom || '';
      const nextCustom = choice === 'Lainnya' ? currentCustom : '';
      handleFieldChange(key, choice === 'Lainnya' ? nextCustom : choice);
      return { ...prev, [key]: { choice, custom: nextCustom } };
    });
  };

  const handleF09CustomChange = (key: string, custom: string) => {
    setF09OtherValues((prev) => ({
      ...prev,
      [key]: { choice: 'Lainnya', custom },
    }));
    handleFieldChange(key, custom);
  };

  // Sinkronisasi otomatis alamat Anak (F.22 selalu mengikuti alamat Orang Tua/Wali) & Alamat Usaha (F.28)
  const currentDomisiliFull = useMemo(
    () => getFullAddress(formData.alamatDetail, lingkungan, rt, rw, false),
    [formData.alamatDetail, lingkungan, rt, rw]
  );

  useEffect(() => {
    if (letterCode === 'F.22') {
      setFormData((prev) =>
        prev.anakAlamat === currentDomisiliFull && prev.anakAlamatSama === 'true'
          ? prev
          : { ...prev, anakAlamat: currentDomisiliFull, anakAlamatSama: 'true' }
      );
    }
    if (letterCode === 'F.28' && usahaSameAddr) {
      setFormData((prev) =>
        prev.alamatUsaha === currentDomisiliFull
          ? prev
          : { ...prev, alamatUsaha: currentDomisiliFull, usahaAlamatSama: 'true' }
      );
    }
  }, [letterCode, usahaSameAddr, currentDomisiliFull]);

  const showUploadFeedback = useCallback(
    (cat: AttachmentCategory, message: string, isError = false, autoClearMs: number | null = 4500) => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
      setUploadFeedback({ cat, message, isError });
      if (autoClearMs !== null) {
        feedbackTimerRef.current = window.setTimeout(() => {
          setUploadFeedback((prev) => (prev?.cat === cat ? null : prev));
          feedbackTimerRef.current = null;
        }, autoClearMs);
      }
    },
    []
  );

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  // Optional local USB scanner health check for Front Office / Admin
  useEffect(() => {
    if (!isStaffEntry) return;
    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    setUsbScannerStatus('checking');

    fetch('http://127.0.0.1:8765/ping', {
      method: 'GET',
      signal: controller.signal,
    })
      .then((res) => {
        if (active) setUsbScannerStatus(res.ok ? 'ready' : 'offline');
      })
      .catch(() => {
        if (active) setUsbScannerStatus('offline');
      })
      .finally(() => {
        window.clearTimeout(timer);
      });

    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isStaffEntry]);

  const normalizeIncomingFile = useCallback((cat: AttachmentCategory, rawFile: File): File => {
    const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
    let mime = rawFile.type;
    if (!allowed.includes(mime)) {
      const lower = rawFile.name.toLowerCase();
      if (lower.endsWith('.pdf')) mime = 'application/pdf';
      else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mime = 'image/jpeg';
      else if (lower.endsWith('.png')) mime = 'image/png';
    }
    const ext =
      mime === 'application/pdf' ? 'pdf' : mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : '';
    const isGenericName =
      !rawFile.name ||
      rawFile.name.toLowerCase() === 'image.png' ||
      rawFile.name.toLowerCase() === 'image.jpg' ||
      rawFile.name.toLowerCase() === 'blob';

    if (ext && (isGenericName || mime !== rawFile.type)) {
      const fileName = isGenericName ? `scan_${cat.toLowerCase()}_${Date.now()}.${ext}` : rawFile.name;
      return new File([rawFile], fileName, { type: mime, lastModified: Date.now() });
    }
    return rawFile;
  }, []);

  const handleFilePick = useCallback(
    (cat: AttachmentCategory, file: File | null, sourceLabel?: string) => {
      if (!file) return false;
      const normalized = normalizeIncomingFile(cat, file);
      const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
      if (!allowed.includes(normalized.type)) {
        const msg = 'Format lampiran harus berupa PDF, JPG, atau PNG.';
        setError(msg);
        showUploadFeedback(cat, msg, true);
        return false;
      }
      if (normalized.size > 5 * 1024 * 1024) {
        const msg = 'Ukuran setiap file lampiran maksimal 5 MB.';
        setError(msg);
        showUploadFeedback(cat, msg, true);
        return false;
      }
      setError(null);
      setPendingFiles((prev) => ({ ...prev, [cat]: normalized }));
      if (sourceLabel) {
        showUploadFeedback(cat, sourceLabel);
      } else {
        setUploadFeedback((prev) => (prev?.cat === cat ? null : prev));
      }
      return true;
    },
    [normalizeIncomingFile, showUploadFeedback]
  );

  const handleUsbDirectScan = useCallback(
    async (cat: AttachmentCategory) => {
      if (usbScanInFlightRef.current || usbScanningCat) return;
      usbScanInFlightRef.current = true;
      setUsbScanningCat(cat);
      setError(null);
      showUploadFeedback(cat, 'Sedang Memindai...', false, null);

      try {
        const res = await fetch('http://127.0.0.1:8765/scan', {
          method: 'POST',
          cache: 'no-store',
        });
        if (!res.ok) {
          throw new Error(`Scanner merespons dengan status ${res.status}.`);
        }

        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        let pdfBytes: Uint8Array;

        if (contentType.includes('application/json')) {
          const json = (await res.json()) as Record<string, unknown>;
          const rawB64 = String(
            json.pdfBase64 || json.base64 || json.pdf || json.data || ''
          )
            .replace(/^data:application\/pdf;base64,/i, '')
            .replace(/\s+/g, '');
          if (!rawB64) {
            throw new Error('Respons JSON scanner tidak berisi data PDF base64.');
          }
          const binaryStr = window.atob(rawB64);
          pdfBytes = new Uint8Array(binaryStr.length);
          for (let i = 0; i < binaryStr.length; i += 1) {
            pdfBytes[i] = binaryStr.charCodeAt(i);
          }
        } else {
          if (
            contentType &&
            !contentType.includes('application/pdf') &&
            !contentType.includes('application/octet-stream')
          ) {
            throw new Error('Respons scanner bukan berupa file PDF (application/pdf).');
          }
          const buffer = await res.arrayBuffer();
          pdfBytes = new Uint8Array(buffer);
        }

        if (pdfBytes.byteLength === 0) {
          throw new Error(
            'Hasil scan kosong atau terblokir ekstensi pengunduh (seperti IDM). Pastikan dokumen ada di scanner dan nonaktifkan intersepsi IDM untuk 127.0.0.1.'
          );
        }
        if (pdfBytes.byteLength > 5 * 1024 * 1024) {
          throw new Error('Ukuran hasil scan PDF melebihi batas maksimal 5 MB.');
        }

        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        const timestamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(
          now.getHours()
        )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
        const fileName = `Scan_Dokumen_${timestamp}.pdf`;
        const arrayBufCopy = pdfBytes.slice().buffer;
        const scannedFile = new File([arrayBufCopy], fileName, {
          type: 'application/pdf',
          lastModified: Date.now(),
        });

        setUsbScannerStatus('ready');

        if (editingApp?.id) {
          showUploadFeedback(cat, 'Mengunggah hasil scan otomatis...', false, null);
          const meta: AttachmentMeta = {
            id: makeAttachmentId(),
            category: cat,
            originalName: scannedFile.name,
            mimeType: 'application/pdf',
            sizeBytes: scannedFile.size,
            uploadedAt: new Date().toISOString(),
          };
          const savedMeta = await addPermohonanAttachmentMeta(
            user,
            editingApp.id,
            meta,
            scannedFile
          );
          setPendingFiles((prev) => {
            const next = { ...prev };
            delete next[cat];
            return next;
          });
          setLiveUploadedAttachments((prev) => ({ ...prev, [cat]: savedMeta }));
          showUploadFeedback(
            cat,
            `Hasil scan (${fileName}) berhasil disimpan ke permohonan.`,
            false,
            null
          );
        } else {
          const accepted = handleFilePick(
            cat,
            scannedFile,
            `Hasil scan (${fileName}) otomatis masuk daftar unggahan & siap dikirim.`
          );
          if (accepted) {
            showUploadFeedback(
              cat,
              `Hasil scan (${fileName}) otomatis masuk daftar unggahan.`,
              false,
              null
            );
          }
        }
      } catch (err) {
        const isConnectionError =
          err instanceof TypeError ||
          (err instanceof DOMException && err.name === 'AbortError');
        if (isConnectionError) {
          setUsbScannerStatus('offline');
          showUploadFeedback(
            cat,
            'File jalankan_scanner.bat belum dijalankan atau respons diblokir browser/IDM.',
            true,
            null
          );
        } else {
          showUploadFeedback(
            cat,
            err instanceof Error
              ? err.message
              : 'Gagal memindai dokumen dari scanner lokal.',
            true,
            null
          );
        }
      } finally {
        usbScanInFlightRef.current = false;
        setUsbScanningCat(null);
      }
    },
    [editingApp, handleFilePick, showUploadFeedback, usbScanningCat, user]
  );

  const closePreview = () => {
    setPreviewDoc((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  const openPickedPreview = (cat: AttachmentCategory, file: File) => {
    if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
    const url = URL.createObjectURL(file);
    setPreviewDoc({
      title: getAttachmentInfo(cat, letterCode).label,
      fileName: file.name,
      mimeType: file.type,
      url,
    });
  };

  const openExistingPreview = async (cat: AttachmentCategory, att: AttachmentMeta) => {
    if (!editingApp) return;
    try {
      let blob = await loadAttachmentBlob(editingApp.id, att.id, att.mimeType);
      if (!blob && getSessionToken()) {
        blob = await api.fetchAttachmentBlob(editingApp.id, att.id).catch(() => null);
      }
      if (!blob) {
        throw new Error(
          'Dokumen ini diunggah sebelum penyimpanan cloud aktif sehingga tidak dapat dipratinjau. Silakan unggah ulang file tersebut.'
        );
      }
      if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
      const url = URL.createObjectURL(blob);
      setPreviewDoc({
        title: getAttachmentInfo(cat, letterCode).label,
        fileName: att.originalName,
        mimeType: blob.type || att.mimeType,
        url,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat pratinjau dokumen lampiran.'
      );
    }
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
    if (!effectiveName) {
      setError('Nama pemohon wajib diisi.');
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
      if (!hidePhoneAndNik && !formData.pelaporNik?.trim()) {
        setError('NIK Pelapor wajib diisi.');
        return;
      }
      if (!(formData.hubunganPelapor || '').trim()) {
        setError(
          f09OtherValues.hubunganPelapor?.choice === 'Lainnya'
            ? 'Mohon isi Hubungan dengan Almarhum/Almarhumah secara manual.'
            : 'Mohon pilih Hubungan dengan Almarhum/Almarhumah.'
        );
        return;
      }
      if (!(formData.tempatWafat || '').trim()) {
        setError(
          f09OtherValues.tempatWafat?.choice === 'Lainnya'
            ? 'Mohon isi tempat Meninggal Di secara manual.'
            : 'Mohon pilih tempat Meninggal Di.'
        );
        return;
      }
      if (!(formData.penyebabWafat || '').trim()) {
        setError(
          f09OtherValues.penyebabWafat?.choice === 'Lainnya'
            ? 'Mohon isi penyebab kematian (Dikarenakan) secara manual.'
            : 'Mohon pilih penyebab kematian (Dikarenakan).'
        );
        return;
      }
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
      if (!parseDayDateValue(formData.hariTanggalWafat || '').isoDate) {
        setError('Mohon pilih Tanggal Meninggal pada kolom Hari / Tanggal Meninggal.');
        return;
      }
    }

    if (letterCode === 'F.11') {
      const missingAsal =
        !formData.alamatAsalDusun?.trim() ||
        !formData.alamatAsalRt?.trim() ||
        !formData.alamatAsalRw?.trim() ||
        !formData.provinsiAsal?.trim() ||
        !formData.kotaAsal?.trim() ||
        !formData.kecamatanAsal?.trim() ||
        !formData.desaAsal?.trim() ||
        !formData.kodePosAsal?.trim();
      if (missingAsal) {
        setError('Mohon lengkapi seluruh kolom Alamat Asal (Sesuai E-KTP) termasuk Kode Pos.');
        return;
      }
    }

    if (
      letterCode === 'F.07' ||
      (!hidePhoneAndNik && (letterCode === 'F.28' || GROUP_A_CODES.includes(letterCode)))
    ) {
      if (!applicantNik.trim() && !(formData.nik || '').trim()) {
        setError('NIK pemohon wajib diisi.');
        return;
      }
    }

    if (letterCode === 'F.07') {
      if (formData.ket !== 'Baru' && formData.ket !== 'Tidak Aktif') {
        setError('Mohon pilih Keterangan (Baru atau Tidak Aktif) pada data pemohon.');
        return;
      }
      const parsedApplicantTtl = parseTtlValue(formData.ttl || '');
      if (!parsedApplicantTtl.place || !parsedApplicantTtl.isoDate) {
        setError('Mohon lengkapi Tempat Lahir dan Pilih Tanggal Lahir pada data pemohon.');
        return;
      }
      const invalidMember = familyMembers.find(
        (m) => m.nama.trim() && m.ket !== 'Baru' && m.ket !== 'Tidak Aktif'
      );
      if (invalidMember) {
        setError('Mohon pilih Keterangan (Baru atau Tidak Aktif) untuk setiap anggota keluarga.');
        return;
      }
    }

    if (letterCode === 'F.22') {
      const parsedParentTtl = parseTtlValue(formData.ttl || '');
      if (!parsedParentTtl.place || !parsedParentTtl.isoDate) {
        setError('Mohon lengkapi Tempat Lahir dan Tanggal Lahir pada Data Orang Tua / Wali.');
        return;
      }
      const parsedChildTtl = parseTtlValue(formData.anakTtl || '');
      if (!parsedChildTtl.place || !parsedChildTtl.isoDate) {
        setError('Mohon lengkapi Tempat Lahir dan Tanggal Lahir pada Data Anak.');
        return;
      }
    }

    if (isStaffEntry && !isResubmit && !assignedSupervisorUsername.trim()) {
      setError('Pejabat Verifikator wajib dipilih sebelum mengirim permohonan.');
      return;
    }

    setSubmitting(true);
    try {
      const applicantKet =
        formData.ket === 'Tidak Aktif' ? 'Tidak Aktif' : formData.ket === 'Baru' ? 'Baru' : '';
      const resolvedNik = (applicantNik.trim() || formData.nik || '').trim();
      const baseFormData: Record<string, string> =
        letterCode === 'F.07'
          ? {
              ...formData,
              nik: applicantNik.trim(),
              ttl: (formData.ttl || '').trim(),
              ket: applicantKet,
              sifat: 'Penting',
              lampiran: '1 (satu) berkas',
              perihal: 'Pengantar Permohonan Usulan Kepesertaan PBI JKN',
            }
          : formData;
      const submitFormData =
        letterCode === 'F.09'
          ? {
              ...baseFormData,
              pelaporNama: effectiveName,
              pelaporNik: hidePhoneAndNik
                ? editingApp?.formData?.pelaporNik || ''
                : (formData.pelaporNik || '').trim(),
              hubunganPelapor: (formData.hubunganPelapor || '').trim(),
              tempatWafat: (formData.tempatWafat || '').trim(),
              penyebabWafat: (formData.penyebabWafat || '').trim(),
              pelaporAlamatSama: 'false',
            }
          : letterCode === 'F.20'
          ? {
              ...baseFormData,
              nama: effectiveName,
              nik: hidePhoneAndNik ? editingApp?.formData?.nik || '' : resolvedNik,
              statusPerkawinan: (formData.statusPerkawinan || '').trim(),
              statusJandaDuda:
                getF20StatusFromGender(formData.jenisKelamin) ||
                formData.statusJandaDuda ||
                '',
            }
          : letterCode === 'F.11' ||
            letterCode === 'F.28' ||
            GROUP_A_CODES.includes(letterCode)
          ? {
              ...baseFormData,
              nama: effectiveName,
              nik: hidePhoneAndNik ? editingApp?.formData?.nik || '' : resolvedNik,
            }
          : letterCode === 'F.22'
          ? {
              ...baseFormData,
              nama: effectiveName,
              anakAlamat: currentDomisiliFull,
              anakAlamatSama: 'true',
            }
          : letterCode === 'F.13'
          ? {
              ...baseFormData,
              nik: hidePhoneAndNik ? editingApp?.formData?.nik || '' : resolvedNik,
            }
          : baseFormData;
      const syncedAlamat = formData.alamatDetail?.trim()
        ? getFullAddress(formData.alamatDetail, lingkungan, rt, rw, false)
        : '';
      const submitFamilyMembers = currentDef.hasFamilyTable
        ? [
            {
              nama: effectiveName,
              nik: applicantNik.trim(),
              ttl: (formData.ttl || '').trim(),
              alamat: syncedAlamat,
              shdk: '',
              ket: applicantKet,
            },
            ...familyMembers
              .filter((m) => m.nama.trim())
              .map((m) => ({
                ...m,
                alamat: syncedAlamat,
                ket: m.ket === 'Tidak Aktif' ? 'Tidak Aktif' : m.ket === 'Baru' ? 'Baru' : '',
              })),
          ]
        : undefined;
      let saved: LetterApplication;
      const pendingAttachments: { meta: AttachmentMeta; blob: File }[] = [];
      for (const cat of ATTACHMENT_CATEGORIES) {
        const file = pendingFiles[cat];
        if (!file) continue;
        pendingAttachments.push({
          meta: {
            id: makeAttachmentId(),
            category: cat,
            originalName: file.name,
            mimeType: file.type || 'application/octet-stream',
            sizeBytes: file.size,
            uploadedAt: new Date().toISOString(),
          },
          blob: file,
        });
      }

      if (isResubmit && editingApp) {
        const baseAttachments = editingApp.attachments.filter(
          (a) => !removedAttachmentIds.includes(a.id)
        );
        const liveValues = Object.values(liveUploadedAttachments).filter(
          (a): a is AttachmentMeta => Boolean(a) && !removedAttachmentIds.includes(a.id)
        );
        let mergedAttachments: AttachmentMeta[] = [...baseAttachments];
        for (const live of liveValues) {
          if (mergedAttachments.some((a) => a.id === live.id)) continue;
          if (live.category !== 'DOKUMEN_OPSIONAL') {
            mergedAttachments = mergedAttachments.filter((a) => a.category !== live.category);
          }
          mergedAttachments.push(live);
        }
        for (const entry of pendingAttachments) {
          if (entry.meta.category !== 'DOKUMEN_OPSIONAL') {
            mergedAttachments = mergedAttachments.filter((a) => a.category !== entry.meta.category);
          }
          mergedAttachments.push(entry.meta);
        }

        saved = await resubmitPermohonan(
          user,
          editingApp.id,
          {
            applicantName: effectiveName,
            applicantNik: hidePhoneAndNik
              ? editingApp.applicantNik || undefined
              : applicantNik.trim() || formData.nik || undefined,
            applicantPhone: hidePhoneAndNik
              ? editingApp.applicantPhone || ''
              : applicantPhone.trim(),
            rt,
            rw,
            lingkungan,
            formData: submitFormData,
            familyMembers: submitFamilyMembers,
            declarationAccepted: true,
          },
          {
            attachments: mergedAttachments,
            newAttachmentBlobs: pendingAttachments.map((entry) => ({
              id: entry.meta.id,
              blob: entry.blob,
            })),
          }
        );
      } else {
        saved = await createPermohonan(
          user,
          {
            letterCode,
            letterTitle: currentDef.fullName,
            f13SubType: currentDef.hasF13SubTypes ? f13SubType : undefined,
            applicantName: effectiveName,
            applicantNik: hidePhoneAndNik
              ? undefined
              : applicantNik.trim() || formData.nik || undefined,
            applicantPhone: hidePhoneAndNik ? '' : applicantPhone.trim(),
            rt,
            rw,
            lingkungan,
            assignedSignatoryId,
            assignedSupervisorUsername: assignedSupervisorUsername || undefined,
            formData: submitFormData,
            familyMembers: submitFamilyMembers,
            declarationAccepted: true,
          },
          { pendingAttachments }
        );
      }

      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan permohonan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="w-[96vw] max-w-6xl bg-white border border-slate-200 rounded-xl flex flex-col max-h-[94vh] shadow-xl">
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
              {isResubmit && editingApp
                ? (() => {
                    const rawRole = String(editingApp.rejectedByRole || '').trim();
                    const target =
                      rawRole === 'RT' || editingApp.status === 'REJECTED_BY_RT'
                        ? 'Ketua RT'
                        : rawRole === 'RW' || editingApp.status === 'REJECTED_BY_RW'
                        ? 'Ketua RW'
                        : rawRole === 'FRONT_OFFICE' || editingApp.status === 'REJECTED_BY_FO'
                        ? 'Front Office'
                        : rawRole === 'SUPERVISOR' ||
                          editingApp.status === 'REJECTED_BY_SUPERVISOR'
                        ? 'Supervisor'
                        : 'pihak verifikator sebelumnya';
                    return `Setelah disimpan, berkas akan langsung diteruskan kembali ke ${target} untuk diverifikasi ulang.`;
                  })()
                : isStaffEntry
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
          {isResubmit && editingApp && editingApp.status.startsWith('REJECTED') && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-1">
              {(() => {
                const rawRole = String(editingApp.rejectedByRole || '').trim();
                const rejector =
                  rawRole === 'RT' || editingApp.status === 'REJECTED_BY_RT'
                    ? 'Ketua RT'
                    : rawRole === 'RW' || editingApp.status === 'REJECTED_BY_RW'
                    ? 'Ketua RW'
                    : rawRole === 'FRONT_OFFICE' || editingApp.status === 'REJECTED_BY_FO'
                    ? 'Front Office'
                    : rawRole === 'SUPERVISOR' || editingApp.status === 'REJECTED_BY_SUPERVISOR'
                    ? 'Supervisor'
                    : 'Verifikator';
                return (
                  <>
                    <div className="font-bold">Catatan Perbaikan dari {rejector}</div>
                    <p className="leading-relaxed whitespace-pre-wrap break-words">
                      {editingApp.rejectionReason?.trim() ||
                        'Silakan periksa kembali data isian dan dokumen lampiran Anda sebelum mengajukan ulang.'}
                    </p>
                    <p className="text-[11px] text-amber-800">
                      Berkas hasil perbaikan akan langsung dikirim kembali ke{' '}
                      <strong>{rejector}</strong> tanpa mengulang dari tahap sebelumnya.
                    </p>
                  </>
                );
              })()}
            </div>
          )}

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
              {letterCode === 'F.22'
                ? 'Data Orang Tua / Wali'
                : letterCode === 'F.09'
                ? 'Identitas & Kontak Pemohon / Pelapor'
                : 'Identitas & Kontak Pemohon'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div
                className={
                  hidePhoneAndNik ? 'sm:col-span-2 lg:col-span-4' : 'sm:col-span-2'
                }
              >
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {letterCode === 'F.22'
                    ? 'Nama Orang Tua / Wali *'
                    : letterCode === 'F.28'
                    ? 'Nama Pemilik Usaha / Pemohon *'
                    : 'Nama Pemohon / Penanggung Jawab *'}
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
              {!hidePhoneAndNik && (
                <div
                  className={
                    F11_STYLE_CODES.includes(letterCode) || GROUP_A_CODES.includes(letterCode)
                      ? 'sm:col-span-1'
                      : 'sm:col-span-2'
                  }
                >
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nomor WhatsApp <span className="font-normal text-slate-400">(Opsional)</span>
                  </label>
                  <input
                    type="tel"
                    value={applicantPhone}
                    onChange={(e) => setApplicantPhone(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}
              {letterCode === 'F.09' && (
                <>
                  <div
                    className={`sm:col-span-2 lg:col-span-4 grid grid-cols-1 ${
                      hidePhoneAndNik ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
                    } gap-4`}
                  >
                    {!hidePhoneAndNik && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          NIK Pelapor *
                        </label>
                        <input
                          type="text"
                          required
                          inputMode="numeric"
                          maxLength={16}
                          value={formData.pelaporNik || ''}
                          onChange={(e) => {
                            const val = e.target.value.replace(/[^\d]/g, '');
                            handleFieldChange('pelaporNik', val);
                          }}
                          placeholder="16 digit NIK sesuai E-KTP"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    )}
                    <div>
                      <JenisPekerjaanInput
                        label="Pekerjaan Pelapor"
                        required
                        value={formData.pelaporPekerjaan || ''}
                        onChange={(val) => handleFieldChange('pelaporPekerjaan', val)}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Hubungan dengan Almarhum/Almarhumah *
                      </label>
                      <select
                        required
                        value={f09OtherValues.hubunganPelapor?.choice || ''}
                        onChange={(e) =>
                          handleF09SelectChange('hubunganPelapor', e.target.value)
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="">Pilih Hubungan Pelapor</option>
                        {F09_HUBUNGAN_PELAPOR_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                      {f09OtherValues.hubunganPelapor?.choice === 'Lainnya' && (
                        <input
                          type="text"
                          required
                          value={f09OtherValues.hubunganPelapor?.custom || ''}
                          onChange={(e) =>
                            handleF09CustomChange('hubunganPelapor', e.target.value)
                          }
                          placeholder="Sebutkan hubungan dengan almarhum/almarhumah"
                          className="mt-2 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      )}
                    </div>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-4">
                    <TtlFieldInput
                      label="Tempat / Tgl. Lahir Pelapor"
                      value={formData.pelaporTtl || ''}
                      required
                      onChange={(combined) => handleFieldChange('pelaporTtl', combined)}
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-4 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">
                        Alamat Pelapor *
                      </span>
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
                          placeholder="Contoh: Kelurahan Mekarsari"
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
                          placeholder="Contoh: Kecamatan Banjar"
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
                </>
              )}
              {letterCode === 'F.07' && (
                <>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      NIK *
                    </label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      maxLength={16}
                      value={applicantNik}
                      onChange={(e) => {
                        const val = e.target.value.replace(/[^\d]/g, '');
                        setApplicantNik(val);
                        handleFieldChange('nik', val);
                      }}
                      placeholder="16 digit NIK sesuai E-KTP"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Keterangan *
                    </label>
                    <select
                      required
                      value={formData.ket || ''}
                      onChange={(e) => handleFieldChange('ket', e.target.value)}
                      className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                        formData.ket ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      <option value="">Baru / Tidak Aktif</option>
                      <option value="Baru" className="text-slate-900">
                        Baru
                      </option>
                      <option value="Tidak Aktif" className="text-slate-900">
                        Tidak Aktif
                      </option>
                    </select>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-4">
                    <TtlFieldInput
                      label="Tempat & Tanggal Lahir"
                      value={formData.ttl || ''}
                      required
                      onChange={(combined) => handleFieldChange('ttl', combined)}
                    />
                  </div>
                </>
              )}
              {(F11_STYLE_CODES.includes(letterCode) || GROUP_A_CODES.includes(letterCode)) &&
                !hidePhoneAndNik && (
                <div className="sm:col-span-1">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {letterCode === 'F.28' ? 'NIK Pemilik *' : 'NIK *'}
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    maxLength={16}
                    value={applicantNik}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^\d]/g, '');
                      setApplicantNik(val);
                      handleFieldChange('nik', val);
                    }}
                    placeholder="16 digit NIK sesuai E-KTP"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}
              {letterCode === 'F.22' && (
                <>
                  <div className="sm:col-span-2 lg:col-span-4">
                    <TtlFieldInput
                      label="Tempat / Tgl. Lahir Orang Tua"
                      value={formData.ttl || ''}
                      required
                      onChange={(combined) => handleFieldChange('ttl', combined)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Jenis Kelamin Orang Tua *
                    </label>
                    <select
                      required
                      value={formData.jenisKelamin || ''}
                      onChange={(e) => handleFieldChange('jenisKelamin', e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="">Pilih Jenis Kelamin</option>
                      {JENIS_KELAMIN_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Agama Orang Tua *
                    </label>
                    <select
                      required
                      value={formData.agama || ''}
                      onChange={(e) => handleFieldChange('agama', e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="">Pilih Agama</option>
                      {AGAMA_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Status Perkawinan *
                    </label>
                    <select
                      required
                      value={formData.statusPerkawinan || ''}
                      onChange={(e) => handleFieldChange('statusPerkawinan', e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="">Pilih Status</option>
                      {STATUS_PERKAWINAN_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <JenisPekerjaanInput
                      label="Pekerjaan Orang Tua"
                      required
                      value={formData.pekerjaan || ''}
                      onChange={(val) => handleFieldChange('pekerjaan', val)}
                    />
                  </div>
                </>
              )}
              {letterCode !== 'F.09' &&
                !F11_STYLE_CODES.includes(letterCode) &&
                !GROUP_A_CODES.includes(letterCode) && (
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
                        {letterCode === 'F.22'
                          ? 'Alamat Jalan / Dusun Orang Tua / Wali'
                          : alamatDetailField.label}{' '}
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
              {/* Kolom isian surat digabung langsung ke Identitas & Kontak Pemohon (kecuali F.22 yang dipisah Data Anak) */}
              {letterCode !== 'F.07' && letterCode !== 'F.22' && (
                <div className="sm:col-span-2 lg:col-span-4 grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 mt-1 border-t border-slate-200">
                  {letterCode === 'F.09' && (
                    <div className="sm:col-span-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        Data Almarhum / Almarhumah
                      </h3>
                    </div>
                  )}
                  {letterCode !== 'F.09' && (
                    <div className="sm:col-span-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        Rincian Data Surat ({letterCode})
                      </h3>
                    </div>
                  )}
                  {visibleFields.map((field) => {
                if (
                  letterCode === 'F.09' &&
                  (field.key === 'pelaporNama' ||
                    field.key === 'pelaporNik' ||
                    field.key === 'pelaporTtl' ||
                    field.key === 'pelaporPekerjaan' ||
                    field.key === 'pelaporAlamat' ||
                    field.key === 'hubunganPelapor')
                ) {
                  return null;
                }
                if (
                  (GROUP_A_CODES.includes(letterCode) || letterCode === 'F.28') &&
                  (field.key === 'nama' || field.key === 'nik')
                ) {
                  return null;
                }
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
                if (
                  letterCode === 'F.11' &&
                  (field.key === 'nama' ||
                    field.key === 'nik' ||
                    field.key === 'desaAsal' ||
                    field.key === 'kecamatanAsal' ||
                    field.key === 'kotaAsal' ||
                    field.key === 'provinsiAsal')
                ) {
                  return null;
                }
                if (letterCode === 'F.11' && field.key === 'alamatAsal') {
                  return (
                    <React.Fragment key="f11-alamat-block">
                      <F11AlamatKtpFields
                        formData={formData}
                        onPatch={(patch) => setFormData((prev) => ({ ...prev, ...patch }))}
                      />
                      <div className="sm:col-span-2 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                        <span className="block text-xs font-semibold text-slate-800">
                          Alamat Domisili (Kelurahan Mekarsari) *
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
                              {alamatDetailField?.label || 'Alamat Jalan / Dusun Domisili'}{' '}
                              <span className="font-normal text-slate-400">(Opsional)</span>
                            </label>
                            <input
                              type="text"
                              value={formData.alamatDetail || ''}
                              placeholder={
                                alamatDetailField?.placeholder || 'Contoh: Jl. Gotong Royong No. 12'
                              }
                              onChange={(e) => handleFieldChange('alamatDetail', e.target.value)}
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
                    </React.Fragment>
                  );
                }
                if (letterCode === 'F.09' && field.key === 'hariTanggalWafat') {
                  return (
                    <React.Fragment key={`${field.key}-${field.label}`}>
                      <div className="sm:col-span-2 pt-3 border-t border-slate-200">
                        <h3 className="text-sm font-bold text-slate-900">
                          Keterangan Kematian
                        </h3>
                      </div>
                      <div className="sm:col-span-2">
                        <DayDateFieldInput
                          dayLabel="Hari Meninggal"
                          dateLabel="Tanggal Meninggal"
                          value={formData[field.key] || ''}
                          required={field.required}
                          onChange={(combined) => handleFieldChange(field.key, combined)}
                        />
                      </div>
                    </React.Fragment>
                  );
                }
                if (letterCode === 'F.09' && field.key === 'jenazahAlamat') {
                  return (
                    <div
                      key={`${field.key}-${field.label}`}
                      className="sm:col-span-2 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800">
                          Alamat Lengkap Almarhum/Almarhumah *
                        </span>
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={jenazahSameAddr}
                            onChange={(e) => handleToggleJenazahSameAddr(e.target.checked)}
                            className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                          />
                          <span>Sama dengan alamat Pelapor</span>
                        </label>
                      </div>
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
                const domisiliTriggerKey = letterCode === 'F.28' ? 'alamatUsaha' : 'keperluan';
                const domisiliBoxElement =
                  (GROUP_A_CODES.includes(letterCode) ||
                    letterCode === 'F.13' ||
                    letterCode === 'F.28') &&
                  field.key === domisiliTriggerKey ? (
                    <div
                      key={`${letterCode}-domisili-box`}
                      className="sm:col-span-2 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
                    >
                      <span className="block text-xs font-semibold text-slate-800">
                        {letterCode === 'F.13'
                          ? 'Alamat Domisili Lembaga / Usaha (Kelurahan Mekarsari) *'
                          : letterCode === 'F.28'
                          ? 'Alamat Domisili Pemilik (Kelurahan Mekarsari) *'
                          : 'Alamat Domisili (Kelurahan Mekarsari) *'}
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
                            {alamatDetailField?.label || 'Alamat Jalan / Dusun'}{' '}
                            <span className="font-normal text-slate-400">(Opsional)</span>
                          </label>
                          <input
                            type="text"
                            value={formData.alamatDetail || ''}
                            placeholder={
                              alamatDetailField?.placeholder || 'Contoh: Jl. Gotong Royong No. 12'
                            }
                            onChange={(e) => handleFieldChange('alamatDetail', e.target.value)}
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
                  ) : null;

                const isFullRowField =
                  field.key === 'keperluan' ||
                  field.key === 'perihal' ||
                  field.key === 'alamatUsaha' ||
                  field.key === 'anakAlamat' ||
                  field.key === 'jenazahPekerjaan' ||
                  (letterCode === 'F.13' && f13SubType === 'SEKOLAH' && field.key === 'namaEntitas') ||
                  (letterCode === 'F.19' && field.key === 'pekerjaan') ||
                  (letterCode === 'F.23' && field.key === 'pekerjaan') ||
                  (letterCode === 'F.24' && field.key === 'bidangUsaha') ||
                  (letterCode === 'F.28' && field.key === 'bidangUsaha');
                return (
                  <React.Fragment key={`${field.key}-${field.label}`}>
                    {domisiliBoxElement}
                    <div className={isFullRowField ? 'sm:col-span-2' : ''}>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          {field.label} {field.required ? '*' : ''}
                        </label>
                        {letterCode === 'F.28' && field.key === 'alamatUsaha' && (
                          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={usahaSameAddr}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setUsahaSameAddr(checked);
                                setFormData((prev) => ({
                                  ...prev,
                                  usahaAlamatSama: checked ? 'true' : 'false',
                                  ...(checked ? { alamatUsaha: currentDomisiliFull } : {}),
                                }));
                              }}
                              className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                            />
                            <span>Sama dengan alamat pemilik</span>
                          </label>
                        )}
                      </div>
                      {field.key === 'pekerjaan' ||
                      field.key === 'jenazahPekerjaan' ||
                      field.key === 'pelaporPekerjaan' ? (
                        <JenisPekerjaanInput
                          required={field.required}
                          value={formData[field.key] || ''}
                          onChange={(val) => handleFieldChange(field.key, val)}
                        />
                      ) : letterCode === 'F.09' &&
                        (field.key === 'tempatWafat' || field.key === 'penyebabWafat') ? (
                        <>
                          <select
                            required={field.required}
                            value={f09OtherValues[field.key]?.choice || ''}
                            onChange={(e) =>
                              handleF09SelectChange(field.key, e.target.value)
                            }
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                          >
                            <option value="">Pilih {field.label}</option>
                            {(field.options || []).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                          {f09OtherValues[field.key]?.choice === 'Lainnya' && (
                            <input
                              type="text"
                              required={field.required}
                              value={f09OtherValues[field.key]?.custom || ''}
                              onChange={(e) =>
                                handleF09CustomChange(field.key, e.target.value)
                              }
                              placeholder={
                                field.key === 'tempatWafat'
                                  ? 'Sebutkan tempat meninggal lainnya'
                                  : 'Sebutkan penyebab meninggal lainnya'
                              }
                              className="mt-2 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          )}
                        </>
                      ) : field.type === 'select' ? (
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
                          inputMode={field.key === 'anakNik' ? 'numeric' : undefined}
                          maxLength={field.key === 'anakNik' ? 16 : undefined}
                          value={formData[field.key] || ''}
                          placeholder={
                            field.key === 'anakNik'
                              ? '16 digit NIK sesuai KK / E-KTP'
                              : field.placeholder
                          }
                          onChange={(e) =>
                            handleFieldChange(
                              field.key,
                              field.key === 'anakNik'
                                ? e.target.value.replace(/[^\d]/g, '')
                                : e.target.value
                            )
                          }
                          className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                            field.key === 'anakNik' ? 'font-mono' : ''
                          }`}
                        />
                      )}
                      {field.key === 'nama' && (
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
                    {letterCode === 'F.20' && field.key === 'statusPerkawinan' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Status Keterangan (Otomatis)
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={
                            getF20StatusFromGender(formData.jenisKelamin) ||
                            formData.statusJandaDuda ||
                            ''
                          }
                          placeholder="Otomatis dari Jenis Kelamin (DUDA / JANDA)"
                          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-100 text-slate-800 font-bold cursor-not-allowed"
                        />
                      </div>
                    )}
                  </React.Fragment>
                );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* F.22: Data Anak & Keperluan */}
          {letterCode === 'F.22' && (
            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-sm font-bold text-slate-900 mb-3">
                Data Anak &amp; Keperluan (F.22)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[...visibleFields]
                  .filter(
                    (f) =>
                      f.key !== 'nama' &&
                      f.key !== 'ttl' &&
                      f.key !== 'jenisKelamin' &&
                      f.key !== 'agama' &&
                      f.key !== 'statusPerkawinan' &&
                      f.key !== 'pekerjaan'
                  )
                  .sort((a, b) => {
                    const order = [
                      'anakNama',
                      'anakNik',
                      'anakJk',
                      'anakTtl',
                      'keperluan',
                    ];
                    const ia = order.indexOf(a.key);
                    const ib = order.indexOf(b.key);
                    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
                  })
                  .map((field) => {
                  if (field.key === 'anakTtl') {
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
                  const isNumericNikField = field.key === 'anakNik';
                  return (
                    <div
                      key={`${field.key}-${field.label}`}
                      className={
                        field.key === 'keperluan' || field.key === 'anakNama'
                          ? 'sm:col-span-2'
                          : ''
                      }
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          {field.label} {field.required ? '*' : ''}
                        </label>
                      </div>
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
                          inputMode={isNumericNikField ? 'numeric' : undefined}
                          maxLength={isNumericNikField ? 16 : undefined}
                          value={formData[field.key] || ''}
                          placeholder={
                            isNumericNikField ? '16 digit NIK sesuai KK / E-KTP' : field.placeholder
                          }
                          onChange={(e) =>
                            handleFieldChange(
                              field.key,
                              isNumericNikField
                                ? e.target.value.replace(/[^\d]/g, '')
                                : e.target.value
                            )
                          }
                          className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                            isNumericNikField ? 'font-mono' : ''
                          }`}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* F.07 PBI JKN Proposal Table */}
          {currentDef.hasFamilyTable && (
            <div className="pt-4 border-t border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Daftar Anggota Keluarga Usulan PBI JKN (Tabel F.07)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Data pemohon otomatis masuk sebagai Usulan #1. Tambahkan anggota keluarga lain bila diperlukan. Alamat otomatis mengikuti Kontak Pemohon &amp; Wilayah Domisili.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setFamilyMembers((prev) => [
                      ...prev,
                      { nama: '', nik: '', ttl: '', alamat: '', shdk: '', ket: '' },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Anggota Keluarga
                </button>
              </div>
              <div className="space-y-3">
                {/* Auto-included Applicant Row (#1) */}
                <div className="p-3.5 bg-blue-50/60 border border-blue-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-blue-900">
                      Usulan #1 — Pemohon (Otomatis)
                    </span>
                    <span className="text-[11px] font-medium text-blue-700">
                      {formData.ket || 'Baru / Tidak Aktif'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-700">
                    <div>
                      <span className="block text-[11px] text-slate-500">Nama Lengkap</span>
                      <span className="font-semibold text-slate-900">
                        {applicantName.trim() || '-'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500">NIK</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {applicantNik.trim() || '-'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500">Tempat / Tgl. Lahir</span>
                      <span className="font-semibold text-slate-900">
                        {(formData.ttl || '').trim() || '-'}
                      </span>
                    </div>
                  </div>
                </div>

                {familyMembers.map((row, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Usulan #{idx + 2} — Anggota Keluarga
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setFamilyMembers((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600"
                        title="Hapus baris"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Hapus
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-5">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Nama Lengkap *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Nama sesuai E-KTP / KK"
                          value={row.nama}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFamilyMembers((prev) =>
                              prev.map((m, i) => (i === idx ? { ...m, nama: val } : m))
                            );
                          }}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          NIK *
                        </label>
                        <input
                          type="text"
                          required
                          inputMode="numeric"
                          maxLength={16}
                          placeholder="16 digit NIK"
                          value={row.nik || ''}
                          onChange={(e) => {
                            const val = e.target.value.replace(/[^\d]/g, '');
                            setFamilyMembers((prev) =>
                              prev.map((m, i) => (i === idx ? { ...m, nik: val } : m))
                            );
                          }}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Keterangan *
                        </label>
                        <select
                          required
                          value={row.ket || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFamilyMembers((prev) =>
                              prev.map((m, i) => (i === idx ? { ...m, ket: val } : m))
                            );
                          }}
                          className={`w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                            row.ket ? 'text-slate-900' : 'text-slate-400'
                          }`}
                        >
                          <option value="">Baru / Tidak Aktif</option>
                          <option value="Baru" className="text-slate-900">
                            Baru
                          </option>
                          <option value="Tidak Aktif" className="text-slate-900">
                            Tidak Aktif
                          </option>
                        </select>
                      </div>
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
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <h3 className="text-sm font-bold text-slate-900">Unggah Dokumen Lampiran</h3>
              {isStaffEntry && (
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                    usbScannerStatus === 'ready'
                      ? 'text-emerald-700'
                      : usbScannerStatus === 'offline'
                      ? 'text-slate-500'
                      : 'text-slate-400'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      usbScannerStatus === 'ready'
                        ? 'bg-emerald-500'
                        : usbScannerStatus === 'offline'
                        ? 'bg-slate-300'
                        : 'bg-amber-400 animate-pulse'
                    }`}
                  />
                  {usbScannerStatus === 'ready'
                    ? 'Scanner lokal siap'
                    : usbScannerStatus === 'offline'
                    ? 'Scanner lokal tidak aktif (jalankan_scanner.bat)'
                    : 'Mengecek scanner lokal...'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mb-3">
              Pilih file, seret file (<em>Drag &amp; Drop</em>),
              {isStaffEntry ? ' pindai dokumen lewat fitur Scan Langsung (USB),' : ''}{' '}
              atau ambil foto langsung menggunakan kamera. Seluruh lampiran akan digabung otomatis
              dengan surat siap cetak menjadi 1 file PDF saat diarsipkan ke Google Drive.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {ATTACHMENT_CATEGORIES.map((cat) => {
                const info = getAttachmentInfo(cat, letterCode);
                const picked = pendingFiles[cat];
                const liveAtt = liveUploadedAttachments[cat];
                const activeExistingList = [
                  ...(editingApp?.attachments || []).filter(
                    (a) => a.category === cat && !removedAttachmentIds.includes(a.id)
                  ),
                ];
                if (
                  liveAtt &&
                  !removedAttachmentIds.includes(liveAtt.id) &&
                  !activeExistingList.some((a) => a.id === liveAtt.id)
                ) {
                  if (cat !== 'DOKUMEN_OPSIONAL') {
                    activeExistingList.splice(0, activeExistingList.length, liveAtt);
                  } else {
                    activeExistingList.push(liveAtt);
                  }
                }
                const existing = activeExistingList[activeExistingList.length - 1];
                const hasFile = Boolean(picked || existing);
                const isDragOver = dragOverCat === cat;
                const feedback = uploadFeedback?.cat === cat ? uploadFeedback : null;
                return (
                  <div
                    key={cat}
                    onDragEnter={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDragOverCat(cat);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                      if (dragOverCat !== cat) setDragOverCat(cat);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        setDragOverCat((prev) => (prev === cat ? null : prev));
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDragOverCat(null);
                      const droppedFile = e.dataTransfer?.files?.[0] || null;
                      if (droppedFile) {
                        handleFilePick(cat, droppedFile, 'File berhasil ditambahkan lewat seret & lepas.');
                      }
                    }}
                    className={`p-3.5 border rounded-lg transition-all flex flex-col justify-between gap-3 ${
                      isDragOver
                        ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-300'
                        : hasFile
                        ? 'border-emerald-300 bg-emerald-50/40'
                        : 'border-dashed border-slate-300 bg-slate-50 hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <FileUp
                        className={`w-5 h-5 shrink-0 mt-0.5 ${
                          isDragOver
                            ? 'text-blue-700'
                            : hasFile
                            ? 'text-emerald-700'
                            : 'text-blue-700'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-slate-900">
                            {info.label}
                            {info.required ? ' *' : ''}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5 leading-snug break-all">
                          {isDragOver
                            ? 'Lepaskan file PDF, JPG, atau PNG di sini...'
                            : picked
                            ? `Terpilih: ${picked.name} (${Math.max(1, Math.round(picked.size / 1024))} KB)`
                            : existing
                            ? `Tersimpan: ${existing.originalName} (${Math.max(1, Math.round(existing.sizeBytes / 1024))} KB)`
                            : info.hint}
                        </div>
                        {feedback && (
                          <div
                            className={`mt-1 text-[11px] font-medium leading-snug ${
                              feedback.isError ? 'text-red-600' : 'text-emerald-700'
                            }`}
                          >
                            {feedback.message}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-8">
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 cursor-pointer">
                        <FileUp className="w-3.5 h-3.5 text-blue-700" />
                        {hasFile ? 'Ganti File' : 'Pilih File'}
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                          className="sr-only"
                          onChange={(e) => {
                            handleFilePick(cat, e.target.files?.[0] || null);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setCameraTarget(cat)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        Kamera
                      </button>
                      {isStaffEntry && (
                        <button
                          type="button"
                          disabled={usbScanningCat !== null}
                          onClick={() => handleUsbDirectScan(cat)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100 disabled:opacity-60 disabled:cursor-not-allowed"
                          title="Pindai langsung dari scanner USB lokal (127.0.0.1:8765)"
                        >
                          {usbScanningCat === cat ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Sedang Memindai...
                            </>
                          ) : (
                            <>
                              <Usb className="w-3.5 h-3.5" />
                              Scan Langsung (USB)
                            </>
                          )}
                        </button>
                      )}
                      {picked && (
                        <>
                          <button
                            type="button"
                            onClick={() => openPickedPreview(cat, picked)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Lihat Dokumen
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPendingFiles((prev) => {
                                const next = { ...prev };
                                delete next[cat];
                                return next;
                              });
                              showUploadFeedback(cat, 'Pilihan file dibatalkan.');
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                            title="Hapus file yang baru dipilih"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Hapus
                          </button>
                        </>
                      )}
                      {!picked && existing && (
                        <>
                          <button
                            type="button"
                            onClick={() => openExistingPreview(cat, existing)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Lihat Dokumen
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRemovedAttachmentIds((prev) =>
                                prev.includes(existing.id) ? prev : [...prev, existing.id]
                              );
                              if (liveUploadedAttachments[cat]?.id === existing.id) {
                                setLiveUploadedAttachments((prev) => {
                                  const next = { ...prev };
                                  delete next[cat];
                                  return next;
                                });
                              }
                              showUploadFeedback(
                                cat,
                                "Lampiran dihapus dari daftar. Klik 'Simpan & Ajukan Ulang' untuk menyimpan."
                              );
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                            title="Hapus lampiran ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Hapus
                          </button>
                        </>
                      )}
                    </div>
                    {cat === 'DOKUMEN_OPSIONAL' && activeExistingList.length > 1 && (
                      <ul className="pl-8 pt-1 space-y-1.5">
                        {activeExistingList.slice(0, -1).map((extraAtt) => (
                          <li
                            key={extraAtt.id}
                            className="flex items-center justify-between gap-2 text-[11px] bg-white border border-slate-200 rounded-md px-2.5 py-1.5"
                          >
                            <span className="truncate text-slate-700">
                              {extraAtt.originalName} ({Math.max(1, Math.round(extraAtt.sizeBytes / 1024))} KB)
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openExistingPreview(cat, extraAtt)}
                                className="px-2 py-0.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                              >
                                Lihat
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRemovedAttachmentIds((prev) =>
                                    prev.includes(extraAtt.id) ? prev : [...prev, extraAtt.id]
                                  );
                                  showUploadFeedback(
                                    cat,
                                    "Lampiran tambahan dihapus. Klik 'Simpan & Ajukan Ulang' untuk menyimpan."
                                  );
                                }}
                                className="px-2 py-0.5 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100"
                              >
                                Hapus
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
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
                        {formatSignatoryDropdownLabel(s)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pejabat Verifikator *
                  </label>
                  <select
                    required={!isResubmit}
                    value={assignedSupervisorUsername}
                    onChange={(e) => setAssignedSupervisorUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="">Pilih Pejabat Verifikator</option>
                    {activeSupervisorOptions.map((sup) => (
                      <option key={sup.username} value={sup.username}>
                        {sup.displayName} ({sup.username})
                      </option>
                    ))}
                  </select>
                  {activeSupervisorOptions.length === 0 && (
                    <p className="mt-1 text-[11px] text-amber-700">
                      Belum ada akun Supervisor aktif. Hubungi Admin untuk menambahkan akun verifikator.
                    </p>
                  )}
                </div>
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
                ? 'Simpan & Ajukan Ulang'
                : 'Kirim Permohonan'}
            </button>
          </div>
        </form>
      </div>

      {cameraTarget && (
        <CameraCaptureModal
          title={getAttachmentInfo(cameraTarget, letterCode).label}
          onCapture={(file) => handleFilePick(cameraTarget, file)}
          onClose={() => setCameraTarget(null)}
        />
      )}

      {previewDoc && (
        <DocumentPreviewModal
          title={previewDoc.title}
          fileName={previewDoc.fileName}
          mimeType={previewDoc.mimeType}
          sourceUrl={previewDoc.url}
          onClose={closePreview}
        />
      )}
    </div>
  );
};
