import { useMemo, useState } from 'react';
import {
  Archive,
  RotateCcw,
  Trash2,
  History,
  LayoutTemplate,
  Search,
  CopyPlus,
} from 'lucide-react';
import {
  formatDateIndo,
  type AdminArchiveItem,
  type DocumentRevision,
  type DocumentTemplate,
  type UserProfile,
} from '../../types/edulog';
import { ADMIN_STATUS_META } from '../../utils/adminCalc';

interface ArsipDokumenViewProps {
  user: UserProfile;
  archives: AdminArchiveItem[];
  revisions: DocumentRevision[];
  templates: DocumentTemplate[];
  onRestoreArchive: (item: AdminArchiveItem) => Promise<void>;
  onDeleteArchive: (id: string) => Promise<void>;
  onUseTemplate: (tpl: DocumentTemplate) => Promise<void>;
  onDeleteTemplate: (id: string) => Promise<void>;
}

const DOC_TYPE_LABELS: Record<string, string> = {
  kalender: 'Kalender',
  minggu_efektif: 'Minggu Efektif',
  cp: 'CP',
  atp: 'ATP',
  rpp: 'RPP Modular',
  jadwal: 'Jadwal',
};

export function ArsipDokumenView({
  user,
  archives,
  revisions,
  templates,
  onRestoreArchive,
  onDeleteArchive,
  onUseTemplate,
  onDeleteTemplate,
}: ArsipDokumenViewProps) {
  const [subTab, setSubTab] = useState<'archives' | 'templates' | 'revisions'>('archives');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');

  const filteredArchives = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...archives]
      .sort((a, b) => b.archivedAt.localeCompare(a.archivedAt))
      .filter((a) => (typeFilter === 'ALL' ? true : a.docType === typeFilter))
      .filter((a) =>
        !q
          ? true
          : a.title.toLowerCase().includes(q) ||
            (a.subject || '').toLowerCase().includes(q) ||
            a.academicYear.toLowerCase().includes(q),
      );
  }, [archives, query, typeFilter]);

  const filteredTemplates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...templates]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .filter((t) => (typeFilter === 'ALL' ? true : t.docType === typeFilter))
      .filter((t) =>
        !q
          ? true
          : t.name.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q),
      );
  }, [templates, query, typeFilter]);

  const filteredRevisions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...revisions]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .filter((r) => (typeFilter === 'ALL' ? true : r.docType === typeFilter))
      .filter((r) =>
        !q
          ? true
          : r.summary.toLowerCase().includes(q) ||
            r.changedByName.toLowerCase().includes(q) ||
            r.docType.toLowerCase().includes(q),
      )
      .slice(0, 100);
  }, [revisions, query, typeFilter]);

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Archive className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Arsip, Template & Riwayat Revisi
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola dokumen administrasi yang diarsipkan, template siap pakai, serta jejak revisi dokumen Anda.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('archives')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              subTab === 'archives'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            Arsip ({archives.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('templates')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              subTab === 'templates'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            Template ({templates.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('revisions')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              subTab === 'revisions'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Riwayat ({revisions.length})
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari judul, mata pelajaran, ringkasan revisi..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
        >
          <option value="ALL">Semua Jenis Dokumen</option>
          <option value="kalender">Kalender</option>
          <option value="minggu_efektif">Minggu Efektif</option>
          <option value="cp">CP</option>
          <option value="atp">ATP</option>
          <option value="rpp">RPP Modular</option>
          <option value="jadwal">Jadwal</option>
        </select>
      </div>

      {/* Archives */}
      {subTab === 'archives' && (
        <div className="space-y-3">
          {filteredArchives.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center text-xs text-slate-500">
              Belum ada dokumen yang diarsipkan. Anda dapat mengarsipkan RPP Modular dari menu RPP Modular.
            </div>
          ) : (
            filteredArchives.map((item) => (
              <div
                key={item.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      {DOC_TYPE_LABELS[item.docType] || item.docType}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${ADMIN_STATUS_META[item.status]?.badgeClass || ''}`}
                    >
                      {ADMIN_STATUS_META[item.status]?.label || item.status}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Diarsipkan {formatDateIndo(item.archivedAt.slice(0, 10))}
                    </span>
                  </div>
                  <h4 className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                    {item.title}
                  </h4>
                  <p className="text-xs text-slate-500">
                    {item.subject ? `${item.subject} · ` : ''}TA {item.academicYear} · Semester{' '}
                    {item.semester}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRestoreArchive(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Pulihkan
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteArchive(item.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Templates */}
      {subTab === 'templates' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredTemplates.length === 0 ? (
            <div className="md:col-span-2 bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center text-xs text-slate-500">
              Belum ada template tersimpan. Buka RPP Modular lalu klik ikon template untuk menyimpan draf sebagai template siap pakai.
            </div>
          ) : (
            filteredTemplates.map((tpl) => {
              const canDelete = !tpl.isOfficial || user.role === 'admin' || tpl.ownerId === user.uid;
              return (
                <div
                  key={tpl.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                        {DOC_TYPE_LABELS[tpl.docType] || tpl.docType}
                      </span>
                      {tpl.isOfficial && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                          Resmi
                        </span>
                      )}
                    </div>
                    <h4 className="font-semibold text-sm text-slate-900 dark:text-white">
                      {tpl.name}
                    </h4>
                    <p className="text-xs text-slate-500 line-clamp-2">
                      {tpl.description || 'Template dokumen siap digunakan ulang.'}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-[11px] text-slate-400">
                      {formatDateIndo(tpl.updatedAt.slice(0, 10))}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onUseTemplate(tpl)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        <CopyPlus className="w-3.5 h-3.5" />
                        Gunakan
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => onDeleteTemplate(tpl.id)}
                          className="p-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          aria-label="Hapus template"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Revisions */}
      {subTab === 'revisions' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {filteredRevisions.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Belum ada riwayat revisi yang tercatat.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRevisions.map((rev) => (
                <li
                  key={rev.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                        {DOC_TYPE_LABELS[rev.docType] || rev.docType}
                      </span>
                      <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                        v{rev.version}
                      </span>
                      <span className="text-slate-700 dark:text-slate-200 font-medium">
                        {rev.summary}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Oleh {rev.changedByName}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                    {rev.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
