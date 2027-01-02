import { useState } from 'react';
import {
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Wand2,
  Calculator,
  ShieldCheck,
  Info,
  Lock,
  Unlock,
  RotateCcw,
  Save,
  Loader2,
} from 'lucide-react';
import type {
  RpmActivityStep,
  RpmAlignmentReport,
  RpmAssessmentModule,
  RpmLearningExperience,
  RpmLkpdModule,
  RpmMeetingExperience,
  RpmMeetingScheduleItem,
  RpmModuleHistoryEntry,
  RpmModuleKey,
  RpmRubricCriterion,
  RpmRubricModule,
} from '../../../types/edulog';
import { createSafeId } from '../../../types/edulog';
import {
  calculateRubricFinalScore,
  calculateRubricWeightTotal,
  computeTimeBalance,
  normalizeExperienceMinutes,
  normalizeWorkspaceTableRows,
} from '../../../utils/rppModels';
import { RppSectionShell } from './RppSectionShell';

interface CommonStageProps {
  isGenerating: boolean;
  elapsedSec: number;
  isEditing: boolean;
  onToggleEdit: () => void;
  onGenerate: () => void;
  onSaveSection: () => void;
  onResetSection: () => void;
  history?: RpmModuleHistoryEntry[];
  onRestoreVersion?: (entry: RpmModuleHistoryEntry) => void;
  lastEngine?: 'ai' | 'manual' | 'local';
  lastUpdatedAt?: string;
}

const PRINCIPLE_OPTIONS: RpmActivityStep['principleTag'][] = [
  'Mindful',
  'Meaningful',
  'Joyful',
  'Mindful & Meaningful',
  'Meaningful & Joyful',
  'Mindful & Joyful',
];

function principleBadgeClass(tag: string): string {
  if (tag.includes('Joyful') && tag.includes('Mindful')) return 'bg-violet-50 text-violet-700 border-violet-200';
  if (tag.includes('Joyful')) return 'bg-amber-50 text-amber-800 border-amber-200';
  if (tag.includes('Mindful')) return 'bg-sky-50 text-sky-700 border-sky-200';
  return 'bg-emerald-50 text-emerald-700 border-emerald-200';
}

