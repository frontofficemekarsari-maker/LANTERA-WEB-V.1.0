import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  FileText,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScanLine,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PDFDocument } from 'pdf-lib';

interface DocumentScannerModalProps {
  title: string;
  onScanComplete: (file: File, label: string) => void;
  onClose: () => void;
}

type ScanFilter = 'bw' | 'gray' | 'color';

interface ScannedPage {
  id: string;
  sourceDataUrl: string;
  rotation: number; // 0 | 90 | 180 | 270
  filter: ScanFilter;
  contrast: number; // 80 - 190
  processedUrl: string;
  width: number;
  height: number;
}

const A4_PT_W = 595.28;
const A4_PT_H = 841.89;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const LOCAL_SCANNER_URL = 'http://127.0.0.1:8765/scan';

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function renderProcessedCanvas(
  sourceDataUrl: string,
  rotation: number,
  filter: ScanFilter,
  contrast: number
): Promise<HTMLCanvasElement> {
  const img = await loadImageElement(sourceDataUrl);
  const swap = rotation === 90 || rotation === 270;
  const maxEdge = 1800;
  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
  const drawW = Math.round(img.width * scale);
  const drawH = Math.round(img.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = swap ? drawH : drawW;
  canvas.height = swap ? drawW : drawH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;
  const factor = contrast / 100;

  if (filter === 'bw') {
    const thresholdBias = 128 - (contrast - 125) * 0.45;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const stretched = (lum - 128) * Math.max(1.25, factor * 1.15) + 138;
      const val = stretched > thresholdBias ? 255 : Math.max(0, Math.min(255, stretched * 0.55));
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = val;
    }
  } else if (filter === 'gray') {
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const v = Math.max(0, Math.min(255, (lum - 128) * factor + 134));
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
    }
  } else if (contrast !== 100) {
    for (let i = 0; i < data.length; i += 4) {
      data[i] = Math.max(0, Math.min(255, (data[i] - 128) * factor + 132));
      data[i + 1] = Math.max(0, Math.min(255, (data[i + 1] - 128) * factor + 132));
      data[i + 2] = Math.max(0, Math.min(255, (data[i + 2] - 128) * factor + 132));
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Gagal memproses hasil pindai.'));
      },
      'image/jpeg',
      quality
    );
  });
}

function sanitizeFileSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 24) || 'dokumen'
  );
}

