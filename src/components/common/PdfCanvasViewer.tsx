import { useEffect, useRef, useState } from 'react';
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy,
  type RenderTask,
} from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfCanvasViewerProps {
  blob?: Blob | null;
  url?: string | null;
  fileName?: string;
  onDownload?: () => void;
}

const ZOOM_STEPS = [0.6, 0.8, 1, 1.25, 1.5, 2, 2.5];

export function PdfCanvasViewer({ blob, url, fileName, onDownload }: PdfCanvasViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadingTaskRef = useRef<PDFDocumentLoadingTask | null>(null);
  const docRef = useRef<PDFDocumentProxy | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);

  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [fitWidth, setFitWidth] = useState(true);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Load PDF document
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    setNumPages(0);
    setPageNumber(1);

    const load = async () => {
      try {
        if (loadingTaskRef.current) {
          await loadingTaskRef.current.destroy().catch(() => {});
          loadingTaskRef.current = null;
          docRef.current = null;
        }
        let source: { data?: Uint8Array; url?: string };
        if (blob) {
          const buf = await blob.arrayBuffer();
          source = { data: new Uint8Array(buf) };
        } else if (url) {
          source = { url };
        } else {
          throw new Error('Sumber file PDF tidak tersedia.');
        }

        const loadingTask = getDocument(source);
        loadingTaskRef.current = loadingTask;
        const pdf = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy().catch(() => {});
          return;
        }
        docRef.current = pdf;
        setNumPages(pdf.numPages);
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Gagal memuat dokumen PDF.';
          setErrorMsg(msg);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      if (loadingTaskRef.current) {
        void loadingTaskRef.current.destroy().catch(() => {});
        loadingTaskRef.current = null;
      }
      docRef.current = null;
    };
  }, [blob, url]);

  // Render current page onto HiDPI canvas
  useEffect(() => {
    const pdf = docRef.current;
    const canvas = canvasRef.current;
    if (!pdf || !canvas || numPages === 0 || loading) return;

    let cancelled = false;
    setRendering(true);

    const renderPage = async () => {
      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
          renderTaskRef.current = null;
        }
        const safePage = Math.min(Math.max(1, pageNumber), pdf.numPages);
        const page = await pdf.getPage(safePage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        let effectiveScale = zoom;
        if (fitWidth && containerRef.current) {
          const availableWidth = Math.max(280, containerRef.current.clientWidth - 32);
          effectiveScale = Math.min(2.5, Math.max(0.5, availableWidth / baseViewport.width));
        }

        const viewport = page.getViewport({ scale: effectiveScale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, viewport.width, viewport.height);

        const task = page.render({ canvasContext: ctx, viewport, canvas });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err) {
        const name = (err as { name?: string })?.name || '';
        if (!cancelled && name !== 'RenderingCancelledException') {
          setErrorMsg('Gagal merender halaman PDF ini.');
        }
      } finally {
        if (!cancelled) {
          renderTaskRef.current = null;
          setRendering(false);
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [numPages, pageNumber, zoom, fitWidth, loading]);

  const handleZoomOut = () => {
    setFitWidth(false);
    const next = [...ZOOM_STEPS].reverse().find((s) => s < zoom - 0.01) ?? ZOOM_STEPS[0];
    setZoom(next);
  };

  const handleZoomIn = () => {
    setFitWidth(false);
    const next = ZOOM_STEPS.find((s) => s > zoom + 0.01) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
    setZoom(next);
  };

  if (loading) {
    return (
      <div className="w-full h-[68vh] flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
        <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
        <p className="text-xs font-medium">Memuat pratinjau PDF...</p>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-8 text-center max-w-md space-y-3">
        <AlertTriangle className="w-9 h-9 text-amber-500 mx-auto" />
        <p className="text-sm font-bold text-slate-900 dark:text-white">
          Pratinjau PDF tidak dapat ditampilkan
        </p>
        <p className="text-xs text-slate-500">{errorMsg}</p>
        {onDownload && (
          <button
            type="button"
            onClick={onDownload}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Download className="w-4 h-4" /> Unduh {fileName || 'File PDF'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col gap-2.5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={pageNumber <= 1}
            onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            aria-label="Halaman sebelumnya"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 px-2 tabular-nums">
            Halaman {pageNumber} / {numPages}
          </span>
          <button
            type="button"
            disabled={pageNumber >= numPages}
            onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            aria-label="Halaman berikutnya"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleZoomOut}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Perkecil"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 w-14 text-center tabular-nums">
            {fitWidth ? 'Pas' : `${Math.round(zoom * 100)}%`}
          </span>
          <button
            type="button"
            onClick={handleZoomIn}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Perbesar"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setFitWidth(true);
              setZoom(1);
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              fitWidth
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Maximize2 className="w-3.5 h-3.5" /> Muat Lebar
          </button>
        </div>
      </div>

      {/* Scrollable Canvas Viewport */}
      <div
        ref={containerRef}
        className="w-full h-[64vh] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-200/70 dark:bg-slate-950 p-4 flex justify-center items-start relative"
      >
        {rendering && (
          <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-[11px] font-medium flex items-center gap-1.5">
            <Loader2 className="w-3 h-3 animate-spin" /> Merender...
          </div>
        )}
        <canvas ref={canvasRef} className="shadow-lg rounded bg-white max-w-none" />
      </div>
    </div>
  );
}
