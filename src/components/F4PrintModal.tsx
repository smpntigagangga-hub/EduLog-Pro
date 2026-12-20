import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, FileDown } from 'lucide-react';
import {
  calculateAttendanceSummary,
  calculateStudentGradeSummary,
  sortStudentsAlphabetically,
} from '../utils/calculations';
import {
  DEFAULT_LETTERHEAD,
  formatDateIndo,
  getTodayYmd,
  type AttendanceSheet,
  type BkCase,
  type LearningObjective,
  type LetterheadConfig,
  type PrintDocType,
  type PrintOptions,
  type SchoolClass,
  type Student,
  type StudentGrade,
  type TeachingJournal,
  type UserProfile,
} from '../types/edulog';
import type { BkAttendanceRow } from './BkView';

interface F4PrintModalProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  activeClass: SchoolClass | null;
  students: Student[];
  tps: LearningObjective[];
  attendanceSheets: AttendanceSheet[];
  grades: StudentGrade[];
  journals: TeachingJournal[];
  initialDocType?: PrintDocType;
  bkRows?: BkAttendanceRow[];
  bkCases?: BkCase[];
  bkClassFilterLabel?: string;
  bkRangeLabel?: string;
  onPrinted: (docType: PrintDocType) => void;
}

const MM_TO_PX = 2.6; // scaled preview factor

