import { useMemo, useState, type FormEvent } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Layers,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  createSafeId,
  type LearningMaterial,
  type LearningObjective,
  type SchoolClass,
  type Semester,
  type UserProfile,
} from '../types/edulog';

interface MaterialManagerPanelProps {
  user: UserProfile;
  activeClass: SchoolClass | null;
  materials: LearningMaterial[];
  tps: LearningObjective[];
  academicYear?: string;
  semester?: Semester;
  selectedMaterialFilter?: string;
  onSelectMaterialFilter?: (materialId: string) => void;
  onSaveMaterial?: (material: LearningMaterial) => Promise<void>;
  onDeleteMaterial?: (materialId: string) => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

export function MaterialManagerPanel({
  user,
  activeClass,
  materials,
  tps,
  academicYear,
  semester,
  selectedMaterialFilter = 'all',
  onSelectMaterialFilter,
  onSaveMaterial,
  onDeleteMaterial,
  notify,
}: MaterialManagerPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LearningMaterial | null>(null);

  const defaultPhase =
    user.educationLevel === 'SD' ? 'C' : user.educationLevel === 'SMP' ? 'D' : 'E';

  const [name, setName] = useState('');
  const [subject, setSubject] = useState(activeClass?.subject || user.subject || 'Bahasa Indonesia');
  const [phase, setPhase] = useState(defaultPhase);
  const [className, setClassName] = useState(activeClass?.name || '');
  const [year, setYear] = useState(academicYear || activeClass?.academicYear || '2026/2027');
  const [sem, setSem] = useState<Semester>(semester || activeClass?.semester || 'Ganjil');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const tpCountByMaterial = useMemo(() => {
    const map = new Map<string, number>();
    materials.forEach((m) => map.set(m.id, 0));
    tps.forEach((tp) => {
      (tp.materialIds || []).forEach((mid) => {
        if (map.has(mid)) map.set(mid, (map.get(mid) || 0) + 1);
      });
    });
    return map;
  }, [materials, tps]);

  const unlinkedTpCount = useMemo(
    () => tps.filter((tp) => !tp.materialIds || tp.materialIds.length === 0).length,
    [tps],
  );

  const openAdd = () => {
    setEditing(null);
    setName('');
    setSubject(activeClass?.subject || user.subject || 'Bahasa Indonesia');
    setPhase(defaultPhase);
    setClassName(activeClass?.name || '');
    setYear(academicYear || activeClass?.academicYear || '2026/2027');
    setSem(semester || activeClass?.semester || 'Ganjil');
    setDescription('');
    setModalOpen(true);
  };

  const openEdit = (mat: LearningMaterial) => {
    setEditing(mat);
    setName(mat.name);
    setSubject(mat.subject);
    setPhase(mat.phase);
    setClassName(mat.className || activeClass?.name || '');
    setYear(mat.academicYear);
    setSem(mat.semester || 'Ganjil');
    setDescription(mat.description || '');
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSaveMaterial) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      notify('warning', 'Nama materi wajib diisi.');
      return;
    }
    const now = new Date().toISOString();
    const payload: LearningMaterial = editing
      ? {
          ...editing,
          name: trimmedName.slice(0, 160),
          subject: subject.trim().slice(0, 100) || 'Umum',
          phase: phase.trim().slice(0, 12) || defaultPhase,
          ...(className.trim() ? { className: className.trim().slice(0, 60) } : {}),
          academicYear: year.trim().slice(0, 20) || '2026/2027',
          semester: sem,
          description: description.trim().slice(0, 800),
          updatedAt: now,
        }
      : {
          id: createSafeId('mat'),
          ownerId: user.uid,
          schoolId: user.schoolId || 'school_default',
          name: trimmedName.slice(0, 160),
          subject: subject.trim().slice(0, 100) || 'Umum',
          phase: phase.trim().slice(0, 12) || defaultPhase,
          ...(activeClass?.id ? { classId: activeClass.id } : {}),
          ...(className.trim() ? { className: className.trim().slice(0, 60) } : {}),
          academicYear: year.trim().slice(0, 20) || '2026/2027',
          semester: sem,
          description: description.trim().slice(0, 800),
          createdAt: now,
          updatedAt: now,
        };
    setSaving(true);
    try {
      await onSaveMaterial(payload);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
      <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-indigo-50/60 via-white to-sky-50/40 dark:from-indigo-950/30 dark:via-slate-900 dark:to-sky-950/20 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Kelola Materi Pembelajaran ({materials.length})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Kelompokkan TP berdasarkan materi tanpa menggandakan ID TP nilai dan rapor.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onSaveMaterial && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Materi
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
            aria-label={expanded ? 'Sembunyikan daftar materi' : 'Tampilkan daftar materi'}
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-4 sm:p-5 space-y-4">
          {materials.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center space-y-2">
              <BookOpen className="w-6 h-6 mx-auto text-slate-400" />
              <p className="text-xs text-slate-500">
                Belum ada materi pembelajaran. Tambahkan materi seperti <strong>Teks Deskripsi</strong>, <strong>Teks Cerita Fantasi</strong>, atau topik mata pelajaran Anda agar penyusunan CP–TP–ATP lebih terstruktur.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {materials.map((mat) => {
                const count = tpCountByMaterial.get(mat.id) || 0;
                const isSelected = selectedMaterialFilter === mat.id;
                return (
                  <div
                    key={mat.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                          {mat.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {mat.subject} · Fase {mat.phase}
                          {mat.className ? ` · Kelas ${mat.className}` : ''} · TA {mat.academicYear}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                        {count} TP
                      </span>
                    </div>
                    {mat.description && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                        {mat.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                      {onSelectMaterialFilter ? (
                        <button
                          type="button"
                          onClick={() =>
                            onSelectMaterialFilter(isSelected ? 'all' : mat.id)
                          }
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-indigo-600 text-white'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 hover:border-indigo-400'
                          }`}
                        >
                          {isSelected ? 'Menampilkan TP Ini' : 'Lihat TP'}
                        </button>
                      ) : (
                        <span />
                      )}
                      <div className="flex items-center gap-1">
                        {onSaveMaterial && (
                          <button
                            type="button"
                            onClick={() => openEdit(mat)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                            title={`Edit materi ${mat.name}`}
                            aria-label={`Edit materi ${mat.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onDeleteMaterial && (
                          <button
                            type="button"
                            onClick={() => onDeleteMaterial(mat.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            title={`Hapus materi ${mat.name}`}
                            aria-label={`Hapus materi ${mat.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Filter Strip */}
          {onSelectMaterialFilter && (materials.length > 0 || unlinkedTpCount > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-[11px] font-semibold text-slate-500 mr-1">Filter TP:</span>
              <button
                type="button"
                onClick={() => onSelectMaterialFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  selectedMaterialFilter === 'all'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                Semua Materi ({tps.length})
              </button>
              {materials.map((mat) => (
                <button
                  key={`f-${mat.id}`}
                  type="button"
                  onClick={() => onSelectMaterialFilter(mat.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    selectedMaterialFilter === mat.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                  }`}
                >
                  {mat.name} ({tpCountByMaterial.get(mat.id) || 0})
                </button>
              ))}
              {unlinkedTpCount > 0 && (
                <button
                  type="button"
                  onClick={() => onSelectMaterialFilter('unlinked')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    selectedMaterialFilter === 'unlinked'
                      ? 'bg-amber-600 text-white'
                      : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900'
                  }`}
                >
                  Belum Terhubung ({unlinkedTpCount})
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Material Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editing ? 'Edit Materi Pembelajaran' : 'Tambah Materi Pembelajaran'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Nama Materi *</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Teks Deskripsi"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                required
                autoFocus
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Mata Pelajaran *</label>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Fase *</label>
                <input
                  value={phase}
                  onChange={(e) => setPhase(e.target.value)}
                  placeholder="D"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Kelas</label>
                <input
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="VII / VIII"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tahun Pelajaran *</label>
                <input
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  placeholder="2026/2027"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Semester</label>
                <select
                  value={sem}
                  onChange={(e) => setSem(e.target.value as Semester)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Deskripsi Materi (Opsional)</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ringkasan ruang lingkup materi, konsep kunci, atau konteks pembelajaran..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" /> {saving ? 'Menyimpan...' : 'Simpan Materi'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
