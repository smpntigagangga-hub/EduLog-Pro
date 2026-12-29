import ExcelJS from 'exceljs';
import {
  createSafeId,
  type CurriculumPlan,
  type EffectiveWeekPlan,
  type LearningMaterial,
  type LearningObjective,
  type RpmAtpLink,
  type SchoolCalendar,
  type Semester,
  type TpAtpMappingDoc,
} from '../types/edulog';
import {
  INDO_MONTHS,
  formatMonthKeyIndo,
  getIsoWeekday,
  isDateInEvent,
  parseYmdUtc,
  toYmdUtc,
} from './adminCalc';
import { getActiveTpsForMatrixRow } from './tpAtpPresets';

export type PromesAgendaCode =
  | 'MPLS'
  | 'ASTS'
  | 'ASAS'
  | 'ASAT'
  | 'UJN'
  | 'CM'
  | 'RAPOR'
  | 'LBR'
  | '';

export interface PromesCodeMeta {
  code: Exclude<PromesAgendaCode, ''>;
  label: string;
  cellClass: string;
  badgeClass: string;
  excelFill: string;
  excelFont: string;
}

export const AGENDA_CODE_META: Record<Exclude<PromesAgendaCode, ''>, PromesCodeMeta> = {
  MPLS: {
    code: 'MPLS',
    label: 'MPLS / Masa Pengenalan Lingkungan Sekolah',
    cellClass: 'bg-sky-100 text-sky-900 dark:bg-sky-950/70 dark:text-sky-200',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800',
    excelFill: 'FFE0F2FE',
    excelFont: 'FF075985',
  },
  ASTS: {
    code: 'ASTS',
    label: 'Asesmen Sumatif Tengah Semester (ASTS/PTS)',
    cellClass: 'bg-violet-100 text-violet-900 dark:bg-violet-950/70 dark:text-violet-200',
    badgeClass: 'bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-950/60 dark:text-violet-200 dark:border-violet-800',
    excelFill: 'FFEDE9FE',
    excelFont: 'FF5B21B6',
  },
  ASAS: {
    code: 'ASAS',
    label: 'Asesmen Sumatif Akhir Semester (ASAS/PAS)',
    cellClass: 'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
    excelFill: 'FFFEF3C7',
    excelFont: 'FF92400E',
  },
  ASAT: {
    code: 'ASAT',
    label: 'Asesmen Sumatif Akhir Tahun (ASAT/PAT)',
    cellClass: 'bg-orange-100 text-orange-900 dark:bg-orange-950/70 dark:text-orange-200',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-800',
    excelFill: 'FFFFEDD5',
    excelFont: 'FF9A3412',
  },
  UJN: {
    code: 'UJN',
    label: 'Ujian Sekolah / ANBK',
    cellClass: 'bg-fuchsia-100 text-fuchsia-900 dark:bg-fuchsia-950/70 dark:text-fuchsia-200',
    badgeClass: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200 dark:bg-fuchsia-950/60 dark:text-fuchsia-200 dark:border-fuchsia-800',
    excelFill: 'FFFAE8FF',
    excelFont: 'FF86198F',
  },
  CM: {
    code: 'CM',
    label: 'Class Meeting / Jeda Semester',
    cellClass: 'bg-teal-100 text-teal-900 dark:bg-teal-950/70 dark:text-teal-200',
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-800',
    excelFill: 'FFCCFBF1',
    excelFont: 'FF115E59',
  },
  RAPOR: {
    code: 'RAPOR',
    label: 'Pengolahan Nilai & Pembagian Rapor',
    cellClass: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
    excelFill: 'FFD1FAE5',
    excelFont: 'FF065F46',
  },
  LBR: {
    code: 'LBR',
    label: 'Libur Semester / Libur Nasional / Non-KBM',
    cellClass: 'bg-rose-100 text-rose-900 dark:bg-rose-950/70 dark:text-rose-200',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
    excelFill: 'FFFFE4E6',
    excelFont: 'FF9F1239',
  },
};

export interface ProtaItem {
  id: string;
  semester: Semester;
  code: string;
  materialScope: string;
  atpDescription: string;
  jp: number;
  isAssessment?: boolean;
  note: string;
}

export interface ProtaPromesPlan {
  id: string;
  ownerId: string;
  schoolId: string;
  academicYear: string;
  subject: string;
  gradeLevel: string;
  phase: string;
  items: ProtaItem[];
  /** Manual Promes cell overrides: itemId -> weekId -> JP */
  promesOverrides: Record<string, Record<string, number>>;
  notes?: string;
  updatedAt: string;
}

export interface PromesWeekSlot {
  id: string;
  weekKey: string; // Monday YMD
  monthKey: string; // YYYY-MM
  monthLabel: string;
  shortMonth: string;
  shortCode: string; // e.g. 'Jul1'
  weekIndexInMonth: number;
  isEffective: boolean;
  agendaCode: PromesAgendaCode;
  agendaTitle: string;
  blockedDays: number;
  shortHolidayTitles: string[];
  isManualAdjusted?: boolean;
}

export interface PromesMonthGroup {
  monthKey: string;
  monthLabel: string;
  shortMonth: string;
  weeks: PromesWeekSlot[];
}

export interface PromesWeekGridResult {
  semester: Semester;
  months: PromesMonthGroup[];
  weeks: PromesWeekSlot[];
  effectiveWeekCount: number;
  ineffectiveWeekCount: number;
  totalWeekCount: number;
  jpPerWeek: number;
  effectiveJpQuota: number;
  hasCalendar: boolean;
  hasRpePlan: boolean;
  isManualOverrideActive: boolean;
  calendarVersion: number | null;
  shortHolidayNotes: string[];
  assumptions: string[];
}

export interface PromesDistributionResult {
  matrix: Record<string, Record<string, number>>;
  rowTotals: Record<string, number>;
  weekTotals: Record<string, number>;
  totalProtaJp: number;
  totalPromesJp: number;
  effectiveJpQuota: number;
  jpPerWeek: number;
  overCapacityWeeks: Array<{
    weekId: string;
    shortCode: string;
    monthLabel: string;
    usedJp: number;
    maxJp: number;
  }>;
  unallocatedItems: Array<{
    itemId: string;
    code: string;
    targetJp: number;
    distributedJp: number;
    diff: number;
  }>;
  hasManualOverrides: boolean;
  isExactWithProta: boolean;
  isExactWithRpe: boolean;
}

const NON_KBM_BLOCK_PATTERN =
  /libur\s*(semester|akhir|awal|kenaikan|panjang|sekolah)|jeda\s*(semester|tengah)|mpls|matsama|asesmen\s*sumatif|sumatif\s*(tengah|akhir)|\b(sts|sas|pts|pas|ats|aas|us|usk|uan|anbk)\b|ujian\s*sekolah|penilaian\s*(tengah|akhir)|class\s*meeting|pembagian\s*rapor|\brapor\b/i;

function classifyAgendaCode(title: string, semester: Semester): Exclude<PromesAgendaCode, ''> {
  const t = (title || '').toLowerCase();
  if (/mpls|matsama|pengenalan\s*lingkungan/.test(t)) return 'MPLS';
  if (/tengah\s*semester|\b(asts|pts|ats)\b/.test(t)) return 'ASTS';
  if (/akhir\s*tahun|kenaikan|\b(asat|aas|pat)\b/.test(t)) return 'ASAT';
  if (/akhir\s*semester|\b(asas|pas|sas)\b/.test(t)) return semester === 'Genap' ? 'ASAT' : 'ASAS';
  if (/ujian\s*sekolah|\b(us|usk|uan|anbk)\b/.test(t)) return 'UJN';
  if (/class\s*meeting|jeda\s*semester|jeda\s*tengah/.test(t)) return 'CM';
  if (/rapor|pengolahan\s*nilai/.test(t)) return 'RAPOR';
  return 'LBR';
}

function getShortMonthIndo(monthKey: string): string {
  const m = Number(monthKey.split('-')[1]);
  if (!m || m < 1 || m > 12) return monthKey;
  return INDO_MONTHS[m - 1].slice(0, 3);
}

function resolveSemesterYears(academicYear: string): { startYear: number; endYear: number } {
  const match = (academicYear || '').match(/(\d{4})\s*\/\s*(\d{4})/);
  if (match) {
    return { startYear: Number(match[1]), endYear: Number(match[2]) };
  }
  const single = (academicYear || '').match(/(\d{4})/);
  const base = single ? Number(single[1]) : new Date().getFullYear();
  return { startYear: base, endYear: base + 1 };
}

function isEventBlocking(ev: SchoolCalendar['events'][number]): boolean {
  if (ev.affectsEffectiveWeek) return true;
  if (ev.category === 'libur' || ev.category === 'ujian') return true;
  if (
    ev.detailCategory === 'libur_nasional' ||
    ev.detailCategory === 'libur_keagamaan' ||
    ev.detailCategory === 'libur_daerah' ||
    ev.detailCategory === 'libur_sekolah' ||
    ev.detailCategory === 'pembagian_rapor' ||
    ev.detailCategory === 'ujian'
  ) {
    return true;
  }
  return false;
}

function isBlockAgenda(ev: SchoolCalendar['events'][number]): boolean {
  if (ev.category === 'ujian') return true;
  if (
    ev.detailCategory === 'libur_sekolah' ||
    ev.detailCategory === 'pembagian_rapor' ||
    ev.detailCategory === 'ujian'
  ) {
    return true;
  }
  return NON_KBM_BLOCK_PATTERN.test(`${ev.title || ''} ${ev.description || ''}`);
}

/**
 * Builds the exact Promes week grid for one semester synchronized 100% with
 * Rincian Pekan Efektif (RPE) rules:
 * - Ganjil: Juli–Desember, Genap: Januari–Juni
 * - ISO 8601 Thursday majority-day rule (zero double-counting across months)
 * - Ineffective week flags reflect calendar events AND any manual RPE overrides
 */
