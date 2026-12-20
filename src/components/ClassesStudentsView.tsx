import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Copy,
  Upload,
  Download,
  Search,
  Users,
  X,
  BookCopy,
  RefreshCw,
  Database,
} from 'lucide-react';
import { downloadCsvFile, sortStudentsAlphabetically } from '../utils/calculations';
import {
  createSafeId,
  type EducationLevel,
  type GlobalSettings,
  type LearningObjective,
  type MasterClass,
  type MasterStudent,
  type SchoolClass,
  type Semester,
  type Student,
  type UserProfile,
  type Gender,
} from '../types/edulog';

interface ClassesStudentsViewProps {
  user: UserProfile;
  settings: GlobalSettings;
  classes: SchoolClass[];
  masterClasses: MasterClass[];
  masterStudents: MasterStudent[];
  selectedClassId: string;
  onSelectClassId: (id: string) => void;
  students: Student[];
  allTps: LearningObjective[];
  onSaveClass: (cls: SchoolClass, masterClassIdToPopulate?: string) => Promise<void>;
  onSyncMasterStudents: (cls: SchoolClass, masterClassId: string) => Promise<void>;
  onDeleteClass: (classId: string) => void;
  onDuplicateClass: (sourceClass: SchoolClass) => Promise<void>;
  onSaveStudent: (student: Student) => Promise<void>;
  onBulkImportStudents: (students: Student[]) => Promise<void>;
  onDeleteStudent: (studentId: string) => void;
  onCopyTpsFromClass: (sourceClassId: string, targetClassId: string) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

export function ClassesStudentsView({
  user,
  settings,
  classes,
  masterClasses,
  masterStudents,
  selectedClassId,
  onSelectClassId,
  students,
  allTps,
  onSaveClass,
  onSyncMasterStudents,
  onDeleteClass,
  onDuplicateClass,
  onSaveStudent,
  onBulkImportStudents,
  onDeleteStudent,
  onCopyTpsFromClass,
  notify,
}: ClassesStudentsViewProps) {
  const [search, setSearch] = useState('');
  const [genderFilter, setGenderFilter] = useState<'ALL' | 'L' | 'P'>('ALL');
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [bankTpOpen, setBankTpOpen] = useState(false);
  const [bankSourceClassId, setBankSourceClassId] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Class form state
  const [cMasterId, setCMasterId] = useState('');
  const [cName, setCName] = useState('');
  const [cYear, setCYear] = useState('2026/2027');
  const [cSemester, setCSemester] = useState<Semester>('Ganjil');
  const [cLevel, setCLevel] = useState<EducationLevel>(user.educationLevel || 'SMP');
  const [cSubject, setCSubject] = useState(user.subject || 'Matematika');
  const [cKktp, setCKktp] = useState(settings.defaultKktp || 75);

  // Student form state
  const [sNis, setSNis] = useState('');
  const [sName, setSName] = useState('');
  const [sGender, setSGender] = useState<Gender>('L');
  const [sActive, setSActive] = useState(true);

  const activeClass = classes.find((c) => c.id === selectedClassId) || null;
  const classStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortStudentsAlphabetically(
      students
        .filter((s) => s.classId === selectedClassId)
        .filter((s) => genderFilter === 'ALL' || s.gender === genderFilter)
        .filter((s) => !q || s.name.toLowerCase().includes(q) || s.nis.toLowerCase().includes(q)),
    );
  }, [students, selectedClassId, search, genderFilter]);

  const openAddClass = () => {
    setEditingClass(null);
    setCMasterId('');
    setCName('');
    setCYear('2026/2027');
    setCSemester('Ganjil');
    setCLevel(user.educationLevel || 'SMP');
    setCSubject(user.subject || 'Matematika');
    setCKktp(settings.defaultKktp || 75);
    setClassModalOpen(true);
  };

  const handleSelectMasterClass = (masterId: string) => {
    setCMasterId(masterId);
    const mc = masterClasses.find((m) => m.id === masterId);
    if (mc) {
      setCName(mc.name);
      setCYear(mc.academicYear);
      setCSemester(mc.semester);
      setCLevel(mc.educationLevel);
    }
  };

  const openEditClass = (cls: SchoolClass) => {
    setEditingClass(cls);
    setCMasterId(cls.masterClassId || '');
    setCName(cls.name);
    setCYear(cls.academicYear);
    setCSemester(cls.semester);
    setCLevel(cls.educationLevel);
    setCSubject(cls.subject);
    setCKktp(cls.kktp);
    setClassModalOpen(true);
  };

  const submitClass = async (e: FormEvent) => {
    e.preventDefault();
    if (!cName.trim() || !cSubject.trim()) {
      notify('warning', 'Nama kelas dan mata pelajaran wajib diisi.');
      return;
    }
    const now = new Date().toISOString();
    const payload: SchoolClass = editingClass
      ? {
          ...editingClass,
          masterClassId: cMasterId || editingClass.masterClassId,
          name: cName.trim(),
          academicYear: cYear.trim() || '2026/2027',
          semester: cSemester,
          educationLevel: cLevel,
          subject: cSubject.trim(),
          teacherName: user.fullName,
          kktp: Math.max(0, Math.min(100, Number(cKktp) || 75)),
          updatedAt: now,
        }
      : {
          id: createSafeId('cls'),
          ownerId: user.uid,
          ...(cMasterId ? { masterClassId: cMasterId } : {}),
          name: cName.trim(),
          academicYear: cYear.trim() || '2026/2027',
          semester: cSemester,
          educationLevel: cLevel,
          subject: cSubject.trim(),
          teacherName: user.fullName,
          kktp: Math.max(0, Math.min(100, Number(cKktp) || 75)),
          weights: {
            formativeWeight: settings.defaultFormativeWeight || 40,
            summativeWeight: settings.defaultSummativeWeight || 60,
            useStsSas: false,
            stsWeight: 0,
            sasWeight: 0,
          },
          createdAt: now,
          updatedAt: now,
        };
    await onSaveClass(payload, !editingClass && cMasterId ? cMasterId : undefined);
    setClassModalOpen(false);
    if (!editingClass) onSelectClassId(payload.id);
  };

  const matchedMasterForActiveClass = useMemo(() => {
    if (!activeClass) return null;
    if (activeClass.masterClassId) {
      return masterClasses.find((m) => m.id === activeClass.masterClassId) || null;
    }
    return (
      masterClasses.find(
        (m) => m.name.trim().toLowerCase() === activeClass.name.trim().toLowerCase(),
      ) || null
    );
  }, [activeClass, masterClasses]);

  const openAddStudent = () => {
    if (!activeClass) {
      notify('warning', 'Pilih atau buat kelas terlebih dahulu.');
      return;
    }
    setEditingStudent(null);
    setSNis('');
    setSName('');
    setSGender('L');
    setSActive(true);
    setStudentModalOpen(true);
  };

  const openEditStudent = (stu: Student) => {
    setEditingStudent(stu);
    setSNis(stu.nis);
    setSName(stu.name);
    setSGender(stu.gender);
    setSActive(stu.active);
    setStudentModalOpen(true);
  };

  const submitStudent = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeClass || !sNis.trim() || !sName.trim()) {
      notify('warning', 'NIS/NISN dan nama siswa wajib diisi.');
      return;
    }
    const now = new Date().toISOString();
    const payload: Student = editingStudent
      ? {
          ...editingStudent,
          nis: sNis.trim(),
          name: sName.trim(),
          gender: sGender,
          active: sActive,
          updatedAt: now,
        }
      : {
          id: createSafeId('stu'),
          ownerId: user.uid,
          classId: activeClass.id,
          nis: sNis.trim(),
          name: sName.trim(),
          gender: sGender,
          active: sActive,
          createdAt: now,
          updatedAt: now,
        };
    await onSaveStudent(payload);
    setStudentModalOpen(false);
  };

  const handleExportCsv = () => {
    if (!activeClass) return;
    downloadCsvFile(
      `siswa_${activeClass.name.replace(/\s+/g, '_')}.csv`,
      ['NIS', 'Nama Lengkap', 'Jenis Kelamin', 'Status'],
      classStudents.map((s) => [s.nis, s.name, s.gender, s.active ? 'Aktif' : 'Nonaktif']),
    );
    notify('success', 'Data siswa berhasil diekspor ke CSV.');
  };

  const handleImportCsv = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeClass) return;
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const now = new Date().toISOString();
    const imported: Student[] = [];
    lines.forEach((line, idx) => {
      const cols = line.split(/[,;]/).map((c) => c.replace(/^"|"$/g, '').trim());
      if (idx === 0 && cols[0]?.toLowerCase().includes('nis')) return;
      const nis = cols[0];
      const name = cols[1];
      const genderRaw = (cols[2] || 'L').toUpperCase();
      if (!nis || !name) return;
      imported.push({
        id: createSafeId(`stu_${idx}`),
        ownerId: user.uid,
        classId: activeClass.id,
        nis: nis.slice(0, 40),
        name: name.slice(0, 120),
        gender: genderRaw === 'P' ? 'P' : 'L',
        active: true,
        createdAt: now,
        updatedAt: now,
      });
    });

    if (imported.length === 0) {
      notify('error', 'Format CSV tidak valid. Gunakan kolom: NIS,Nama,L/P');
    } else {
      await onBulkImportStudents(imported);
    }
    e.target.value = '';
  };

  const otherClassesWithTps = classes.filter(
    (c) => c.id !== selectedClassId && allTps.some((tp) => tp.classId === c.id),
  );

  return (
    <div className="space-y-6">
      {/* Classes Grid */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Daftar Kelas
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Kelola kelas aktif, salin struktur kelas, atau duplikasi Tujuan Pembelajaran.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {activeClass && otherClassesWithTps.length > 0 && (
              <button
                onClick={() => {
                  setBankSourceClassId(otherClassesWithTps[0].id);
                  setBankTpOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                <BookCopy className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Salin dari Bank TP
              </button>
            )}
            <button
              onClick={openAddClass}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tambah Kelas
            </button>
          </div>
        </div>

        {classes.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center">
            <Users className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
              Belum ada kelas. Klik &quot;Tambah Kelas&quot; untuk memulai.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {classes.map((cls) => {
              const isSelected = cls.id === selectedClassId;
              const stuCount = students.filter((s) => s.classId === cls.id).length;
              const tpCount = allTps.filter((t) => t.classId === cls.id).length;
              return (
                <div
                  key={cls.id}
                  onClick={() => onSelectClassId(cls.id)}
                  className={`rounded-2xl p-4 border transition-all cursor-pointer bg-white dark:bg-slate-900 ${
                    isSelected
                      ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                        {cls.educationLevel} · {cls.semester} {cls.academicYear}
                      </div>
                      <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate mt-0.5">
                        Kelas {cls.name}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                        {cls.subject}
                      </p>
                    </div>
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => onDuplicateClass(cls)}
                        title="Duplikasi kelas & TP"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => openEditClass(cls)}
                        title="Edit kelas"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onDeleteClass(cls.id)}
                        title="Hapus kelas"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{stuCount} siswa</span>
                    <span aria-hidden="true">·</span>
                    <span>{tpCount} TP</span>
                    <span aria-hidden="true">·</span>
                    <span>KKTP {cls.kktp}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Students Section */}
      {activeClass && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Daftar Siswa — Kelas {activeClass.name}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Urut otomatis sesuai alfabet (A–Z) · Format CSV impor:{' '}
                <span className="font-mono">NIS,Nama Lengkap,L/P</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {matchedMasterForActiveClass && (
                <button
                  onClick={() => onSyncMasterStudents(activeClass, matchedMasterForActiveClass.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 hover:bg-indigo-100 dark:hover:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sinkronkan dari Master
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt"
                className="hidden"
                onChange={handleImportCsv}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Impor CSV
              </button>
              <button
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Ekspor CSV
              </button>
              <button
                onClick={openAddStudent}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Siswa
              </button>
            </div>
          </div>

          {/* Search & Filter */}
          <div className="px-4 sm:px-5 py-3 bg-slate-50/70 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
            <div className="relative max-w-sm w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama atau NIS siswa..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl w-fit">
              {(['ALL', 'L', 'P'] as const).map((g) => (
                <button
                  key={g}
                  onClick={() => setGenderFilter(g)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    genderFilter === g
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {g === 'ALL' ? 'Semua' : g === 'L' ? 'Laki-laki' : 'Perempuan'}
                </button>
              ))}
            </div>
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 font-semibold text-left">
                <tr>
                  <th className="py-3 px-5 w-12">No</th>
                  <th className="py-3 px-4">NIS / NISN</th>
                  <th className="py-3 px-4">Nama Lengkap</th>
                  <th className="py-3 px-4 text-center">L/P</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {classStudents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                      Belum ada siswa yang sesuai pencarian.
                    </td>
                  </tr>
                ) : (
                  classStudents.map((stu, idx) => (
                    <tr
                      key={stu.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-5 font-mono text-xs text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                        {stu.nis}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                        {stu.name}
                      </td>
                      <td className="py-3 px-4 text-center text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {stu.gender}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span
                          className={
                            stu.active
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400'
                          }
                        >
                          {stu.active ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openEditStudent(stu)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                            aria-label="Edit siswa"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => onDeleteStudent(stu.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            aria-label="Hapus siswa"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Responsive Student Cards */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {classStudents.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Belum ada siswa yang sesuai pencarian.
              </p>
            ) : (
              classStudents.map((stu, idx) => (
                <div key={stu.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {idx + 1}. {stu.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2 font-mono tabular-nums">
                      <span>{stu.nis}</span>
                      <span aria-hidden="true">·</span>
                      <span>{stu.gender === 'L' ? 'Laki-laki' : 'Perempuan'}</span>
                      <span aria-hidden="true">·</span>
                      <span className={stu.active ? 'text-emerald-600' : 'text-slate-400'}>
                        {stu.active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => openEditStudent(stu)}
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onDeleteStudent(stu.id)}
                      className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Class Modal */}
      {classModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={submitClass}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editingClass ? 'Edit Kelas' : 'Tambah Kelas Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setClassModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {!editingClass && masterClasses.length > 0 && (
                <div className="col-span-2 p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/70 space-y-1.5">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-300">
                    <Database className="w-3.5 h-3.5" />
                    Pilih dari Master Kelas Sekolah (Otomatis Isi Siswa)
                  </label>
                  <select
                    value={cMasterId}
                    onChange={(e) => handleSelectMasterClass(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-xs sm:text-sm font-medium"
                  >
                    <option value="">-- Buat manual tanpa master --</option>
                    {masterClasses.map((mc) => {
                      const cnt = masterStudents.filter(
                        (s) => s.masterClassId === mc.id && s.active,
                      ).length;
                      return (
                        <option key={mc.id} value={mc.id}>
                          Kelas {mc.name} · {mc.educationLevel} ({cnt} siswa siap pakai)
                        </option>
                      );
                    })}
                  </select>
                  {cMasterId && (
                    <p className="text-[11px] text-indigo-700 dark:text-indigo-300">
                      Seluruh siswa aktif dari kelas master ini akan langsung disalin ke kelas Anda.
                    </p>
                  )}
                </div>
              )}
              <div className="col-span-2">
                <label className="block text-xs font-semibold mb-1">Nama Kelas</label>
                <input
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="Contoh: VIII-A"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tahun Ajaran</label>
                <input
                  value={cYear}
                  onChange={(e) => setCYear(e.target.value)}
                  placeholder="2026/2027"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Semester</label>
                <select
                  value={cSemester}
                  onChange={(e) => setCSemester(e.target.value as Semester)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Jenjang</label>
                <select
                  value={cLevel}
                  onChange={(e) => setCLevel(e.target.value as EducationLevel)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="SD">SD</option>
                  <option value="SMP">SMP</option>
                  <option value="SMA">SMA</option>
                  <option value="SMK">SMK</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">KKTP</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={cKktp}
                  onChange={(e) => setCKktp(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-semibold mb-1">Mata Pelajaran</label>
                <input
                  value={cSubject}
                  onChange={(e) => setCSubject(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  required
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setClassModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
              >
                Simpan Kelas
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Student Modal */}
      {studentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={submitStudent}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editingStudent ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setStudentModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">NIS / NISN</label>
                <input
                  value={sNis}
                  onChange={(e) => setSNis(e.target.value)}
                  placeholder="262708011"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Nama Lengkap</label>
                <input
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  placeholder="Nama lengkap siswa"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Jenis Kelamin</label>
                  <select
                    value={sGender}
                    onChange={(e) => setSGender(e.target.value as Gender)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sActive}
                      onChange={(e) => setSActive(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Siswa Aktif
                  </label>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStudentModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
              >
                Simpan Siswa
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bank TP Copy Modal */}
      {bankTpOpen && activeClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Salin Daftar TP dari Kelas Lain
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Seluruh Tujuan Pembelajaran dari kelas sumber akan disalin ke{' '}
              <strong>Kelas {activeClass.name}</strong>.
            </p>
            <select
              value={bankSourceClassId}
              onChange={(e) => setBankSourceClassId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              {otherClassesWithTps.map((c) => {
                const count = allTps.filter((t) => t.classId === c.id).length;
                return (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.subject} ({count} TP)
                  </option>
                );
              })}
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setBankTpOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={async () => {
                  await onCopyTpsFromClass(bankSourceClassId, activeClass.id);
                  setBankTpOpen(false);
                }}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
              >
                Salin TP
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
