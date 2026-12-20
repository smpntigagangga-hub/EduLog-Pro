import { useState } from 'react';
import { Code2, ExternalLink, Mail, Pencil, Phone, School } from 'lucide-react';
import { isSafeImageSrc, isSafeUrl, type GlobalSettings } from '../types/edulog';

interface DeveloperCardProps {
  settings: GlobalSettings;
  compact?: boolean;
  canEdit?: boolean;
  onEdit?: () => void;
}

export function DeveloperCard({
  settings,
  compact = false,
  canEdit = false,
  onEdit,
}: DeveloperCardProps) {
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);

  const name = settings.developerName?.trim() || 'Indra Kusuma, M.Pd.';
  const role = settings.developerRole?.trim() || 'Guru & Pengembang Aplikasi';
  const school = settings.developerSchool?.trim() || settings.defaultSchoolName || 'SMP Negeri 1 Nusantara';
  const email = settings.developerEmail?.trim() || '';
  const phone = settings.developerPhone?.trim() || '';
  const website = settings.developerWebsite?.trim() || '';
  const bio =
    settings.developerBio?.trim() ||
    'Berdedikasi menghadirkan perangkat administrasi pendidikan digital yang praktis, rapi, dan ramah digunakan oleh guru di seluruh Indonesia.';
  const photoUrl = settings.developerPhotoUrl?.trim() || '';
  const imgFailed = failedPhotoUrl === photoUrl;
  const hasValidPhoto = Boolean(photoUrl && isSafeImageSrc(photoUrl) && !imgFailed);
  const hasValidWebsite = Boolean(website && isSafeUrl(website));

  const initials = name
    .replace(/,.*$/, '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  return (
    <section
      id="pengembang"
      className={`relative overflow-hidden rounded-2xl border border-indigo-200/80 dark:border-indigo-800/70 bg-gradient-to-br from-indigo-50 via-sky-50/90 to-emerald-50/90 dark:from-indigo-950/60 dark:via-slate-900 dark:to-emerald-950/40 ${
        compact ? 'p-5' : 'p-6 sm:p-7'
      }`}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0 flex-1">
          {hasValidPhoto ? (
            <img
              src={photoUrl}
              alt={`Foto pengembang ${name}`}
              referrerPolicy="no-referrer"
              onError={() => setFailedPhotoUrl(photoUrl)}
              className={`${
                compact ? 'w-14 h-14' : 'w-16 h-16 sm:w-20 sm:h-20'
              } rounded-2xl object-cover shrink-0 ring-2 ring-white dark:ring-slate-800 shadow-sm bg-indigo-100 dark:bg-indigo-900/40`}
            />
          ) : (
            <div
              className={`${
                compact ? 'w-14 h-14 text-lg' : 'w-16 h-16 sm:w-20 sm:h-20 text-xl sm:text-2xl'
              } rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-sky-500 text-white font-display font-extrabold flex items-center justify-center shrink-0 shadow-sm`}
            >
              {initials || <Code2 className="w-7 h-7" />}
            </div>
          )}

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
              <span>Pengembang Aplikasi</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-700 dark:text-emerald-300">{role}</span>
            </div>
            <h2
              className={`font-display font-extrabold text-slate-900 dark:text-white tracking-tight ${
                compact ? 'text-base sm:text-lg' : 'text-xl sm:text-2xl'
              }`}
            >
              {name}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              {bio}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <School className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>{school}</span>
              </span>
              {email && (
                <a
                  href={`mailto:${email}`}
                  className="inline-flex items-center gap-1.5 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors"
                >
                  <Mail className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span className="truncate">{email}</span>
                </a>
              )}
              {phone && (
                <a
                  href={`tel:${phone.replace(/[^+\d]/g, '')}`}
                  className="inline-flex items-center gap-1.5 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors tabular-nums"
                >
                  <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{phone}</span>
                </a>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasValidWebsite && (
            <a
              href={website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-700 hover:to-sky-700 text-white text-xs font-semibold shadow-sm transition-all cursor-pointer whitespace-nowrap"
            >
              <span>Kunjungi Tautan</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {canEdit && onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white/90 dark:bg-slate-900/90 hover:bg-indigo-100/70 dark:hover:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit di Admin</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
