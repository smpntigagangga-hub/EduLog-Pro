import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Save, Upload, Download, RotateCcw, Trash2 } from 'lucide-react';
import { downloadJsonFile } from '../utils/calculations';
import {
  DEFAULT_LETTERHEAD,
  type AppDataSnapshot,
  type LetterheadConfig,
  type UserProfile,
} from '../types/edulog';

import { AutoSaveIndicator, type AutoSaveStatus } from './AutoSaveIndicator';

interface LetterheadSettingsViewProps {
  user: UserProfile;
  mode: 'cloud' | 'demo';
  snapshot: AppDataSnapshot;
  onSaveProfile: (
    patch: Partial<UserProfile>,
    options?: { silent?: boolean; skipRevision?: boolean },
  ) => Promise<boolean | void>;
  onResetDemo?: () => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', msg: string) => void;
}

export function LetterheadSettingsView({
  user,
  mode,
  snapshot,
  onSaveProfile,
  onResetDemo,
  notify,
}: LetterheadSettingsViewProps) {
  const initial: LetterheadConfig = {
    ...DEFAULT_LETTERHEAD,
    schoolName: user.schoolName.toUpperCase(),
    teacherName: user.fullName,
    teacherNip: user.nip || '',
    ...user.letterhead,
  };
  const [form, setForm] = useState<LetterheadConfig>(initial);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<AutoSaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const lastSavedJsonRef = useRef<string>(JSON.stringify(initial));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSaveRef = useRef(onSaveProfile);
  onSaveRef.current = onSaveProfile;

  const handleLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('error', 'Unggah berkas gambar (PNG/JPG).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxSize = 180;
        const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/png');
          setForm((prev) => ({ ...prev, logoDataUrl: dataUrl }));
          notify('success', 'Logo sekolah dimuat dan akan tersimpan otomatis.');
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  useEffect(() => {
    const serialized = JSON.stringify(form);
    if (serialized === lastSavedJsonRef.current) return;
    setSaveStatus('pending');
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void (async () => {
        setSaveStatus('saving');
        const res = await onSaveRef.current({ letterhead: form }, { silent: true });
        if (res !== false) {
          lastSavedJsonRef.current = serialized;
          setLastSavedAt(new Date().toISOString());
          setSaveStatus('saved');
        } else {
          setSaveStatus('error');
        }
      })();
    }, 1500);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [form]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSaving(true);
    setSaveStatus('saving');
    try {
      const res = await onSaveProfile({ letterhead: form });
      if (res !== false) {
        lastSavedJsonRef.current = JSON.stringify(form);
        setLastSavedAt(new Date().toISOString());
        setSaveStatus('saved');
      } else {
        setSaveStatus('error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleBackupJson = () => {
    const personalBackup = {
      exportedAt: new Date().toISOString(),
      teacher: {
        uid: user.uid,
        fullName: user.fullName,
        email: user.email,
        nip: user.nip,
        schoolName: user.schoolName,
      },
      classes: snapshot.classes.filter((c) => c.ownerId === user.uid),
      students: snapshot.students.filter((s) => s.ownerId === user.uid),
      learningObjectives: snapshot.learningObjectives.filter((t) => t.ownerId === user.uid),
      attendance: snapshot.attendance.filter((a) => a.ownerId === user.uid),
      grades: snapshot.grades.filter((g) => g.ownerId === user.uid),
      journals: snapshot.journals.filter((j) => j.ownerId === user.uid),
    };
    downloadJsonFile(
      `edulog_backup_${user.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`,
      personalBackup,
    );
    notify('success', 'Cadangan data pribadi (JSON) berhasil diunduh.');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Kop Surat & Identitas Cetak F4
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pengaturan ini akan muncul otomatis di seluruh dokumen cetak (Absensi, Nilai, Jurnal,
            dan Rekap Gabungan).
          </p>
        </div>

        {/* Logo Upload */}
        <div className="flex flex-wrap items-center gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80">
          {form.logoDataUrl ? (
            <img
              src={form.logoDataUrl}
              alt="Logo sekolah"
              className="w-16 h-16 object-contain rounded-lg bg-white p-1 border border-slate-200"
            />
          ) : (
            <div className="w-16 h-16 rounded-lg bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-display font-extrabold text-lg flex items-center justify-center">
              LOGO
            </div>
          )}
          <div className="flex-1 min-w-[180px] space-y-1.5">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Logo Sekolah / Daerah (PNG atau JPG)
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                <Upload className="w-3.5 h-3.5" />
                Unggah Logo
                <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
              </label>
              {form.logoDataUrl && (
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, logoDataUrl: '' }))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Hapus
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Nama Dinas / Yayasan</label>
            <input
              value={form.agencyName}
              onChange={(e) => setForm({ ...form, agencyName: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Nama Sekolah</label>
            <input
              value={form.schoolName}
              onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Alamat Lengkap Sekolah</label>
            <input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Telepon</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Email Sekolah</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="info@sekolah.sch.id"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Kota (Titimangsa)</label>
            <input
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Nama Kepala Sekolah</label>
            <input
              value={form.headmasterName}
              onChange={(e) => setForm({ ...form, headmasterName: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">NIP Kepala Sekolah</label>
            <input
              value={form.headmasterNip}
              onChange={(e) => setForm({ ...form, headmasterNip: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Nama Guru Mapel</label>
            <input
              value={form.teacherName}
              onChange={(e) => setForm({ ...form, teacherName: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">NIP Guru Mapel</label>
            <input
              value={form.teacherNip}
              onChange={(e) => setForm({ ...form, teacherNip: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Kop Surat'}
          </button>
          <AutoSaveIndicator status={saveStatus} lastSavedAt={lastSavedAt} />
        </div>
      </form>

      {/* Live Mini Preview + Backup */}
      <div className="lg:col-span-5 space-y-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Pratinjau Kop Surat
          </h3>
          <div className="bg-white text-slate-900 border border-slate-200 rounded-xl p-4">
            <div className="flex items-center gap-3 pb-3 border-b-2 border-slate-900">
              {form.logoDataUrl ? (
                <img src={form.logoDataUrl} alt="Logo" className="w-12 h-12 object-contain shrink-0" />
              ) : (
                <div className="w-12 h-12 rounded border border-slate-300 flex items-center justify-center text-[10px] font-bold text-slate-400 shrink-0">
                  LOGO
                </div>
              )}
              <div className="flex-1 text-center leading-tight">
                <div className="text-[11px] font-semibold uppercase tracking-wide">
                  {form.agencyName}
                </div>
                <div className="text-sm font-extrabold uppercase mt-0.5">{form.schoolName}</div>
                <div className="text-[10px] text-slate-600 mt-0.5">{form.address}</div>
                <div className="text-[10px] text-slate-600">
                  Telp. {form.phone}
                  {form.email ? ` · Email: ${form.email}` : ''}
                </div>
              </div>
            </div>
            <div className="pt-4 grid grid-cols-2 gap-4 text-[10px]">
              <div className="text-center">
                <div>Mengetahui,</div>
                <div>Kepala Sekolah</div>
                <div className="h-8" />
                <div className="font-bold underline">{form.headmasterName}</div>
                <div className="font-mono">NIP. {form.headmasterNip || '-'}</div>
              </div>
              <div className="text-center">
                <div>{form.city}, 18 Desember 2026</div>
                <div>Guru Mata Pelajaran</div>
                <div className="h-8" />
                <div className="font-bold underline">{form.teacherName}</div>
                <div className="font-mono">NIP. {form.teacherNip || '-'}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Cadangan Data Pribadi Guru
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Unduh seluruh data kelas, siswa, TP, nilai, kehadiran, dan jurnal Anda sebagai berkas
            JSON lokal.
          </p>
          <button
            onClick={handleBackupJson}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Unduh Backup JSON
          </button>

          {mode === 'demo' && onResetDemo && (
            <button
              onClick={onResetDemo}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Data Demo ke Awal
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
