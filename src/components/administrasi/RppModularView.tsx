import { useMemo, useState, type FormEvent } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Copy,
  Printer,
  Archive,
  Sparkles,
  FileText,
  Save,
  X,
  BookOpen,
} from 'lucide-react';
import {
  createSafeId,
  formatDateIndo,
  type AdminDocStatus,
  type CurriculumPlan,
  type LearningObjective,
  type LessonPlan,
  type SchoolCalendar,
  type SchoolClass,
  type Semester,
  type UserProfile,
} from '../../types/edulog';
import { ADMIN_STATUS_META, resolveSchoolId } from '../../utils/adminCalc';
import { escapeHtml, printDocumentWithLetterhead, renderHtmlLines } from '../../utils/adminExport';
import { AiAssistantPanel } from './AiAssistantPanel';

interface RppModularViewProps {
  user: UserProfile;
  activeClass: SchoolClass | null;
  tps: LearningObjective[];
  curriculumPlans: CurriculumPlan[];
  lessonPlans: LessonPlan[];
  activeCalendar: SchoolCalendar | null;
  onSaveRpp: (rpp: LessonPlan, summary: string) => Promise<void>;
  onDeleteRpp: (id: string) => Promise<void>;
  onArchiveRpp: (rpp: LessonPlan) => Promise<void>;
  onSaveTemplateFromRpp: (rpp: LessonPlan) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

const EMPTY_FORM = (
  subject: string,
  year: string,
  semester: Semester,
  className: string,
) => ({
  title: '',
  subject,
  phase: 'D',
  className,
  academicYear: year,
  semester,
  planScope: 'meeting' as 'meeting' | 'unit' | 'semester',
  meetingNumber: 'Pertemuan 1',
  unitName: 'Unit 1',
  timeAllocation: '2 x 40 menit (2 JP)',
  meetingCount: 1,
  cpId: '',
  atpId: '',
  tpIds: [] as string[],
  initialKnowledge: '',
  p5Profile: '',
  learningModel: '',
  method: '',
  media: '',
  sources: '',
  essentialQuestions: '',
  openingActivity: '',
  coreActivity: '',
  closingActivity: '',
  differentiation: '',
  assessment: '',
  reflection: '',
  remedialEnrichment: '',
  attachments: '',
  notes: '',
  status: 'draft' as AdminDocStatus,
});

export function RppModularView({
  user,
  activeClass,
  tps,
  curriculumPlans,
  lessonPlans,
  activeCalendar,
  onSaveRpp,
  onDeleteRpp,
  onArchiveRpp,
  onSaveTemplateFromRpp,
  notify,
}: RppModularViewProps) {
  const schoolId = resolveSchoolId(user);
  const cps = useMemo(
    () => curriculumPlans.filter((p) => p.planType === 'cp' && !p.isArchived),
    [curriculumPlans],
  );
  const atps = useMemo(
    () => curriculumPlans.filter((p) => p.planType === 'atp' && !p.isArchived),
    [curriculumPlans],
  );
  const activeRpps = useMemo(
    () => lessonPlans.filter((r) => !r.isArchived).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [lessonPlans],
  );
  const tpMap = useMemo(() => new Map(tps.map((t) => [t.id, t])), [tps]);

  const [scopeFilter, setScopeFilter] = useState<'ALL' | 'meeting' | 'unit' | 'semester'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LessonPlan | null>(null);
  const [form, setForm] = useState(
    EMPTY_FORM(
      activeClass?.subject || user.subject || 'Matematika',
      activeCalendar?.academicYear || '2026/2027',
      activeCalendar?.semester || 'Ganjil',
      activeClass?.name || '',
    ),
  );
  const [aiOpen, setAiOpen] = useState(false);
  const [aiTargetField, setAiTargetField] = useState<'coreActivity' | 'essentialQuestions' | 'assessment'>('coreActivity');

  const openNew = (presetTpIds: string[] = []) => {
    setEditing(null);
    const next = EMPTY_FORM(
      activeClass?.subject || user.subject || 'Matematika',
      activeCalendar?.academicYear || '2026/2027',
      activeCalendar?.semester || 'Ganjil',
      activeClass?.name || '',
    );
    next.tpIds = presetTpIds;
    next.cpId = cps[0]?.id || '';
    next.atpId = atps[0]?.id || '';
    setForm(next);
    setModalOpen(true);
  };

  const openEdit = (rpp: LessonPlan) => {
    setEditing(rpp);
    setForm({
      title: rpp.title,
      subject: rpp.subject,
      phase: rpp.phase,
      className: rpp.className || '',
      academicYear: rpp.academicYear,
      semester: rpp.semester,
      planScope: rpp.planScope,
      meetingNumber: rpp.meetingNumber || '',
      unitName: rpp.unitName || '',
      timeAllocation: rpp.timeAllocation,
      meetingCount: rpp.meetingCount,
      cpId: rpp.cpId || '',
      atpId: rpp.atpId || '',
      tpIds: rpp.tpIds || [],
      initialKnowledge: rpp.initialKnowledge || '',
      p5Profile: rpp.p5Profile || '',
      learningModel: rpp.learningModel || '',
      method: rpp.method || '',
      media: rpp.media || '',
      sources: rpp.sources || '',
      essentialQuestions: rpp.essentialQuestions || '',
      openingActivity: rpp.openingActivity || '',
      coreActivity: rpp.coreActivity || '',
      closingActivity: rpp.closingActivity || '',
      differentiation: rpp.differentiation || '',
      assessment: rpp.assessment || '',
      reflection: rpp.reflection || '',
      remedialEnrichment: rpp.remedialEnrichment || '',
      attachments: rpp.attachments || '',
      notes: rpp.notes || '',
      status: rpp.status,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      notify('warning', 'Judul RPP / Modul Ajar wajib diisi.');
      return;
    }
    const now = new Date().toISOString();
    const payload: LessonPlan = editing
      ? {
          ...editing,
          ...form,
          title: form.title.trim().slice(0, 240),
          classId: activeClass?.id || editing.classId,
          calendarVersion: activeCalendar?.version ?? editing.calendarVersion,
          version: editing.version + 1,
          updatedAt: now,
        }
      : {
          id: createSafeId('rpp'),
          ownerId: user.uid,
          schoolId,
          classId: activeClass?.id,
          ...form,
          title: form.title.trim().slice(0, 240),
          calendarVersion: activeCalendar?.version ?? 0,
          version: 1,
          isArchived: false,
          createdAt: now,
          updatedAt: now,
        };
    await onSaveRpp(
      payload,
      editing ? `Memperbarui RPP v${payload.version}: ${payload.title}` : `Membuat RPP: ${payload.title}`,
    );
    setModalOpen(false);
  };

  const handleDuplicate = async (rpp: LessonPlan) => {
    const now = new Date().toISOString();
    await onSaveRpp(
      {
        ...rpp,
        id: createSafeId('rpp'),
        title: `${rpp.title} (Salinan)`,
        status: 'draft',
        version: 1,
        createdAt: now,
        updatedAt: now,
      },
      `Menduplikasi RPP ${rpp.title}`,
    );
  };

  const renderRppHtml = (rpp: LessonPlan) => {
    const linkedTps = (rpp.tpIds || []).map((id) => tpMap.get(id)).filter(Boolean);
    const linkedCp = cps.find((c) => c.id === rpp.cpId);
    return `
      <table class="meta-table">
        <tr><td style="width:28%"><strong>Mata Pelajaran</strong></td><td>: ${escapeHtml(rpp.subject)}</td><td style="width:22%"><strong>Tahun Ajaran</strong></td><td>: ${escapeHtml(rpp.academicYear)} (${escapeHtml(rpp.semester)})</td></tr>
        <tr><td><strong>Kelas / Fase</strong></td><td>: ${escapeHtml(rpp.className || '-')} / Fase ${escapeHtml(rpp.phase)}</td><td><strong>Alokasi Waktu</strong></td><td>: ${escapeHtml(rpp.timeAllocation)} (${rpp.meetingCount}x pertemuan)</td></tr>
        <tr><td><strong>Unit / Pertemuan</strong></td><td>: ${escapeHtml([rpp.unitName, rpp.meetingNumber].filter(Boolean).join(' · ') || '-')}</td><td><strong>Status / Versi</strong></td><td>: ${escapeHtml(ADMIN_STATUS_META[rpp.status].label)} · v${rpp.version}</td></tr>
      </table>
      ${linkedCp ? `<div class="section-title">Capaian Pembelajaran (CP)</div><p>${renderHtmlLines(linkedCp.description)}</p>` : ''}
      <div class="section-title">Tujuan Pembelajaran (TP)</div>
      <p>${linkedTps.length > 0 ? linkedTps.map((t) => `<strong>${escapeHtml(t!.code)}:</strong> ${escapeHtml(t!.description)}`).join('<br/>') : '-'}</p>
      <div class="section-title">Profil Pelajar Pancasila &amp; Kompetensi Awal</div>
      <p><strong>Kompetensi Awal:</strong> ${renderHtmlLines(rpp.initialKnowledge)}<br/><strong>Profil Lulusan/P5:</strong> ${renderHtmlLines(rpp.p5Profile)}</p>
      <div class="section-title">Pendekatan, Media &amp; Sumber Belajar</div>
      <p><strong>Model:</strong> ${escapeHtml(rpp.learningModel || '-')} · <strong>Metode:</strong> ${escapeHtml(rpp.method || '-')}<br/><strong>Media:</strong> ${renderHtmlLines(rpp.media)}<br/><strong>Sumber:</strong> ${renderHtmlLines(rpp.sources)}</p>
      <div class="section-title">Pertanyaan Pemantik</div><p>${renderHtmlLines(rpp.essentialQuestions)}</p>
      <div class="section-title">Kegiatan Pembelajaran</div>
      <p><strong>A. Pendahuluan:</strong><br/>${renderHtmlLines(rpp.openingActivity)}</p>
      <p><strong>B. Kegiatan Inti:</strong><br/>${renderHtmlLines(rpp.coreActivity)}</p>
      <p><strong>C. Penutup:</strong><br/>${renderHtmlLines(rpp.closingActivity)}</p>
      <div class="section-title">Diferensiasi, Asesmen &amp; Tindak Lanjut</div>
      <p><strong>Diferensiasi:</strong> ${renderHtmlLines(rpp.differentiation)}</p>
      <p><strong>Asesmen:</strong> ${renderHtmlLines(rpp.assessment)}</p>
      <p><strong>Remedial &amp; Pengayaan:</strong> ${renderHtmlLines(rpp.remedialEnrichment)}</p>
      <div class="section-title">Refleksi, Lampiran &amp; Catatan</div>
      <p><strong>Refleksi Guru:</strong> ${renderHtmlLines(rpp.reflection)}<br/><strong>Lampiran:</strong> ${renderHtmlLines(rpp.attachments)}<br/><strong>Catatan:</strong> ${renderHtmlLines(rpp.notes)}</p>
    `;
  };

  const handlePrintSingle = (rpp: LessonPlan) => {
    printDocumentWithLetterhead({
      user,
      title: `MODUL AJAR / RPP — ${rpp.title.toUpperCase()}`,
      subtitle: `${rpp.subject} · TA ${rpp.academicYear} · Semester ${rpp.semester}`,
      bodyHtml: renderRppHtml(rpp),
    });
  };

  const handlePrintSemesterBundle = () => {
    if (activeRpps.length === 0) return;
    const bundleHtml = activeRpps
      .map(
        (rpp, i) =>
          `<div class="${i > 0 ? 'page-break' : ''}"><h2 style="font-size:12pt;margin:0 0 8px;text-align:center">${i + 1}. ${escapeHtml(rpp.title)}</h2>${renderRppHtml(rpp)}</div>`,
      )
      .join('');
    printDocumentWithLetterhead({
      user,
      title: 'KOMPILASI MODUL AJAR / RPP SEMESTER',
      subtitle: `${user.subject || ''} · ${activeRpps.length} Modul · TA ${activeCalendar?.academicYear || '2026/2027'}`,
      bodyHtml: bundleHtml,
    });
  };

  const filtered = activeRpps.filter((r) => scopeFilter === 'ALL' || r.planScope === scopeFilter);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'meeting', 'unit', 'semester'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setScopeFilter(s)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                scopeFilter === s
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {s === 'ALL' ? `Semua (${activeRpps.length})` : s === 'meeting' ? 'Per Pertemuan' : s === 'unit' ? 'Per Unit' : 'Semester'}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handlePrintSemesterBundle}
            disabled={activeRpps.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" /> Gabung &amp; Cetak Semester
          </button>
          <button
            onClick={() => openNew()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Buat RPP Modular
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-2">
          <BookOpen className="w-8 h-8 mx-auto text-slate-400" />
          <p className="text-sm text-slate-500">Belum ada modul ajar / RPP. Klik Buat RPP Modular untuk memulai.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((rpp) => {
            const tpCodes = (rpp.tpIds || []).map((id) => tpMap.get(id)?.code).filter(Boolean);
            return (
              <article key={rpp.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className={`px-2 py-0.5 rounded-full font-bold ${ADMIN_STATUS_META[rpp.status].badgeClass}`}>
                        {ADMIN_STATUS_META[rpp.status].label}
                      </span>
                      <span className="font-mono text-slate-400">v{rpp.version}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500">{rpp.planScope === 'meeting' ? 'Pertemuan' : rpp.planScope === 'unit' ? 'Unit' : 'Semester'}</span>
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white leading-snug">
                      {rpp.title}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {rpp.subject} · {rpp.className || 'Semua Kelas'} · {rpp.timeAllocation}
                    </p>
                  </div>
                </div>
                {tpCodes.length > 0 && (
                  <div className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400">
                    TP: {tpCodes.join(', ')}
                  </div>
                )}
                <div className="text-[11px] text-slate-400">
                  Diperbarui {formatDateIndo(rpp.updatedAt)}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button onClick={() => openEdit(rpp)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer">
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button onClick={() => handlePrintSingle(rpp)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer">
                    <Printer className="w-3.5 h-3.5" /> Cetak
                  </button>
                  <button onClick={() => handleDuplicate(rpp)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Duplikasi">
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => onSaveTemplateFromRpp(rpp)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Simpan sebagai Template">
                    <FileText className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => onArchiveRpp(rpp)} className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer" title="Arsipkan">
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => onDeleteRpp(rpp.id)} className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer ml-auto" title="Hapus">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 18-Section RPP Editor Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form onSubmit={handleSubmit} className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl flex flex-col max-h-[92vh]">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <h3 className="font-display text-base sm:text-lg font-bold">
                {editing ? 'Edit RPP Modular (18 Bagian)' : 'Buat RPP Modular Baru'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs sm:text-sm">
              {/* Identitas & Scope */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Judul Modul Ajar / RPP</label>
                  <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" required />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as AdminDocStatus }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
                    {(['draft', 'review', 'final', 'needs_update'] as AdminDocStatus[]).map((s) => (
                      <option key={s} value={s}>{ADMIN_STATUS_META[s].label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Mata Pelajaran</label>
                  <input value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Kelas</label>
                  <input value={form.className} onChange={(e) => setForm((f) => ({ ...f, className: e.target.value }))} placeholder="VIII-A" className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Alokasi Waktu</label>
                  <input value={form.timeAllocation} onChange={(e) => setForm((f) => ({ ...f, timeAllocation: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Cakupan Modul</label>
                  <select value={form.planScope} onChange={(e) => setForm((f) => ({ ...f, planScope: e.target.value as 'meeting' | 'unit' | 'semester' }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="meeting">Per Pertemuan</option>
                    <option value="unit">Per Unit</option>
                    <option value="semester">Semester</option>
                  </select>
                </div>
              </div>

              {/* TP Selector */}
              {tps.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold mb-1.5">Pilih Tujuan Pembelajaran (TP Terintegrasi)</label>
                  <div className="flex flex-wrap gap-2">
                    {tps.map((tp) => {
                      const on = form.tpIds.includes(tp.id);
                      return (
                        <button
                          key={tp.id}
                          type="button"
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              tpIds: on ? f.tpIds.filter((id) => id !== tp.id) : [...f.tpIds, tp.id],
                            }))
                          }
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                            on ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {tp.code}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Remaining Modular Sections */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Kompetensi Awal</label>
                  <textarea rows={2} value={form.initialKnowledge} onChange={(e) => setForm((f) => ({ ...f, initialKnowledge: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Profil Lulusan / P5</label>
                  <textarea rows={2} value={form.p5Profile} onChange={(e) => setForm((f) => ({ ...f, p5Profile: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Model Pembelajaran</label>
                  <input value={form.learningModel} onChange={(e) => setForm((f) => ({ ...f, learningModel: e.target.value }))} placeholder="PBL, PjBL, Discovery Learning..." className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Metode</label>
                  <input value={form.method} onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Media / Alat</label>
                  <input value={form.media} onChange={(e) => setForm((f) => ({ ...f, media: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Sumber Belajar</label>
                  <input value={form.sources} onChange={(e) => setForm((f) => ({ ...f, sources: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold">Pertanyaan Pemantik</label>
                  <button type="button" onClick={() => { setAiTargetField('essentialQuestions'); setAiOpen(true); }} className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer">
                    <Sparkles className="w-3 h-3" /> Saran (Opsional)
                  </button>
                </div>
                <textarea rows={2} value={form.essentialQuestions} onChange={(e) => setForm((f) => ({ ...f, essentialQuestions: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Kegiatan Pendahuluan</label>
                <textarea rows={2} value={form.openingActivity} onChange={(e) => setForm((f) => ({ ...f, openingActivity: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold">Kegiatan Inti</label>
                  <button type="button" onClick={() => { setAiTargetField('coreActivity'); setAiOpen(true); }} className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer">
                    <Sparkles className="w-3 h-3" /> Susun Draf (Opsional)
                  </button>
                </div>
                <textarea rows={4} value={form.coreActivity} onChange={(e) => setForm((f) => ({ ...f, coreActivity: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Kegiatan Penutup</label>
                  <textarea rows={2} value={form.closingActivity} onChange={(e) => setForm((f) => ({ ...f, closingActivity: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Diferensiasi</label>
                  <textarea rows={2} value={form.differentiation} onChange={(e) => setForm((f) => ({ ...f, differentiation: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold">Asesmen (Formatif &amp; Sumatif)</label>
                  <button type="button" onClick={() => { setAiTargetField('assessment'); setAiOpen(true); }} className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer">
                    <Sparkles className="w-3 h-3" /> Saran Asesmen (Opsional)
                  </button>
                </div>
                <textarea rows={3} value={form.assessment} onChange={(e) => setForm((f) => ({ ...f, assessment: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Refleksi Guru</label>
                  <textarea rows={2} value={form.reflection} onChange={(e) => setForm((f) => ({ ...f, reflection: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Remedial &amp; Pengayaan</label>
                  <textarea rows={2} value={form.remedialEnrichment} onChange={(e) => setForm((f) => ({ ...f, remedialEnrichment: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Lampiran / LKPD / Catatan</label>
                  <textarea rows={2} value={form.attachments} onChange={(e) => setForm((f) => ({ ...f, attachments: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800" />
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer">Batal</button>
              <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold cursor-pointer">
                <Save className="w-3.5 h-3.5" /> Simpan RPP
              </button>
            </div>
          </form>
        </div>
      )}

      <AiAssistantPanel
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        task={aiTargetField === 'essentialQuestions' ? 'suggest_questions' : aiTargetField === 'assessment' ? 'suggest_assessment' : 'draft_rpp'}
        title={aiTargetField === 'essentialQuestions' ? 'Saran Pertanyaan Pemantik' : aiTargetField === 'assessment' ? 'Saran Asesmen Pembelajaran' : 'Draf Kegiatan Pembelajaran'}
        subject={form.subject}
        phase={form.phase}
        contextText={`Judul: ${form.title}\nModel: ${form.learningModel}\nTP: ${form.tpIds.map((id) => tpMap.get(id)?.description).filter(Boolean).join('; ')}`}
        onApplyText={(text) => setForm((f) => ({ ...f, [aiTargetField]: text }))}
      />
    </div>
  );
}
