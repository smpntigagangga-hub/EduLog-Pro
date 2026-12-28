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
  splitScheduleTeachers,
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
 * Opens an in-page A4 Print Preview modal (sibling of #root) powered by direct window.print().
 * Replaces the old hidden-iframe approach whose onload often failed to fire after document.close()
 * and could be blocked inside nested iframes (e.g. AI Studio preview).
 */
export function printDocumentWithLetterhead(options: {
  user: UserProfile;
  title: string;
  subtitle?: string;
  orientation?: 'portrait' | 'landscape';
  bodyHtml: string;
  showSignatures?: boolean;
}) {
  const existingOverlay = document.getElementById('edulog-admin-print-overlay');
  if (existingOverlay) existingOverlay.remove();
  const existingStyle = document.getElementById('edulog-admin-print-style');
  if (existingStyle) existingStyle.remove();

  const kop = getLetterhead(options.user);
  let orientation: 'portrait' | 'landscape' = options.orientation || 'portrait';
  const showSig = options.showSignatures !== false;
  const logoHtml = kop.logoDataUrl
    ? `<img src="${escapeHtml(kop.logoDataUrl)}" alt="Logo" class="adm-kop-logo" />`
    : '';

  const styleEl = document.createElement('style');
  styleEl.id = 'edulog-admin-print-style';
  const updatePrintStyle = (orient: 'portrait' | 'landscape') => {
    styleEl.textContent = `
      #edulog-admin-print-overlay {
        position: fixed;
        inset: 0;
        z-index: 9999;
        background: rgba(15, 23, 42, 0.72);
        backdrop-filter: blur(3px);
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      .adm-print-toolbar {
        background: #0f172a;
        color: #f8fafc;
        padding: 10px 16px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        font-family: "DM Sans", system-ui, sans-serif;
        font-size: 13px;
        border-bottom: 1px solid #334155;
        flex-shrink: 0;
      }
      .adm-print-toolbar-title {
        font-weight: 700;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 45vw;
      }
      .adm-print-toolbar-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }
      .adm-print-btn {
        appearance: none;
        border: 1px solid #475569;
        background: #1e293b;
        color: #f8fafc;
        padding: 7px 12px;
        border-radius: 10px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .adm-print-btn:hover { background: #334155; }
      .adm-print-btn-primary {
        background: #4f46e5;
        border-color: #6366f1;
        color: #ffffff;
      }
      .adm-print-btn-primary:hover { background: #4338ca; }
      .adm-print-scroll {
        flex: 1;
        overflow: auto;
        padding: 20px 12px 36px;
        display: flex;
        justify-content: center;
        align-items: flex-start;
      }
      #edulog-admin-print-sheet {
        background: #ffffff;
        color: #0f172a;
        width: ${orient === 'landscape' ? '297mm' : '210mm'};
        max-width: 100%;
        min-height: ${orient === 'landscape' ? '210mm' : '297mm'};
        padding: 14mm 15mm;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
        border-radius: 6px;
        font-family: "Times New Roman", Times, Georgia, serif;
        font-size: 11pt;
        line-height: 1.45;
        box-sizing: border-box;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      #edulog-admin-print-sheet * { box-sizing: border-box; }
      #edulog-admin-print-sheet .kop {
        display: flex;
        align-items: center;
        gap: 14px;
        border-bottom: 3px double #0f172a;
        padding-bottom: 10px;
        margin-bottom: 16px;
      }
      #edulog-admin-print-sheet .adm-kop-logo {
        width: 68px;
        height: 68px;
        object-fit: contain;
        flex-shrink: 0;
      }
      #edulog-admin-print-sheet .kop-text { flex: 1; text-align: center; }
      #edulog-admin-print-sheet .kop-agency { font-size: 11pt; font-weight: bold; letter-spacing: 0.4px; text-transform: uppercase; }
      #edulog-admin-print-sheet .kop-school { font-size: 15pt; font-weight: bold; text-transform: uppercase; margin: 2px 0; }
      #edulog-admin-print-sheet .kop-addr { font-size: 9.5pt; color: #334155; }
      #edulog-admin-print-sheet .doc-title { text-align: center; margin-bottom: 14px; }
      #edulog-admin-print-sheet .doc-title h1 { font-size: 13pt; margin: 0; text-transform: uppercase; letter-spacing: 0.4px; font-family: "Times New Roman", Times, Georgia, serif; }
      #edulog-admin-print-sheet .doc-title p { font-size: 10pt; margin: 3px 0 0; color: #334155; }
      #edulog-admin-print-sheet table { width: 100%; border-collapse: collapse; margin: 10px 0 14px; font-size: 9.5pt; }
      #edulog-admin-print-sheet th,
      #edulog-admin-print-sheet td { border: 1px solid #334155; padding: 5px 7px; vertical-align: top; color: #0f172a; }
      #edulog-admin-print-sheet th { background: #e2e8f0; font-weight: bold; text-align: center; }
      #edulog-admin-print-sheet .meta-table td { border: none; padding: 2px 6px 2px 0; font-size: 10.5pt; }
      #edulog-admin-print-sheet .section-title {
        font-size: 11pt;
        font-weight: bold;
        background: #f1f5f9;
        padding: 5px 8px;
        border-left: 4px solid #3730a3;
        margin: 14px 0 6px;
      }
      #edulog-admin-print-sheet .signatures {
        display: flex;
        justify-content: space-between;
        margin-top: 28px;
        page-break-inside: avoid;
        break-inside: avoid;
        font-size: 10.5pt;
      }
      #edulog-admin-print-sheet .sig-box { width: 42%; text-align: center; }
      #edulog-admin-print-sheet .sig-space { height: 60px; }
      #edulog-admin-print-sheet .page-break { page-break-before: always; break-before: page; }
      #edulog-admin-print-sheet .text-center { text-align: center; }
      #edulog-admin-print-sheet .text-right { text-align: right; }

      @media print {
        @page {
          size: A4 ${orient};
          margin: 12mm 14mm;
        }
        html, body {
          background: #ffffff !important;
          margin: 0 !important;
          padding: 0 !important;
          height: auto !important;
          overflow: visible !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        body > #root {
          display: none !important;
        }
        #edulog-admin-print-overlay {
          position: static !important;
          inset: auto !important;
          background: #ffffff !important;
          backdrop-filter: none !important;
          display: block !important;
          overflow: visible !important;
        }
        .adm-print-toolbar {
          display: none !important;
        }
        .adm-print-scroll {
          display: block !important;
          padding: 0 !important;
          overflow: visible !important;
        }
        #edulog-admin-print-sheet {
          width: 100% !important;
          max-width: none !important;
          min-height: 0 !important;
          padding: 0 !important;
          box-shadow: none !important;
          border-radius: 0 !important;
        }
      }
    `;
  };
  updatePrintStyle(orientation);
  document.head.appendChild(styleEl);

  const overlay = document.createElement('div');
  overlay.id = 'edulog-admin-print-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', options.title);

  const toolbar = document.createElement('div');
  toolbar.className = 'adm-print-toolbar';

  const titleDiv = document.createElement('div');
  titleDiv.className = 'adm-print-toolbar-title';
  titleDiv.textContent = `Pratinjau Cetak — ${options.title}`;

  const actions = document.createElement('div');
  actions.className = 'adm-print-toolbar-actions';

  const orientBtn = document.createElement('button');
  orientBtn.type = 'button';
  orientBtn.className = 'adm-print-btn';
  orientBtn.textContent = orientation === 'landscape' ? 'Ubah ke Potret' : 'Ubah ke Lanskap';

  const printBtn = document.createElement('button');
  printBtn.type = 'button';
  printBtn.className = 'adm-print-btn adm-print-btn-primary';
  printBtn.textContent = 'Cetak / Simpan PDF';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'adm-print-btn';
  closeBtn.textContent = 'Tutup';

  actions.appendChild(orientBtn);
  actions.appendChild(printBtn);
  actions.appendChild(closeBtn);
  toolbar.appendChild(titleDiv);
  toolbar.appendChild(actions);

  const scrollWrap = document.createElement('div');
  scrollWrap.className = 'adm-print-scroll';

  const sheet = document.createElement('div');
  sheet.id = 'edulog-admin-print-sheet';
  sheet.innerHTML = `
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
  `;

  scrollWrap.appendChild(sheet);
  overlay.appendChild(toolbar);
  overlay.appendChild(scrollWrap);
  document.body.appendChild(overlay);

  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const closeOverlay = () => {
    window.removeEventListener('keydown', onKeyDown);
    document.body.style.overflow = prevOverflow;
    overlay.remove();
    styleEl.remove();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') closeOverlay();
  };

  orientBtn.addEventListener('click', () => {
    orientation = orientation === 'landscape' ? 'portrait' : 'landscape';
    orientBtn.textContent = orientation === 'landscape' ? 'Ubah ke Potret' : 'Ubah ke Lanskap';
    updatePrintStyle(orientation);
  });

  printBtn.addEventListener('click', () => {
    window.print();
  });

  closeBtn.addEventListener('click', closeOverlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target === scrollWrap) {
      closeOverlay();
    }
  });
  window.addEventListener('keydown', onKeyDown);
}

