import type {
  AdminDocStatus,
  CalendarEvent,
  CalendarEventCategory,
  CurriculumPlan,
  EffectiveWeekMonthOverride,
  EffectiveWeekPlan,
  LearningObjective,
  LessonPlan,
  ScheduleSlot,
  SchoolCalendar,
  StudentGrade,
  TeachingJournal,
  TeachingSchedule,
  UserProfile,
} from '../types/edulog';

export const DEFAULT_SCHOOL_ID = 'school_default';

export function resolveSchoolId(user?: Pick<UserProfile, 'schoolId'> | null): string {
  const raw = user?.schoolId?.trim();
  if (raw && /^[a-zA-Z0-9_-]{1,80}$/.test(raw)) return raw;
  return DEFAULT_SCHOOL_ID;
}

export const ADMIN_STATUS_META: Record<
  AdminDocStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  not_created: {
    label: 'Belum dibuat',
    badgeClass: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    dotClass: 'bg-slate-400',
  },
  draft: {
    label: 'Draf',
    badgeClass: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
    dotClass: 'bg-amber-500',
  },
  review: {
    label: 'Perlu diperiksa',
    badgeClass: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
    dotClass: 'bg-sky-500',
  },
  final: {
    label: 'Final',
    badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
    dotClass: 'bg-emerald-500',
  },
  needs_update: {
    label: 'Perlu diperbarui',
    badgeClass: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
    dotClass: 'bg-rose-500',
  },
};

export const CALENDAR_CATEGORY_META: Record<
  CalendarEventCategory,
  { label: string; chipClass: string; hex: string }
> = {
  libur: {
    label: 'Hari Libur',
    chipClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900',
    hex: '#DC2626',
  },
  kegiatan_sekolah: {
    label: 'Kegiatan Sekolah',
    chipClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900',
    hex: '#0284C7',
  },
  asesmen: {
    label: 'Asesmen',
    chipClass: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900',
    hex: '#7C3AED',
  },
  ujian: {
    label: 'Ujian / SAS',
    chipClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
    hex: '#D97706',
  },
  kegiatan_khusus: {
    label: 'Kegiatan Khusus',
    chipClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-900',
    hex: '#0D9488',
  },
  pribadi: {
    label: 'Agenda Pribadi',
    chipClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
    hex: '#059669',
  },
};

export const INDO_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const INDO_DAYS = [
  { id: 1, label: 'Senin', short: 'Sen' },
  { id: 2, label: 'Selasa', short: 'Sel' },
  { id: 3, label: 'Rabu', short: 'Rab' },
  { id: 4, label: 'Kamis', short: 'Kam' },
  { id: 5, label: 'Jumat', short: 'Jum' },
  { id: 6, label: 'Sabtu', short: 'Sab' },
  { id: 7, label: 'Minggu', short: 'Min' },
];

