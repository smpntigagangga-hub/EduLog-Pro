import type {
  CurriculumPlan,
  EffectiveWeekPlan,
  LearningMaterial,
  LearningObjective,
  LessonPlan,
  RpmActivityStep,
  RpmAtpLink,
  RpmLearningExperience,
  RpmMeetingScheduleItem,
  RpmModularData,
  RpmModuleHistoryEntry,
  RpmModuleKey,
  RpmModelKey,
  RpmRubricCriterion,
  TpAtpMappingDoc,
} from '../types/edulog';
import { createSafeId } from '../types/edulog';

export interface GraduateDimensionOption {
  key: string;
  label: string;
  description: string;
}

export const GRADUATE_DIMENSIONS: GraduateDimensionOption[] = [
  {
    key: 'Keimanan dan Ketakwaan terhadap Tuhan YME',
    label: 'Keimanan & Ketakwaan',
    description: 'Menghayati nilai religius, akhlak mulia, empati, dan rasa syukur dalam tindakan belajar.',
  },
  {
    key: 'Kewargaan',
    label: 'Kewargaan',
    description: 'Menghargai keberagaman, peduli lingkungan sosial, taat aturan, dan bertanggung jawab sebagai warga.',
  },
  {
    key: 'Penalaran Kritis',
    label: 'Penalaran Kritis',
    description: 'Menganalisis informasi, memverifikasi bukti, menarik simpulan logis, dan memecahkan masalah.',
  },
  {
    key: 'Kreativitas',
    label: 'Kreativitas',
    description: 'Mengembangkan gagasan orisinal, solusi alternatif, serta karya yang bermakna dan kontekstual.',
  },
  {
    key: 'Kolaborasi',
    label: 'Kolaborasi',
    description: 'Bekerja sama secara aktif, berbagi peran adil, saling mendengarkan, dan berkontribusi dalam tim.',
  },
  {
    key: 'Kemandirian',
    label: 'Kemandirian',
    description: 'Mengelola waktu, sumber belajar, dan tanggung jawab diri untuk menuntaskan target pembelajaran.',
  },
  {
    key: 'Kesehatan',
    label: 'Kesehatan',
    description: 'Menjaga kesehatan fisik, mental, emosi positif, serta keseimbangan saat beraktivitas belajar.',
  },
  {
    key: 'Komunikasi',
    label: 'Komunikasi',
    description: 'Menyampaikan ide secara runtut, santun, jelas, dan efektif secara lisan maupun tertulis.',
  },
];

export interface LearningModelSpec {
  key: RpmModelKey;
  label: string;
  shortLabel: string;
  description: string;
  bestForKeywords: string[];
  bestForSummary: string;
  syntax: string[];
  defaultMinuteShares: number[];
}

export const LEARNING_MODELS: LearningModelSpec[] = [
  {
    key: 'PBL',
    label: 'Problem-Based Learning (PBL)',
    shortLabel: 'PBL',
    description: 'Pembelajaran berbasis masalah kontekstual untuk melatih analisis, kolaborasi, dan solusi.',
    bestForKeywords: ['masalah', 'analisis', 'menganalisis', 'evaluasi', 'mengevaluasi', 'argumen', 'solusi', 'kasus', 'dampak', 'tanggapan', 'mengidentifikasi'],
    bestForSummary: 'TP yang menuntut pemecahan masalah nyata, analisis kasus, dan perumusan solusi.',
    syntax: [
      'Orientasi peserta didik pada masalah',
      'Mengorganisasikan peserta didik untuk belajar',
      'Membimbing penyelidikan individu maupun kelompok',
      'Mengembangkan dan menyajikan hasil karya',
      'Menganalisis dan mengevaluasi proses pemecahan masalah',
    ],
    defaultMinuteShares: [0.16, 0.14, 0.34, 0.22, 0.14],
  },
  {
    key: 'PjBL',
    label: 'Project-Based Learning (PjBL)',
    shortLabel: 'PjBL',
    description: 'Pembelajaran berbasis proyek terstruktur yang bermuara pada produk atau karya nyata.',
    bestForKeywords: ['proyek', 'membuat', 'merancang', 'mencipta', 'menyusun', 'karya', 'produk', 'menulis', 'poster', 'video', 'laporan', 'memproduksi'],
    bestForSummary: 'TP yang menghasilkan produk, karya tertulis/visual, atau proyek bermakna dalam beberapa langkah.',
    syntax: [
      'Penentuan pertanyaan mendasar',
      'Mendesain perencanaan proyek',
      'Menyusun jadwal pelaksanaan',
      'Memonitor peserta didik dan kemajuan proyek',
      'Menguji hasil',
      'Mengevaluasi pengalaman',
    ],
    defaultMinuteShares: [0.12, 0.18, 0.10, 0.30, 0.18, 0.12],
  },
  {
    key: 'Discovery Learning',
    label: 'Discovery Learning',
    shortLabel: 'Discovery',
    description: 'Peserta didik menemukan sendiri konsep, pola, atau kaidah melalui eksplorasi data.',
    bestForKeywords: ['menemukan', 'ciri', 'pola', 'struktur', 'kaidah', 'konsep', 'mengklasifikasi', 'membandingkan', 'mengidentifikasi', 'menelaah', 'memahami'],
    bestForSummary: 'TP yang bertujuan menemukan konsep, struktur teks, kaidah kebahasaan, atau rumus.',
    syntax: [
      'Pemberian rangsangan (Stimulation)',
      'Pernyataan/identifikasi masalah (Problem Statement)',
      'Pengumpulan data (Data Collection)',
      'Pengolahan data (Data Processing)',
      'Pembuktian (Verification)',
      'Menarik simpulan/generalisasi (Generalization)',
    ],
    defaultMinuteShares: [0.14, 0.12, 0.22, 0.22, 0.16, 0.14],
  },
  {
    key: 'Inquiry Learning',
    label: 'Inquiry Learning',
    shortLabel: 'Inquiry',
    description: 'Penyelidikan sistematis berbasis pertanyaan kritis, hipotesis, dan pembuktian.',
    bestForKeywords: ['menyelidiki', 'hipotesis', 'eksperimen', 'menguji', 'membuktikan', 'meneliti', 'observasi', 'data', 'fenomena'],
    bestForSummary: 'TP yang melibatkan observasi, pengujian hipotesis, dan verifikasi berbasis bukti.',
    syntax: [
      'Orientasi dan perumusan masalah',
      'Merumuskan hipotesis',
      'Mengumpulkan data/bukti penyelidikan',
      'Menguji hipotesis',
      'Merumuskan kesimpulan',
    ],
    defaultMinuteShares: [0.16, 0.16, 0.32, 0.20, 0.16],
  },
  {
    key: 'Cooperative Learning',
    label: 'Cooperative Learning',
    shortLabel: 'Cooperative',
    description: 'Belajar kelompok terstruktur dengan tanggung jawab individu dan saling ketergantungan positif.',
    bestForKeywords: ['diskusi', 'kelompok', 'kerja sama', 'kolaborasi', 'berbicara', 'mempresentasikan', 'menyajikan', 'debat', 'tanggapan', 'wawancara'],
    bestForSummary: 'TP yang menekankan diskusi, berbagi peran, komunikasi lisan, dan kerja tim.',
    syntax: [
      'Menyampaikan tujuan dan memotivasi siswa',
      'Menyajikan informasi secara terarah',
      'Mengorganisasikan siswa ke dalam kelompok belajar',
      'Membimbing kelompok bekerja dan belajar',
      'Evaluasi hasil belajar kelompok',
      'Memberikan penghargaan dan penguatan',
    ],
    defaultMinuteShares: [0.10, 0.14, 0.12, 0.34, 0.20, 0.10],
  },
  {
    key: 'CTL',
    label: 'Contextual Teaching and Learning (CTL)',
    shortLabel: 'CTL',
    description: 'Mengaitkan materi dengan pengalaman nyata sehari-hari agar belajar terasa relevan.',
    bestForKeywords: ['konteks', 'kehidupan', 'sehari-hari', 'lingkungan', 'menerapkan', 'pengalaman', 'budaya', 'komunikasi', 'nyata'],
    bestForSummary: 'TP yang sangat dekat dengan situasi nyata siswa dan penerapan konsep dalam kehidupan.',
    syntax: [
      'Konstruktivisme (membangun koneksi pengalaman awal)',
      'Menemukan (Inquiry) dalam konteks nyata',
      'Bertanya (Questioning) secara kritis',
      'Masyarakat belajar (Learning Community)',
      'Pemodelan (Modeling) contoh autentik',
      'Refleksi dan penilaian autentik',
    ],
    defaultMinuteShares: [0.14, 0.22, 0.12, 0.22, 0.16, 0.14],
  },
  {
    key: 'Direct Instruction',
    label: 'Direct Instruction (Pembelajaran Langsung)',
    shortLabel: 'Direct',
    description: 'Pengajaran eksplisit bertahap melalui pemodelan, latihan terbimbing, dan latihan mandiri.',
    bestForKeywords: ['mempraktikkan', 'menggunakan', 'menghitung', 'melafalkan', 'membaca nyaring', 'latihan', 'prosedur', 'teknik', 'kaidah'],
    bestForSummary: 'TP prosedural atau keterampilan dasar yang memerlukan pemodelan langsung dari guru.',
    syntax: [
      'Menyampaikan tujuan dan mempersiapkan siswa',
      'Mendemonstrasikan pengetahuan atau keterampilan (Modeling)',
      'Membimbing latihan terstruktur',
      'Mengecek pemahaman dan memberi umpan balik',
      'Memberikan kesempatan latihan lanjutan/mandiri',
    ],
    defaultMinuteShares: [0.12, 0.22, 0.24, 0.18, 0.24],
  },
  {
    key: 'Lainnya',
    label: 'Model Lainnya (Kustom)',
    shortLabel: 'Kustom',
    description: 'Gunakan model pembelajaran khusus sesuai kebutuhan mata pelajaran dan karakteristik kelas.',
    bestForKeywords: [],
    bestForSummary: 'Fleksibel sesuai sintaks yang guru tentukan.',
    syntax: [
      'Orientasi dan eksplorasi konsep',
      'Aktivitas inti terbimbing',
      'Penerapan dan kolaborasi peserta didik',
      'Presentasi/produk dan umpan balik',
    ],
    defaultMinuteShares: [0.20, 0.28, 0.30, 0.22],
  },
];

