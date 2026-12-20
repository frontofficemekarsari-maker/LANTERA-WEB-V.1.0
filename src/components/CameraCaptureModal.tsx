import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, RefreshCw, RotateCcw, Upload, X } from 'lucide-react';

interface CameraCaptureModalProps {
  title: string;
  onCapture: (file: File) => void;
  onClose: () => void;
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  title,
  onCapture,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [starting, setStarting] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);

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
    async (mode: 'environment' | 'user') => {
      stopStream();
      setStarting(true);
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStarting(false);
        setCameraError(
          'Browser atau perangkat ini tidak mendukung akses kamera langsung. Gunakan tombol Kamera / Galeri Perangkat di bawah.'
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch {
          // Fallback to any available camera if requested facingMode is unavailable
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
            ? 'Izin kamera ditolak oleh browser. Silakan izinkan akses kamera atau gunakan tombol Kamera / Galeri Perangkat.'
            : 'Kamera tidak dapat diakses. Pastikan tidak sedang dipakai aplikasi lain atau gunakan tombol Kamera / Galeri Perangkat.';
        setCameraError(msg);
      } finally {
        setStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!capturedUrl) {
      startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
  }, [facingMode, capturedUrl, startCamera, stopStream]);

  useEffect(() => {
    return () => {
      if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    };
  }, [capturedUrl]);

  const handleTakePhoto = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const maxEdge = 1800;
    const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const safeName = title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')
          .slice(0, 24);
        const file = new File([blob], `${safeName || 'dokumen'}_${ts}.jpg`, {
          type: 'image/jpeg',
        });
        if (capturedUrl) URL.revokeObjectURL(capturedUrl);
        setCapturedUrl(URL.createObjectURL(blob));
        setCapturedFile(file);
        stopStream();
      },
      'image/jpeg',
      0.88
    );
  };

  const handleRetake = () => {
    if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    setCapturedUrl(null);
    setCapturedFile(null);
  };

  const handleUsePhoto = () => {
    if (!capturedFile) return;
    stopStream();
    onCapture(capturedFile);
    onClose();
  };

  const handleFallbackInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopStream();
    onCapture(file);
    onClose();
  };

  const handleClose = () => {
    stopStream();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/80 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-700 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">Ambil Foto — {title}</h3>
            <p className="text-[11px] text-slate-300">
              Posisikan dokumen di dalam bingkai agar teks dan foto terbaca jelas.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
            aria-label="Tutup kamera"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Viewfinder / Preview */}
        <div className="relative flex-1 bg-black min-h-[280px] sm:min-h-[380px] flex items-center justify-center overflow-hidden">
          {capturedUrl ? (
            <img
              src={capturedUrl}
              alt="Hasil foto dokumen"
              className="w-full h-full max-h-[60vh] object-contain"
            />
          ) : cameraError ? (
            <div className="p-6 text-center max-w-md space-y-4">
              <Camera className="w-10 h-10 text-slate-400 mx-auto" />
              <p className="text-xs text-slate-200 leading-relaxed">{cameraError}</p>
              <button
                type="button"
                onClick={() => fallbackInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                <Upload className="w-4 h-4" />
                Buka Kamera / Galeri Perangkat
              </button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="w-full h-full max-h-[60vh] object-contain"
              />
              {!starting && (
                <div className="pointer-events-none absolute inset-6 sm:inset-10 border-2 border-white/60 rounded-lg" />
              )}
              {starting && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-xs text-slate-200">
                  Menyiapkan kamera...
                </div>
              )}
            </>
          )}
          <input
            ref={fallbackInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={handleFallbackInput}
          />
        </div>

        {/* Controls */}
        <div className="px-4 py-3 border-t border-slate-700 bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          {capturedUrl ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-700 text-white hover:bg-slate-600"
              >
                <RotateCcw className="w-4 h-4" />
                Ulangi Foto
              </button>
              <button
                type="button"
                onClick={handleUsePhoto}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
              >
                <Check className="w-4 h-4" />
                Gunakan Foto Ini
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                  }
                  disabled={Boolean(cameraError)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 disabled:opacity-40"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Ganti Kamera
                </button>
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Kamera HP
                </button>
              </div>
              <button
                type="button"
                onClick={handleTakePhoto}
                disabled={starting || Boolean(cameraError)}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
              >
                <Camera className="w-4 h-4" />
                Ambil Foto
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
