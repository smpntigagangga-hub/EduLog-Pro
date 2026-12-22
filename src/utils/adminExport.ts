import ExcelJS from 'exceljs';
import {
  DEFAULT_LETTERHEAD,
  formatDateIndo,
  type CalendarEvent,
  type CalendarEventCategory,
  type CurriculumPlan,
  type LearningObjective,
  type LetterheadConfig,
  type ScheduleSlot,
  type SchoolCalendar,
  type TeachingSchedule,
  type UserProfile,
} from '../types/edulog';
import {
  CALENDAR_CATEGORY_META,
  INDO_DAYS,
  type EffectiveWeekCalculationResult,
} from './adminCalc';

function triggerDownloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function safeSlug(text: string): string {
  return (text || 'dokumen')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48);
}

function getLetterhead(user: UserProfile): LetterheadConfig {
  return {
    ...DEFAULT_LETTERHEAD,
    schoolName: user.schoolName.toUpperCase(),
    teacherName: user.fullName,
    teacherNip: user.nip || '-',
    ...user.letterhead,
  };
}

function escapeHtml(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderHtmlLines(text?: string): string {
  if (!text || !text.trim()) return '<span style="color:#64748b">-</span>';
  return escapeHtml(text).replace(/\n/g, '<br/>');
}

/**
 * Opens an isolated print preview iframe (no window.open / popup blocker issues!)
 * using the teacher's configured Kop Surat from LetterheadSettingsView.
 */
export function printDocumentWithLetterhead(options: {
  user: UserProfile;
  title: string;
  subtitle?: string;
  orientation?: 'portrait' | 'landscape';
  bodyHtml: string;
  showSignatures?: boolean;
}) {
  const kop = getLetterhead(options.user);
  const orientation = options.orientation || 'portrait';
  const showSig = options.showSignatures !== false;
  const logoHtml = kop.logoDataUrl
    ? `<img src="${escapeHtml(kop.logoDataUrl)}" alt="Logo" style="width:68px;height:68px;object-fit:contain;" />`
    : '';

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(options.title)}</title>
  <style>
    @page { size: A4 ${orientation}; margin: 14mm 15mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Times New Roman", Times, Georgia, serif;
      font-size: 11pt;
      color: #0f172a;
      line-height: 1.45;
      margin: 0;
      padding: 0;
    }
    .kop {
      display: flex;
      align-items: center;
      gap: 14px;
      border-bottom: 3px double #0f172a;
      padding-bottom: 10px;
      margin-bottom: 16px;
    }
    .kop-text { flex: 1; text-align: center; }
    .kop-agency { font-size: 11pt; font-weight: bold; letter-spacing: 0.4px; text-transform: uppercase; }
    .kop-school { font-size: 15pt; font-weight: bold; text-transform: uppercase; margin: 2px 0; }
    .kop-addr { font-size: 9.5pt; color: #334155; }
    .doc-title { text-align: center; margin-bottom: 14px; }
    .doc-title h1 { font-size: 13pt; margin: 0; text-transform: uppercase; letter-spacing: 0.4px; }
    .doc-title p { font-size: 10pt; margin: 3px 0 0; color: #334155; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0 14px; font-size: 10pt; }
    th, td { border: 1px solid #334155; padding: 6px 8px; vertical-align: top; }
    th { background: #e2e8f0; font-weight: bold; text-align: center; }
    .meta-table td { border: none; padding: 2px 6px 2px 0; font-size: 10.5pt; }
    .section-title {
      font-size: 11pt;
      font-weight: bold;
      background: #f1f5f9;
      padding: 5px 8px;
      border-left: 4px solid #3730a3;
      margin: 14px 0 6px;
    }
    .signatures {
      display: flex;
      justify-content: space-between;
      margin-top: 28px;
      page-break-inside: avoid;
      font-size: 10.5pt;
    }
    .sig-box { width: 42%; text-align: center; }
    .sig-space { height: 60px; }
    .page-break { page-break-before: always; }
    .text-center { text-align: center; }
    .text-right { text-align: right; }
  </style>
</head>
<body>
  <div class="kop">
    ${logoHtml}
    <div class="kop-text">
      <div class="kop-agency">${escapeHtml(kop.agencyName)}</div>
      <div class="kop-school">${escapeHtml(kop.schoolName)}</div>
      <div class="kop-addr">${escapeHtml(kop.address)}${kop.phone ? ` · Telp. ${escapeHtml(kop.phone)}` : ''}${kop.email ? ` · ${escapeHtml(kop.email)}` : ''}</div>
    </div>
  </div>
  <div class="doc-title">
    <h1>${escapeHtml(options.title)}</h1>
    ${options.subtitle ? `<p>${escapeHtml(options.subtitle)}</p>` : ''}
  </div>
  ${options.bodyHtml}
  ${
    showSig
      ? `<div class="signatures">
          <div class="sig-box">
            <div>Mengetahui,</div>
            <div>Kepala Sekolah</div>
            <div class="sig-space"></div>
            <div><strong><u>${escapeHtml(kop.headmasterName)}</u></strong></div>
            <div>NIP. ${escapeHtml(kop.headmasterNip || '-')}</div>
          </div>
          <div class="sig-box">
            <div>${escapeHtml(kop.city)}, ${formatDateIndo(new Date().toISOString().slice(0, 10))}</div>
            <div>Guru Mata Pelajaran</div>
            <div class="sig-space"></div>
            <div><strong><u>${escapeHtml(kop.teacherName || options.user.fullName)}</u></strong></div>
            <div>NIP. ${escapeHtml(kop.teacherNip || options.user.nip || '-')}</div>
          </div>
        </div>`
      : ''
  }
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!frameDoc) {
    document.body.removeChild(iframe);
    return;
  }
  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  };

  iframe.onload = () => {
    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        cleanup();
      }
    }, 200);
  };
}