export function ExperienceStagePanel({
  experience,
  totalMinutes,
  meetingSchedules,
  selectedModelLabel,
  onChange,
  stage,
}: {
  experience?: RpmLearningExperience;
  totalMinutes: number;
  meetingSchedules?: RpmMeetingScheduleItem[];
  selectedModelLabel: string;
  onChange: (next: RpmLearningExperience) => void;
  stage: CommonStageProps;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const activeSchedules =
    Array.isArray(meetingSchedules) && meetingSchedules.length >= 2 ? meetingSchedules : undefined;
  const balance = computeTimeBalance(experience, totalMinutes, activeSchedules);
  const meetings =
    Array.isArray(experience?.meetingExperiences) && experience.meetingExperiences.length >= 2
      ? experience.meetingExperiences
      : null;

  const updatePhaseSet = (
    meetingIdx: number | null,
    phaseKey: 'memahami' | 'mengaplikasi' | 'merefleksi',
    updater: (prev: RpmLearningExperience['memahami']) => RpmLearningExperience['memahami'],
  ) => {
    if (!experience) return;
    if (meetingIdx !== null && meetings) {
      const nextMeetings = meetings.map((m, idx) =>
        idx === meetingIdx ? { ...m, [phaseKey]: updater(m[phaseKey]) } : m,
      );
      const first = nextMeetings[0];
      onChange({
        ...experience,
        memahami: first.memahami,
        mengaplikasi: first.mengaplikasi,
        merefleksi: first.merefleksi,
        meetingExperiences: nextMeetings,
      });
      return;
    }
    onChange({
      ...experience,
      [phaseKey]: updater(experience[phaseKey]),
    });
  };

  const updateStep = (
    meetingIdx: number | null,
    phaseKey: 'memahami' | 'mengaplikasi' | 'merefleksi',
    stepId: string,
    patch: Partial<RpmActivityStep>,
  ) => {
    updatePhaseSet(meetingIdx, phaseKey, (block) => ({
      ...block,
      steps: block.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)),
    }));
  };

  const addStep = (meetingIdx: number | null, phaseKey: 'memahami' | 'mengaplikasi' | 'merefleksi') => {
    const newStep: RpmActivityStep = {
      id: createSafeId('stp'),
      syntaxLabel: 'Langkah Baru',
      teacherActivity: '',
      studentActivity: '',
      mediaResource: 'LKPD, buku teks',
      durationMinutes: 5,
      tpLink: 'TP terkait',
      assessmentLink: 'Observasi Formatif',
      principleTag: 'Meaningful',
    };
    updatePhaseSet(meetingIdx, phaseKey, (block) => ({
      ...block,
      steps: [...block.steps, newStep],
    }));
  };

  const removeStep = (
    meetingIdx: number | null,
    phaseKey: 'memahami' | 'mengaplikasi' | 'merefleksi',
    stepId: string,
  ) => {
    updatePhaseSet(meetingIdx, phaseKey, (block) => ({
      ...block,
      steps: block.steps.filter((s) => s.id !== stepId),
    }));
  };

  const handleAutoBalance = () => {
    if (!experience) return;
    onChange(normalizeExperienceMinutes(experience, totalMinutes, activeSchedules));
  };

  const phaseMeta: Array<{ key: 'memahami' | 'mengaplikasi' | 'merefleksi'; tone: string }> = [
    { key: 'memahami', tone: 'border-sky-200 bg-sky-50/40' },
    { key: 'mengaplikasi', tone: 'border-emerald-200 bg-emerald-50/40' },
    { key: 'merefleksi', tone: 'border-amber-200 bg-amber-50/40' },
  ];

  const sumBlock = (block?: RpmLearningExperience['memahami']) =>
    (block?.steps || []).reduce((acc, s) => acc + Math.max(0, Math.round(Number(s.durationMinutes) || 0)), 0);

  const hasContent = Boolean(
    meetings
      ? meetings.some((m) => m.mengaplikasi?.steps?.some((s) => s.teacherActivity.trim().length > 0))
      : experience?.mengaplikasi?.steps?.some((s) => s.teacherActivity.trim().length > 0),
  );

  const renderPhaseBlocks = (
    source: Pick<RpmMeetingExperience, 'memahami' | 'mengaplikasi' | 'merefleksi'>,
    meetingIdx: number | null,
  ) => (
    <div className="space-y-3">
      {phaseMeta.map(({ key, tone }) => {
        const block = source[key];
        const phaseMins = sumBlock(block);
        return (
          <div key={key} className={`border rounded-xl p-4 space-y-3 ${tone}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900">{block.title}</h4>
                <p className="text-xs text-slate-600">{block.subtitle} · Total: {phaseMins} menit</p>
              </div>
              {stage.isEditing && (
                <button
                  type="button"
                  onClick={() => addStep(meetingIdx, key)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Langkah</span>
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {block.steps.map((step, idx) => (
                <div key={step.id} className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex-1 min-w-[200px]">
                      {stage.isEditing ? (
                        <input
                          type="text"
                          value={step.syntaxLabel}
                          onChange={(e) => updateStep(meetingIdx, key, step.id, { syntaxLabel: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-sm font-semibold border border-slate-200 rounded-lg"
                        />
                      ) : (
                        <p className="text-sm font-semibold text-slate-900">
                          {idx + 1}. {step.syntaxLabel}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {stage.isEditing ? (
                        <>
                          <select
                            value={step.principleTag}
                            onChange={(e) =>
                              updateStep(meetingIdx, key, step.id, {
                                principleTag: e.target.value as RpmActivityStep['principleTag'],
                              })
                            }
                            className="px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white"
                          >
                            {PRINCIPLE_OPTIONS.map((p) => (
                              <option key={p} value={p}>{p}</option>
                            ))}
                          </select>
                          <label className="inline-flex items-center gap-1 text-xs text-slate-600">
                            <input
                              type="number"
                              min={1}
                              max={300}
                              value={step.durationMinutes}
                              onChange={(e) =>
                                updateStep(meetingIdx, key, step.id, {
                                  durationMinutes: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="w-14 px-2 py-1 text-xs border border-slate-200 rounded-lg text-center"
                            />
                            <span>mnt</span>
                          </label>
                          {block.steps.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeStep(meetingIdx, key, step.id)}
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${principleBadgeClass(step.principleTag)}`}>
                            {step.principleTag}
                          </span>
                          <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                            {step.durationMinutes} menit
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-slate-700 mb-1">Aktivitas Guru</p>
                      {stage.isEditing ? (
                        <textarea
                          rows={3}
                          value={step.teacherActivity}
                          onChange={(e) => updateStep(meetingIdx, key, step.id, { teacherActivity: e.target.value })}
                          className="w-full p-2 border border-slate-200 rounded-lg text-xs"
                          placeholder="Langkah operasional guru..."
                        />
                      ) : (
                        <p className="text-slate-700 whitespace-pre-line">
                          {step.teacherActivity || <span className="italic text-slate-400">Belum diisi. Klik Generate dengan AI atau Edit Manual.</span>}
                        </p>
                      )}
                    </div>
                    <div>
                      <p className="font-semibold text-slate-700 mb-1">Aktivitas Peserta Didik</p>
                      {stage.isEditing ? (
                        <textarea
                          rows={3}
                          value={step.studentActivity}
                          onChange={(e) => updateStep(meetingIdx, key, step.id, { studentActivity: e.target.value })}
                          className="w-full p-2 border border-slate-200 rounded-lg text-xs"
                          placeholder="Langkah operasional siswa..."
                        />
                      ) : (
                        <p className="text-slate-700 whitespace-pre-line">
                          {step.studentActivity || <span className="italic text-slate-400">Belum diisi.</span>}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                    <div>
                      <span className="text-slate-500">Media/Sumber: </span>
                      {stage.isEditing ? (
                        <input
                          type="text"
                          value={step.mediaResource}
                          onChange={(e) => updateStep(meetingIdx, key, step.id, { mediaResource: e.target.value })}
                          className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded"
                        />
                      ) : (
                        <span className="text-slate-800">{step.mediaResource}</span>
                      )}
                    </div>
                    <div>
                      <span className="text-slate-500">Tautan TP: </span>
                      {stage.isEditing ? (
                        <input
                          type="text"
                          value={step.tpLink}
                          onChange={(e) => updateStep(meetingIdx, key, step.id, { tpLink: e.target.value })}
                          className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded"
                        />
                      ) : (
                        <span className="font-medium text-emerald-700">{step.tpLink}</span>
                      )}
                    </div>
                    <div>
                      <span className="text-slate-500">Asesmen: </span>
                      {stage.isEditing ? (
                        <input
                          type="text"
                          value={step.assessmentLink}
                          onChange={(e) => updateStep(meetingIdx, key, step.id, { assessmentLink: e.target.value })}
                          className="w-full mt-0.5 px-2 py-1 border border-slate-200 rounded"
                        />
                      ) : (
                        <span className="text-sky-700">{step.assessmentLink}</span>
                      )}
                    </div>
                  </div>
                  {step.specialNote && (
                    <p className="text-[11px] bg-amber-50 text-amber-800 px-2.5 py-1.5 rounded-lg border border-amber-200">
                      Catatan Pedagogis: {step.specialNote}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );

  const renderPreviewBlock = (
    source: Pick<RpmMeetingExperience, 'memahami' | 'mengaplikasi' | 'merefleksi'>,
  ) => (
    <div className="space-y-3">
      {phaseMeta.map(({ key }) => (
        <div key={key} className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="bg-slate-100 px-3 py-2 font-semibold text-slate-800">
            {source[key].title} ({sumBlock(source[key])} menit)
          </div>
          <div className="divide-y divide-slate-100">
            {source[key].steps.map((s, idx) => (
              <div key={s.id} className="p-3 grid grid-cols-1 md:grid-cols-12 gap-2">
                <div className="md:col-span-3">
                  <p className="font-semibold text-slate-800">
                    {idx + 1}. {s.syntaxLabel}
                  </p>
                  <p className="text-[11px] text-slate-500">{s.durationMinutes} menit · {s.principleTag}</p>
                </div>
                <div className="md:col-span-7 space-y-1 text-slate-700">
                  <p><strong>Guru:</strong> {s.teacherActivity || '-'}</p>
                  <p><strong>Siswa:</strong> {s.studentActivity || '-'}</p>
                </div>
                <div className="md:col-span-2 text-[11px] text-slate-500">
                  <p>{s.mediaResource}</p>
                  <p className="mt-1 font-medium text-emerald-700">{s.tpLink}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <RppSectionShell
      title="Pengalaman Belajar (Pembelajaran Mendalam)"
      subtitle={
        meetings
          ? `${meetings.length} Pertemuan Terpisah · Sintaks: ${selectedModelLabel} · Memahami → Mengaplikasi → Merefleksi`
          : `Sintaks wajib: ${selectedModelLabel} · Memahami → Mengaplikasi → Merefleksi`
      }
      hasContent={hasContent}
      isGenerating={stage.isGenerating}
      generatingElapsedSec={stage.elapsedSec}
      isEditing={stage.isEditing}
      onToggleEdit={stage.onToggleEdit}
      onGenerate={stage.onGenerate}
      onSaveSection={stage.onSaveSection}
      onResetSection={stage.onResetSection}
      onPreviewSection={() => setPreviewOpen((p) => !p)}
      isPreviewOpen={previewOpen}
      history={stage.history}
      onRestoreVersion={stage.onRestoreVersion}
      lastEngine={stage.lastEngine}
      lastUpdatedAt={stage.lastUpdatedAt}
      previewNode={
        experience ? (
          <div className="space-y-5 text-xs sm:text-sm">
            {meetings
              ? meetings.map((m, idx) => (
                  <div key={idx} className="space-y-2.5">
                    <div className="px-3 py-2 rounded-lg bg-indigo-50 border border-indigo-200 font-bold text-indigo-900">
                      Pertemuan {m.meetingNumber}: {m.title || `Pertemuan ${m.meetingNumber}`} ({sumBlock(m.memahami) + sumBlock(m.mengaplikasi) + sumBlock(m.merefleksi)} menit)
                    </div>
                    {renderPreviewBlock(m)}
                  </div>
                ))
              : renderPreviewBlock(experience)}
          </div>
        ) : null
      }
    >
      <div className="space-y-4">
        <div
          className={`rounded-xl border p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
            balance.isBalanced
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-300 text-amber-900'
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
              {balance.isBalanced ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              )}
              <span>
                Total Alokasi Waktu{meetings ? ` (${meetings.length} Pertemuan)` : ''}: {balance.usedMinutes} / {balance.targetMinutes} menit
                {!balance.isBalanced && (
                  <span className="ml-1.5 font-normal">
                    {balance.diffMinutes !== 0
                      ? `(selisih ${balance.diffMinutes > 0 ? '+' : ''}${balance.diffMinutes} menit)`
                      : '(durasi per pertemuan belum sesuai Tahap 2)'}
                  </span>
                )}
              </span>
            </div>
            <p className="text-[11px]">
              Memahami: <strong>{balance.memahamiMinutes} mnt</strong> · Mengaplikasi:{' '}
              <strong>{balance.mengaplikasiMinutes} mnt</strong> · Merefleksi:{' '}
              <strong>{balance.merefleksiMinutes} mnt</strong>
            </p>
            {activeSchedules && (
              <p className="text-[11px] opacity-90">
                Jadwal Tahap 2:{' '}
                {activeSchedules
                  .map((s) => `P${s.meetingNumber}: ${s.jp} JP × ${s.minutesPerJp} mnt (${s.targetMinutes} mnt)`)
                  .join(' · ')}
              </p>
            )}
          </div>
          {!balance.isBalanced && experience && (
            <button
              type="button"
              onClick={handleAutoBalance}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 shrink-0 cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Sesuaikan Waktu Otomatis ({balance.targetMinutes} mnt)</span>
            </button>
          )}
        </div>

        {experience ? (
          <div className="space-y-5">
            {meetings
              ? meetings.map((m, idx) => {
                  const mMinutes = sumBlock(m.memahami) + sumBlock(m.mengaplikasi) + sumBlock(m.merefleksi);
                  const mSchedule = activeSchedules?.[idx];
                  const mTarget = mSchedule?.targetMinutes ?? m.targetMinutes ?? Math.round(totalMinutes / meetings.length);
                  return (
                    <div
                      key={idx}
                      className="border-2 border-indigo-200 rounded-2xl p-4 sm:p-5 bg-white space-y-4 shadow-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-indigo-100">
                        <div className="space-y-0.5 flex-1 min-w-[200px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-md bg-indigo-600 text-white text-[11px] font-bold uppercase tracking-wide">
                              Pertemuan {m.meetingNumber}
                            </span>
                            {m.focusTp && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-medium">
                                Fokus: {m.focusTp}
                              </span>
                            )}
                          </div>
                          {stage.isEditing ? (
                            <input
                              type="text"
                              value={m.title || ''}
                              onChange={(e) => {
                                const nextMeetings = meetings.map((item, i) =>
                                  i === idx ? { ...item, title: e.target.value } : item,
                                );
                                onChange({ ...experience, meetingExperiences: nextMeetings });
                              }}
                              className="w-full mt-1 px-2.5 py-1 text-sm font-bold border border-slate-200 rounded-lg"
                              placeholder={`Judul Pertemuan ${m.meetingNumber}`}
                            />
                          ) : (
                            <h3 className="text-sm sm:text-base font-bold text-slate-900">
                              {m.title || `Pertemuan ${m.meetingNumber}`}
                            </h3>
                          )}
                        </div>
                        <span
                          className={`text-xs font-semibold px-2.5 py-1 rounded-lg border ${
                            mMinutes === mTarget
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-300'
                          }`}
                        >
                          {mSchedule ? `${mSchedule.jp} JP × ${mSchedule.minutesPerJp} mnt · ` : ''}{mMinutes} / {mTarget} menit
                        </span>
                      </div>
                      {renderPhaseBlocks(m, idx)}
                    </div>
                  );
                })
              : renderPhaseBlocks(experience, null)}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <p className="text-xs font-semibold text-slate-800 mb-1">Refleksi Guru</p>
                {stage.isEditing ? (
                  <textarea
                    rows={3}
                    value={experience.teacherReflection || ''}
                    onChange={(e) => onChange({ ...experience, teacherReflection: e.target.value })}
                    className="w-full p-2 border border-slate-200 rounded-lg text-xs bg-white"
                  />
                ) : (
                  <p className="text-xs text-slate-700 whitespace-pre-line">
                    {experience.teacherReflection || 'Belum diisi.'}
                  </p>
                )}
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <p className="text-xs font-semibold text-slate-800 mb-1">Remedial &amp; Pengayaan</p>
                {stage.isEditing ? (
                  <textarea
                    rows={3}
                    value={experience.remedialEnrichment || ''}
                    onChange={(e) => onChange({ ...experience, remedialEnrichment: e.target.value })}
                    className="w-full p-2 border border-slate-200 rounded-lg text-xs bg-white"
                  />
                ) : (
                  <p className="text-xs text-slate-700 whitespace-pre-line">
                    {experience.remedialEnrichment || 'Belum diisi.'}
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-500 py-4 text-center">
            Klik <strong>Generate dengan AI</strong> untuk menyusun langkah pembelajaran lengkap sesuai sintaks {selectedModelLabel}.
          </p>
        )}
      </div>
    </RppSectionShell>
  );
}

export function AssessmentStagePanel({
  assessment,
  onChange,
  stage,
}: {
  assessment?: RpmAssessmentModule;
  onChange: (next: RpmAssessmentModule) => void;
  stage: CommonStageProps;
}) {
  return (
    <RppSectionShell
      title="Asesmen Pembelajaran (Selaras TP & ATP)"
      subtitle="Analisis elemen TP & kata kunci ATP → Asesmen Awal/Diagnostik → Formatif (Observasi) → Sumatif sesuai kompetensi"
      hasContent={Boolean(assessment?.summative?.instrumentTitle)}
      isGenerating={stage.isGenerating}
      generatingElapsedSec={stage.elapsedSec}
      isEditing={stage.isEditing}
      onToggleEdit={stage.onToggleEdit}
      onGenerate={stage.onGenerate}
      onSaveSection={stage.onSaveSection}
      onResetSection={stage.onResetSection}
      history={stage.history}
      onRestoreVersion={stage.onRestoreVersion}
      lastEngine={stage.lastEngine}
      lastUpdatedAt={stage.lastUpdatedAt}
    >
      {!assessment ? (
        <div className="text-center py-8 text-sm text-slate-500">
          Klik <strong>Generate dengan AI</strong> untuk menganalisis elemen TP serta kata kunci setiap ATP terpilih, lalu menyusun Asesmen Awal, Formatif, dan Sumatif secara selaras.
        </div>
      ) : (
        <div className="space-y-5 text-xs">
          {/* TP Analysis */}
          <div>
            <h4 className="text-sm font-bold text-slate-900 mb-2">1. Analisis Elemen Tujuan Pembelajaran</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {assessment.tpAnalyses.map((item, idx) => (
                <div key={idx} className="border border-slate-200 rounded-xl p-3 bg-slate-50/70 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-emerald-800">{item.tpCode}</span>
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-medium">
                      {item.recommendedSummativeType}
                    </span>
                  </div>
                  <p className="text-slate-700">{item.tpDescription}</p>
                  <p><strong>Kompetensi:</strong> {item.competency}</p>
                  <p><strong>Produk/Kinerja:</strong> {item.expectedProductOrPerformance}</p>
                  <ul className="list-disc ml-4 text-slate-600">
                    {item.indicators.map((ind, i) => <li key={i}>{ind}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          {/* ATP Keyword Alignment Analysis */}
          {Array.isArray(assessment.atpAnalyses) && assessment.atpAnalyses.length > 0 && (
            <div>
              <h4 className="text-sm font-bold text-slate-900 mb-2">
                Pemetaan Kata Kunci ATP Terpilih ({assessment.atpAnalyses.length} Alur)
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {assessment.atpAnalyses.map((item, idx) => (
                  <div
                    key={`atp-ana-${idx}`}
                    className="border border-indigo-200 rounded-xl p-3 bg-indigo-50/50 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-indigo-700 text-white text-[10.5px] font-bold">
                          ATP {item.atpNumber}
                        </span>
                        {item.linkedTpCodes?.length ? (
                          <span className="text-[10.5px] font-semibold text-indigo-800">
                            [{item.linkedTpCodes.join(', ')}]
                          </span>
                        ) : null}
                      </div>
                      {item.recommendedInstrument && (
                        <span className="px-2 py-0.5 rounded bg-white text-indigo-700 border border-indigo-200 text-[10.5px] font-medium">
                          {item.recommendedInstrument}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-700 leading-relaxed">{item.atpLabel}</p>
                    {item.keywords.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-indigo-800 mr-0.5">
                          Kata Kunci:
                        </span>
                        {item.keywords.map((kw, kIdx) => (
                          <span
                            key={`kw-${idx}-${kIdx}`}
                            className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-[10.5px] font-semibold"
                          >
                            {kw}
                          </span>
                        ))}
                      </div>
                    )}
                    {item.cognitiveAction && (
                      <p><strong>Tuntutan KKO/Aksi:</strong> {item.cognitiveAction}</p>
                    )}
                    {item.alignedAssessmentFocus && (
                      <p><strong>Fokus Asesmen:</strong> {item.alignedAssessmentFocus}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Diagnostic */}
          <div>
            <h4 className="text-sm font-bold text-slate-900 mb-1">2. Asesmen Awal / Diagnostik (Lisan)</h4>
            {stage.isEditing ? (
              <textarea
                rows={2}
                value={assessment.diagnostic.summary}
                onChange={(e) => onChange({ ...assessment, diagnostic: { ...assessment.diagnostic, summary: e.target.value } })}
                className="w-full p-2 border border-slate-200 rounded-lg mb-2"
              />
            ) : (
              <p className="text-slate-600 mb-2">{assessment.diagnostic.summary}</p>
            )}
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 text-slate-700">
                  <tr>
                    <th className="p-2.5 border-b border-slate-200">Pertanyaan Lisan</th>
                    <th className="p-2.5 border-b border-slate-200">Tujuan</th>
                    <th className="p-2.5 border-b border-slate-200">Aspek Diamati</th>
                    <th className="p-2.5 border-b border-slate-200">Interpretasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {assessment.diagnostic.questions.map((q, idx) => (
                    <tr key={idx}>
                      <td className="p-2.5 align-top font-medium text-slate-800">
                        {stage.isEditing ? (
                          <textarea
                            rows={2}
                            value={q.question}
                            onChange={(e) => {
                              const next = [...assessment.diagnostic.questions];
                              next[idx] = { ...next[idx], question: e.target.value };
                              onChange({ ...assessment, diagnostic: { ...assessment.diagnostic, questions: next } });
                            }}
                            className="w-full p-1.5 border border-slate-200 rounded"
                          />
                        ) : (
                          <div className="space-y-1">
                            <div>{q.question}</div>
                            {q.atpKeywordFocus && (
                              <span className="inline-block px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-semibold">
                                Kata Kunci: {q.atpKeywordFocus}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5 align-top text-slate-700">{q.purpose}</td>
                      <td className="p-2.5 align-top text-slate-700">{q.observedAspect}</td>
                      <td className="p-2.5 align-top text-slate-700">{q.interpretation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Formative */}
          <div>
            <h4 className="text-sm font-bold text-slate-900 mb-1">3. Asesmen Formatif (Observasi Proses)</h4>
            <p className="text-slate-600 mb-2">{assessment.formative.summary}</p>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 text-slate-700">
                  <tr>
                    <th className="p-2.5 border-b border-slate-200">Aspek</th>
                    <th className="p-2.5 border-b border-slate-200">Indikator</th>
                    <th className="p-2.5 border-b border-slate-200">Teknik</th>
                    <th className="p-2.5 border-b border-slate-200">Contoh Bukti</th>
                    <th className="p-2.5 border-b border-slate-200">Tindak Lanjut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {assessment.formative.observations.map((o, idx) => (
                    <tr key={idx}>
                      <td className="p-2.5 align-top font-medium text-slate-800">
                        <div className="space-y-1">
                          <div>{o.aspect}</div>
                          {o.atpKeywordFocus && (
                            <span className="inline-block px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-semibold">
                              ATP: {o.atpKeywordFocus}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-2.5 align-top text-slate-700">{o.indicator}</td>
                      <td className="p-2.5 align-top text-slate-700">{o.technique}</td>
                      <td className="p-2.5 align-top text-slate-700">{o.evidenceExample}</td>
                      <td className="p-2.5 align-top text-slate-700">{o.followUpAction}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Summative */}
          <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900">4. Asesmen Sumatif</h4>
              <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 font-semibold">
                {assessment.summative.alignedType}
              </span>
            </div>
            {stage.isEditing ? (
              <div className="space-y-2">
                <input
                  type="text"
                  value={assessment.summative.instrumentTitle}
                  onChange={(e) => onChange({ ...assessment, summative: { ...assessment.summative, instrumentTitle: e.target.value } })}
                  className="w-full p-2 border border-slate-200 rounded-lg bg-white font-semibold"
                />
                <textarea
                  rows={2}
                  value={assessment.summative.instructions}
                  onChange={(e) => onChange({ ...assessment, summative: { ...assessment.summative, instructions: e.target.value } })}
                  className="w-full p-2 border border-slate-200 rounded-lg bg-white"
                />
                <textarea
                  rows={3}
                  value={assessment.summative.tasks.join('\n')}
                  onChange={(e) =>
                    onChange({
                      ...assessment,
                      summative: { ...assessment.summative, tasks: e.target.value.split('\n').filter(Boolean) },
                    })
                  }
                  className="w-full p-2 border border-slate-200 rounded-lg bg-white"
                />
              </div>
            ) : (
              <>
                <p className="font-semibold text-slate-900">{assessment.summative.instrumentTitle}</p>
                <p className="text-slate-600">{assessment.summative.rationale}</p>
                <p><strong>Petunjuk:</strong> {assessment.summative.instructions}</p>
                <ul className="list-disc ml-4 space-y-1 text-slate-800">
                  {assessment.summative.tasks.map((t, i) => <li key={i}>{t}</li>)}
                </ul>
                <p><strong>Produk/Kinerja yang Diharapkan:</strong> {assessment.summative.expectedProduct}</p>
                <p><strong>Acuan/Kriteria:</strong> {assessment.summative.answerKeyOrCriteria}</p>
              </>
            )}
          </div>
        </div>
      )}
    </RppSectionShell>
  );
}

const LKPD_APPROACH_OPTIONS = [
  'Investigasi dan Pengamatan',
  'Eksperimen dan Praktik',
  'Problem Based Learning',
  'Project Based Learning',
  'Studi Kasus',
  'Analisis Teks dan Informasi',
  'Simulasi dan Permainan Edukatif',
  'Diskusi dan Kolaborasi',
  'Kreasi Produk atau Karya',
];

export function LkpdStagePanel({
  lkpd,
  onChange,
  systemInstruction = '',
  onSystemInstructionChange,
  canEditSystemInstruction = false,
  isSystemInstructionCustom = false,
  savingSystemInstruction = false,
  onSaveSystemInstruction,
  onResetSystemInstruction,
  teacherBrief = '',
  onTeacherBriefChange,
  preferredApproach = '',
  onPreferredApproachChange,
  targetMinutes,
  stage,
}: {
  lkpd?: RpmLkpdModule;
  onChange: (next: RpmLkpdModule) => void;
  systemInstruction?: string;
  onSystemInstructionChange?: (value: string) => void;
  canEditSystemInstruction?: boolean;
  isSystemInstructionCustom?: boolean;
  savingSystemInstruction?: boolean;
  onSaveSystemInstruction?: () => void;
  onResetSystemInstruction?: () => void;
  teacherBrief?: string;
  onTeacherBriefChange?: (value: string) => void;
  preferredApproach?: string;
  onPreferredApproachChange?: (value: string) => void;
  targetMinutes?: number;
  stage: CommonStageProps;
}) {
  const list: RpmLkpdModule[] =
    lkpd?.meetingLkpds && lkpd.meetingLkpds.length >= 2
      ? lkpd.meetingLkpds
      : lkpd
        ? [lkpd]
        : [];
  const isMulti = list.length >= 2;
  const [openChecklistIdx, setOpenChecklistIdx] = useState<number | null>(null);

  const updateItem = (idx: number, patch: Partial<RpmLkpdModule>) => {
    if (!lkpd) return;
    if (isMulti && lkpd.meetingLkpds) {
      const nextList = lkpd.meetingLkpds.map((item, i) => (i === idx ? { ...item, ...patch } : item));
      onChange({ ...nextList[0], meetingLkpds: nextList });
      return;
    }
    onChange({ ...lkpd, ...patch });
  };

  return (
    <RppSectionShell
      title="LKPD (Lembar Kerja Peserta Didik)"
      subtitle={
        isMulti
          ? `${list.length} LKPD adaptif & mendalam terpisah per pertemuan (bukan template monoton)`
          : 'Adaptif, kontekstual, mendalam, dan diselaraskan dengan seluruh data RPP/RPM'
      }
      hasContent={Boolean(list.some((item) => item.title && item.tasks?.length))}
      isGenerating={stage.isGenerating}
      generatingElapsedSec={stage.elapsedSec}
      isEditing={stage.isEditing}
      onToggleEdit={stage.onToggleEdit}
      onGenerate={stage.onGenerate}
      onSaveSection={stage.onSaveSection}
      onResetSection={stage.onResetSection}
      history={stage.history}
      onRestoreVersion={stage.onRestoreVersion}
      lastEngine={stage.lastEngine}
      lastUpdatedAt={stage.lastUpdatedAt}
    >
      {/* Instruksi Sistem AI LKPD — hanya Admin yang dapat mengisi, Guru terkunci */}
      <div
        className={`mb-4 rounded-xl border p-3.5 space-y-2.5 text-xs ${
          canEditSystemInstruction
            ? 'border-emerald-200 bg-emerald-50/40'
            : 'border-slate-300 bg-slate-100/80'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {canEditSystemInstruction ? (
              <Unlock className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <Lock className="w-4 h-4 text-slate-600 shrink-0" />
            )}
            <p className="font-bold text-slate-900">Instruksi Sistem AI — LKPD</p>
            <span
              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide ${
                canEditSystemInstruction
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                  : 'bg-slate-200 text-slate-700 border-slate-300'
              }`}
            >
              {canEditSystemInstruction ? 'Admin · Dapat Diedit' : 'Terkunci · Hanya Admin'}
            </span>
            {isSystemInstructionCustom && (
              <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-semibold">
                Kustom Aktif
              </span>
            )}
          </div>
          <span className="text-[10.5px] font-medium text-slate-500">
            {(systemInstruction.trim() ? systemInstruction.trim().split(/\s+/).length : 0).toLocaleString('id-ID')} kata · {systemInstruction.length.toLocaleString('id-ID')} karakter
          </span>
        </div>

        <textarea
          rows={5}
          value={systemInstruction}
          readOnly={!canEditSystemInstruction}
          disabled={!canEditSystemInstruction}
          aria-label="Instruksi Sistem AI LKPD"
          onChange={(e) => {
            if (!canEditSystemInstruction) return;
            onSystemInstructionChange?.(e.target.value);
          }}
          placeholder={
            canEditSystemInstruction
              ? 'Tuliskan instruksi sistem AI untuk membuat hasil LKPD lebih variatif, mendalam, kontekstual, dan tidak monoton...'
              : 'Belum ada instruksi sistem khusus dari Admin.'
          }
          className={`w-full rounded-lg border px-3 py-2 text-xs leading-relaxed resize-y ${
            canEditSystemInstruction
              ? 'border-emerald-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-400'
              : 'border-slate-300 bg-slate-100 text-slate-600 cursor-not-allowed select-text'
          }`}
        />

        {canEditSystemInstruction ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-emerald-900/80">
              Perubahan yang disimpan akan langsung diterapkan sebagai acuan sistem bagi seluruh guru saat men-generate LKPD.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {onResetSystemInstruction && (
                <button
                  type="button"
                  onClick={onResetSystemInstruction}
                  disabled={savingSystemInstruction}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset ke Default</span>
                </button>
              )}
              {onSaveSystemInstruction && (
                <button
                  type="button"
                  onClick={onSaveSystemInstruction}
                  disabled={savingSystemInstruction}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                >
                  {savingSystemInstruction ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{savingSystemInstruction ? 'Menyimpan...' : 'Simpan Instruksi Sistem'}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-slate-600 flex items-center gap-1.5">
            <Lock className="w-3 h-3 shrink-0" />
            <span>
              Kolom ini dikunci dan hanya dapat diubah oleh Admin. Anda tetap dapat menyesuaikan <strong>Pendekatan Aktivitas</strong> dan <strong>Arahan Tambahan Guru</strong> di bawah.
            </span>
          </p>
        )}
      </div>

      {/* Pengaturan Generator LKPD Adaptif (Opsional) */}
      {(onTeacherBriefChange || onPreferredApproachChange) && (
        <div className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-indigo-950">Pengaturan Generator LKPD Adaptif (Opsional)</p>
              <p className="text-[11px] text-indigo-800/80">
                AI menganalisis CP, TP, ATP, desain, pengalaman belajar, asesmen, stimulus, dan alokasi waktu{targetMinutes ? ` (${targetMinutes} menit)` : ''} lalu menyesuaikan aktivitas secara mendalam.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Pendekatan Aktivitas</label>
              <select
                value={preferredApproach}
                onChange={(e) => onPreferredApproachChange?.(e.target.value)}
                className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              >
                <option value="">Otomatis AI (Adaptif sesuai TP &amp; materi)</option>
                {LKPD_APPROACH_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Arahan / Spesifikasi Tambahan Guru
              </label>
              <textarea
                rows={2}
                value={teacherBrief}
                onChange={(e) => onTeacherBriefChange?.(e.target.value)}
                placeholder="Contoh: Gunakan kasus sampah plastik di kantin sekolah, alat sederhana tanpa internet, produk akhir berupa poster ajakan 1 halaman, beri bantuan kerangka kalimat bagi siswa yang masih berkembang."
                className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
          </div>
        </div>
      )}

      {list.length === 0 ? (
        <div className="text-center py-8 text-sm text-slate-500">
          Klik <strong>Generate dengan AI</strong> untuk menyusun LKPD adaptif, kontekstual, mendalam, dan siap cetak (terpisah per pertemuan bila lebih dari 1 pertemuan).
        </div>
      ) : (
        <div className="space-y-6 text-xs sm:text-sm">
          {list.map((item, itemIdx) => (
            <div key={itemIdx} className="border-2 border-slate-300 rounded-2xl p-4 sm:p-5 bg-white space-y-3 shadow-xs">
              <div className="text-center border-b border-slate-200 pb-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-md bg-indigo-600 text-white text-[11px] font-bold uppercase tracking-wide">
                    LKPD{item.meetingNumber ? ` · Pertemuan ${item.meetingNumber}` : ''}
                  </span>
                  {item.approach && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10.5px] font-semibold">
                      {item.approach}
                    </span>
                  )}
                  {item.activityFormat && (
                    <span className="px-2 py-0.5 rounded-md bg-violet-100 text-violet-800 border border-violet-200 text-[10.5px] font-semibold">
                      {item.activityFormat}
                    </span>
                  )}
                  {item.estimatedMinutes ? (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 text-[10.5px] font-semibold">
                      ±{item.estimatedMinutes} menit
                    </span>
                  ) : null}
                </div>
                {stage.isEditing ? (
                  <input
                    type="text"
                    value={item.title}
                    onChange={(e) => updateItem(itemIdx, { title: e.target.value })}
                    className="w-full text-center font-bold text-base p-1.5 border border-slate-200 rounded-lg"
                  />
                ) : (
                  <h4 className="text-base font-bold text-slate-900">{item.title}</h4>
                )}
                {stage.isEditing ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={item.approach || ''}
                      onChange={(e) => updateItem(itemIdx, { approach: e.target.value })}
                      placeholder="Pendekatan (mis. Studi Kasus, Investigasi...)"
                      className="w-full text-center text-xs p-1 border border-emerald-200 rounded-lg"
                    />
                    <input
                      type="text"
                      value={item.activityFormat || ''}
                      onChange={(e) => updateItem(itemIdx, { activityFormat: e.target.value })}
                      placeholder="Format aktivitas (mis. Peta Konsep Visual, Roleplay...)"
                      className="w-full text-center text-xs p-1 border border-violet-200 rounded-lg"
                    />
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">{item.subtitle}</p>
                )}
              </div>

              <div>
                <p className="font-semibold text-slate-800 text-xs">Tujuan Pembelajaran</p>
                {stage.isEditing ? (
                  <textarea
                    rows={2}
                    value={item.objective}
                    onChange={(e) => updateItem(itemIdx, { objective: e.target.value })}
                    className="w-full p-2 border border-slate-200 rounded-lg text-xs mt-1"
                  />
                ) : (
                  <p className="text-xs text-slate-700">{item.objective}</p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
                  <p className="font-semibold text-slate-800 mb-1">Petunjuk Pengerjaan</p>
                  {stage.isEditing ? (
                    <textarea
                      rows={4}
                      value={(item.studentInstructions || []).join('\n')}
                      onChange={(e) => updateItem(itemIdx, { studentInstructions: e.target.value.split('\n').filter(Boolean) })}
                      className="w-full p-2 border border-slate-200 rounded bg-white"
                    />
                  ) : (
                    <ol className="list-decimal ml-4 space-y-0.5 text-slate-700">
                      {(item.studentInstructions || []).map((x, i) => <li key={i}>{x}</li>)}
                    </ol>
                  )}
                </div>
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
                  <p className="font-semibold text-slate-800 mb-1">Alat dan Bahan</p>
                  {stage.isEditing ? (
                    <textarea
                      rows={4}
                      value={(item.toolsAndMaterials || []).join('\n')}
                      onChange={(e) => updateItem(itemIdx, { toolsAndMaterials: e.target.value.split('\n').filter(Boolean) })}
                      className="w-full p-2 border border-slate-200 rounded bg-white"
                    />
                  ) : (
                    <ul className="list-disc ml-4 space-y-0.5 text-slate-700">
                      {(item.toolsAndMaterials || []).map((x, i) => <li key={i}>{x}</li>)}
                    </ul>
                  )}
                </div>
              </div>

              <div className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-3.5 text-xs">
                <p className="font-semibold text-emerald-900 mb-1">Stimulus / Informasi Pendukung</p>
                {stage.isEditing ? (
                  <textarea
                    rows={4}
                    value={item.stimulusText}
                    onChange={(e) => updateItem(itemIdx, { stimulusText: e.target.value })}
                    className="w-full p-2 border border-emerald-200 rounded bg-white"
                  />
                ) : (
                  <p className="text-slate-800 whitespace-pre-line">{item.stimulusText}</p>
                )}
              </div>

              <div className="text-xs">
                <p className="font-semibold text-slate-800 mb-1">Langkah Kegiatan</p>
                {stage.isEditing ? (
                  <textarea
                    rows={4}
                    value={(item.activitySteps || []).join('\n')}
                    onChange={(e) => updateItem(itemIdx, { activitySteps: e.target.value.split('\n').filter(Boolean) })}
                    className="w-full p-2 border border-slate-200 rounded-lg"
                  />
                ) : (
                  <ol className="list-decimal ml-4 space-y-1 text-slate-700">
                    {(item.activitySteps || []).map((x, i) => <li key={i}>{x}</li>)}
                  </ol>
                )}
              </div>

              <div className="text-xs space-y-2">
                <p className="font-semibold text-slate-800">Tantangan / Aktivitas Peserta Didik (Bertahap &amp; Mendalam)</p>
                {(item.tasks || []).map((t, idx) => (
                  <div key={idx} className="border border-slate-200 rounded-lg p-3 bg-slate-50/40 space-y-1.5">
                    {t.cognitiveLevel && !stage.isEditing && (
                      <span className="inline-block px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                        {t.cognitiveLevel}
                      </span>
                    )}
                    {stage.isEditing ? (
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={t.cognitiveLevel || ''}
                          onChange={(e) => {
                            const nextTasks = [...item.tasks];
                            nextTasks[idx] = { ...nextTasks[idx], cognitiveLevel: e.target.value };
                            updateItem(itemIdx, { tasks: nextTasks });
                          }}
                          placeholder="Tahap berpikir (mis. Memahami, Menganalisis, Mengevaluasi...)"
                          className="w-full p-1.5 border border-indigo-200 rounded bg-white text-[11px]"
                        />
                        <textarea
                          rows={2}
                          value={t.prompt}
                          onChange={(e) => {
                            const nextTasks = [...item.tasks];
                            nextTasks[idx] = { ...nextTasks[idx], prompt: e.target.value };
                            updateItem(itemIdx, { tasks: nextTasks });
                          }}
                          className="w-full p-1.5 border border-slate-200 rounded bg-white"
                        />
                        <input
                          type="text"
                          value={t.answerSpace || ''}
                          onChange={(e) => {
                            const nextTasks = [...item.tasks];
                            nextTasks[idx] = { ...nextTasks[idx], answerSpace: e.target.value };
                            updateItem(itemIdx, { tasks: nextTasks });
                          }}
                          placeholder="Panduan ruang jawaban siswa..."
                          className="w-full p-1.5 border border-slate-200 rounded bg-white text-[11px]"
                        />
                      </div>
                    ) : (
                      <p className="font-medium text-slate-800">{t.number}. {t.prompt}</p>
                    )}
                    {t.responseHint && <p className="text-[11px] text-slate-600"><strong>Petunjuk:</strong> {t.responseHint}</p>}
                    {t.answerSpace && !stage.isEditing && (
                      <div className="rounded border border-dashed border-slate-300 bg-white px-2.5 py-2 text-[10.5px] text-slate-500">
                        Ruang Jawaban: {t.answerSpace}
                      </div>
                    )}
                    {t.successNote && !stage.isEditing && (
                      <p className="text-[10.5px] text-emerald-800"><strong>Indikator berhasil:</strong> {t.successNote}</p>
                    )}
                  </div>
                ))}
              </div>

              {(item.creativeWorkspacePrompt || stage.isEditing) && (
                <div className="bg-violet-50/60 border border-dashed border-violet-300 rounded-xl p-3.5 text-xs space-y-1">
                  <p className="font-semibold text-violet-900">
                    Ruang Karya Kreatif{item.activityFormat ? ` — ${item.activityFormat}` : ''}
                  </p>
                  {stage.isEditing ? (
                    <textarea
                      rows={3}
                      value={item.creativeWorkspacePrompt || ''}
                      onChange={(e) => updateItem(itemIdx, { creativeWorkspacePrompt: e.target.value })}
                      placeholder="Panduan ruang kerja kreatif (misal sketsa peta konsep, kartu argumen, panel komik, naskah roleplay)..."
                      className="w-full p-2 border border-violet-200 rounded bg-white"
                    />
                  ) : (
                    <p className="text-slate-800 whitespace-pre-line">{item.creativeWorkspacePrompt}</p>
                  )}
                </div>
              )}

              {item.workspaceTable?.columns?.length > 0 && (
                <div className="text-xs">
                  <p className="font-semibold text-slate-800 mb-1.5">{item.workspaceTable.title}</p>
                  <div className="overflow-x-auto border border-slate-300 rounded-lg">
                    <table className="w-full border-collapse text-left">
                      <thead className="bg-slate-100">
                        <tr>
                          {item.workspaceTable.columns.map((c, i) => (
                            <th key={i} className="p-2 border border-slate-300 font-semibold">{c}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {normalizeWorkspaceTableRows(item.workspaceTable.rows).map((r, rIdx) => (
                          <tr key={rIdx}>
                            {r.map((cell, cIdx) => (
                              <td key={cIdx} className="p-2 border border-slate-300 h-9 text-slate-700">{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {((item.successCriteria && item.successCriteria.length > 0) || item.scaffoldingHint || stage.isEditing) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="bg-emerald-50/50 border border-emerald-200 rounded-lg p-3">
                    <p className="font-semibold text-emerald-900 mb-1">Kriteria Keberhasilan</p>
                    {stage.isEditing ? (
                      <textarea
                        rows={3}
                        value={(item.successCriteria || []).join('\n')}
                        onChange={(e) => updateItem(itemIdx, { successCriteria: e.target.value.split('\n').filter(Boolean) })}
                        className="w-full p-2 border border-emerald-200 rounded bg-white"
                      />
                    ) : (
                      <ul className="list-disc ml-4 space-y-0.5 text-slate-700">
                        {(item.successCriteria || []).map((x, i) => <li key={i}>{x}</li>)}
                      </ul>
                    )}
                  </div>
                  <div className="bg-teal-50/50 border border-teal-200 rounded-lg p-3">
                    <p className="font-semibold text-teal-900 mb-1">Bantuan &amp; Diferensiasi (Scaffolding)</p>
                    {stage.isEditing ? (
                      <textarea
                        rows={3}
                        value={item.scaffoldingHint || ''}
                        onChange={(e) => updateItem(itemIdx, { scaffoldingHint: e.target.value })}
                        className="w-full p-2 border border-teal-200 rounded bg-white"
                      />
                    ) : (
                      <p className="text-slate-700 whitespace-pre-line">{item.scaffoldingHint || '-'}</p>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-amber-50/50 border border-amber-200 rounded-lg p-3">
                  <p className="font-semibold text-slate-800 mb-1">Produk / Hasil Akhir yang Diharapkan</p>
                  {stage.isEditing ? (
                    <textarea
                      rows={2}
                      value={item.expectedProduct}
                      onChange={(e) => updateItem(itemIdx, { expectedProduct: e.target.value })}
                      className="w-full p-2 border border-slate-200 rounded bg-white"
                    />
                  ) : (
                    <p className="text-slate-700">{item.expectedProduct}</p>
                  )}
                </div>
                <div className="bg-sky-50/50 border border-sky-200 rounded-lg p-3">
                  <p className="font-semibold text-slate-800 mb-1">Refleksi Peserta Didik</p>
                  <ul className="list-disc ml-4 space-y-0.5 text-slate-700">
                    {(item.studentReflection || []).map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                </div>
              </div>

              {item.qualityChecklist && item.qualityChecklist.length > 0 && (
                <div className="border border-slate-200 rounded-lg bg-slate-50/70 text-xs overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenChecklistIdx(openChecklistIdx === itemIdx ? null : itemIdx)}
                    className="w-full flex items-center justify-between px-3 py-2 font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <span>Cek Kualitas LKPD Mandiri ({item.qualityChecklist.length} butir)</span>
                    <span className="text-[11px] text-indigo-700">
                      {openChecklistIdx === itemIdx ? 'Tutup' : 'Lihat'}
                    </span>
                  </button>
                  {openChecklistIdx === itemIdx && (
                    <ol className="list-decimal ml-8 mr-3 pb-3 pt-1 space-y-1 text-slate-600 border-t border-slate-200">
                      {item.qualityChecklist.map((chk, ci) => (
                        <li key={ci}>{chk}</li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </RppSectionShell>
  );
}

export function RubricStagePanel({
  rubric,
  onChange,
  stage,
}: {
  rubric?: RpmRubricModule;
  onChange: (next: RpmRubricModule) => void;
  stage: CommonStageProps;
}) {
  const [simLevels, setSimLevels] = useState<Record<string, number>>({});
  const lkpdWeight = rubric ? calculateRubricWeightTotal(rubric.lkpdCriteria) : 0;
  const sim = rubric ? calculateRubricFinalScore(rubric.lkpdCriteria, simLevels) : null;

  const updateCriterion = (
    listKey: 'lkpdCriteria' | 'presentationCriteria',
    id: string,
    patch: Partial<RpmRubricCriterion>,
  ) => {
    if (!rubric) return;
    onChange({
      ...rubric,
      [listKey]: rubric[listKey].map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  return (
    <RppSectionShell
      title="Rubrik Penilaian (Skala 1–4)"
      subtitle="Deskripsi teramati & spesifik, bobot transparan 100%, rumus nilai akhir = (Skor perolehan / Skor maksimal) × 100"
      hasContent={Boolean(rubric?.lkpdCriteria?.length)}
      isGenerating={stage.isGenerating}
      generatingElapsedSec={stage.elapsedSec}
      isEditing={stage.isEditing}
      onToggleEdit={stage.onToggleEdit}
      onGenerate={stage.onGenerate}
      onSaveSection={stage.onSaveSection}
      onResetSection={stage.onResetSection}
      history={stage.history}
      onRestoreVersion={stage.onRestoreVersion}
      lastEngine={stage.lastEngine}
      lastUpdatedAt={stage.lastUpdatedAt}
    >
      {!rubric ? (
        <div className="text-center py-8 text-sm text-slate-500">
          Klik <strong>Generate dengan AI</strong> untuk menyusun rubrik skala 1–4 yang spesifik berdasarkan TP dan LKPD.
        </div>
      ) : (
        <div className="space-y-5 text-xs">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2 max-w-2xl">
              <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
              <p className="text-slate-700">{rubric.scoreFormulaNote}</p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full font-semibold border ${
                Math.abs(lkpdWeight - 100) < 0.01
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              Total Bobot: {lkpdWeight}% {Math.abs(lkpdWeight - 100) < 0.01 ? '✓' : '(harus 100%)'}
            </span>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead className="bg-slate-100 text-slate-800">
                <tr>
                  <th className="p-2.5 border-b border-slate-200 w-40">Aspek &amp; Bobot</th>
                  <th className="p-2.5 border-b border-slate-200 w-44">Indikator Teramati</th>
                  <th className="p-2.5 border-b border-slate-200">1 — Kurang</th>
                  <th className="p-2.5 border-b border-slate-200">2 — Cukup</th>
                  <th className="p-2.5 border-b border-slate-200">3 — Baik</th>
                  <th className="p-2.5 border-b border-slate-200">4 — Sangat Baik</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rubric.lkpdCriteria.map((c) => (
                  <tr key={c.id}>
                    <td className="p-2.5 align-top">
                      <p className="font-semibold text-slate-900">{c.aspect}</p>
                      <p className="text-[11px] text-emerald-700 mt-0.5">{c.tpLink}</p>
                      {stage.isEditing ? (
                        <label className="inline-flex items-center gap-1 mt-1">
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={c.weightPercent}
                            onChange={(e) =>
                              updateCriterion('lkpdCriteria', c.id, {
                                weightPercent: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-14 px-1.5 py-0.5 border border-slate-300 rounded text-center"
                          />
                          <span>%</span>
                        </label>
                      ) : (
                        <span className="inline-block mt-1 text-[11px] px-2 py-0.5 rounded bg-slate-100 font-semibold">
                          Bobot {c.weightPercent}%
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 align-top text-slate-700">{c.indicator}</td>
                    {(['level1', 'level2', 'level3', 'level4'] as const).map((lvKey) => (
                      <td key={lvKey} className="p-2.5 align-top text-slate-700">
                        {stage.isEditing ? (
                          <textarea
                            rows={3}
                            value={c[lvKey]}
                            onChange={(e) => updateCriterion('lkpdCriteria', c.id, { [lvKey]: e.target.value })}
                            className="w-full p-1.5 border border-slate-200 rounded text-[11px]"
                          />
                        ) : (
                          c[lvKey]
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Interactive Score Simulator */}
          <div className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-emerald-900">
                <Calculator className="w-4 h-4" />
                <span>Simulasi Hitung Skor Transparan</span>
              </div>
              {sim && (
                <div className="text-xs sm:text-sm font-bold text-emerald-800">
                  Skor {sim.rawScore}/{sim.maxScore} → Nilai Akhir: {sim.finalScore} (Berbobot: {sim.weightedScore})
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {rubric.lkpdCriteria.map((c) => (
                <div key={c.id} className="bg-white border border-emerald-200 rounded-lg p-2.5">
                  <p className="font-medium text-slate-800 truncate">{c.aspect}</p>
                  <div className="flex gap-1 mt-1.5">
                    {[1, 2, 3, 4].map((lv) => (
                      <button
                        key={lv}
                        type="button"
                        onClick={() => setSimLevels((prev) => ({ ...prev, [c.id]: lv }))}
                        className={`flex-1 py-1 rounded text-xs font-semibold border cursor-pointer ${
                          simLevels[c.id] === lv
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {lv}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/50 space-y-2">
            <p className="font-semibold text-slate-800">
              Rubrik Presentasi / Unjuk Kerja Lisan:{' '}
              <span className={rubric.includePresentationRubric ? 'text-emerald-700' : 'text-slate-500'}>
                {rubric.includePresentationRubric ? 'Diaktifkan' : 'Tidak wajib'}
              </span>
            </p>
            <p className="text-slate-600">{rubric.presentationRationale}</p>
            {rubric.includePresentationRubric && rubric.presentationCriteria.length > 0 && (
              <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white mt-2">
                <table className="w-full text-left border-collapse min-w-[700px]">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="p-2 border-b">Aspek</th>
                      <th className="p-2 border-b">1 (Kurang)</th>
                      <th className="p-2 border-b">2 (Cukup)</th>
                      <th className="p-2 border-b">3 (Baik)</th>
                      <th className="p-2 border-b">4 (Sangat Baik)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rubric.presentationCriteria.map((c) => (
                      <tr key={c.id}>
                        <td className="p-2 font-semibold">{c.aspect} ({c.weightPercent}%)</td>
                        <td className="p-2">{c.level1}</td>
                        <td className="p-2">{c.level2}</td>
                        <td className="p-2">{c.level3}</td>
                        <td className="p-2">{c.level4}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </RppSectionShell>
  );
}

export function AlignmentStagePanel({
  report,
  stage,
}: {
  report?: RpmAlignmentReport;
  stage: Omit<CommonStageProps, 'isEditing' | 'onToggleEdit'>;
}) {
  return (
    <RppSectionShell
      title="Validasi Keselarasan Pembelajaran (AI Alignment Checker)"
      subtitle="Memeriksa keterpaduan TP → Model → Waktu → Langkah Pembelajaran → LKPD → Asesmen → Rubrik secara jujur"
      hasContent={Boolean(report?.checks?.length)}
      isGenerating={stage.isGenerating}
      generatingElapsedSec={stage.elapsedSec}
      isEditing={false}
      onToggleEdit={() => {}}
      onGenerate={stage.onGenerate}
      generateLabel="Periksa Keselarasan dengan AI"
      regenerateLabel="Periksa ulang"
      onSaveSection={stage.onSaveSection}
      onResetSection={stage.onResetSection}
      history={stage.history}
      onRestoreVersion={stage.onRestoreVersion}
      lastEngine={stage.lastEngine}
      lastUpdatedAt={stage.lastUpdatedAt}
    >
      {!report ? (
        <div className="text-center py-8 text-sm text-slate-500">
          <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          Klik <strong>Periksa Keselarasan dengan AI</strong> untuk mengaudit apakah seluruh modul RPP/RPM sudah selaras dan terukur.
        </div>
      ) : (
        <div className="space-y-4 text-xs sm:text-sm">
          <div
            className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              report.overallStatus === 'Sesuai'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : report.overallStatus === 'Perlu perbaikan'
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-slate-50 border-slate-300 text-slate-800'
            }`}
          >
            <div>
              <p className="font-bold text-base">Status Keseluruhan: {report.overallStatus}</p>
              <p className="text-xs mt-0.5">{report.summary}</p>
            </div>
            <div className="text-2xl font-extrabold shrink-0">{report.overallScorePercent}%</div>
          </div>

          <div className="space-y-2.5">
            {report.checks.map((item, idx) => (
              <div key={idx} className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900 text-xs sm:text-sm">{item.dimension}</p>
                  <span
                    className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                      item.status === 'Sesuai'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : item.status === 'Perlu perbaikan'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  {item.sourceRef} → {item.targetRef}
                </p>
                <p className="text-xs text-slate-700"><strong>Temuan:</strong> {item.finding}</p>
                <p className="text-xs text-emerald-800"><strong>Rekomendasi:</strong> {item.recommendation}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </RppSectionShell>
  );
}

export type StageKey = RpmModuleKey | 'source' | 'preview';