export const DocumentScannerModal: React.FC<DocumentScannerModalProps> = ({
  title,
  onScanComplete,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [starting, setStarting] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [mode, setMode] = useState<'camera' | 'review'>('camera');
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [usbScanning, setUsbScanning] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const pagesRef = useRef<ScannedPage[]>([]);
  pagesRef.current = pages;

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (camMode: 'environment' | 'user') => {
      stopStream();
      setStarting(true);
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStarting(false);
        setCameraError(
          'Browser ini tidak mendukung akses kamera langsung. Gunakan tombol Scan Langsung (USB) atau Pilih File Hasil Scan.'
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: camMode },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        const msg =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Izin kamera ditolak. Izinkan akses kamera di browser, gunakan Scan Langsung (USB), atau pilih file hasil scan.'
            : 'Kamera tidak tersedia atau sedang dipakai aplikasi lain. Anda dapat menggunakan Scan Langsung (USB) atau memilih file hasil scan.';
        setCameraError(msg);
      } finally {
        setStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (mode === 'camera') {
      void startCamera(facingMode);
    } else {
      stopStream();
    }
    return () => {
      stopStream();
    };
  }, [mode, facingMode, startCamera, stopStream]);

  useEffect(() => {
    return () => {
      stopStream();
      pagesRef.current.forEach((p) => {
        if (p.processedUrl.startsWith('blob:')) URL.revokeObjectURL(p.processedUrl);
      });
    };
  }, [stopStream]);

  const appendSourceDataUrl = async (sourceDataUrl: string) => {
    setProcessing(true);
    setExportError(null);
    try {
      const defaultFilter: ScanFilter = 'bw';
      const defaultContrast = 128;
      const canvas = await renderProcessedCanvas(sourceDataUrl, 0, defaultFilter, defaultContrast);
      const blob = await canvasToJpegBlob(canvas, 0.86);
      const processedUrl = URL.createObjectURL(blob);

      const newPage: ScannedPage = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        sourceDataUrl,
        rotation: 0,
        filter: defaultFilter,
        contrast: defaultContrast,
        processedUrl,
        width: canvas.width,
        height: canvas.height,
      };

      setPages((prev) => {
        const next = [...prev, newPage];
        setSelectedIndex(next.length - 1);
        return next;
      });
      stopStream();
      setMode('review');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Gagal memproses gambar dokumen.');
    } finally {
      setProcessing(false);
    }
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const maxEdge = 1800;
    const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
    const rawCanvas = document.createElement('canvas');
    rawCanvas.width = Math.round(video.videoWidth * scale);
    rawCanvas.height = Math.round(video.videoHeight * scale);
    const ctx = rawCanvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, rawCanvas.width, rawCanvas.height);
    const sourceDataUrl = rawCanvas.toDataURL('image/jpeg', 0.92);
    await appendSourceDataUrl(sourceDataUrl);
  };

  const handleImportImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;

    if (file.type === 'application/pdf') {
      stopStream();
      onScanComplete(file, 'File PDF hasil scan berhasil dimasukkan.');
      onClose();
      return;
    }

    if (!file.type.startsWith('image/')) {
      setExportError('Pilih file gambar (JPG/PNG) atau PDF hasil scan.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      void appendSourceDataUrl(String(reader.result));
    };
    reader.readAsDataURL(file);
  };

  const handleScanUsbDirect = async () => {
    if (usbScanning || processing) return;
    setUsbScanning(true);
    setExportError(null);

    try {
      const res = await fetch(LOCAL_SCANNER_URL, {
        method: 'POST',
        cache: 'no-store',
      });

      if (!res.ok) {
        throw new Error(`Scan USB gagal (HTTP ${res.status}). Pastikan jalankan_scanner.bat aktif.`);
      }

      const blob = await res.blob();
      if (blob.size > MAX_UPLOAD_BYTES) {
        throw new Error('Ukuran hasil scan melebihi batas 5 MB.');
      }

      const isPdf =
        blob.type === 'application/pdf' ||
        Boolean(res.headers.get('content-type')?.includes('pdf'));
      const ext = isPdf ? 'pdf' : 'jpg';
      const mime = isPdf ? 'application/pdf' : 'image/jpeg';
      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

      const file = new File([blob], `scan_${sanitizeFileSlug(title)}_${ts}.${ext}`, {
        type: mime,
        lastModified: Date.now(),
      });

      stopStream();
      onScanComplete(file, 'Hasil scan USB langsung masuk ke kolom unggah.');
      onClose();
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : 'Gagal terhubung ke scanner USB lokal. Pastikan jalankan_scanner.bat aktif.'
      );
    } finally {
      setUsbScanning(false);
    }
  };

  const activePage = pages[selectedIndex] || null;

  const updateActivePage = async (
    patch: Partial<Pick<ScannedPage, 'rotation' | 'filter' | 'contrast'>>
  ) => {
    const target = pages[selectedIndex];
    if (!target) return;

    const nextRotation = patch.rotation ?? target.rotation;
    const nextFilter = patch.filter ?? target.filter;
    const nextContrast = patch.contrast ?? target.contrast;

    setProcessing(true);
    setExportError(null);
    try {
      const canvas = await renderProcessedCanvas(
        target.sourceDataUrl,
        nextRotation,
        nextFilter,
        nextContrast
      );
      const blob = await canvasToJpegBlob(canvas, 0.86);
      const processedUrl = URL.createObjectURL(blob);

      setPages((prev) =>
        prev.map((p, i) => {
          if (i !== selectedIndex) return p;
          if (p.processedUrl.startsWith('blob:')) URL.revokeObjectURL(p.processedUrl);
          return {
            ...p,
            rotation: nextRotation,
            filter: nextFilter,
            contrast: nextContrast,
            processedUrl,
            width: canvas.width,
            height: canvas.height,
          };
        })
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Gagal memperbarui filter dokumen.');
    } finally {
      setProcessing(false);
    }
  };

  const handleRemovePage = (idx: number) => {
    setPages((prev) => {
      const removed = prev[idx];
      if (removed?.processedUrl.startsWith('blob:')) URL.revokeObjectURL(removed.processedUrl);
      const next = prev.filter((_, i) => i !== idx);
      if (next.length === 0) {
        setSelectedIndex(0);
        setMode('camera');
      } else {
        setSelectedIndex(Math.min(selectedIndex, next.length - 1));
      }
      return next;
    });
  };

  const handleExportPdf = async () => {
    if (pages.length === 0) return;
    setProcessing(true);
    setExportError(null);

    try {
      let quality = 0.84;
      let pdfBytes: Uint8Array | null = null;

      while (quality >= 0.48) {
        const pdfDoc = await PDFDocument.create();
        pdfDoc.setTitle(`Scan ${title}`);

        for (const p of pages) {
          const canvas = await renderProcessedCanvas(
            p.sourceDataUrl,
            p.rotation,
            p.filter,
            p.contrast
          );
          const jpgBlob = await canvasToJpegBlob(canvas, quality);
          const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
          const img = await pdfDoc.embedJpg(jpgBytes);

          const isLandscape = canvas.width > canvas.height * 1.15;
          const pageW = isLandscape ? A4_PT_H : A4_PT_W;
          const pageH = isLandscape ? A4_PT_W : A4_PT_H;
          const margin = 18;
          const scale = Math.min((pageW - margin * 2) / img.width, (pageH - margin * 2) / img.height);
          const drawW = img.width * scale;
          const drawH = img.height * scale;

          const page = pdfDoc.addPage([pageW, pageH]);
          page.drawImage(img, {
            x: (pageW - drawW) / 2,
            y: (pageH - drawH) / 2,
            width: drawW,
            height: drawH,
          });
        }

        pdfBytes = await pdfDoc.save({ useObjectStreams: false });
        if (pdfBytes.byteLength <= MAX_UPLOAD_BYTES) break;
        quality -= 0.12;
      }

      if (!pdfBytes || pdfBytes.byteLength > MAX_UPLOAD_BYTES) {
        setExportError('Ukuran hasil scan PDF melebihi 5 MB. Kurangi jumlah halaman atau coba lagi.');
        return;
      }

      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const copy = new Uint8Array(pdfBytes.byteLength);
      copy.set(pdfBytes);
      const file = new File([copy], `scan_${sanitizeFileSlug(title)}_${ts}.pdf`, {
        type: 'application/pdf',
        lastModified: Date.now(),
      });

      stopStream();
      onScanComplete(file, `Hasil scan PDF (${pages.length} halaman) berhasil ditambahkan.`);
      onClose();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Gagal membuat file PDF hasil scan.');
    } finally {
      setProcessing(false);
    }
  };

  const handleExportJpg = async () => {
    if (!activePage) return;
    setProcessing(true);
    setExportError(null);

    try {
      const canvas = await renderProcessedCanvas(
        activePage.sourceDataUrl,
        activePage.rotation,
        activePage.filter,
        activePage.contrast
      );
      let quality = 0.88;
      let blob = await canvasToJpegBlob(canvas, quality);
      while (blob.size > MAX_UPLOAD_BYTES && quality > 0.5) {
        quality -= 0.12;
        blob = await canvasToJpegBlob(canvas, quality);
      }

      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const file = new File([blob], `scan_${sanitizeFileSlug(title)}_${ts}.jpg`, {
        type: 'image/jpeg',
        lastModified: Date.now(),
      });

      stopStream();
      onScanComplete(file, 'Hasil scan gambar (JPG) berhasil ditambahkan.');
      onClose();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Gagal menyimpan hasil scan JPG.');
    } finally {
      setProcessing(false);
    }
  };

  const handleClose = () => {
    stopStream();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[75] bg-slate-950/85 flex items-center justify-center p-2 sm:p-5">
      <div className="w-full max-w-4xl bg-slate-900 border border-slate-700 rounded-xl overflow-hidden flex flex-col max-h-[94vh] shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-700 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-indigo-600/20 border border-indigo-500/40 shrink-0">
              <ScanLine className="w-4 h-4 text-indigo-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                Scan Dokumen (Staf) — {title}
              </h3>
              <p className="text-[11px] text-slate-300">
                {mode === 'camera'
                  ? 'Posisikan dokumen lurus di dalam bingkai, lalu tekan Pindai Halaman atau Scan Langsung (USB).'
                  : `Pratinjau & penajaman hasil pindai (${pages.length} halaman).`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
            aria-label="Tutup pemindai"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {exportError && (
          <div className="mx-4 mt-3 px-3 py-2 rounded-lg bg-red-950/80 border border-red-700 text-xs text-red-200">
            {exportError}
          </div>
        )}

        {/* Main View */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row bg-slate-950 overflow-hidden">
          {mode === 'camera' ? (
            <div className="relative flex-1 min-h-[300px] sm:min-h-[420px] flex items-center justify-center bg-black overflow-hidden">
              {cameraError ? (
                <div className="p-6 text-center max-w-md space-y-4">
                  <ScanLine className="w-10 h-10 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-200 leading-relaxed">{cameraError}</p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleScanUsbDirect()}
                      disabled={usbScanning || processing}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <ScanLine className="w-4 h-4" />
                      {usbScanning ? 'Memindai USB...' : 'Scan Langsung (USB)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
                    >
                      <Upload className="w-4 h-4" /> Pilih File Hasil Scan
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="w-full h-full max-h-[62vh] object-contain"
                  />
                  {!starting && (
                    <div className="pointer-events-none absolute inset-5 sm:inset-8 flex items-center justify-center">
                      <div className="w-full h-full max-w-[440px] border-2 border-indigo-400/80 rounded-lg relative shadow-[0_0_0_9999px_rgba(2,6,23,0.35)]">
                        <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-4 border-l-4 border-indigo-300 rounded-tl-md" />
                        <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-4 border-r-4 border-indigo-300 rounded-tr-md" />
                        <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-4 border-l-4 border-indigo-300 rounded-bl-md" />
                        <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-4 border-r-4 border-indigo-300 rounded-br-md" />
                      </div>
                    </div>
                  )}
                  {starting && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-xs text-slate-200">
                      Menyiapkan kamera pemindai...
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <>
              <div className="flex-1 min-h-[280px] sm:min-h-[380px] p-4 flex items-center justify-center bg-slate-950 overflow-auto">
                {activePage && (
                  <img
                    src={activePage.processedUrl}
                    alt={`Hasil scan halaman ${selectedIndex + 1}`}
                    className={`max-h-[56vh] max-w-full object-contain rounded shadow-lg border border-slate-700 bg-white ${
                      processing ? 'opacity-60' : ''
                    }`}
                  />
                )}
              </div>

              <div className="w-full lg:w-64 bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-700 p-4 space-y-4 overflow-y-auto shrink-0">
                <div>
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-2">
                    Mode Pemindaian
                  </span>
                  <div className="grid grid-cols-1 gap-1.5">
                    {[
                      { id: 'bw' as ScanFilter, label: 'Hitam Putih Tajam' },
                      { id: 'gray' as ScanFilter, label: 'Abu-abu (Grayscale)' },
                      { id: 'color' as ScanFilter, label: 'Warna Asli' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={processing}
                        onClick={() => void updateActivePage({ filter: opt.id })}
                        className={`px-3 py-1.5 text-left text-xs font-semibold rounded-lg border transition-colors ${
                          activePage?.filter === opt.id
                            ? 'bg-indigo-600 text-white border-indigo-500'
                            : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
                    <span className="font-semibold uppercase tracking-wide text-slate-400">
                      Kontras
                    </span>
                    <span className="font-mono">{activePage?.contrast ?? 128}%</span>
                  </div>
                  <input
                    type="range"
                    min={80}
                    max={185}
                    step={5}
                    disabled={processing || !activePage}
                    value={activePage?.contrast ?? 128}
                    onChange={(e) => void updateActivePage({ contrast: Number(e.target.value) })}
                    className="w-full accent-indigo-500"
                  />
                </div>

                <div>
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-2">
                    Orientasi
                  </span>
                  <button
                    type="button"
                    disabled={processing || !activePage}
                    onClick={() =>
                      void updateActivePage({
                        rotation: ((activePage?.rotation ?? 0) + 90) % 360,
                      })
                    }
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 border border-slate-700 hover:bg-slate-700 disabled:opacity-50"
                  >
                    <RotateCw className="w-3.5 h-3.5" /> Putar 90°
                  </button>
                </div>

                <div className="pt-2 border-t border-slate-800">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Halaman ({pages.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setMode('camera')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-300 hover:text-indigo-200"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah
                    </button>
                  </div>
                  <div className="flex lg:flex-col gap-2 overflow-x-auto pb-1">
                    {pages.map((p, idx) => (
                      <div
                        key={p.id}
                        className={`flex items-center gap-2 p-1.5 rounded-lg border shrink-0 cursor-pointer ${
                          idx === selectedIndex
                            ? 'border-indigo-500 bg-indigo-950/50'
                            : 'border-slate-700 bg-slate-800/70 hover:bg-slate-800'
                        }`}
                        onClick={() => setSelectedIndex(idx)}
                      >
                        <img
                          src={p.processedUrl}
                          alt={`Hal ${idx + 1}`}
                          className="w-9 h-12 object-cover rounded bg-white border border-slate-600"
                        />
                        <div className="min-w-0 flex-1 pr-1">
                          <div className="text-[11px] font-semibold text-white">Hal. {idx + 1}</div>
                          <div className="text-[10px] text-slate-400">
                            {p.filter === 'bw' ? 'B&W' : p.filter === 'gray' ? 'Abu' : 'Warna'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemovePage(idx);
                          }}
                          className="p-1 text-slate-400 hover:text-red-400"
                          title="Hapus halaman"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          <input
            ref={importInputRef}
            type="file"
            accept="image/*,application/pdf,.pdf,.jpg,.jpeg,.png"
            className="sr-only"
            onChange={(e) => void handleImportImage(e)}
          />
        </div>

        {/* Footer Controls */}
        <div className="px-4 py-3 border-t border-slate-700 bg-slate-900 space-y-2 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {mode === 'camera' ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                    }
                    disabled={Boolean(cameraError)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 disabled:opacity-40"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Ganti Kamera
                  </button>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
                  >
                    <Upload className="w-3.5 h-3.5" /> Impor Hasil Scan
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleScanUsbDirect()}
                    disabled={usbScanning || processing}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <ScanLine className="w-3.5 h-3.5" />
                    {usbScanning ? 'Memindai USB...' : 'Scan Langsung (USB)'}
                  </button>
                  {pages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMode('review')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-700 text-white hover:bg-slate-600"
                    >
                      <Check className="w-3.5 h-3.5" /> Lihat ({pages.length}) Hal.
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleCaptureFrame()}
                  disabled={starting || processing || usbScanning || Boolean(cameraError)}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40"
                >
                  <Camera className="w-4 h-4" />
                  {processing ? 'Memproses...' : 'Pindai Halaman'}
                </button>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMode('camera')}
                    disabled={processing}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Pindai Halaman Lain
                  </button>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    disabled={processing}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" /> Tambah dari File
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {pages.length === 1 && (
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => void handleExportJpg()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-700 text-white hover:bg-slate-600 disabled:opacity-50"
                    >
                      <ImageIcon className="w-3.5 h-3.5" /> Simpan JPG
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => void handleExportPdf()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <FileText className="w-4 h-4" />
                    {processing ? 'Membuat PDF...' : `Simpan PDF A4 (${pages.length} Hal.)`}
                  </button>
                </div>
              </>
            )}
          </div>
          <p className="text-[10.5px] text-slate-400 leading-snug">
            Pastikan <strong>jalankan_scanner.bat</strong> aktif agar tombol{' '}
            <strong>Scan Langsung (USB)</strong> langsung menempelkan hasil pindai ke kolom unggah
            tanpa perlu mengunduh file.
          </p>
        </div>
      </div>
    </div>
  );
};