export function getLearningModelSpec(modelKey: RpmModelKey): LearningModelSpec {
  return LEARNING_MODELS.find((m) => m.key === modelKey) || LEARNING_MODELS[0];
}

export function detectBestFitModel(tpTexts: string[]): {
  recommended: RpmModelKey;
  reason: string;
} {
  const combined = tpTexts.join(' ').toLowerCase();
  let bestKey: RpmModelKey = 'PBL';
  let bestScore = -1;
  for (const model of LEARNING_MODELS) {
    if (model.key === 'Lainnya') continue;
    let score = 0;
    for (const kw of model.bestForKeywords) {
      if (combined.includes(kw)) score += kw.includes(' ') ? 2 : 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestKey = model.key;
    }
  }
  const spec = getLearningModelSpec(bestKey);
  return {
    recommended: bestKey,
    reason:
      bestScore > 0
        ? `Berdasarkan kata kerja operasional pada TP, ${spec.shortLabel} sangat sesuai: ${spec.bestForSummary}`
        : `Secara umum ${spec.shortLabel} efektif untuk pembelajaran mendalam berbasis konteks.`,
  };
}

export function detectDefaultMinutesPerJp(educationLevel?: string): number {
  switch (educationLevel) {
    case 'SD':
      return 35;
    case 'SMA':
    case 'SMK':
      return 45;
    default:
      return 40;
  }
}

export function computeTotalMinutes(jpCount: number, minutesPerJp: number): number {
  const jp = Math.max(0, Math.round(Number(jpCount) || 0));
  const mins = Math.max(0, Math.round(Number(minutesPerJp) || 0));
  return jp * mins;
}

export function buildMeetingSchedules(
  meetingCount: number,
  fallbackJp: number,
  fallbackMinutesPerJp: number,
  existing?: RpmMeetingScheduleItem[],
): RpmMeetingScheduleItem[] {
  const safeCount = Math.max(1, Math.min(20, Math.round(Number(meetingCount) || 1)));
  const safeFallbackJp = Math.max(1, Math.min(20, Math.round(Number(fallbackJp) || 2)));
  const safeFallbackMin = Math.max(10, Math.min(120, Math.round(Number(fallbackMinutesPerJp) || 40)));
  const prevList = Array.isArray(existing) ? existing : [];

  const result: RpmMeetingScheduleItem[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    const prev = prevList[i];
    const last = result.length > 0 ? result[result.length - 1] : undefined;
    const jp = Math.max(
      1,
      Math.min(20, Math.round(Number(prev?.jp) || last?.jp || safeFallbackJp)),
    );
    const minutesPerJp = Math.max(
      10,
      Math.min(120, Math.round(Number(prev?.minutesPerJp) || last?.minutesPerJp || safeFallbackMin)),
    );
    result.push({
      meetingNumber: i + 1,
      jp,
      minutesPerJp,
      targetMinutes: computeTotalMinutes(jp, minutesPerJp),
    });
  }
  return result;
}

export interface MeetingScheduleSummary {
  meetingCount: number;
  totalJp: number;
  totalMinutes: number;
  allSameJp: boolean;
  allSameMinutes: boolean;
  firstJp: number;
  firstMinutesPerJp: number;
  avgJpPerMeeting: number;
  allocationLabel: string;
}

export function summarizeMeetingSchedules(
  schedules: RpmMeetingScheduleItem[],
): MeetingScheduleSummary {
  const safeList =
    Array.isArray(schedules) && schedules.length > 0
      ? schedules
      : buildMeetingSchedules(1, 2, 40);
  const meetingCount = safeList.length;
  const totalJp = safeList.reduce((acc, s) => acc + Math.max(1, Math.round(Number(s.jp) || 1)), 0);
  const totalMinutes = safeList.reduce(
    (acc, s) => acc + Math.max(10, Math.round(Number(s.targetMinutes) || computeTotalMinutes(s.jp, s.minutesPerJp))),
    0,
  );
  const firstJp = safeList[0].jp;
  const firstMinutesPerJp = safeList[0].minutesPerJp;
  const allSameJp = safeList.every((s) => s.jp === firstJp);
  const allSameMinutes = safeList.every((s) => s.minutesPerJp === firstMinutesPerJp);
  const avgJpPerMeeting = Math.max(1, Math.round(totalJp / meetingCount));

  let allocationLabel = '';
  if (meetingCount === 1) {
    allocationLabel = `${totalJp} JP × ${firstMinutesPerJp} menit (${totalMinutes} menit)`;
  } else if (allSameJp && allSameMinutes) {
    allocationLabel = `${totalJp} JP × ${firstMinutesPerJp} mnt (${meetingCount}×${firstJp} JP, ${totalMinutes} mnt)`;
  } else {
    const detail = allSameMinutes
      ? safeList.map((s) => `P${s.meetingNumber}:${s.jp}JP`).join(', ')
      : safeList.map((s) => `P${s.meetingNumber}:${s.jp}×${s.minutesPerJp}m`).join(', ');
    const full = `${totalJp} JP (${detail}; ${totalMinutes} mnt)`;
    allocationLabel = full.length <= 80 ? full : `${totalJp} JP (${meetingCount} pertemuan; ${totalMinutes} mnt)`;
  }

  return {
    meetingCount,
    totalJp,
    totalMinutes,
    allSameJp,
    allSameMinutes,
    firstJp,
    firstMinutesPerJp,
    avgJpPerMeeting,
    allocationLabel,
  };
}

export interface TimeBalanceSummary {
  memahamiMinutes: number;
  mengaplikasiMinutes: number;
  merefleksiMinutes: number;
  usedMinutes: number;
  targetMinutes: number;
  diffMinutes: number;
  isBalanced: boolean;
  allMeetingsBalanced: boolean;
}

export function computeTimeBalance(
  exp: RpmLearningExperience | undefined,
  targetMinutes: number,
  meetingSchedules?: RpmMeetingScheduleItem[],
): TimeBalanceSummary {
  const sum = (steps?: RpmActivityStep[]) =>
    (steps || []).reduce((acc, s) => acc + Math.max(0, Math.round(Number(s.durationMinutes) || 0)), 0);
  const meetings = Array.isArray(exp?.meetingExperiences) ? exp.meetingExperiences : [];
  const memahamiMinutes =
    meetings.length > 0
      ? meetings.reduce((acc, m) => acc + sum(m.memahami?.steps), 0)
      : sum(exp?.memahami?.steps);
  const mengaplikasiMinutes =
    meetings.length > 0
      ? meetings.reduce((acc, m) => acc + sum(m.mengaplikasi?.steps), 0)
      : sum(exp?.mengaplikasi?.steps);
  const merefleksiMinutes =
    meetings.length > 0
      ? meetings.reduce((acc, m) => acc + sum(m.merefleksi?.steps), 0)
      : sum(exp?.merefleksi?.steps);
  const usedMinutes = memahamiMinutes + mengaplikasiMinutes + merefleksiMinutes;

  const scheduleTargetSum =
    Array.isArray(meetingSchedules) && meetingSchedules.length >= 2
      ? meetingSchedules.reduce((acc, s) => acc + Math.max(0, Math.round(Number(s.targetMinutes) || 0)), 0)
      : 0;
  const target = scheduleTargetSum > 0 ? scheduleTargetSum : Math.max(0, Math.round(Number(targetMinutes) || 0));
  const diffMinutes = usedMinutes - target;

  let allMeetingsBalanced = true;
  if (meetings.length >= 2) {
    const perMeetingDefault = Math.round(target / meetings.length);
    allMeetingsBalanced = meetings.every((m, idx) => {
      const mUsed = sum(m.memahami?.steps) + sum(m.mengaplikasi?.steps) + sum(m.merefleksi?.steps);
      const mTarget = Math.max(
        0,
        Math.round(Number(meetingSchedules?.[idx]?.targetMinutes ?? m.targetMinutes ?? perMeetingDefault) || 0),
      );
      return mTarget > 0 && mUsed === mTarget;
    });
  }

  return {
    memahamiMinutes,
    mengaplikasiMinutes,
    merefleksiMinutes,
    usedMinutes,
    targetMinutes: target,
    diffMinutes,
    isBalanced: target > 0 && diffMinutes === 0 && allMeetingsBalanced,
    allMeetingsBalanced,
  };
}

function normalizePhaseSetMinutes(
  phases: Pick<RpmLearningExperience, 'memahami' | 'mengaplikasi' | 'merefleksi'>,
  targetMinutes: number,
): Pick<RpmLearningExperience, 'memahami' | 'mengaplikasi' | 'merefleksi'> {
  const target = Math.max(20, Math.round(Number(targetMinutes) || 80));
  const allPhases: Array<'memahami' | 'mengaplikasi' | 'merefleksi'> = [
    'memahami',
    'mengaplikasi',
    'merefleksi',
  ];
  const flatSteps: Array<{ phase: 'memahami' | 'mengaplikasi' | 'merefleksi'; idx: number; raw: number }> = [];
  allPhases.forEach((phase) => {
    (phases[phase]?.steps || []).forEach((step, idx) => {
      flatSteps.push({
        phase,
        idx,
        raw: Math.max(1, Number(step.durationMinutes) || 5),
      });
    });
  });
  if (flatSteps.length === 0) return phases;

  const rawTotal = flatSteps.reduce((acc, s) => acc + s.raw, 0);
  const minStep = target >= flatSteps.length * 3 ? 3 : 1;
  const scaled = flatSteps.map((s) => Math.max(minStep, Math.round((s.raw / rawTotal) * target)));
  let currentSum = scaled.reduce((acc, v) => acc + v, 0);
  let delta = target - currentSum;

  const order = flatSteps
    .map((s, i) => ({ i, phase: s.phase, val: scaled[i] }))
    .sort((a, b) => {
      if (a.phase === 'mengaplikasi' && b.phase !== 'mengaplikasi') return -1;
      if (b.phase === 'mengaplikasi' && a.phase !== 'mengaplikasi') return 1;
      return b.val - a.val;
    });

  let guard = 0;
  while (delta !== 0 && guard < 200) {
    guard += 1;
    const pick = order[guard % order.length];
    if (delta > 0) {
      scaled[pick.i] += 1;
      delta -= 1;
    } else if (scaled[pick.i] > minStep) {
      scaled[pick.i] -= 1;
      delta += 1;
    }
  }

  const next = {
    memahami: { ...phases.memahami, steps: (phases.memahami?.steps || []).map((s) => ({ ...s })) },
    mengaplikasi: { ...phases.mengaplikasi, steps: (phases.mengaplikasi?.steps || []).map((s) => ({ ...s })) },
    merefleksi: { ...phases.merefleksi, steps: (phases.merefleksi?.steps || []).map((s) => ({ ...s })) },
  };
  flatSteps.forEach((s, i) => {
    next[s.phase].steps[s.idx].durationMinutes = scaled[i];
  });
  return next;
}

