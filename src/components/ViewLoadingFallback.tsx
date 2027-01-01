import { Loader2 } from 'lucide-react';

interface ViewLoadingFallbackProps {
  label?: string;
}

export function ViewLoadingFallback({ label = 'Memuat halaman...' }: ViewLoadingFallbackProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[280px] w-full flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200/80 bg-white/70 p-8 text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300"
    >
      <Loader2 className="h-7 w-7 animate-spin text-indigo-600 dark:text-indigo-400" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}
