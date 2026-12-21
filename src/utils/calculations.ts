import {
  DEFAULT_UH_COLUMNS,
  LEGACY_SUMMATIVE_UH_KEY,
  SUMMATIVE_UH_KEY,
  type AttendanceSheet,
  type LearningObjective,
  type SchoolClass,
  type Student,
  type StudentGrade,
} from '../types/edulog';

export function getClassUhColumns(schoolClass: SchoolClass): string[] {
  const cols = schoolClass.weights.dailyTestColumns;
  if (Array.isArray(cols) && cols.length > 0) {
    return cols;
  }
  return [...DEFAULT_UH_COLUMNS];
}

export function getStudentUhScores(grade?: StudentGrade): Record<string, number | null> {
  const current = grade?.tpScores?.[SUMMATIVE_UH_KEY]?.summative;
  const legacy = grade?.tpScores?.[LEGACY_SUMMATIVE_UH_KEY]?.summative;
  if (legacy && current) return { ...legacy, ...current };
  return current || legacy || {};
}

export interface TpCalculation {
  tpId: string;
  code: string;
  description: string;
  formativeAvg: number | null;
  summativeAvg: number | null;
  tpFinal: number | null;
}

export interface StudentGradeSummary {
  studentId: string;
  perTp: TpCalculation[];
  formativeOverall: number | null;
  uhAvg: number | null;
  stsScore: number | null;
  sasScore: number | null;
  summativeOverall: number | null;
  finalScore: number | null;
  predicate: 'A' | 'B' | 'C' | 'D' | '-';
  isComplete: boolean; // Tuntas / KKTP
  highestTp: TpCalculation | null;
  lowestTp: TpCalculation | null;
  competencyDescription: string;
}

export interface AttendanceSummary {
  studentId: string;
  H: number;
  S: number;
  I: number;
  A: number;
  totalDays: number;
  percentage: number;
}

export function averageNumbers(values: Array<number | null | undefined>): number | null {
  const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) return null;
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return Math.round((sum / valid.length) * 10) / 10;
}

export function getPredicate(score: number | null, kktp: number): 'A' | 'B' | 'C' | 'D' | '-' {
  if (score === null) return '-';
  if (score >= Math.max(90, kktp + 15)) return 'A';
  if (score >= kktp + 6) return 'B';
  if (score >= kktp) return 'C';
  return 'D';
}

