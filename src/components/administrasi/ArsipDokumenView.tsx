import { useMemo, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  CopyPlus,
  Download,
  Eye,
  History,
  LayoutTemplate,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatDateIndo,
  type AdminArchiveItem,
  type CurriculumPlan,
  type DocumentRevision,
  type DocumentTemplate,
  type EffectiveWeekPlan,
  type LessonPlan,
  type OfficialScheduleFile,
  type SchoolCalendar,
  type TeachingSchedule,
  type UserProfile,
} from '../../types/edulog';
import { ADMIN_STATUS_META } from '../../utils/adminCalc';
import { escapeHtml, printDocumentWithLetterhead } from '../../utils/adminExport';

type HubTargetTab = 'kalender' | 'minggu_efektif' | 'cp_tp_atp' | 'rpp' | 'jadwal';
type ViewTab = 'archives' | 'templates' | 'revisions' | 'rekap';

interface ArsipDokumenViewProps {
  user: UserProfile;
  archives: AdminArchiveItem[];
  revisions: DocumentRevision[];
  templates: DocumentTemplate[];
  schoolCalendars?: SchoolCalendar[];
  effectiveWeeks?: EffectiveWeekPlan[];
  curriculumPlans?: CurriculumPlan[];
  lessonPlans?: LessonPlan[];
  teachingSchedules?: TeachingSchedule[];
  officialScheduleFiles?: OfficialScheduleFile[];
  onRestoreArchive: (item: AdminArchiveItem) => Promise<void>;
  onDeleteArchive: (id: string) => Promise<void>;
  onArchiveRpp?: (rpp: LessonPlan) => Promise<void>;
  onUseTemplate: (tpl: DocumentTemplate) => Promise<void>;
  onDeleteTemplate: (id: string) => Promise<void>;
  onNavigateModule?: (tab: HubTargetTab) => void;
  notify?: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

const DOC_TYPE_LABELS: Record<string, string> = {
  kalender: 'Kalender',
  minggu_efektif: 'Minggu Efektif',
  cp: 'CP',
  atp: 'ATP',
  rpp: 'RPP/RPM',
  jadwal: 'Jadwal',
};

const DOC_TYPE_TO_TAB: Record<string, HubTargetTab> = {
  kalender: 'kalender',
  minggu_efektif: 'minggu_efektif',
  cp: 'cp_tp_atp',
  atp: 'cp_tp_atp',
  rpp: 'rpp',
  jadwal: 'jadwal',
};

interface ActiveDocRow {
  key: string;
  docType: string;
  title: string;
  subtitle: string;
  academicYear: string;
  semester: string;
  status: string;
  updatedAt: string;
  targetTab: HubTargetTab;
  rppRef?: LessonPlan;
}

function downloadCsvFile(fileName: string, headers: string[], rows: string[][]): void {
  const esc = (val: string) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function parseSnapshotSummary(jsonStr: string): Array<{ label: string; value: string }> {
  try {
    const obj = JSON.parse(jsonStr) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object') return [];
    const pairs: Array<{ label: string; value: string }> = [];
    const add = (label: string, val: unknown) => {
      if (val === null || val === undefined) return;
      const text = Array.isArray(val)
        ? val.filter((x) => typeof x === 'string' && x.trim()).join(', ')
        : typeof val === 'string' || typeof val === 'number'
          ? String(val).trim()
          : '';
      if (text) pairs.push({ label, value: text });
    };
    add('Judul', obj.title || obj.name);
    add('Mata Pelajaran', obj.subject);
    add('Kelas / Fase', [obj.className, obj.phase ? `Fase ${obj.phase}` : ''].filter(Boolean).join(' · '));
    add('Tahun Ajaran', [obj.academicYear, obj.semester ? `Semester ${obj.semester}` : ''].filter(Boolean).join(' · '));
    add('Topik / Unit', obj.unitName || obj.element);
    add('Alokasi Waktu', obj.timeAllocation || (obj.jpCount ? `${obj.jpCount} JP` : ''));
    add('Model Pembelajaran', obj.learningModel);
    add('Metode', obj.method);
    add('Media', obj.media);
    add('Kegiatan Pendahuluan', obj.openingActivity);
    add('Kegiatan Inti', obj.coreActivity);
    add('Kegiatan Penutup', obj.closingActivity);
    add('Diferensiasi', obj.differentiation);
    add('Sumber Belajar', obj.sources);
    return pairs;
  } catch {
    return [];
  }
}

function formatDateHeading(iso: string): string {
  const datePart = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return 'Tanggal Lainnya';
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  const yesterday = new Date(today.getTime() - 86_400_000).toISOString().slice(0, 10);
  if (datePart === todayStr) return 'Hari Ini';
  if (datePart === yesterday) return 'Kemarin';
  return formatDateIndo(datePart);
}

function getStatusLabel(status: string): string {
  if (status === 'published') return 'Diterbitkan';
  if (status === 'final') return 'Final';
  if (status === 'review') return 'Ditinjau';
  if (status === 'draft') return 'Draf';
  if (status === 'needs_update') return 'Perlu Pembaruan';
  return ADMIN_STATUS_META[status as keyof typeof ADMIN_STATUS_META]?.label || status;
}

export function ArsipDokumenView({
  user,
  archives,
  revisions,
  templates,
  schoolCalendars = [],
  effectiveWeeks = [],
  curriculumPlans = [],
  lessonPlans = [],
  teachingSchedules = [],
  officialScheduleFiles = [],
  onRestoreArchive,
  onDeleteArchive,
  onArchiveRpp,
  onUseTemplate,
  onDeleteTemplate,
  onNavigateModule,
  notify,
}: ArsipDokumenViewProps) {
  const [subTab, setSubTab] = useState<ViewTab>('archives');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [semesterFilter, setSemesterFilter] = useState<'ALL' | 'Ganjil' | 'Genap'>('ALL');

  const [confirmDeleteArchiveId, setConfirmDeleteArchiveId] = useState<string | null>(null);
  const [confirmDeleteTplId, setConfirmDeleteTplId] = useState<string | null>(null);
  const [archivingRppId, setArchivingRppId] = useState<string | null>(null);
  const [previewModal, setPreviewModal] = useState<{
    kind: 'archive' | 'template';
    title: string;
    subtitle: string;
    fields: Array<{ label: string; value: string }>;
    archiveRef?: AdminArchiveItem;
    templateRef?: DocumentTemplate;
  } | null>(null);

  // Build unified list of active administration documents from already-loaded state (0 extra DB reads)
  const activeDocs = useMemo<ActiveDocRow[]>(() => {
    const rows: ActiveDocRow[] = [];
    for (const cal of schoolCalendars) {
      rows.push({
        key: `cal_${cal.id}`,
        docType: 'kalender',
        title: `Kalender Pendidikan ${cal.academicYear} (${cal.semester})`,
        subtitle: `${cal.schoolName || 'Sekolah'} · ${cal.events?.length || 0} agenda · v${cal.version}`,
        academicYear: cal.academicYear || '-',
        semester: cal.semester || '-',
        status: cal.status || 'draft',
        updatedAt: cal.updatedAt || cal.createdAt || '',
        targetTab: 'kalender',
      });
    }
    for (const ew of effectiveWeeks) {
      rows.push({
        key: `ew_${ew.id}`,
        docType: 'minggu_efektif',
        title: `Minggu Efektif ${ew.subject || 'Mata Pelajaran'}`,
        subtitle: `${ew.jpPerWeek} JP/minggu · ${ew.meetingsPerWeek} pertemuan/minggu${ew.gradeLevel ? ` · Kelas ${ew.gradeLevel}` : ''}`,
        academicYear: ew.academicYear || '-',
        semester: ew.semester || '-',
        status: ew.status || 'draft',
        updatedAt: ew.updatedAt || ew.createdAt || '',
        targetTab: 'minggu_efektif',
      });
    }
    for (const cp of curriculumPlans) {
      if (cp.isArchived) continue;
      rows.push({
        key: `cp_${cp.id}`,
        docType: cp.planType === 'atp' ? 'atp' : 'cp',
        title: cp.title || `${cp.planType.toUpperCase()} ${cp.element || cp.subject || ''}`.trim(),
        subtitle: [cp.subject, cp.phase ? `Fase ${cp.phase}` : ''].filter(Boolean).join(' · ') || 'Perangkat Kurikulum',
        academicYear: cp.academicYear || '-',
        semester: cp.semester || '-',
        status: cp.status || 'draft',
        updatedAt: cp.updatedAt || cp.createdAt || '',
        targetTab: 'cp_tp_atp',
      });
    }
    for (const rpp of lessonPlans) {
      if (rpp.isArchived) continue;
      rows.push({
        key: `rpp_${rpp.id}`,
        docType: 'rpp',
        title: rpp.title || 'RPP/RPM Modular',
        subtitle: [rpp.subject, rpp.className].filter(Boolean).join(' · ') || 'Modul Ajar',
        academicYear: rpp.academicYear || '-',
        semester: rpp.semester || '-',
        status: rpp.status || 'draft',
        updatedAt: rpp.updatedAt || rpp.createdAt || '',
        targetTab: 'rpp',
        rppRef: rpp,
      });
    }
    for (const sch of teachingSchedules) {
      rows.push({
        key: `sch_${sch.id}`,
        docType: 'jadwal',
        title: sch.title || `Jadwal Pelajaran ${sch.academicYear}`,
        subtitle: sch.isOfficial ? 'Jadwal Interaktif Resmi' : 'Draf Jadwal',
        academicYear: sch.academicYear || '-',
        semester: sch.semester || '-',
        status: sch.status || 'draft',
        updatedAt: sch.updatedAt || sch.createdAt || '',
        targetTab: 'jadwal',
      });
    }
    for (const fileDoc of officialScheduleFiles) {
      if (!fileDoc.isPublished && user.role !== 'admin') continue;
      rows.push({
        key: `schf_${fileDoc.id}`,
        docType: 'jadwal',
        title: fileDoc.title,
        subtitle: `Dokumen Resmi (${fileDoc.fileName})`,
        academicYear: fileDoc.academicYear || '-',
        semester: fileDoc.semester || '-',
        status: fileDoc.isPublished ? 'published' : 'draft',
        updatedAt: fileDoc.updatedAt || fileDoc.createdAt || '',
        targetTab: 'jadwal',
      });
    }
    return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [schoolCalendars, effectiveWeeks, curriculumPlans, lessonPlans, teachingSchedules, officialScheduleFiles, user.role]);

  // Distinct academic years for clean filtering
  const availableYears = useMemo(() => {
    const set = new Set<string>();
    for (const a of archives) if (a.academicYear && a.academicYear !== '-') set.add(a.academicYear);
    for (const d of activeDocs) if (d.academicYear && d.academicYear !== '-') set.add(d.academicYear);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [archives, activeDocs]);

  const matchesCommonFilters = (docType: string, academicYear: string, semester: string) => {
    if (typeFilter !== 'ALL' && docType !== typeFilter) return false;
    if (yearFilter !== 'ALL' && academicYear !== yearFilter) return false;
    if (semesterFilter !== 'ALL' && semester !== semesterFilter) return false;
    return true;
  };

  const filteredArchives = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...archives]
      .sort((a, b) => b.archivedAt.localeCompare(a.archivedAt))
      .filter((a) => matchesCommonFilters(a.docType, a.academicYear, a.semester))
      .filter((a) =>
        !q
          ? true
          : a.title.toLowerCase().includes(q) ||
            (a.subject || '').toLowerCase().includes(q) ||
            a.academicYear.toLowerCase().includes(q),
      );
  }, [archives, query, typeFilter, yearFilter, semesterFilter]);

  const filteredActiveDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeDocs
      .filter((d) => matchesCommonFilters(d.docType, d.academicYear, d.semester))
      .filter((d) =>
        !q
          ? true
          : d.title.toLowerCase().includes(q) ||
            d.subtitle.toLowerCase().includes(q) ||
            d.academicYear.toLowerCase().includes(q),
      );
  }, [activeDocs, query, typeFilter, yearFilter, semesterFilter]);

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
            (DOC_TYPE_LABELS[r.docType] || r.docType).toLowerCase().includes(q),
      )
      .slice(0, 120);
  }, [revisions, query, typeFilter]);

  const groupedRevisions = useMemo(() => {
    const groups = new Map<string, DocumentRevision[]>();
    for (const rev of filteredRevisions) {
      const label = formatDateHeading(rev.createdAt);
      const list = groups.get(label) || [];
      list.push(rev);
      groups.set(label, list);
    }
    return Array.from(groups.entries());
  }, [filteredRevisions]);

  // Checklist for supervision / accreditation readiness (100% real data)
  const readinessChecklist = useMemo(() => {
    const calFinal = schoolCalendars.filter((c) => c.status === 'published').length;
    const ewFinal = effectiveWeeks.filter((e) => e.status === 'final').length;
    const activeCps = curriculumPlans.filter((p) => !p.isArchived);
    const cpFinal = activeCps.filter((p) => p.status === 'final').length;
    const activeRpps = lessonPlans.filter((r) => !r.isArchived);
    const rppFinal = activeRpps.filter((r) => r.status === 'final').length;
    const schPublished =
      teachingSchedules.filter((s) => s.isOfficial && s.status === 'final').length +
      officialScheduleFiles.filter((f) => f.isPublished).length;

    return [
      {
        tab: 'kalender' as HubTargetTab,
        label: 'Kalender Pendidikan',
        total: schoolCalendars.length,
        readyCount: calFinal,
        detail: schoolCalendars.length > 0 ? `${schoolCalendars.length} dokumen · ${calFinal} resmi/final` : 'Belum tersedia',
        done: schoolCalendars.length > 0,
      },
      {
        tab: 'minggu_efektif' as HubTargetTab,
        label: 'Rincian Minggu Efektif',
        total: effectiveWeeks.length,
        readyCount: ewFinal,
        detail: effectiveWeeks.length > 0 ? `${effectiveWeeks.length} dokumen · ${ewFinal} final` : 'Belum dibuat',
        done: effectiveWeeks.length > 0,
      },
      {
        tab: 'cp_tp_atp' as HubTargetTab,
        label: 'Capaian & Alur Tujuan Pembelajaran (CP–ATP)',
        total: activeCps.length,
        readyCount: cpFinal,
        detail: activeCps.length > 0 ? `${activeCps.length} dokumen · ${cpFinal} final` : 'Belum dibuat',
        done: activeCps.length > 0,
      },
      {
        tab: 'rpp' as HubTargetTab,
        label: 'RPP / RPM Modular',
        total: activeRpps.length,
        readyCount: rppFinal,
        detail: activeRpps.length > 0 ? `${activeRpps.length} aktif · ${rppFinal} final · ${archives.filter((a) => a.docType === 'rpp').length} diarsipkan` : 'Belum dibuat',
        done: activeRpps.length > 0,
      },
      {
        tab: 'jadwal' as HubTargetTab,
        label: 'Jadwal Pelajaran & Dokumen Resmi',
        total: teachingSchedules.length + officialScheduleFiles.length,
        readyCount: schPublished,
        detail:
          teachingSchedules.length + officialScheduleFiles.length > 0
            ? `${teachingSchedules.length} jadwal interaktif · ${officialScheduleFiles.length} file resmi`
            : 'Belum tersedia',
        done: schPublished > 0 || teachingSchedules.length > 0,
      },
    ];
  }, [schoolCalendars, effectiveWeeks, curriculumPlans, lessonPlans, teachingSchedules, officialScheduleFiles, archives]);

  const finalDocsCount = useMemo(
    () => activeDocs.filter((d) => d.status === 'final' || d.status === 'published').length,
    [activeDocs],
  );
  const completedModulesCount = useMemo(
    () => readinessChecklist.filter((c) => c.done).length,
    [readinessChecklist],
  );

  const handleExportIndexCsv = () => {
    const rows: string[][] = [];
    for (const d of activeDocs) {
      rows.push([
        'Aktif',
        DOC_TYPE_LABELS[d.docType] || d.docType,
        d.title,
        d.subtitle,
        d.academicYear,
        d.semester,
        getStatusLabel(d.status),
        d.updatedAt.slice(0, 10),
      ]);
    }
    for (const a of archives) {
      rows.push([
        'Arsip',
        DOC_TYPE_LABELS[a.docType] || a.docType,
        a.title,
        a.subject || '',
        a.academicYear,
        a.semester,
        getStatusLabel(a.status),
        a.archivedAt.slice(0, 10),
      ]);
    }
    if (rows.length === 0) {
      notify?.('warning', 'Belum ada dokumen untuk diekspor.');
      return;
    }
    downloadCsvFile(
      `indeks-administrasi-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Kelompok', 'Jenis Dokumen', 'Judul', 'Keterangan', 'Tahun Ajaran', 'Semester', 'Status', 'Tanggal'],
      rows,
    );
    notify?.('success', `Indeks CSV (${rows.length} dokumen) berhasil diunduh.`);
  };

  const handleExportRevisionsCsv = () => {
    if (filteredRevisions.length === 0) {
      notify?.('warning', 'Belum ada riwayat revisi untuk diekspor.');
      return;
    }
    downloadCsvFile(
      `riwayat-revisi-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Tanggal', 'Waktu', 'Jenis Dokumen', 'Versi', 'Ringkasan Perubahan', 'Diubah Oleh'],
      filteredRevisions.map((r) => [
        r.createdAt.slice(0, 10),
        r.createdAt.slice(11, 16),
        DOC_TYPE_LABELS[r.docType] || r.docType,
        `v${r.version}`,
        r.summary,
        r.changedByName,
      ]),
    );
    notify?.('success', `Riwayat revisi (${filteredRevisions.length} baris) berhasil diunduh.`);
  };

  const handlePrintSupervisionIndex = () => {
    const checklistRows = readinessChecklist
      .map(
        (item, idx) => `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${escapeHtml(item.label)}</td>
            <td>${escapeHtml(item.detail)}</td>
            <td style="text-align:center;font-weight:600;">${item.done ? 'Tersedia' : 'Belum Ada'}</td>
          </tr>`,
      )
      .join('');

    const docRows = activeDocs
      .slice(0, 60)
      .map(
        (d, idx) => `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${escapeHtml(DOC_TYPE_LABELS[d.docType] || d.docType)}</td>
            <td>${escapeHtml(d.title)}</td>
            <td style="text-align:center;">${escapeHtml(`${d.academicYear} / ${d.semester}`)}</td>
            <td style="text-align:center;">${escapeHtml(getStatusLabel(d.status))}</td>
            <td style="text-align:center;">${escapeHtml(d.updatedAt ? d.updatedAt.slice(0, 10) : '-')}</td>
          </tr>`,
      )
      .join('');

    const archiveRows = archives
      .slice(0, 40)
      .map(
        (a, idx) => `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${escapeHtml(DOC_TYPE_LABELS[a.docType] || a.docType)}</td>
            <td>${escapeHtml(a.title)}</td>
            <td style="text-align:center;">${escapeHtml(`${a.academicYear} / ${a.semester}`)}</td>
            <td style="text-align:center;">${escapeHtml(a.archivedAt.slice(0, 10))}</td>
          </tr>`,
      )
      .join('');

    printDocumentWithLetterhead({
      user,
      title: 'DAFTAR INDEKS & ARSIP ADMINISTRASI GURU',
      subtitle: `${user.fullName}${user.subject ? ` · ${user.subject}` : ''}`,
      orientation: 'portrait',
      showSignatures: true,
      bodyHtml: `
        <h3 style="font-size:12px;margin:12px 0 6px;">1. Rekap Kelengkapan Modul (${completedModulesCount}/${readinessChecklist.length} Modul Terisi)</h3>
        <table style="width:100%;border-collapse:collapse;font-size:11px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="width:36px;">No</th>
              <th>Komponen Administrasi</th>
              <th>Keterangan</th>
              <th style="width:90px;">Status</th>
            </tr>
          </thead>
          <tbody>${checklistRows}</tbody>
        </table>

        <h3 style="font-size:12px;margin:16px 0 6px;">2. Daftar Dokumen Aktif (${activeDocs.length} Dokumen)</h3>
        <table style="width:100%;border-collapse:collapse;font-size:11px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="width:36px;">No</th>
              <th style="width:96px;">Jenis</th>
              <th>Judul Dokumen</th>
              <th style="width:110px;">TA / Semester</th>
              <th style="width:80px;">Status</th>
              <th style="width:86px;">Diperbarui</th>
            </tr>
          </thead>
          <tbody>${docRows || '<tr><td colspan="6" style="text-align:center;color:#64748b;">Belum ada dokumen aktif.</td></tr>'}</tbody>
        </table>

        <h3 style="font-size:12px;margin:16px 0 6px;">3. Dokumen Tersimpan di Arsip (${archives.length} Arsip)</h3>
        <table style="width:100%;border-collapse:collapse;font-size:11px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="width:36px;">No</th>
              <th style="width:96px;">Jenis</th>
              <th>Judul Arsip</th>
              <th style="width:110px;">TA / Semester</th>
              <th style="width:86px;">Diarsipkan</th>
            </tr>
          </thead>
          <tbody>${archiveRows || '<tr><td colspan="5" style="text-align:center;color:#64748b;">Belum ada dokumen yang diarsipkan.</td></tr>'}</tbody>
        </table>
      `,
    });
  };

  const handleOpenArchivePreview = (item: AdminArchiveItem) => {
    setPreviewModal({
      kind: 'archive',
      title: item.title,
      subtitle: `${DOC_TYPE_LABELS[item.docType] || item.docType} · TA ${item.academicYear} · Semester ${item.semester} · Diarsipkan ${formatDateIndo(item.archivedAt.slice(0, 10))}`,
      fields: parseSnapshotSummary(item.snapshotJson),
      archiveRef: item,
    });
  };

  const handleOpenTemplatePreview = (tpl: DocumentTemplate) => {
    setPreviewModal({
      kind: 'template',
      title: tpl.name,
      subtitle: `${DOC_TYPE_LABELS[tpl.docType] || tpl.docType}${tpl.isOfficial ? ' · Template Resmi' : ' · Template Pribadi'} · Diperbarui ${formatDateIndo(tpl.updatedAt.slice(0, 10))}`,
      fields: parseSnapshotSummary(tpl.contentJson),
      templateRef: tpl,
    });
  };

  const handleQuickArchiveRpp = async (rpp: LessonPlan) => {
    if (!onArchiveRpp) return;
    setArchivingRppId(rpp.id);
    try {
      await onArchiveRpp(rpp);
    } finally {
      setArchivingRppId(null);
    }
  };

  const openModule = (tab: HubTargetTab) => {
    onNavigateModule?.(tab);
  };

  return (
    <div className="space-y-6">
      {/* Header & Single Primary Action */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Arsip & Riwayat Administrasi
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Pusat penyimpanan arsip semester, daftar dokumen aktif siap supervisi, template pakai ulang, dan jejak revisi dokumen.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportIndexCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Indeks CSV
          </button>
          <button
            type="button"
            onClick={handlePrintSupervisionIndex}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Daftar Indeks
          </button>
        </div>
      </div>

      {/* Summary Strip (Flat hairline-separated metrics, tabular numerals) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Dokumen Aktif</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {activeDocs.length}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {finalDocsCount} final / diterbitkan
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Kesiapan Modul</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {completedModulesCount} / {readinessChecklist.length}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            modul perangkat terisi
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Arsip & Template</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {archives.length}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            arsip · {templates.length} template
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Riwayat Revisi</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {revisions.length}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {revisions[0] ? `Terakhir ${formatDateIndo(revisions[0].createdAt.slice(0, 10))}` : 'Belum ada catatan'}
          </p>
        </div>
      </div>

      {/* Navigation Tabs + Filters */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg self-start">
          {(
            [
              { id: 'archives', label: 'Arsip & Dokumen', count: archives.length + activeDocs.length, icon: Archive },
              { id: 'templates', label: 'Template', count: templates.length, icon: LayoutTemplate },
              { id: 'revisions', label: 'Riwayat Revisi', count: revisions.length, icon: History },
              { id: 'rekap', label: 'Rekap Supervisi', count: completedModulesCount, icon: CheckCircle2 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
                <span className="tabular-nums opacity-70">{t.count}</span>
              </button>
            );
          })}
        </div>

        {subTab !== 'rekap' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[210px] sm:flex-initial sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari judul, mapel, revisi..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
              aria-label="Filter jenis dokumen"
            >
              <option value="ALL">Semua Jenis</option>
              <option value="kalender">Kalender</option>
              <option value="minggu_efektif">Minggu Efektif</option>
              <option value="cp">CP</option>
              <option value="atp">ATP</option>
              <option value="rpp">RPP/RPM</option>
              <option value="jadwal">Jadwal</option>
            </select>

            {subTab === 'archives' && availableYears.length > 0 && (
              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
                aria-label="Filter tahun ajaran"
              >
                <option value="ALL">Semua TA</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    TA {yr}
                  </option>
                ))}
              </select>
            )}

            {subTab === 'archives' && (
              <select
                value={semesterFilter}
                onChange={(e) => setSemesterFilter(e.target.value as 'ALL' | 'Ganjil' | 'Genap')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
                aria-label="Filter semester"
              >
                <option value="ALL">Semua Semester</option>
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            )}
          </div>
        )}
      </div>

      {/* TAB 1: ARSIP TERSIMPAN + DOKUMEN AKTIF SEMESTER BERJALAN */}
      {subTab === 'archives' && (
        <div className="space-y-8">
          {/* Section A: Saved Archives */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Arsip Tersimpan
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {filteredArchives.length} dokumen
              </span>
            </div>

            {filteredArchives.length === 0 ? (
              <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl px-6 py-8 text-center space-y-2 bg-slate-50/50 dark:bg-slate-900/40">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Belum ada dokumen yang dipindahkan ke arsip
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Arsip digunakan untuk menyimpan salinan RPP/RPM semester lalu agar daftar kerja Anda tetap rapi dan siap dipulihkan kapan saja.
                </p>
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredArchives.map((item) => {
                    const isConfirmingDel = confirmDeleteArchiveId === item.id;
                    return (
                      <li
                        key={item.id}
                        className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {item.title}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {DOC_TYPE_LABELS[item.docType] || item.docType}
                            {item.subject ? ` · ${item.subject}` : ''}
                            {` · TA ${item.academicYear} Semester ${item.semester}`}
                            {` · ${getStatusLabel(item.status)}`}
                            {` · Diarsipkan ${formatDateIndo(item.archivedAt.slice(0, 10))}`}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenArchivePreview(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" /> Pratinjau
                          </button>
                          <button
                            type="button"
                            onClick={() => onRestoreArchive(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Pulihkan
                          </button>

                          {isConfirmingDel ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteArchive(item.id);
                                  setConfirmDeleteArchiveId(null);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                              >
                                Ya, Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteArchiveId(null)}
                                className="px-2 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteArchiveId(item.id)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-200 dark:hover:border-rose-900/60 cursor-pointer"
                              aria-label="Hapus arsip"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>

          {/* Section B: Active Semester Documents Index */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Indeks Dokumen Aktif Semester Berjalan
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Seluruh dokumen aktif dari Kalender, Minggu Efektif, CP–ATP, RPP/RPM, dan Jadwal dalam satu tabel.
                </p>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {filteredActiveDocs.length} dokumen
              </span>
            </div>

            {filteredActiveDocs.length === 0 ? (
              <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl px-6 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Tidak ada dokumen aktif yang cocok dengan filter pencarian saat ini.
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[680px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/40">
                      <th className="py-2.5 px-4">Dokumen</th>
                      <th className="py-2.5 px-3">Jenis</th>
                      <th className="py-2.5 px-3">TA / Semester</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Diperbarui</th>
                      <th className="py-2.5 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {filteredActiveDocs.map((row) => (
                      <tr
                        key={row.key}
                        className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="py-2.5 px-4 max-w-[280px]">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {row.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {row.subtitle}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {DOC_TYPE_LABELS[row.docType] || row.docType}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {row.academicYear} / {row.semester}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              row.status === 'final' || row.status === 'published'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : row.status === 'review'
                                  ? 'text-indigo-700 dark:text-indigo-400'
                                  : row.status === 'needs_update'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {getStatusLabel(row.status)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {row.updatedAt ? formatDateIndo(row.updatedAt.slice(0, 10)) : '-'}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {row.rppRef && onArchiveRpp && (
                              <button
                                type="button"
                                disabled={archivingRppId === row.rppRef.id}
                                onClick={() => handleQuickArchiveRpp(row.rppRef!)}
                                className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-400 disabled:opacity-50 cursor-pointer"
                              >
                                {archivingRppId === row.rppRef.id ? 'Mengarsipkan...' : 'Arsipkan'}
                              </button>
                            )}
                            {onNavigateModule && (
                              <button
                                type="button"
                                onClick={() => openModule(row.targetTab)}
                                className="inline-flex items-center gap-0.5 text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer"
                              >
                                Buka <ArrowUpRight className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: TEMPLATE SIAP PAKAI */}
      {subTab === 'templates' && (
        <div className="space-y-4">
          {filteredTemplates.length === 0 ? (
            <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl px-6 py-10 text-center space-y-2 bg-slate-50/50 dark:bg-slate-900/40">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Belum ada template tersimpan
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Simpan RPP/RPM favorit Anda sebagai template dari halaman RPP Modular agar dapat digunakan ulang untuk kelas atau semester berikutnya.
              </p>
              {onNavigateModule && (
                <button
                  type="button"
                  onClick={() => openModule('rpp')}
                  className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Buka RPP Modular <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredTemplates.map((tpl) => {
                const canDelete = !tpl.isOfficial || user.role === 'admin' || tpl.ownerId === user.uid;
                const isConfirmingDel = confirmDeleteTplId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {DOC_TYPE_LABELS[tpl.docType] || tpl.docType}
                        {tpl.isOfficial ? ' · Resmi' : ' · Pribadi'}
                        {` · ${formatDateIndo(tpl.updatedAt.slice(0, 10))}`}
                      </p>
                      <h4 className="font-semibold text-sm text-slate-900 dark:text-white">
                        {tpl.name}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {tpl.description || 'Template dokumen siap diduplikasi menjadi draf baru.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => handleOpenTemplatePreview(tpl)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> Lihat Isi
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onUseTemplate(tpl)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          <CopyPlus className="w-3.5 h-3.5" /> Gunakan
                        </button>
                        {canDelete &&
                          (isConfirmingDel ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteTemplate(tpl.id);
                                  setConfirmDeleteTplId(null);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTplId(null)}
                                className="px-2 py-1.5 text-xs text-slate-500 cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTplId(tpl.id)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-200 dark:hover:border-rose-900/60 cursor-pointer"
                              aria-label="Hapus template"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: RIWAYAT REVISI DIKELOMPOKKAN PER TANGGAL */}
      {subTab === 'revisions' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Menampilkan <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">{filteredRevisions.length}</span> catatan perubahan terbaru.
            </p>
            <button
              type="button"
              onClick={handleExportRevisionsCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Ekspor CSV
            </button>
          </div>

          {groupedRevisions.length === 0 ? (
            <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50/50 dark:bg-slate-900/40">
              Belum ada riwayat revisi yang cocok dengan filter saat ini.
            </div>
          ) : (
            <div className="space-y-5">
              {groupedRevisions.map(([dateLabel, items]) => (
                <div key={dateLabel} className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-1">
                    {dateLabel}
                  </h3>
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {items.map((rev) => {
                        const target = DOC_TYPE_TO_TAB[rev.docType];
                        return (
                          <li
                            key={rev.id}
                            className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                          >
                            <div className="space-y-0.5 min-w-0">
                              <p className="font-medium text-slate-900 dark:text-slate-100">
                                {rev.summary}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {DOC_TYPE_LABELS[rev.docType] || rev.docType}
                                <span aria-hidden="true"> · </span>
                                <span className="font-mono tabular-nums">v{rev.version}</span>
                                <span aria-hidden="true"> · </span>
                                {rev.changedByName}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                {rev.createdAt.slice(11, 16)}
                              </span>
                              {onNavigateModule && target && (
                                <button
                                  type="button"
                                  onClick={() => openModule(target)}
                                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer"
                                >
                                  Buka <ArrowUpRight className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: REKAP KELENGKAPAN SUPERVISI & CETAK */}
      {subTab === 'rekap' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Daftar Periksa Kelengkapan Administrasi Guru
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Dihitung langsung dari dokumen aktif Anda — berguna untuk persiapan supervisi kepala sekolah atau akreditasi.
              </p>
            </div>
            <button
              type="button"
              onClick={handlePrintSupervisionIndex}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-indigo-500 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Cetak dengan Kop Surat
            </button>
          </div>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {readinessChecklist.map((item) => (
              <li
                key={item.tab}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {item.done ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-5 h-5 text-slate-300 dark:text-slate-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {item.label}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {item.done ? 'Tersedia' : 'Belum tersedia'}
                      <span aria-hidden="true"> · </span>
                      {item.detail}
                    </p>
                  </div>
                </div>

                {onNavigateModule && (
                  <button
                    type="button"
                    onClick={() => openModule(item.tab)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                  >
                    {item.done ? 'Kelola' : 'Lengkapi Sekarang'}
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Modal: Pratinjau Isi Arsip / Template */}
      {previewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-[2px]">
          <div className="w-full max-w-2xl max-h-[88vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {previewModal.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {previewModal.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Tutup pratinjau"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              {previewModal.fields.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                  Ringkasan isi tidak dapat ditampilkan untuk format dokumen ini.
                </p>
              ) : (
                <dl className="divide-y divide-slate-100 dark:divide-slate-800">
                  {previewModal.fields.map((field) => (
                    <div key={field.label} className="py-2.5 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4 text-xs">
                      <dt className="font-semibold text-slate-500 dark:text-slate-400">
                        {field.label}
                      </dt>
                      <dd className="sm:col-span-2 text-slate-800 dark:text-slate-200 whitespace-pre-line">
                        {field.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Tutup
              </button>
              {previewModal.kind === 'archive' && previewModal.archiveRef && (
                <button
                  type="button"
                  onClick={async () => {
                    const target = previewModal.archiveRef!;
                    setPreviewModal(null);
                    await onRestoreArchive(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Pulihkan Dokumen
                </button>
              )}
              {previewModal.kind === 'template' && previewModal.templateRef && (
                <button
                  type="button"
                  onClick={async () => {
                    const target = previewModal.templateRef!;
                    setPreviewModal(null);
                    await onUseTemplate(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <CopyPlus className="w-3.5 h-3.5" /> Gunakan Template
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