export function normalizeExperienceMinutes(
  exp: RpmLearningExperience,
  targetMinutes: number,
  meetingSchedules?: RpmMeetingScheduleItem[],
): RpmLearningExperience {
  const meetings = Array.isArray(exp.meetingExperiences) ? exp.meetingExperiences : [];
  if (meetings.length >= 2) {
    const perMeetingDefault = Math.max(20, Math.round((Number(targetMinutes) || 80) / meetings.length));
    const normalizedMeetings = meetings.map((m, idx) => {
      const schedTarget = Number(meetingSchedules?.[idx]?.targetMinutes);
      const mTarget = Math.max(
        20,
        Math.round(
          (Number.isFinite(schedTarget) && schedTarget > 0 ? schedTarget : 0) ||
            Number(m.targetMinutes) ||
            perMeetingDefault,
        ),
      );
      const normalized = normalizePhaseSetMinutes(m, mTarget);
      return {
        ...m,
        targetMinutes: mTarget,
        ...normalized,
      };
    });
    const first = normalizedMeetings[0];
    return {
      ...exp,
      memahami: first.memahami,
      mengaplikasi: first.mengaplikasi,
      merefleksi: first.merefleksi,
      meetingExperiences: normalizedMeetings,
    };
  }
  const singleTarget =
    Array.isArray(meetingSchedules) && meetingSchedules.length === 1 && meetingSchedules[0].targetMinutes > 0
      ? meetingSchedules[0].targetMinutes
      : targetMinutes;
  const normalized = normalizePhaseSetMinutes(exp, singleTarget);
  return {
    ...exp,
    ...normalized,
  };
}

export function buildPhaseMinutesSplit(totalMinutes: number): {
  memahami: number;
  mengaplikasi: number;
  merefleksi: number;
} {
  const total = Math.max(30, Math.round(totalMinutes || 80));
  const memahami = Math.max(5, Math.round(total * 0.15));
  const merefleksi = Math.max(5, Math.round(total * 0.15));
  const mengaplikasi = Math.max(10, total - memahami - merefleksi);
  return { memahami, mengaplikasi, merefleksi };
}

export function buildEmptyExperienceForModel(
  modelKey: RpmModelKey,
  totalMinutes: number,
  tpCodes: string[],
): RpmLearningExperience {
  const spec = getLearningModelSpec(modelKey);
  const split = buildPhaseMinutesSplit(totalMinutes);
  const tpLabel = tpCodes.length > 0 ? tpCodes.join(', ') : 'TP terkait';

  const coreSteps: RpmActivityStep[] = spec.syntax.map((syntaxLabel, idx) => {
    const share = spec.defaultMinuteShares[idx] || 1 / spec.syntax.length;
    return {
      id: createSafeId('stp'),
      syntaxLabel,
      teacherActivity: '',
      studentActivity: '',
      mediaResource: 'LKPD, buku teks, papan tulis',
      durationMinutes: Math.max(5, Math.round(split.mengaplikasi * share)),
      tpLink: tpLabel,
      assessmentLink: idx === spec.syntax.length - 1 ? 'Asesmen Formatif/Sumatif' : 'Observasi Formatif',
      principleTag: idx === 0 ? 'Meaningful' : idx === spec.syntax.length - 1 ? 'Joyful' : 'Mindful & Meaningful',
    };
  });

  const exp: RpmLearningExperience = {
    memahami: {
      title: 'Memahami (Pendahuluan)',
      subtitle: 'Kesiapan belajar, apersepsi bermakna, motivasi, dan penyampaian tujuan',
      principleFocus: 'Mindful & Meaningful',
      steps: [
        {
          id: createSafeId('stp'),
          syntaxLabel: 'Orientasi, Apersepsi & Tujuan',
          teacherActivity: '',
          studentActivity: '',
          mediaResource: 'Media pemantik / tayangan / papan tulis',
          durationMinutes: split.memahami,
          tpLink: tpLabel,
          assessmentLink: 'Asesmen Awal/Diagnostik',
          principleTag: 'Mindful & Meaningful',
        },
      ],
    },
    mengaplikasi: {
      title: 'Mengaplikasi (Kegiatan Inti)',
      subtitle: `Sintaks ${spec.label}`,
      principleFocus: 'Meaningful & Joyful',
      steps: coreSteps,
    },
    merefleksi: {
      title: 'Merefleksi (Penutup)',
      subtitle: 'Simpulan, refleksi metakognitif, apresiasi, dan tindak lanjut',
      principleFocus: 'Mindful & Joyful',
      steps: [
        {
          id: createSafeId('stp'),
          syntaxLabel: 'Refleksi, Simpulan & Tindak Lanjut',
          teacherActivity: '',
          studentActivity: '',
          mediaResource: 'Catatan refleksi / lembar keluar',
          durationMinutes: split.merefleksi,
          tpLink: tpLabel,
          assessmentLink: 'Refleksi & Umpan Balik',
          principleTag: 'Mindful & Joyful',
        },
      ],
    },
    teacherReflection: '',
    remedialEnrichment: '',
  };

  return normalizeExperienceMinutes(exp, totalMinutes);
}

export interface EdulogElementOption {
  key: string;
  element: string;
  cpId: string;
  cpText: string;
  sourceLabel: string;
  linkedTpIds: string[];
  atpSteps: RpmAtpLink[];
  mappingId?: string;
}

export interface ExtractedEdulogContext {
  subjectOptions: string[];
  phaseOptions: string[];
  academicYearOptions: string[];
  materialOptions: LearningMaterial[];
  elementOptions: EdulogElementOption[];
  effectiveWeeksRef: string;
  warnings: string[];
}

export function extractRpmContextFromEdulog(params: {
  subject: string;
  phase: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  classId?: string;
  materials: LearningMaterial[];
  tps: LearningObjective[];
  curriculumPlans: CurriculumPlan[];
  tpAtpMappings: TpAtpMappingDoc[];
  effectiveWeeks: EffectiveWeekPlan[];
}): ExtractedEdulogContext {
  const {
    subject,
    phase,
    academicYear,
    semester,
    classId,
    materials,
    tps,
    curriculumPlans,
    tpAtpMappings,
    effectiveWeeks,
  } = params;

  const subjectSet = new Set<string>();
  const phaseSet = new Set<string>();
  const yearSet = new Set<string>();

  materials.forEach((m) => {
    if (m.subject) subjectSet.add(m.subject);
    if (m.phase) phaseSet.add(m.phase);
    if (m.academicYear) yearSet.add(m.academicYear);
  });
  tpAtpMappings.forEach((d) => {
    if (d.subject) subjectSet.add(d.subject);
    if (d.phase) phaseSet.add(d.phase);
    if (d.academicYear) yearSet.add(d.academicYear);
  });
  curriculumPlans.forEach((c) => {
    if (c.subject) subjectSet.add(c.subject);
    if (c.phase) phaseSet.add(c.phase);
    if (c.academicYear) yearSet.add(c.academicYear);
  });
  if (subject) subjectSet.add(subject);
  if (phase) phaseSet.add(phase);
  if (academicYear) yearSet.add(academicYear);

  const norm = (s?: string) => (s || '').trim().toLowerCase();

  const materialOptions = materials.filter((m) => {
    const matchSub = !subject || norm(m.subject) === norm(subject);
    const matchSem = !m.semester || m.semester === semester;
    const matchClass = !classId || !m.classId || m.classId === classId;
    return matchSub && matchSem && matchClass;
  });

  const elementOptions: EdulogElementOption[] = [];
  const tpById = new Map<string, LearningObjective>();
  tps.forEach((t) => tpById.set(t.id, t));

  // Primary source: TpAtpMapping matrixRows (contains CP, Elemen, linked TPs, and ATP steps)
  tpAtpMappings
    .filter(
      (doc) =>
        (!subject || norm(doc.subject) === norm(subject)) &&
        (!phase || norm(doc.phase) === norm(phase)) &&
        doc.semester === semester,
    )
    .forEach((doc) => {
      if (Array.isArray(doc.matrixRows) && doc.matrixRows.length > 0) {
        doc.matrixRows.forEach((row) => {
          const linkedByMaterials = tps
            .filter(
              (tp) =>
                Array.isArray(tp.materialIds) &&
                tp.materialIds.some((mid) => row.materialIds.includes(mid)),
            )
            .map((tp) => tp.id);
          const excluded = new Set(row.excludedTpIds || []);
          const activeTpIds = linkedByMaterials.filter((id) => !excluded.has(id));
          const tpCodes = activeTpIds
            .map((id) => tpById.get(id)?.code)
            .filter((c): c is string => Boolean(c));
          const atpSteps: RpmAtpLink[] = (row.atpSteps || []).map((step, idx) => ({
            id: `${row.id}-atp-${idx + 1}`,
            label: String(step || '').trim(),
            element: row.element,
            tpCodes,
          }));
          elementOptions.push({
            key: `matrix-${doc.id}-${row.id}`,
            element: row.element,
            cpId: doc.cpId || doc.id,
            cpText: row.cpText || doc.cpText || '',
            sourceLabel: `Tabel CP–TP–ATP (${doc.className || doc.subject})`,
            linkedTpIds: activeTpIds,
            atpSteps,
            mappingId: doc.id,
          });
        });
      } else if (Array.isArray(doc.elements) && doc.elements.length > 0) {
        doc.elements.forEach((el) => {
          const mappedTpIds = (doc.tpMappings || [])
            .filter((m) => m.primaryElementId === el.id)
            .map((m) => m.tpId);
          const atpSteps: RpmAtpLink[] = (doc.atpItems || [])
            .filter((a) => a.elementId === el.id)
            .map((a) => ({
              id: a.id,
              label: a.formulation,
              element: el.name,
              tpCodes: a.sourceTpCodes || [],
              estimatedJp: a.estimatedJp,
            }));
          elementOptions.push({
            key: `map-${doc.id}-${el.id}`,
            element: el.name,
            cpId: doc.cpId || doc.id,
            cpText: el.cpExcerpt || doc.cpText || '',
            sourceLabel: `Pemetaan TP–ATP (${doc.subject})`,
            linkedTpIds: mappedTpIds,
            atpSteps,
            mappingId: doc.id,
          });
        });
      }
    });

  // Secondary source: Legacy CurriculumPlan CP/ATP records if not already covered
  curriculumPlans
    .filter(
      (cp) =>
        cp.planType === 'cp' &&
        !cp.isArchived &&
        (!subject || norm(cp.subject) === norm(subject)) &&
        cp.semester === semester,
    )
    .forEach((cp) => {
      const exists = elementOptions.some(
        (opt) => norm(opt.element) === norm(cp.element || cp.title),
      );
      if (exists) return;
      const relatedAtps = curriculumPlans.filter(
        (a) => a.planType === 'atp' && !a.isArchived && a.cpId === cp.id,
      );
      const linkedTpIds = relatedAtps.flatMap((a) => a.tpIds || []);
      const atpSteps: RpmAtpLink[] = relatedAtps.map((a) => ({
        id: a.id,
        label: a.title || a.description || 'ATP',
        element: cp.element,
      }));
      elementOptions.push({
        key: `cp-${cp.id}`,
        element: cp.element || cp.title || 'Elemen Umum',
        cpId: cp.id,
        cpText: cp.description || '',
        sourceLabel: `Arsip CP (${cp.subject})`,
        linkedTpIds: Array.from(new Set(linkedTpIds)),
        atpSteps,
      });
    });

  const matchingEffective = effectiveWeeks.find(
    (ew) =>
      norm(ew.subject) === norm(subject) &&
      ew.semester === semester &&
      ew.academicYear === academicYear,
  );
  const effectiveWeeksRef = matchingEffective
    ? `${matchingEffective.jpPerWeek} JP/minggu · ${matchingEffective.meetingsPerWeek} pertemuan/minggu (Kalender v${matchingEffective.calendarVersion})`
    : '';

  const warnings: string[] = [];
  if (materialOptions.length === 0) {
    warnings.push(
      'Belum ada materi pada Kelola Materi untuk mata pelajaran/semester ini. Anda tetap dapat memilih TP langsung atau melengkapi materi di menu CP–TP–ATP → Kelola Materi.',
    );
  }
  if (elementOptions.length === 0) {
    warnings.push(
      'Belum ditemukan data CP/Elemen/ATP tersimpan untuk filter ini. Lengkapi terlebih dahulu di menu Administrasi Guru → CP–TP–ATP.',
    );
  }
  if (tps.filter((t) => !classId || t.classId === classId).length === 0) {
    warnings.push(
      'Belum ada Tujuan Pembelajaran (TP) pada kelas ini. Tambahkan TP di menu Nilai & TP (Kelola TP).',
    );
  }

  return {
    subjectOptions: Array.from(subjectSet),
    phaseOptions: Array.from(phaseSet),
    academicYearOptions: Array.from(yearSet),
    materialOptions,
    elementOptions,
    effectiveWeeksRef,
    warnings,
  };
}