export async function exportEffectiveWeeksExcel(params: {
  schoolName: string;
  teacherName: string;
  subject: string;
  gradeLevel?: string;
  phase?: string;
  academicYear: string;
  semester: string;
  jpPerWeek: number;
  calc: EffectiveWeekCalculationResult;
  notes?: string;
}) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('RPE - Minggu Efektif');
  const { calc } = params;
  const thinBorder = {
    top: { style: 'thin' as const },
    left: { style: 'thin' as const },
    bottom: { style: 'thin' as const },
    right: { style: 'thin' as const },
  };
  const headerFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FF3730A3' } };
  const totalFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFE2E8F0' } };

  ws.mergeCells('A1:F1');
  ws.getCell('A1').value = `RINCIAN PEKAN EFEKTIF (RPE) — ${params.schoolName.toUpperCase()}`;
  ws.getCell('A1').font = { bold: true, size: 13 };
  ws.getCell('A1').alignment = { horizontal: 'center' };

  ws.mergeCells('A2:F2');
  ws.getCell('A2').value = `Guru: ${params.teacherName} · TA ${params.academicYear} · Semester ${params.semester}`;
  ws.getCell('A2').alignment = { horizontal: 'center' };
  ws.getCell('A2').font = { italic: true, size: 10 };

  ws.addRow([]);
  const idTitle = ws.addRow(['1. IDENTITAS ADMINISTRASI']);
  idTitle.getCell(1).font = { bold: true, size: 11 };
  const kelasFase = [params.gradeLevel, params.phase ? `Fase ${params.phase}` : '']
    .filter(Boolean)
    .join(' / ') || '-';
  ws.addRow(['Satuan Pendidikan', params.schoolName, '', 'Tahun Ajaran', params.academicYear, '']);
  ws.addRow(['Mata Pelajaran', params.subject, '', 'Semester', params.semester, '']);
  ws.addRow(['Kelas / Fase', kelasFase, '', 'Alokasi JP/Minggu', `${params.jpPerWeek} JP`, '']);

  ws.addRow([]);
  const taTitle = ws.addRow(['2. TABEL A: PERHITUNGAN ALOKASI WAKTU PER BULAN']);
  taTitle.getCell(1).font = { bold: true, size: 11 };
  const headerA = ws.addRow([
    'No',
    'Bulan',
    'Jumlah Minggu',
    'Minggu Efektif',
    'Minggu Tidak Efektif',
    'Keterangan Agenda Non-KBM',
  ]);
  headerA.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = headerFill;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = thinBorder;
  });

  calc.rows.forEach((r, idx) => {
    const row = ws.addRow([
      idx + 1,
      r.monthLabel,
      r.calendarWeeks,
      r.effectiveWeeks,
      r.ineffectiveWeeks,
      r.note || '-',
    ]);
    row.eachCell((cell, col) => {
      cell.border = thinBorder;
      cell.alignment = {
        horizontal: col === 2 || col === 6 ? 'left' : 'center',
        vertical: 'middle',
        wrapText: true,
      };
    });
  });

  const totalRowA = ws.addRow([
    '',
    'TOTAL',
    calc.totalCalendarWeeks,
    calc.totalEffectiveWeeks,
    calc.totalIneffectiveWeeks,
    `${calc.totalEffectiveDays} hari belajar efektif`,
  ]);
  totalRowA.eachCell((cell, col) => {
    cell.font = { bold: true };
    cell.fill = totalFill;
    cell.border = { ...thinBorder, bottom: { style: 'medium' as const } };
    cell.alignment = { horizontal: col === 2 || col === 6 ? 'left' : 'center', vertical: 'middle' };
  });

  ws.addRow([]);
  const tbTitle = ws.addRow(['3. TABEL B: RINCIAN MINGGU TIDAK EFEKTIF']);
  tbTitle.getCell(1).font = { bold: true, size: 11 };
  const headerB = ws.addRow([
    'No',
    'Jenis Kegiatan / Agenda',
    'Jumlah Minggu',
    'Keterangan Bulan / Minggu ke-',
  ]);
  ws.mergeCells(`D${headerB.number}:F${headerB.number}`);
  for (let c = 1; c <= 6; c++) {
    const cell = headerB.getCell(c);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = headerFill;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = thinBorder;
  }

  const breakdownItems =
    calc.ineffectiveBreakdown.length > 0
      ? calc.ineffectiveBreakdown
      : [{ label: 'Tidak ada agenda minggu tidak efektif', weekCount: 0, monthWeekDetails: '-' }];

  breakdownItems.forEach((item, idx) => {
    const row = ws.addRow([idx + 1, item.label, item.weekCount, item.monthWeekDetails || '-']);
    ws.mergeCells(`D${row.number}:F${row.number}`);
    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.alignment = {
        horizontal: c === 2 || c >= 4 ? 'left' : 'center',
        vertical: 'middle',
        wrapText: true,
      };
    }
  });

  const totalRowB = ws.addRow(['', 'TOTAL', calc.totalBreakdownWeeks, '']);
  ws.mergeCells(`D${totalRowB.number}:F${totalRowB.number}`);
  for (let c = 1; c <= 6; c++) {
    const cell = totalRowB.getCell(c);
    cell.font = { bold: true };
    cell.fill = totalFill;
    cell.border = { ...thinBorder, bottom: { style: 'medium' as const } };
    cell.alignment = { horizontal: c === 2 ? 'left' : 'center', vertical: 'middle' };
  }

  ws.addRow([]);
  const sumTitle = ws.addRow(['4. RINGKASAN PERHITUNGAN JAM PELAJARAN (JP)']);
  sumTitle.getCell(1).font = { bold: true, size: 11 };
  ws.addRow([
    '',
    `Minggu Efektif = ${calc.totalCalendarWeeks} − ${calc.totalIneffectiveWeeks} = ${calc.totalEffectiveWeeks} minggu`,
  ]);
  ws.addRow([
    '',
    `Total JP Efektif = ${calc.totalEffectiveWeeks} × ${params.jpPerWeek} JP = ${calc.expectedTotalJp} JP`,
  ]);

  ws.addRow([]);
  const valTitle = ws.addRow(['5. VALIDASI / CATATAN PENYUSUNAN']);
  valTitle.getCell(1).font = { bold: true, size: 11 };
  [
    ...calc.validationNotes,
    ...calc.assumptions.map((a) => `Asumsi: ${a}`),
    ...(params.notes?.trim() ? [`Catatan Guru: ${params.notes.trim()}`] : []),
  ].forEach((txt) => {
    const r = ws.addRow(['', txt]);
    ws.mergeCells(`B${r.number}:F${r.number}`);
    r.getCell(2).alignment = { wrapText: true, vertical: 'top' };
  });

  ws.columns = [
    { width: 6 },
    { width: 28 },
    { width: 16 },
    { width: 16 },
    { width: 20 },
    { width: 42 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  triggerDownloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `RPE_minggu_efektif_${safeSlug(params.subject)}_${safeSlug(params.semester)}.xlsx`,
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

export interface ExportScheduleOptions {
  slotsOverride?: ScheduleSlot[];
  filterLabel?: string;
  fileSuffix?: string;
  groupBy?: 'class' | 'teacher';
}

function writeScheduleSheet(
  ws: ExcelJS.Worksheet,
  title: string,
  subtitle: string,
  slots: ScheduleSlot[],
) {
  ws.mergeCells('A1:G1');
  ws.getCell('A1').value = title;
  ws.getCell('A1').font = { bold: true, size: 13 };
  ws.getCell('A1').alignment = { horizontal: 'center' };
  ws.mergeCells('A2:G2');
  ws.getCell('A2').value = subtitle;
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

  const sorted = [...slots].sort((a, b) =>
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
}

function makeUniqueSheetName(raw: string, used: Set<string>): string {
  const cleaned = raw.replace(/[:\\/?*[\]]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Jadwal';
  let base = cleaned.slice(0, 31);
  let candidate = base;
  let counter = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` ${counter}`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    counter += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

export async function exportScheduleExcel(
  schedule: TeachingSchedule,
  schoolName: string,
  options?: ExportScheduleOptions,
) {
  const wb = new ExcelJS.Workbook();
  const usedNames = new Set<string>();
  const targetSlots = options?.slotsOverride ?? schedule.slots;
  const baseSubtitle = `TA ${schedule.academicYear} · Semester ${schedule.semester}${schedule.breakTimes ? ` · Istirahat: ${schedule.breakTimes}` : ''}`;

  if (options?.groupBy) {
    const groups = new Map<string, ScheduleSlot[]>();
    targetSlots.forEach((slot) => {
      if (options.groupBy === 'class') {
        const key = slot.className.trim() || 'Tanpa Kelas';
        const arr = groups.get(key) || [];
        arr.push(slot);
        groups.set(key, arr);
      } else {
        const teachers = splitScheduleTeachers(slot.teacherName);
        if (teachers.length === 0) {
          const arr = groups.get('Tanpa Nama Guru') || [];
          arr.push(slot);
          groups.set('Tanpa Nama Guru', arr);
        } else {
          teachers.forEach((t) => {
            const arr = groups.get(t) || [];
            arr.push(slot);
            groups.set(t, arr);
          });
        }
      }
    });

    const summaryName = makeUniqueSheetName(
      options.groupBy === 'class' ? 'Semua Kelas' : 'Semua Guru',
      usedNames,
    );
    const summaryWs = wb.addWorksheet(summaryName);
    writeScheduleSheet(
      summaryWs,
      `${schedule.title.toUpperCase()} — ${schoolName.toUpperCase()}${options.filterLabel ? ` (${options.filterLabel.toUpperCase()})` : ''}`,
      baseSubtitle,
      targetSlots,
    );

    const sortedKeys = Array.from(groups.keys()).sort((a, b) => a.localeCompare(b, 'id'));
    sortedKeys.forEach((key) => {
      const grpSlots = groups.get(key) || [];
      const jpSum = grpSlots.reduce((acc, s) => acc + (s.jp || 0), 0);
      const ws = wb.addWorksheet(makeUniqueSheetName(key, usedNames));
      writeScheduleSheet(
        ws,
        `${options.groupBy === 'class' ? 'JADWAL KELAS' : 'JADWAL GURU'} ${key.toUpperCase()} — ${schoolName.toUpperCase()}`,
        `${baseSubtitle} · Total ${jpSum} JP/minggu`,
        grpSlots,
      );
    });
  } else {
    const ws = wb.addWorksheet(makeUniqueSheetName(options?.filterLabel || 'Jadwal Pelajaran', usedNames));
    const totalJp = targetSlots.reduce((acc, s) => acc + (s.jp || 0), 0);
    writeScheduleSheet(
      ws,
      `${schedule.title.toUpperCase()}${options?.filterLabel ? ` — ${options.filterLabel.toUpperCase()}` : ''} — ${schoolName.toUpperCase()}`,
      `${baseSubtitle} · Total ${totalJp} JP/minggu`,
      targetSlots,
    );
  }

  const buffer = await wb.xlsx.writeBuffer();
  const suffix = options?.fileSuffix ? `_${safeSlug(options.fileSuffix)}` : '';
  triggerDownloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `jadwal_${safeSlug(schedule.title)}${suffix}.xlsx`,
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

export async function exportCalendarAnalysisExcel(params: {
  schoolName: string;
  academicYear: string;
  semesterLabel: string;
  version: number;
  approvedByName?: string;
  approvedAt?: string;
  calc: import('./calendarAnalyzerEngine').DeterministicCalendarResult;
}) {
  const wb = new ExcelJS.Workbook();
  const wsWeek = wb.addWorksheet('Rincian Minggu Efektif');

  wsWeek.mergeCells('A1:J1');
  wsWeek.getCell('A1').value = `RINCIAN MINGGU EFEKTIF & JP — ${params.schoolName.toUpperCase()}`;
  wsWeek.getCell('A1').font = { bold: true, size: 13 };
  wsWeek.getCell('A1').alignment = { horizontal: 'center' };

  wsWeek.mergeCells('A2:J2');
  const approvalNote = params.approvedByName
    ? `Disahkan oleh ${params.approvedByName}${params.approvedAt ? ` (${params.approvedAt.slice(0, 10)})` : ''}`
    : 'BELUM DISAHKAN (Draf Hasil Analisis)';
  wsWeek.getCell('A2').value = `TA ${params.academicYear} · Semester ${params.semesterLabel} · v${params.version} · ${approvalNote}`;
  wsWeek.getCell('A2').font = { italic: true, size: 10 };
  wsWeek.getCell('A2').alignment = { horizontal: 'center' };

  wsWeek.addRow([]);
  const header = wsWeek.addRow([
    'Minggu',
    'Rentang Tanggal',
    'Bulan',
    'Hari Belajar',
    'Hari Libur',
    'Hari Efektif',
    'JP Efektif',
    'Kegiatan Penting',
    'Status Minggu',
    'Catatan',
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

  const statusText: Record<string, string> = {
    effective: 'Efektif',
    partial: 'Efektif Sebagian',
    ineffective: 'Tidak Efektif',
    needs_verification: 'Perlu Verifikasi',
  };

  params.calc.weeks.forEach((w) => {
    const row = wsWeek.addRow([
      w.weekNumber,
      `${w.startDate} s.d. ${w.endDate}`,
      w.monthLabel,
      w.availableSchoolDays,
      w.holidayDays,
      w.effectiveDays,
      w.effectiveJp,
      w.importantEvents.join('; ') || '-',
      statusText[w.status] || w.status,
      w.note,
    ]);
    row.eachCell((cell, col) => {
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
      cell.alignment = {
        horizontal: col === 3 || col === 8 || col === 10 ? 'left' : 'center',
        vertical: 'top',
        wrapText: true,
      };
    });
  });

  const totalRow = wsWeek.addRow([
    'TOTAL',
    `${params.calc.startDate} s.d. ${params.calc.endDate}`,
    `${params.calc.totalCalendarWeeks} mg`,
    params.calc.totalSchoolDays,
    params.calc.totalHolidayDays,
    params.calc.totalEffectiveDays,
    params.calc.totalEffectiveJp,
    `${params.calc.totalLostJp} JP berkurang`,
    `${params.calc.effectiveWeeks} ef / ${params.calc.partialWeeks} parsial`,
    `${params.calc.ineffectiveWeeks} tidak efektif`,
  ]);
  totalRow.eachCell((cell) => {
    cell.font = { bold: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'medium' },
      right: { style: 'thin' },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });

  wsWeek.columns = [
    { width: 8 },
    { width: 24 },
    { width: 20 },
    { width: 12 },
    { width: 11 },
    { width: 12 },
    { width: 12 },
    { width: 32 },
    { width: 17 },
    { width: 32 },
  ];

  const wsMonth = wb.addWorksheet('Rekap Per Bulan');
  const mHeader = wsMonth.addRow([
    'Bulan',
    'Minggu',
    'Minggu Efektif',
    'Minggu Parsial',
    'Tidak Efektif',
    'Hari Efektif',
    'JP Efektif',
    'JP Berkurang',
    'Kegiatan Penting',
  ]);
  mHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  params.calc.months.forEach((m) => {
    wsMonth.addRow([
      m.monthLabel,
      m.weekCount,
      m.effectiveWeeks,
      m.partialWeeks,
      m.ineffectiveWeeks,
      m.effectiveDays,
      m.effectiveJp,
      m.lostJp,
      m.importantEvents.join('; ') || '-',
    ]);
  });
  wsMonth.columns = [
    { width: 20 },
    { width: 10 },
    { width: 14 },
    { width: 14 },
    { width: 13 },
    { width: 12 },
    { width: 12 },
    { width: 13 },
    { width: 42 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  triggerDownloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `analisis_kalender_${safeSlug(params.academicYear)}_${safeSlug(params.semesterLabel)}.xlsx`,
  );
}

export function printCalendarAnalysisWithLetterhead(params: {
  user: UserProfile;
  title: string;
  academicYear: string;
  semesterLabel: string;
  version: number;
  approvedByName?: string;
  approvedAt?: string;
  calc: import('./calendarAnalyzerEngine').DeterministicCalendarResult;
}) {
  const statusLabel: Record<string, string> = {
    effective: 'Efektif',
    partial: 'Efektif Sebagian',
    ineffective: 'Tidak Efektif',
    needs_verification: 'Perlu Verifikasi',
  };
  const statusBg: Record<string, string> = {
    effective: '#dcfce7',
    partial: '#fef3c7',
    ineffective: '#fee2e2',
    needs_verification: '#e0e7ff',
  };

  const approvalBanner = params.approvedByName
    ? `<div style="background:#ecfdf5;border:1px solid #6ee7b7;padding:8px 10px;border-radius:6px;margin-bottom:10px;font-size:9.5pt;">
         <strong>STATUS RESMI: DISAHKAN</strong> · Disahkan oleh <strong>${escapeHtml(params.approvedByName)}</strong>${params.approvedAt ? ` pada ${escapeHtml(formatDateIndo(params.approvedAt.slice(0, 10)))}` : ''} · Versi v${params.version}
       </div>`
    : `<div style="background:#fffbeb;border:1px solid #fcd34d;padding:8px 10px;border-radius:6px;margin-bottom:10px;font-size:9.5pt;">
         <strong>PERINGATAN:</strong> Dokumen ini belum disahkan oleh Admin dan masih berupa hasil analisis.
       </div>`;

  const kpiHtml = `<table style="margin-bottom:12px;">
    <tr>
      <td class="text-center"><strong>Minggu Kalender</strong><br/>${params.calc.totalCalendarWeeks}</td>
      <td class="text-center"><strong>Minggu Efektif</strong><br/>${params.calc.effectiveWeeks}</td>
      <td class="text-center"><strong>Minggu Parsial</strong><br/>${params.calc.partialWeeks}</td>
      <td class="text-center"><strong>Tidak Efektif</strong><br/>${params.calc.ineffectiveWeeks}</td>
      <td class="text-center"><strong>Hari Efektif</strong><br/>${params.calc.totalEffectiveDays}</td>
      <td class="text-center"><strong>Total JP Efektif</strong><br/>${params.calc.totalEffectiveJp} JP</td>
    </tr>
  </table>`;

  const weekRows = params.calc.weeks
    .map(
      (w) => `<tr>
        <td class="text-center">${w.weekNumber}</td>
        <td class="text-center">${escapeHtml(w.startDate)}<br/>s.d. ${escapeHtml(w.endDate)}</td>
        <td>${escapeHtml(w.monthLabel)}</td>
        <td class="text-center">${w.availableSchoolDays}</td>
        <td class="text-center">${w.holidayDays}</td>
        <td class="text-center">${w.effectiveDays}</td>
        <td class="text-center"><strong>${w.effectiveJp}</strong></td>
        <td>${escapeHtml(w.importantEvents.join('; ') || '-')}</td>
        <td class="text-center" style="background:${statusBg[w.status] || '#fff'};font-weight:bold;">${escapeHtml(statusLabel[w.status] || w.status)}</td>
        <td>${escapeHtml(w.note)}</td>
      </tr>`,
    )
    .join('');

  const monthRows = params.calc.months
    .map(
      (m) => `<tr>
        <td>${escapeHtml(m.monthLabel)}</td>
        <td class="text-center">${m.weekCount}</td>
        <td class="text-center">${m.effectiveWeeks}</td>
        <td class="text-center">${m.partialWeeks}</td>
        <td class="text-center">${m.ineffectiveWeeks}</td>
        <td class="text-center">${m.effectiveDays}</td>
        <td class="text-center"><strong>${m.effectiveJp}</strong></td>
        <td class="text-center">${m.lostJp}</td>
        <td>${escapeHtml(m.importantEvents.join('; ') || '-')}</td>
      </tr>`,
    )
    .join('');

  printDocumentWithLetterhead({
    user: params.user,
    title: params.title,
    subtitle: `Tahun Pelajaran ${params.academicYear} · Semester ${params.semesterLabel} · Rentang ${params.calc.startDate} s.d. ${params.calc.endDate}`,
    orientation: 'landscape',
    bodyHtml: `
      ${approvalBanner}
      ${kpiHtml}
      <div class="section-title">A. Rincian Minggu Efektif</div>
      <table>
        <thead>
          <tr>
            <th>Mg</th><th>Rentang Tanggal</th><th>Bulan</th><th>H. Belajar</th>
            <th>Libur</th><th>H. Efektif</th><th>JP Efektif</th><th>Kegiatan Penting</th>
            <th>Status</th><th>Catatan</th>
          </tr>
        </thead>
        <tbody>${weekRows}</tbody>
      </table>
      <div class="section-title page-break">B. Ringkasan Per Bulan</div>
      <table>
        <thead>
          <tr>
            <th>Bulan</th><th>Minggu</th><th>Mg Efektif</th><th>Mg Parsial</th>
            <th>Tdk Efektif</th><th>H. Efektif</th><th>JP Efektif</th><th>JP Kurang</th><th>Kegiatan Penting</th>
          </tr>
        </thead>
        <tbody>${monthRows}</tbody>
      </table>
    `,
  });
}

export { escapeHtml, renderHtmlLines };
