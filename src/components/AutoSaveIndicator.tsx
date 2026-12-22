import { AlertCircle, Check, CloudUpload, Loader2 } from 'lucide-react';

export type AutoSaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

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

  if (status === 'saving') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-900 px-2.5 py-0.5 rounded-full whitespace-nowrap">
        <Loader2 className="w-3 h-3 animate-spin" />
        Menyimpan otomatis…
      </span>
    );
  }

  if (status === 'pending') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 px-2.5 py-0.5 rounded-full whitespace-nowrap">
        <CloudUpload className="w-3 h-3" />
        Menyimpan sebentar lagi…
      </span>
    );
  }

  if (status === 'error') {
    return (
      <span
        title={errorMessage || 'Periksa izin akun atau koneksi lalu klik Simpan untuk mencoba ulang.'}
        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-2.5 py-0.5 rounded-full whitespace-nowrap"
      >
        <AlertCircle className="w-3 h-3" />
        Gagal menyimpan
      </span>
    );
  }

  const clock = formatClock(lastSavedAt);
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-2.5 py-0.5 rounded-full whitespace-nowrap">
      <Check className="w-3 h-3" />
      {clock ? `Tersimpan otomatis ${clock}` : 'Tersimpan otomatis'}
    </span>
  );
}