export function buildPromesWeekGrid(params: {
  academicYear: string;
  semester: Semester;
  calendar: SchoolCalendar | null;
  rpePlan: EffectiveWeekPlan | null;
  fallbackJpPerWeek?: number;
  fallbackSchoolDays?: number[];
}): PromesWeekGridResult {
  const { academicYear, semester, calendar, rpePlan } = params;
  const jpPerWeek = Math.max(0, rpePlan?.jpPerWeek ?? params.fallbackJpPerWeek ?? 0);
  const schoolDays =
    rpePlan?.schoolDays && rpePlan.schoolDays.length > 0
      ? rpePlan.schoolDays
      : calendar?.schoolDays && calendar.schoolDays.length > 0
        ? calendar.schoolDays
        : params.fallbackSchoolDays && params.fallbackSchoolDays.length > 0
          ? params.fallbackSchoolDays
          : [1, 2, 3, 4, 5];

  const schoolDaySet = new Set(schoolDays);
  const activeDaysPerWeek = Math.max(1, schoolDaySet.size);
  const dayThreshold = Math.min(3, Math.ceil(activeDaysPerWeek * 0.6));

  const { startYear, endYear } = resolveSemesterYears(calendar?.academicYear || academicYear);
  const calStart = calendar ? parseYmdUtc(calendar.startDate) : null;
  let semesterStart: Date;
  let semesterEnd: Date;

  if (semester === 'Ganjil') {
    const y = calStart && calStart.getUTCMonth() >= 5 ? calStart.getUTCFullYear() : startYear;
    semesterStart = new Date(Date.UTC(y, 6, 1)); // 1 Juli
    semesterEnd = new Date(Date.UTC(y, 11, 31)); // 31 Desember
  } else {
    const y = calStart && calStart.getUTCMonth() < 6 ? calStart.getUTCFullYear() : endYear;
    semesterStart = new Date(Date.UTC(y, 0, 1)); // 1 Januari
    semesterEnd = new Date(Date.UTC(y, 5, 30)); // 30 Juni
  }

  const monthKeys: string[] = [];
  const mc = new Date(semesterStart.getTime());
  while (mc <= semesterEnd) {
    const mk = toYmdUtc(mc).slice(0, 7);
    if (!monthKeys.includes(mk)) monthKeys.push(mk);
    mc.setUTCMonth(mc.getUTCMonth() + 1);
  }
  const monthKeySet = new Set(monthKeys);
  const monthMap = new Map<string, PromesWeekSlot[]>();
  monthKeys.forEach((mk) => monthMap.set(mk, []));

  const blockingEvents = (calendar?.events || []).filter(isEventBlocking);
  const firstMonday = new Date(semesterStart.getTime());
  const firstWd = getIsoWeekday(firstMonday);
  firstMonday.setUTCDate(firstMonday.getUTCDate() - (firstWd - 1));

  const endPlusPad = new Date(semesterEnd.getTime());
  endPlusPad.setUTCDate(endPlusPad.getUTCDate() + 6);

  const shortHolidayNotes: string[] = [];
  const cursor = new Date(firstMonday.getTime());
  while (cursor <= endPlusPad) {
    const thursday = new Date(cursor.getTime());
    thursday.setUTCDate(thursday.getUTCDate() + 3);
    const ownerMonthKey = toYmdUtc(thursday).slice(0, 7);

    if (monthKeySet.has(ownerMonthKey)) {
      const list = monthMap.get(ownerMonthKey)!;
      const weekIndexInMonth = list.length + 1;
      const shortMonth = getShortMonthIndo(ownerMonthKey);
      const monthLabel = formatMonthKeyIndo(ownerMonthKey);
      const weekKey = toYmdUtc(cursor);

      let blockedDays = 0;
      let hasBlock = false;
      const blockedEvents: SchoolCalendar['events'] = [];
      const seenEv = new Set<string>();
      const eventTitles = new Set<string>();

      for (let d = 0; d < 7; d++) {
        const dd = new Date(cursor.getTime());
        dd.setUTCDate(dd.getUTCDate() + d);
        const wd = getIsoWeekday(dd);
        const ymd = toYmdUtc(dd);
        if (schoolDaySet.has(wd)) {
          const matched = blockingEvents.filter((ev) => isDateInEvent(ymd, ev));
          if (matched.length > 0) {
            blockedDays += 1;
            matched.forEach((ev) => {
              eventTitles.add(ev.title);
              if (!seenEv.has(ev.id)) {
                seenEv.add(ev.id);
                blockedEvents.push(ev);
              }
              if (isBlockAgenda(ev)) hasBlock = true;
            });
          }
        }
      }

      const isIneffectiveAuto = Boolean(calendar) && (hasBlock || blockedDays >= dayThreshold);
      let agendaCode: PromesAgendaCode = '';
      let agendaTitle = '';
      let shortHolidayTitles: string[] = [];

      if (isIneffectiveAuto) {
        const preferred =
          blockedEvents.find((ev) => isBlockAgenda(ev)) || blockedEvents[0];
        agendaTitle = (preferred?.title || 'Agenda Non-KBM').trim();
        agendaCode = classifyAgendaCode(agendaTitle, semester);
      } else if (blockedDays > 0) {
        shortHolidayTitles = Array.from(eventTitles);
        shortHolidayNotes.push(
          `${monthLabel} M${weekIndexInMonth} (terpotong ${blockedDays} hari: ${shortHolidayTitles.join(', ')})`,
        );
      }

      list.push({
        id: `${ownerMonthKey}_W${weekIndexInMonth}`,
        weekKey,
        monthKey: ownerMonthKey,
        monthLabel,
        shortMonth,
        shortCode: `${shortMonth}${weekIndexInMonth}`,
        weekIndexInMonth,
        isEffective: !isIneffectiveAuto,
        agendaCode,
        agendaTitle,
        blockedDays,
        shortHolidayTitles,
      });
    }
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }

  // Apply manual overrides from RPE plan so Promes matches RPE 100%
  let isManualOverrideActive = false;
  const overrideMap = new Map((rpePlan?.monthOverrides || []).map((o) => [o.monthKey, o]));

  for (const mk of monthKeys) {
    const ov = overrideMap.get(mk);
    const slots = monthMap.get(mk)!;
    if (!ov || slots.length === 0) continue;

    let targetIneff: number | null = null;
    if (
      ov.manualIneffectiveWeeks !== null &&
      ov.manualIneffectiveWeeks !== undefined &&
      Number.isFinite(ov.manualIneffectiveWeeks)
    ) {
      targetIneff = Math.max(0, Math.min(slots.length, Math.round(Number(ov.manualIneffectiveWeeks))));
    } else if (
      ov.manualEffectiveWeeks !== null &&
      ov.manualEffectiveWeeks !== undefined &&
      Number.isFinite(ov.manualEffectiveWeeks)
    ) {
      targetIneff = Math.max(
        0,
        Math.min(slots.length, slots.length - Math.round(Number(ov.manualEffectiveWeeks))),
      );
    }

    if (targetIneff === null) continue;

    const currentIneff = slots.filter((s) => !s.isEffective).length;
    if (currentIneff === targetIneff) continue;

    isManualOverrideActive = true;
    if (targetIneff > currentIneff) {
      // Mark trailing effective weeks as non-effective (adjusted from RPE)
      let need = targetIneff - currentIneff;
      for (let i = slots.length - 1; i >= 0 && need > 0; i--) {
        if (slots[i].isEffective) {
          slots[i].isEffective = false;
          slots[i].agendaCode = 'LBR';
          slots[i].agendaTitle = ov.note?.trim() || 'Penyesuaian Minggu Tidak Efektif (RPE)';
          slots[i].isManualAdjusted = true;
          need -= 1;
        }
      }
    } else {
      // Re-enable manual/least-critical ineffective weeks
      let restore = currentIneff - targetIneff;
      for (let i = 0; i < slots.length && restore > 0; i++) {
        if (!slots[i].isEffective) {
          slots[i].isEffective = true;
          slots[i].agendaCode = '';
          slots[i].agendaTitle = '';
          slots[i].isManualAdjusted = true;
          restore -= 1;
        }
      }
    }
  }

  const months: PromesMonthGroup[] = monthKeys.map((mk) => ({
    monthKey: mk,
    monthLabel: formatMonthKeyIndo(mk),
    shortMonth: getShortMonthIndo(mk),
    weeks: monthMap.get(mk)!,
  }));

  const weeks = months.flatMap((m) => m.weeks);
  const effectiveWeekCount = weeks.filter((w) => w.isEffective).length;
  const ineffectiveWeekCount = weeks.length - effectiveWeekCount;
  const effectiveJpQuota = effectiveWeekCount * jpPerWeek;

  const assumptions: string[] = [];
  if (!calendar) {
    assumptions.push(
      `Kalender Pendidikan Semester ${semester} belum tersedia; seluruh ${weeks.length} minggu masehi diasumsikan efektif sampai Kaldik diterbitkan.`,
    );
  } else if ((calendar.events || []).length === 0) {
    assumptions.push(
      `Kalender Pendidikan Semester ${semester} belum memiliki agenda/libur; silakan lengkapi Kaldik agar minggu non-KBM (MPLS, ASTS, ASAS/ASAT, Libur) otomatis terblokir.`,
    );
  }
  if (!rpePlan) {
    assumptions.push(
      `Dokumen Minggu Efektif (RPE) Semester ${semester} belum disimpan; silakan atur JP/Minggu di tab Minggu Efektif agar kuota sinkron otomatis.`,
    );
  }
  if (jpPerWeek <= 0) {
    assumptions.push(
      `Alokasi JP/Minggu Semester ${semester} masih 0 JP. Isi JP/Minggu pada tab Minggu Efektif agar kuota JP terhitung.`,
    );
  }
  if (isManualOverrideActive) {
    assumptions.push(
      `Terdapat penyesuaian manual jumlah minggu pada RPE Semester ${semester} yang langsung diterapkan pada kolom Promes agar total JP tetap cocok 100%.`,
    );
  }

  return {
    semester,
    months,
    weeks,
    effectiveWeekCount,
    ineffectiveWeekCount,
    totalWeekCount: weeks.length,
    jpPerWeek,
    effectiveJpQuota,
    hasCalendar: Boolean(calendar),
    hasRpePlan: Boolean(rpePlan),
    isManualOverrideActive,
    calendarVersion: calendar?.version ?? null,
    shortHolidayNotes,
    assumptions,
  };
}

/**
 * Automatically distributes `quotaJp` across Prota items of a semester
 * so their sum equals `quotaJp` 100% EXACTLY (never loses or invents a JP).
 */
export function autoAllocateProtaJp(
  items: ProtaItem[],
  semester: Semester,
  quotaJp: number,
  jpPerWeek: number,
): ProtaItem[] {
  const semIndices: number[] = [];
  items.forEach((item, idx) => {
    if (item.semester === semester) semIndices.push(idx);
  });
  if (semIndices.length === 0 || quotaJp <= 0) return items;

  const updated = items.map((item) => ({ ...item }));
  const count = semIndices.length;

  // Prefer multiples of jpPerWeek when possible, otherwise exact integer split
  if (jpPerWeek > 0 && quotaJp >= count * jpPerWeek && quotaJp % jpPerWeek === 0) {
    const totalWeeks = Math.floor(quotaJp / jpPerWeek);
    const baseWeeks = Math.floor(totalWeeks / count);
    let remWeeks = totalWeeks - baseWeeks * count;

    // Distribute extra weeks to non-assessment items first (earlier TPs)
    const order = [...semIndices].sort((a, b) => {
      const aAss = updated[a].isAssessment ? 1 : 0;
      const bAss = updated[b].isAssessment ? 1 : 0;
      return aAss - bAss || a - b;
    });

    semIndices.forEach((idx) => {
      updated[idx].jp = baseWeeks * jpPerWeek;
    });
    for (let i = 0; i < order.length && remWeeks > 0; i++) {
      updated[order[i]].jp += jpPerWeek;
      remWeeks -= 1;
    }
    return updated;
  }

  // Exact integer distribution using existing weights if present, otherwise equal share
  const weights = semIndices.map((idx) => {
    const existing = updated[idx].jp;
    return existing > 0 ? existing : 1;
  });
  const totalWeight = weights.reduce((s, w) => s + w, 0);

  if (quotaJp >= count && totalWeight > 0) {
    const raw = weights.map((w) => (w / totalWeight) * quotaJp);
    const floored = raw.map((val) => Math.max(1, Math.floor(val)));
    let currentSum = floored.reduce((s, v) => s + v, 0);

    // Fix rounding drift
    while (currentSum > quotaJp) {
      let maxIdx = 0;
      for (let i = 1; i < floored.length; i++) {
        if (floored[i] > floored[maxIdx]) maxIdx = i;
      }
      if (floored[maxIdx] <= 1) break;
      floored[maxIdx] -= 1;
      currentSum -= 1;
    }

    const remainders = raw
      .map((val, i) => ({ i, frac: val - Math.floor(val) }))
      .sort((a, b) => b.frac - a.frac);
    let ptr = 0;
    while (currentSum < quotaJp) {
      floored[remainders[ptr % remainders.length].i] += 1;
      currentSum += 1;
      ptr += 1;
    }

    semIndices.forEach((idx, i) => {
      updated[idx].jp = floored[i];
    });
    return updated;
  }

  const base = Math.floor(quotaJp / count);
  let rem = quotaJp - base * count;
  semIndices.forEach((idx) => {
    updated[idx].jp = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
  });
  return updated;
}

/**
 * Sequential Promes distribution across effective weeks only.
 * Caps auto-fill per week at `jpPerWeek` and skips all ineffective weeks.
 * Overlays manual teacher cell overrides when present.
 */