export function pushModuleHistory(
  rpmData: RpmModularData,
  moduleKey: RpmModuleKey,
  engine: 'ai' | 'manual' | 'local',
  label: string,
  snapshot: unknown,
): RpmModularData {
  const prevMeta = rpmData.moduleMeta?.[moduleKey] || {};
  const prevHistory = Array.isArray(prevMeta.history) ? prevMeta.history : [];
  const entry: RpmModuleHistoryEntry = {
    id: createSafeId('ver'),
    savedAt: new Date().toISOString(),
    label,
    engine,
    snapshot,
  };
  // Keep latest 3 sanitized snapshots per module to respect Firestore 1 MiB document size
  const nextHistory = [entry, ...prevHistory].slice(0, 3).map((item) => ({
    ...item,
    snapshot: sanitizeNestedValueForFirestore(item.snapshot),
  }));
  return {
    ...rpmData,
    moduleMeta: {
      ...(rpmData.moduleMeta || {}),
      [moduleKey]: {
        updatedAt: entry.savedAt,
        engine,
        history: nextHistory,
      },
    },
  };
}

export function formatPhaseToText(
  phase?: RpmLearningExperience['memahami'],
): string {
  if (!phase || !Array.isArray(phase.steps) || phase.steps.length === 0) return '';
  return phase.steps
    .map(
      (s, i) =>
        `${i + 1}. ${s.syntaxLabel} (${s.durationMinutes} menit — ${s.principleTag})\n   Guru: ${s.teacherActivity || '-'}\n   Siswa: ${s.studentActivity || '-'}\n   Media/Sumber: ${s.mediaResource || '-'}`,
    )
    .join('\n\n');
}

export function syncRpmToFlatLessonPlanFields(plan: LessonPlan): LessonPlan {
  const rpm = plan.rpmData || {};
  const design = rpm.learningDesign;
  const exp = rpm.learningExperience;
  const assess = rpm.assessmentModule;
  const lkpd = rpm.lkpd;
  const rubric = rpm.rubric;

  const meetings = Math.max(1, Math.round(Number(plan.meetingCount) || 1));
  const hasSchedules = Array.isArray(rpm.meetingSchedules) && rpm.meetingSchedules.length >= 2;
  const scheduleSummary = hasSchedules
    ? summarizeMeetingSchedules(rpm.meetingSchedules!)
    : null;
  const totalMins = scheduleSummary
    ? scheduleSummary.totalMinutes
    : computeTotalMinutes(plan.jpCount || 0, plan.minutesPerJp || 0);
  const jpPerMeet = Math.max(1, Math.round(Number(rpm.jpPerMeeting) || (plan.jpCount ? plan.jpCount / meetings : 0)));
  const timeAllocation = scheduleSummary
    ? scheduleSummary.allocationLabel
    : plan.jpCount && plan.minutesPerJp
      ? meetings > 1
        ? `${plan.jpCount} JP × ${plan.minutesPerJp} mnt (${meetings}×${jpPerMeet} JP, ${totalMins} mnt)`
        : `${plan.jpCount} JP × ${plan.minutesPerJp} menit (${totalMins} menit)`
      : plan.timeAllocation;

  const assessmentTextParts: string[] = [];
  if (assess?.diagnostic?.summary) {
    assessmentTextParts.push(`Asesmen Awal: ${assess.diagnostic.summary}`);
  }
  if (assess?.formative?.summary) {
    assessmentTextParts.push(`Asesmen Formatif: ${assess.formative.summary}`);
  }
  if (assess?.summative?.instrumentTitle) {
    assessmentTextParts.push(
      `Asesmen Sumatif (${assess.summative.alignedType}): ${assess.summative.instrumentTitle}`,
    );
  }

  const attachmentParts: string[] = [];
  if (lkpd?.meetingLkpds?.length && lkpd.meetingLkpds.length >= 2) {
    lkpd.meetingLkpds.forEach((item, idx) => {
      const mNum = item.meetingNumber || idx + 1;
      const fmt = item.activityFormat ? ` (${item.activityFormat})` : '';
      attachmentParts.push(`LKPD Pertemuan ${mNum}: ${item.title || `LKPD ${mNum}`}${fmt}`);
    });
  } else if (lkpd?.title) {
    const fmt = lkpd.activityFormat ? ` (${lkpd.activityFormat})` : '';
    attachmentParts.push(`LKPD: ${lkpd.title}${fmt}`);
  }
  if (rubric?.lkpdCriteria?.length) {
    attachmentParts.push(`Rubrik LKPD (${rubric.lkpdCriteria.length} kriteria)`);
  }
  if (rubric?.includePresentationRubric && rubric.presentationCriteria?.length) {
    attachmentParts.push(`Rubrik Presentasi (${rubric.presentationCriteria.length} kriteria)`);
  }

  const clamp = (str: string | undefined, max: number): string | undefined => {
    if (!str) return undefined;
    return str.length > max ? str.slice(0, max - 3) + '...' : str;
  };

  return {
    ...plan,
    timeAllocation: clamp(timeAllocation, 80) || timeAllocation,
    totalMinutes: totalMins > 0 ? totalMins : plan.totalMinutes,
    p5Profile: clamp(
      (plan.graduateDimensions || []).join(', ') || plan.p5Profile,
      1000,
    ),
    learningModel: clamp(
      design?.selectedModel === 'Lainnya'
        ? design.customModelName || 'Model Kustom'
        : design?.selectedModel
          ? getLearningModelSpec(design.selectedModel).label
          : plan.learningModel,
      300,
    ),
    method: clamp(design?.methodDetail || plan.method, 500),
    media: clamp(design?.mediaResources || plan.media, 1000),
    sources: clamp(
      design?.mediaResources || plan.sources,
      1000,
    ),
    initialKnowledge: clamp(design?.initialKnowledge || plan.initialKnowledge, 2000),
    essentialQuestions: clamp(design?.essentialQuestions || plan.essentialQuestions, 1500),
    openingActivity: clamp(
      exp?.meetingExperiences && exp.meetingExperiences.length >= 2
        ? exp.meetingExperiences
            .map((m) => `Pertemuan ${m.meetingNumber}:\n${formatPhaseToText(m.memahami)}`)
            .join('\n\n')
        : formatPhaseToText(exp?.memahami) || plan.openingActivity,
      3000,
    ),
    coreActivity: clamp(
      exp?.meetingExperiences && exp.meetingExperiences.length >= 2
        ? exp.meetingExperiences
            .map((m) => `Pertemuan ${m.meetingNumber}:\n${formatPhaseToText(m.mengaplikasi)}`)
            .join('\n\n')
        : formatPhaseToText(exp?.mengaplikasi) || plan.coreActivity,
      6000,
    ),
    closingActivity: clamp(
      exp?.meetingExperiences && exp.meetingExperiences.length >= 2
        ? exp.meetingExperiences
            .map((m) => `Pertemuan ${m.meetingNumber}:\n${formatPhaseToText(m.merefleksi)}`)
            .join('\n\n')
        : formatPhaseToText(exp?.merefleksi) || plan.closingActivity,
      3000,
    ),
    differentiation: clamp(design?.differentiation || plan.differentiation, 3000),
    assessment: clamp(
      assessmentTextParts.join('\n') || plan.assessment,
      4000,
    ),
    reflection: clamp(exp?.teacherReflection || plan.reflection, 2500),
    remedialEnrichment: clamp(exp?.remedialEnrichment || plan.remedialEnrichment, 2500),
    attachments: clamp(attachmentParts.join(' · ') || plan.attachments, 1500),
  };
}

