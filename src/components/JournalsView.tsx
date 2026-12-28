import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  ExternalLink,
  X,
  Save,
  BookOpenText,
} from 'lucide-react';
import { clearDraft, loadDraft, saveDraft } from '../services/dataAdapter';
import {
  createSafeId,
  formatDateIndo,
  getTodayYmd,
  isSafeUrl,
  type JournalStatus,
  type LearningObjective,
  type SchoolClass,
  type Semester,
  type TeachingJournal,
  type UserProfile,
} from '../types/edulog';

interface JournalsViewProps {
  user: UserProfile;
  activeClass: SchoolClass | null;
  activeSemester?: Semester;
  tps: LearningObjective[];
  journals: TeachingJournal[];
  autoOpenNew?: boolean;
  onAutoOpenHandled?: () => void;
  onSaveJournal: (journal: TeachingJournal) => Promise<void>;
  onDeleteJournal: (id: string) => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

const DRAFT_KEY_BASE = 'journal_form';

export function JournalsView({
  user,
  activeClass,
  activeSemester,
  tps,
  journals,
  autoOpenNew,
  onAutoOpenHandled,
  onSaveJournal,
  onDeleteJournal,
  notify,
}: JournalsViewProps) {
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | JournalStatus>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TeachingJournal | null>(null);

  // Form fields
  const [date, setDate] = useState(getTodayYmd());
  const [period, setPeriod] = useState('Jam 1–2 (2 JP)');
  const [topic, setTopic] = useState('');
  const [tpIds, setTpIds] = useState<string[]>([]);
  const [method, setMethod] = useState('');
  const [summary, setSummary] = useState('');
  const [obstacles, setObstacles] = useState('');
  const [reflectionGood, setReflectionGood] = useState('');
  const [reflectionChallenge, setReflectionChallenge] = useState('');
  const [reflectionFeedback, setReflectionFeedback] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [status, setStatus] = useState<JournalStatus>('Terlaksana');
  const [resourceLink, setResourceLink] = useState('');
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);

  const effectiveSemester: Semester = activeSemester || activeClass?.semester || 'Ganjil';
  const draftKey = `${DRAFT_KEY_BASE}_${effectiveSemester.toLowerCase()}`;

  // Close form modal cleanly when switching semester so drafts never cross semesters
  useEffect(() => {
    setModalOpen(false);
    setEditing(null);
    setDraftSavedAt(null);
  }, [effectiveSemester, activeClass?.id]);

  const openNew = () => {
    setEditing(null);
    const saved = loadDraft<{
      date: string;
      period: string;
      topic: string;
      tpIds: string[];
      method: string;
      summary: string;
      obstacles: string;
      reflectionGood: string;
      reflectionChallenge: string;
      reflectionFeedback: string;
      followUp: string;
      status: JournalStatus;
      resourceLink: string;
    }>(draftKey);
    if (saved?.payload && saved.payload.topic) {
      setDate(saved.payload.date || getTodayYmd());
      setPeriod(saved.payload.period || 'Jam 1–2 (2 JP)');
      setTopic(saved.payload.topic || '');
      setTpIds(saved.payload.tpIds || []);
      setMethod(saved.payload.method || '');
      setSummary(saved.payload.summary || '');
      setObstacles(saved.payload.obstacles || '');
      setReflectionGood(saved.payload.reflectionGood || '');
      setReflectionChallenge(saved.payload.reflectionChallenge || '');
      setReflectionFeedback(saved.payload.reflectionFeedback || '');
      setFollowUp(saved.payload.followUp || '');
      setStatus(saved.payload.status || 'Terlaksana');
      setResourceLink(saved.payload.resourceLink || '');
      setDraftSavedAt(saved.savedAt);
    } else {
      setDate(getTodayYmd());
      setPeriod('Jam 1–2 (2 JP)');
      setTopic('');
      setTpIds(tps[0] ? [tps[0].id] : []);
      setMethod('');
      setSummary('');
      setObstacles('');
      setReflectionGood('');
      setReflectionChallenge('');
      setReflectionFeedback('');
      setFollowUp('');
      setStatus('Terlaksana');
      setResourceLink('');
      setDraftSavedAt(null);
    }
    setModalOpen(true);
  };

  useEffect(() => {
    if (autoOpenNew && activeClass) {
      openNew();
      onAutoOpenHandled?.();
    }
  }, [autoOpenNew, activeClass]);