export function distributePromesSequential(
  items: ProtaItem[],
  weekSlots: PromesWeekSlot[],
  jpPerWeek: number,
  overrides?: Record<string, Record<string, number>>,
): PromesDistributionResult {
  const matrix: Record<string, Record<string, number>> = {};
  const rowTotals: Record<string, number> = {};
  const weekTotals: Record<string, number> = {};
  const effectiveWeekIds = new Set(weekSlots.filter((w) => w.isEffective).map((w) => w.id));

  weekSlots.forEach((w) => {
    weekTotals[w.id] = 0;
  });

  const capPerWeek = Math.max(0, jpPerWeek);
  let weekIdx = 0;
  let weekUsed = 0;
  let hasManualOverrides = false;

  for (const item of items) {
    const rowMap: Record<string, number> = {};
    matrix[item.id] = rowMap;

    const manualRow = overrides?.[item.id];
    if (manualRow && Object.keys(manualRow).length > 0) {
      hasManualOverrides = true;
      Object.entries(manualRow).forEach(([weekId, val]) => {
        if (!effectiveWeekIds.has(weekId)) return;
        const n = Math.max(0, Math.round(Number(val) || 0));
        if (n > 0) rowMap[weekId] = n;
      });
      continue;
    }

    let remaining = Math.max(0, Math.round(Number(item.jp) || 0));
    if (capPerWeek <= 0 || remaining <= 0) continue;

    while (remaining > 0 && weekIdx < weekSlots.length) {
      const slot = weekSlots[weekIdx];
      if (!slot.isEffective) {
        weekIdx += 1;
        weekUsed = 0;
        continue;
      }
      const avail = capPerWeek - weekUsed;
      if (avail <= 0) {
        weekIdx += 1;
        weekUsed = 0;
        continue;
      }
      const take = Math.min(remaining, avail);
      rowMap[slot.id] = (rowMap[slot.id] || 0) + take;
      remaining -= take;
      weekUsed += take;
      if (weekUsed >= capPerWeek) {
        weekIdx += 1;
        weekUsed = 0;
      }
    }
  }

  let totalProtaJp = 0;
  let totalPromesJp = 0;
  const unallocatedItems: PromesDistributionResult['unallocatedItems'] = [];

  for (const item of items) {
    const targetJp = Math.max(0, Math.round(Number(item.jp) || 0));
    totalProtaJp += targetJp;
    const rowMap = matrix[item.id] || {};
    let rowSum = 0;
    Object.entries(rowMap).forEach(([weekId, val]) => {
      if (val > 0) {
        rowSum += val;
        weekTotals[weekId] = (weekTotals[weekId] || 0) + val;
      }
    });
    rowTotals[item.id] = rowSum;
    totalPromesJp += rowSum;
    if (rowSum !== targetJp) {
      unallocatedItems.push({
        itemId: item.id,
        code: item.code || item.materialScope || 'TP',
        targetJp,
        distributedJp: rowSum,
        diff: targetJp - rowSum,
      });
    }
  }

  const overCapacityWeeks: PromesDistributionResult['overCapacityWeeks'] = [];
  if (capPerWeek > 0) {
    weekSlots.forEach((w) => {
      const used = weekTotals[w.id] || 0;
      if (w.isEffective && used > capPerWeek) {
        overCapacityWeeks.push({
          weekId: w.id,
          shortCode: w.shortCode,
          monthLabel: w.monthLabel,
          usedJp: used,
          maxJp: capPerWeek,
        });
      }
    });
  }

  const effectiveJpQuota =
    weekSlots.filter((w) => w.isEffective).length * capPerWeek;

  return {
    matrix,
    rowTotals,
    weekTotals,
    totalProtaJp,
    totalPromesJp,
    effectiveJpQuota,
    jpPerWeek: capPerWeek,
    overCapacityWeeks,
    unallocatedItems,
    hasManualOverrides,
    isExactWithProta: totalPromesJp === totalProtaJp,
    isExactWithRpe: effectiveJpQuota > 0 && totalPromesJp === effectiveJpQuota,
  };
}

/**
 * Extracts TP/ATP entries from the teacher's existing CP-TP-ATP module
 * (matrixRows -> atpItems -> curriculumPlans -> LearningObjectives)
 * without duplicating existing items.
 */
export function importProtaItemsFromCurriculum(params: {
  semester: Semester;
  tpAtpMappings: TpAtpMappingDoc[];
  curriculumPlans: CurriculumPlan[];
  tps: LearningObjective[];
  materials: LearningMaterial[];
  existingItems: ProtaItem[];
}): ProtaItem[] {
  const { semester, tpAtpMappings, curriculumPlans, tps, materials, existingItems } = params;
  const existingKeys = new Set(
    existingItems.map(
      (i) => `${i.semester}::${(i.code || '').trim().toLowerCase()}::${(i.materialScope || '').trim().toLowerCase()}`,
    ),
  );
  const existingCodesBySem = new Set(
    existingItems.map((i) => `${i.semester}::${(i.code || '').trim().toLowerCase()}`),
  );

  const tpMap = new Map(tps.map((t) => [t.id, t]));
  const materialMap = new Map(materials.map((m) => [m.id, m]));
  const newItems: ProtaItem[] = [];

  const pushUnique = (item: Omit<ProtaItem, 'id'>) => {
    const codeKey = `${item.semester}::${item.code.trim().toLowerCase()}`;
    const fullKey = `${codeKey}::${item.materialScope.trim().toLowerCase()}`;
    if (existingKeys.has(fullKey) || (item.code.trim() && existingCodesBySem.has(codeKey))) {
      return;
    }
    existingKeys.add(fullKey);
    if (item.code.trim()) existingCodesBySem.add(codeKey);
    newItems.push({ ...item, id: createSafeId('prota') });
  };

  // 1. Prioritize filled 5-column matrix docs from CP-TP-ATP
  const matrixDocs = [...tpAtpMappings]
    .filter((d) => (d.matrixRows || []).some((r) => r.element?.trim() || r.selectedTpIds?.length || r.atpSteps?.length))
    .sort((a, b) => {
      const aSem = a.semester === semester ? 0 : 1;
      const bSem = b.semester === semester ? 0 : 1;
      return aSem - bSem || b.updatedAt.localeCompare(a.updatedAt);
    });

  const targetMatrix = matrixDocs[0];
  if (targetMatrix && targetMatrix.matrixRows && targetMatrix.matrixRows.length > 0) {
    targetMatrix.matrixRows.forEach((row, rIdx) => {
      const linkedTps = (row.selectedTpIds || [])
        .map((id) => tpMap.get(id))
        .filter((t): t is LearningObjective => Boolean(t));
      const matNames =
        row.materialNames && row.materialNames.length > 0
          ? row.materialNames
          : (row.materialIds || [])
              .map((id) => materialMap.get(id)?.name)
              .filter((n): n is string => Boolean(n));
      const scopeBase = matNames.length > 0 ? matNames.join(', ') : row.element || `Unit ${rIdx + 1}`;

      if (linkedTps.length > 0) {
        linkedTps.forEach((tp, tIdx) => {
          const atpText =
            row.atpSteps && row.atpSteps[tIdx]
              ? row.atpSteps[tIdx]
              : tp.description;
          pushUnique({
            semester,
            code: tp.code || `TP ${semester === 'Ganjil' ? '1' : '2'}.${rIdx + 1}.${tIdx + 1}`,
            materialScope: tp.material || scopeBase,
            atpDescription: atpText || tp.description || '-',
            jp: Math.max(0, Math.round(Number(tp.timeAllocation) || 0)),
            note: row.element ? `Elemen: ${row.element}` : '',
          });
        });
      } else if (row.atpSteps && row.atpSteps.length > 0) {
        row.atpSteps.forEach((step, sIdx) => {
          if (!step.trim()) return;
          pushUnique({
            semester,
            code: `ATP ${semester === 'Ganjil' ? '1' : '2'}.${rIdx + 1}.${sIdx + 1}`,
            materialScope: scopeBase,
            atpDescription: step.trim(),
            jp: 0,
            note: row.element ? `Elemen: ${row.element}` : '',
          });
        });
      }
    });
  }

  // 2. If matrix produced nothing, try generated atpItems in TpAtpMappingDoc
  if (newItems.length === 0) {
    const mapperDoc = [...tpAtpMappings]
      .filter((d) => d.atpItems && d.atpItems.length > 0)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (mapperDoc) {
      mapperDoc.atpItems.forEach((atp, idx) => {
        pushUnique({
          semester,
          code:
            atp.sourceTpCodes && atp.sourceTpCodes.length > 0
              ? atp.sourceTpCodes.join(', ')
              : `ATP ${semester === 'Ganjil' ? '1' : '2'}.${idx + 1}`,
          materialScope: atp.elementName || mapperDoc.materialName || 'Lingkup Materi',
          atpDescription: atp.formulation || '-',
          jp: Math.max(0, Math.round(Number(atp.estimatedJp) || 0)),
          note: atp.teacherNote || '',
        });
      });
    }
  }

  // 3. Try CurriculumPlan (ATP)
  if (newItems.length === 0) {
    const atpPlans = curriculumPlans
      .filter((p) => p.planType === 'atp' && !p.isArchived)
      .sort((a, b) => {
        const aSem = a.semester === semester ? 0 : 1;
        const bSem = b.semester === semester ? 0 : 1;
        return aSem - bSem || b.updatedAt.localeCompare(a.updatedAt);
      });
    const plan = atpPlans[0];
    if (plan && (plan.tpIds || []).length > 0) {
      (plan.tpIds || []).forEach((tpId, idx) => {
        const tp = tpMap.get(tpId);
        if (!tp) return;
        const allocJp = plan.tpAllocations?.[tpId]?.jp ?? tp.timeAllocation ?? 0;
        pushUnique({
          semester,
          code: tp.code || `TP ${semester === 'Ganjil' ? '1' : '2'}.${idx + 1}`,
          materialScope: tp.material || plan.title || 'Lingkup Materi',
          atpDescription: tp.description || '-',
          jp: Math.max(0, Math.round(Number(allocJp) || 0)),
          note: plan.tpAllocations?.[tpId]?.notes || '',
        });
      });
    }
  }

  // 4. Final fallback: raw Bank TP (LearningObjective)
  if (newItems.length === 0 && tps.length > 0) {
    const semTps = tps.filter((t) => !t.semester || t.semester === semester);
    const list = semTps.length > 0 ? semTps : tps;
    list
      .sort((a, b) => (a.sequence ?? 999) - (b.sequence ?? 999) || a.code.localeCompare(b.code))
      .forEach((tp, idx) => {
        pushUnique({
          semester,
          code: tp.code || `TP ${semester === 'Ganjil' ? '1' : '2'}.${idx + 1}`,
          materialScope: tp.material || 'Lingkup Materi',
          atpDescription: tp.description || '-',
          jp: Math.max(0, Math.round(Number(tp.timeAllocation) || 0)),
          note: '',
        });
      });
  }

  return newItems;
}

/**
 * Generates clean, print-ready Indonesian Kurikulum Merdeka Prota & Promes Markdown
 * matching all required sections verbatim.
 */
