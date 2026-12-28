import React, { useEffect, useRef, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfCanvasViewerProps {
  sourceUrl: string;
  zoom: number;
  rotation: number;
  onPageCount?: (count: number) => void;
  onDownload?: () => void;
}

interface PdfPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  totalPages: number;
  scale: number;
  rotation: number;
}

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = ({
  pdfDoc,
  pageNumber,
  totalPages,
  scale,
  rotation,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale, rotation });
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, viewport.width, viewport.height);

        renderTask = page.render({
          canvas,
          viewport,
        });
        await renderTask.promise;
      } catch (err) {
        const name = (err as { name?: string })?.name;
        if (!cancelled && name !== 'RenderingCancelledException') {
          console.error(`Failed to render PDF page ${pageNumber}:`, err);
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore cancel errors
      }
    };
  }, [pdfDoc, pageNumber, scale, rotation]);

  return (
    <div className="flex flex-col items-center gap-1">
      <canvas
        ref={canvasRef}
        className="block bg-white shadow-md border border-slate-300 rounded-sm max-w-none"
      />
      {totalPages > 1 && (
        <span className="text-[11px] font-medium text-slate-600">
          Halaman {pageNumber} dari {totalPages}
        </span>
      )}
    </div>
  );
};

export const PdfCanvasViewer: React.FC<PdfCanvasViewerProps> = ({
  sourceUrl,
  zoom,
  rotation,
  onPageCount,
  onDownload,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [baseScale, setBaseScale] = useState(1.2);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    let activeDoc: pdfjsLib.PDFDocumentProxy | null = null;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    setLoading(true);
    setErrorMsg('');
    setPdfDoc(null);
    setNumPages(0);
    onPageCount?.(0);

    const loadPdf = async () => {
      try {
        const res = await fetch(sourceUrl);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const buffer = await res.arrayBuffer();
        if (cancelled) return;

        loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(buffer),
          useSystemFonts: true,
        });
        activeDoc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        const firstPage = await activeDoc.getPage(1);
        const vp = firstPage.getViewport({ scale: 1, rotation });
        const containerW = containerRef.current?.clientWidth || window.innerWidth - 64;
        const targetW = Math.max(280, Math.min(900, containerW - 24));
        const fitScale = Math.min(1.8, Math.max(0.45, targetW / vp.width));

        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        setBaseScale(fitScale);
        setPdfDoc(activeDoc);
        setNumPages(activeDoc.numPages);
        onPageCount?.(activeDoc.numPages);
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          console.error('PDF preview load error:', err);
          setErrorMsg(
            'Gagal memuat pratinjau PDF di dalam modal. Silakan gunakan tombol Unduh atau Tab Baru.'
          );
          setLoading(false);
        }
      }
    };

    void loadPdf();

    return () => {
      cancelled = true;
      if (loadingTask) {
        void loadingTask.destroy().catch(() => {});
      } else if (activeDoc) {
        void activeDoc.cleanup().catch(() => {});
      }
    };
  }, [sourceUrl]);

  // Recalculate fit width when rotation changes so rotated landscape pages still fit nicely
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    const updateFit = async () => {
      try {
        const firstPage = await pdfDoc.getPage(1);
        if (cancelled) return;
        const vp = firstPage.getViewport({ scale: 1, rotation });
        const containerW = containerRef.current?.clientWidth || window.innerWidth - 64;
        const targetW = Math.max(280, Math.min(900, containerW - 24));
        setBaseScale(Math.min(1.8, Math.max(0.45, targetW / vp.width)));
      } catch {
        // ignore
      }
    };
    void updateFit();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, rotation]);

  const effectiveScale = baseScale * zoom;

  return (
    <div ref={containerRef} className="w-full min-h-full flex flex-col items-center gap-4 py-1">
      {loading && (
        <div className="my-auto flex flex-col items-center gap-2 text-slate-600 py-12">
          <Loader2 className="w-6 h-6 animate-spin text-[#0F2942]" />
          <p className="text-xs font-medium">Memuat pratinjau dokumen PDF...</p>
        </div>
      )}

      {!loading && errorMsg && (
        <div className="my-auto max-w-md text-center space-y-3 bg-white p-6 rounded-xl border border-slate-200">
          <p className="text-sm text-slate-700">{errorMsg}</p>
          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white hover:bg-[#173a5c]"
            >
              <Download className="w-4 h-4" />
              Unduh Dokumen
            </button>
          )}
        </div>
      )}

      {!loading &&
        !errorMsg &&
        pdfDoc &&
        Array.from({ length: numPages }, (_, i) => i + 1).map((pageNumber) => (
          <PdfPageCanvas
            key={pageNumber}
            pdfDoc={pdfDoc}
            pageNumber={pageNumber}
            totalPages={numPages}
            scale={effectiveScale}
            rotation={rotation}
          />
        ))}
    </div>
  );
};