export function calculateRubricWeightTotal(criteria?: RpmRubricCriterion[] | null): number {
  const list = Array.isArray(criteria) ? criteria : [];
  return Math.round(
    list.reduce((acc, c) => acc + (Number(c?.weightPercent) || 0), 0) * 100,
  ) / 100;
}

export function calculateRubricFinalScore(
  criteria: RpmRubricCriterion[],
  levelsById: Record<string, number>,
): {
  rawScore: number;
  maxScore: number;
  finalScore: number;
  weightedScore: number;
} {
  if (!criteria.length) {
    return { rawScore: 0, maxScore: 0, finalScore: 0, weightedScore: 0 };
  }
  let rawScore = 0;
  let maxScore = 0;
  let weightedSum = 0;
  let weightTotal = 0;

  criteria.forEach((c) => {
    const level = Math.min(4, Math.max(0, Number(levelsById[c.id]) || 0));
    rawScore += level;
    maxScore += 4;
    const w = Math.max(0, Number(c.weightPercent) || 0);
    weightTotal += w;
    weightedSum += (level / 4) * w;
  });

  const finalScore = maxScore > 0 ? Math.round((rawScore / maxScore) * 1000) / 10 : 0;
  const weightedScore = weightTotal > 0 ? Math.round((weightedSum / weightTotal) * 1000) / 10 : finalScore;
  return { rawScore, maxScore, finalScore, weightedScore };
}

export function createEmptyRpmData(params: {
  schoolName: string;
  teacherName: string;
  teacherNip?: string;
  effectiveWeeksRef?: string;
  modelKey?: RpmModelKey;
  totalMinutes?: number;
  tpCodes?: string[];
}): RpmModularData {
  const modelKey: RpmModelKey = params.modelKey || 'PBL';
  const totalMinutes = params.totalMinutes || 80;
  const tpCodes = params.tpCodes || [];
  return {
    workflowStatus: 'draf',
    schoolName: params.schoolName,
    teacherName: params.teacherName,
    teacherNip: params.teacherNip || '',
    effectiveWeeksRef: params.effectiveWeeksRef || '',
    printPackage: 'full_package',
    learningDesign: {
      selectedModel: modelKey,
      pedagogicalStrategy: 'Pembelajaran Mendalam (Mindful, Meaningful, Joyful)',
      methodDetail: 'Diskusi terarah, penyelidikan kolaboratif, tanya jawab kritis, dan umpan balik',
      partnership: 'Guru, peserta didik, kelompok sebaya, dan orang tua (penguatan konteks rumah)',
      learningEnvironment: 'Ruang kelas yang kondusif, kolaboratif, dan ramah bagi semua gaya belajar',
      digitalUtilization: 'Opsional — gunakan proyektor/slide/sumber digital bila fasilitas sekolah tersedia',
      mediaResources: 'LKPD cetak, buku teks siswa, contoh teks/media autentik, papan tulis',
      differentiation:
        'Konten: sediakan bacaan/media bertingkat. Proses: pendampingan kelompok heterogen dan panduan bertahap. Produk: fleksibel sesuai kekuatan belajar siswa.',
      essentialQuestions: '',
      initialKnowledge: '',
    },
    learningExperience: buildEmptyExperienceForModel(modelKey, totalMinutes, tpCodes),
    moduleMeta: {},
  };
}

export function countCompletedRpmModules(plan: LessonPlan): {
  completed: number;
  total: number;
} {
  const rpm = plan.rpmData;
  const checks = [
    Boolean(plan.title && plan.subject && plan.tpIds.length > 0),
    Boolean(rpm?.learningDesign?.selectedModel && rpm?.learningDesign?.essentialQuestions),
    Boolean(
      rpm?.learningExperience?.mengaplikasi?.steps?.some((s) => s.teacherActivity.trim().length > 10),
    ),
    Boolean(rpm?.assessmentModule?.summative?.instrumentTitle),
    Boolean(rpm?.lkpd?.title && rpm?.lkpd?.tasks?.length),
    Boolean(rpm?.rubric?.lkpdCriteria?.length),
    Boolean(rpm?.alignmentReport?.checks?.length),
  ];
  return {
    completed: checks.filter(Boolean).length,
    total: checks.length,
  };
}

// ---------------------------------------------------------------------------
// Tahap 1 Strict Relation Helpers: Kelas (SD I-VI / SMP VII-IX / SMA X-XII) -> Materi -> Mapel -> Elemen -> TP
// ---------------------------------------------------------------------------

export const GRADE_LEVEL_OPTIONS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
] as const;
export type GradeLevel = (typeof GRADE_LEVEL_OPTIONS)[number];

export interface GradeLevelGroup {
  level: 'SD' | 'SMP' | 'SMA';
  label: string;
  phaseHint: string;
  grades: readonly GradeLevel[];
}

export const GRADE_LEVEL_GROUPS: readonly GradeLevelGroup[] = [
  {
    level: 'SD',
    label: 'SD',
    phaseHint: 'Fase A–C',
    grades: ['I', 'II', 'III', 'IV', 'V', 'VI'],
  },
  {
    level: 'SMP',
    label: 'SMP',
    phaseHint: 'Fase D',
    grades: ['VII', 'VIII', 'IX'],
  },
  {
    level: 'SMA',
    label: 'SMA',
    phaseHint: 'Fase E–F',
    grades: ['X', 'XI', 'XII'],
  },
] as const;

export function getDefaultGradeLevel(educationLevel?: string | null): GradeLevel {
  const level = (educationLevel || '').trim().toUpperCase();
  if (level === 'SD') return 'I';
  if (level === 'SMA' || level === 'SMK') return 'X';
  return 'VII';
}

const ROMAN_GRADE_PATTERNS: ReadonlyArray<readonly [RegExp, GradeLevel]> = [
  // Order longest/most-specific numerals first so prefixes never shadow longer numerals.
  [/(^|[^A-Z])XII($|[^A-Z])/, 'XII'],
  [/(^|[^A-Z])VIII($|[^A-Z])/, 'VIII'],
  [/(^|[^A-Z])VII($|[^A-Z])/, 'VII'],
  [/(^|[^A-Z])III($|[^A-Z])/, 'III'],
  [/(^|[^A-Z])XI($|[^A-Z])/, 'XI'],
  [/(^|[^A-Z])IX($|[^A-Z])/, 'IX'],
  [/(^|[^A-Z])VI($|[^A-Z])/, 'VI'],
  [/(^|[^A-Z])IV($|[^A-Z])/, 'IV'],
  [/(^|[^A-Z])II($|[^A-Z])/, 'II'],
  [/(^|[^A-Z])X($|[^A-Z])/, 'X'],
  [/(^|[^A-Z])V($|[^A-Z])/, 'V'],
  [/(^|[^A-Z])I($|[^A-Z])/, 'I'],
];

const NUMERIC_GRADE_MAP: ReadonlyArray<readonly [RegExp, GradeLevel]> = [
  // Check 2-digit grades before 1-digit grades so 10/11/12 never match 1 or 2.
  [/^12([^0-9]|$)/, 'XII'],
  [/^11([^0-9]|$)/, 'XI'],
  [/^10([^0-9]|$)/, 'X'],
  [/^9([^0-9]|$)/, 'IX'],
  [/^8([^0-9]|$)/, 'VIII'],
  [/^7([^0-9]|$)/, 'VII'],
  [/^6([^0-9]|$)/, 'VI'],
  [/^5([^0-9]|$)/, 'V'],
  [/^4([^0-9]|$)/, 'IV'],
  [/^3([^0-9]|$)/, 'III'],
  [/^2([^0-9]|$)/, 'II'],
  [/^1([^0-9]|$)/, 'I'],
];

/**
 * Extracts general grade level ('I'..'XII') from rombel or class labels
 * such as "I-A", "Kelas IV B", "6C", "VII-A", "Kelas VIII B", "10 MIPA", or "XII".
 * Returns null if unrecognizable.
 */
export function extractGradeLevel(raw?: string | null): GradeLevel | null {
  if (!raw) return null;
  const cleaned = String(raw)
    .trim()
    .toUpperCase()
    .replace(/^(KELAS|SD|SMP|SMA|SMK|MI|MTS|MA)\s+/i, '')
    .trim();
  if (!cleaned) return null;

  for (const [pattern, grade] of ROMAN_GRADE_PATTERNS) {
    if (pattern.test(cleaned)) return grade;
  }
  for (const [pattern, grade] of NUMERIC_GRADE_MAP) {
    if (pattern.test(cleaned)) return grade;
  }
  return null;
}

export function resolvePhaseFromGradeLevel(
  grade: GradeLevel | string,
  educationLevel?: string | null,
): string {
  const g = extractGradeLevel(grade);
  if (g === 'I' || g === 'II') return 'A';
  if (g === 'III' || g === 'IV') return 'B';
  if (g === 'V' || g === 'VI') return 'C';
  if (g === 'VII' || g === 'VIII' || g === 'IX') return 'D';
  if (g === 'X') return 'E';
  if (g === 'XI' || g === 'XII') return 'F';
  const level = (educationLevel || '').trim().toUpperCase();
  if (level === 'SD') return 'A';
  if (level === 'SMA' || level === 'SMK') return 'E';
  return 'D';
}

export interface MaterialFilterParams {
  materials: LearningMaterial[];
  gradeLevel: GradeLevel;
  teacherSubject?: string;
  isAdmin?: boolean;
  searchQuery?: string;
}

/**
 * Filters real LearningMaterial records for Stage 1:
 * - Respects teacher access (caller passes ownerId-scoped materials; if teacher has a subject
 *   and is not admin, materials belonging to another explicit subject are excluded ONLY if
 *   none exist for that subject? No: strict subject scope applies only if teacherSubject is set
 *   and material.subject is set and matches; materials without subject remain visible with a warning
 *   so teacher can fix them in Kelola Materi).
 * - Filters by grade level ONLY when material has recognizable class info (className).
 * - Keeps materials WITHOUT class restriction visible.
 * - Matches searchQuery against name and description.
 */
