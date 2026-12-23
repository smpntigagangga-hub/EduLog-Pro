import { AlertCircle, AlertTriangle, Check, CloudUpload, HardDrive, Loader2 } from 'lucide-react';

export type AutoSaveStatus =
  | 'idle'
  | 'pending'
  | 'saving'
  | 'saved'
  | 'error'
  | 'local_only'
  | 'queued'
  | 'sending'
  | 'synced'
  | 'conflict'
  | 'failed';

interface AutoSaveIndicatorProps {
  status: AutoSaveStatus;
  lastSavedAt?: string | null;
  errorMessage?: string | null;
}

function formatClock(iso?: string | null): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function AutoSaveIndicator({
  status,
  lastSavedAt,
  errorMessage,
}: AutoSaveIndicatorProps) {
  if (status === 'idle') return null;

  if (status === 'saving' || status === 'sending') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-900 px-2.5 py-0.5 rounded-full whitespace-nowrap">
        <Loader2 className="w-3 h-3 animate-spin" />
        {status === 'sending' ? 'Mengirim ke Firebase…' : 'Menyimpan otomatis…'}
      </span>
    );
  }

  if (status === 'local_only') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-900 px-2.5 py-0.5 rounded-full whitespace-nowrap">
        <HardDrive className="w-3 h-3" />
        Tersimpan di perangkat
      </span>
    );
  }

  if (status === 'pending' || status === 'queued') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 px-2.5 py-0.5 rounded-full whitespace-nowrap">
        <CloudUpload className="w-3 h-3" />
        {status === 'queued' ? 'Menunggu sinkronisasi…' : 'Menyimpan sebentar lagi…'}
      </span>
    );
  }

  if (status === 'conflict') {
    return (
      <span
        title={errorMessage || 'Terdeteksi konflik versi. Buka menu Simpan Data untuk menyelesaikan.'}
        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200 bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 px-2.5 py-0.5 rounded-full whitespace-nowrap"
      >
        <AlertTriangle className="w-3 h-3" />
        Konflik versi
      </span>
    );
  }

  if (status === 'error' || status === 'failed') {
    return (
      <span
        title={errorMessage || 'Periksa izin akun atau koneksi lalu klik Simpan untuk mencoba ulang.'}
        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-2.5 py-0.5 rounded-full whitespace-nowrap"
      >
        <AlertCircle className="w-3 h-3" />
        {status === 'failed' ? 'Gagal sinkronisasi' : 'Gagal menyimpan'}
      </span>
    );
  }

  const clock = formatClock(lastSavedAt);
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-2.5 py-0.5 rounded-full whitespace-nowrap">
      <Check className="w-3 h-3" />
      {status === 'synced'
        ? clock
          ? `Tersinkronisasi ${clock}`
          : 'Tersinkronisasi'
        : clock
          ? `Tersimpan otomatis ${clock}`
          : 'Tersimpan otomatis'}
    </span>
  );
}