export function calculateStudentGradeSummary(
  schoolClass: SchoolClass,
  student: Student,
  tps: LearningObjective[],
  grade?: StudentGrade,
): StudentGradeSummary {
  const weights = schoolClass.weights;
  const perTp: TpCalculation[] = tps.map((tp) => {
    const entry = grade?.tpScores?.[tp.id];
    const formVals = tp.formativeColumns.map((col) => entry?.formative?.[col] ?? null);
    const sumVals = tp.summativeColumns.map((col) => entry?.summative?.[col] ?? null);
    const formativeAvg = averageNumbers(formVals);
    const summativeAvg = averageNumbers(sumVals);

    let tpFinal: number | null = null;
    if (formativeAvg !== null && summativeAvg !== null) {
      const total = weights.formativeWeight + weights.summativeWeight || 100;
      tpFinal =
        Math.round(
          ((formativeAvg * weights.formativeWeight + summativeAvg * weights.summativeWeight) /
            total) *
            10,
        ) / 10;
    } else if (summativeAvg !== null) {
      tpFinal = summativeAvg;
    } else if (formativeAvg !== null) {
      tpFinal = formativeAvg;
    }

    return {
      tpId: tp.id,
      code: tp.code,
      description: tp.description,
      formativeAvg,
      summativeAvg,
      tpFinal,
    };
  });

  const formativeOverall = averageNumbers(perTp.map((x) => x.formativeAvg));
  const legacyTpSummativeAvg = averageNumbers(perTp.map((x) => x.summativeAvg));

  // Dedicated Summative Assessment: dynamic Ulangan Harian (UH) + fixed STS + fixed SAS
  const uhColumns = getClassUhColumns(schoolClass);
  const uhEntry = getStudentUhScores(grade);
  const uhVals = uhColumns.map((col) => uhEntry[col] ?? null);
  const uhAvg = averageNumbers(uhVals);
  const stsScore =
    typeof grade?.sts === 'number' && Number.isFinite(grade.sts) ? grade.sts : null;
  const sasScore =
    typeof grade?.sas === 'number' && Number.isFinite(grade.sas) ? grade.sas : null;

  const effectiveUhOrLegacy = uhAvg !== null ? uhAvg : legacyTpSummativeAvg;
  const summativeOverall = averageNumbers([effectiveUhOrLegacy, stsScore, sasScore]);

  let finalScore: number | null = null;
  if (weights.useStsSas) {
    // Blend Formative + UH as base, then mix with fixed STS & SAS weights
    let baseScore: number | null = null;
    if (formativeOverall !== null && effectiveUhOrLegacy !== null) {
      const fTotal = weights.formativeWeight + weights.summativeWeight || 100;
      baseScore =
        (formativeOverall * weights.formativeWeight +
          effectiveUhOrLegacy * weights.summativeWeight) /
        fTotal;
    } else if (effectiveUhOrLegacy !== null) {
      baseScore = effectiveUhOrLegacy;
    } else if (formativeOverall !== null) {
      baseScore = formativeOverall;
    }

    const parts: Array<{ val: number; w: number }> = [];
    const baseShare = Math.max(0, 100 - weights.stsWeight - weights.sasWeight);
    if (baseScore !== null && baseShare > 0) parts.push({ val: baseScore, w: baseShare });
    if (stsScore !== null && weights.stsWeight > 0) parts.push({ val: stsScore, w: weights.stsWeight });
    if (sasScore !== null && weights.sasWeight > 0) parts.push({ val: sasScore, w: weights.sasWeight });
    if (parts.length > 0) {
      const denom = parts.reduce((acc, p) => acc + p.w, 0);
      finalScore =
        Math.round((parts.reduce((acc, p) => acc + p.val * p.w, 0) / denom) * 10) / 10;
    }
  } else {
    if (formativeOverall !== null && summativeOverall !== null) {
      const total = weights.formativeWeight + weights.summativeWeight || 100;
      finalScore =
        Math.round(
          ((formativeOverall * weights.formativeWeight +
            summativeOverall * weights.summativeWeight) /
            total) *
            10,
        ) / 10;
    } else if (summativeOverall !== null) {
      finalScore = summativeOverall;
    } else if (formativeOverall !== null) {
      finalScore = formativeOverall;
    }
  }

  const scoredTps = perTp.filter((p) => p.tpFinal !== null);
  let highestTp: TpCalculation | null = null;
  let lowestTp: TpCalculation | null = null;
  if (scoredTps.length > 0) {
    highestTp = [...scoredTps].sort((a, b) => (b.tpFinal ?? 0) - (a.tpFinal ?? 0))[0];
    lowestTp = [...scoredTps].sort((a, b) => (a.tpFinal ?? 0) - (b.tpFinal ?? 0))[0];
  }

  let competencyDescription = 'Belum ada data nilai yang dimasukkan.';
  if (highestTp && lowestTp) {
    const highDesc = highestTp.description.replace(/\.$/, '').toLowerCase();
    const lowDesc = lowestTp.description.replace(/\.$/, '').toLowerCase();
    if (highestTp.tpId === lowestTp.tpId) {
      competencyDescription =
        (highestTp.tpFinal ?? 0) >= schoolClass.kktp
          ? `Menunjukkan penguasaan yang baik dalam ${highDesc}.`
          : `Perlu bimbingan lebih lanjut dalam ${highDesc}.`;
    } else {
      const lowPrefix =
        (lowestTp.tpFinal ?? 0) >= schoolClass.kktp
          ? 'dan cukup baik dalam'
          : 'namun masih perlu bimbingan dalam';
      competencyDescription = `Menunjukkan penguasaan sangat baik dalam ${highDesc}, ${lowPrefix} ${lowDesc}.`;
    }
  }

  const predicate = getPredicate(finalScore, schoolClass.kktp);
  const isComplete = finalScore !== null && finalScore >= schoolClass.kktp;

  return {
    studentId: student.id,
    perTp,
    formativeOverall,
    uhAvg,
    stsScore,
    sasScore,
    summativeOverall,
    finalScore,
    predicate,
    isComplete,
    highestTp,
    lowestTp,
    competencyDescription,
  };
}