  // Auto-save draft when typing a new journal
  useEffect(() => {
    if (!modalOpen || editing) return;
    if (!topic.trim() && !summary.trim()) return;
    const handle = window.setTimeout(() => {
      saveDraft(draftKey, {
        date,
        period,
        topic,
        tpIds,
        method,
        summary,
        obstacles,
        reflectionGood,
        reflectionChallenge,
        reflectionFeedback,
        followUp,
        status,
        resourceLink,
      });
      setDraftSavedAt(new Date().toISOString());
    }, 600);
    return () => window.clearTimeout(handle);
  }, [
    draftKey,
    modalOpen,
    editing,
    date,
    period,
    topic,
    tpIds,
    method,
    summary,
    obstacles,
    reflectionGood,
    reflectionChallenge,
    reflectionFeedback,
    followUp,
    status,
    resourceLink,
  ]);

  const openEdit = (j: TeachingJournal) => {
    setEditing(j);
    setDate(j.date);
    setPeriod(j.period || '');
    setTopic(j.topic);
    setTpIds(j.tpIds || []);
    setMethod(j.method || '');
    setSummary(j.summary || '');
    setObstacles(j.obstacles || '');
    setReflectionGood(j.reflectionGood || '');
    setReflectionChallenge(j.reflectionChallenge || '');
    setReflectionFeedback(j.reflectionFeedback || '');
    setFollowUp(j.followUp || '');
    setStatus(j.status);
    setResourceLink(j.resourceLink || '');
    setDraftSavedAt(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeClass || !topic.trim()) {
      notify('warning', 'Topik atau materi wajib diisi.');
      return;
    }
    if (resourceLink.trim() && !isSafeUrl(resourceLink.trim())) {
      notify('warning', 'Tautan bahan ajar harus diawali http:// atau https://');
      return;
    }
    const now = new Date().toISOString();
    const payload: TeachingJournal = editing
      ? {
          ...editing,
          date,
          period: period.trim(),
          topic: topic.trim(),
          tpIds: tpIds.slice(0, 10),
          method: method.trim(),
          summary: summary.trim(),
          obstacles: obstacles.trim(),
          reflectionGood: reflectionGood.trim(),
          reflectionChallenge: reflectionChallenge.trim(),
          reflectionFeedback: reflectionFeedback.trim(),
          followUp: followUp.trim(),
          status,
          resourceLink: resourceLink.trim(),
          updatedAt: now,
        }
      : {
          id: `${createSafeId('jrn')}_${effectiveSemester.toLowerCase()}`,
          ownerId: user.uid,
          classId: activeClass.id,
          date,
          period: period.trim(),
          topic: topic.trim(),
          tpIds: tpIds.slice(0, 10),
          method: method.trim(),
          summary: summary.trim(),
          obstacles: obstacles.trim(),
          reflectionGood: reflectionGood.trim(),
          reflectionChallenge: reflectionChallenge.trim(),
          reflectionFeedback: reflectionFeedback.trim(),
          followUp: followUp.trim(),
          status,
          resourceLink: resourceLink.trim(),
          createdAt: now,
          updatedAt: now,
        };
    await onSaveJournal(payload);
    if (!editing) clearDraft(draftKey);
    setModalOpen(false);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return journals
      .filter((j) => !monthFilter || j.date.startsWith(monthFilter))
      .filter((j) => statusFilter === 'ALL' || j.status === statusFilter)
      .filter(
        (j) =>
          !q ||
          j.topic.toLowerCase().includes(q) ||
          (j.method || '').toLowerCase().includes(q) ||
          (j.summary || '').toLowerCase().includes(q),
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [journals, search, monthFilter, statusFilter]);

  const tpMap = useMemo(() => new Map(tps.map((t) => [t.id, t])), [tps]);

  if (!activeClass) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500">
        Pilih atau buat kelas terlebih dahulu di menu Kelas & Siswa.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari topik atau metode..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
            />
          </div>
          <input
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-mono"
            aria-label="Filter bulan"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | JournalStatus)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
          >
            <option value="ALL">Semua Status</option>
            <option value="Terlaksana">Terlaksana</option>
            <option value="Sebagian">Sebagian</option>
            <option value="Tertunda">Tertunda</option>
          </select>
          <span
            className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
              (activeSemester || activeClass.semester) === 'Ganjil'
                ? 'bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800'
                : 'bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800'
            }`}
          >
            Semester {activeSemester || activeClass.semester}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tambah Jurnal
          </button>
        </div>
      </div>

      {/* Journals List */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-2">
          <BookOpenText className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Belum ada jurnal mengajar untuk Semester {effectiveSemester}
            {search || monthFilter || statusFilter !== 'ALL' ? ' yang sesuai filter.' : '.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((j) => {
            const linkedTps = j.tpIds.map((id) => tpMap.get(id)?.code).filter(Boolean);
            return (
              <article
                key={j.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
                        {formatDateIndo(j.date)}
                      </span>
                      {j.period && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{j.period}</span>
                        </>
                      )}
                      {linkedTps.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{linkedTps.join(', ')}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          j.status === 'Terlaksana'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : j.status === 'Sebagian'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {j.status}
                      </span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      {j.topic}
                    </h3>
                    {j.method && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Metode: <span className="font-medium text-slate-700 dark:text-slate-300">{j.method}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {j.resourceLink && isSafeUrl(j.resourceLink) && (
                      <a
                        href={j.resourceLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Bahan Ajar
                      </a>
                    )}
                    <button
                      onClick={() => openEdit(j)}
                      className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onDeleteJournal(j.id)}
                      className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {j.summary && (
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {j.summary}
                  </p>
                )}

                {/* Reflection Grid */}
                {(j.obstacles || j.reflectionGood || j.reflectionChallenge || j.reflectionFeedback || j.followUp) && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div className="space-y-1">
                      <div className="font-bold text-emerald-700 dark:text-emerald-400">
                        Berjalan Baik
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                        {j.reflectionGood || '-'}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <div className="font-bold text-amber-700 dark:text-amber-400">
                        Kendala & Tantangan
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                        {[j.obstacles, j.reflectionChallenge].filter(Boolean).join(' ') || '-'}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <div className="font-bold text-indigo-700 dark:text-indigo-400">
                        Umpan Balik & Tindak Lanjut
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                        {[j.reflectionFeedback, j.followUp].filter(Boolean).join(' ') || '-'}
                      </p>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Journal Editor Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px] overflow-y-auto">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl my-auto max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {editing ? 'Edit Jurnal Mengajar' : 'Tambah Jurnal Mengajar & Refleksi'}
                </h3>
                {draftSavedAt && !editing && (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                    Draf otomatis tersimpan secara lokal
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Tanggal</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Jam Ke- / JP</label>
                <input
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  placeholder="Jam 1–2 (2 JP)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Status Keterlaksanaan</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as JournalStatus)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="Terlaksana">Terlaksana</option>
                  <option value="Sebagian">Sebagian</option>
                  <option value="Tertunda">Tertunda</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Topik / Materi Pembelajaran</label>
              <input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Contoh: Pembuktian Teorema Pythagoras"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                required
              />
            </div>

            {tps.length > 0 && (
              <div>
                <label className="block text-xs font-semibold mb-1.5">TP Terkait</label>
                <div className="flex flex-wrap gap-2">
                  {tps.map((tp) => {
                    const checked = tpIds.includes(tp.id);
                    return (
                      <button
                        key={tp.id}
                        type="button"
                        onClick={() =>
                          setTpIds((prev) =>
                            prev.includes(tp.id)
                              ? prev.filter((id) => id !== tp.id)
                              : [...prev, tp.id],
                          )
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                          checked
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {tp.code}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Metode / Aktivitas</label>
                <input
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  placeholder="Diskusi kelompok, PBL, demonstrasi"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tautan Bahan Ajar (Opsional)</label>
                <input
                  type="url"
                  value={resourceLink}
                  onChange={(e) => setResourceLink(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Ringkasan Pelaksanaan</label>
              <textarea
                rows={2}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Kendala Lapangan</label>
                <textarea
                  rows={2}
                  value={obstacles}
                  onChange={(e) => setObstacles(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Refleksi: Apa yang Berjalan Baik</label>
                <textarea
                  rows={2}
                  value={reflectionGood}
                  onChange={(e) => setReflectionGood(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Refleksi: Tantangan Pembelajaran</label>
                <textarea
                  rows={2}
                  value={reflectionChallenge}
                  onChange={(e) => setReflectionChallenge(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Umpan Balik Siswa</label>
                <textarea
                  rows={2}
                  value={reflectionFeedback}
                  onChange={(e) => setReflectionFeedback(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Rencana Tindak Lanjut</label>
              <textarea
                rows={2}
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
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
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-semibold cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Simpan Jurnal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