export async function exportEffectiveWeeksExcel(params: {
  schoolName: string;
  teacherName: string;
  subject: string;
  academicYear: string;
  semester: string;
  jpPerWeek: number;
  calc: EffectiveWeekCalculationResult;
}) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Minggu Efektif');

  ws.mergeCells('A1:H1');
  ws.getCell('A1').value = `RINCIAN MINGGU EFEKTIF — ${params.schoolName.toUpperCase()}`;
  ws.getCell('A1').font = { bold: true, size: 13 };
  ws.getCell('A1').alignment = { horizontal: 'center' };

  ws.mergeCells('A2:H2');
  ws.getCell('A2').value = `Mapel: ${params.subject} · Guru: ${params.teacherName} · TA ${params.academicYear} · Semester ${params.semester} · Alokasi ${params.jpPerWeek} JP/minggu`;
  ws.getCell('A2').alignment = { horizontal: 'center' };
  ws.getCell('A2').font = { italic: true, size: 10 };

  ws.addRow([]);
  const header = ws.addRow([
    'No',
    'Bulan',
    'Minggu Kalender',
    'Minggu Tidak Efektif',
    'Minggu Efektif',
    'Hari Efektif',
    'Jam Pelajaran',
    'Keterangan',
  ]);
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF3730A3' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' },
    };
  });

  params.calc.rows.forEach((r, idx) => {
    const row = ws.addRow([
      idx + 1,
      r.monthLabel,
      r.calendarWeeks,
      r.ineffectiveWeeks,
      r.effectiveWeeks,
      r.effectiveDays,
      r.jp,
      r.note,
    ]);
    row.eachCell((cell, col) => {
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
      cell.alignment = {
        horizontal: col === 2 || col === 8 ? 'left' : 'center',
        vertical: 'middle',
        wrapText: true,
      };
    });
  });

  const totalRow = ws.addRow([
    '',
    'JUMLAH SEMESTER',
    params.calc.totalCalendarWeeks,
    params.calc.totalIneffectiveWeeks,
    params.calc.totalEffectiveWeeks,
    params.calc.totalEffectiveDays,
    params.calc.totalJp,
    `${params.calc.totalMeetings} estimasi pertemuan`,
  ]);
  totalRow.eachCell((cell, col) => {
    cell.font = { bold: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'medium' },
      right: { style: 'thin' },
    };
    cell.alignment = { horizontal: col === 2 || col === 8 ? 'left' : 'center', vertical: 'middle' };
  });

  ws.columns = [
    { width: 6 },
    { width: 20 },
    { width: 16 },
    { width: 18 },
    { width: 15 },
    { width: 14 },
    { width: 14 },
    { width: 42 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  triggerDownloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `minggu_efektif_${safeSlug(params.subject)}_${safeSlug(params.semester)}.xlsx`,
  );
}