export interface RapotRowSummary {
  student: Student;
  tpAvg: number | null;
  uhAvg: number | null;
  stsScore: number | null;
  sasScore: number | null;
  rapotScore: number | null; // Math.round((TP + UH + STS + SAS) / 4)
  rapotScoreExact: number | null;
  componentCount: number; // 0..4 (TP, UH, STS, SAS)
  lowestTps: TpCalculation[];
  highestTps: TpCalculation[];
  lowestDescription: string;
  highestDescription: string;
  isComplete: boolean;
}

function cleanTpPhrase(text: string): string {
  return (text || '').trim().replace(/\.+$/, '').trim();
}

function joinIndonesianList(items: string[]): string {
  const cleaned = items.map(cleanTpPhrase).filter(Boolean);
  if (cleaned.length === 0) return '';
  if (cleaned.length === 1) return cleaned[0];
  if (cleaned.length === 2) return `${cleaned[0]} dan ${cleaned[1]}`;
  return `${cleaned.slice(0, -1).join(', ')}, dan ${cleaned[cleaned.length - 1]}`;
}

export function calculateRapotRowSummary(
  schoolClass: SchoolClass,
  student: Student,
  tps: LearningObjective[],
  grade?: StudentGrade,
): RapotRowSummary {
  const base = calculateStudentGradeSummary(schoolClass, student, tps, grade);
  const scoredTps = base.perTp.filter(
    (p): p is TpCalculation & { tpFinal: number } => p.tpFinal !== null && Number.isFinite(p.tpFinal),
  );

  // Exact unrounded averages so (TP + UH + STS + SAS) / 4 matches manual Excel calculations
  const tpAvgExact =
    scoredTps.length > 0
      ? scoredTps.reduce((sum, p) => sum + p.tpFinal, 0) / scoredTps.length
      : null;
  const tpAvg = tpAvgExact !== null ? Math.round(tpAvgExact * 10) / 10 : null;

  const uhColumns = getClassUhColumns(schoolClass);
  const uhEntry = getStudentUhScores(grade);
  const validUhVals = uhColumns
    .map((col) => uhEntry[col] ?? null)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const legacySummativeVals = base.perTp
    .map((p) => p.summativeAvg)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const uhAvgExact =
    validUhVals.length > 0
      ? validUhVals.reduce((sum, v) => sum + v, 0) / validUhVals.length
      : legacySummativeVals.length > 0
        ? legacySummativeVals.reduce((sum, v) => sum + v, 0) / legacySummativeVals.length
        : null;
  const uhAvg = uhAvgExact !== null ? Math.round(uhAvgExact * 10) / 10 : null;

  const stsScore = base.stsScore;
  const sasScore = base.sasScore;

  const components: number[] = [];
  if (tpAvgExact !== null) components.push(tpAvgExact);
  if (uhAvgExact !== null) components.push(uhAvgExact);
  if (stsScore !== null) components.push(stsScore);
  if (sasScore !== null) components.push(sasScore);

  const componentCount = components.length;
  const rapotScoreExact =
    componentCount > 0 ? components.reduce((sum, v) => sum + v, 0) / componentCount : null;
  const rapotScore = rapotScoreExact !== null ? Math.round(rapotScoreExact) : null;

  let lowestTps: TpCalculation[] = [];
  let highestTps: TpCalculation[] = [];
  let lowestDescription = 'Belum ada nilai TP yang dimasukkan.';
  let highestDescription = 'Belum ada nilai TP yang dimasukkan.';

  if (scoredTps.length > 0) {
    const minVal = Math.min(...scoredTps.map((p) => p.tpFinal));
    const maxVal = Math.max(...scoredTps.map((p) => p.tpFinal));
    lowestTps = scoredTps.filter((p) => p.tpFinal === minVal);
    highestTps = scoredTps.filter((p) => p.tpFinal === maxVal);

    const lowPhrase = joinIndonesianList(lowestTps.map((t) => t.description));
    const highPhrase = joinIndonesianList(highestTps.map((t) => t.description));

    if (minVal === maxVal) {
      if (minVal >= schoolClass.kktp) {
        highestDescription = `Menunjukkan pemahaman dalam ${highPhrase}.`;
        lowestDescription = `Sudah cukup baik dalam ${lowPhrase}.`;
      } else {
        lowestDescription = `Perlu bimbingan dalam ${lowPhrase}.`;
        highestDescription = `Perlu peningkatan dalam ${highPhrase}.`;
      }
    } else {
      lowestDescription = `Perlu bimbingan dalam ${lowPhrase}.`;
      highestDescription = `Menunjukkan pemahaman dalam ${highPhrase}.`;
    }
  }

  return {
    student,
    tpAvg,
    uhAvg,
    stsScore,
    sasScore,
    rapotScore,
    rapotScoreExact,
    componentCount,
    lowestTps,
    highestTps,
    lowestDescription,
    highestDescription,
    isComplete: rapotScore !== null && rapotScore >= schoolClass.kktp,
  };
}