export function formatMonthKeyIndo(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${INDO_MONTHS[m - 1]} ${y}`;
}

export function getIsoWeekday(date: Date): number {
  const d = date.getDay();
  return d === 0 ? 7 : d; // 1=Mon .. 7=Sun
}

export function parseYmdUtc(ymd: string): Date | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toYmdUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isDateInEvent(ymd: string, ev: Pick<CalendarEvent, 'startDate' | 'endDate'>): boolean {
  return ymd >= ev.startDate && ymd <= (ev.endDate || ev.startDate);
}

export interface EffectiveWeekMonthRow {
  monthKey: string;
  monthLabel: string;
  calendarDaysInRange: number;
  calendarWeeks: number; // number of week buckets overlapping school days in range
  totalSchoolDays: number;
  holidayDays: number;
  effectiveDays: number;
  autoIneffectiveWeeks: number;
  autoEffectiveWeeks: number;
  ineffectiveWeeks: number;
  effectiveWeeks: number;
  isManualOverride: boolean;
  jp: number;
  meetings: number;
  impactedEvents: string[];
  autoExplanation: string;
  note: string;
}

export interface EffectiveWeekCalculationResult {
  rows: EffectiveWeekMonthRow[];
  totalCalendarWeeks: number;
  totalIneffectiveWeeks: number;
  totalEffectiveWeeks: number;
  totalEffectiveDays: number;
  totalJp: number;
  totalMeetings: number;
  holidayCountInRange: number;
  assessmentEventCount: number;
}

/**
 * Calculates effective weeks day-by-day from an official school calendar.
 * Crucially, ONE holiday day in a week does NOT automatically turn the entire week ineffective:
 * a week is counted ineffective only when >= 60% of its scheduled school days in that month
 * are blocked by calendar events flagged `affectsEffectiveWeek: true`.
 * Fractional ineffective/effective days are surfaced transparently and can be overridden manually.
 */
export function calculateEffectiveWeeksFromCalendar(
  calendar: Pick<SchoolCalendar, 'startDate' | 'endDate' | 'schoolDays' | 'events'> | null,
  overrides: EffectiveWeekMonthOverride[],
  jpPerWeek: number,
  meetingsPerWeek: number,
  customSchoolDays?: number[],
): EffectiveWeekCalculationResult {
  if (!calendar) {
    return {
      rows: [],
      totalCalendarWeeks: 0,
      totalIneffectiveWeeks: 0,
      totalEffectiveWeeks: 0,
      totalEffectiveDays: 0,
      totalJp: 0,
      totalMeetings: 0,
      holidayCountInRange: 0,
      assessmentEventCount: 0,
    };
  }

  const start = parseYmdUtc(calendar.startDate);
  const end = parseYmdUtc(calendar.endDate);
  if (!start || !end || end < start) {
    return {
      rows: [],
      totalCalendarWeeks: 0,
      totalIneffectiveWeeks: 0,
      totalEffectiveWeeks: 0,
      totalEffectiveDays: 0,
      totalJp: 0,
      totalMeetings: 0,
      holidayCountInRange: 0,
      assessmentEventCount: 0,
    };
  }

  const schoolDaySet = new Set(
    customSchoolDays && customSchoolDays.length > 0
      ? customSchoolDays
      : calendar.schoolDays.length > 0
        ? calendar.schoolDays
        : [1, 2, 3, 4, 5],
  );
  const activeDaysPerWeek = Math.max(1, schoolDaySet.size);
  const overrideMap = new Map(overrides.map((o) => [o.monthKey, o]));

  // Group dates by monthKey, and inside each month by Monday-based week index
  interface MonthBucket {
    monthKey: string;
    calendarDays: number;
    schoolDays: number;
    blockedDays: number;
    events: Set<string>;
    weekBuckets: Map<string, { school: number; blocked: number }>;
  }

  const buckets = new Map<string, MonthBucket>();
  const blockingEvents = (calendar.events || []).filter((e) => e.affectsEffectiveWeek);

  const cursor = new Date(start.getTime());
  while (cursor <= end) {
    const ymd = toYmdUtc(cursor);
    const monthKey = ymd.slice(0, 7);
    let bucket = buckets.get(monthKey);
    if (!bucket) {
      bucket = {
        monthKey,
        calendarDays: 0,
        schoolDays: 0,
        blockedDays: 0,
        events: new Set(),
        weekBuckets: new Map(),
      };
      buckets.set(monthKey, bucket);
    }

    bucket.calendarDays += 1;
    const weekday = getIsoWeekday(cursor);
    // Compute ISO Monday date as week key within this month
    const monday = new Date(cursor.getTime());
    monday.setUTCDate(monday.getUTCDate() - (weekday - 1));
    const weekKey = toYmdUtc(monday);

    if (schoolDaySet.has(weekday)) {
      let wb = bucket.weekBuckets.get(weekKey);
      if (!wb) {
        wb = { school: 0, blocked: 0 };
        bucket.weekBuckets.set(weekKey, wb);
      }
      wb.school += 1;
      bucket.schoolDays += 1;

      const matched = blockingEvents.filter((ev) => isDateInEvent(ymd, ev));
      if (matched.length > 0) {
        wb.blocked += 1;
        bucket.blockedDays += 1;
        matched.forEach((ev) => bucket!.events.add(ev.title));
      }
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  const rows: EffectiveWeekMonthRow[] = [];
  for (const bucket of Array.from(buckets.values()).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey),
  )) {
    const effectiveDays = Math.max(0, bucket.schoolDays - bucket.blockedDays);
    // Calendar weeks = weighted by active school days (rounded to 1 decimal or clean integer)
    const calendarWeeks = Math.round((bucket.schoolDays / activeDaysPerWeek) * 10) / 10;

    // Smart week-level check: a week is counted as ineffective only if >=60% of its scheduled school days
    // in this month are blocked by events marked affectsEffectiveWeek
    let fullIneffectiveCount = 0;
    bucket.weekBuckets.forEach((wb) => {
      if (wb.school > 0 && wb.blocked / wb.school >= 0.6) {
        fullIneffectiveCount += Math.round((wb.school / activeDaysPerWeek) * 10) / 10;
      }
    });
    const autoIneffectiveWeeks = Math.min(
      calendarWeeks,
      Math.round(fullIneffectiveCount * 10) / 10,
    );
    const autoEffectiveWeeks = Math.max(
      0,
      Math.round((calendarWeeks - autoIneffectiveWeeks) * 10) / 10,
    );

    const ov = overrideMap.get(bucket.monthKey);
    const hasManualIneff =
      ov?.manualIneffectiveWeeks !== null &&
      ov?.manualIneffectiveWeeks !== undefined &&
      Number.isFinite(ov.manualIneffectiveWeeks);
    const hasManualEff =
      ov?.manualEffectiveWeeks !== null &&
      ov?.manualEffectiveWeeks !== undefined &&
      Number.isFinite(ov.manualEffectiveWeeks);

    const ineffectiveWeeks = hasManualIneff
      ? Math.max(0, Number(ov!.manualIneffectiveWeeks))
      : autoIneffectiveWeeks;
    const effectiveWeeks = hasManualEff
      ? Math.max(0, Number(ov!.manualEffectiveWeeks))
      : hasManualIneff
        ? Math.max(0, Math.round((calendarWeeks - ineffectiveWeeks) * 10) / 10)
        : autoEffectiveWeeks;

    const impactedEvents = Array.from(bucket.events);
    const autoExplanation = `${bucket.schoolDays} hari belajar terjadwal (${activeDaysPerWeek} hari/minggu), ${bucket.blockedDays} hari terhalang agenda tidak efektif → ${effectiveDays} hari efektif. Minggu dianggap tidak efektif bila ≥60% hari belajarnya terhalang.`;

    rows.push({
      monthKey: bucket.monthKey,
      monthLabel: formatMonthKeyIndo(bucket.monthKey),
      calendarDaysInRange: bucket.calendarDays,
      calendarWeeks,
      totalSchoolDays: bucket.schoolDays,
      holidayDays: bucket.blockedDays,
      effectiveDays,
      autoIneffectiveWeeks,
      autoEffectiveWeeks,
      ineffectiveWeeks,
      effectiveWeeks,
      isManualOverride: hasManualIneff || hasManualEff,
      jp: Math.round(effectiveWeeks * Math.max(0, jpPerWeek)),
      meetings: Math.round(effectiveWeeks * Math.max(0, meetingsPerWeek)),
      impactedEvents,
      autoExplanation,
      note:
        ov?.note ||
        (impactedEvents.length > 0 ? impactedEvents.join('; ') : 'Minggu belajar normal'),
    });
  }

  const totalCalendarWeeks = Math.round(rows.reduce((s, r) => s + r.calendarWeeks, 0) * 10) / 10;
  const totalIneffectiveWeeks =
    Math.round(rows.reduce((s, r) => s + r.ineffectiveWeeks, 0) * 10) / 10;
  const totalEffectiveWeeks =
    Math.round(rows.reduce((s, r) => s + r.effectiveWeeks, 0) * 10) / 10;
  const totalEffectiveDays = rows.reduce((s, r) => s + r.effectiveDays, 0);
  const totalJp = rows.reduce((s, r) => s + r.jp, 0);
  const totalMeetings = rows.reduce((s, r) => s + r.meetings, 0);

  const holidayCountInRange = (calendar.events || []).filter(
    (e) =>
      e.category === 'libur' &&
      e.endDate >= calendar.startDate &&
      e.startDate <= calendar.endDate,
  ).length;
  const assessmentEventCount = (calendar.events || []).filter(
    (e) =>
      (e.category === 'asesmen' || e.category === 'ujian') &&
      e.endDate >= calendar.startDate &&
      e.startDate <= calendar.endDate,
  ).length;

  return {
    rows,
    totalCalendarWeeks,
    totalIneffectiveWeeks,
    totalEffectiveWeeks,
    totalEffectiveDays,
    totalJp,
    totalMeetings,
    holidayCountInRange,
    assessmentEventCount,
  };
}

export interface ScheduleConflict {
  id: string;
  slotAId: string;
  slotBId: string;
  dayOfWeek: number;
  type: 'class' | 'room' | 'teacher';
  message: string;
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '').split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return h * 60 + m;
}

export function splitScheduleTeachers(teacherName?: string): string[] {
  if (!teacherName) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  teacherName
    .split(/\s*\/\s*/)
    .map((t) => t.trim())
    .filter(Boolean)
    .forEach((name) => {
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(name);
      }
    });
  return out;
}

export function detectScheduleConflicts(slots: ScheduleSlot[]): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  for (let i = 0; i < slots.length; i += 1) {
    for (let j = i + 1; j < slots.length; j += 1) {
      const a = slots[i];
      const b = slots[j];
      if (a.dayOfWeek !== b.dayOfWeek) continue;
      const aStart = timeToMinutes(a.startTime);
      const aEnd = timeToMinutes(a.endTime);
      const bStart = timeToMinutes(b.startTime);
      const bEnd = timeToMinutes(b.endTime);
      if (aStart < 0 || aEnd <= aStart || bStart < 0 || bEnd <= bStart) continue;
      const overlaps = aStart < bEnd && bStart < aEnd;
      if (!overlaps) continue;

      const dayLabel = INDO_DAYS.find((d) => d.id === a.dayOfWeek)?.label || `Hari ${a.dayOfWeek}`;

      if (a.className && b.className && a.className.trim().toLowerCase() === b.className.trim().toLowerCase()) {
        conflicts.push({
          id: `cls_${a.id}_${b.id}`,
          slotAId: a.id,
          slotBId: b.id,
          dayOfWeek: a.dayOfWeek,
          type: 'class',
          message: `Bentrok kelas ${a.className} pada ${dayLabel} (${a.startTime}–${a.endTime} & ${b.startTime}–${b.endTime}).`,
        });
      }
      if (a.room && b.room && a.room.trim() !== '' && a.room.trim().toLowerCase() === b.room.trim().toLowerCase()) {
        conflicts.push({
          id: `rm_${a.id}_${b.id}`,
          slotAId: a.id,
          slotBId: b.id,
          dayOfWeek: a.dayOfWeek,
          type: 'room',
          message: `Bentrok ruang ${a.room} pada ${dayLabel} (${a.startTime}–${a.endTime} & ${b.startTime}–${b.endTime}).`,
        });
      }
      if (a.teacherName && b.teacherName && a.teacherName.trim() !== '' && b.teacherName.trim() !== '') {
        const isTeamCombinedSameSubject =
          (a.teacherName.includes('/') || b.teacherName.includes('/')) &&
          a.subject.trim().toLowerCase() === b.subject.trim().toLowerCase();
        if (
          !isTeamCombinedSameSubject &&
          a.teacherName.trim().toLowerCase() === b.teacherName.trim().toLowerCase()
        ) {
          conflicts.push({
            id: `tch_${a.id}_${b.id}`,
            slotAId: a.id,
            slotBId: b.id,
            dayOfWeek: a.dayOfWeek,
            type: 'teacher',
            message: `Bentrok guru ${a.teacherName} pada ${dayLabel} (${a.startTime}–${a.endTime} & ${b.startTime}–${b.endTime}).`,
          });
        }
      }
    }
  }
  return conflicts;
}

export interface TpUsageReport {
  hasGrades: boolean;
  gradedStudentCount: number;
  atpCount: number;
  rppCount: number;
  journalCount: number;
}

export function checkTpUsage(
  tpIds: string[],
  grades: StudentGrade[],
  curriculumPlans: CurriculumPlan[],
  lessonPlans: LessonPlan[],
  journals: TeachingJournal[],
): TpUsageReport {
  const idSet = new Set(tpIds);
  let gradedStudentCount = 0;
  for (const g of grades) {
    const scores = g.tpScores || {};
    let touched = false;
    for (const id of idSet) {
      const entry = scores[id];
      if (!entry) continue;
      const anyForm = Object.values(entry.formative || {}).some(
        (v) => typeof v === 'number' && Number.isFinite(v),
      );
      const anySum = Object.values(entry.summative || {}).some(
        (v) => typeof v === 'number' && Number.isFinite(v),
      );
      if (anyForm || anySum) {
        touched = true;
        break;
      }
    }
    if (touched) gradedStudentCount += 1;
  }

  const atpCount = curriculumPlans.filter(
    (p) => p.planType === 'atp' && !p.isArchived && (p.tpIds || []).some((id) => idSet.has(id)),
  ).length;
  const rppCount = lessonPlans.filter(
    (r) => !r.isArchived && (r.tpIds || []).some((id) => idSet.has(id)),
  ).length;
  const journalCount = journals.filter((j) => (j.tpIds || []).some((id) => idSet.has(id))).length;

  return {
    hasGrades: gradedStudentCount > 0,
    gradedStudentCount,
    atpCount,
    rppCount,
    journalCount,
  };
}

export interface AtpDiagnosticItem {
  level: 'warning' | 'info' | 'ok';
  message: string;
}

export function checkAtpDiagnostics(
  atp: CurriculumPlan | null,
  allTps: LearningObjective[],
  totalEffectiveJp: number | null,
  activeCalendarVersion: number | null,
): AtpDiagnosticItem[] {
  const items: AtpDiagnosticItem[] = [];
  if (!atp) return items;

  const atpTpIds = atp.tpIds || [];
  const tpMap = new Map(allTps.map((t) => [t.id, t]));
  const unmappedTps = allTps.filter((t) => !atpTpIds.includes(t.id));
  if (unmappedTps.length > 0) {
    items.push({
      level: 'info',
      message: `${unmappedTps.length} TP belum masuk ke urutan ATP ini (${unmappedTps
        .slice(0, 3)
        .map((t) => t.code)
        .join(', ')}${unmappedTps.length > 3 ? '...' : ''}).`,
    });
  }

  const missingJp = atpTpIds
    .filter((id) => tpMap.has(id))
    .filter((id) => {
      const alloc = atp.tpAllocations?.[id]?.jp ?? tpMap.get(id)?.timeAllocation ?? 0;
      return alloc <= 0;
    });
  if (missingJp.length > 0) {
    items.push({
      level: 'warning',
      message: `${missingJp.length} TP di dalam ATP belum memiliki alokasi waktu (JP).`,
    });
  }

  const totalAllocatedJp = atpTpIds.reduce((sum, id) => {
    const alloc = atp.tpAllocations?.[id]?.jp ?? tpMap.get(id)?.timeAllocation ?? 0;
    return sum + (Number.isFinite(alloc) ? alloc : 0);
  }, 0);

  if (totalEffectiveJp !== null && totalEffectiveJp > 0 && totalAllocatedJp > totalEffectiveJp) {
    items.push({
      level: 'warning',
      message: `Total alokasi ATP (${totalAllocatedJp} JP) melebihi alokasi Minggu Efektif (${totalEffectiveJp} JP).`,
    });
  } else if (totalEffectiveJp !== null && totalEffectiveJp > 0 && atpTpIds.length > 0) {
    items.push({
      level: 'ok',
      message: `Alokasi waktu ATP (${totalAllocatedJp} JP dari ${totalEffectiveJp} JP efektif) seimbang.`,
    });
  }

  if (
    activeCalendarVersion !== null &&
    atp.calendarVersion !== undefined &&
    atp.calendarVersion < activeCalendarVersion
  ) {
    items.push({
      level: 'warning',
      message: `Kalender sekolah telah diperbarui ke versi ${activeCalendarVersion} (ATP dibuat pada versi ${atp.calendarVersion}). Periksa kembali distribusi bulan.`,
    });
  }

  return items;
}

export interface AdminModuleSummary {
  id: 'kalender' | 'minggu_efektif' | 'cp_tp_atp' | 'rpp' | 'jadwal';
  title: string;
  description: string;
  count: number;
  countLabel: string;
  status: AdminDocStatus;
}

export function computeAdminModuleSummaries(params: {
  activeCalendar: SchoolCalendar | null;
  effectiveWeeks: EffectiveWeekPlan[];
  cps: CurriculumPlan[];
  tps: LearningObjective[];
  atps: CurriculumPlan[];
  lessonPlans: LessonPlan[];
  schedules: TeachingSchedule[];
}): AdminModuleSummary[] {
  const { activeCalendar, effectiveWeeks, cps, tps, atps, lessonPlans, schedules } = params;
  const calVer = activeCalendar?.version ?? null;

  // 1. Kalender Pendidikan
  const calStatus: AdminDocStatus = !activeCalendar
    ? 'not_created'
    : activeCalendar.status === 'published'
      ? 'final'
      : 'draft';

  // 2. Rincian Minggu Efektif
  const latestRme = effectiveWeeks[0] || null;
  const rmeNeedsUpdate =
    latestRme !== null && calVer !== null && latestRme.calendarVersion < calVer;
  const rmeStatus: AdminDocStatus = !latestRme
    ? 'not_created'
    : rmeNeedsUpdate
      ? 'needs_update'
      : latestRme.status;

  // 3. CP, TP, ATP
  const activeAtps = atps.filter((a) => !a.isArchived);
  const atpNeedsUpdate = activeAtps.some(
    (a) => calVer !== null && a.calendarVersion !== undefined && a.calendarVersion < calVer,
  );
  const cpTpAtpCount = cps.filter((c) => !c.isArchived).length + tps.length + activeAtps.length;
  let cpTpAtpStatus: AdminDocStatus = 'not_created';
  if (cpTpAtpCount > 0) {
    if (atpNeedsUpdate) cpTpAtpStatus = 'needs_update';
    else if (activeAtps.some((a) => a.status === 'final') && cps.length > 0 && tps.length > 0) {
      cpTpAtpStatus = 'final';
    } else if (activeAtps.some((a) => a.status === 'review')) {
      cpTpAtpStatus = 'review';
    } else {
      cpTpAtpStatus = 'draft';
    }
  }

  // 4. RPP Modular
  const activeRpps = lessonPlans.filter((r) => !r.isArchived);
  const rppNeedsUpdate = activeRpps.some(
    (r) => r.status === 'needs_update' || (calVer !== null && r.calendarVersion !== undefined && r.calendarVersion < calVer),
  );
  let rppStatus: AdminDocStatus = 'not_created';
  if (activeRpps.length > 0) {
    if (rppNeedsUpdate) rppStatus = 'needs_update';
    else if (activeRpps.every((r) => r.status === 'final')) rppStatus = 'final';
    else if (activeRpps.some((r) => r.status === 'review')) rppStatus = 'review';
    else rppStatus = 'draft';
  }

  // 5. Jadwal Pelajaran
  let jadwalStatus: AdminDocStatus = 'not_created';
  if (schedules.length > 0) {
    if (schedules.some((s) => s.status === 'needs_update')) jadwalStatus = 'needs_update';
    else if (schedules.some((s) => s.status === 'final')) jadwalStatus = 'final';
    else if (schedules.some((s) => s.status === 'review')) jadwalStatus = 'review';
    else jadwalStatus = 'draft';
  }

  return [
    {
      id: 'kalender',
      title: 'Kalender Pendidikan',
      description: 'Kalender resmi bersama sekolah & agenda pribadi guru.',
      count: activeCalendar ? activeCalendar.events.length : 0,
      countLabel: activeCalendar ? `${activeCalendar.events.length} agenda · v${activeCalendar.version}` : 'Belum dibuat',
      status: calStatus,
    },
    {
      id: 'minggu_efektif',
      title: 'Rincian Minggu Efektif',
      description: 'Perhitungan otomatis hari/minggu efektif, JP, dan koreksi manual.',
      count: effectiveWeeks.length,
      countLabel: `${effectiveWeeks.length} dokumen`,
      status: rmeStatus,
    },
    {
      id: 'cp_tp_atp',
      title: 'CP, TP, dan ATP',
      description: 'Terhubung langsung dengan Bank TP Nilai, Jurnal & Nilai Rapot.',
      count: cpTpAtpCount,
      countLabel: `${cps.filter((c) => !c.isArchived).length} CP · ${tps.length} TP · ${activeAtps.length} ATP`,
      status: cpTpAtpStatus,
    },
    {
      id: 'rpp',
      title: 'RPP Modular',
      description: 'Modul ajar per pertemuan atau unit yang dapat digabung per semester.',
      count: activeRpps.length,
      countLabel: `${activeRpps.length} dokumen`,
      status: rppStatus,
    },
    {
      id: 'jadwal',
      title: 'Jadwal Pelajaran',
      description: 'Jadwal resmi sekolah & pribadi lengkap deteksi bentrok.',
      count: schedules.reduce((s, sch) => s + sch.slots.length, 0),
      countLabel: `${schedules.length} jadwal · ${schedules.reduce((s, sch) => s + sch.slots.length, 0)} jam`,
      status: jadwalStatus,
    },
  ];
}
