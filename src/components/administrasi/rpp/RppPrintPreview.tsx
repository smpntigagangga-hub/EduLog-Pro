import { FileDown, CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import type { LearningObjective, LessonPlan, UserProfile } from '../../../types/edulog';
import { escapeHtml, renderHtmlLines } from '../../../utils/adminExport';
import {
  computeTimeBalance,
  getLearningModelSpec,
  normalizeWorkspaceTableRows,
} from '../../../utils/rppModels';
import { buildStimulusPrintableHtml } from '../../../utils/stimulusHelpers';

export type PrintPackageOption = 'rpp_only' | 'rpp_lkpd' | 'rpp_assessment' | 'full_package';

interface RppPrintPreviewProps {
  plan: LessonPlan;
  user: UserProfile;
  selectedTps: LearningObjective[];
  printPackage: PrintPackageOption;
  onChangePackage: (pkg: PrintPackageOption) => void;
}

const PACKAGE_OPTIONS: Array<{ key: PrintPackageOption; label: string; desc: string }> = [
  { key: 'rpp_only', label: 'RPP/RPM Saja', desc: 'Identitas, Desain, Pengalaman Belajar' },
  { key: 'rpp_lkpd', label: 'RPP + LKPD', desc: 'Termasuk Lembar Kerja Peserta Didik' },
  { key: 'rpp_assessment', label: 'RPP + Asesmen & Rubrik', desc: 'Termasuk instrumen & rubrik 1–4' },
  { key: 'full_package', label: 'Paket Lengkap', desc: 'RPP/RPM + Asesmen + LKPD + Rubrik' },
];

export function buildRppPrintableHtml(
  plan: LessonPlan,
  selectedTps: LearningObjective[],
  pkg: PrintPackageOption,
): string {
  const rpm = plan.rpmData || {};
  const design = rpm.learningDesign;
  const exp = rpm.learningExperience;
  const assess = rpm.assessmentModule;
  const lkpd = rpm.lkpd;
  const rubric = rpm.rubric;
  const includeLkpd = pkg === 'rpp_lkpd' || pkg === 'full_package';
  const includeAssess = pkg === 'rpp_assessment' || pkg === 'full_package';
  const modelLabel =
    design?.selectedModel === 'Lainnya'
      ? design.customModelName || 'Model Kustom'
      : design?.selectedModel
        ? getLearningModelSpec(design.selectedModel).label
        : plan.learningModel || '-';

  const renderPhaseTable = (phase?: NonNullable<typeof exp>['memahami']) => {
    if (!phase || !phase.steps?.length) return '<p style="font-size:11px;color:#64748b;">Belum diisi.</p>';
    const rows = phase.steps
      .map(
        (s, idx) => `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td><strong>${escapeHtml(s.syntaxLabel)}</strong><br/><span style="font-size:10px;color:#0f766e;">${escapeHtml(s.principleTag)}</span></td>
            <td><strong>Guru:</strong> ${renderHtmlLines(s.teacherActivity || '-')}<br/><strong>Siswa:</strong> ${renderHtmlLines(s.studentActivity || '-')}</td>
            <td>${escapeHtml(s.mediaResource || '-')}<br/><span style="font-size:10px;color:#475569;">TP: ${escapeHtml(s.tpLink || '-')}</span></td>
            <td style="text-align:center;font-weight:bold;">${s.durationMinutes} mnt</td>
          </tr>
        `,
      )
      .join('');
    return `
      <h4 style="margin:10px 0 4px;font-size:12px;color:#0f172a;">${escapeHtml(phase.title)} <span style="font-weight:normal;color:#475569;">(${escapeHtml(phase.principleFocus)})</span></h4>
      <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:8px;">
        <thead>
          <tr style="background:#f1f5f9;">
            <th style="width:30px;">No</th>
            <th style="width:165px;">Tahap / Sintaks</th>
            <th>Aktivitas Pembelajaran (Guru &amp; Peserta Didik)</th>
            <th style="width:140px;">Media &amp; Tautan TP</th>
            <th style="width:65px;">Waktu</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  };

  let html = `
    <div style="font-size:11.5px;line-height:1.45;">
      <div style="background:#f8fafc;border:1px solid #cbd5e1;padding:10px;margin-bottom:12px;">
        <h3 style="margin:0 0 6px;font-size:13px;border-bottom:1px solid #cbd5e1;padding-bottom:4px;">A. IDENTITAS DAN INFORMASI UMUM</h3>
        <table class="no-border" style="width:100%;border-collapse:collapse;font-size:11px;">
          <tr><td style="width:180px;"><strong>Satuan Pendidikan</strong></td><td style="width:10px;">:</td><td>${escapeHtml(rpm.schoolName || '-')}</td><td style="width:140px;"><strong>Tahun Pelajaran</strong></td><td style="width:10px;">:</td><td>${escapeHtml(plan.academicYear)}</td></tr>
          <tr><td><strong>Nama Guru / NIP</strong></td><td>:</td><td>${escapeHtml(rpm.teacherName || '-')}${rpm.teacherNip ? ` / NIP ${escapeHtml(rpm.teacherNip)}` : ''}</td><td><strong>Semester</strong></td><td>:</td><td>${escapeHtml(plan.semester)}</td></tr>
          <tr><td><strong>Mata Pelajaran</strong></td><td>:</td><td>${escapeHtml(plan.subject)}</td><td><strong>Fase / Kelas</strong></td><td>:</td><td>Fase ${escapeHtml(plan.phase)} / ${escapeHtml(plan.className ? `Kelas ${plan.className.replace(/^kelas\s+/i, '')}` : '-')}</td></tr>
          <tr><td><strong>Elemen</strong></td><td>:</td><td>${escapeHtml(plan.element || '-')}</td><td><strong>Alokasi Waktu</strong></td><td>:</td><td>${escapeHtml(plan.timeAllocation)}${/pertemuan/i.test(plan.timeAllocation || '') ? '' : ` (${plan.meetingCount} pertemuan)`}</td></tr>
          <tr><td><strong>Materi Pembelajaran</strong></td><td>:</td><td colspan="4">${escapeHtml((plan.materialNames || []).join(', ') || plan.unitName || plan.title)}</td></tr>
          <tr><td><strong>Dimensi Profil Lulusan</strong></td><td>:</td><td colspan="4">${escapeHtml((plan.graduateDimensions || []).join(', ') || plan.p5Profile || '-')}</td></tr>
        </table>
      </div>

      <h3 style="margin:12px 0 4px;font-size:12.5px;background:#ecfdf5;border-left:4px solid #059669;padding:4px 8px;">B. CAPAIAN, TUJUAN, DAN ALUR PEMBELAJARAN</h3>
      ${design?.cpTextSnapshot ? `<p style="margin:4px 0 6px;"><strong>Capaian Pembelajaran (CP):</strong> ${renderHtmlLines(design.cpTextSnapshot)}</p>` : ''}
      <p style="margin:4px 0 2px;"><strong>Tujuan Pembelajaran (TP):</strong></p>
      <ul style="margin:0 0 6px 18px;padding:0;">
        ${selectedTps.length > 0 ? selectedTps.map((tp) => `<li><strong>${escapeHtml(tp.code)}:</strong> ${escapeHtml(tp.description)}</li>`).join('') : '<li>Belum ada TP terpilih.</li>'}
      </ul>
      ${design?.atpSteps?.length ? `<p style="margin:4px 0 2px;"><strong>Alur Tujuan Pembelajaran (ATP):</strong></p><ol style="margin:0 0 6px 18px;padding:0;">${design.atpSteps.map((a) => `<li>${escapeHtml(a.label)}</li>`).join('')}</ol>` : ''}
      ${buildStimulusPrintableHtml(rpm.stimulus)}

      <h3 style="margin:12px 0 4px;font-size:12.5px;background:#ecfdf5;border-left:4px solid #059669;padding:4px 8px;">C. DESAIN PEMBELAJARAN</h3>
      <table style="width:100%;border-collapse:collapse;font-size:11px;">
        <tbody>
          <tr><td style="width:185px;"><strong>Model Pembelajaran</strong></td><td>${escapeHtml(modelLabel)}${design?.modelRationale ? `<br/><span style="color:#475569;">${escapeHtml(design.modelRationale)}</span>` : ''}</td></tr>
          <tr><td><strong>Strategi &amp; Metode</strong></td><td>${escapeHtml(design?.pedagogicalStrategy || '-')}<br/>${escapeHtml(design?.methodDetail || '-')}</td></tr>
          <tr><td><strong>Kemitraan Pembelajaran</strong></td><td>${renderHtmlLines(design?.partnership || '-')}</td></tr>
          <tr><td><strong>Lingkungan Pembelajaran</strong></td><td>${renderHtmlLines(design?.learningEnvironment || '-')}</td></tr>
          <tr><td><strong>Pemanfaatan Digital</strong></td><td>${renderHtmlLines(design?.digitalUtilization || 'Opsional sesuai ketersediaan fasilitas.')}</td></tr>
          <tr><td><strong>Media &amp; Sumber Belajar</strong></td><td>${renderHtmlLines(design?.mediaResources || plan.media || '-')}</td></tr>
          <tr><td><strong>Pengetahuan Awal</strong></td><td>${renderHtmlLines(design?.initialKnowledge || plan.initialKnowledge || '-')}</td></tr>
          <tr><td><strong>Pertanyaan Pemantik</strong></td><td>${renderHtmlLines(design?.essentialQuestions || plan.essentialQuestions || '-')}</td></tr>
          <tr><td><strong>Diferensiasi</strong></td><td>${renderHtmlLines(design?.differentiation || plan.differentiation || '-')}</td></tr>
        </tbody>
      </table>

      <h3 style="margin:12px 0 4px;font-size:12.5px;background:#ecfdf5;border-left:4px solid #059669;padding:4px 8px;">D. PENGALAMAN BELAJAR (PEMBELAJARAN MENDALAM)</h3>
      ${exp?.meetingExperiences && exp.meetingExperiences.length >= 2
        ? exp.meetingExperiences
            .map((m) => {
              const mTotal =
                (m.memahami?.steps || []).reduce((a, b) => a + (Number(b.durationMinutes) || 0), 0) +
                (m.mengaplikasi?.steps || []).reduce((a, b) => a + (Number(b.durationMinutes) || 0), 0) +
                (m.merefleksi?.steps || []).reduce((a, b) => a + (Number(b.durationMinutes) || 0), 0);
              return `
                <div style="margin:10px 0 14px;border:1px solid #c7d2fe;border-left:4px solid #4f46e5;padding:8px 10px;background:#ffffff;">
                  <h4 style="margin:0 0 4px;font-size:12.5px;color:#312e81;">PERTEMUAN ${m.meetingNumber}: ${escapeHtml(m.title || `Pertemuan ${m.meetingNumber}`)} <span style="font-weight:normal;color:#475569;">(${mTotal} menit${m.focusTp ? ` · Fokus ${escapeHtml(m.focusTp)}` : ''})</span></h4>
                  ${renderPhaseTable(m.memahami)}
                  ${renderPhaseTable(m.mengaplikasi)}
                  ${renderPhaseTable(m.merefleksi)}
                </div>
              `;
            })
            .join('')
        : `${renderPhaseTable(exp?.memahami)}${renderPhaseTable(exp?.mengaplikasi)}${renderPhaseTable(exp?.merefleksi)}`}
      ${exp?.teacherReflection || exp?.remedialEnrichment ? `
        <table style="width:100%;border-collapse:collapse;font-size:11px;margin-top:8px;">
          <tbody>
            <tr><td style="width:185px;"><strong>Refleksi Guru</strong></td><td>${renderHtmlLines(exp?.teacherReflection || '-')}</td></tr>
            <tr><td><strong>Remedial &amp; Pengayaan</strong></td><td>${renderHtmlLines(exp?.remedialEnrichment || '-')}</td></tr>
          </tbody>
        </table>
      ` : ''}
    </div>
  `;

  if (includeAssess && assess) {
    html += `
      <div class="page-break"></div>
      <h3 style="margin:6px 0 6px;font-size:13px;background:#eff6ff;border-left:4px solid #2563eb;padding:4px 8px;">LAMPIRAN ASESMEN PEMBELAJARAN (SELARAS TP &amp; ATP)</h3>
      ${Array.isArray(assess.atpAnalyses) && assess.atpAnalyses.length > 0 ? `
        <h4 style="margin:8px 0 4px;font-size:12px;">Pemetaan Kata Kunci ATP Terpilih</h4>
        <table style="width:100%;border-collapse:collapse;font-size:10px;margin-bottom:6px;">
          <thead><tr style="background:#eef2ff;"><th>ATP</th><th>Kata Kunci Inti</th><th>Fokus Asesmen</th><th>Instrumen</th></tr></thead>
          <tbody>${assess.atpAnalyses.map((a) => `<tr><td><strong>ATP ${a.atpNumber}</strong>${a.linkedTpCodes?.length ? ` [${escapeHtml(a.linkedTpCodes.join(', '))}]` : ''}<br/>${escapeHtml(a.atpLabel)}</td><td>${escapeHtml((a.keywords || []).join(', ') || '-')}</td><td>${escapeHtml(a.alignedAssessmentFocus || '-')}</td><td>${escapeHtml(a.recommendedInstrument || '-')}</td></tr>`).join('')}</tbody>
        </table>
      ` : ''}
      <h4 style="margin:8px 0 4px;font-size:12px;">1. Asesmen Awal / Diagnostik</h4>
      <p style="font-size:11px;margin:0 0 4px;">${escapeHtml(assess.diagnostic?.summary || '')}</p>
      <table style="width:100%;border-collapse:collapse;font-size:10.5px;">
        <thead><tr style="background:#f1f5f9;"><th>No</th><th>Pertanyaan Lisan</th><th>Tujuan</th><th>Aspek Diamati</th><th>Interpretasi</th></tr></thead>
        <tbody>${(assess.diagnostic?.questions || []).map((q, i) => `<tr><td style="text-align:center;">${i + 1}</td><td>${escapeHtml(q.question)}${q.atpKeywordFocus ? `<div style="font-size:9px;color:#92400e;margin-top:2px;"><strong>Kata Kunci:</strong> ${escapeHtml(q.atpKeywordFocus)}</div>` : ''}</td><td>${escapeHtml(q.purpose)}</td><td>${escapeHtml(q.observedAspect)}</td><td>${escapeHtml(q.interpretation)}</td></tr>`).join('')}</tbody>
      </table>

      <h4 style="margin:10px 0 4px;font-size:12px;">2. Asesmen Formatif (Observasi Proses)</h4>
      <p style="font-size:11px;margin:0 0 4px;">${escapeHtml(assess.formative?.summary || '')}</p>
      <table style="width:100%;border-collapse:collapse;font-size:10.5px;">
        <thead><tr style="background:#f1f5f9;"><th>Aspek</th><th>Indikator</th><th>Teknik</th><th>Contoh Bukti</th><th>Tindak Lanjut</th></tr></thead>
        <tbody>${(assess.formative?.observations || []).map((o) => `<tr><td>${escapeHtml(o.aspect)}${o.atpKeywordFocus ? `<div style="font-size:9px;color:#3730a3;margin-top:2px;"><strong>ATP:</strong> ${escapeHtml(o.atpKeywordFocus)}</div>` : ''}</td><td>${escapeHtml(o.indicator)}</td><td>${escapeHtml(o.technique)}</td><td>${escapeHtml(o.evidenceExample)}</td><td>${escapeHtml(o.followUpAction)}</td></tr>`).join('')}</tbody>
      </table>

      <h4 style="margin:10px 0 4px;font-size:12px;">3. Asesmen Sumatif (${escapeHtml(assess.summative?.alignedType || '-')})</h4>
      <p style="font-size:11px;margin:0 0 4px;"><strong>${escapeHtml(assess.summative?.instrumentTitle || '')}</strong> — ${escapeHtml(assess.summative?.rationale || '')}</p>
      <p style="font-size:11px;margin:0 0 4px;"><strong>Petunjuk:</strong> ${escapeHtml(assess.summative?.instructions || '')}</p>
      <ul style="font-size:11px;margin:0 0 6px 18px;">${(assess.summative?.tasks || []).map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>
      <p style="font-size:11px;margin:0;"><strong>Produk/Kinerja yang Diharapkan:</strong> ${escapeHtml(assess.summative?.expectedProduct || '-')}</p>
    `;
  }

  if (includeAssess && rubric) {
    const renderRubric = (title: string, criteria: typeof rubric.lkpdCriteria) => `
      <h4 style="margin:12px 0 4px;font-size:12px;">${escapeHtml(title)}</h4>
      <table style="width:100%;border-collapse:collapse;font-size:10px;">
        <thead>
          <tr style="background:#f1f5f9;">
            <th style="width:120px;">Aspek &amp; Bobot</th>
            <th style="width:120px;">Indikator</th>
            <th>1 (Kurang)</th>
            <th>2 (Cukup)</th>
            <th>3 (Baik)</th>
            <th>4 (Sangat Baik)</th>
          </tr>
        </thead>
        <tbody>
          ${criteria
            .map(
              (c) => `
                <tr>
                  <td><strong>${escapeHtml(c.aspect)}</strong><br/>(${c.weightPercent}% · ${escapeHtml(c.tpLink)})</td>
                  <td>${escapeHtml(c.indicator)}</td>
                  <td>${escapeHtml(c.level1)}</td>
                  <td>${escapeHtml(c.level2)}</td>
                  <td>${escapeHtml(c.level3)}</td>
                  <td>${escapeHtml(c.level4)}</td>
                </tr>
              `,
            )
            .join('')}
        </tbody>
      </table>
    `;
    html += `
      <h3 style="margin:14px 0 4px;font-size:13px;background:#fef3c7;border-left:4px solid #d97706;padding:4px 8px;">LAMPIRAN RUBRIK PENILAIAN (SKALA 1–4)</h3>
      <p style="font-size:11px;margin:0 0 6px;">${escapeHtml(rubric.scoreFormulaNote)}</p>
      ${renderRubric(rubric.lkpdRubricTitle, rubric.lkpdCriteria || [])}
      ${rubric.includePresentationRubric && rubric.presentationCriteria?.length ? renderRubric('Rubrik Presentasi / Unjuk Kerja Lisan', rubric.presentationCriteria) : ''}
    `;
  }

  if (includeLkpd && lkpd) {
    const lkpdList =
      lkpd.meetingLkpds && lkpd.meetingLkpds.length >= 2
        ? lkpd.meetingLkpds
        : [lkpd];
    lkpdList.forEach((item) => {
      html += `
        <div class="page-break"></div>
        <div style="border:1.5px solid #0f172a;padding:12px;">
          <p style="margin:0 0 4px;font-size:10.5px;text-align:center;color:#4338ca;font-weight:bold;letter-spacing:0.3px;">LKPD${item.approach ? ` · ${escapeHtml(item.approach)}` : ''}${item.estimatedMinutes ? ` · ±${item.estimatedMinutes} menit` : ''}</p>
          <h3 style="margin:0 0 2px;font-size:14px;text-align:center;">${escapeHtml(item.title)}</h3>
          <p style="margin:0 0 8px;font-size:11px;text-align:center;color:#475569;">${escapeHtml(item.subtitle || `${plan.subject} · Kelas ${plan.className || '-'}`)}${item.activityFormat ? ` · ${escapeHtml(item.activityFormat)}` : ''}</p>
          <p style="font-size:11px;border:1px solid #cbd5e1;padding:6px;margin-bottom:8px;">Nama / Kelompok: .......................................... &nbsp;&nbsp; Kelas: ${escapeHtml(plan.className || '........')} &nbsp;&nbsp; Tanggal: ...................</p>
          <p style="font-size:11px;"><strong>Tujuan Pembelajaran:</strong> ${escapeHtml(item.objective)}</p>
          <p style="font-size:11px;margin:6px 0 2px;"><strong>Petunjuk Pengerjaan:</strong></p>
          <ol style="font-size:11px;margin:0 0 6px 18px;">${(item.studentInstructions || []).map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ol>
          <p style="font-size:11px;margin:6px 0 2px;"><strong>Alat &amp; Bahan:</strong> ${(item.toolsAndMaterials || []).map((x) => escapeHtml(x)).join(', ')}</p>
          <div style="background:#f8fafc;border:1px solid #cbd5e1;padding:8px;margin:8px 0;font-size:11px;">
            <strong>Stimulus / Informasi Pendukung:</strong><br/>${renderHtmlLines(item.stimulusText)}
          </div>
          <p style="font-size:11px;margin:6px 0 2px;"><strong>Langkah Kegiatan:</strong></p>
          <ol style="font-size:11px;margin:0 0 6px 18px;">${(item.activitySteps || []).map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ol>
          <p style="font-size:11px;margin:6px 0 2px;"><strong>Tantangan / Aktivitas:</strong></p>
          <ol style="font-size:11px;margin:0 0 6px 18px;">${(item.tasks || []).map((t) => `<li style="margin-bottom:6px;">${t.cognitiveLevel ? `<span style="background:#e0e7ff;color:#312e81;padding:1px 5px;border-radius:3px;font-size:9.5px;font-weight:bold;margin-right:4px;">${escapeHtml(t.cognitiveLevel)}</span>` : ''}${escapeHtml(t.prompt)}${t.responseHint ? `<br/><span style="color:#64748b;font-size:10px;">Petunjuk: ${escapeHtml(t.responseHint)}</span>` : ''}${t.answerSpace ? `<div style="border:1px dashed #94a3b8;min-height:38px;padding:4px 6px;margin-top:3px;color:#94a3b8;font-size:9.5px;">Ruang jawaban (${escapeHtml(t.answerSpace)})</div>` : ''}${t.successNote ? `<div style="color:#065f46;font-size:9.5px;margin-top:2px;">Indikator berhasil: ${escapeHtml(t.successNote)}</div>` : ''}</li>`).join('')}</ol>
          ${item.creativeWorkspacePrompt ? `
            <div style="background:#f5f3ff;border:1.5px dashed #8b5cf6;padding:10px;margin:8px 0;font-size:11px;min-height:90px;">
              <strong>Ruang Karya Kreatif${item.activityFormat ? ` — ${escapeHtml(item.activityFormat)}` : ''}:</strong><br/>
              ${renderHtmlLines(item.creativeWorkspacePrompt)}
            </div>
          ` : ''}
          ${item.workspaceTable?.columns?.length ? `
            <p style="font-size:11px;margin:8px 0 4px;"><strong>${escapeHtml(item.workspaceTable.title)}</strong></p>
            <table style="width:100%;border-collapse:collapse;font-size:10.5px;">
              <thead><tr style="background:#f1f5f9;">${item.workspaceTable.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>
              <tbody>${normalizeWorkspaceTableRows(item.workspaceTable.rows).map((r) => `<tr>${r.map((cell) => `<td style="min-height:26px;height:28px;">${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
          ` : ''}
          ${item.successCriteria?.length ? `
            <p style="font-size:11px;margin:8px 0 2px;"><strong>Kriteria Keberhasilan:</strong></p>
            <ul style="font-size:10.5px;margin:0 0 6px 18px;">${item.successCriteria.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
          ` : ''}
          ${item.scaffoldingHint ? `
            <div style="background:#f0fdfa;border:1px solid #99f6e4;padding:6px 8px;margin:6px 0;font-size:10.5px;"><strong>Bantuan / Panduan Bertahap:</strong> ${escapeHtml(item.scaffoldingHint)}</div>
          ` : ''}
          <p style="font-size:11px;margin:8px 0 4px;"><strong>Produk / Hasil Akhir:</strong> ${escapeHtml(item.expectedProduct)}</p>
          <p style="font-size:11px;margin:6px 0 2px;"><strong>Refleksi Peserta Didik:</strong></p>
          <ul style="font-size:11px;margin:0 0 4px 18px;">${(item.studentReflection || []).map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
        </div>
      `;
    });
  }

  return html;
}

export function RppPrintPreview({
  plan,
  user,
  selectedTps,
  printPackage,
  onChangePackage,
}: RppPrintPreviewProps) {
  const balance = computeTimeBalance(
    plan.rpmData?.learningExperience,
    plan.totalMinutes || 80,
  );
  const align = plan.rpmData?.alignmentReport;
  const bodyHtml = buildRppPrintableHtml(plan, selectedTps, printPackage);

  const handleDownloadWord = () => {
    const school = user.letterhead?.schoolName || user.schoolName || '';
    const agency = user.letterhead?.agencyName || '';
    const docHtml = `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="id"><head><meta charset="utf-8"><title>${escapeHtml(plan.title)}</title><style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#0f172a;}table{width:100%;border-collapse:collapse;margin:6px 0;}th,td{border:1px solid #334155;padding:4px 6px;vertical-align:top;text-align:left;}table.no-border td{border:none;padding:2px 4px;}.page-break{page-break-before:always;}</style></head><body><div style="text-align:center;border-bottom:2px solid #0f172a;padding-bottom:6px;margin-bottom:10px;"><div style="font-size:11pt;font-weight:bold;">${escapeHtml(agency)}</div><div style="font-size:14pt;font-weight:bold;">${escapeHtml(school)}</div><div style="font-size:10pt;">${escapeHtml(user.letterhead?.address || '')}</div></div><h2 style="text-align:center;font-size:13pt;margin:6px 0;">RENCANA PELAKSANAAN PEMBELAJARAN (RPP/RPM)</h2><div style="text-align:center;font-size:10pt;margin-bottom:12px;">${escapeHtml(plan.title)}</div>${bodyHtml}</body></html>`;
    const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `RPP-RPM-${plan.subject}-${plan.className || 'Kelas'}.doc`.replace(/[^a-zA-Z0-9._-]+/g, '-');
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Paket Pratinjau &amp; Ekspor Dokumen</h3>
            <p className="text-xs text-slate-600">Pilih bagian yang akan dicetak atau diekspor sebagai dokumen Word (.doc).</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownloadWord}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs sm:text-sm font-medium hover:bg-sky-700 cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              <span>Ekspor Word (.doc)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {PACKAGE_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => onChangePackage(opt.key)}
              className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                printPackage === opt.key
                  ? 'bg-emerald-50 border-emerald-500 text-emerald-900'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <p className="text-xs font-semibold">{opt.label}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</p>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          {balance.isBalanced ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Waktu tepat: {balance.usedMinutes}/{balance.targetMinutes} menit
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
              <AlertTriangle className="w-3.5 h-3.5" />
              Perhatian waktu: {balance.usedMinutes}/{balance.targetMinutes} menit (selisih {balance.diffMinutes > 0 ? '+' : ''}{balance.diffMinutes} mnt)
            </span>
          )}
          {align ? (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${
                align.overallStatus === 'Sesuai'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <Info className="w-3.5 h-3.5" />
              Validasi Keselarasan: {align.overallStatus} ({align.overallScorePercent}%)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200">
              <Info className="w-3.5 h-3.5" />
              Belum divalidasi di tahap 8
            </span>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-300 rounded-2xl shadow-sm p-6 sm:p-8 overflow-x-auto">
        <div className="text-center border-b-2 border-slate-800 pb-3 mb-4">
          {user.letterhead?.agencyName && (
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
              {user.letterhead.agencyName}
            </p>
          )}
          <p className="text-base font-bold text-slate-900 uppercase">
            {user.letterhead?.schoolName || user.schoolName}
          </p>
          {user.letterhead?.address && (
            <p className="text-[11px] text-slate-600">{user.letterhead.address}</p>
          )}
        </div>
        <h2 className="text-center text-sm sm:text-base font-bold text-slate-900 mb-1">
          RENCANA PELAKSANAAN PEMBELAJARAN (RPP/RPM)
        </h2>
        <p className="text-center text-xs text-slate-600 mb-5">{plan.title}</p>
        <div
          className="prose prose-sm max-w-none [&_table]:border-collapse [&_th]:border [&_th]:border-slate-400 [&_th]:p-1.5 [&_td]:border [&_td]:border-slate-400 [&_td]:p-1.5 [&_table.no-border_td]:border-0 [&_table.no-border_td]:p-0.5"
          dangerouslySetInnerHTML={{ __html: bodyHtml }}
        />
      </div>
    </div>
  );
}
