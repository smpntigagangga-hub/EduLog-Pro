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
} from 'lucide-react';
import type {
  RpmActivityStep,
  RpmAlignmentReport,
  RpmAssessmentModule,
  RpmLearningExperience,
  RpmLkpdModule,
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
  selectedModelLabel,
  onChange,
  stage,
}: {
  experience?: RpmLearningExperience;
  totalMinutes: number;
  selectedModelLabel: string;
  onChange: (next: RpmLearningExperience) => void;
  stage: CommonStageProps;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const balance = computeTimeBalance(experience, totalMinutes);

  const updateStep = (
    phaseKey: 'memahami' | 'mengaplikasi' | 'merefleksi',
    stepId: string,
    patch: Partial<RpmActivityStep>,
  ) => {
    if (!experience) return;
    onChange({
      ...experience,
      [phaseKey]: {
        ...experience[phaseKey],
        steps: experience[phaseKey].steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)),
      },
    });
  };

  const addStep = (phaseKey: 'memahami' | 'mengaplikasi' | 'merefleksi') => {
    if (!experience) return;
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
    onChange({
      ...experience,
      [phaseKey]: {
        ...experience[phaseKey],
        steps: [...experience[phaseKey].steps, newStep],
      },
    });
  };

  const removeStep = (phaseKey: 'memahami' | 'mengaplikasi' | 'merefleksi', stepId: string) => {
    if (!experience) return;
    onChange({
      ...experience,
      [phaseKey]: {
        ...experience[phaseKey],
        steps: experience[phaseKey].steps.filter((s) => s.id !== stepId),
      },
    });
  };

  const handleAutoBalance = () => {
    if (!experience) return;
    onChange(normalizeExperienceMinutes(experience, totalMinutes));
  };

  const phases: Array<{ key: 'memahami' | 'mengaplikasi' | 'merefleksi'; minutes: number; tone: string }> = [
    { key: 'memahami', minutes: balance.memahamiMinutes, tone: 'border-sky-200 bg-sky-50/40' },
    { key: 'mengaplikasi', minutes: balance.mengaplikasiMinutes, tone: 'border-emerald-200 bg-emerald-50/40' },
    { key: 'merefleksi', minutes: balance.merefleksiMinutes, tone: 'border-amber-200 bg-amber-50/40' },
  ];

  const hasContent = Boolean(
    experience?.mengaplikasi?.steps?.some((s) => s.teacherActivity.trim().length > 0),
  );

  return (
    <RppSectionShell
      title="Pengalaman Belajar (Pembelajaran Mendalam)"
      subtitle={`Sintaks wajib: ${selectedModelLabel} · Memahami → Mengaplikasi → Merefleksi`}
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
          <div className="space-y-4 text-xs sm:text-sm">
            {phases.map(({ key }) => (
              <div key={key} className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-100 px-3 py-2 font-semibold text-slate-800">
                  {experience[key].title} ({experience[key].steps.reduce((a, b) => a + b.durationMinutes, 0)} menit)
                </div>
                <div className="divide-y divide-slate-100">
                  {experience[key].steps.map((s, idx) => (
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
        ) : null
      }
    >
      <div className="space-y-4">
        {/* Time Allocation Engine Bar */}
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
                Alokasi Waktu: {balance.usedMinutes} / {balance.targetMinutes} menit
                {!balance.isBalanced && (
                  <span className="ml-1.5 font-normal">
                    (selisih {balance.diffMinutes > 0 ? '+' : ''}
                    {balance.diffMinutes} menit)
                  </span>
                )}
              </span>
            </div>
            <p className="text-[11px]">
              Memahami: <strong>{balance.memahamiMinutes} mnt</strong> · Mengaplikasi:{' '}
              <strong>{balance.mengaplikasiMinutes} mnt</strong> · Merefleksi:{' '}
              <strong>{balance.merefleksiMinutes} mnt</strong>
            </p>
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
          <div className="space-y-4">
            {phases.map(({ key, minutes, tone }) => {
              const block = experience[key];
              return (
                <div key={key} className={`border rounded-xl p-4 space-y-3 ${tone}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">{block.title}</h4>
                      <p className="text-xs text-slate-600">{block.subtitle} · Total: {minutes} menit</p>
                    </div>
                    {stage.isEditing && (
                      <button
                        type="button"
                        onClick={() => addStep(key)}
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
                                onChange={(e) => updateStep(key, step.id, { syntaxLabel: e.target.value })}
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
                                    updateStep(key, step.id, {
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
                                      updateStep(key, step.id, {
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
                                    onClick={() => removeStep(key, step.id)}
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
                                onChange={(e) => updateStep(key, step.id, { teacherActivity: e.target.value })}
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
                                onChange={(e) => updateStep(key, step.id, { studentActivity: e.target.value })}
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
                                onChange={(e) => updateStep(key, step.id, { mediaResource: e.target.value })}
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
                                onChange={(e) => updateStep(key, step.id, { tpLink: e.target.value })}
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
                                onChange={(e) => updateStep(key, step.id, { assessmentLink: e.target.value })}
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
      title="Asesmen Pembelajaran (Selaras TP)"
      subtitle="Analisis elemen TP → Asesmen Awal/Diagnostik → Formatif (Observasi) → Sumatif sesuai kompetensi"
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
          Klik <strong>Generate dengan AI</strong> untuk menganalisis elemen TP dan menyusun Asesmen Awal, Formatif, serta Sumatif secara selaras.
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
                        ) : q.question}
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
                      <td className="p-2.5 align-top font-medium text-slate-800">{o.aspect}</td>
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

export function LkpdStagePanel({
  lkpd,
  onChange,
  stage,
}: {
  lkpd?: RpmLkpdModule;
  onChange: (next: RpmLkpdModule) => void;
  stage: CommonStageProps;
}) {
  return (
    <RppSectionShell
      title="LKPD (Lembar Kerja Peserta Didik)"
      subtitle="Lengkap 11 komponen: identitas, judul, tujuan, petunjuk, alat/bahan, stimulus, langkah, tugas, tabel kerja, produk, refleksi"
      hasContent={Boolean(lkpd?.title && lkpd?.tasks?.length)}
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
      {!lkpd ? (
        <div className="text-center py-8 text-sm text-slate-500">
          Klik <strong>Generate dengan AI</strong> untuk menyusun LKPD 11 komponen siap cetak yang selaras dengan TP dan model pembelajaran.
        </div>
      ) : (
        <div className="space-y-4 text-xs sm:text-sm">
          <div className="border-2 border-slate-300 rounded-xl p-4 sm:p-5 bg-white space-y-3">
            <div className="text-center border-b border-slate-200 pb-3">
              {stage.isEditing ? (
                <input
                  type="text"
                  value={lkpd.title}
                  onChange={(e) => onChange({ ...lkpd, title: e.target.value })}
                  className="w-full text-center font-bold text-base p-1.5 border border-slate-200 rounded-lg"
                />
              ) : (
                <h4 className="text-base font-bold text-slate-900">{lkpd.title}</h4>
              )}
              <p className="text-xs text-slate-500 mt-0.5">{lkpd.subtitle}</p>
            </div>

            <div>
              <p className="font-semibold text-slate-800 text-xs">Tujuan Pembelajaran</p>
              {stage.isEditing ? (
                <textarea
                  rows={2}
                  value={lkpd.objective}
                  onChange={(e) => onChange({ ...lkpd, objective: e.target.value })}
                  className="w-full p-2 border border-slate-200 rounded-lg text-xs mt-1"
                />
              ) : (
                <p className="text-xs text-slate-700">{lkpd.objective}</p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
                <p className="font-semibold text-slate-800 mb-1">Petunjuk Pengerjaan</p>
                {stage.isEditing ? (
                  <textarea
                    rows={4}
                    value={lkpd.studentInstructions.join('\n')}
                    onChange={(e) => onChange({ ...lkpd, studentInstructions: e.target.value.split('\n').filter(Boolean) })}
                    className="w-full p-2 border border-slate-200 rounded bg-white"
                  />
                ) : (
                  <ol className="list-decimal ml-4 space-y-0.5 text-slate-700">
                    {lkpd.studentInstructions.map((x, i) => <li key={i}>{x}</li>)}
                  </ol>
                )}
              </div>
              <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
                <p className="font-semibold text-slate-800 mb-1">Alat dan Bahan</p>
                {stage.isEditing ? (
                  <textarea
                    rows={4}
                    value={lkpd.toolsAndMaterials.join('\n')}
                    onChange={(e) => onChange({ ...lkpd, toolsAndMaterials: e.target.value.split('\n').filter(Boolean) })}
                    className="w-full p-2 border border-slate-200 rounded bg-white"
                  />
                ) : (
                  <ul className="list-disc ml-4 space-y-0.5 text-slate-700">
                    {lkpd.toolsAndMaterials.map((x, i) => <li key={i}>{x}</li>)}
                  </ul>
                )}
              </div>
            </div>

            <div className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-3.5 text-xs">
              <p className="font-semibold text-emerald-900 mb-1">Stimulus / Informasi Pendukung</p>
              {stage.isEditing ? (
                <textarea
                  rows={4}
                  value={lkpd.stimulusText}
                  onChange={(e) => onChange({ ...lkpd, stimulusText: e.target.value })}
                  className="w-full p-2 border border-emerald-200 rounded bg-white"
                />
              ) : (
                <p className="text-slate-800 whitespace-pre-line">{lkpd.stimulusText}</p>
              )}
            </div>

            <div className="text-xs">
              <p className="font-semibold text-slate-800 mb-1">Langkah Kegiatan</p>
              {stage.isEditing ? (
                <textarea
                  rows={4}
                  value={lkpd.activitySteps.join('\n')}
                  onChange={(e) => onChange({ ...lkpd, activitySteps: e.target.value.split('\n').filter(Boolean) })}
                  className="w-full p-2 border border-slate-200 rounded-lg"
                />
              ) : (
                <ol className="list-decimal ml-4 space-y-1 text-slate-700">
                  {lkpd.activitySteps.map((x, i) => <li key={i}>{x}</li>)}
                </ol>
              )}
            </div>

            <div className="text-xs space-y-2">
              <p className="font-semibold text-slate-800">Pertanyaan / Tugas</p>
              {lkpd.tasks.map((t, idx) => (
                <div key={idx} className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/40">
                  {stage.isEditing ? (
                    <textarea
                      rows={2}
                      value={t.prompt}
                      onChange={(e) => {
                        const next = [...lkpd.tasks];
                        next[idx] = { ...next[idx], prompt: e.target.value };
                        onChange({ ...lkpd, tasks: next });
                      }}
                      className="w-full p-1.5 border border-slate-200 rounded bg-white"
                    />
                  ) : (
                    <p className="font-medium text-slate-800">{t.number}. {t.prompt}</p>
                  )}
                  {t.responseHint && <p className="text-[11px] text-slate-500 mt-1">Petunjuk: {t.responseHint}</p>}
                </div>
              ))}
            </div>

            {lkpd.workspaceTable?.columns?.length > 0 && (
              <div className="text-xs">
                <p className="font-semibold text-slate-800 mb-1.5">{lkpd.workspaceTable.title}</p>
                <div className="overflow-x-auto border border-slate-300 rounded-lg">
                  <table className="w-full border-collapse text-left">
                    <thead className="bg-slate-100">
                      <tr>
                        {lkpd.workspaceTable.columns.map((c, i) => (
                          <th key={i} className="p-2 border border-slate-300 font-semibold">{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {normalizeWorkspaceTableRows(lkpd.workspaceTable.rows).map((r, rIdx) => (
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

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="bg-amber-50/50 border border-amber-200 rounded-lg p-3">
                <p className="font-semibold text-slate-800 mb-1">Produk / Hasil Akhir yang Diharapkan</p>
                {stage.isEditing ? (
                  <textarea
                    rows={2}
                    value={lkpd.expectedProduct}
                    onChange={(e) => onChange({ ...lkpd, expectedProduct: e.target.value })}
                    className="w-full p-2 border border-slate-200 rounded bg-white"
                  />
                ) : (
                  <p className="text-slate-700">{lkpd.expectedProduct}</p>
                )}
              </div>
              <div className="bg-sky-50/50 border border-sky-200 rounded-lg p-3">
                <p className="font-semibold text-slate-800 mb-1">Refleksi Peserta Didik</p>
                <ul className="list-disc ml-4 space-y-0.5 text-slate-700">
                  {lkpd.studentReflection.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </div>
            </div>
          </div>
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
