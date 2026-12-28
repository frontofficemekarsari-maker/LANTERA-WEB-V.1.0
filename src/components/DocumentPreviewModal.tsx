import React, { useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PdfCanvasViewer } from './PdfCanvasViewer';

interface DocumentPreviewModalProps {
  title: string;
  fileName: string;
  mimeType: string;
  sourceUrl: string;
  onClose: () => void;
  onDownload?: () => void;
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  title,
  fileName,
  mimeType,
  sourceUrl,
  onClose,
  onDownload,
}) => {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pageCount, setPageCount] = useState(0);

  const isPdf = mimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');
  const isImage =
    mimeType.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(fileName);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleDefaultDownload = () => {
    if (onDownload) {
      onDownload();
      return;
    }
    const a = document.createElement('a');
    a.href = sourceUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/80 flex items-center justify-center p-2 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[90vh] bg-white border border-slate-300 rounded-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-slate-50">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 truncate">{title}</h3>
            <p className="text-[11px] text-slate-500 truncate">
              {fileName}
              {isPdf && pageCount > 0 ? ` • ${pageCount} halaman` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {(isImage || isPdf) && (
              <>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  title="Perkecil"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-[11px] font-mono text-slate-600 min-w-[42px] text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  title="Perbesar"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  title="Putar 90°"
                >
                  <RotateCw className="w-4 h-4" />
                </button>
              </>
            )}
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
              title="Buka di tab baru"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Tab Baru
            </a>
            <button
              type="button"
              onClick={handleDefaultDownload}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0F2942] text-white hover:bg-[#173a5c]"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200"
              aria-label="Tutup pratinjau"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Viewer Body */}
        <div
          className={`flex-1 bg-slate-200/80 overflow-auto flex justify-center p-3 ${
            isPdf ? 'items-start' : 'items-center'
          }`}
        >
          {isImage ? (
            <div className="min-w-full min-h-full flex items-center justify-center">
              <img
                src={sourceUrl}
                alt={fileName}
                className="max-w-full max-h-[75vh] object-contain shadow-md bg-white transition-transform duration-150"
                style={{
                  transform: `scale(${zoom}) rotate(${rotation}deg)`,
                }}
              />
            </div>
          ) : isPdf ? (
            <PdfCanvasViewer
              sourceUrl={sourceUrl}
              zoom={zoom}
              rotation={rotation}
              onPageCount={setPageCount}
              onDownload={handleDefaultDownload}
            />
          ) : (
            <div className="text-center space-y-3 bg-white p-6 rounded-xl border border-slate-200">
              <p className="text-sm text-slate-700">
                Pratinjau langsung tidak tersedia untuk format file ini.
              </p>
              <button
                type="button"
                onClick={handleDefaultDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white hover:bg-[#173a5c]"
              >
                <Download className="w-4 h-4" />
                Unduh Dokumen
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
