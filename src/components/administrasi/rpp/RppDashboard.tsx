import { useMemo, useState } from 'react';
import {
  Plus,
  FileText,
  Edit3,
  Copy,
  Eye,
  Archive,
  Trash2,
  BookmarkPlus,
  Search,
  CheckCircle2,
  Clock,
  FilePenLine,
  Sparkles,
  Cloud,
  ExternalLink,
} from 'lucide-react';
import type { LessonPlan } from '../../../types/edulog';
import { ADMIN_STATUS_META } from '../../../utils/adminCalc';
import { countCompletedRpmModules } from '../../../utils/rppModels';

interface RppDashboardProps {
  lessonPlans: LessonPlan[];
  onCreateNew: () => void;
  onEdit: (plan: LessonPlan) => void;
  onPreview: (plan: LessonPlan) => void;
  onDuplicateNextMeeting: (plan: LessonPlan) => void;
  onArchive: (plan: LessonPlan) => void;
  onSaveTemplate: (plan: LessonPlan) => void;
  onDelete: (id: string) => void;
}

export function RppDashboard({
  lessonPlans,
  onCreateNew,
  onEdit,
  onPreview,
  onDuplicateNextMeeting,
  onArchive,
  onSaveTemplate,
  onDelete,
}: RppDashboardProps) {
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const activePlans = useMemo(
    () =>
      [...lessonPlans]
        .filter((p) => !p.isArchived)
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')),
    [lessonPlans],
  );

  const subjectOptions = useMemo(
    () => Array.from(new Set(activePlans.map((p) => p.subject).filter(Boolean))).sort(),
    [activePlans],
  );
  const classOptions = useMemo(
    () => Array.from(new Set(activePlans.map((p) => p.className || 'Semua Kelas').filter(Boolean))).sort(),
    [activePlans],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activePlans.filter((p) => {
      if (subjectFilter !== 'ALL' && p.subject !== subjectFilter) return false;
      if (classFilter !== 'ALL' && (p.className || 'Semua Kelas') !== classFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.subject} ${p.element || ''} ${p.className || ''} ${(p.materialNames || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activePlans, search, subjectFilter, classFilter, statusFilter]);

  const draftCount = activePlans.filter((p) => p.status === 'draft' || p.status === 'needs_update').length;
  const finalCount = activePlans.filter((p) => p.status === 'final').length;
  const latestEdit = activePlans[0]?.updatedAt;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-emerald-700 to-teal-700 text-white rounded-2xl p-5 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium bg-white/15 px-2.5 py-0.5 rounded-full mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>RPP/RPM Modular Generator — Pembelajaran Mendalam</span>
          </div>
          <h2 className="text-xl font-bold tracking-tight">Rencana Pelaksanaan Pembelajaran (RPP/RPM)</h2>
          <p className="text-xs sm:text-sm text-emerald-50/90 mt-1 max-w-2xl">
            Susun, edit, validasi keselarasan, dan cetak RPP/RPM secara modular — terintegrasi langsung dengan Kelola Materi, CP, Elemen, TP, ATP, dan Kalender Pendidikan EduLog Pro.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white text-emerald-800 font-semibold text-sm shadow hover:bg-emerald-50 transition-colors shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Buat RPP/RPM Baru</span>
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Total Dokumen</span>
            <FileText className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1">{activePlans.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Draf / Revisi</span>
            <FilePenLine className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-amber-600 mt-1">{draftCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Final / Siap Pakai</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{finalCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Terakhir Diedit</span>
            <Clock className="w-4 h-4 text-sky-500" />
          </div>
          <p className="text-sm font-semibold text-slate-800 mt-2 truncate">
            {latestEdit
              ? new Date(latestEdit).toLocaleDateString('id-ID', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : 'Belum ada'}
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col md:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul, materi, elemen, atau kelas..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
          />
        </div>
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="ALL">Semua Mapel</option>
          {subjectOptions.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="ALL">Semua Kelas</option>
          {classOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="ALL">Semua Status</option>
          <option value="draft">Draf</option>
          <option value="review">Ditinjau</option>
          <option value="needs_update">Perlu Revisi</option>
          <option value="final">Final</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center">
          <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-800">
            {activePlans.length === 0 ? 'Belum ada dokumen RPP/RPM' : 'Tidak ada dokumen sesuai filter'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-md mx-auto">
            {activePlans.length === 0
              ? 'Mulai buat RPP/RPM pertama Anda. Data identitas, materi, CP, elemen, TP, dan ATP akan diambil otomatis dari EduLog Pro.'
              : 'Ubah kata kunci pencarian atau pilih filter lain.'}
          </p>
          {activePlans.length === 0 && (
            <button
              type="button"
              onClick={onCreateNew}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Buat RPP/RPM Sekarang</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((plan) => {
            const st = ADMIN_STATUS_META[plan.status] || ADMIN_STATUS_META.draft;
            const prog = countCompletedRpmModules(plan);
            const pct = Math.round((prog.completed / prog.total) * 100);
            const alignStatus = plan.rpmData?.alignmentReport?.overallStatus;

            return (
              <div
                key={plan.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm hover:border-emerald-300 transition-colors flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900 line-clamp-2">
                        {plan.title}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        {plan.subject} · Fase {plan.phase} · {plan.className || 'Semua Kelas'} · {plan.semester} {plan.academicYear}
                      </p>
                    </div>
                    <span className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border shrink-0 ${st.badgeClass}`}>
                      {st.label}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 mt-3 text-[11px]">
                    {plan.element && (
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                        Elemen: {plan.element}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                      {plan.tpIds.length} TP
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                      {plan.timeAllocation}
                    </span>
                    {plan.rpmData?.learningDesign?.selectedModel && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                        {plan.rpmData.learningDesign.selectedModel}
                      </span>
                    )}
                    {alignStatus && (
                      <span
                        className={`px-2 py-0.5 rounded-md border font-medium ${
                          alignStatus === 'Sesuai'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : alignStatus === 'Perlu perbaikan'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        Keselarasan: {alignStatus}
                      </span>
                    )}
                    {plan.driveSyncStatus === 'synced' && plan.driveWebViewLink ? (
                      <a
                        href={plan.driveWebViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium hover:bg-emerald-100"
                        title="Buka file JSON RPP di Google Drive sekolah"
                      >
                        <Cloud className="w-3 h-3" />
                        <span>Tersimpan di Drive</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ) : plan.driveSyncStatus === 'synced' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                        <Cloud className="w-3 h-3" />
                        <span>Tersimpan di Drive</span>
                      </span>
                    ) : plan.driveSyncStatus === 'pending_drive' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 font-medium">
                        <Cloud className="w-3 h-3" />
                        <span>Antre Drive Sekolah</span>
                      </span>
                    ) : plan.driveSyncStatus === 'error' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 font-medium">
                        <Cloud className="w-3 h-3" />
                        <span>Gagal ke Drive</span>
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-3">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                      <span>Kelengkapan modul</span>
                      <span className="font-medium text-slate-700">
                        {prog.completed}/{prog.total} modul ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onEdit(plan)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Buka Editor</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onPreview(plan)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white text-slate-700 border border-slate-200 text-xs font-medium hover:bg-slate-50 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Pratinjau</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onDuplicateNextMeeting(plan)}
                      title="Duplikasi untuk pertemuan berikutnya"
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSaveTemplate(plan)}
                      title="Simpan sebagai template"
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                    >
                      <BookmarkPlus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onArchive(plan)}
                      title="Arsipkan dokumen"
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-amber-50 hover:text-amber-700 cursor-pointer"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(plan.id)}
                      title="Hapus RPP/RPM"
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