export function filterMaterialsForGradeAndSearch(params: MaterialFilterParams): LearningMaterial[] {
  const { materials, gradeLevel, teacherSubject, isAdmin, searchQuery } = params;
  const norm = (s?: string) => (s || '').trim().toLowerCase();
  const q = norm(searchQuery);
  const teacherSubjNorm = norm(teacherSubject);

  // Deduplicate strictly by material ID
  const seen = new Set<string>();
  const uniqueMaterials = materials.filter((m) => {
    if (!m || !m.id || seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });

  return uniqueMaterials
    .filter((m) => {
      // Teacher subject access check (do not hide teacher's own materials missing subject so they can inspect/fix)
      if (!isAdmin && teacherSubjNorm && norm(m.subject) && norm(m.subject) !== teacherSubjNorm) {
        return false;
      }

      // Grade level check: keep materials without class info or unrecognizable class label
      const matGrade = extractGradeLevel(m.className);
      if (matGrade && matGrade !== gradeLevel) {
        return false;
      }

      // Search check
      if (q) {
        const hay = `${m.name || ''} ${m.description || ''} ${m.subject || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    })
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'id'));
}

export interface MaterialElementLink {
  key: string;
  element: string;
  cpId: string;
  cpText: string;
  sourceLabel: string;
  linkedTpIds: string[];
  atpSteps: RpmAtpLink[];
  mappingId?: string;
}

/**
 * STRICT ID-based element lookup for a selected LearningMaterial.
 * - Only returns elements genuinely connected to `material.id` via `tpAtpMappings.matrixRows[].materialIds`
 *   OR legacy `tpAtpMappings` where `doc.materialId === material.id` or mapped via TPs linked to `material.id`.
 * - NEVER uses free-text/keyword matching.
 * - NEVER returns unrelated elements from the same subject.
 * - Returns [] if no mapping exists yet.
 */
export function getElementsForMaterial(
  material: LearningMaterial | null | undefined,
  tpAtpMappings: TpAtpMappingDoc[],
  allTeacherTps: LearningObjective[],
): MaterialElementLink[] {
  if (!material || !material.id) return [];
  const matId = material.id;
  const norm = (s?: string) => (s || '').trim().toLowerCase();

  // Deduplicate TPs linked directly to this material
  const tpById = new Map<string, LearningObjective>();
  const matTpIds: string[] = [];
  allTeacherTps.forEach((tp) => {
    if (!tp?.id) return;
    tpById.set(tp.id, tp);
    if (Array.isArray(tp.materialIds) && tp.materialIds.includes(matId) && !matTpIds.includes(tp.id)) {
      matTpIds.push(tp.id);
    }
  });
  const matTpIdSet = new Set(matTpIds);

  const byElementNorm = new Map<string, MaterialElementLink>();

  const mergeEntry = (entry: MaterialElementLink) => {
    const elKey = norm(entry.element);
    if (!elKey) return;
    const existing = byElementNorm.get(elKey);
    if (!existing) {
      byElementNorm.set(elKey, {
        ...entry,
        linkedTpIds: Array.from(new Set(entry.linkedTpIds)),
      });
      return;
    }
    const mergedTpIds = Array.from(new Set([...existing.linkedTpIds, ...entry.linkedTpIds]));
    const seenAtp = new Set(existing.atpSteps.map((a) => norm(a.label)));
    const mergedAtp = [...existing.atpSteps];
    entry.atpSteps.forEach((step) => {
      const labelNorm = norm(step.label);
      if (labelNorm && !seenAtp.has(labelNorm)) {
        seenAtp.add(labelNorm);
        mergedAtp.push(step);
      }
    });
    byElementNorm.set(elKey, {
      ...existing,
      cpId: existing.cpId || entry.cpId,
      cpText: existing.cpText || entry.cpText,
      linkedTpIds: mergedTpIds,
      atpSteps: mergedAtp,
    });
  };

  for (const doc of tpAtpMappings) {
    if (!doc) continue;

    // Primary: matrixRows linked explicitly by materialId
    if (Array.isArray(doc.matrixRows) && doc.matrixRows.length > 0) {
      for (const row of doc.matrixRows) {
        if (!Array.isArray(row.materialIds) || !row.materialIds.includes(matId)) continue;
        const excluded = new Set(row.excludedTpIds || []);
        // Active TPs = TPs linked to this material AND not excluded in this element row
        const activeTpIds = matTpIds.filter((id) => !excluded.has(id));
        const tpCodes = activeTpIds
          .map((id) => tpById.get(id)?.code)
          .filter((c): c is string => Boolean(c));
        const atpSteps: RpmAtpLink[] = (row.atpSteps || [])
          .map((step, idx) => ({
            id: `${row.id}-atp-${idx + 1}`,
            label: String(step || '').trim(),
            element: row.element,
            tpCodes,
          }))
          .filter((s) => s.label.length > 0);
        mergeEntry({
          key: `matrix-${doc.id}-${row.id}`,
          element: row.element.trim(),
          cpId: doc.cpId || doc.id,
          cpText: row.cpText || doc.cpText || '',
          sourceLabel: `Tabel CP–TP–ATP (${doc.subject || material.subject})`,
          linkedTpIds: activeTpIds,
          atpSteps,
          mappingId: doc.id,
        });
      }
      continue;
    }

    // Legacy mapping doc without matrixRows: strict ID check only
    if (Array.isArray(doc.elements) && doc.elements.length > 0) {
      const docLinkedDirectly = doc.materialId === matId;
      for (const el of doc.elements) {
        const mappedMatTpIds = (doc.tpMappings || [])
          .filter((m) => m.primaryElementId === el.id && matTpIdSet.has(m.tpId))
          .map((m) => m.tpId);
        if (!docLinkedDirectly && mappedMatTpIds.length === 0) continue;
        const linkedTpIds = docLinkedDirectly
          ? Array.from(
              new Set([
                ...mappedMatTpIds,
                ...(mappedMatTpIds.length === 0 ? matTpIds : []),
              ]),
            )
          : mappedMatTpIds;
        const atpSteps: RpmAtpLink[] = (doc.atpItems || [])
          .filter((a) => a.elementId === el.id)
          .map((a) => ({
            id: a.id,
            label: String(a.formulation || '').trim(),
            element: el.name,
            tpCodes: a.sourceTpCodes || [],
            estimatedJp: a.estimatedJp,
          }))
          .filter((s) => s.label.length > 0);
        mergeEntry({
          key: `map-${doc.id}-${el.id}`,
          element: el.name.trim(),
          cpId: doc.cpId || doc.id,
          cpText: el.cpExcerpt || doc.cpText || '',
          sourceLabel: `Pemetaan TP–ATP (${doc.subject || material.subject})`,
          linkedTpIds,
          atpSteps,
          mappingId: doc.id,
        });
      }
    }
  }

  return Array.from(byElementNorm.values());
}

/**
 * STRICT ID-based TP lookup for Stage 1:
 * - Only returns real LearningObjective items whose `materialIds` contains `material.id`.
 * - Deduplicates by `tp.id` so no TP appears twice.
 * - If an element is selected, restricts strictly to `selectedElement.linkedTpIds`
 *   (intersected with this material's TPs so cross-material TPs never leak).
 * - Never fabricates, duplicates, or mutates original TP records.
 */
export function getTpsForMaterialAndElement(
  material: LearningMaterial | null | undefined,
  selectedElement: MaterialElementLink | null | undefined,
  allTeacherTps: LearningObjective[],
): LearningObjective[] {
  if (!material || !material.id) return [];
  const matId = material.id;
  const elementTpSet = selectedElement ? new Set(selectedElement.linkedTpIds) : null;

  const seen = new Set<string>();
  return allTeacherTps
    .filter((tp) => {
      if (!tp || !tp.id || seen.has(tp.id)) return false;
      const linkedToMaterial = Array.isArray(tp.materialIds) && tp.materialIds.includes(matId);
      if (!linkedToMaterial) return false;
      if (elementTpSet && !elementTpSet.has(tp.id)) return false;
      seen.add(tp.id);
      return true;
    })
    .sort((a, b) =>
      (a.code || '')
        .trim()
        .localeCompare((b.code || '').trim(), 'id', { sensitivity: 'base', numeric: true }),
    );
}

/**
 * Helper to find all element names genuinely mapped to a specific TP (for display badge in Stage 1).
 */
export function getElementNamesForTp(
  tpId: string,
  elementOptions: MaterialElementLink[],
): string[] {
  return elementOptions
    .filter((opt) => opt.linkedTpIds.includes(tpId))
    .map((opt) => opt.element);
}

/**
 * Stable key for matching/deduplicating ATP steps across saves and reloads.
 */
export function getAtpMatchKey(step: Pick<RpmAtpLink, 'id' | 'label'>): string {
  const labelNorm = (step.label || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return labelNorm || (step.id || '').trim().toLowerCase();
}

/**
 * Finds ATP steps connected to the user's selected TPs.
 * - Uses `selectedElement.atpSteps` when an element is selected, otherwise pools across `elementOptions`.
 * - Keeps ATP steps whose `tpCodes` intersect with the selected TP codes (case-insensitive).
 * - If an ATP step has no `tpCodes`, includes it when its element belongs to any element linked to a selected TP.
 * - Deduplicates by normalized label while preserving order.
 */
export function getAtpsForSelectedTps(
  selectedTps: LearningObjective[],
  selectedElement: MaterialElementLink | null | undefined,
  elementOptions: MaterialElementLink[],
): RpmAtpLink[] {
  if (selectedTps.length === 0) return [];
  const norm = (s?: string) => (s || '').trim().toLowerCase();
  const selectedCodes = new Set(selectedTps.map((tp) => norm(tp.code)).filter(Boolean));
  const selectedTpIds = new Set(selectedTps.map((tp) => tp.id));

  const sourceElements = selectedElement ? [selectedElement] : elementOptions;
  const linkedElementNorms = new Set(
    sourceElements
      .filter((el) => el.linkedTpIds.some((id) => selectedTpIds.has(id)))
      .map((el) => norm(el.element))
      .filter(Boolean),
  );

  const seen = new Set<string>();
  const out: RpmAtpLink[] = [];

  for (const elOpt of sourceElements) {
    for (const step of elOpt.atpSteps || []) {
      const label = (step.label || '').trim();
      if (!label) continue;
      const stepTpCodes = (step.tpCodes || []).map(norm).filter(Boolean);
      const matchesByCode =
        stepTpCodes.length > 0
          ? stepTpCodes.some((code) => selectedCodes.has(code))
          : linkedElementNorms.has(norm(step.element || elOpt.element));

      if (!matchesByCode) continue;
      const key = getAtpMatchKey(step);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({
        ...step,
        label,
        element: step.element || elOpt.element,
      });
    }
  }

  return out;
}

export interface SanitizeLessonPlanOptions {
  fallbackOwnerId: string;
  fallbackSchoolId: string;
  existingDoc?: Pick<LessonPlan, 'id' | 'ownerId' | 'schoolId' | 'createdAt'> | null;
}

/**
 * Sanitizes a LessonPlan payload so it strictly conforms to `firestore.rules` `isValidLessonPlan`
 * bounds without weakening security rules or breaking legacy documents (`schoolId: 'default'`).
 */
export function sanitizeLessonPlanForFirestore(
  plan: LessonPlan,
  options: SanitizeLessonPlanOptions,
): LessonPlan {
  const now = new Date().toISOString();
  const validIdRe = /^[a-zA-Z0-9_-]{1,160}$/;
  const validSchoolRe = /^[a-zA-Z0-9_-]{1,80}$/;

  const safeId = options.existingDoc?.id && validIdRe.test(options.existingDoc.id)
    ? options.existingDoc.id
    : validIdRe.test(plan.id || '')
      ? plan.id
      : createSafeId('rpp');

  const safeOwnerId = options.existingDoc?.ownerId && validIdRe.test(options.existingDoc.ownerId)
    ? options.existingDoc.ownerId
    : validIdRe.test(options.fallbackOwnerId || '')
      ? options.fallbackOwnerId
      : plan.ownerId;

  const safeSchoolId = options.existingDoc?.schoolId && validSchoolRe.test(options.existingDoc.schoolId)
    ? options.existingDoc.schoolId
    : validSchoolRe.test(options.fallbackSchoolId || '')
      ? options.fallbackSchoolId
      : validSchoolRe.test(plan.schoolId || '')
        ? plan.schoolId
        : 'school_default';

  const safeIso = (val?: string) =>
    typeof val === 'string' && val.length >= 10 && val.length <= 40 ? val : now;

  const clampReq = (val: string | undefined, max: number, fallback: string): string => {
    const trimmed = (val ?? '').trim();
    const text = trimmed.length > 0 ? trimmed : fallback;
    return text.length > max ? text.slice(0, max) : text;
  };

  const clampOpt = (val: string | undefined, max: number): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    if (!trimmed) return undefined;
    return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
  };

  const clampNum = (val: unknown, min: number, max: number, fallback: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };

  const safeStringArray = (arr: unknown, maxLen: number): string[] => {
    if (!Array.isArray(arr)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of arr) {
      if (typeof item !== 'string') continue;
      const t = item.trim();
      if (!t || seen.has(t)) continue;
      seen.add(t);
      out.push(t);
      if (out.length >= maxLen) break;
    }
    return out;
  };

  const allowedStatuses = new Set(['not_created', 'draft', 'review', 'final', 'needs_update']);
  const safeStatus = allowedStatuses.has(plan.status) ? plan.status : 'draft';
  const safeSemester: 'Ganjil' | 'Genap' = plan.semester === 'Genap' ? 'Genap' : 'Ganjil';
  const safeScope: 'meeting' | 'unit' | 'semester' =
    plan.planScope === 'unit' || plan.planScope === 'semester' ? plan.planScope : 'meeting';

  const safeJpCount = plan.jpCount !== undefined ? clampNum(plan.jpCount, 0, 100, 2) : undefined;
  const safeMinutesPerJp = plan.minutesPerJp !== undefined ? clampNum(plan.minutesPerJp, 0, 180, 40) : undefined;
  const safeTotalMinutes = plan.totalMinutes !== undefined
    ? clampNum(plan.totalMinutes, 0, 10000, computeTotalMinutes(safeJpCount ?? 2, safeMinutesPerJp ?? 40))
    : undefined;

  // Keep only at most 20 top-level keys inside rpmData to obey Firestore rule `rpmData.size() <= 20`
  // AND recursively remove nested arrays / undefined / NaN so Firestore never throws `invalid-argument`.
  let safeRpmData: RpmModularData | undefined = plan.rpmData;
  if (safeRpmData && typeof safeRpmData === 'object') {
    const entries = Object.entries(safeRpmData)
      .filter(([, v]) => v !== undefined)
      .slice(0, 20);
    const rebuilt = Object.fromEntries(entries) as RpmModularData;
    if (rebuilt.lkpd?.workspaceTable) {
      rebuilt.lkpd = {
        ...rebuilt.lkpd,
        workspaceTable: {
          ...rebuilt.lkpd.workspaceTable,
          rows: toFirestoreSafeTableRows(rebuilt.lkpd.workspaceTable.rows),
        },
      };
    }
    safeRpmData = sanitizeNestedValueForFirestore(rebuilt);

    // Guard total rpmData size under ~750 KiB (Firestore document hard limit is 1 MiB).
    // Only trims oldest revision history snapshots; never removes active RPP/RPM content modules.
    try {
      const approxBytes = (obj: unknown) => JSON.stringify(obj)?.length || 0;
      if (approxBytes(safeRpmData) > 750_000 && safeRpmData.moduleMeta) {
        const metaCopy = { ...safeRpmData.moduleMeta };
        (Object.keys(metaCopy) as RpmModuleKey[]).forEach((mk) => {
          const entry = metaCopy[mk];
          if (entry?.history && entry.history.length > 1) {
            metaCopy[mk] = { ...entry, history: entry.history.slice(0, 1) };
          }
        });
        safeRpmData = { ...safeRpmData, moduleMeta: metaCopy };
      }
      if (approxBytes(safeRpmData) > 850_000 && safeRpmData.moduleMeta) {
        const metaCopy = { ...safeRpmData.moduleMeta };
        (Object.keys(metaCopy) as RpmModuleKey[]).forEach((mk) => {
          const entry = metaCopy[mk];
          if (entry?.history) {
            metaCopy[mk] = { ...entry, history: [] };
          }
        });
        safeRpmData = { ...safeRpmData, moduleMeta: metaCopy };
      }
    } catch {
      // ignore serialization check failure
    }
  }

  const safeDriveUrl = (val?: string): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    if (!trimmed || trimmed.length > 500) return undefined;
    return trimmed.startsWith('https://') ? trimmed : undefined;
  };
  const safeChecksum = (val?: string): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim().toLowerCase();
    return /^[a-f0-9]{64}$/.test(trimmed) ? trimmed : undefined;
  };
  const safeDriveSyncStatus =
    plan.driveSyncStatus === 'synced' ||
    plan.driveSyncStatus === 'pending_drive' ||
    plan.driveSyncStatus === 'error'
      ? plan.driveSyncStatus
      : undefined;
  const safeStorageMode =
    plan.storageMode === 'google_drive' ||
    plan.storageMode === 'hybrid' ||
    plan.storageMode === 'firebase'
      ? plan.storageMode
      : undefined;

  return {
    id: safeId,
    ownerId: safeOwnerId,
    schoolId: safeSchoolId,
    title: clampReq(plan.title, 240, `RPP/RPM ${clampReq(plan.subject, 100, 'Umum')}`),
    subject: clampReq(plan.subject, 120, 'Belum Diatur'),
    phase: clampReq(plan.phase, 20, 'D'),
    classId: clampOpt(plan.classId, 160),
    className: clampOpt(plan.className, 100),
    academicYear: (() => {
      const y = (plan.academicYear || '').trim();
      if (y.length >= 4 && y.length <= 20) return y;
      return '2025/2026';
    })(),
    semester: safeSemester,
    planScope: safeScope,
    meetingNumber: clampOpt(plan.meetingNumber, 60),
    unitName: clampOpt(plan.unitName, 120),
    element: clampOpt(plan.element, 200),
    materialIds: safeStringArray(plan.materialIds, 20),
    materialNames: safeStringArray(plan.materialNames, 20),
    jpCount: safeJpCount,
    minutesPerJp: safeMinutesPerJp,
    totalMinutes: safeTotalMinutes,
    graduateDimensions: safeStringArray(plan.graduateDimensions, 12),
    timeAllocation: clampReq(plan.timeAllocation, 80, `${safeJpCount ?? 2} JP × ${safeMinutesPerJp ?? 40} menit`),
    meetingCount: clampNum(plan.meetingCount, 1, 100, 1),
    cpId: clampOpt(plan.cpId, 160),
    atpId: clampOpt(plan.atpId, 160),
    tpIds: safeStringArray(plan.tpIds, 60),
    initialKnowledge: clampOpt(plan.initialKnowledge, 2000),
    p5Profile: clampOpt(plan.p5Profile, 1000),
    learningModel: clampOpt(plan.learningModel, 300),
    method: clampOpt(plan.method, 500),
    media: clampOpt(plan.media, 1000),
    sources: clampOpt(plan.sources, 1000),
    essentialQuestions: clampOpt(plan.essentialQuestions, 1500),
    openingActivity: clampOpt(plan.openingActivity, 3000),
    coreActivity: clampOpt(plan.coreActivity, 6000),
    closingActivity: clampOpt(plan.closingActivity, 3000),
    differentiation: clampOpt(plan.differentiation, 3000),
    assessment: clampOpt(plan.assessment, 4000),
    reflection: clampOpt(plan.reflection, 2500),
    remedialEnrichment: clampOpt(plan.remedialEnrichment, 2500),
    attachments: clampOpt(plan.attachments, 1500),
    notes: clampOpt(plan.notes, 1500),
    rpmData: safeRpmData,
    status: safeStatus as LessonPlan['status'],
    calendarVersion:
      plan.calendarVersion !== undefined ? clampNum(plan.calendarVersion, 0, 10000, 0) : undefined,
    version: clampNum(plan.version, 1, 10000, 1),
    isArchived: typeof plan.isArchived === 'boolean' ? plan.isArchived : undefined,
    driveFileId: clampOpt(plan.driveFileId, 160),
    driveFolderId: clampOpt(plan.driveFolderId, 160),
    driveWebViewLink: safeDriveUrl(plan.driveWebViewLink),
    driveSyncedAt: plan.driveSyncedAt ? safeIso(plan.driveSyncedAt) : undefined,
    driveSyncStatus: safeDriveSyncStatus,
    driveChecksumSha256: safeChecksum(plan.driveChecksumSha256),
    storageMode: safeStorageMode,
    createdAt: safeIso(options.existingDoc?.createdAt || plan.createdAt),
    updatedAt: safeIso(plan.updatedAt || now),
  };
}

/**
 * Builds a compact Firestore metadata index entry ONLY as a last-resort fallback when
 * the full lossless RPP/RPM JSON is already safely saved in Google Drive or IndexedDB
 * and exceeds Firestore's 1 MiB document size ceiling.
 */
export function buildCompactLessonPlanIndex(
  plan: LessonPlan,
  options: SanitizeLessonPlanOptions,
): LessonPlan {
  const sanitized = sanitizeLessonPlanForFirestore(plan, options);
  const { rpmData: _omitRpmData, ...rest } = sanitized;
  void _omitRpmData;
  return {
    ...rest,
    notes: rest.notes
      ? `${rest.notes.slice(0, 1300)}`
      : 'Isi lengkap RPP/RPM tersimpan aman di Google Drive Sekolah / draf lokal perangkat ini.',
  };
}

/**
 * Converts either Firestore-safe row objects (`{ cells: string[] }`) or legacy nested arrays
 * (`string[][]`) into plain `string[][]` for rendering in UI tables and print/Word exports.
 */
export function normalizeWorkspaceTableRows(
  rows?: Array<{ cells: string[] } | string[]>,
): string[][] {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    if (Array.isArray(row)) {
      return row.map((cell) => String(cell ?? ''));
    }
    if (row && typeof row === 'object' && Array.isArray((row as { cells?: unknown }).cells)) {
      return (row as { cells: unknown[] }).cells.map((cell) => String(cell ?? ''));
    }
    return [];
  });
}

/**
 * Converts LKPD table rows into Firestore-safe objects (`{ cells: string[] }[]`)
 * because Cloud Firestore strictly rejects nested arrays (`Array<Array<T>>`).
 */
export function toFirestoreSafeTableRows(
  rows?: Array<{ cells: string[] } | string[]>,
): Array<{ cells: string[] }> {
  return normalizeWorkspaceTableRows(rows).map((cells) => ({ cells }));
}

/**
 * Recursively sanitizes any JS value before sending to Cloud Firestore:
 * - removes `undefined` keys from objects and `undefined` elements from arrays
 * - converts non-finite numbers (`NaN`, `Infinity`) to `0`
 * - wraps any array-inside-array into `{ cells: [...] }` to eliminate nested arrays everywhere
 */
export function sanitizeNestedValueForFirestore<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => {
        if (Array.isArray(item)) {
          return { cells: sanitizeNestedValueForFirestore(item) };
        }
        return sanitizeNestedValueForFirestore(item);
      }) as unknown as T;
  }
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = sanitizeNestedValueForFirestore(v);
      }
    }
    return out as T;
  }
  return value;
}

export const ALLOWED_LESSON_PLAN_KEYS = new Set<string>([
  'id', 'ownerId', 'schoolId', 'title', 'subject', 'phase', 'classId', 'className',
  'academicYear', 'semester', 'planScope', 'meetingNumber', 'unitName', 'element',
  'materialIds', 'materialNames', 'jpCount', 'minutesPerJp', 'totalMinutes',
  'graduateDimensions', 'timeAllocation', 'meetingCount', 'cpId', 'atpId', 'tpIds',
  'initialKnowledge', 'p5Profile', 'learningModel', 'method', 'media', 'sources',
  'essentialQuestions', 'openingActivity', 'coreActivity', 'closingActivity',
  'differentiation', 'assessment', 'reflection', 'remedialEnrichment', 'attachments',
  'notes', 'rpmData', 'status', 'calendarVersion', 'version', 'isArchived',
  'driveFileId', 'driveFolderId', 'driveWebViewLink', 'driveSyncedAt',
  'driveSyncStatus', 'driveChecksumSha256', 'storageMode',
  'createdAt', 'updatedAt',
]);

const REQUIRED_LESSON_PLAN_KEYS = [
  'id', 'ownerId', 'schoolId', 'title', 'subject', 'phase', 'academicYear',
  'semester', 'planScope', 'timeAllocation', 'meetingCount', 'tpIds',
  'status', 'version', 'createdAt', 'updatedAt',
] as const;

/**
 * Mirrors `firestore.rules` `isValidLessonPlan` + `allow create/update` checks client-side
 * so `permission-denied` errors surface the exact offending field rather than a blind code.
 */
export function diagnoseLessonPlanRulesFailure(
  plan: Record<string, unknown>,
  authInfo: {
    uid?: string | null;
    emailVerified?: boolean | null;
    isCreate?: boolean;
  },
): string[] {
  const issues: string[] = [];
  if (!authInfo.uid) issues.push('auth.uid kosong');
  if (authInfo.emailVerified !== true) issues.push('email belum terverifikasi');

  const keys = Object.keys(plan).filter((k) => plan[k] !== undefined);
  const missing = REQUIRED_LESSON_PLAN_KEYS.filter((k) => !keys.includes(k));
  if (missing.length > 0) issues.push(`kolom wajib hilang: ${missing.join(', ')}`);

  const extra = keys.filter((k) => !ALLOWED_LESSON_PLAN_KEYS.has(k));
  if (extra.length > 0) issues.push(`kolom tidak dikenal: ${extra.join(', ')}`);

  const idRe = /^[a-zA-Z0-9_-]{1,160}$/;
  const schoolRe = /^[a-zA-Z0-9_-]{1,80}$/;
  const strMax = (k: string, max: number, min = 0) => {
    const v = plan[k];
    if (v === undefined) return;
    if (typeof v !== 'string') {
      issues.push(`${k} bukan string`);
    } else if (v.length < min || v.length > max) {
      issues.push(`${k} panjang ${v.length} (batas ${min}..${max})`);
    }
  };
  const numRange = (k: string, min: number, max: number) => {
    const v = plan[k];
    if (v === undefined) return;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
      issues.push(`${k} bernilai ${String(v)} (batas ${min}..${max})`);
    }
  };
  const strArr = (k: string, max: number) => {
    const v = plan[k];
    if (v === undefined) return;
    if (!Array.isArray(v)) {
      issues.push(`${k} bukan array`);
    } else if (v.length > max) {
      issues.push(`${k} berisi ${v.length} item (maks ${max})`);
    } else if (v.length > 0 && typeof v[0] !== 'string') {
      issues.push(`${k}[0] bukan string`);
    }
  };
  const isoDate = (k: string) => {
    const v = plan[k];
    if (v === undefined) return;
    if (typeof v !== 'string' || v.length < 10 || v.length > 40) {
      issues.push(`${k} format tanggal tidak valid`);
    }
  };

  if (typeof plan.id !== 'string' || !idRe.test(plan.id)) issues.push('id tidak valid');
  if (typeof plan.ownerId !== 'string' || !idRe.test(plan.ownerId)) issues.push('ownerId tidak valid');
  if (authInfo.isCreate && authInfo.uid && plan.ownerId !== authInfo.uid) {
    issues.push('ownerId berbeda dari UID akun login');
  }
  if (typeof plan.schoolId !== 'string' || !schoolRe.test(plan.schoolId)) issues.push('schoolId tidak valid');

  strMax('title', 240, 1);
  strMax('subject', 120, 1);
  strMax('phase', 20, 0);
  strMax('classId', 160);
  strMax('className', 100);
  strMax('academicYear', 20, 4);
  if (plan.semester !== 'Ganjil' && plan.semester !== 'Genap') issues.push('semester tidak valid');
  if (!['meeting', 'unit', 'semester'].includes(String(plan.planScope))) issues.push('planScope tidak valid');
  strMax('meetingNumber', 60);
  strMax('unitName', 120);
  strMax('element', 200);
  strArr('materialIds', 20);
  strArr('materialNames', 20);
  numRange('jpCount', 0, 100);
  numRange('minutesPerJp', 0, 180);
  numRange('totalMinutes', 0, 10000);
  strArr('graduateDimensions', 12);
  strMax('timeAllocation', 80, 0);
  numRange('meetingCount', 1, 100);
  strMax('cpId', 160);
  strMax('atpId', 160);
  strArr('tpIds', 60);
  strMax('initialKnowledge', 2000);
  strMax('p5Profile', 1000);
  strMax('learningModel', 300);
  strMax('method', 500);
  strMax('media', 1000);
  strMax('sources', 1000);
  strMax('essentialQuestions', 1500);
  strMax('openingActivity', 3000);
  strMax('coreActivity', 6000);
  strMax('closingActivity', 3000);
  strMax('differentiation', 3000);
  strMax('assessment', 4000);
  strMax('reflection', 2500);
  strMax('remedialEnrichment', 2500);
  strMax('attachments', 1500);
  strMax('notes', 1500);

  if (plan.rpmData !== undefined) {
    if (!plan.rpmData || typeof plan.rpmData !== 'object' || Array.isArray(plan.rpmData)) {
      issues.push('rpmData bukan objek');
    } else if (Object.keys(plan.rpmData as Record<string, unknown>).length > 20) {
      issues.push(`rpmData punya ${Object.keys(plan.rpmData as Record<string, unknown>).length} kunci (maks 20)`);
    }
  }
  if (!['not_created', 'draft', 'review', 'final', 'needs_update'].includes(String(plan.status))) {
    issues.push(`status tidak valid: ${String(plan.status)}`);
  }
  numRange('calendarVersion', 0, 10000);
  numRange('version', 1, 10000);
  if (plan.isArchived !== undefined && typeof plan.isArchived !== 'boolean') {
    issues.push('isArchived bukan boolean');
  }
  strMax('driveFileId', 160);
  strMax('driveFolderId', 160);
  if (plan.driveWebViewLink !== undefined) {
    if (
      typeof plan.driveWebViewLink !== 'string' ||
      plan.driveWebViewLink.length > 500 ||
      !plan.driveWebViewLink.startsWith('https://')
    ) {
      issues.push('driveWebViewLink tidak valid');
    }
  }
  isoDate('driveSyncedAt');
  if (
    plan.driveSyncStatus !== undefined &&
    !['synced', 'pending_drive', 'error'].includes(String(plan.driveSyncStatus))
  ) {
    issues.push('driveSyncStatus tidak valid');
  }
  if (
    plan.driveChecksumSha256 !== undefined &&
    (typeof plan.driveChecksumSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(plan.driveChecksumSha256))
  ) {
    issues.push('driveChecksumSha256 tidak valid');
  }
  if (
    plan.storageMode !== undefined &&
    !['google_drive', 'hybrid', 'firebase'].includes(String(plan.storageMode))
  ) {
    issues.push('storageMode tidak valid');
  }
  isoDate('createdAt');
  isoDate('updatedAt');
  return issues;
}