export function buildProtaPromesMarkdown(params: {
  schoolName: string;
  subject: string;
  gradeLevel: string;
  phase: string;
  academicYear: string;
  semesterScope: 'Ganjil' | 'Genap' | 'Keduanya';
  items: ProtaItem[];
  ganjilGrid: PromesWeekGridResult;
  genapGrid: PromesWeekGridResult;
  ganjilDist: PromesDistributionResult;
  genapDist: PromesDistributionResult;
  notes?: string;
}): string {
  const {
    schoolName,
    subject,
    gradeLevel,
    phase,
    academicYear,
    semesterScope,
    items,
    ganjilGrid,
    genapGrid,
    ganjilDist,
    genapDist,
    notes,
  } = params;

  const kelasFase = [gradeLevel, phase ? `Fase ${phase}` : ''].filter(Boolean).join(' / ') || '-';
  const ganjilItems = items.filter((i) => i.semester === 'Ganjil');
  const genapItems = items.filter((i) => i.semester === 'Genap');
  const ganjilTotalJp = ganjilItems.reduce((s, i) => s + (i.jp || 0), 0);
  const genapTotalJp = genapItems.reduce((s, i) => s + (i.jp || 0), 0);
  const yearTotalJp = ganjilTotalJp + genapTotalJp;
  const jpPerWeekLabel = ganjilGrid.jpPerWeek || genapGrid.jpPerWeek || 0;

  const lines: string[] = [
    `# PROGRAM TAHUNAN (PROTA) & PROGRAM SEMESTER (PROMES)`,
    ``,
    `## 1. Identitas Administrasi`,
    `- **Satuan Pendidikan:** ${schoolName || '-'}`,
    `- **Mata Pelajaran:** ${subject || '-'}`,
    `- **Kelas / Fase:** ${kelasFase}`,
    `- **Tahun Ajaran:** ${academicYear}`,
    `- **Alokasi JP per Minggu:** ${jpPerWeekLabel} JP`,
    `- **Total Minggu & JP Efektif Semester Ganjil:** ${ganjilGrid.effectiveWeekCount} Minggu / ${ganjilGrid.effectiveJpQuota} JP`,
    `- **Total Minggu & JP Efektif Semester Genap:** ${genapGrid.effectiveWeekCount} Minggu / ${genapGrid.effectiveJpQuota} JP`,
    ``,
    `## 2. Bagian A: Program Tahunan (Prota)`,
    `| No | Semester | Kode TP / Lingkup Materi | Alur Tujuan Pembelajaran (ATP) | Alokasi Waktu (JP) | Keterangan |`,
    `| :-: | :-: | :-- | :-- | :-: | :-- |`,
    ...items.map((item, idx) => {
      const codeScope = [item.code, item.materialScope].filter(Boolean).join(' — ');
      const desc = (item.atpDescription || '-').replace(/\|/g, '/').replace(/\n/g, ' ');
      const note = [item.isAssessment ? 'Asesmen Sumatif' : '', item.note].filter(Boolean).join('; ').replace(/\|/g, '/');
      return `| ${idx + 1} | ${item.semester} | ${codeScope.replace(/\|/g, '/')} | ${desc} | ${item.jp} JP | ${note || '-'} |`;
    }),
    `| | **Total** | **Total JP Semester Ganjil** | *Kuota RPE: ${ganjilGrid.effectiveJpQuota} JP (${ganjilTotalJp === ganjilGrid.effectiveJpQuota ? 'Cocok 100%' : `Selisih ${ganjilTotalJp - ganjilGrid.effectiveJpQuota} JP`})* | **${ganjilTotalJp} JP** | |`,
    `| | **Total** | **Total JP Semester Genap** | *Kuota RPE: ${genapGrid.effectiveJpQuota} JP (${genapTotalJp === genapGrid.effectiveJpQuota ? 'Cocok 100%' : `Selisih ${genapTotalJp - genapGrid.effectiveJpQuota} JP`})* | **${genapTotalJp} JP** | |`,
    `| | **Total** | **Total JP 1 Tahun** | *Total Kuota RPE: ${ganjilGrid.effectiveJpQuota + genapGrid.effectiveJpQuota} JP* | **${yearTotalJp} JP** | |`,
  ];

  const appendPromesSection = (
    sem: Semester,
    semItems: ProtaItem[],
    grid: PromesWeekGridResult,
    dist: PromesDistributionResult,
  ) => {
    lines.push(``);
    lines.push(`## 3. Bagian B: Program Semester (Promes) — Semester ${sem}`);
    if (grid.weeks.length === 0) {
      lines.push(`*Data minggu semester ${sem} belum tersedia.*`);
      return;
    }

    const weekHeaders = grid.weeks.map((w) => w.shortCode);
    const headerRow = `| No | Kode TP / Lingkup Materi | Alokasi (JP) | ${weekHeaders.join(' | ')} | Total |`;
    const alignRow = `| :-: | :-- | :-: | ${weekHeaders.map(() => ':-:').join(' | ')} | :-: |`;
    lines.push(headerRow, alignRow);

    semItems.forEach((item, idx) => {
      const codeScope = [item.code, item.materialScope].filter(Boolean).join(' — ').replace(/\|/g, '/');
      const cells = grid.weeks.map((w) => {
        if (!w.isEffective) return `\`${w.agendaCode || 'LBR'}\``;
        const val = dist.matrix[item.id]?.[w.id] || 0;
        return val > 0 ? String(val) : '';
      });
      lines.push(`| ${idx + 1} | ${codeScope} | ${item.jp} | ${cells.join(' | ')} | ${dist.rowTotals[item.id] || 0} |`);
    });

    const totalCells = grid.weeks.map((w) => {
      if (!w.isEffective) return `\`${w.agendaCode || 'LBR'}\``;
      const t = dist.weekTotals[w.id] || 0;
      return t > 0 ? `**${t}**` : '0';
    });
    lines.push(`| | **TOTAL JP** | **${dist.totalProtaJp}** | ${totalCells.join(' | ')} | **${dist.totalPromesJp}** |`);

    // Legend & used codes
    const usedCodes = new Set<Exclude<PromesAgendaCode, ''>>();
    grid.weeks.forEach((w) => {
      if (!w.isEffective && w.agendaCode) usedCodes.add(w.agendaCode);
    });
    if (usedCodes.size > 0) {
      lines.push(``);
      lines.push(`**Legenda / Keterangan Kode:**`);
      Array.from(usedCodes).forEach((code) => {
        lines.push(`- \`${code}\`: ${AGENDA_CODE_META[code].label}`);
      });
    }

    lines.push(``);
    lines.push(`**Validasi Kuota JP Semester ${sem}:**`);
    lines.push(`- Total JP Efektif (RPE): **${grid.effectiveJpQuota} JP** (${grid.effectiveWeekCount} minggu × ${grid.jpPerWeek} JP)`);
    lines.push(`- Total JP pada Prota: **${dist.totalProtaJp} JP**`);
    lines.push(`- Total JP Terdistribusi pada Promes: **${dist.totalPromesJp} JP**`);
    const statusText =
      dist.isExactWithProta && dist.isExactWithRpe && dist.overCapacityWeeks.length === 0
        ? '✅ **SINKRON 100%** (Prota = Promes = RPE)'
        : '⚠️ **Perlu Penyesuaian** — periksa selisih atau minggu yang melebihi batas JP/minggu.';
    lines.push(`- Status Validasi: ${statusText}`);
    if (dist.overCapacityWeeks.length > 0) {
      lines.push(
        `- Minggu melebihi batas ${grid.jpPerWeek} JP: ${dist.overCapacityWeeks
          .map((o) => `${o.shortCode} (${o.usedJp} JP)`)
          .join(', ')}`,
      );
    }
    if (grid.shortHolidayNotes.length > 0) {
      lines.push(`- Catatan Libur Singkat (tetap efektif): ${grid.shortHolidayNotes.join('; ')}`);
    }
    grid.assumptions.forEach((a) => {
      lines.push(`- *Asumsi:* ${a}`);
    });
  };

  if (semesterScope === 'Ganjil' || semesterScope === 'Keduanya') {
    appendPromesSection('Ganjil', ganjilItems, ganjilGrid, ganjilDist);
  }
  if (semesterScope === 'Genap' || semesterScope === 'Keduanya') {
    appendPromesSection('Genap', genapItems, genapGrid, genapDist);
  }

  if (notes?.trim()) {
    lines.push(``, `**Catatan Tambahan Guru:** ${notes.trim()}`);
  }

  return lines.join('\n');
}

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

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF94A3B8' } },
  bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
  left: { style: 'thin', color: { argb: 'FF94A3B8' } },
  right: { style: 'thin', color: { argb: 'FF94A3B8' } },
};

