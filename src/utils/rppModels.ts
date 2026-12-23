import type {
  CurriculumPlan,
  EffectiveWeekPlan,
  LearningMaterial,
  LearningObjective,
  LessonPlan,
  RpmActivityStep,
  RpmAtpLink,
  RpmLearningExperience,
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

export interface TimeBalanceSummary {
  memahamiMinutes: number;
  mengaplikasiMinutes: number;
  merefleksiMinutes: number;
  usedMinutes: number;
  targetMinutes: number;
  diffMinutes: number;
  isBalanced: boolean;
}

export function computeTimeBalance(
  exp: RpmLearningExperience | undefined,
  targetMinutes: number,
): TimeBalanceSummary {
  const sum = (steps?: RpmActivityStep[]) =>
    (steps || []).reduce((acc, s) => acc + Math.max(0, Math.round(Number(s.durationMinutes) || 0)), 0);
  const memahamiMinutes = sum(exp?.memahami?.steps);
  const mengaplikasiMinutes = sum(exp?.mengaplikasi?.steps);
  const merefleksiMinutes = sum(exp?.merefleksi?.steps);
  const usedMinutes = memahamiMinutes + mengaplikasiMinutes + merefleksiMinutes;
  const target = Math.max(0, Math.round(Number(targetMinutes) || 0));
  const diffMinutes = usedMinutes - target;
  return {
    memahamiMinutes,
    mengaplikasiMinutes,
    merefleksiMinutes,
    usedMinutes,
    targetMinutes: target,
    diffMinutes,
    isBalanced: target > 0 && diffMinutes === 0,
  };
}

export function normalizeExperienceMinutes(
  exp: RpmLearningExperience,
  targetMinutes: number,
): RpmLearningExperience {
  const target = Math.max(20, Math.round(Number(targetMinutes) || 80));
  const allPhases: Array<'memahami' | 'mengaplikasi' | 'merefleksi'> = [
    'memahami',
    'mengaplikasi',
    'merefleksi',
  ];
  const flatSteps: Array<{ phase: 'memahami' | 'mengaplikasi' | 'merefleksi'; idx: number; raw: number }> = [];
  allPhases.forEach((phase) => {
    exp[phase].steps.forEach((step, idx) => {
      flatSteps.push({
        phase,
        idx,
        raw: Math.max(1, Number(step.durationMinutes) || 5),
      });
    });
  });
  if (flatSteps.length === 0) return exp;

  const rawTotal = flatSteps.reduce((acc, s) => acc + s.raw, 0);
  const minStep = target >= flatSteps.length * 3 ? 3 : 1;
  const scaled = flatSteps.map((s) => Math.max(minStep, Math.round((s.raw / rawTotal) * target)));
  let currentSum = scaled.reduce((acc, v) => acc + v, 0);
  let delta = target - currentSum;

  // Apply remainder onto largest core step first so phase balance stays realistic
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

  const next: RpmLearningExperience = {
    ...exp,
    memahami: { ...exp.memahami, steps: exp.memahami.steps.map((s) => ({ ...s })) },
    mengaplikasi: { ...exp.mengaplikasi, steps: exp.mengaplikasi.steps.map((s) => ({ ...s })) },
    merefleksi: { ...exp.merefleksi, steps: exp.merefleksi.steps.map((s) => ({ ...s })) },
  };
  flatSteps.forEach((s, i) => {
    next[s.phase].steps[s.idx].durationMinutes = scaled[i];
  });
  return next;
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
  // Keep latest 5 snapshots per module to respect Firestore 1 MiB document size
  const nextHistory = [entry, ...prevHistory].slice(0, 5);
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

  const totalMins = computeTotalMinutes(plan.jpCount || 0, plan.minutesPerJp || 0);
  const timeAllocation =
    plan.jpCount && plan.minutesPerJp
      ? `${plan.jpCount} JP × ${plan.minutesPerJp} menit (${totalMins} menit)`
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
  if (lkpd?.title) attachmentParts.push(`LKPD: ${lkpd.title}`);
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
    openingActivity: clamp(formatPhaseToText(exp?.memahami) || plan.openingActivity, 3000),
    coreActivity: clamp(formatPhaseToText(exp?.mengaplikasi) || plan.coreActivity, 6000),
    closingActivity: clamp(formatPhaseToText(exp?.merefleksi) || plan.closingActivity, 3000),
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

export function calculateRubricWeightTotal(criteria: RpmRubricCriterion[]): number {
  return Math.round(
    criteria.reduce((acc, c) => acc + (Number(c.weightPercent) || 0), 0) * 100,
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