export async function exportAtpExcel(params: {
  atp: CurriculumPlan;
  cp?: CurriculumPlan | null;
  tps: LearningObjective[];
  schoolName: string;
  teacherName: string;
}) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('ATP');
  const tpMap = new Map(params.tps.map((t) => [t.id, t]));

  ws.mergeCells('A1:G1');
  ws.getCell('A1').value = `ALUR TUJUAN PEMBELAJARAN (ATP) — ${params.atp.title || params.atp.subject}`;
  ws.getCell('A1').font = { bold: true, size: 13 };
  ws.getCell('A1').alignment = { horizontal: 'center' };

  ws.mergeCells('A2:G2');
  ws.getCell('A2').value = `${params.schoolName} · Guru: ${params.teacherName} · Fase ${params.atp.phase} · TA ${params.atp.academicYear} · Semester ${params.atp.semester}`;
  ws.getCell('A2').alignment = { horizontal: 'center' };

  if (params.cp?.description) {
    ws.mergeCells('A3:G3');
    ws.getCell('A3').value = `CP (${params.cp.element || '-'}): ${params.cp.description}`;
    ws.getCell('A3').alignment = { wrapText: true };
  }

  ws.addRow([]);
  const header = ws.addRow([
    'Urutan',
    'Kode TP',
    'Tujuan Pembelajaran',
    'Materi Pokok',
    'JP',
    'Bulan / Pekan',
    'Catatan',
  ]);
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' },
    };
  });

  (params.atp.tpIds || []).forEach((tpId, idx) => {
    const tp = tpMap.get(tpId);
    if (!tp) return;
    const alloc = params.atp.tpAllocations?.[tpId];
    const row = ws.addRow([
      idx + 1,
      tp.code,
      tp.description,
      tp.material || '-',
      alloc?.jp ?? tp.timeAllocation ?? 0,
      [alloc?.month, alloc?.weekLabel].filter(Boolean).join(' · ') || '-',
      alloc?.notes || '-',
    ]);
    row.eachCell((cell, col) => {
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
      cell.alignment = {
        horizontal: col === 1 || col === 2 || col === 5 ? 'center' : 'left',
        vertical: 'top',
        wrapText: true,
      };
    });
  });

  ws.columns = [
    { width: 8 },
    { width: 12 },
    { width: 48 },
    { width: 24 },
    { width: 8 },
    { width: 20 },
    { width: 28 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  triggerDownloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `atp_${safeSlug(params.atp.subject)}_${safeSlug(params.atp.semester)}.xlsx`,
  );
}

export async function exportScheduleExcel(schedule: TeachingSchedule, schoolName: string) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Jadwal Pelajaran');

  ws.mergeCells('A1:G1');
  ws.getCell('A1').value = `${schedule.title.toUpperCase()} — ${schoolName.toUpperCase()}`;
  ws.getCell('A1').font = { bold: true, size: 13 };
  ws.getCell('A1').alignment = { horizontal: 'center' };
  ws.mergeCells('A2:G2');
  ws.getCell('A2').value = `TA ${schedule.academicYear} · Semester ${schedule.semester}${schedule.breakTimes ? ` · Istirahat: ${schedule.breakTimes}` : ''}`;
  ws.getCell('A2').alignment = { horizontal: 'center' };

  ws.addRow([]);
  const header = ws.addRow(['Hari', 'Jam Ke-', 'Waktu', 'Mata Pelajaran', 'Kelas', 'Guru', 'Ruang / JP']);
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4338CA' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' },
    };
  });

  const sorted = [...schedule.slots].sort((a, b) =>
    a.dayOfWeek !== b.dayOfWeek ? a.dayOfWeek - b.dayOfWeek : a.startTime.localeCompare(b.startTime),
  );
  sorted.forEach((slot) => {
    const day = INDO_DAYS.find((d) => d.id === slot.dayOfWeek)?.label || String(slot.dayOfWeek);
    const row = ws.addRow([
      day,
      slot.periodLabel,
      `${slot.startTime}–${slot.endTime}`,
      slot.subject,
      slot.className,
      slot.teacherName || '-',
      `${slot.room || '-'} (${slot.jp} JP)`,
    ]);
    row.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
      cell.alignment = { vertical: 'middle', wrapText: true };
    });
  });

  ws.columns = [
    { width: 12 },
    { width: 14 },
    { width: 16 },
    { width: 24 },
    { width: 12 },
    { width: 24 },
    { width: 18 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  triggerDownloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `jadwal_${safeSlug(schedule.title)}.xlsx`,
  );
}

