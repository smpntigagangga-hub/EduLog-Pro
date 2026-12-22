import { useState } from 'react';
import { Sparkles, X, Check, Loader2, AlertCircle } from 'lucide-react';

export type AiAssistTask =
  | 'analyze_cp'
  | 'suggest_tp'
  | 'suggest_atp_order'
  | 'draft_rpp'
  | 'suggest_questions'
  | 'suggest_assessment';

interface AiAssistantPanelProps {
  open: boolean;
  onClose: () => void;
  task: AiAssistTask;
  title: string;
  contextText: string;
  subject: string;
  phase?: string;
  onApplyText: (text: string) => void;
}

const TASK_INSTRUCTIONS: Record<AiAssistTask, string> = {
  analyze_cp:
    'Analisis teks Capaian Pembelajaran (CP) di bawah menjadi poin elemen, konsep inti, dan saran keterampilan yang perlu dikuasai siswa. Jangan mengubah teks CP resmi.',
  suggest_tp:
    'Berdasarkan CP dan konteks mapel berikut, usulkan 3–5 rumusan Tujuan Pembelajaran (TP) yang ringkas, terukur (KKO), dan siap dimasukkan ke buku nilai.',
  suggest_atp_order:
    'Urutkan daftar TP berikut dari konsep dasar ke kompleks beserta saran alokasi JP per TP dalam format ringkas Bahasa Indonesia.',
  draft_rpp:
    'Buat draf ringkas langkah pembelajaran (Pembukaan, Inti, Penutup) dan asesmen formatif untuk modul ajar sesuai TP & model belajar yang diberikan.',
  suggest_questions:
    'Buat 3 pertanyaan pemantik yang kontekstual dan menggugah nalar kritis siswa sesuai topik berikut.',
  suggest_assessment:
    'Buat saran instrumen asesmen formatif & sumatif sederhana beserta rencana tindak lanjut remedial/pengayaan sesuai topik berikut.',
};

export function AiAssistantPanel({
  open,
  onClose,
  task,
  title,
  contextText,
  subject,
  phase,
  onApplyText,
}: AiAssistantPanelProps) {
  const [promptExtra, setPromptExtra] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleGenerate = async () => {
    setLoading(true);
    setError('');
    setResult('');
    try {
      const resp = await fetch('/api/ai/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task,
          subject: subject || 'Umum',
          phase: phase || '',
          context: contextText.slice(0, 3500),
          extraInstruction: promptExtra.slice(0, 600),
        }),
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(
          data?.error ||
            'Layanan asisten belum tersedia pada lingkungan ini (mode offline / statis). Seluruh fitur manual tetap dapat digunakan seperti biasa.',
        );
      }
      const data = (await resp.json()) as { text?: string };
      if (!data?.text?.trim()) {
        throw new Error('Asisten tidak mengembalikan saran teks. Silakan coba lagi atau isi secara manual.');
      }
      setResult(data.text.trim());
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Tidak dapat menghubungi asisten saat ini. Anda tetap dapat bekerja secara manual.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                {title}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Opsional · Hanya menghasilkan draf saran untuk Anda tinjau sebelum diterapkan.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Tutup asisten"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {TASK_INSTRUCTIONS[task]}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Catatan / Arahan Tambahan (Opsional)
            </label>
            <textarea
              rows={2}
              value={promptExtra}
              onChange={(e) => setPromptExtra(e.target.value)}
              placeholder="Contoh: Gunakan bahasa sederhana untuk siswa kelas VIII, fokus pada diskusi kelompok..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              Data identitas siswa tidak pernah dikirim ke layanan asisten.
            </span>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {loading ? 'Menyusun Draf...' : 'Buat Draf Saran'}
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                Hasil Draf (dapat diedit sebelum diterapkan)
              </label>
              <textarea
                rows={9}
                value={result}
                onChange={(e) => setResult(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 text-xs sm:text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
          >
            Tutup
          </button>
          {result && (
            <button
              type="button"
              onClick={() => {
                onApplyText(result);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Check className="w-4 h-4" />
              Terapkan ke Draf
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