export function F4PrintModal({
  open,
  onClose,
  user,
  activeClass,
  students,
  tps,
  attendanceSheets,
  grades,
  journals,
  initialDocType = 'grades',
  bkRows = [],
  bkCases = [],
  bkClassFilterLabel = 'Seluruh Kelas',
  bkRangeLabel = '-',
  onPrinted,
}: F4PrintModalProps) {
  const [opts, setOpts] = useState<PrintOptions>({
    docType: initialDocType,
    orientation: initialDocType === 'grades' ? 'landscape' : 'portrait',
    marginTop: 15,
    marginBottom: 15,
    marginLeft: 18,
    marginRight: 15,
    scale: 100,
    autoFit: true,
    showLetterhead: true,
    showSignatures: true,
    showPageNumbers: true,
    headerColor: '#312E81',
  });

  useEffect(() => {
    if (open) {
      setOpts((prev) => ({
        ...prev,
        docType: initialDocType,
        orientation:
          initialDocType === 'grades' || initialDocType === 'combined'
            ? 'landscape'
            : initialDocType === 'bk_attendance'
              ? 'portrait'
              : prev.orientation,
      }));
    }
  }, [open, initialDocType]);

  // Inject dynamic @page rule for exact F4 size (215mm x 330mm) & orientation
  useEffect(() => {
    if (!open) return;
    const styleId = 'edulog-dynamic-f4-page';
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    const pageSize = opts.orientation === 'landscape' ? '330mm 215mm' : '215mm 330mm';
    el.textContent = `@media print { @page { size: ${pageSize}; margin: ${opts.marginTop}mm ${opts.marginRight}mm ${opts.marginBottom}mm ${opts.marginLeft}mm; } }`;
    return () => {
      el?.remove();
    };
  }, [open, opts.orientation, opts.marginTop, opts.marginBottom, opts.marginLeft, opts.marginRight]);

  const letterhead: LetterheadConfig = useMemo(
    () => ({
      ...DEFAULT_LETTERHEAD,
      schoolName: user.schoolName.toUpperCase(),
      teacherName: user.fullName,
      teacherNip: user.nip || '-',
      ...user.letterhead,
    }),
    [user],
  );

  const sortedStudents = useMemo(
    () => sortStudentsAlphabetically(students),
    [students],
  );
  const gradeMap = useMemo(() => new Map(grades.map((g) => [g.studentId, g])), [grades]);
  const sortedSheets = useMemo(
    () => [...attendanceSheets].sort((a, b) => a.date.localeCompare(b.date)),
    [attendanceSheets],
  );
  const sortedJournals = useMemo(
    () => [...journals].sort((a, b) => a.date.localeCompare(b.date)),
    [journals],
  );
  const tpMap = useMemo(() => new Map(tps.map((t) => [t.id, t])), [tps]);

  const isBkDoc = opts.docType === 'bk_attendance' || opts.docType === 'bk_cases';
  if (!open || (!activeClass && !isBkDoc)) return null;

  const paperWidthMm = opts.orientation === 'landscape' ? 330 : 215;
  const paperHeightMm = opts.orientation === 'landscape' ? 215 : 330;
  const contentScale = opts.autoFit ? (opts.orientation === 'landscape' ? 0.94 : 0.9) : opts.scale / 100;

  const handlePrint = () => {
    onPrinted(opts.docType);
    window.setTimeout(() => window.print(), 80);
  };

  const renderLetterhead = () =>
    opts.showLetterhead && (
      <div className="flex items-center gap-3 pb-2.5 mb-3 border-b-2 border-slate-900">
        {letterhead.logoDataUrl ? (
          <img
            src={letterhead.logoDataUrl}
            alt="Logo Sekolah"
            className="w-12 h-12 object-contain shrink-0"
          />
        ) : (
          <div className="w-11 h-11 rounded border border-slate-400 flex items-center justify-center text-[8px] font-bold text-slate-500 shrink-0">
            LOGO
          </div>
        )}
        <div className="flex-1 text-center leading-tight text-slate-900">
          <div className="text-[10px] font-semibold uppercase tracking-wide">
            {letterhead.agencyName}
          </div>
          <div className="text-sm font-extrabold uppercase mt-0.5">{letterhead.schoolName}</div>
          <div className="text-[9px] text-slate-700 mt-0.5">{letterhead.address}</div>
          <div className="text-[9px] text-slate-700">
            Telp. {letterhead.phone} · Email: {letterhead.email}
          </div>
        </div>
      </div>
    );

  const renderSignatures = () =>
    opts.showSignatures && (
      <div className="mt-6 pt-2 grid grid-cols-2 gap-8 text-[10px] text-slate-900 break-inside-avoid">
        <div className="text-center">
          <div>Mengetahui,</div>
          <div>Kepala Sekolah</div>
          <div className="h-12" />
          <div className="font-bold underline">{letterhead.headmasterName}</div>
          <div className="font-mono text-[9px]">NIP. {letterhead.headmasterNip || '-'}</div>
        </div>
        <div className="text-center">
          <div>
            {letterhead.city}, {formatDateIndo(getTodayYmd())}
          </div>
          <div>{isBkDoc ? 'Guru Bimbingan Konseling' : 'Guru Mata Pelajaran'}</div>
          <div className="h-12" />
          <div className="font-bold underline">{letterhead.teacherName}</div>
          <div className="font-mono text-[9px]">NIP. {letterhead.teacherNip || '-'}</div>
        </div>
      </div>
    );

  const renderDocMeta = (title: string) =>
    isBkDoc ? (
      <div className="mb-3 text-slate-900">
        <div className="text-center font-bold text-xs uppercase tracking-wide mb-2">{title}</div>
        <div className="grid grid-cols-2 gap-x-8 gap-y-0.5 text-[9.5px]">
          <div>
            <span className="inline-block w-28">Cakupan Kelas</span>: <strong>{bkClassFilterLabel}</strong>
          </div>
          <div>
            <span className="inline-block w-28">Periode Rekap</span>: {bkRangeLabel}
          </div>
          <div>
            <span className="inline-block w-28">Unit Layanan</span>: Bimbingan &amp; Konseling (BK)
          </div>
          <div>
            <span className="inline-block w-28">Tanggal Cetak</span>: {formatDateIndo(getTodayYmd())}
          </div>
        </div>
      </div>
    ) : (
      activeClass && (
        <div className="mb-3 text-slate-900">
          <div className="text-center font-bold text-xs uppercase tracking-wide mb-2">{title}</div>
          <div className="grid grid-cols-2 gap-x-8 gap-y-0.5 text-[9.5px]">
            <div>
              <span className="inline-block w-28">Kelas / Jenjang</span>: <strong>{activeClass.name}</strong> ({activeClass.educationLevel})
            </div>
            <div>
              <span className="inline-block w-28">Tahun Ajaran</span>: {activeClass.academicYear}
            </div>
            <div>
              <span className="inline-block w-28">Mata Pelajaran</span>: {activeClass.subject}
            </div>
            <div>
              <span className="inline-block w-28">Semester / KKTP</span>: {activeClass.semester} / {activeClass.kktp}
            </div>
          </div>
        </div>
      )
    );

  const renderAttendanceSection = () => (
    <div>
      {renderDocMeta('Rekapitulasi Kehadiran Siswa')}
      <table className="w-full border-collapse text-[9px] text-slate-900">
        <thead>
          <tr style={{ backgroundColor: opts.headerColor, color: '#ffffff' }}>
            <th className="border border-slate-400 px-1.5 py-1.5 w-7">No</th>
            <th className="border border-slate-400 px-2 py-1.5 text-left w-24">NIS</th>
            <th className="border border-slate-400 px-2 py-1.5 text-left">Nama Siswa</th>
            <th className="border border-slate-400 px-1 py-1.5 w-8">L/P</th>
            {sortedSheets.slice(-10).map((sh) => (
              <th key={sh.id} className="border border-slate-400 px-1 py-1 text-[8px] font-mono">
                {sh.date.slice(5)}
              </th>
            ))}
            <th className="border border-slate-400 px-1 py-1 w-7">H</th>
            <th className="border border-slate-400 px-1 py-1 w-7">S</th>
            <th className="border border-slate-400 px-1 py-1 w-7">I</th>
            <th className="border border-slate-400 px-1 py-1 w-7">A</th>
            <th className="border border-slate-400 px-1.5 py-1 w-12">%</th>
          </tr>
        </thead>
        <tbody>
          {sortedStudents.map((s, idx) => {
            const sum = calculateAttendanceSummary(s.id, sortedSheets);
            return (
              <tr key={s.id}>
                <td className="border border-slate-300 px-1 py-1 text-center font-mono">{idx + 1}</td>
                <td className="border border-slate-300 px-1.5 py-1 font-mono">{s.nis}</td>
                <td className="border border-slate-300 px-1.5 py-1 font-medium">{s.name}</td>
                <td className="border border-slate-300 px-1 py-1 text-center">{s.gender}</td>
                {sortedSheets.slice(-10).map((sh) => (
                  <td key={sh.id} className="border border-slate-300 px-1 py-1 text-center font-mono">
                    {sh.records[s.id] || '-'}
                  </td>
                ))}
                <td className="border border-slate-300 px-1 py-1 text-center font-mono">{sum.H}</td>
                <td className="border border-slate-300 px-1 py-1 text-center font-mono">{sum.S}</td>
                <td className="border border-slate-300 px-1 py-1 text-center font-mono">{sum.I}</td>
                <td className="border border-slate-300 px-1 py-1 text-center font-mono">{sum.A}</td>
                <td className="border border-slate-300 px-1.5 py-1 text-right font-mono font-bold">
                  {sum.percentage}%
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const renderGradesSection = () => {
    if (!activeClass) return null;
    return (
      <div>
      {renderDocMeta('Daftar Nilai Formatif, Sumatif (UH, STS, SAS) & Capaian Kompetensi')}
      <table className="w-full border-collapse text-[8.5px] text-slate-900">
        <thead>
          <tr style={{ backgroundColor: opts.headerColor, color: '#ffffff' }}>
            <th className="border border-slate-400 px-1 py-1.5 w-6">No</th>
            <th className="border border-slate-400 px-1.5 py-1.5 text-left w-20">NIS</th>
            <th className="border border-slate-400 px-1.5 py-1.5 text-left min-w-[110px]">Nama Siswa</th>
            <th className="border border-slate-400 px-1 py-1 text-center w-10">Rata F</th>
            <th className="border border-slate-400 px-1 py-1 text-center w-10">UH</th>
            <th className="border border-slate-400 px-1 py-1 text-center w-9">STS</th>
            <th className="border border-slate-400 px-1 py-1 text-center w-9">SAS</th>
            <th className="border border-slate-400 px-1 py-1 text-center w-10">Rata S</th>
            <th className="border border-slate-400 px-1 py-1 text-center w-9">NA</th>
            <th className="border border-slate-400 px-1 py-1 text-center w-8">Pred</th>
            <th className="border border-slate-400 px-1.5 py-1.5 text-left">Deskripsi Capaian Kompetensi</th>
          </tr>
        </thead>
        <tbody>
          {sortedStudents.map((stu, idx) => {
            const g = gradeMap.get(stu.id);
            const sum = calculateStudentGradeSummary(activeClass, stu, tps, g);
            return (
              <tr key={stu.id}>
                <td className="border border-slate-300 px-1 py-1 text-center font-mono">{idx + 1}</td>
                <td className="border border-slate-300 px-1.5 py-1 font-mono">{stu.nis}</td>
                <td className="border border-slate-300 px-1.5 py-1 font-medium">{stu.name}</td>
                <td className="border border-slate-300 px-1 py-1 text-center font-mono">
                  {sum.formativeOverall ?? '-'}
                </td>
                <td className="border border-slate-300 px-1 py-1 text-center font-mono">
                  {sum.uhAvg ?? '-'}
                </td>
                <td className="border border-slate-300 px-1 py-1 text-center font-mono">
                  {sum.stsScore ?? '-'}
                </td>
                <td className="border border-slate-300 px-1 py-1 text-center font-mono">
                  {sum.sasScore ?? '-'}
                </td>
                <td className="border border-slate-300 px-1 py-1 text-center font-mono">
                  {sum.summativeOverall ?? '-'}
                </td>
                <td className="border border-slate-300 px-1 py-1 text-center font-mono font-bold">
                  {sum.finalScore ?? '-'}
                </td>
                <td className="border border-slate-300 px-1 py-1 text-center font-bold">{sum.predicate}</td>
                <td className="border border-slate-300 px-1.5 py-1 leading-snug">
                  {sum.competencyDescription}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    );
  };

  const renderJournalsSection = () => (
    <div>
      {renderDocMeta('Lembar Jurnal Mengajar & Refleksi Guru')}
      <table className="w-full border-collapse text-[8.5px] text-slate-900">
        <thead>
          <tr style={{ backgroundColor: opts.headerColor, color: '#ffffff' }}>
            <th className="border border-slate-400 px-1.5 py-1.5 w-6">No</th>
            <th className="border border-slate-400 px-1.5 py-1.5 w-20 text-left">Tanggal / JP</th>
            <th className="border border-slate-400 px-1.5 py-1.5 text-left w-36">Topik / TP</th>
            <th className="border border-slate-400 px-1.5 py-1.5 text-left">Pelaksanaan & Kendala</th>
            <th className="border border-slate-400 px-1.5 py-1.5 text-left">Refleksi & Tindak Lanjut</th>
            <th className="border border-slate-400 px-1.5 py-1.5 w-16 text-center">Status</th>
          </tr>
        </thead>
        <tbody>
          {sortedJournals.map((j, idx) => (
            <tr key={j.id}>
              <td className="border border-slate-300 px-1 py-1.5 text-center font-mono align-top">{idx + 1}</td>
              <td className="border border-slate-300 px-1.5 py-1.5 align-top font-mono">
                <div>{j.date}</div>
                <div className="text-[8px] text-slate-600">{j.period || '-'}</div>
              </td>
              <td className="border border-slate-300 px-1.5 py-1.5 align-top">
                <div className="font-bold">{j.topic}</div>
                <div className="text-[8px] text-slate-600 mt-0.5">
                  {j.tpIds.map((id) => tpMap.get(id)?.code).filter(Boolean).join(', ')}
                </div>
              </td>
              <td className="border border-slate-300 px-1.5 py-1.5 align-top leading-snug">
                <div>{j.summary || '-'}</div>
                {j.obstacles && <div className="mt-0.5 text-slate-700">Kendala: {j.obstacles}</div>}
              </td>
              <td className="border border-slate-300 px-1.5 py-1.5 align-top leading-snug">
                {j.reflectionGood && <div>Baik: {j.reflectionGood}</div>}
                {j.followUp && <div className="mt-0.5">Tindak lanjut: {j.followUp}</div>}
              </td>
              <td className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold align-top">
                {j.status}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const renderBkAttendanceSection = () => (
    <div>
      {renderDocMeta('Rekapitulasi Kehadiran Siswa (Bimbingan & Konseling)')}
      <table className="w-full border-collapse text-[8.8px] text-slate-900">
        <thead>
          <tr style={{ backgroundColor: opts.headerColor, color: '#ffffff' }}>
            <th className="border border-slate-400 px-1 py-1.5 w-6">No</th>
            <th className="border border-slate-400 px-1.5 py-1.5 w-14 text-center">Kelas</th>
            <th className="border border-slate-400 px-1.5 py-1.5 w-20 text-left">NIS</th>
            <th className="border border-slate-400 px-1.5 py-1.5 text-left">Nama Siswa</th>
            <th className="border border-slate-400 px-1 py-1.5 w-7">L/P</th>
            <th className="border border-slate-400 px-1 py-1 w-7">H</th>
            <th className="border border-slate-400 px-1 py-1 w-7">S</th>
            <th className="border border-slate-400 px-1 py-1 w-7">I</th>
            <th className="border border-slate-400 px-1 py-1 w-7">A</th>
            <th className="border border-slate-400 px-1.5 py-1 w-11">%</th>
            <th className="border border-slate-400 px-1.5 py-1.5 text-left w-36">Catatan Ketidakhadiran</th>
          </tr>
        </thead>
        <tbody>
          {bkRows.map((r, idx) => (
            <tr key={r.key}>
              <td className="border border-slate-300 px-1 py-1 text-center font-mono">{idx + 1}</td>
              <td className="border border-slate-300 px-1.5 py-1 text-center font-semibold">{r.className}</td>
              <td className="border border-slate-300 px-1.5 py-1 font-mono">{r.nis}</td>
              <td className="border border-slate-300 px-1.5 py-1 font-medium">{r.name}</td>
              <td className="border border-slate-300 px-1 py-1 text-center">{r.gender}</td>
              <td className="border border-slate-300 px-1 py-1 text-center font-mono">{r.H}</td>
              <td className="border border-slate-300 px-1 py-1 text-center font-mono">{r.S}</td>
              <td className="border border-slate-300 px-1 py-1 text-center font-mono">{r.I}</td>
              <td className="border border-slate-300 px-1 py-1 text-center font-mono font-bold">{r.A}</td>
              <td className="border border-slate-300 px-1.5 py-1 text-right font-mono font-bold">
                {r.totalDays === 0 ? '-' : `${r.percentage}%`}
              </td>
              <td className="border border-slate-300 px-1.5 py-1 text-[8px] leading-snug">
                {r.lastNote || '-'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const renderBkCasesSection = () => (
    <div>
      {renderDocMeta('Laporan Catatan Konseling & Tindak Lanjut BK')}
      <table className="w-full border-collapse text-[8.5px] text-slate-900">
        <thead>
          <tr style={{ backgroundColor: opts.headerColor, color: '#ffffff' }}>
            <th className="border border-slate-400 px-1 py-1.5 w-6">No</th>
            <th className="border border-slate-400 px-1.5 py-1.5 w-20 text-left">Tanggal</th>
            <th className="border border-slate-400 px-1.5 py-1.5 w-32 text-left">Siswa / Kelas</th>
            <th className="border border-slate-400 px-1.5 py-1.5 w-20 text-left">Kategori</th>
            <th className="border border-slate-400 px-1.5 py-1.5 text-left">Uraian Permasalahan</th>
            <th className="border border-slate-400 px-1.5 py-1.5 text-left">Tindak Lanjut</th>
            <th className="border border-slate-400 px-1.5 py-1.5 w-20 text-center">Status</th>
          </tr>
        </thead>
        <tbody>
          {bkCases.map((item, idx) => (
            <tr key={item.id}>
              <td className="border border-slate-300 px-1 py-1.5 text-center font-mono align-top">{idx + 1}</td>
              <td className="border border-slate-300 px-1.5 py-1.5 font-mono align-top">{item.date}</td>
              <td className="border border-slate-300 px-1.5 py-1.5 align-top">
                <div className="font-bold">{item.studentName}</div>
                <div className="text-[8px] text-slate-600">
                  {item.className} · {item.studentNis}
                </div>
              </td>
              <td className="border border-slate-300 px-1.5 py-1.5 align-top">{item.category}</td>
              <td className="border border-slate-300 px-1.5 py-1.5 align-top leading-snug">{item.notes}</td>
              <td className="border border-slate-300 px-1.5 py-1.5 align-top leading-snug">{item.followUpAction}</td>
              <td className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold align-top">
                {item.status}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const renderDocumentBody = () => {
    if (opts.docType === 'bk_attendance') {
      return (
        <>
          {renderLetterhead()}
          {renderBkAttendanceSection()}
          {renderSignatures()}
        </>
      );
    }
    if (opts.docType === 'bk_cases') {
      return (
        <>
          {renderLetterhead()}
          {renderBkCasesSection()}
          {renderSignatures()}
        </>
      );
    }
    if (opts.docType === 'attendance') {
      return (
        <>
          {renderLetterhead()}
          {renderAttendanceSection()}
          {renderSignatures()}
        </>
      );
    }
    if (opts.docType === 'grades') {
      return (
        <>
          {renderLetterhead()}
          {renderGradesSection()}
          {renderSignatures()}
        </>
      );
    }
    if (opts.docType === 'journals') {
      return (
        <>
          {renderLetterhead()}
          {renderJournalsSection()}
          {renderSignatures()}
        </>
      );
    }
    return (
      <>
        <div>
          {renderLetterhead()}
          {renderAttendanceSection()}
        </div>
        <div className="print-page-break pt-6 border-t border-dashed border-slate-300 mt-6">
          {renderLetterhead()}
          {renderGradesSection()}
        </div>
        <div className="print-page-break pt-6 border-t border-dashed border-slate-300 mt-6">
          {renderLetterhead()}
          {renderJournalsSection()}
          {renderSignatures()}
        </div>
      </>
    );
  };

  return (
    <>
      {/* Screen Review & Margin Modal */}
      <div className="no-print fixed inset-0 z-[80] bg-slate-950/70 backdrop-blur-sm flex flex-col">
        {/* Modal Top Toolbar */}
        <div className="h-14 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              Review & Atur Margin Cetak F4 (215mm × 330mm)
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Cetak / Simpan PDF
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Tutup pratinjau"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-hidden flex flex-col lg:flex-row">
          {/* Controls Sidebar */}
          <aside className="lg:w-80 bg-white dark:bg-slate-900 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 p-4 sm:p-5 overflow-y-auto space-y-4 shrink-0">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Jenis Dokumen
              </label>
              <select
                value={opts.docType}
                onChange={(e) => setOpts({ ...opts, docType: e.target.value as PrintDocType })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-medium"
              >
                {isBkDoc ? (
                  <>
                    <option value="bk_attendance">Rekap Kehadiran Siswa (BK)</option>
                    <option value="bk_cases">Laporan Catatan Konseling BK</option>
                  </>
                ) : (
                  <>
                    <option value="attendance">Rekap Kehadiran Siswa</option>
                    <option value="grades">Daftar Nilai & Capaian TP</option>
                    <option value="journals">Jurnal Mengajar & Refleksi</option>
                    <option value="combined">Rekap Gabungan (3 Bagian)</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Orientasi Kertas F4
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['portrait', 'landscape'] as const).map((o) => (
                  <button
                    key={o}
                    onClick={() => setOpts({ ...opts, orientation: o })}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border cursor-pointer capitalize ${
                      opts.orientation === o
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {o === 'portrait' ? 'Portrait (215×330)' : 'Landscape (330×215)'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Margin Kertas (mm)
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {(
                  [
                    { key: 'marginTop', label: 'Atas' },
                    { key: 'marginBottom', label: 'Bawah' },
                    { key: 'marginLeft', label: 'Kiri' },
                    { key: 'marginRight', label: 'Kanan' },
                  ] as const
                ).map((m) => (
                  <label key={m.key} className="block">
                    <span className="text-slate-500">{m.label}</span>
                    <input
                      type="number"
                      min={5}
                      max={40}
                      value={opts[m.key]}
                      onChange={(e) =>
                        setOpts({ ...opts, [m.key]: Math.max(5, Math.min(40, Number(e.target.value) || 15)) })
                      }
                      className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>Skala Konten ({opts.autoFit ? 'Auto-fit' : `${opts.scale}%`})</span>
                <span className="inline-flex items-center gap-1.5 font-normal">
                  <input
                    type="checkbox"
                    checked={opts.autoFit}
                    onChange={(e) => setOpts({ ...opts, autoFit: e.target.checked })}
                  />
                  Auto-fit
                </span>
              </label>
              {!opts.autoFit && (
                <input
                  type="range"
                  min={75}
                  max={110}
                  value={opts.scale}
                  onChange={(e) => setOpts({ ...opts, scale: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              )}
            </div>

            <div>
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Warna Header Tabel
              </div>
              <div className="flex items-center gap-2">
                {['#312E81', '#065F46', '#1E293B', '#92400E', '#0C4A6E'].map((hex) => (
                  <button
                    key={hex}
                    onClick={() => setOpts({ ...opts, headerColor: hex })}
                    style={{ backgroundColor: hex }}
                    className={`w-7 h-7 rounded-lg cursor-pointer transition-transform ${
                      opts.headerColor === hex ? 'ring-2 ring-offset-2 ring-indigo-500 scale-105' : ''
                    }`}
                    aria-label={`Pilih warna header ${hex}`}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={opts.showLetterhead}
                  onChange={(e) => setOpts({ ...opts, showLetterhead: e.target.checked })}
                />
                Tampilkan Kop Surat Sekolah
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={opts.showSignatures}
                  onChange={(e) => setOpts({ ...opts, showSignatures: e.target.checked })}
                />
                Tampilkan Kolom Tanda Tangan
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={opts.showPageNumbers}
                  onChange={(e) => setOpts({ ...opts, showPageNumbers: e.target.checked })}
                />
                Tampilkan Nomor Halaman
              </label>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-[11px] text-slate-600 dark:text-slate-400 flex items-start gap-2">
              <FileDown className="w-4 h-4 shrink-0 text-indigo-500 mt-0.5" />
              <span>
                Pada dialog cetak browser, pilih tujuan <strong>Save as PDF</strong> untuk ekspor
                PDF berukuran F4 ({paperWidthMm}mm × {paperHeightMm}mm).
              </span>
            </div>
          </aside>

          {/* Real-time F4 Canvas Preview */}
          <div className="flex-1 overflow-auto bg-slate-200 dark:bg-slate-950 p-6 flex items-start justify-center">
            <div
              className="bg-white shadow-2xl relative shrink-0 transition-all"
              style={{
                width: `${paperWidthMm * MM_TO_PX}px`,
                minHeight: `${paperHeightMm * MM_TO_PX}px`,
                paddingTop: `${opts.marginTop * MM_TO_PX}px`,
                paddingBottom: `${opts.marginBottom * MM_TO_PX}px`,
                paddingLeft: `${opts.marginLeft * MM_TO_PX}px`,
                paddingRight: `${opts.marginRight * MM_TO_PX}px`,
              }}
            >
              {/* Printable margin boundary guide */}
              <div
                className="border border-dashed border-indigo-300/80 min-h-full p-1"
                style={{
                  transform: `scale(${contentScale})`,
                  transformOrigin: 'top left',
                  width: `${100 / contentScale}%`,
                }}
              >
                {renderDocumentBody()}
              </div>
              {opts.showPageNumbers && (
                <div className="absolute bottom-2 right-4 text-[9px] font-mono text-slate-400">
                  EduLog Pro · F4 ({paperWidthMm}×{paperHeightMm}mm) · Hal. 1
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Print Portal rendered directly inside body */}
      {createPortal(
        <div className="print-only-portal">
          <div
            style={{
              transform: `scale(${contentScale})`,
              transformOrigin: 'top left',
              width: `${100 / contentScale}%`,
            }}
          >
            {renderDocumentBody()}
          </div>
          {opts.showPageNumbers && (
            <div className="mt-4 text-right text-[8.5px] font-mono text-slate-500">
              Dicetak melalui EduLog Pro · Ukuran Kertas F4 ({paperWidthMm}mm × {paperHeightMm}mm)
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