export async function exportProtaPromesExcel(params: {
  schoolName: string;
  subject: string;
  gradeLevel: string;
  phase: string;
  academicYear: string;
  semesterScope: 'Ganjil' | 'Genap' | 'Keduanya';
  items: ProtaItem[];
  ganjilGrid: PromesWeekGridResult;
  genapGrid: PromesWeekGridResult;
  ganjilDist: PromesDistributionResult;
  genapDist: PromesDistributionResult;
}): Promise<void> {
  const {
    schoolName,
    subject,
    gradeLevel,
    phase,
    academicYear,
    semesterScope,
    items,
    ganjilGrid,
    genapGrid,
    ganjilDist,
    genapDist,
  } = params;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'EduLog Pro';
  wb.created = new Date();

  const kelasFase = [gradeLevel, phase ? `Fase ${phase}` : ''].filter(Boolean).join(' / ') || '-';
  const ganjilItems = items.filter((i) => i.semester === 'Ganjil');
  const genapItems = items.filter((i) => i.semester === 'Genap');
  const ganjilTotalJp = ganjilItems.reduce((s, i) => s + (i.jp || 0), 0);
  const genapTotalJp = genapItems.reduce((s, i) => s + (i.jp || 0), 0);

  // SHEET 1: PROTA
  const wsProta = wb.addWorksheet('Prota', {
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  wsProta.columns = [
    { width: 6 },
    { width: 12 },
    { width: 32 },
    { width: 52 },
    { width: 14 },
    { width: 26 },
  ];

  wsProta.mergeCells('A1:F1');
  const titleCell = wsProta.getCell('A1');
  titleCell.value = 'PROGRAM TAHUNAN (PROTA)';
  titleCell.font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  wsProta.getRow(1).height = 26;

  const metaRows: Array<[string, string]> = [
    ['Satuan Pendidikan', schoolName || '-'],
    ['Mata Pelajaran', subject || '-'],
    ['Kelas / Fase', kelasFase],
    ['Tahun Ajaran', academicYear],
    ['Alokasi JP / Minggu', `${ganjilGrid.jpPerWeek || genapGrid.jpPerWeek || 0} JP`],
    ['Kuota RPE Ganjil / Genap', `Ganjil: ${ganjilGrid.effectiveJpQuota} JP (${ganjilGrid.effectiveWeekCount} mg)  |  Genap: ${genapGrid.effectiveJpQuota} JP (${genapGrid.effectiveWeekCount} mg)`],
  ];
  metaRows.forEach(([lbl, val], idx) => {
    const r = idx + 3;
    wsProta.getCell(`A${r}`).value = lbl;
    wsProta.mergeCells(`A${r}:B${r}`);
    wsProta.getCell(`A${r}`).font = { bold: true, size: 10 };
    wsProta.getCell(`C${r}`).value = `: ${val}`;
    wsProta.mergeCells(`C${r}:F${r}`);
    wsProta.getCell(`C${r}`).font = { size: 10 };
  });

  const hdrRowIdx = 10;
  const hdr = wsProta.getRow(hdrRowIdx);
  hdr.values = ['No', 'Semester', 'Kode TP / Lingkup Materi', 'Alur Tujuan Pembelajaran (ATP)', 'Alokasi (JP)', 'Keterangan'];
  hdr.height = 24;
  hdr.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = THIN_BORDER;
  });

  let curRow = hdrRowIdx + 1;
  items.forEach((item, idx) => {
    const row = wsProta.getRow(curRow);
    const codeScope = [item.code, item.materialScope].filter(Boolean).join(' — ');
    const note = [item.isAssessment ? 'Asesmen Sumatif' : '', item.note].filter(Boolean).join('; ');
    row.values = [idx + 1, item.semester, codeScope, item.atpDescription, item.jp, note || '-'];
    row.eachCell((cell, colNumber) => {
      cell.border = THIN_BORDER;
      cell.font = { size: 9.5 };
      cell.alignment = {
        horizontal: colNumber === 1 || colNumber === 2 || colNumber === 5 ? 'center' : 'left',
        vertical: 'top',
        wrapText: true,
      };
    });
    if (item.isAssessment) {
      row.eachCell((cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF9C3' } };
      });
    }
    curRow += 1;
  });

  const addTotalRow = (label: string, jpVal: number, info: string, bg: string) => {
    const row = wsProta.getRow(curRow);
    wsProta.mergeCells(`A${curRow}:C${curRow}`);
    row.getCell(1).value = label;
    row.getCell(4).value = info;
    row.getCell(5).value = jpVal;
    row.getCell(6).value = 'JP';
    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.font = { bold: true, size: 10 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.border = THIN_BORDER;
      cell.alignment = {
        horizontal: c === 5 || c === 6 ? 'center' : 'left',
        vertical: 'middle',
      };
    }
    curRow += 1;
  };

  addTotalRow(
    'Total JP Semester Ganjil',
    ganjilTotalJp,
    `Kuota RPE: ${ganjilGrid.effectiveJpQuota} JP (${ganjilTotalJp === ganjilGrid.effectiveJpQuota ? 'Cocok 100%' : `Selisih ${ganjilTotalJp - ganjilGrid.effectiveJpQuota} JP`})`,
    'FFEEF2FF',
  );
  addTotalRow(
    'Total JP Semester Genap',
    genapTotalJp,
    `Kuota RPE: ${genapGrid.effectiveJpQuota} JP (${genapTotalJp === genapGrid.effectiveJpQuota ? 'Cocok 100%' : `Selisih ${genapTotalJp - genapGrid.effectiveJpQuota} JP`})`,
    'FFECFDF5',
  );
  addTotalRow(
    'Total JP 1 Tahun',
    ganjilTotalJp + genapTotalJp,
    `Total Kuota RPE 1 Tahun: ${ganjilGrid.effectiveJpQuota + genapGrid.effectiveJpQuota} JP`,
    'FFF1F5F9',
  );

  // PROMES SHEETS
  const buildPromesSheet = (
    sem: Semester,
    semItems: ProtaItem[],
    grid: PromesWeekGridResult,
    dist: PromesDistributionResult,
  ) => {
    const ws = wb.addWorksheet(`Promes ${sem}`, {
      pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });

    const totalCols = 4 + grid.weeks.length; // No, Kode/Materi, Alokasi, ...weeks, Total
    ws.getColumn(1).width = 5;
    ws.getColumn(2).width = 30;
    ws.getColumn(3).width = 10;
    grid.weeks.forEach((_, i) => {
      ws.getColumn(4 + i).width = 6.5;
    });
    ws.getColumn(totalCols).width = 8;

    ws.mergeCells(1, 1, 1, totalCols);
    const tCell = ws.getCell(1, 1);
    tCell.value = `PROGRAM SEMESTER (PROMES) — SEMESTER ${sem.toUpperCase()} TA ${academicYear}`;
    tCell.font = { bold: true, size: 13 };
    tCell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(1).height = 24;

    ws.mergeCells(2, 1, 2, totalCols);
    const sCell = ws.getCell(2, 1);
    sCell.value = `${schoolName} · ${subject} · ${kelasFase} · Alokasi ${grid.jpPerWeek} JP/Minggu · Kuota ${grid.effectiveJpQuota} JP (${grid.effectiveWeekCount} Minggu Efektif)`;
    sCell.font = { size: 9.5, italic: true };
    sCell.alignment = { horizontal: 'center' };

    // Header Row 1 (Months) & Row 2 (Week numbers)
    const hr1 = 4;
    const hr2 = 5;
    ws.mergeCells(hr1, 1, hr2, 1);
    ws.mergeCells(hr1, 2, hr2, 2);
    ws.mergeCells(hr1, 3, hr2, 3);
    ws.mergeCells(hr1, totalCols, hr2, totalCols);
    ws.getCell(hr1, 1).value = 'No';
    ws.getCell(hr1, 2).value = 'Kode TP / Lingkup Materi';
    ws.getCell(hr1, 3).value = 'Alokasi (JP)';
    ws.getCell(hr1, totalCols).value = 'Jml';

    let colCursor = 4;
    grid.months.forEach((m) => {
      const startCol = colCursor;
      const endCol = colCursor + m.weeks.length - 1;
      if (endCol > startCol) ws.mergeCells(hr1, startCol, hr1, endCol);
      ws.getCell(hr1, startCol).value = m.shortMonth.toUpperCase();
      m.weeks.forEach((w, idx) => {
        ws.getCell(hr2, startCol + idx).value = `M${w.weekIndexInMonth}`;
      });
      colCursor = endCol + 1;
    });

    for (let r = hr1; r <= hr2; r++) {
      ws.getRow(r).height = 20;
      for (let c = 1; c <= totalCols; c++) {
        const cell = ws.getCell(r, c);
        cell.font = { bold: true, size: 8.5, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = THIN_BORDER;
      }
    }

    // Data rows
    let dr = hr2 + 1;
    const usedCodes = new Set<Exclude<PromesAgendaCode, ''>>();

    semItems.forEach((item, idx) => {
      const row = ws.getRow(dr);
      row.getCell(1).value = idx + 1;
      row.getCell(2).value = [item.code, item.materialScope].filter(Boolean).join(' — ');
      row.getCell(3).value = item.jp;

      grid.weeks.forEach((w, wIdx) => {
        const cell = row.getCell(4 + wIdx);
        if (!w.isEffective) {
          const code = w.agendaCode || 'LBR';
          usedCodes.add(code);
          const meta = AGENDA_CODE_META[code];
          cell.value = code;
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: meta.excelFill } };
          cell.font = { bold: true, size: 7.5, color: { argb: meta.excelFont } };
        } else {
          const val = dist.matrix[item.id]?.[w.id] || 0;
          cell.value = val > 0 ? val : '';
          cell.font = { bold: val > 0, size: 9 };
        }
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = THIN_BORDER;
      });

      row.getCell(totalCols).value = dist.rowTotals[item.id] || 0;
      [1, 2, 3, totalCols].forEach((c) => {
        const cell = row.getCell(c);
        cell.border = THIN_BORDER;
        cell.font = { size: 9, bold: c === totalCols };
        cell.alignment = {
          horizontal: c === 2 ? 'left' : 'center',
          vertical: 'middle',
          wrapText: c === 2,
        };
      });
      dr += 1;
    });

    // Total Row
    const tr = ws.getRow(dr);
    ws.mergeCells(dr, 1, dr, 2);
    tr.getCell(1).value = 'TOTAL JP PER MINGGU';
    tr.getCell(3).value = dist.totalProtaJp;
    grid.weeks.forEach((w, wIdx) => {
      const cell = tr.getCell(4 + wIdx);
      if (!w.isEffective) {
        const code = w.agendaCode || 'LBR';
        const meta = AGENDA_CODE_META[code];
        cell.value = code;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: meta.excelFill } };
        cell.font = { bold: true, size: 7.5, color: { argb: meta.excelFont } };
      } else {
        const wt = dist.weekTotals[w.id] || 0;
        cell.value = wt;
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: wt > grid.jpPerWeek && grid.jpPerWeek > 0 ? 'FFFEE2E2' : 'FFEEF2FF' },
        };
        cell.font = {
          bold: true,
          size: 9,
          color: { argb: wt > grid.jpPerWeek && grid.jpPerWeek > 0 ? 'FF991B1B' : 'FF1E293B' },
        };
      }
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = THIN_BORDER;
    });
    tr.getCell(totalCols).value = dist.totalPromesJp;
    [1, 2, 3, totalCols].forEach((c) => {
      const cell = tr.getCell(c);
      cell.font = { bold: true, size: 9.5 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } };
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: c === 1 ? 'right' : 'center', vertical: 'middle' };
    });

    // Legend & Validation
    dr += 2;
    ws.mergeCells(dr, 1, dr, totalCols);
    ws.getCell(dr, 1).value = `Validasi Kuota JP: RPE = ${grid.effectiveJpQuota} JP | Prota = ${dist.totalProtaJp} JP | Promes = ${dist.totalPromesJp} JP | Status: ${dist.isExactWithProta && dist.isExactWithRpe && dist.overCapacityWeeks.length === 0 ? 'SINKRON 100%' : 'PERLU PENYESUAIAN'}`;
    ws.getCell(dr, 1).font = { bold: true, size: 9.5 };
    dr += 1;

    if (usedCodes.size > 0) {
      ws.getCell(dr, 1).value = 'Legenda:';
      ws.getCell(dr, 1).font = { bold: true, size: 9 };
      dr += 1;
      Array.from(usedCodes).forEach((code) => {
        ws.mergeCells(dr, 1, dr, totalCols);
        ws.getCell(dr, 1).value = `• ${code} : ${AGENDA_CODE_META[code].label}`;
        ws.getCell(dr, 1).font = { size: 9 };
        dr += 1;
      });
    }
  };

  if (semesterScope === 'Ganjil' || semesterScope === 'Keduanya') {
    buildPromesSheet('Ganjil', ganjilItems, ganjilGrid, ganjilDist);
  }
  if (semesterScope === 'Genap' || semesterScope === 'Keduanya') {
    buildPromesSheet('Genap', genapItems, genapGrid, genapDist);
  }

  const buffer = await wb.xlsx.writeBuffer();
  const safeSubj = (subject || 'mapel').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const safeTa = (academicYear || '').replace(/[^0-9]+/g, '-');
  triggerDownloadBlob(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `Prota-Promes-${safeSubj}-${safeTa}.xlsx`,
  );
}

// =====================================================================
// PROTA MATRIX (ELEMEN | CP | MATERI ESENSIAL | TP | ATP | JP | SEMESTER)
// =====================================================================

export type ProtaSemesterFilter = 'Ganjil' | 'Genap' | '1 Tahun';

export interface ProtaAtpMergeGroup {
  id: string;
  memberKeys: string[]; // >= 2 ATP step keys merged into one shared JP allocation
  label?: string;
}

export interface ProtaMatrixAtpStep {
  key: string;
  number: number;
  text: string;
  weight: number;
  tierLabel: 'Pengenalan / Awal' | 'Pemahaman / Klasifikasi' | 'Analisis / Evaluasi' | 'Praktik / Produk';
  jp: number;
  semester: Semester;
  mergeGroupId?: string;
  isMergePrimary?: boolean;
  mergedCount?: number;
  mergedNumbers?: number[];
  mergedMemberKeys?: string[];
  mergedTexts?: string[];
  mergedLabel?: string;
}

export function formatMergedAtpNumbers(nums: number[]): string {
  const unique = Array.from(new Set(nums)).sort((a, b) => a - b);
  if (unique.length === 0) return '';
  if (unique.length === 1) return String(unique[0]);
  const isContiguous = unique.every((n, i) => i === 0 || n === unique[i - 1] + 1);
  if (isContiguous) return `${unique[0]}–${unique[unique.length - 1]}`;
  return unique.join(', ');
}

export interface ProtaMatrixRow {
  key: string;
  element: string;
  cpText: string;
  materialIds?: string[];
  materialNames: string[];
  materialGroupLabel: string;
  tpIds?: string[];
  tpCodes?: string[];
  tpTexts: string[];
  atpSteps: ProtaMatrixAtpStep[];
  rowTotalJp: number;
  sourceSemester: Semester;
}

export interface ProtaMatrixSubtotal {
  materialLabel: string;
  atpCount: number;
  totalJp: number;
}

export interface ProtaMatrixResult {
  subject: string;
  phase: string;
  className: string;
  academicYear: string;
  semester: Semester;
  updatedAt: string;
  rows: ProtaMatrixRow[];
  materialSubtotals: ProtaMatrixSubtotal[];
  totalAtpCount: number;
  grandTotalJp: number;
  ganjilTotalJp: number;
  genapTotalJp: number;
  ganjilAtpCount: number;
  genapAtpCount: number;
  targetTotalJp: number;
  isExactMatch: boolean;
}

export function scoreAtpStepWeight(stepText: string): {
  weight: number;
  tierLabel: ProtaMatrixAtpStep['tierLabel'];
} {
  const t = (stepText || '').toLowerCase();
  if (
    /mempresentasikan|menyusun draf|mengembangkan kerangka cerita|menulis draf|menyusun naskah|menyusun pendapat pro dan kontra|membuat produk|menghasilkan karya|menyunting.*mempresentasikan/.test(
      t,
    )
  ) {
    return { weight: 2.25, tierLabel: 'Praktik / Produk' };
  }
  if (
    /menganalisis|menginterpretasi|mengevaluasi|menilai|menyimpulkan|menelaah|merevisi|menyunting|menanggapi|merancang/.test(
      t,
    )
  ) {
    return { weight: 1.65, tierLabel: 'Analisis / Evaluasi' };
  }
  if (/memilah|membedakan|mengelompokkan|mengklasifikasi|menjelaskan|mengumpulkan/.test(t)) {
    return { weight: 1.25, tierLabel: 'Pemahaman / Klasifikasi' };
  }
  return { weight: 1.0, tierLabel: 'Pengenalan / Awal' };
}

/**
 * Largest-remainder proportional JP allocator guaranteeing:
 * 1) Higher cognitive/product ATP steps receive >= lower steps.
 * 2) Sum of returned integers equals `totalJp` 100% exactly.
 */
export function allocateJpProportionally(weights: number[], totalJp: number): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const safeTotal = Math.max(0, Math.round(totalJp));
  if (safeTotal === 0) return weights.map(() => 0);

  const safeWeights = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 1));
  const sumW = safeWeights.reduce((s, w) => s + w, 0);
  const raw = safeWeights.map((w) => (w / sumW) * safeTotal);

  const minEach = safeTotal >= n ? 1 : 0;
  const alloc = raw.map((val) => Math.max(minEach, Math.floor(val)));
  let curSum = alloc.reduce((s, v) => s + v, 0);

  while (curSum > safeTotal) {
    let worstIdx = -1;
    let worstExcess = -Infinity;
    for (let i = 0; i < n; i++) {
      if (alloc[i] > minEach) {
        const excess = alloc[i] - raw[i];
        if (excess > worstExcess) {
          worstExcess = excess;
          worstIdx = i;
        }
      }
    }
    if (worstIdx < 0) break;
    alloc[worstIdx] -= 1;
    curSum -= 1;
  }

  const order = raw
    .map((val, i) => ({ i, frac: val - Math.floor(val), weight: safeWeights[i] }))
    .sort((a, b) => b.frac - a.frac || b.weight - a.weight || b.i - a.i);

  let ptr = 0;
  while (curSum < safeTotal) {
    alloc[order[ptr % order.length].i] += 1;
    curSum += 1;
    ptr += 1;
  }

  return alloc;
}

