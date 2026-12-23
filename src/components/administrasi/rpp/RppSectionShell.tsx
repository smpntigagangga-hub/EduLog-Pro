import { useState, type ReactNode } from 'react';
import {
  Sparkles,
  PencilLine,
  Save,
  RotateCcw,
  History,
  Eye,
  Loader2,
  Check,
  RefreshCw,
} from 'lucide-react';
import type { RpmModuleHistoryEntry } from '../../../types/edulog';

interface RppSectionShellProps {
  title: string;
  subtitle: string;
  hasContent: boolean;
  isGenerating?: boolean;
  generatingElapsedSec?: number;
  isEditing: boolean;
  onToggleEdit: () => void;
  onGenerate?: () => void;
  generateLabel?: string;
  regenerateLabel?: string;
  onSaveSection: () => void;
  onResetSection: () => void;
  onPreviewSection?: () => void;
  isPreviewOpen?: boolean;
  history?: RpmModuleHistoryEntry[];
  onRestoreVersion?: (entry: RpmModuleHistoryEntry) => void;
  lastEngine?: 'ai' | 'manual' | 'local';
  lastUpdatedAt?: string;
  disabled?: boolean;
  children: ReactNode;
  previewNode?: ReactNode;
}

export function RppSectionShell({
  title,
  subtitle,
  hasContent,
  isGenerating = false,
  generatingElapsedSec = 0,
  isEditing,
  onToggleEdit,
  onGenerate,
  generateLabel = 'Generate dengan AI',
  regenerateLabel = 'Generate ulang',
  onSaveSection,
  onResetSection,
  onPreviewSection,
  isPreviewOpen = false,
  history = [],
  onRestoreVersion,
  lastEngine,
  lastUpdatedAt,
  disabled = false,
  children,
  previewNode,
}: RppSectionShellProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const engineLabel =
    lastEngine === 'ai'
      ? 'AI Gemini'
      : lastEngine === 'local'
        ? 'Mode Lokal'
        : lastEngine === 'manual'
          ? 'Edit Manual'
          : null;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/70">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-base font-semibold text-slate-900">{title}</h3>
            {engineLabel && (
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                  lastEngine === 'ai'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : lastEngine === 'local'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {engineLabel}
              </span>
            )}
            {lastUpdatedAt && (
              <span className="text-[11px] text-slate-500">
                Diperbarui{' '}
                {new Date(lastUpdatedAt).toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 mt-0.5">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onGenerate && (
            <button
              type="button"
              disabled={disabled || isGenerating}
              onClick={onGenerate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Memproses {generatingElapsedSec}d...</span>
                </>
              ) : hasContent ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{regenerateLabel}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{generateLabel}</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            disabled={isGenerating}
            onClick={onToggleEdit}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              isEditing
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {isEditing ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Selesai Edit</span>
              </>
            ) : (
              <>
                <PencilLine className="w-3.5 h-3.5" />
                <span>Edit Manual</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isGenerating}
            onClick={onSaveSection}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white text-emerald-700 border border-emerald-200 hover:bg-emerald-50 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Simpan</span>
          </button>

          {onPreviewSection && (
            <button
              type="button"
              onClick={onPreviewSection}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                isPreviewOpen
                  ? 'bg-sky-50 text-sky-700 border-sky-200'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Pratinjau</span>
            </button>
          )}

          {history.length > 0 && onRestoreVersion && (
            <button
              type="button"
              onClick={() => setShowHistory((s) => !s)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer"
              title="Riwayat versi modul ini"
            >
              <History className="w-3.5 h-3.5" />
              <span>{history.length}</span>
            </button>
          )}

          {hasContent && !confirmReset && (
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white text-rose-600 border border-rose-200 hover:bg-rose-50 disabled:opacity-50 transition-colors cursor-pointer"
              title="Reset bagian ini saja"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
        </div>
      </div>

      {confirmReset && (
        <div className="px-5 py-3 bg-rose-50 border-b border-rose-200 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-800">
          <span>
            Yakin ingin mereset bagian <strong>{title}</strong> saja? Modul lainnya tidak akan berubah.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="px-3 py-1 rounded-md bg-white border border-slate-300 text-slate-700 font-medium hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmReset(false);
                onResetSection();
              }}
              className="px-3 py-1 rounded-md bg-rose-600 text-white font-medium hover:bg-rose-700 cursor-pointer"
            >
              Ya, Reset Bagian Ini
            </button>
          </div>
        </div>
      )}

      {showHistory && history.length > 0 && onRestoreVersion && (
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-slate-700">
              Riwayat Versi Modul ({history.length} tersimpan)
            </p>
            <button
              type="button"
              onClick={() => setShowHistory(false)}
              className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Tutup
            </button>
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {history.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-medium text-slate-800 truncate">{entry.label}</p>
                  <p className="text-slate-500">
                    {new Date(entry.savedAt).toLocaleString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    · {entry.engine === 'ai' ? 'AI' : entry.engine === 'local' ? 'Lokal' : 'Manual'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onRestoreVersion(entry);
                    setShowHistory(false);
                  }}
                  className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium hover:bg-emerald-100 shrink-0 cursor-pointer"
                >
                  Pulihkan
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="p-5">{isPreviewOpen && previewNode ? previewNode : children}</div>
    </div>
  );
}