export async function exportCalendarExcel(calendar: SchoolCalendar) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Kalender Pendidikan');

  ws.mergeCells('A1:F1');
  ws.getCell('A1').value = `KALENDER PENDIDIKAN — ${calendar.schoolName.toUpperCase()}`;
  ws.getCell('A1').font = { bold: true, size: 13 };
  ws.getCell('A1').alignment = { horizontal: 'center' };
  ws.mergeCells('A2:F2');
  ws.getCell('A2').value = `TA ${calendar.academicYear} · Semester ${calendar.semester} · Versi ${calendar.version} · Periode ${calendar.startDate} s.d. ${calendar.endDate}`;
  ws.getCell('A2').alignment = { horizontal: 'center' };

  ws.addRow([]);
  const header = ws.addRow([
    'No',
    'Tanggal Mulai',
    'Tanggal Selesai',
    'Kategori',
    'Judul Agenda',
    'Pengaruh Minggu Efektif',
  ]);
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0369A1' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' },
    };
  });

  [...calendar.events]
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .forEach((ev, idx) => {
      const row = ws.addRow([
        idx + 1,
        ev.startDate,
        ev.endDate,
        CALENDAR_CATEGORY_META[ev.category]?.label || ev.category,
        ev.title,
        ev.affectsEffectiveWeek ? 'Ya (Tidak Efektif)' : 'Tidak',
      ]);
      row.eachCell((cell, col) => {
        cell.border = {
          top: { style: 'thin' },
          left: { style: 'thin' },
          bottom: { style: 'thin' },
          right: { style: 'thin' },
        };
        cell.alignment = { horizontal: col === 5 ? 'left' : 'center', vertical: 'middle' };
      });
    });

  ws.columns = [
    { width: 6 },
    { width: 15 },
    { width: 15 },
    { width: 20 },
    { width: 42 },
    { width: 22 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  triggerDownloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `kalender_pendidikan_${safeSlug(calendar.academicYear)}_${safeSlug(calendar.semester)}.xlsx`,
  );
}

/**
 * Parses uploaded CSV or XLSX file for Calendar Events.
 * Expected columns: title (judul), startDate (mulai YYYY-MM-DD), endDate (selesai YYYY-MM-DD),
 * category (libur|kegiatan_sekolah|asesmen|ujian|kegiatan_khusus), affectsEffectiveWeek (ya/tidak).
 */
export async function parseCalendarImportFile(file: File): Promise<CalendarEvent[]> {
  const validCategories = new Set<CalendarEventCategory>([
    'libur',
    'kegiatan_sekolah',
    'asesmen',
    'ujian',
    'kegiatan_khusus',
    'pribadi',
  ]);

  const toCategory = (raw: string): CalendarEventCategory => {
    const k = raw.trim().toLowerCase();
    if (k.includes('libur')) return 'libur';
    if (k.includes('asesmen') || k.includes('sts') || k.includes('pts')) return 'asesmen';
    if (k.includes('ujian') || k.includes('sas') || k.includes('pas') || k.includes('uas')) return 'ujian';
    if (k.includes('khusus')) return 'kegiatan_khusus';
    if (validCategories.has(k as CalendarEventCategory)) return k as CalendarEventCategory;
    return 'kegiatan_sekolah';
  };

  const normalizeDate = (val: unknown): string => {
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      return val.toISOString().slice(0, 10);
    }
    const str = String(val ?? '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
    const m = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return '';
  };

  const results: CalendarEvent[] = [];
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (let i = 0; i < lines.length; i += 1) {
      const cols = lines[i].split(/[;,]/).map((c) => c.replace(/^"|"$/g, '').trim());
      if (i === 0 && /judul|title|agenda|tanggal/i.test(cols.join(' '))) continue;
      const start = normalizeDate(cols[0]) || normalizeDate(cols[1]);
      if (!start) continue;
      const isDateFirst = Boolean(normalizeDate(cols[0]));
      const end = normalizeDate(isDateFirst ? cols[1] : cols[2]) || start;
      const category = toCategory(isDateFirst ? cols[2] || '' : cols[3] || '');
      const title = (isDateFirst ? cols[3] : cols[0]) || cols[4] || '';
      if (!title.trim()) continue;
      const affectsRaw = (cols[4] || cols[5] || '').toLowerCase();
      const affects =
        affectsRaw === 'ya' || affectsRaw === 'true' || affectsRaw === '1'
          ? true
          : affectsRaw === 'tidak' || affectsRaw === 'false' || affectsRaw === '0'
            ? false
            : category === 'libur' || category === 'ujian';
      results.push({
        id: `ev_imp_${Date.now().toString(36)}_${i}`,
        title: title.trim().slice(0, 140),
        category,
        startDate: start,
        endDate: end >= start ? end : start,
        affectsEffectiveWeek: affects,
        description: (cols[5] || '').slice(0, 300),
      });
    }
    return results;
  }

  const wb = new ExcelJS.Workbook();
  const buf = await file.arrayBuffer();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  if (!ws) return [];

  ws.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const vals = row.values as Array<unknown>;
    const start = normalizeDate(vals[1]) || normalizeDate(vals[2]);
    if (!start) return;
    const isDateFirst = Boolean(normalizeDate(vals[1]));
    const end = normalizeDate(isDateFirst ? vals[2] : vals[3]) || start;
    const cat = toCategory(String(isDateFirst ? vals[3] ?? '' : vals[4] ?? ''));
    const title = String((isDateFirst ? vals[4] : vals[1]) ?? vals[5] ?? '').trim();
    if (!title) return;
    const affRaw = String(vals[5] ?? vals[6] ?? '').toLowerCase();
    const affects =
      affRaw.includes('ya') || affRaw === 'true' || affRaw === '1'
        ? true
        : affRaw.includes('tidak') || affRaw === 'false' || affRaw === '0'
          ? false
          : cat === 'libur' || cat === 'ujian';
    results.push({
      id: `ev_xl_${Date.now().toString(36)}_${rowNumber}`,
      title: title.slice(0, 140),
      category: cat,
      startDate: start,
      endDate: end >= start ? end : start,
      affectsEffectiveWeek: affects,
    });
  });

  return results;
}