export function buildProtaMatrixFromMapping(params: {
  mapping: TpAtpMappingDoc | null;
  allMappings?: TpAtpMappingDoc[];
  curriculumPlans: CurriculumPlan[];
  tps: LearningObjective[];
  materials: LearningMaterial[];
  totalEffectiveJp: number;
  jpOverrides?: Record<string, number>;
  semesterOverrides?: Record<string, Semester>;
  atpMergeGroups?: ProtaAtpMergeGroup[];
  semesterFilter?: ProtaSemesterFilter;
  fallbackSubject?: string;
  fallbackPhase?: string;
  fallbackClassName?: string;
  fallbackAcademicYear?: string;
  fallbackSemester?: Semester;
}): ProtaMatrixResult {
  const {
    mapping,
    allMappings,
    curriculumPlans,
    tps,
    materials,
    totalEffectiveJp,
    jpOverrides = {},
    semesterOverrides = {},
    atpMergeGroups = [],
    semesterFilter = '1 Tahun',
  } = params;

  const materialMap = new Map(materials.map((m) => [m.id, m]));
  const tpById = new Map(tps.map((t) => [t.id, t]));
  const pushUnique = (list: string[], value?: string | null) => {
    const cleaned = (value || '').trim();
    if (cleaned && !list.includes(cleaned)) list.push(cleaned);
  };

  let subject = mapping?.subject || params.fallbackSubject || 'Bahasa Indonesia';
  let phase = mapping?.phase || params.fallbackPhase || 'D';
  let className = mapping?.className || params.fallbackClassName || '';
  let academicYear = mapping?.academicYear || params.fallbackAcademicYear || '2026/2027';
  let semester: Semester = mapping?.semester || params.fallbackSemester || 'Genap';
  let updatedAt = (mapping?.updatedAt || '').slice(0, 10) || new Date().toISOString().slice(0, 10);

  interface RawRow {
    key: string;
    element: string;
    cpText: string;
    materialIds: string[];
    materialNames: string[];
    tpIds: string[];
    tpCodes: string[];
    tpTexts: string[];
    atpTexts: string[];
    sourceSemester: Semester;
  }
  const rawRows: RawRow[] = [];

  const extractRowsFromMapping = (doc: TpAtpMappingDoc) => {
    const docSem: Semester = doc.semester || 'Genap';
    if (Array.isArray(doc.matrixRows) && doc.matrixRows.length > 0) {
      doc.matrixRows.forEach((row, idx) => {
        const matIds: string[] = [];
        const matNames: string[] = [];
        (row.materialIds || []).forEach((id, mIdx) => {
          pushUnique(matIds, id);
          pushUnique(matNames, materialMap.get(id)?.name || row.materialNames?.[mIdx]);
        });
        (row.materialNames || []).forEach((fb) => pushUnique(matNames, fb));

        const activeTps = getActiveTpsForMatrixRow(row, tps);
        const tpIds: string[] = [];
        const tpCodes: string[] = [];
        const tpTexts: string[] = [];
        if (activeTps.length > 0) {
          activeTps.forEach((found) => {
            pushUnique(tpIds, found.id);
            pushUnique(tpCodes, found.code);
            pushUnique(tpTexts, found.description);
          });
        } else {
          const excluded = new Set(row.excludedTpIds || []);
          (row.selectedTpIds || []).forEach((id) => {
            if (excluded.has(id)) return;
            const found = tpById.get(id);
            if (found) {
              pushUnique(tpIds, found.id);
              pushUnique(tpCodes, found.code);
              pushUnique(tpTexts, found.description);
            }
          });
        }

        const atpTexts = (row.atpSteps || []).map((s) => s.trim()).filter((s) => s.length > 0 && s !== '-');
        rawRows.push({
          key: row.id || `${doc.id}_mrow_${idx}`,
          element: row.element || '-',
          cpText: row.cpText || '-',
          materialIds: matIds,
          materialNames: matNames,
          tpIds,
          tpCodes,
          tpTexts,
          atpTexts,
          sourceSemester: docSem,
        });
      });
    } else if ((doc.elements?.length || 0) > 0) {
      const sortedElements = [...(doc.elements || [])].sort(
        (a, b) => (a.order || 0) - (b.order || 0),
      );
      const sortedAtp = [...(doc.atpItems || [])].sort(
        (a, b) => (a.order || 0) - (b.order || 0),
      );
      const baseMaterial = doc.materialId
        ? materialMap.get(doc.materialId)?.name || doc.materialName
        : doc.materialName;

      sortedElements.forEach((el, idx) => {
        const elMappings = (doc.tpMappings || []).filter(
          (m) => m.primaryElementId === el.id,
        );
        const matIds: string[] = [];
        const matNames: string[] = [];
        pushUnique(matIds, doc.materialId);
        pushUnique(matNames, baseMaterial);
        elMappings.forEach((m) => {
          const tpObj = tpById.get(m.tpId);
          if (tpObj?.materialIds?.length) {
            tpObj.materialIds.forEach((mid) => {
              pushUnique(matIds, mid);
              pushUnique(matNames, materialMap.get(mid)?.name);
            });
          } else {
            pushUnique(matNames, tpObj?.material || m.objectMaterial);
          }
        });
        const tpIds: string[] = [];
        const tpCodes: string[] = [];
        const tpTexts: string[] = [];
        elMappings.forEach((m) => {
          const tpObj = tpById.get(m.tpId);
          pushUnique(tpIds, m.tpId);
          pushUnique(tpCodes, tpObj?.code || m.tpCode);
          pushUnique(tpTexts, m.tpDescription);
        });
        const atpTexts: string[] = [];
        sortedAtp
          .filter(
            (item) =>
              item.elementId === el.id ||
              (item.elementName &&
                el.name &&
                item.elementName.trim().toLowerCase() === el.name.trim().toLowerCase()),
          )
          .forEach((item) => pushUnique(atpTexts, item.formulation));

        rawRows.push({
          key: el.id || `${doc.id}_el_${idx}`,
          element: el.name || '-',
          cpText: el.cpExcerpt || el.description || doc.cpText || '-',
          materialIds: matIds,
          materialNames: matNames,
          tpIds,
          tpCodes,
          tpTexts,
          atpTexts,
          sourceSemester: docSem,
        });
      });
    }
  };

  // Match CpTpAtpMatrixView strictly: prefer `matrixRows` docs only, and pick AT MOST ONE
  // latest document per semester (never concatenate duplicate drafts or legacy non-matrix docs).
  const matrixOnlyDocs = (allMappings || [])
    .filter((d) => Array.isArray(d.matrixRows))
    .sort((a, b) => {
      const aFilled = (a.matrixRows || []).some(
        (r) => Boolean(r.element?.trim()) || (r.atpSteps?.length || 0) > 0,
      )
        ? 0
        : 1;
      const bFilled = (b.matrixRows || []).some(
        (r) => Boolean(r.element?.trim()) || (r.atpSteps?.length || 0) > 0,
      )
        ? 0
        : 1;
      return aFilled - bFilled || (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });

  if (mapping) {
    extractRowsFromMapping(mapping);
  } else if (matrixOnlyDocs.length > 0) {
    const latestGanjil = matrixOnlyDocs.find((d) => d.semester === 'Ganjil');
    const latestGenap = matrixOnlyDocs.find((d) => d.semester === 'Genap');
    const picked: TpAtpMappingDoc[] = [];
    if (latestGanjil) picked.push(latestGanjil);
    if (latestGenap && latestGenap.id !== latestGanjil?.id) picked.push(latestGenap);
    if (picked.length === 0) picked.push(matrixOnlyDocs[0]);

    const first = picked[0];
    subject = first.subject || subject;
    phase = first.phase || phase;
    className = first.className || className;
    academicYear = first.academicYear || academicYear;
    semester =
      semesterFilter === 'Ganjil' || semesterFilter === 'Genap'
        ? semesterFilter
        : first.semester || semester;
    updatedAt = (first.updatedAt || '').slice(0, 10) || updatedAt;

    picked.forEach((d) => extractRowsFromMapping(d));
  } else if (allMappings && allMappings.length > 0) {
    // Only if NO matrixRows documents exist at all, pick at most one latest legacy doc per semester.
    const sortedLegacy = [...allMappings].sort((a, b) =>
      (b.updatedAt || '').localeCompare(a.updatedAt || ''),
    );
    const latestGanjil = sortedLegacy.find((d) => d.semester === 'Ganjil');
    const latestGenap = sortedLegacy.find((d) => d.semester === 'Genap');
    const picked: TpAtpMappingDoc[] = [];
    if (semesterFilter === 'Ganjil' || semesterFilter === '1 Tahun') {
      if (latestGanjil) picked.push(latestGanjil);
    }
    if (semesterFilter === 'Genap' || semesterFilter === '1 Tahun') {
      if (latestGenap && latestGenap.id !== latestGanjil?.id) picked.push(latestGenap);
    }
    const first = picked[0];
    if (first) {
      subject = first.subject || subject;
      phase = first.phase || phase;
      className = first.className || className;
      academicYear = first.academicYear || academicYear;
      semester = first.semester || semester;
      updatedAt = (first.updatedAt || '').slice(0, 10) || updatedAt;
      picked.forEach((d) => extractRowsFromMapping(d));
    }
  }

  if (rawRows.length === 0 && curriculumPlans.length > 0 && !mapping && (!allMappings || allMappings.length === 0)) {
    const activePlans = curriculumPlans.filter((c) => !c.isArchived);
    const cpPlans = activePlans.filter((c) => c.planType === 'cp');
    const atpPlans = activePlans.filter((c) => c.planType === 'atp');
    const src = cpPlans.length > 0 ? cpPlans : activePlans;
    if (src[0]) {
      subject = src[0].subject || subject;
      phase = src[0].phase || phase;
      academicYear = src[0].academicYear || academicYear;
      semester = src[0].semester || semester;
      updatedAt = (src[0].updatedAt || '').slice(0, 10) || updatedAt;
    }
    src.forEach((c) => {
      const matchedTps = tps.filter((tp) => tp.cpId === c.id);
      const matIds: string[] = [];
      const matNames: string[] = [];
      matchedTps.forEach((tp) => {
        if (tp.materialIds?.length) {
          tp.materialIds.forEach((mid) => {
            pushUnique(matIds, mid);
            pushUnique(matNames, materialMap.get(mid)?.name);
          });
        } else {
          pushUnique(matNames, tp.material);
        }
      });
      const tpIds: string[] = [];
      const tpCodes: string[] = [];
      const tpTexts: string[] = [];
      matchedTps.forEach((tp) => {
        pushUnique(tpIds, tp.id);
        pushUnique(tpCodes, tp.code);
        pushUnique(tpTexts, tp.description);
      });
      const matchedAtp = atpPlans.filter((a) => a.cpId === c.id);
      const atpTexts = matchedAtp
        .map((a) => (a.description || a.title || '').trim())
        .filter((s) => s.length > 0 && s !== '-');
      rawRows.push({
        key: c.id,
        element: c.element || c.title || '-',
        cpText: c.description || c.title || '-',
        materialIds: matIds,
        materialNames: matNames,
        tpIds,
        tpCodes,
        tpTexts,
        atpTexts,
        sourceSemester: c.semester || 'Genap',
      });
    });
  }

  // Flatten all real ATP steps across the source rows so proportional JP & semester overrides stay stable.
  // Do NOT invent fake '-' placeholder ATP rows.
  const flatMeta: Array<{
    rowIdx: number;
    stepIdx: number;
    key: string;
    text: string;
    weight: number;
    tierLabel: ProtaMatrixAtpStep['tierLabel'];
    semester: Semester;
  }> = [];

  rawRows.forEach((r, rowIdx) => {
    r.atpTexts.forEach((txt, stepIdx) => {
      const key = `${r.key}__atp_${stepIdx + 1}`;
      const { weight, tierLabel } = scoreAtpStepWeight(txt);
      const resolvedSem: Semester = semesterOverrides[key] || r.sourceSemester;
      flatMeta.push({
        rowIdx,
        stepIdx,
        key,
        text: txt,
        weight,
        tierLabel,
        semester: resolvedSem,
      });
    });
  });

  // Resolve valid ATP merge groups (each step key can belong to at most one group with >= 2 valid members).
  const flatByKey = new Map(flatMeta.map((f) => [f.key, f]));
  const flatOrderMap = new Map(flatMeta.map((f, idx) => [f.key, idx]));
  const keyToGroupId = new Map<string, string>();
  const resolvedGroups = new Map<
    string,
    {
      id: string;
      memberKeys: string[];
      primaryKey: string;
      members: typeof flatMeta;
      mergedNumbers: number[];
      mergedTexts: string[];
      mergedLabel: string;
      semester: Semester;
      weight: number;
    }
  >();

  atpMergeGroups.forEach((g) => {
    if (!g?.id || !Array.isArray(g.memberKeys)) return;
    const validKeys = Array.from(new Set(g.memberKeys))
      .filter((k) => flatByKey.has(k) && !keyToGroupId.has(k))
      .sort((a, b) => (flatOrderMap.get(a) ?? 0) - (flatOrderMap.get(b) ?? 0));
    if (validKeys.length < 2) return;
    const members = validKeys.map((k) => flatByKey.get(k)!);
    const primary = members[0];
    const groupSem: Semester = semesterOverrides[g.id] || primary.semester;
    // Sync semester across all members of the group so they always move together
    members.forEach((m) => {
      m.semester = groupSem;
      keyToGroupId.set(m.key, g.id);
    });
    const mergedNumbers = members.map((m) => m.stepIdx + 1);
    const mergedLabel = g.label?.trim() || formatMergedAtpNumbers(mergedNumbers);
    const maxWeight = Math.max(...members.map((m) => m.weight));
    resolvedGroups.set(g.id, {
      id: g.id,
      memberKeys: validKeys,
      primaryKey: primary.key,
      members,
      mergedNumbers,
      mergedTexts: members.map((m) => m.text),
      mergedLabel,
      semester: groupSem,
      weight: maxWeight,
    });
  });

  // Allocate proportional JP separately per semester pool when targetTotalJp applies,
  // treating each merged ATP group as ONE single allocation unit (never double-counted).
  const activePool =
    semesterFilter === '1 Tahun'
      ? flatMeta
      : flatMeta.filter((f) => f.semester === semesterFilter);

  const ganjilAll = flatMeta.filter((f) => f.semester === 'Ganjil');
  const genapAll = flatMeta.filter((f) => f.semester === 'Genap');

  const autoAllocMap = new Map<string, number>();
  const allocPool = (pool: typeof flatMeta, quota: number) => {
    const seenGroups = new Set<string>();
    const units: Array<{ unitKey: string; weight: number }> = [];
    pool.forEach((f) => {
      const gid = keyToGroupId.get(f.key);
      if (gid) {
        if (seenGroups.has(gid)) return;
        seenGroups.add(gid);
        const grp = resolvedGroups.get(gid);
        if (grp) units.push({ unitKey: grp.id, weight: grp.weight });
      } else {
        units.push({ unitKey: f.key, weight: f.weight });
      }
    });
    const vals = allocateJpProportionally(
      units.map((u) => u.weight),
      Math.max(0, Math.round(quota)),
    );
    units.forEach((u, i) => autoAllocMap.set(u.unitKey, vals[i] ?? 0));
  };

  if (semesterFilter === '1 Tahun') {
    allocPool(flatMeta, totalEffectiveJp);
  } else {
    allocPool(activePool, totalEffectiveJp);
  }

  const stepsByRow = new Map<number, ProtaMatrixAtpStep[]>();
  flatMeta.forEach((f) => {
    if (semesterFilter !== '1 Tahun' && f.semester !== semesterFilter) return;
    const gid = keyToGroupId.get(f.key);
    const grp = gid ? resolvedGroups.get(gid) : undefined;
    const list = stepsByRow.get(f.rowIdx) || [];

    if (grp) {
      const isPrimary = f.key === grp.primaryKey;
      const override = jpOverrides[grp.id] ?? jpOverrides[grp.primaryKey];
      const groupJp =
        typeof override === 'number' && Number.isFinite(override) && override >= 0
          ? Math.round(override)
          : autoAllocMap.get(grp.id) ?? 0;
      list.push({
        key: f.key,
        number: f.stepIdx + 1,
        text: f.text,
        weight: f.weight,
        tierLabel: f.tierLabel,
        jp: isPrimary ? groupJp : 0,
        semester: grp.semester,
        mergeGroupId: grp.id,
        isMergePrimary: isPrimary,
        mergedCount: grp.members.length,
        mergedNumbers: grp.mergedNumbers,
        mergedMemberKeys: grp.memberKeys,
        mergedTexts: isPrimary ? grp.mergedTexts : undefined,
        mergedLabel: grp.mergedLabel,
      });
    } else {
      const override = jpOverrides[f.key];
      const jpVal =
        typeof override === 'number' && Number.isFinite(override) && override >= 0
          ? Math.round(override)
          : autoAllocMap.get(f.key) ?? 0;
      list.push({
        key: f.key,
        number: f.stepIdx + 1,
        text: f.text,
        weight: f.weight,
        tierLabel: f.tierLabel,
        jp: jpVal,
        semester: f.semester,
        isMergePrimary: true,
      });
    }
    stepsByRow.set(f.rowIdx, list);
  });

  // Keep exact 1:1 row parity with CP-TP-ATP:
  // - If a row has ATP steps matching the selected semester, include it.
  // - If a row genuinely has 0 ATP steps in source, keep it visible only for its source semester (or '1 Tahun').
  const rows: ProtaMatrixRow[] = [];
  rawRows.forEach((r, rowIdx) => {
    const atpSteps = stepsByRow.get(rowIdx) || [];
    const hasNoSourceAtp = r.atpTexts.length === 0;
    const includeEmptyRow =
      hasNoSourceAtp && (semesterFilter === '1 Tahun' || r.sourceSemester === semesterFilter);
    if (atpSteps.length === 0 && !includeEmptyRow) return;
    // Sum strictly over primary steps so merged ATP groups are never double-counted
    const rowTotalJp = atpSteps.reduce(
      (s, st) => s + (st.isMergePrimary === false ? 0 : st.jp),
      0,
    );
    const materialGroupLabel =
      r.materialNames.length > 0 ? r.materialNames.join(', ').toUpperCase() : 'UMUM';
    rows.push({
      key: r.key,
      element: r.element,
      cpText: r.cpText,
      materialIds: r.materialIds,
      materialNames: r.materialNames,
      materialGroupLabel,
      tpIds: r.tpIds,
      tpCodes: r.tpCodes,
      tpTexts: r.tpTexts,
      atpSteps,
      rowTotalJp,
      sourceSemester: r.sourceSemester,
    });
  });

  const subMap = new Map<string, { atpCount: number; totalJp: number }>();
  rows.forEach((r) => {
    const prev = subMap.get(r.materialGroupLabel) || { atpCount: 0, totalJp: 0 };
    subMap.set(r.materialGroupLabel, {
      atpCount: prev.atpCount + r.atpSteps.length,
      totalJp: prev.totalJp + r.rowTotalJp,
    });
  });

  const materialSubtotals: ProtaMatrixSubtotal[] = Array.from(subMap.entries()).map(
    ([materialLabel, data]) => ({
      materialLabel,
      atpCount: data.atpCount,
      totalJp: data.totalJp,
    }),
  );

  const totalAtpCount = rows.reduce((s, r) => s + r.atpSteps.length, 0);
  const grandTotalJp = rows.reduce((s, r) => s + r.rowTotalJp, 0);
  const targetTotalJp = Math.max(0, Math.round(totalEffectiveJp));

  const ganjilTotalJp = rows.reduce(
    (s, r) =>
      s +
      r.atpSteps
        .filter((st) => st.semester === 'Ganjil' && st.isMergePrimary !== false)
        .reduce((a, b) => a + b.jp, 0),
    0,
  );
  const genapTotalJp = rows.reduce(
    (s, r) =>
      s +
      r.atpSteps
        .filter((st) => st.semester === 'Genap' && st.isMergePrimary !== false)
        .reduce((a, b) => a + b.jp, 0),
    0,
  );

  return {
    subject,
    phase,
    className,
    academicYear,
    semester,
    updatedAt,
    rows,
    materialSubtotals,
    totalAtpCount,
    grandTotalJp,
    ganjilTotalJp,
    genapTotalJp,
    ganjilAtpCount: ganjilAll.length,
    genapAtpCount: genapAll.length,
    targetTotalJp,
    isExactMatch: targetTotalJp > 0 ? grandTotalJp === targetTotalJp : grandTotalJp > 0,
  };
}

/**
 * Converts every single ATP point (or merged ATP group = 1 combined row)
 * from Matriks Prota into its own full row for Promes, filtered by semester.
 */
export function buildPromesItemsFromProtaMatrix(
  matrix: ProtaMatrixResult,
  semester: Semester,
): ProtaItem[] {
  const out: ProtaItem[] = [];
  matrix.rows.forEach((row) => {
    const matLabel = row.materialNames.join(', ');
    row.atpSteps.forEach((st) => {
      if (st.semester !== semester) return;
      if (st.isMergePrimary === false) return;
      const isMerged = Boolean(st.mergeGroupId && (st.mergedCount || 0) > 1);
      if (isMerged && st.mergedTexts && st.mergedNumbers) {
        const combinedText = st.mergedTexts
          .map((t, i) => `${st.mergedNumbers![i]}. ${(t || '').trim()}`)
          .join(' | ');
        const labelRange = st.mergedLabel || formatMergedAtpNumbers(st.mergedNumbers);
        const headerCode = [
          row.element,
          matLabel ? `· ${matLabel}` : '',
          `(Gabung ATP ${labelRange})`,
        ]
          .filter(Boolean)
          .join(' ');
        out.push({
          id: st.mergeGroupId!,
          semester,
          code: headerCode,
          materialScope: combinedText,
          atpDescription: combinedText,
          jp: st.jp,
          note: `Gabung ${st.mergedCount} ATP`,
        });
        return;
      }
      const cleanText = (st.text || '').trim();
      if (!cleanText || cleanText === '-') return;
      const headerCode = [row.element, matLabel ? `· ${matLabel}` : '', `(ATP ${st.number})`]
        .filter(Boolean)
        .join(' ');
      out.push({
        id: st.key,
        semester,
        code: headerCode,
        materialScope: cleanText,
        atpDescription: cleanText,
        jp: st.jp,
        note: st.tierLabel,
      });
    });
  });
  return out;
}

export function buildProtaMatrixMarkdown(params: {
  schoolName: string;
  teacherName: string;
  teacherNip: string;
  headmasterName: string;
  headmasterNip: string;
  city: string;
  jpPerWeek: number;
  effectiveWeeks: number;
  matrix: ProtaMatrixResult;
}): string {
  const {
    schoolName,
    teacherName,
    teacherNip,
    headmasterName,
    headmasterNip,
    city,
    jpPerWeek,
    effectiveWeeks,
    matrix,
  } = params;

  const esc = (s: string) => (s || '-').replace(/\|/g, '/').replace(/\n/g, ' ');
  const lines: string[] = [
    `# PROGRAM TAHUNAN (PROTA)`,
    `**${schoolName.toUpperCase()}**`,
    ``,
    `- **Satuan Pendidikan:** ${schoolName}`,
    `- **Mata Pelajaran:** ${matrix.subject}`,
    `- **Fase / Kelas:** Fase ${matrix.phase}${matrix.className ? ` / ${matrix.className}` : ''}`,
    `- **Tahun Pelajaran:** ${matrix.academicYear} (Semester ${matrix.semester})`,
    `- **Guru Penyusun:** ${teacherName}`,
    `- **Tanggal:** ${matrix.updatedAt}`,
    `- **Alokasi JP / Minggu:** ${jpPerWeek} JP`,
    `- **Total Minggu & JP Efektif:** ${effectiveWeeks} Minggu / ${matrix.targetTotalJp} JP`,
    ``,
    `| ELEMEN | CP | MATERI ESENSIAL | TP | ATP | ALOKASI WAKTU (JP) | SEMESTER |`,
    `| :-- | :-- | :-- | :-- | :-- | :-: | :-: |`,
  ];

  matrix.rows.forEach((row) => {
    const tpMd =
      row.tpTexts.length > 0 ? row.tpTexts.map((t) => `• ${esc(t)}`).join('<br>') : '-';
    const atpMd =
      row.atpSteps.length > 0
        ? row.atpSteps.map((st) => `${st.number}. ${esc(st.text)}`).join('<br>')
        : '-';
    const jpMd =
      row.atpSteps.length > 0
        ? row.atpSteps
            .map((st) => {
              if (st.mergeGroupId && st.isMergePrimary === false) {
                return `${st.number}. *ikut ATP ${st.mergedNumbers?.[0] ?? ''}*`;
              }
              if (st.mergeGroupId && (st.mergedCount || 0) > 1) {
                return `ATP ${st.mergedLabel || st.number}. **${st.jp} JP** *(Gabung)*`;
              }
              return `${st.number}. **${st.jp} JP**`;
            })
            .join('<br>') + `<br>*(Subtotal: ${row.rowTotalJp} JP)*`
        : '-';
    const semMd =
      row.atpSteps.length > 0
        ? row.atpSteps
            .map((st) =>
              st.mergeGroupId && st.isMergePrimary === false
                ? `${st.number}. *ikut ATP ${st.mergedNumbers?.[0] ?? ''}*`
                : st.mergeGroupId && (st.mergedCount || 0) > 1
                  ? `ATP ${st.mergedLabel || st.number}. ${st.semester}`
                  : `${st.number}. ${st.semester}`,
            )
            .join('<br>')
        : '-';
    const matMd = row.materialNames.length > 0 ? row.materialNames.map(esc).join('<br>') : '-';

    lines.push(
      `| **${esc(row.element)}** | ${esc(row.cpText)} | ${matMd} | ${tpMd} | ${atpMd} | ${jpMd} | ${semMd} |`,
    );
  });

  lines.push(
    `| **TOTAL ALOKASI WAKTU (JP)** | | **Seluruh Materi Esensial** | **${matrix.totalAtpCount} poin ATP** | *${matrix.isExactMatch ? 'Cocok 100% dengan Total JP Efektif' : `Target: ${matrix.targetTotalJp} JP`}* | **${matrix.grandTotalJp} JP** | Ganjil: ${matrix.ganjilTotalJp} / Genap: ${matrix.genapTotalJp} |`,
    ``,
    `| Mengetahui,<br>Kepala Sekolah | ${city}, ${matrix.updatedAt}<br>Guru Mata Pelajaran |`,
    `| :-- | :-- |`,
    `| <br><br>**${headmasterName}**<br>NIP. ${headmasterNip} | <br><br>**${teacherName}**<br>NIP. ${teacherNip} |`,
  );

  return lines.join('\n');
}

export interface ProtaMatrixStoredConfig {
  mappingId?: string;
  manualTargetJp: number;
  jpOverrides: Record<string, number>;
  semesterOverrides: Record<string, Semester>;
  atpMergeGroups: ProtaAtpMergeGroup[];
  matrixSemesterFilter?: ProtaSemesterFilter;
}

export function getProtaMatrixConfigKey(userId: string, schoolId: string): string {
  return `edulog_prota_matrix_cfg_${userId}_${schoolId}`;
}

export function readProtaMatrixConfig(userId: string, schoolId: string): ProtaMatrixStoredConfig {
  const empty: ProtaMatrixStoredConfig = {
    manualTargetJp: 0,
    jpOverrides: {},
    semesterOverrides: {},
    atpMergeGroups: [],
  };
  try {
    const raw = localStorage.getItem(getProtaMatrixConfigKey(userId, schoolId));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<ProtaMatrixStoredConfig>;
    return {
      mappingId: typeof parsed.mappingId === 'string' ? parsed.mappingId : undefined,
      manualTargetJp:
        typeof parsed.manualTargetJp === 'number' && parsed.manualTargetJp > 0
          ? parsed.manualTargetJp
          : 0,
      jpOverrides:
        parsed.jpOverrides && typeof parsed.jpOverrides === 'object' ? parsed.jpOverrides : {},
      semesterOverrides:
        parsed.semesterOverrides && typeof parsed.semesterOverrides === 'object'
          ? parsed.semesterOverrides
          : {},
      atpMergeGroups: Array.isArray(parsed.atpMergeGroups)
        ? parsed.atpMergeGroups.filter(
            (g) => g && typeof g.id === 'string' && Array.isArray(g.memberKeys) && g.memberKeys.length >= 2,
          )
        : [],
      matrixSemesterFilter:
        parsed.matrixSemesterFilter === 'Ganjil' ||
        parsed.matrixSemesterFilter === 'Genap' ||
        parsed.matrixSemesterFilter === '1 Tahun'
          ? parsed.matrixSemesterFilter
          : undefined,
    };
  } catch {
    return empty;
  }
}

export interface ProtaAtpRppOption extends RpmAtpLink {
  displayNumber: string;
  semester: Semester;
  isMerged: boolean;
  mergedTexts?: string[];
  mergedNumbers?: number[];
  materialNames: string[];
  matchedTpCodes: string[];
}

/**
 * Extracts selectable ATP options strictly from the official Prota Matrix (`buildProtaMatrixFromMapping`)
 * so RPP Modular always mirrors Matriks Program Tahunan (including Gabung ATP merges, JP allocations,
 * and semester overrides) filtered by the selected semester, element, material, and TPs.
 */
export function getProtaMatrixAtpsForRpp(params: {
  userId: string;
  schoolId: string;
  semester: Semester;
  selectedElement?: string;
  selectedMaterialId?: string;
  selectedTps: LearningObjective[];
  tpAtpMappings: TpAtpMappingDoc[];
  curriculumPlans: CurriculumPlan[];
  tps: LearningObjective[];
  materials: LearningMaterial[];
  effectiveWeeks: EffectiveWeekPlan[];
  schoolCalendars: SchoolCalendar[];
  academicYear: string;
  subject: string;
  fallbackPhase?: string;
  fallbackClassName?: string;
}): {
  options: ProtaAtpRppOption[];
  oppositeSemesterCount: number;
  targetTotalJp: number;
} {
  const {
    userId,
    schoolId,
    semester,
    selectedElement,
    selectedMaterialId,
    selectedTps,
    tpAtpMappings,
    curriculumPlans,
    tps,
    materials,
    effectiveWeeks,
    schoolCalendars,
    academicYear,
    subject,
    fallbackPhase = 'D',
    fallbackClassName = '',
  } = params;

  if (selectedTps.length === 0) {
    return { options: [], oppositeSemesterCount: 0, targetTotalJp: 0 };
  }

  const cfg = readProtaMatrixConfig(userId, schoolId);
  const norm = (s?: string) => (s || '').trim().toLowerCase();

  // Compute exact same RPE quota as ProtaPromesView for each semester
  const computeTargetJp = (sem: Semester): number => {
    if (cfg.manualTargetJp > 0 && cfg.matrixSemesterFilter === sem) {
      return cfg.manualTargetJp;
    }
    const cal =
      schoolCalendars.find((c) => c.semester === sem && c.academicYear === academicYear) ||
      schoolCalendars.find((c) => c.semester === sem) ||
      null;
    const rpe =
      effectiveWeeks.find(
        (e) =>
          e.semester === sem &&
          norm(e.subject) === norm(subject) &&
          e.academicYear === academicYear,
      ) ||
      effectiveWeeks.find((e) => e.semester === sem && norm(e.subject) === norm(subject)) ||
      effectiveWeeks.find((e) => e.semester === sem) ||
      null;
    const otherRpe = effectiveWeeks.find((e) => e.semester !== sem) || null;
    const grid = buildPromesWeekGrid({
      academicYear,
      semester: sem,
      calendar: cal,
      rpePlan: rpe,
      fallbackJpPerWeek: otherRpe?.jpPerWeek || rpe?.jpPerWeek || 0,
    });
    return grid.effectiveJpQuota > 0 ? grid.effectiveJpQuota : 102;
  };

  const targetTotalJp = computeTargetJp(semester);
  const oppositeSemester: Semester = semester === 'Ganjil' ? 'Genap' : 'Ganjil';

  const matrix = buildProtaMatrixFromMapping({
    mapping: null,
    allMappings: tpAtpMappings,
    curriculumPlans,
    tps,
    materials,
    totalEffectiveJp: targetTotalJp,
    jpOverrides: cfg.jpOverrides,
    semesterOverrides: cfg.semesterOverrides,
    atpMergeGroups: cfg.atpMergeGroups,
    semesterFilter: semester,
    fallbackSubject: subject,
    fallbackPhase,
    fallbackClassName,
    fallbackAcademicYear: academicYear,
    fallbackSemester: semester,
  });

  const oppositeMatrix = buildProtaMatrixFromMapping({
    mapping: null,
    allMappings: tpAtpMappings,
    curriculumPlans,
    tps,
    materials,
    totalEffectiveJp: computeTargetJp(oppositeSemester),
    jpOverrides: cfg.jpOverrides,
    semesterOverrides: cfg.semesterOverrides,
    atpMergeGroups: cfg.atpMergeGroups,
    semesterFilter: oppositeSemester,
    fallbackSubject: subject,
    fallbackPhase,
    fallbackClassName,
    fallbackAcademicYear: academicYear,
    fallbackSemester: oppositeSemester,
  });

  const targetElNorm = norm(selectedElement);
  const selectedTpIds = new Set(selectedTps.map((t) => t.id));
  const selectedTpCodes = new Set(selectedTps.map((t) => norm(t.code)).filter(Boolean));
  const selectedTpDescs = new Set(
    selectedTps.map((t) => norm(t.description).replace(/\s+/g, ' ')).filter(Boolean),
  );

  const rowMatchesSelection = (row: ProtaMatrixRow): boolean => {
    if (targetElNorm && norm(row.element) !== targetElNorm) return false;
    if (
      selectedMaterialId &&
      Array.isArray(row.materialIds) &&
      row.materialIds.length > 0 &&
      !row.materialIds.includes(selectedMaterialId)
    ) {
      return false;
    }
    const idMatch = (row.tpIds || []).some((id) => selectedTpIds.has(id));
    const codeMatch = (row.tpCodes || []).some((c) => selectedTpCodes.has(norm(c)));
    const descMatch = (row.tpTexts || []).some((txt) =>
      selectedTpDescs.has(norm(txt).replace(/\s+/g, ' ')),
    );
    return idMatch || codeMatch || descMatch;
  };

  const extractOptionsFromMatrix = (m: ProtaMatrixResult): ProtaAtpRppOption[] => {
    const out: ProtaAtpRppOption[] = [];
    const seenKeys = new Set<string>();
    m.rows.filter(rowMatchesSelection).forEach((row) => {
      const matchedTpCodes = (row.tpCodes || []).filter((c) => selectedTpCodes.has(norm(c)));
      row.atpSteps.forEach((step) => {
        // Only emit primary entry for merged ATP groups so RPP matches Prota 1:1
        if (step.isMergePrimary === false) return;
        const isMerged = Boolean(step.mergeGroupId && (step.mergedCount || 1) > 1);
        const optionId = isMerged ? step.mergeGroupId! : step.key;
        if (seenKeys.has(optionId)) return;
        seenKeys.add(optionId);

        const displayNumber = isMerged
          ? step.mergedLabel || formatMergedAtpNumbers(step.mergedNumbers || [step.number])
          : String(step.number);
        const mergedTexts =
          isMerged && step.mergedTexts && step.mergedTexts.length > 0
            ? step.mergedTexts
            : undefined;
        const label = mergedTexts ? mergedTexts.join(' ; ') : step.text;

        out.push({
          id: optionId,
          label,
          element: row.element,
          tpCodes: matchedTpCodes.length > 0 ? matchedTpCodes : row.tpCodes,
          estimatedJp: step.jp,
          displayNumber,
          semester: step.semester,
          isMerged,
          mergedTexts,
          mergedNumbers: step.mergedNumbers,
          materialNames: row.materialNames,
          matchedTpCodes,
        });
      });
    });
    return out;
  };

  const options = extractOptionsFromMatrix(matrix);
  const oppositeSemesterCount = extractOptionsFromMatrix(oppositeMatrix).length;

  return { options, oppositeSemesterCount, targetTotalJp };
}



