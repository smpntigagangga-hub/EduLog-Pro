import { useMemo, useState } from 'react';
import ExcelJS from 'exceljs';
import {
  FileSpreadsheet,
  Download,
  Search,
  ArrowUpDown,
  Info,
  CheckCircle2,
  AlertTriangle,
  Users,
  Award,
} from 'lucide-react';
import {
  calculateRapotRowSummary,
  sortStudentsAlphabetically,
  type RapotRowSummary,
} from '../utils/calculations';
import type {
  LearningObjective,
  SchoolClass,
  Semester,
  Student,
  StudentGrade,
  UserProfile,
} from '../types/edulog';

interface RapotViewProps {
  user: UserProfile;
  activeClass: SchoolClass | null;
  activeSemester?: Semester;
  students: Student[];
  tps: LearningObjective[];
  grades: StudentGrade[];
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

type SubjectType = 'Wajib' | 'Pilihan' | 'Muatan Lokal';
type DescOrder = 'lowest-first' | 'highest-first';
type ExcelTheme = 'soft' | 'exact' | 'clean';

const PREFS_KEY_PREFIX = 'edulog_rapot_prefs_v1_';

interface RapotPrefs {
  subjectType: SubjectType;
  descOrder: DescOrder;
  excelTheme: ExcelTheme;
}

function loadRapotPrefs(classId?: string): RapotPrefs {
  const defaults: RapotPrefs = {
    subjectType: 'Wajib',
    descOrder: 'lowest-first',
    excelTheme: 'soft',
  };
  if (!classId) return defaults;
  try {
    const raw = localStorage.getItem(`${PREFS_KEY_PREFIX}${classId}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<RapotPrefs>;
    return {
      subjectType:
        parsed.subjectType === 'Pilihan' || parsed.subjectType === 'Muatan Lokal'
          ? parsed.subjectType
          : 'Wajib',
      descOrder: parsed.descOrder === 'highest-first' ? 'highest-first' : 'lowest-first',
      excelTheme:
        parsed.excelTheme === 'exact' || parsed.excelTheme === 'clean'
          ? parsed.excelTheme
          : 'soft',
    };
  } catch {
    return defaults;
  }
}

function saveRapotPrefs(classId: string, prefs: RapotPrefs): void {
  try {
    localStorage.setItem(`${PREFS_KEY_PREFIX}${classId}`, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function RapotView({
  user,
  activeClass,
  activeSemester,
  students,
  tps,
  grades,
  notify,
}: RapotViewProps) {
  const initialPrefs = useMemo(() => loadRapotPrefs(activeClass?.id), [activeClass?.id]);
  const [subjectType, setSubjectType] = useState<SubjectType>(initialPrefs.subjectType);
  const [descOrder, setDescOrder] = useState<DescOrder>(initialPrefs.descOrder);
  const [excelTheme, setExcelTheme] = useState<ExcelTheme>(initialPrefs.excelTheme);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);

  // Sync saved preferences when active class changes
  const [lastClassId, setLastClassId] = useState(activeClass?.id);
  if (activeClass?.id !== lastClassId) {
    const loaded = loadRapotPrefs(activeClass?.id);
    setLastClassId(activeClass?.id);
    setSubjectType(loaded.subjectType);
    setDescOrder(loaded.descOrder);
    setExcelTheme(loaded.excelTheme);
  }

  const updatePrefs = (patch: Partial<RapotPrefs>) => {
    const next: RapotPrefs = {
      subjectType: patch.subjectType ?? subjectType,
      descOrder: patch.descOrder ?? descOrder,
      excelTheme: patch.excelTheme ?? excelTheme,
    };
    if (patch.subjectType) setSubjectType(patch.subjectType);
    if (patch.descOrder) setDescOrder(patch.descOrder);
    if (patch.excelTheme) setExcelTheme(patch.excelTheme);
    if (activeClass?.id) saveRapotPrefs(activeClass.id, next);
  };

  const rows = useMemo<RapotRowSummary[]>(() => {
    if (!activeClass) return [];
    const sorted = sortStudentsAlphabetically(students.filter((s) => s.active !== false));
    const gradeMap = new Map(grades.map((g) => [g.studentId, g]));
    return sorted.map((student) =>
      calculateRapotRowSummary(activeClass, student, tps, gradeMap.get(student.id)),
    );
  }, [activeClass, students, tps, grades]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.student.name.toLowerCase().includes(q) ||
        (r.student.nis || '').toLowerCase().includes(q),
    );
  }, [rows, search]);

  const stats = useMemo(() => {
    const scored = rows.filter((r) => r.rapotScore !== null);
    const complete4 = rows.filter((r) => r.componentCount === 4).length;
    const avg =
      scored.length > 0
        ? Math.round((scored.reduce((s, r) => s + (r.rapotScore ?? 0), 0) / scored.length) * 10) / 10
        : null;
    const tuntas = scored.filter((r) => r.isComplete).length;
    return { total: rows.length, complete4, avg, tuntas };
  }, [rows]);

  const handleExportExcel = async () => {
    if (!activeClass) return;
    if (rows.length === 0) {
      notify('warning', 'Belum ada data siswa di kelas ini untuk diunduh.');
      return;
    }

    setExporting(true);
    try {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = user.fullName || 'EduLog Pro';
      workbook.created = new Date();

      const sheet = workbook.addWorksheet('Nilai Rapot', {
        views: [{ state: 'frozen', ySplit: 1 }],
      });

      const theme =
        excelTheme === 'exact'
          ? {
              headerFill: 'FF385723',
              headerText: 'FFFFFFFF',
              infoFill: 'FFA9D08E',
              scoreFill: 'FFFF00FF',
              descFill: 'FFFF00FF',
              textDark: 'FF000000',
              borderColor: 'FF000000',
            }
          : excelTheme === 'clean'
            ? {
                headerFill: 'FF1E293B',
                headerText: 'FFFFFFFF',
                infoFill: 'FFFFFFFF',
                scoreFill: 'FFF8FAFC',
                descFill: 'FFFFFFFF',
                textDark: 'FF0F172A',
                borderColor: 'FF475569',
              }
            : {
                headerFill: 'FF385723',
                headerText: 'FFFFFFFF',
                infoFill: 'FFC5E0B4',
                scoreFill: 'FFFCE7F3',
                descFill: 'FFFDF2F8',
                textDark: 'FF1E293B',
                borderColor: 'FF334155',
              };

      const thinBorder: Partial<ExcelJS.Borders> = {
        top: { style: 'thin', color: { argb: theme.borderColor } },
        left: { style: 'thin', color: { argb: theme.borderColor } },
        bottom: { style: 'thin', color: { argb: theme.borderColor } },
        right: { style: 'thin', color: { argb: theme.borderColor } },
      };

      sheet.columns = [
        { key: 'nisn', width: 15 },
        { key: 'name', width: 32 },
        { key: 'gender', width: 8 },
        { key: 'subjectType', width: 16 },
        { key: 'finalScore', width: 14 },
        { key: 'competency', width: 62 },
      ];

      // Header row (matches uploaded image layout)
      const headerRow = sheet.addRow([
        'NISN',
        'NAMA SISWA',
        'L/P',
        'JENIS MAPEL',
        'NILAI AKHIR',
        'CAPAIAN KOMPETENSI',
      ]);
      headerRow.height = 28;
      headerRow.eachCell((cell) => {
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: theme.headerText } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: theme.headerFill } };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.border = thinBorder;
      });

      const estimateRowHeight = (text: string) => {
        const lines = Math.max(2, Math.ceil((text || '').length / 58));
        return Math.min(110, lines * 16 + 8);
      };

      let rowIdx = 2;
      for (const r of rows) {
        const firstText =
          descOrder === 'lowest-first' ? r.lowestDescription : r.highestDescription;
        const secondText =
          descOrder === 'lowest-first' ? r.highestDescription : r.lowestDescription;

        const topRow = sheet.getRow(rowIdx);
        const bottomRow = sheet.getRow(rowIdx + 1);

        // Preserve leading zeros on NISN by storing explicitly as string with '@' text format
        topRow.getCell(1).value = String(r.student.nis ?? '');
        topRow.getCell(1).numFmt = '@';
        topRow.getCell(2).value = r.student.name;
        topRow.getCell(3).value = r.student.gender;
        topRow.getCell(4).value = subjectType;
        topRow.getCell(5).value = r.rapotScore !== null ? r.rapotScore : '';
        topRow.getCell(6).value = firstText;
        bottomRow.getCell(6).value = secondText;

        // Merge first 5 columns vertically across 2 rows per student
        for (let col = 1; col <= 5; col++) {
          sheet.mergeCells(rowIdx, col, rowIdx + 1, col);
        }

        // Style merged student info columns (A-D)
        const infoAlign: Array<'center' | 'left'> = ['center', 'left', 'center', 'center'];
        for (let col = 1; col <= 4; col++) {
          const cellTop = topRow.getCell(col);
          const cellBot = bottomRow.getCell(col);
          cellTop.font = { name: 'Calibri', size: 11, color: { argb: theme.textDark } };
          cellTop.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: theme.infoFill } };
          cellTop.alignment = { vertical: 'middle', horizontal: infoAlign[col - 1], wrapText: true };
          cellTop.border = thinBorder;
          cellBot.border = thinBorder;
        }

        // Style merged NILAI AKHIR column (E)
        const scoreCell = topRow.getCell(5);
        const scoreBot = bottomRow.getCell(5);
        scoreCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: theme.textDark } };
        scoreCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: theme.scoreFill } };
        scoreCell.alignment = { vertical: 'middle', horizontal: 'center' };
        scoreCell.numFmt = '0';
        scoreCell.border = thinBorder;
        scoreBot.border = thinBorder;

        // Style both CAPAIAN KOMPETENSI rows (F)
        for (const descCell of [topRow.getCell(6), bottomRow.getCell(6)]) {
          descCell.font = { name: 'Calibri', size: 10.5, color: { argb: theme.textDark } };
          descCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: theme.descFill } };
          descCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
          descCell.border = thinBorder;
        }

        topRow.height = estimateRowHeight(firstText);
        bottomRow.height = estimateRowHeight(secondText);

        rowIdx += 2;
      }

      // Page setup for clean Excel printing (landscape F4-ish)
      sheet.pageSetup = {
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      };

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const safeName = (str: string) =>
        str.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_|_$/g, '');
      const filename = `Nilai_Rapot_${safeName(activeClass.name)}_${safeName(activeClass.subject)}.xlsx`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      notify('success', `Berkas Excel "${filename}" berhasil diunduh.`);
    } catch (err) {
      console.error('Excel export error:', err);
      notify('error', 'Gagal membuat berkas Excel. Silakan coba lagi.');
    } finally {
      setExporting(false);
    }
  };

  if (!activeClass) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2">
        <FileSpreadsheet className="w-10 h-10 text-slate-400 mx-auto" />
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Belum Ada Kelas Dipilih
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Buat atau pilih kelas terlebih dahulu pada menu Kelas &amp; Siswa untuk melihat rekap Nilai Rapot.
        </p>
      </div>
    );
  }

  const firstLabel = descOrder === 'lowest-first' ? 'TP Terendah' : 'TP Tertinggi';
  const secondLabel = descOrder === 'lowest-first' ? 'TP Tertinggi' : 'TP Terendah';

  const previewStyles =
    excelTheme === 'exact'
      ? {
          header: 'bg-[#385723] text-white border-black',
          info: 'bg-[#A9D08E] text-black border-black',
          score: 'bg-[#FF00FF] text-black border-black',
          desc: 'bg-[#FF00FF] text-black border-black',
          border: 'border-black',
        }
      : excelTheme === 'clean'
        ? {
            header: 'bg-slate-800 text-white border-slate-600',
            info: 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-700',
            score: 'bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-white border-slate-300 dark:border-slate-700',
            desc: 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700',
            border: 'border-slate-300 dark:border-slate-700',
          }
        : {
            header: 'bg-[#385723] text-white border-[#274018]',
            info: 'bg-[#C5E0B4] dark:bg-emerald-950/60 text-slate-900 dark:text-emerald-50 border-slate-400/70 dark:border-emerald-800',
            score: 'bg-fuchsia-100 dark:bg-fuchsia-950/60 text-fuchsia-950 dark:text-fuchsia-100 border-slate-400/70 dark:border-fuchsia-800',
            desc: 'bg-fuchsia-50 dark:bg-fuchsia-950/35 text-slate-900 dark:text-slate-100 border-slate-400/70 dark:border-fuchsia-800/70',
            border: 'border-slate-400/70 dark:border-slate-700',
          };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-lime-600 via-emerald-600 to-teal-600 p-5 sm:p-6 text-white shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-lime-100">
            <FileSpreadsheet className="w-4 h-4" />
            <span>Format Siap Unduh Excel (.xlsx)</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight">
            Nilai Rapot · {activeClass.name}
          </h2>
          <p className="text-xs sm:text-sm text-emerald-50/90 max-w-2xl">
            {activeClass.subject} · Semester {activeSemester || activeClass.semester} {activeClass.academicYear} · Rumus Nilai Akhir:{' '}
            <strong>(Rata-rata TP + Rata-rata UH + STS + SAS) ÷ 4</strong>
          </p>
        </div>

        <button
          type="button"
          disabled={exporting || rows.length === 0}
          onClick={handleExportExcel}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white text-emerald-800 hover:bg-lime-50 disabled:opacity-60 text-sm font-bold shadow-sm transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          {exporting ? 'Menyiapkan Excel...' : 'Unduh Format Excel (.xlsx)'}
        </button>
      </div>

      {/* Compact Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-white dark:bg-slate-900 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Siswa</div>
            <div className="font-display text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              {stats.total}
            </div>
          </div>
        </div>
        <div className="rounded-2xl border border-indigo-200/80 dark:border-indigo-800/60 bg-white dark:bg-slate-900 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Rata-rata Kelas</div>
            <div className="font-display text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              {stats.avg !== null ? stats.avg : '-'}
            </div>
          </div>
        </div>
        <div className="rounded-2xl border border-teal-200/80 dark:border-teal-800/60 bg-white dark:bg-slate-900 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-100 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Komponen Lengkap (4/4)</div>
            <div className="font-display text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              {stats.complete4}/{stats.total}
            </div>
          </div>
        </div>
        <div className="rounded-2xl border border-amber-200/80 dark:border-amber-800/60 bg-white dark:bg-slate-900 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Tuntas (KKTP {activeClass.kktp})
            </div>
            <div className="font-display text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              {stats.tuntas}/{stats.total}
            </div>
          </div>
        </div>
      </div>

      {/* Controls Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama atau NISN..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <select
              value={subjectType}
              aria-label="Jenis Mata Pelajaran"
              onChange={(e) => updatePrefs({ subjectType: e.target.value as SubjectType })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="Wajib">Jenis Mapel: Wajib</option>
              <option value="Pilihan">Jenis Mapel: Pilihan</option>
              <option value="Muatan Lokal">Jenis Mapel: Muatan Lokal</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() =>
              updatePrefs({
                descOrder: descOrder === 'lowest-first' ? 'highest-first' : 'lowest-first',
              })
            }
            className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <ArrowUpDown className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">
              {descOrder === 'lowest-first' ? 'Terendah di Atas' : 'Tertinggi di Atas'}
            </span>
          </button>

          <div>
            <select
              value={excelTheme}
              aria-label="Tema warna tabel dan Excel"
              onChange={(e) => updatePrefs({ excelTheme: e.target.value as ExcelTheme })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="soft">Warna: Hijau &amp; Magenta Lembut</option>
              <option value="exact">Warna: Sesuai Gambar Template</option>
              <option value="clean">Warna: Putih Bersih (Cetak)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="inline-flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Baris atas capaian kompetensi: <strong>{firstLabel}</strong> · Baris bawah:{' '}
              <strong>{secondLabel}</strong>. Jika ada beberapa TP bernilai sama (terendah atau tertinggi), deskripsinya digabung otomatis.
            </span>
          </div>
          <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={showBreakdown}
              onChange={(e) => setShowBreakdown(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Lihat rincian TP · UH · STS · SAS</span>
          </label>
        </div>
      </div>

      {/* Report Table (exact 2-row merged structure matching uploaded screenshot) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        {filteredRows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {rows.length === 0
              ? 'Belum ada siswa aktif di kelas ini. Tambahkan siswa di menu Kelas & Siswa.'
              : 'Tidak ada siswa yang sesuai pencarian.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs sm:text-sm min-w-[760px]">
              <thead>
                <tr>
                  <th className={`border px-3 py-3 text-center font-bold uppercase tracking-wide whitespace-nowrap ${previewStyles.header}`}>
                    NISN
                  </th>
                  <th className={`border px-3.5 py-3 text-center font-bold uppercase tracking-wide min-w-[190px] ${previewStyles.header}`}>
                    NAMA SISWA
                  </th>
                  <th className={`border px-2.5 py-3 text-center font-bold uppercase tracking-wide whitespace-nowrap ${previewStyles.header}`}>
                    L/P
                  </th>
                  <th className={`border px-3 py-3 text-center font-bold uppercase tracking-wide whitespace-nowrap ${previewStyles.header}`}>
                    JENIS MAPEL
                  </th>
                  <th className={`border px-3 py-3 text-center font-bold uppercase tracking-wide whitespace-nowrap ${previewStyles.header}`}>
                    NILAI AKHIR
                  </th>
                  <th className={`border px-3.5 py-3 text-center font-bold uppercase tracking-wide min-w-[340px] ${previewStyles.header}`}>
                    CAPAIAN KOMPETENSI
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => {
                  const firstDesc =
                    descOrder === 'lowest-first'
                      ? row.lowestDescription
                      : row.highestDescription;
                  const secondDesc =
                    descOrder === 'lowest-first'
                      ? row.highestDescription
                      : row.lowestDescription;
                  const firstCodes =
                    descOrder === 'lowest-first'
                      ? row.lowestTps.map((t) => t.code)
                      : row.highestTps.map((t) => t.code);
                  const secondCodes =
                    descOrder === 'lowest-first'
                      ? row.highestTps.map((t) => t.code)
                      : row.lowestTps.map((t) => t.code);

                  return (
                    <StudentRapotRows
                      key={row.student.id}
                      row={row}
                      subjectType={subjectType}
                      firstDesc={firstDesc}
                      secondDesc={secondDesc}
                      firstCodes={firstCodes}
                      secondCodes={secondCodes}
                      firstTag={firstLabel}
                      secondTag={secondLabel}
                      showBreakdown={showBreakdown}
                      styles={previewStyles}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

interface StudentRapotRowsProps {
  row: RapotRowSummary;
  subjectType: SubjectType;
  firstDesc: string;
  secondDesc: string;
  firstCodes: string[];
  secondCodes: string[];
  firstTag: string;
  secondTag: string;
  showBreakdown: boolean;
  styles: {
    info: string;
    score: string;
    desc: string;
    border: string;
  };
}

function StudentRapotRows({
  row,
  subjectType,
  firstDesc,
  secondDesc,
  firstCodes,
  secondCodes,
  firstTag,
  secondTag,
  showBreakdown,
  styles,
}: StudentRapotRowsProps) {
  return (
    <>
      <tr>
        <td
          rowSpan={2}
          className={`border px-3 py-2.5 text-center font-mono text-xs tabular-nums align-middle whitespace-nowrap ${styles.info}`}
        >
          {row.student.nis || '-'}
        </td>
        <td
          rowSpan={2}
          className={`border px-3.5 py-2.5 font-medium align-middle ${styles.info}`}
        >
          {row.student.name}
        </td>
        <td
          rowSpan={2}
          className={`border px-2.5 py-2.5 text-center font-semibold align-middle ${styles.info}`}
        >
          {row.student.gender}
        </td>
        <td
          rowSpan={2}
          className={`border px-3 py-2.5 text-center font-medium align-middle whitespace-nowrap ${styles.info}`}
        >
          {subjectType}
        </td>
        <td
          rowSpan={2}
          className={`border px-3 py-2.5 text-center align-middle ${styles.score}`}
        >
          <div className="font-display text-base font-extrabold tabular-nums">
            {row.rapotScore !== null ? row.rapotScore : '-'}
          </div>
          {showBreakdown && (
            <div className="mt-1 text-[10px] leading-tight opacity-85 space-y-0.5 tabular-nums whitespace-nowrap">
              <div>TP: {row.tpAvg !== null ? row.tpAvg : '-'}</div>
              <div>UH: {row.uhAvg !== null ? row.uhAvg : '-'}</div>
              <div>STS: {row.stsScore !== null ? row.stsScore : '-'}</div>
              <div>SAS: {row.sasScore !== null ? row.sasScore : '-'}</div>
              {row.componentCount > 0 && row.componentCount < 4 && (
                <div className="font-bold text-amber-700 dark:text-amber-300">
                  ({row.componentCount}/4 terisi)
                </div>
              )}
            </div>
          )}
        </td>
        <td className={`border px-3.5 py-2 leading-relaxed align-middle ${styles.desc}`}>
          <div>{firstDesc}</div>
          {showBreakdown && firstCodes.length > 0 && (
            <div className="mt-1 text-[10px] font-semibold opacity-75">
              {firstTag}: {firstCodes.join(', ')}
            </div>
          )}
        </td>
      </tr>
      <tr>
        <td className={`border px-3.5 py-2 leading-relaxed align-middle ${styles.desc}`}>
          <div>{secondDesc}</div>
          {showBreakdown && secondCodes.length > 0 && (
            <div className="mt-1 text-[10px] font-semibold opacity-75">
              {secondTag}: {secondCodes.join(', ')}
            </div>
          )}
        </td>
      </tr>
    </>
  );
}