export async function parseScheduleImportFile(file: File): Promise<ScheduleSlot[]> {
  const dayFromText = (raw: string): number => {
    const k = raw.trim().toLowerCase();
    if (k.startsWith('sen') || k === '1') return 1;
    if (k.startsWith('sel') || k === '2') return 2;
    if (k.startsWith('rab') || k === '3') return 3;
    if (k.startsWith('kam') || k === '4') return 4;
    if (k.startsWith('jum') || k === '5') return 5;
    if (k.startsWith('sab') || k === '6') return 6;
    return 1;
  };

  const results: ScheduleSlot[] = [];
  const lower = file.name.toLowerCase();

  const pushRow = (idx: number, cols: string[]) => {
    const day = dayFromText(cols[0] || '');
    const periodLabel = (cols[1] || `Jam ${idx}`).trim().slice(0, 30);
    const timeRange = (cols[2] || '07:30-09:00').replace(/[–—]/g, '-');
    const [startTime = '07:30', endTime = '09:00'] = timeRange.split('-').map((s) => s.trim());
    const subject = (cols[3] || '').trim().slice(0, 100);
    const className = (cols[4] || '').trim().slice(0, 60);
    if (!subject || !className) return;
    const teacherName = (cols[5] || '').trim().slice(0, 100);
    const room = (cols[6] || '').trim().slice(0, 60);
    const jpNum = Number(cols[7]);
    results.push({
      id: `sl_imp_${Date.now().toString(36)}_${idx}`,
      dayOfWeek: day,
      periodLabel,
      startTime: /^\d{2}:\d{2}$/.test(startTime) ? startTime : '07:30',
      endTime: /^\d{2}:\d{2}$/.test(endTime) ? endTime : '09:00',
      subject,
      className,
      teacherName,
      room,
      jp: Number.isFinite(jpNum) && jpNum > 0 ? Math.min(12, Math.round(jpNum)) : 2,
    });
  };

  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    lines.forEach((line, i) => {
      const cols = line.split(/[;,]/).map((c) => c.replace(/^"|"$/g, '').trim());
      if (i === 0 && /hari|mapel|kelas/i.test(cols.join(' '))) return;
      pushRow(i, cols);
    });
    return results;
  }

  const wb = new ExcelJS.Workbook();
  const buf = await file.arrayBuffer();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  ws.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const vals = row.values as Array<unknown>;
    pushRow(
      rowNumber,
      [1, 2, 3, 4, 5, 6, 7, 8].map((i) => String(vals[i] ?? '')),
    );
  });
  return results;
}

export { escapeHtml, renderHtmlLines };
