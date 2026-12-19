import { useState, type FormEvent } from 'react';
import {
  Users,
  UserCheck,
  Clock3,
  Layers,
  Check,
  Ban,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {
  formatDateIndo,
  type AppDataSnapshot,
  type GlobalSettings,
  type RegistrationMode,
  type UserProfile,
  type UserRole,
  type AccountStatus,
} from '../types/edulog';

interface AdminViewProps {
  snapshot: AppDataSnapshot;
  currentUser: UserProfile;
  onUpdateTeacherStatus: (uid: string, status: AccountStatus) => Promise<void>;
  onUpdateTeacherRole: (uid: string, role: UserRole) => Promise<void>;
  onSaveGlobalSettings: (settings: GlobalSettings) => Promise<void>;
}

export function AdminView({
  snapshot,
  currentUser,
  onUpdateTeacherStatus,
  onUpdateTeacherRole,
  onSaveGlobalSettings,
}: AdminViewProps) {
  const [section, setSection] = useState<'teachers' | 'settings' | 'logs'>('teachers');
  const [regMode, setRegMode] = useState<RegistrationMode>(snapshot.settings.registrationMode);
  const [defF, setDefF] = useState(snapshot.settings.defaultFormativeWeight);
  const [defS, setDefS] = useState(snapshot.settings.defaultSummativeWeight);
  const [defKktp, setDefKktp] = useState(snapshot.settings.defaultKktp);
  const [announcement, setAnnouncement] = useState(snapshot.settings.announcement);
  const [defAgency, setDefAgency] = useState(snapshot.settings.defaultAgencyName);
  const [defSchool, setDefSchool] = useState(snapshot.settings.defaultSchoolName);
  const [defAddr, setDefAddr] = useState(snapshot.settings.defaultAddress);

  const activeCount = snapshot.users.filter((u) => u.status === 'active').length;
  const pendingCount = snapshot.users.filter((u) => u.status === 'pending').length;

  const submitSettings = async (e: FormEvent) => {
    e.preventDefault();
    await onSaveGlobalSettings({
      registrationMode: regMode,
      defaultFormativeWeight: Number(defF) || 40,
      defaultSummativeWeight: Number(defS) || 60,
      defaultKktp: Number(defKktp) || 75,
      announcement: announcement.trim(),
      defaultAgencyName: defAgency.trim(),
      defaultSchoolName: defSchool.trim(),
      defaultAddress: defAddr.trim(),
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-6">
      {/* Admin KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Guru', val: snapshot.users.length, icon: Users, color: 'text-indigo-600' },
          { label: 'Akun Aktif', val: activeCount, icon: UserCheck, color: 'text-emerald-600' },
          { label: 'Menunggu Approval', val: pendingCount, icon: Clock3, color: 'text-amber-600' },
          { label: 'Total Kelas Sistem', val: snapshot.classes.length, icon: Layers, color: 'text-sky-600' },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2"
            >
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>{k.label}</span>
                <Icon className={`w-4 h-4 ${k.color}`} />
              </div>
              <div className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums">
                {k.val}
              </div>
            </div>
          );
        })}
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl w-fit">
        {(
          [
            { id: 'teachers', label: 'Manajemen Guru' },
            { id: 'settings', label: 'Pengaturan Global' },
            { id: 'logs', label: `Audit Log (${snapshot.auditLogs.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setSection(tab.id)}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              section === tab.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {section === 'teachers' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 font-semibold text-left">
                <tr>
                  <th className="py-3 px-5">Guru</th>
                  <th className="py-3 px-4">Sekolah & Mapel</th>
                  <th className="py-3 px-4">Kelengkapan</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {snapshot.users.map((u) => {
                  const ownCls = snapshot.classes.filter((c) => c.ownerId === u.uid).length;
                  const ownStu = snapshot.students.filter((s) => s.ownerId === u.uid).length;
                  const ownJrn = snapshot.journals.filter((j) => j.ownerId === u.uid).length;
                  const completeness = Math.min(
                    100,
                    (ownCls > 0 ? 35 : 0) + (ownStu > 0 ? 35 : 0) + (ownJrn > 0 ? 30 : 0),
                  );
                  return (
                    <tr key={u.uid}>
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-slate-900 dark:text-white">{u.fullName}</div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {u.schoolName}
                        </div>
                        <div className="text-slate-500">
                          {u.educationLevel} · {u.subject || '-'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs tabular-nums">
                        <div className="w-28 bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden mb-1">
                          <div
                            className="bg-emerald-600 h-full rounded-full"
                            style={{ width: `${completeness}%` }}
                          />
                        </div>
                        <span className="text-slate-500">
                          {ownCls} kelas · {ownStu} siswa · {ownJrn} jurnal
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          value={u.role}
                          disabled={u.uid === currentUser.uid}
                          onChange={(e) => onUpdateTeacherRole(u.uid, e.target.value as UserRole)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold disabled:opacity-60"
                        >
                          <option value="guru">Guru</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-bold capitalize">
                        <span
                          className={
                            u.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : u.status === 'pending'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                          }
                        >
                          {u.status === 'active'
                            ? 'Aktif'
                            : u.status === 'pending'
                              ? 'Pending'
                              : 'Suspended'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {u.status !== 'active' && (
                            <button
                              onClick={() => onUpdateTeacherStatus(u.uid, 'active')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" /> Setujui
                            </button>
                          )}
                          {u.status === 'active' && u.uid !== currentUser.uid && (
                            <button
                              onClick={() => onUpdateTeacherStatus(u.uid, 'suspended')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" /> Suspend
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'settings' && (
        <form
          onSubmit={submitSettings}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 max-w-2xl"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-indigo-600" />
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Pengaturan Global Sistem
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1.5">Mode Registrasi Guru Baru</label>
              <select
                value={regMode}
                onChange={(e) => setRegMode(e.target.value as RegistrationMode)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="approval">Perlu Persetujuan Admin (status pending)</option>
                <option value="auto">Otomatis Aktif setelah mendaftar</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Bobot Formatif Default (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={defF}
                onChange={(e) => setDefF(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Bobot Sumatif Default (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={defS}
                onChange={(e) => setDefS(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">KKTP Default</label>
              <input
                type="number"
                min={0}
                max={100}
                value={defKktp}
                onChange={(e) => setDefKktp(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Pengumuman Internal</label>
              <textarea
                rows={3}
                value={announcement}
                onChange={(e) => setAnnouncement(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Kop Surat Default — Dinas/Yayasan</label>
              <input
                value={defAgency}
                onChange={(e) => setDefAgency(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Nama Sekolah Default</label>
              <input
                value={defSchool}
                onChange={(e) => setDefSchool(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Alamat Default</label>
              <input
                value={defAddr}
                onChange={(e) => setDefAddr(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Simpan Pengaturan Global
          </button>
        </form>
      )}

      {section === 'logs' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {snapshot.auditLogs.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">Belum ada aktivitas tercatat.</p>
            ) : (
              snapshot.auditLogs.map((log) => (
                <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {log.actorName}{' '}
                      <span className="font-mono font-medium text-indigo-600 dark:text-indigo-400">
                        [{log.action}]
                      </span>{' '}
                      {log.target && <span className="text-slate-500">→ {log.target}</span>}
                    </div>
                    {log.details && <p className="text-slate-600 dark:text-slate-400">{log.details}</p>}
                  </div>
                  <span className="font-mono text-slate-400 shrink-0 tabular-nums">
                    {formatDateIndo(log.createdAt)} · {log.createdAt.slice(11, 16)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