export function calculateAttendanceSummary(
  studentId: string,
  sheets: AttendanceSheet[],
): AttendanceSummary {
  let H = 0;
  let S = 0;
  let I = 0;
  let A = 0;
  sheets.forEach((sheet) => {
    const code = sheet.records[studentId];
    if (code === 'H') H += 1;
    else if (code === 'S') S += 1;
    else if (code === 'I') I += 1;
    else if (code === 'A') A += 1;
  });
  const totalDays = H + S + I + A;
  const percentage = totalDays > 0 ? Math.round((H / totalDays) * 1000) / 10 : 100;
  return { studentId, H, S, I, A, totalDays, percentage };
}

export function buildScoreDistribution(scores: Array<number | null>) {
  const buckets = [
    { range: '90–100', count: 0, fill: '#059669' },
    { range: '80–89', count: 0, fill: '#4F46E5' },
    { range: '70–79', count: 0, fill: '#0EA5E9' },
    { range: '60–69', count: 0, fill: '#D97706' },
    { range: '< 60', count: 0, fill: '#DC2626' },
  ];
  scores.forEach((s) => {
    if (s === null) return;
    if (s >= 90) buckets[0].count += 1;
    else if (s >= 80) buckets[1].count += 1;
    else if (s >= 70) buckets[2].count += 1;
    else if (s >= 60) buckets[3].count += 1;
    else buckets[4].count += 1;
  });
  return buckets;
}

export function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (cell: string | number) => {
    const str = String(cell ?? '');
    if (/[",\n;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function compareStudentNames(
  a: { name: string; nis?: string },
  b: { name: string; nis?: string },
): number {
  const nameCmp = (a.name || '')
    .trim()
    .localeCompare((b.name || '').trim(), 'id', { sensitivity: 'base', numeric: true });
  if (nameCmp !== 0) return nameCmp;
  return (a.nis || '')
    .trim()
    .localeCompare((b.nis || '').trim(), 'id', { sensitivity: 'base', numeric: true });
}

export function sortStudentsAlphabetically<T extends { name: string; nis?: string }>(
  list: T[],
): T[] {
  return [...list].sort(compareStudentNames);
}

export function normalizeTpCode(code: string): string {
  return (code || '').trim().toLowerCase();
}

export function resolveUnifiedTeacherTps(
  userTps: LearningObjective[],
  preferredClassId?: string,
): LearningObjective[] {
  const byCode = new Map<string, LearningObjective>();

  for (const tp of userTps) {
    const key = normalizeTpCode(tp.code) || tp.id;
    const current = byCode.get(key);
    if (!current) {
      byCode.set(key, tp);
      continue;
    }

    const tpMatchesClass = Boolean(preferredClassId && tp.classId === preferredClassId);
    const curMatchesClass = Boolean(preferredClassId && current.classId === preferredClassId);

    if (tpMatchesClass && !curMatchesClass) {
      byCode.set(key, tp);
    } else if (tpMatchesClass === curMatchesClass) {
      if ((tp.updatedAt || '').localeCompare(current.updatedAt || '') > 0) {
        byCode.set(key, tp);
      }
    }
  }

  return Array.from(byCode.values()).sort((a, b) =>
    (a.code || '')
      .trim()
      .localeCompare((b.code || '').trim(), 'id', { sensitivity: 'base', numeric: true }),
  );
}

export function downloadJsonFile(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
