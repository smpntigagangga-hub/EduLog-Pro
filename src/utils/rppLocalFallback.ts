import type {
  RpmAlignmentItem,
  RpmAlignmentReport,
  RpmAssessmentModule,
  RpmAtpKeywordAnalysis,
  RpmLearningDesign,
  RpmLearningExperience,
  RpmLkpdModule,
  RpmMeetingExperience,
  RpmMeetingScheduleItem,
  RpmModelKey,
  RpmRubricCriterion,
  RpmRubricModule,
  RpmTpElementAnalysis,
} from '../types/edulog';
import { createSafeId } from '../types/edulog';
import {
  buildPhaseMinutesSplit,
  detectBestFitModel,
  getLearningModelSpec,
  GRADUATE_DIMENSIONS,
  normalizeExperienceMinutes,
} from './rppModels';

export interface RppModuleGenContext {
  subject: string;
  phase: string;
  className: string;
  semester: string;
  academicYear: string;
  element: string;
  cpText: string;
  materialNames: string[];
  materialDescription: string;
  tps: Array<{ id: string; code: string; description: string; indicators?: string }>;
  atpSteps: Array<{ id?: string; label: string; element?: string; tpCodes?: string[]; estimatedJp?: number }>;
  jpCount: number;
  jpPerMeeting?: number;
  minutesPerJp: number;
  totalMinutes: number;
  meetingCount: number;
  meetingSchedules?: RpmMeetingScheduleItem[];
  meetingLabel?: string;
  stimulus?: {
    title: string;
    brief: string;
    content: string;
  };
  selectedModel: RpmModelKey;
  customModelName?: string;
  graduateDimensions: string[];
  teacherNotes?: string;
  existingDesign?: RpmLearningDesign;
  existingExperience?: RpmLearningExperience;
  existingAssessment?: RpmAssessmentModule;
  existingLkpd?: RpmLkpdModule;
  existingRubric?: RpmRubricModule;
  lkpdTeacherBrief?: string;
  lkpdPreferredApproach?: string;
  lkpdSystemInstruction?: string;
}

function inferCompetencyFromTp(desc: string): {
  competency: string;
  activityType: string;
  expectedProduct: string;
  summativeType: string;
  isPresentationRelevant: boolean;
} {
  const lower = desc.toLowerCase();
  if (/(berbicara|mempresentasi|menyajikan secara lisan|berargumen|diskusi|pidato|wawancara|ceramah)/.test(lower)) {
    return {
      competency: 'Keterampilan komunikasi lisan & penyajian gagasan',
      activityType: 'Diskusi terarah, latihan penyampaian, dan unjuk kerja lisan',
      expectedProduct: 'Presentasi/penyajian lisan yang runtut dan argumentatif',
      summativeType: 'Unjuk Kerja Lisan / Presentasi',
      isPresentationRelevant: true,
    };
  }
  if (/(menulis|merancang|menyusun teks|membuat|mencipta|menyunting|merevisi|laporan|karangan|poster)/.test(lower)) {
    return {
      competency: 'Keterampilan memproduksi dan menyunting karya/teks',
      activityType: 'Perancangan draf, penelaahan sebaya, revisi, dan finalisasi karya',
      expectedProduct: 'Produk tertulis/karya terstruktur sesuai kriteria',
      summativeType: 'Penilaian Produk / Portofolio Tertulis',
      isPresentationRelevant: false,
    };
  }
  if (/(menyimak|mendengar|audio|dibacakan|aural|lisan yang didengar)/.test(lower)) {
    return {
      competency: 'Keterampilan menyimak dan memahami informasi lisan',
      activityType: 'Menyimak aktif, mencatat gagasan pokok, dan menjawab pertanyaan pemahaman',
      expectedProduct: 'Ringkasan isi simakan dan jawaban analisis informasi lisan',
      summativeType: 'Tes Pemahaman Simakan / Catatan Terstruktur',
      isPresentationRelevant: false,
    };
  }
  if (/(membaca|memirsa|teks visual|infografis|menelaah|menganalisis|mengidentifikasi|membandingkan)/.test(lower)) {
    return {
      competency: 'Keterampilan analisis bacaan/visual dan penalaran kritis',
      activityType: 'Eksplorasi teks/media, identifikasi unsur penting, dan perbandingan data',
      expectedProduct: 'Lembar hasil analisis teks/visual berbasis bukti',
      summativeType: 'Analisis Teks / Tugas Terstruktur',
      isPresentationRelevant: false,
    };
  }
  return {
    competency: 'Pemahaman konsep dan penerapan dalam konteks nyata',
    activityType: 'Eksplorasi masalah, pengolahan informasi, dan penerapan konsep',
    expectedProduct: 'Lembar kerja solusi/ringkasan pemahaman konsep',
    summativeType: 'Tes Uraian Kontekstual / Penugasan Terstruktur',
    isPresentationRelevant: false,
  };
}

function recommendDimensionsLocally(ctx: RppModuleGenContext): {
  dims: string[];
  reason: string;
} {
  const combined = `${ctx.materialNames.join(' ')} ${ctx.tps.map((t) => t.description).join(' ')}`.toLowerCase();
  const picked = new Set<string>(['Penalaran Kritis']);
  if (/(diskusi|kelompok|kolaborasi|tim|berbagi|bersama)/.test(combined)) picked.add('Kolaborasi');
  if (/(presentasi|berbicara|menulis|komunikasi|argumen|menyampaikan|teks)/.test(combined)) picked.add('Komunikasi');
  if (/(karya|proyek|merancang|membuat|kreatif|poster|produk|mencipta)/.test(combined)) picked.add('Kreativitas');
  if (/(mandiri|individu|refleksi|tanggung jawab|menyunting)/.test(combined)) picked.add('Kemandirian');
  if (/(sosial|budaya|masyarakat|lingkungan|negara|norma|demokrasi)/.test(combined)) picked.add('Kewargaan');
  if (/(sehat|olahraga|gizi|kesehatan|mental|tubuh)/.test(combined)) picked.add('Kesehatan');
  if (/(akhlak|religi|syukur|ibadah|jujur|santun|moral|iman)/.test(combined)) picked.add('Keimanan dan Ketakwaan terhadap Tuhan YME');
  const dims = GRADUATE_DIMENSIONS.map((d) => d.key).filter((k) => picked.has(k)).slice(0, 4);
  return {
    dims,
    reason: `Direkomendasikan berdasarkan aktivitas utama pada TP dan materi "${ctx.materialNames.join(', ') || ctx.element}". Guru tetap berwenang menambah atau mengurangi dimensi sesuai kebutuhan kelas.`,
  };
}

export function generateDesignLocally(ctx: RppModuleGenContext): RpmLearningDesign {
  const chosenSpec = getLearningModelSpec(ctx.selectedModel);
  const fit = detectBestFitModel(ctx.tps.map((t) => t.description));
  const modelFitStatus =
    ctx.selectedModel === 'Lainnya' || fit.recommended === ctx.selectedModel
      ? 'sesuai'
      : 'perlu_penyesuaian';
  const dimRec = recommendDimensionsLocally(ctx);
  const matLabel = ctx.materialNames.join(', ') || ctx.element || 'materi pembelajaran';

  return {
    selectedModel: ctx.selectedModel,
    customModelName: ctx.customModelName,
    modelFitStatus,
    modelRationale: `${chosenSpec.label} digunakan untuk memfasilitasi pemahaman mendalam terhadap ${matLabel} melalui tahapan sintaks yang sistematis dan berpusat pada peserta didik.`,
    modelWarning:
      modelFitStatus === 'perlu_penyesuaian'
        ? `TP Anda tampak sangat cocok dengan ${getLearningModelSpec(fit.recommended).label}. Anda tetap dapat menggunakan ${chosenSpec.shortLabel}, namun pastikan aktivitas inti dan asesmen tetap mengukur seluruh KKO pada TP.`
        : undefined,
    suggestedAlternativeModel:
      modelFitStatus === 'perlu_penyesuaian' ? getLearningModelSpec(fit.recommended).label : undefined,
    pedagogicalStrategy:
      'Pembelajaran Mendalam (Deep Learning) yang mengintegrasikan kesadaran belajar (Mindful), kebermaknaan kontekstual (Meaningful), dan suasana belajar menyenangkan (Joyful).',
    methodDetail:
      'Diskusi kelompok terarah, tanya jawab pemantik, eksplorasi sumber autentik, praktik terbimbing, serta umpan balik konstruktif.',
    partnership:
      'Kolaborasi guru–siswa, kerja kelompok sebaya (tutor sebaya), serta keterlibatan keluarga/lingkungan sekitar sebagai sumber konteks belajar.',
    learningEnvironment:
      'Penataan kelas fleksibel (berkelompok dan pleno), aman secara psikologis untuk bertanya/berpendapat, serta ramah terhadap keberagaman kemampuan siswa.',
    digitalUtilization:
      'Opsional: tayangan slide, video pemantik, atau pencarian referensi terarah bila perangkat tersedia. Seluruh langkah tetap berjalan penuh menggunakan media cetak.',
    mediaResources: `LKPD cetak materi ${matLabel}, buku teks ${ctx.subject}, contoh teks/kasus kontekstual, papan tulis, dan catatan sticky note/kertas kerja.`,
    differentiation:
      `Diferensiasi Konten: sediakan bahan ajar bertingkat (dasar, menengah, pengayaan) tentang ${matLabel}.\nDiferensiasi Proses: berikan panduan pertanyaan bertahap (scaffolding) bagi kelompok yang membutuhkan pendampingan dan tantangan terbuka bagi siswa yang cepat memahami.\nDiferensiasi Produk: siswa dapat memilih format penyajian hasil kerja yang paling sesuai dengan kekuatan belajar tanpa mengubah substansi TP.`,
    essentialQuestions: [
      `1. Mengapa pemahaman tentang ${matLabel} penting dalam kehidupan sehari-hari kita?`,
      `2. Bagaimana cara membuktikan bahwa gagasan atau solusi yang kita susun sudah tepat dan berbasis bukti?`,
      `3. Pengalaman nyata apa yang dapat dihubungkan dengan konsep ${matLabel}?`,
    ].join('\n'),
    initialKnowledge: `Peserta didik telah memiliki pengalaman awal sehari-hari yang berkaitan dengan ${matLabel}, namun masih perlu penguatan dalam menganalisis konsep secara terstruktur dan menerapkannya sesuai tuntutan TP.`,
    recommendedDimensions: dimRec.dims,
    dimensionRecommendationReason: dimRec.reason,
    atpSteps: ctx.atpSteps.map((a, idx) => ({
      id: a.id || `atp-${idx + 1}`,
      label: a.label,
      element: a.element || ctx.element,
      ...(a.tpCodes?.length ? { tpCodes: a.tpCodes } : {}),
      ...(a.estimatedJp ? { estimatedJp: a.estimatedJp } : {}),
    })),
    cpTextSnapshot: ctx.cpText,
  };
}

export function generateExperienceLocally(ctx: RppModuleGenContext): RpmLearningExperience {
  const spec = getLearningModelSpec(ctx.selectedModel);
  const split = buildPhaseMinutesSplit(ctx.totalMinutes);
  const matLabel = ctx.materialNames.join(', ') || ctx.element || 'materi pembelajaran';
  const tpLabel = ctx.tps.map((t) => t.code).join(', ') || 'TP terpilih';

  const openMinutes1 = Math.max(4, Math.round(split.memahami * 0.45));
  const openMinutes2 = Math.max(4, split.memahami - openMinutes1);

  const coreSteps = spec.syntax.map((syntaxLabel, idx) => {
    const share = spec.defaultMinuteShares[idx] || 1 / spec.syntax.length;
    const dur = Math.max(5, Math.round(split.mengaplikasi * share));
    const isFirst = idx === 0;
    const isLast = idx === spec.syntax.length - 1;
    const tpFocus = ctx.tps[idx % Math.max(1, ctx.tps.length)]?.code || tpLabel;

    let teacherActivity = `Guru memfasilitasi tahap "${syntaxLabel}" pada materi ${matLabel} dengan memberikan panduan langkah kerja yang jelas, memantau dinamika kelompok, dan memberi pertanyaan pemantik tingkat tinggi.`;
    let studentActivity = `Peserta didik melaksanakan tahap "${syntaxLabel}" secara aktif, berdiskusi berbasis bukti dari LKPD/sumber belajar, serta mencatat temuan penting untuk ditinjau bersama.`;

    if (isFirst) {
      teacherActivity = `Guru mengaitkan pertanyaan pemantik dengan situasi autentik terkait ${matLabel} (${syntaxLabel}), lalu memastikan seluruh peserta didik memahami masalah atau target eksplorasi.`;
      studentActivity = `Peserta didik mengamati stimulus kontekstual, mencatat hal yang diketahui dan ingin diketahui, serta merumuskan pertanyaan kunci terkait ${matLabel}.`;
    } else if (isLast) {
      teacherActivity = `Guru memandu penguatan konsep, mengklarifikasi miskonsepsi, dan memberikan umpan balik positif yang spesifik berdasarkan capaian ${tpFocus}.`;
      studentActivity = `Peserta didik mengevaluasi proses dan hasil kerja kelompok, memperbaiki kekurangan berdasarkan umpan balik, lalu menyimpulkan inti pembelajaran ${matLabel}.`;
    }

    return {
      id: createSafeId('stp'),
      syntaxLabel,
      teacherActivity,
      studentActivity,
      mediaResource: isFirst
        ? `Stimulus kasus/teks autentik tentang ${matLabel}, papan tulis`
        : `LKPD cetak, buku teks ${ctx.subject}, lembar catatan kelompok`,
      durationMinutes: dur,
      tpLink: tpFocus,
      assessmentLink: isLast ? 'Asesmen Sumatif / Rubrik LKPD' : 'Asesmen Formatif (Observasi)',
      principleTag: isFirst
        ? ('Meaningful' as const)
        : isLast
          ? ('Mindful & Joyful' as const)
          : ('Mindful & Meaningful' as const),
      specialNote: idx === Math.floor(spec.syntax.length / 2)
        ? 'Sisipkan jeda fokus singkat (ice breaking 2 menit) bila energi kelas menurun.'
        : undefined,
    };
  });

  const closeMin1 = Math.max(4, Math.round(split.merefleksi * 0.55));
  const closeMin2 = Math.max(3, split.merefleksi - closeMin1);

  const exp: RpmLearningExperience = {
    memahami: {
      title: 'Memahami (Pendahuluan)',
      subtitle: 'Menghadirkan kesadaran penuh, koneksi bermakna, dan kesiapan belajar',
      principleFocus: 'Mindful & Meaningful',
      steps: [
        {
          id: createSafeId('stp'),
          syntaxLabel: 'Pembukaan, Doa & Kesiapan Mindful',
          teacherActivity: `Guru menyapa hangat, memimpin doa bersama, mengecek kehadiran, serta mengajak siswa melakukan jeda napas/fokus singkat agar siap belajar secara tenang.`,
          studentActivity: `Peserta didik menjawab salam, berdoa, menyiapkan perlengkapan belajar, dan mengikuti latihan fokus singkat untuk memusatkan perhatian.`,
          mediaResource: 'Suasana kelas yang rapi dan nyaman',
          durationMinutes: openMinutes1,
          tpLink: tpLabel,
          assessmentLink: 'Observasi kesiapan belajar',
          principleTag: 'Mindful & Joyful',
        },
        {
          id: createSafeId('stp'),
          syntaxLabel: 'Apersepsi, Asesmen Awal & Tujuan',
          teacherActivity: `Guru menyampaikan pertanyaan diagnostik singkat mengenai ${matLabel}, mengaitkan pengalaman awal siswa dengan manfaat nyata materi, serta menyampaikan tujuan pembelajaran (${tpLabel}) dan alur aktivitas.`,
          studentActivity: `Peserta didik menanggapi pertanyaan pemantik secara lisan, menghubungkan pengalaman sehari-hari dengan ${matLabel}, dan memahami target capaian hari ini.`,
          mediaResource: 'Papan tulis / kartu pertanyaan pemantik',
          durationMinutes: openMinutes2,
          tpLink: tpLabel,
          assessmentLink: 'Asesmen Awal / Diagnostik',
          principleTag: 'Meaningful',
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
      subtitle: 'Penguatan makna, refleksi diri, apresiasi, dan tindak lanjut',
      principleFocus: 'Mindful & Joyful',
      steps: [
        {
          id: createSafeId('stp'),
          syntaxLabel: 'Simpulan Bersama & Refleksi Metakognitif',
          teacherActivity: `Guru memfasilitasi siswa merangkum konsep utama ${matLabel} dan menjawab pertanyaan refleksi: hal apa yang paling dipahami, bagian mana yang masih menantang, dan bagaimana perasaan selama belajar.`,
          studentActivity: `Peserta didik menyampaikan simpulan inti secara bergantian dan menuliskan refleksi jujur pada LKPD/buku catatan mengenai pemahaman serta strategi belajar berikutnya.`,
          mediaResource: 'Bagian refleksi LKPD / kertas catatan kecil',
          durationMinutes: closeMin1,
          tpLink: tpLabel,
          assessmentLink: 'Refleksi Diri Siswa',
          principleTag: 'Mindful & Meaningful',
        },
        {
          id: createSafeId('stp'),
          syntaxLabel: 'Apresiasi, Tindak Lanjut & Penutup',
          teacherActivity: `Guru memberi apresiasi spesifik atas usaha dan kolaborasi siswa, menginformasikan rencana tindak lanjut (remedial/pengayaan atau materi pertemuan berikutnya), lalu menutup dengan salam.`,
          studentActivity: `Peserta didik saling memberi tepuk tangan apresiasi, mencatat tugas tindak lanjut bila ada, dan menjawab salam penutup dengan semangat positif.`,
          mediaResource: 'Papan tulis / jurnal agenda kelas',
          durationMinutes: closeMin2,
          tpLink: tpLabel,
          assessmentLink: 'Umpan Balik Apresiatif',
          principleTag: 'Joyful',
        },
      ],
    },
    teacherReflection: `Refleksi guru setelah pertemuan:\n1. Bagian sintaks ${spec.shortLabel} mana yang berjalan paling efektif?\n2. Peserta didik mana yang memerlukan bimbingan tambahan pada materi ${matLabel}?\n3. Penyesuaian waktu atau media apa yang perlu dilakukan pada pertemuan berikutnya?`,
    remedialEnrichment: `Remedial: Pendampingan kelompok kecil menggunakan contoh sederhana dan pertanyaan panduan bertahap hingga siswa menguasai indikator inti ${tpLabel}.\nPengayaan: Tantangan eksplorasi lanjutan dengan sumber teks/kasus yang lebih kompleks terkait ${matLabel}.`,
  };

  if (ctx.meetingCount >= 2) {
    const schedules =
      Array.isArray(ctx.meetingSchedules) && ctx.meetingSchedules.length >= ctx.meetingCount
        ? ctx.meetingSchedules.slice(0, ctx.meetingCount)
        : Array.from({ length: ctx.meetingCount }, (_, idx) => {
            const perJp = Math.max(1, Math.round(ctx.jpPerMeeting || ctx.jpCount / ctx.meetingCount || 2));
            const perMin = Math.max(10, Math.round(ctx.minutesPerJp || 40));
            return {
              meetingNumber: idx + 1,
              jp: perJp,
              minutesPerJp: perMin,
              targetMinutes: perJp * perMin,
            };
          });
    const meetingExperiences: RpmMeetingExperience[] = schedules.map((sched, idx) => {
      const mSplit = buildPhaseMinutesSplit(sched.targetMinutes);
      const mOpen1 = Math.max(4, Math.round(mSplit.memahami * 0.45));
      const mOpen2 = Math.max(4, mSplit.memahami - mOpen1);
      const mClose1 = Math.max(4, Math.round(mSplit.merefleksi * 0.55));
      const mClose2 = Math.max(3, mSplit.merefleksi - mClose1);
      const focusTp = ctx.tps[idx % Math.max(1, ctx.tps.length)]?.code || tpLabel;
      const mCore = spec.syntax.map((syntaxLabel, sIdx) => {
        const share = spec.defaultMinuteShares[sIdx] || 1 / spec.syntax.length;
        return {
          id: createSafeId(`stp-p${sched.meetingNumber}`),
          syntaxLabel,
          teacherActivity: `Guru memfasilitasi tahap "${syntaxLabel}" pada Pertemuan ${sched.meetingNumber} materi ${matLabel} sesuai target ${sched.targetMinutes} menit (${sched.jp} JP × ${sched.minutesPerJp} menit).`,
          studentActivity: `Peserta didik melaksanakan tahap "${syntaxLabel}" secara aktif dan kolaboratif pada fokus ${focusTp}.`,
          mediaResource: `LKPD Pertemuan ${sched.meetingNumber}, buku teks ${ctx.subject}, papan tulis`,
          durationMinutes: Math.max(5, Math.round(mSplit.mengaplikasi * share)),
          tpLink: focusTp,
          assessmentLink: sIdx === spec.syntax.length - 1 ? 'Asesmen Formatif/Sumatif' : 'Observasi Formatif',
          principleTag:
            sIdx === 0
              ? ('Meaningful' as const)
              : sIdx === spec.syntax.length - 1
                ? ('Mindful & Joyful' as const)
                : ('Mindful & Meaningful' as const),
        };
      });
      return {
        meetingNumber: sched.meetingNumber,
        title: `${matLabel} — Fokus ${focusTp}`,
        focusTp,
        targetMinutes: sched.targetMinutes,
        memahami: {
          title: 'Memahami (Pendahuluan)',
          subtitle: `Kesiapan belajar & apersepsi Pertemuan ${sched.meetingNumber}`,
          principleFocus: 'Mindful & Meaningful',
          steps: [
            {
              id: createSafeId(`stp-p${sched.meetingNumber}`),
              syntaxLabel: 'Pembukaan, Doa & Kesiapan Mindful',
              teacherActivity: `Guru menyapa hangat, memimpin doa, mengecek kehadiran, dan memandu fokus singkat untuk memulai Pertemuan ${sched.meetingNumber}.`,
              studentActivity: 'Peserta didik menjawab salam, berdoa, dan menyiapkan diri mengikuti pembelajaran.',
              mediaResource: 'Suasana kelas yang rapi',
              durationMinutes: mOpen1,
              tpLink: focusTp,
              assessmentLink: 'Observasi kesiapan belajar',
              principleTag: 'Mindful & Joyful',
            },
            {
              id: createSafeId(`stp-p${sched.meetingNumber}`),
              syntaxLabel: 'Apersepsi & Tujuan Pembelajaran',
              teacherActivity: `Guru mengaitkan materi pertemuan sebelumnya dengan fokus ${focusTp} (${sched.jp} JP × ${sched.minutesPerJp} mnt) dan menyampaikan tujuan belajar.`,
              studentActivity: 'Peserta didik menjawab pertanyaan pemantik dan memahami target aktivitas hari ini.',
              mediaResource: 'Papan tulis / kartu pemantik',
              durationMinutes: mOpen2,
              tpLink: focusTp,
              assessmentLink: 'Asesmen Awal / Diagnostik',
              principleTag: 'Meaningful',
            },
          ],
        },
        mengaplikasi: {
          title: 'Mengaplikasi (Kegiatan Inti)',
          subtitle: `Sintaks ${spec.label} (Pertemuan ${sched.meetingNumber})`,
          principleFocus: 'Meaningful & Joyful',
          steps: mCore,
        },
        merefleksi: {
          title: 'Merefleksi (Penutup)',
          subtitle: `Simpulan & refleksi Pertemuan ${sched.meetingNumber}`,
          principleFocus: 'Mindful & Joyful',
          steps: [
            {
              id: createSafeId(`stp-p${sched.meetingNumber}`),
              syntaxLabel: 'Simpulan & Refleksi Metakognitif',
              teacherActivity: `Guru memandu simpulan konsep Pertemuan ${sched.meetingNumber} dan refleksi singkat siswa terkait ${focusTp}.`,
              studentActivity: 'Peserta didik menyimpulkan temuan inti dan menuliskan refleksi pemahaman.',
              mediaResource: 'Bagian refleksi LKPD / buku catatan',
              durationMinutes: mClose1,
              tpLink: focusTp,
              assessmentLink: 'Refleksi Diri Siswa',
              principleTag: 'Mindful & Meaningful',
            },
            {
              id: createSafeId(`stp-p${sched.meetingNumber}`),
              syntaxLabel: 'Apresiasi & Tindak Lanjut',
              teacherActivity: 'Guru memberi apresiasi, menyampaikan tindak lanjut menuju pertemuan berikutnya, lalu menutup pembelajaran.',
              studentActivity: 'Peserta didik mencatat tindak lanjut dan menjawab salam penutup.',
              mediaResource: 'Agenda kelas',
              durationMinutes: mClose2,
              tpLink: focusTp,
              assessmentLink: 'Umpan Balik Apresiatif',
              principleTag: 'Joyful',
            },
          ],
        },
      };
    });
    const first = meetingExperiences[0];
    const multiExp: RpmLearningExperience = {
      memahami: first.memahami,
      mengaplikasi: first.mengaplikasi,
      merefleksi: first.merefleksi,
      meetingExperiences,
      teacherReflection: exp.teacherReflection,
      remedialEnrichment: exp.remedialEnrichment,
    };
    return normalizeExperienceMinutes(multiExp, ctx.totalMinutes, schedules);
  }

  return normalizeExperienceMinutes(exp, ctx.totalMinutes, ctx.meetingSchedules);
}

const ATP_STOPWORDS = new Set([
  'yang', 'dan', 'atau', 'dengan', 'untuk', 'pada', 'dalam', 'dari', 'ke', 'di',
  'akan', 'dapat', 'secara', 'melalui', 'serta', 'agar', 'sebagai', 'peserta', 'didik',
  'siswa', 'mampu', 'bisa', 'oleh', 'ini', 'itu', 'tersebut', 'tentang', 'berbagai',
  'sesuai', 'berdasarkan', 'antara', 'lain', 'lainnya', 'hingga', 'maupun', 'juga',
]);

function extractAtpKeywords(label: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const rawWord of label.toLowerCase().replace(/[^a-z0-9\s-]/gi, ' ').split(/\s+/)) {
    const w = rawWord.trim();
    if (w.length < 4 || ATP_STOPWORDS.has(w) || seen.has(w)) continue;
    seen.add(w);
    out.push(w);
    if (out.length >= 5) break;
  }
  return out;
}

export function generateAssessmentLocally(ctx: RppModuleGenContext): RpmAssessmentModule {
  const matLabel = ctx.materialNames.join(', ') || ctx.element || 'materi pembelajaran';
  const tpAnalyses: RpmTpElementAnalysis[] = ctx.tps.map((tp) => {
    const inferred = inferCompetencyFromTp(tp.description);
    return {
      tpCode: tp.code,
      tpDescription: tp.description,
      competency: inferred.competency,
      materialObject: matLabel,
      activityType: inferred.activityType,
      expectedProductOrPerformance: inferred.expectedProduct,
      indicators: tp.indicators
        ? tp.indicators
            .split(/[\n;]/)
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 4)
        : [
            `Mengidentifikasi unsur/konsep kunci terkait ${matLabel} secara tepat.`,
            `Menerapkan ${inferred.competency.toLowerCase()} sesuai instruksi tugas.`,
            `Menyertakan alasan atau bukti yang relevan pada hasil kerja.`,
          ],
      recommendedSummativeType: inferred.summativeType,
    };
  });

  const selectedAtps = (ctx.atpSteps || []).filter((a) => a.label?.trim());
  const atpAnalyses: RpmAtpKeywordAnalysis[] = selectedAtps.map((atp, idx) => {
    const inferred = inferCompetencyFromTp(atp.label);
    const keywords = extractAtpKeywords(atp.label);
    return {
      atpNumber: idx + 1,
      atpLabel: atp.label,
      linkedTpCodes: atp.tpCodes?.length ? atp.tpCodes : undefined,
      keywords,
      cognitiveAction: inferred.competency,
      alignedAssessmentFocus:
        keywords.length > 0
          ? `Mengukur penguasaan "${keywords.join(', ')}" melalui ${inferred.activityType.toLowerCase()}.`
          : `Mengukur pencapaian alur: ${atp.label}`,
      recommendedInstrument: inferred.summativeType,
    };
  });

  const firstAtpKw = atpAnalyses[0]?.keywords.join(', ');
  const primaryType = tpAnalyses[0]?.recommendedSummativeType || 'Penugasan Terstruktur';
  const primaryProduct =
    tpAnalyses[0]?.expectedProductOrPerformance || `Hasil kerja analisis/penerapan materi ${matLabel}`;

  const diagnosticQuestions = [
    {
      question: firstAtpKw
        ? `Apa yang kalian ketahui tentang konsep "${firstAtpKw}" pada topik "${matLabel}"?`
        : `Apa yang pertama kali terlintas di pikiran kalian saat mendengar topik "${matLabel}"?`,
      purpose: 'Menggali skemata dan pengetahuan awal peserta didik sesuai kata kunci awal ATP.',
      observedAspect: 'Koneksi konsep dengan pengalaman sehari-hari.',
      interpretation: 'Jawaban relevan menunjukkan kesiapan dasar; jawaban umum menandakan perlu contoh konkret lebih banyak.',
      ...(firstAtpKw ? { atpKeywordFocus: `ATP 1: ${firstAtpKw}` } : {}),
    },
    {
      question: `Menurut kalian, mengapa materi "${matLabel}" penting dipelajari di kelas ${ctx.className || 'ini'}?`,
      purpose: 'Membangun motivasi dan kebermaknaan belajar (Meaningful).',
      observedAspect: 'Kesadaran akan manfaat pembelajaran.',
      interpretation: 'Memetakan siswa yang sudah termotivasi dan yang memerlukan pemantik kontekstual tambahan.',
      ...(atpAnalyses[1]?.keywords.length
        ? { atpKeywordFocus: `ATP 2: ${atpAnalyses[1].keywords.join(', ')}` }
        : firstAtpKw
          ? { atpKeywordFocus: `ATP 1: ${firstAtpKw}` }
          : {}),
    },
    {
      question: `Bagian mana dari topik "${matLabel}" yang masih terasa membingungkan atau ingin kalian ketahui lebih dalam?`,
      purpose: 'Mengidentifikasi kebutuhan belajar dan potensi miskonsepsi sejak awal.',
      observedAspect: 'Kejujuran refleksi dan pertanyaan kritis.',
      interpretation: 'Menjadi dasar diferensiasi pendampingan selama kegiatan inti.',
      ...(atpAnalyses[atpAnalyses.length - 1]?.keywords.length
        ? {
            atpKeywordFocus: `ATP ${atpAnalyses.length}: ${atpAnalyses[atpAnalyses.length - 1].keywords.join(', ')}`,
          }
        : {}),
    },
  ];

  const formativeObservations =
    atpAnalyses.length > 0
      ? atpAnalyses.slice(0, 5).map((a) => ({
          aspect: `Penguasaan ATP ${a.atpNumber} (${a.cognitiveAction})`,
          indicator: `Peserta didik menunjukkan bukti belajar yang mencerminkan kata kunci: ${a.keywords.join(', ') || a.atpLabel}.`,
          technique: 'Observasi terarah & cek draf LKPD',
          evidenceExample: `Siswa mampu mengaitkan minimal 2 kata kunci (${a.keywords.slice(0, 2).join(', ') || 'inti ATP'}) secara tepat dalam hasil kerja.`,
          followUpAction: `Beri umpan balik/scaffolding singkat bila fokus "${a.keywords[0] || 'ATP'}" belum tampak jelas.`,
          atpKeywordFocus: a.keywords.join(', ') || a.atpLabel.slice(0, 40),
        }))
      : [
          {
            aspect: 'Pemahaman Konsep Awal',
            indicator: `Menemukan informasi dan konsep penting pada stimulus ${matLabel}.`,
            technique: 'Cek cepat jawaban LKPD',
            evidenceExample: 'Siswa menandai minimal 2 poin kunci dengan tepat.',
            followUpAction: 'Beri klarifikasi singkat bagi kelompok yang masih salah menafsirkan stimulus.',
          },
          {
            aspect: 'Proses Penalaran & Kolaborasi',
            indicator: 'Memberikan argumen/bukti saat berdiskusi dan berbagi peran dengan adil.',
            technique: 'Lembar observasi guru',
            evidenceExample: 'Anggota kelompok aktif bertanya, mencatat, dan menanggapi.',
            followUpAction: 'Dorong siswa yang pasif dengan pertanyaan terbuka yang ramah.',
          },
          {
            aspect: 'Kemajuan Hasil Kerja',
            indicator: `Menyusun draf ${primaryProduct.toLowerCase()} sesuai instruksi TP.`,
            technique: 'Konferensi singkat / umpan balik lisan',
            evidenceExample: 'Draf sudah lengkap secara struktur dan relevan dengan TP.',
            followUpAction: 'Arahkan revisi terfokus sebelum pengumpulan akhir.',
          },
        ];

  const summativeTasks = [
    ...ctx.tps.map(
      (tp, idx) =>
        `${idx + 1}. (${tp.code}) Tunjukkan penguasaan Anda terhadap "${tp.description}" melalui pengerjaan tugas/produk sesuai petunjuk pada bagian kegiatan LKPD.`,
    ),
    ...atpAnalyses.map(
      (a, idx) =>
        `${ctx.tps.length + idx + 1}. [Fokus ATP ${a.atpNumber} — Kata kunci: ${a.keywords.join(', ') || a.cognitiveAction}] ${a.alignedAssessmentFocus}`,
    ),
  ];

  return {
    tpAnalyses,
    ...(atpAnalyses.length > 0 ? { atpAnalyses } : {}),
    diagnostic: {
      summary: `Asesmen awal dilakukan secara lisan di awal pertemuan untuk memetakan pengalaman awal, miskonsepsi, dan kesiapan belajar siswa pada materi ${matLabel}${atpAnalyses.length > 0 ? ` serta kata kunci ${atpAnalyses.length} ATP terpilih` : ''}.`,
      questions: diagnosticQuestions,
    },
    formative: {
      summary: `Observasi proses dilakukan sepanjang kegiatan inti untuk memberikan umpan balik langsung dan memantau ketercapaian${atpAnalyses.length > 0 ? ' kata kunci setiap ATP terpilih' : ' kompetensi TP'}.`,
      technique: 'Observasi aktivitas kelompok, tanya jawab terarah, dan pemeriksaan draf LKPD.',
      observations: formativeObservations,
    },
    summative: {
      alignedType: primaryType,
      rationale: `Dipilih sebagai "${primaryType}" karena paling akurat mengukur kompetensi dominan pada TP (${ctx.tps.map((t) => t.code).join(', ')})${atpAnalyses.length > 0 ? ` sekaligus seluruh kata kunci ATP terpilih (${atpAnalyses.map((a) => `ATP ${a.atpNumber}: ${a.keywords.slice(0, 3).join(', ')}`).join('; ')})` : ''}.`,
      instrumentTitle: `Asesmen Sumatif ${ctx.subject}: ${matLabel}`,
      instructions: `Kerjakan tugas berikut secara teliti sesuai langkah pada LKPD dan pastikan setiap jawaban mengacu pada bukti/konsep yang dipelajari pada ${matLabel}.`,
      tasks: summativeTasks,
      expectedProduct: primaryProduct,
      answerKeyOrCriteria:
        'Acuan penilaian mengikuti Rubrik Penilaian skala 1–4 pada modul berikutnya (ketepatan konsep, ketercakupan kata kunci ATP, kelengkapan bukti/struktur, penerapan kompetensi inti TP, dan kejelasan penyajian).',
    },
  };
}

export function generateLkpdLocally(ctx: RppModuleGenContext): RpmLkpdModule {
  const matLabel = ctx.materialNames.join(', ') || ctx.element || 'materi pembelajaran';
  const tpSummary = ctx.tps.map((t) => `${t.code}: ${t.description}`).join('; ');
  const primaryTp = ctx.tps[0];
  const inferred = inferCompetencyFromTp(primaryTp?.description || matLabel);
  const chosenApproach =
    ctx.lkpdPreferredApproach?.trim() ||
    (inferred.summativeType.toLowerCase().includes('produk')
      ? 'Kreasi Produk atau Karya'
      : inferred.summativeType.toLowerCase().includes('lisan')
        ? 'Simulasi dan Permainan Edukatif'
        : /eksperimen|praktik|uji|ukur|amati/i.test(tpSummary + matLabel)
          ? 'Investigasi dan Pengamatan'
          : /masalah|solusi|kasus|dampak/i.test(tpSummary + matLabel)
            ? 'Studi Kasus'
            : 'Analisis Teks dan Informasi');
  const formatByApproach: Record<string, string> = {
    'Investigasi dan Pengamatan': 'Jurnal Investigasi & Observasi Lapangan',
    'Eksperimen dan Praktik': 'Lembar Eksperimen & Analisis Temuan',
    'Problem Based Learning': 'Misi Pemecahan Masalah Kontekstual',
    'Project Based Learning': 'Kanvas Rancangan Proyek Mini',
    'Studi Kasus': 'Bedah Kasus & Pengambilan Keputusan',
    'Analisis Teks dan Informasi': 'Detektif Informasi & Peta Hubungan',
    'Simulasi dan Permainan Edukatif': 'Skenario Simulasi / Bermain Peran',
    'Diskusi dan Kolaborasi': 'Kartu Argumen & Musyawarah Kelompok',
    'Kreasi Produk atau Karya': 'Studio Kreasi Karya / Poster Konsep',
  };
  const activityFormat = formatByApproach[chosenApproach] || 'Aktivitas Eksplorasi Terpandu';
  const estMinutes = Math.max(25, Math.round((ctx.totalMinutes || 80) * 0.65));
  const stimBody = ctx.stimulus?.content?.trim()
    ? ctx.stimulus.content.trim()
    : `Kasus nyata di lingkungan sekolah/masyarakat terkait "${matLabel}": Peserta didik sering menjumpai informasi atau situasi yang tampak sederhana, namun memiliki keterkaitan konsep penting yang perlu diperiksa buktinya sebelum mengambil keputusan atau menghasilkan karya. ${ctx.lkpdTeacherBrief?.trim() ? `Catatan fokus guru: ${ctx.lkpdTeacherBrief.trim()}.` : 'Amati fakta utama pada sumber belajar, bedakan fakta dengan opini, lalu kaitkan dengan tujuan pembelajaran hari ini.'}`;

  return {
    activityFormat,
    approach: chosenApproach,
    estimatedMinutes: estMinutes,
    ...(ctx.lkpdTeacherBrief?.trim() ? { teacherGuidance: ctx.lkpdTeacherBrief.trim() } : {}),
    title: `LKPD — ${matLabel}`,
    subtitle: `${ctx.subject} · Kelas ${ctx.className || '-'} · Semester ${ctx.semester}`,
    objective: `Setelah menyelesaikan rangkaian kegiatan ${chosenApproach.toLowerCase()} ini, peserta didik mampu: ${tpSummary || matLabel}.`,
    studentInstructions: [
      'Tuliskan identitas individu/anggota kelompok beserta pembagian peran konkret (pencatat, pencari bukti, penyusun hasil).',
      `Baca stimulus dengan tenang selama 3 menit dan garis bawahi minimal 2 fakta atau masalah kunci terkait "${matLabel}".`,
      'Kerjakan tantangan secara berurutan dari Tahap 1 hingga Tahap 4; setiap jawaban wajib disertai alasan atau bukti dari sumber.',
      'Gunakan ruang jawaban/ruang karya yang disediakan agar hasil pemikiranmu mudah diperiksa dan diberi umpan balik.',
      'Lakukan pengecekan mandiri menggunakan Kriteria Keberhasilan sebelum menyerahkan lembar kerja.',
    ],
    toolsAndMaterials: [
      `Buku teks / sumber bacaan ${ctx.subject} terkait ${matLabel}`,
      'Alat tulis (pulpen, pensil, penggaris/penanda warna)',
      'Lembar LKPD cetak ini',
      'Catatan stimulus atau contoh nyata dari lingkungan sekolah',
    ],
    stimulusText: stimBody,
    activitySteps: [
      `Menyiapkan Fokus (${Math.max(5, Math.round(estMinutes * 0.12))} menit): Amati stimulus dan rumuskan 1 pertanyaan penting yang ingin dibuktikan tentang "${matLabel}".`,
      `Menggali & Menerapkan (${Math.max(10, Math.round(estMinutes * 0.28))} menit): Pilih informasi relevan dari stimulus/sumber, lalu terapkan konsep "${matLabel}" untuk menjawab tantangan Tahap 1–2.`,
      `Menganalisis & Mengevaluasi (${Math.max(10, Math.round(estMinutes * 0.35))} menit): Bandingkan dua alternatif sudut pandang/solusi pada Tahap 3 dengan alasan logis dan bukti terukur.`,
      `Menghasilkan & Merefleksi (${Math.max(5, Math.round(estMinutes * 0.25))} menit): Susun hasil akhir (${inferred.expectedProduct.toLowerCase()}), cocokkan dengan kriteria keberhasilan, lalu isi refleksi pribadi.`,
    ],
    tasks: [
      {
        number: 1,
        cognitiveLevel: 'Memahami Informasi / Fenomena',
        prompt: `Berdasarkan stimulus "${matLabel}", identifikasi 2 fakta kunci dan 1 persoalan utama yang perlu dijawab. Tuliskan dengan bahasamu sendiri!`,
        responseHint: 'Hindari menyalin penuh satu paragraf; rangkum poin inti secara jelas.',
        answerSpace: 'Sediakan 5–6 baris garis jawaban berbingkai.',
        successNote: 'Minimal memuat 2 fakta akurat dari stimulus dan 1 rumusan persoalan yang tepat.',
      },
      {
        number: 2,
        cognitiveLevel: 'Menerapkan Konsep',
        prompt: `Berikan 1 contoh nyata di lingkungan sekolah, rumah, atau masyarakat yang menggambarkan penerapan konsep "${matLabel}". Jelaskan cara kerjanya!`,
        responseHint: 'Sebutkan pelaku, situasi, dan bagaimana konsep terlihat dalam kejadian tersebut.',
        answerSpace: 'Sediakan kotak cerita singkat / 6 baris jawaban.',
        successNote: 'Contoh autentik, dekat dengan kehidupan siswa, dan tepat secara konsep.',
      },
      {
        number: 3,
        cognitiveLevel: 'Menganalisis & Mengevaluasi',
        prompt: `Bandingkan dua kemungkinan penjelasan atau solusi terhadap persoalan pada stimulus "${matLabel}". Mana yang menurut kelompokmu paling masuk akal? Sertakan minimal 2 alasan berbasis bukti.`,
        responseHint: 'Gunakan pola argumen: Klaim → Bukti → Alasan logis.',
        answerSpace: 'Gunakan tabel perbandingan atau 8 baris jawaban terstruktur.',
        successNote: 'Keputusan didukung minimal 2 bukti logis serta mempertimbangkan kelebihan/kekurangan.',
      },
      {
        number: 4,
        cognitiveLevel: 'Menghasilkan Solusi / Karya',
        prompt: primaryTp
          ? `Wujudkan capaian (${primaryTp.code}): ${primaryTp.description}. Susun hasil akhir yang ringkas, jelas, dan siap ditunjukkan atau dijelaskan.`
          : `Rancang simpulan atau solusi kreatif kelompokmu mengenai "${matLabel}" agar mudah dipahami pembaca/teman sekelas.`,
        responseHint: 'Periksa kembali kelengkapan unsur sesuai Kriteria Keberhasilan.',
        answerSpace: 'Gunakan Ruang Karya Kreatif seluas setengah halaman di bawah ini.',
        successNote: 'Karya/solusi menjawab persoalan utama, runtut, orisinal, dan sesuai TP.',
      },
    ],
    creativeWorkspacePrompt: `Rancang hasil akhir dengan format "${activityFormat}" di area ini (atau di kertas terpisah bila diperlukan). Cantumkan: (1) judul singkat yang menarik, (2) 3 poin inti hasil analisis "${matLabel}", (3) bukti/contoh pendukung, dan (4) simpulan atau ajakan tindakan.`,
    workspaceTable: {
      title: `Matriks Analisis Bukti & Alternatif — ${matLabel}`,
      columns: ['Aspek Analisis', 'Opsi / Fakta A', 'Opsi / Fakta B', 'Penilaian & Alasan'],
      rows: [
        { cells: ['Kesesuaian dengan konsep', '', '', ''] },
        { cells: ['Dampak / manfaat nyata', '', '', ''] },
        { cells: ['Bukti pendukung dari stimulus', '', '', ''] },
      ],
    },
    successCriteria: [
      `Seluruh jawaban mengacu langsung pada fakta/stimulus tentang "${matLabel}".`,
      'Setiap argumen menyertakan minimal 2 alasan logis atau bukti konkret.',
      `Hasil akhir menunjukkan penguasaan tujuan pembelajaran (${primaryTp?.code || 'TP'}) secara utuh.`,
      'Bahasa jelas, rapi, dan dapat dipahami oleh teman sebaya maupun guru.',
    ],
    scaffoldingHint: `Dukungan bertahap (Kelas ${ctx.className || 'ini'}): Bagi siswa yang membutuhkan bantuan, gunakan kalimat pemula "Berdasarkan stimulus, fakta penting yang saya temukan adalah..." dan pilih 2 dari 3 aspek matriks terlebih dahulu. Pengayaan bagi siswa yang selesai cepat: tambahkan 1 rekomendasi perbaikan beserta dampaknya di luar konteks sekolah.`,
    qualityChecklist: [
      'Kesesuaian TP: Setiap tugas mengarah langsung ke pencapaian TP terpilih.',
      'Relevansi materi: Contoh dan stimulus fokus membahas materi inti.',
      'Kedalaman berpikir: Tugas naik bertahap dari Memahami hingga Mengevaluasi/Berkarya.',
      'Kejelasan konteks: Menggunakan situasi nyata dekat dengan kehidupan siswa Indonesia.',
      `Variasi bermakna: Menggunakan pendekatan ${chosenApproach} (${activityFormat}).`,
      'Kejelasan instruksi: Petunjuk menyebutkan peran, langkah, dan output yang jelas.',
      `Ketercapaian waktu: Estimasi ${estMinutes} menit selaras dengan total alokasi ${ctx.totalMinutes || 80} menit.`,
      'Keterukuran penilaian: Dilengkapi kriteria keberhasilan dan catatan keberhasilan tiap tugas.',
    ],
    expectedProduct:
      ctx.existingAssessment?.summative?.expectedProduct ||
      inferred.expectedProduct ||
      `Hasil analisis lengkap dan karya/solusi akhir sesuai tuntutan TP materi ${matLabel}.`,
    studentReflection: [
      `Bukti atau konsep baru apa tentang "${matLabel}" yang paling mengubah cara pandangku hari ini?`,
      'Pada tahap mana aku sempat ragu, dan strategi apa yang membantuku menemukan jawaban?',
      'Jika ada kesempatan memperbaiki hasil kerja kelompokku, bagian spesifik apa yang akan kutingkatkan?',
    ],
  };
}

export function generateRubricLocally(ctx: RppModuleGenContext): RpmRubricModule {
  const anyPresentationTp = ctx.tps.some((t) => inferCompetencyFromTp(t.description).isPresentationRelevant);
  const tpCode = ctx.tps[0]?.code || 'TP 1';
  const matLabel = ctx.materialNames.join(', ') || ctx.element || 'materi pembelajaran';

  const lkpdCriteria: RpmRubricCriterion[] = [
    {
      id: createSafeId('rub'),
      aspect: 'Ketepatan Konsep & Pemahaman Materi',
      indicator: `Mengidentifikasi dan menjelaskan konsep inti ${matLabel} secara akurat.`,
      tpLink: tpCode,
      weightPercent: 30,
      level1: 'Konsep utama belum tepat atau masih mengandung banyak kekeliruan mendasar.',
      level2: 'Sebagian konsep utama sudah disebutkan tetapi penjelasan masih belum lengkap.',
      level3: 'Konsep utama dijelaskan secara tepat dan runtut dengan sedikit kekurangan kecil.',
      level4: 'Seluruh konsep utama diuraikan secara sangat tepat, mendalam, dan saling terhubung.',
    },
    {
      id: createSafeId('rub'),
      aspect: 'Kelengkapan Bukti & Kedalaman Analisis',
      indicator: 'Menyertakan contoh, data, atau alasan logis dari stimulus/sumber belajar.',
      tpLink: ctx.tps[1]?.code || tpCode,
      weightPercent: 30,
      level1: 'Tidak menyertakan bukti atau alasan pendukung yang relevan.',
      level2: 'Menyertakan 1 contoh/bukti sederhana namun belum dikaitkan secara jelas.',
      level3: 'Menyertakan minimal 2 bukti/alasan yang relevan dan cukup mendukung simpulan.',
      level4: 'Menyertakan bukti yang kuat, akurat, serta analisis kritis yang meyakinkan.',
    },
    {
      id: createSafeId('rub'),
      aspect: 'Kesesuaian Hasil/Produk dengan TP',
      indicator: 'Menghasilkan jawaban/karya sesuai tuntutan KKO pada tujuan pembelajaran.',
      tpLink: ctx.tps[ctx.tps.length - 1]?.code || tpCode,
      weightPercent: 25,
      level1: 'Hasil kerja belum memenuhi instruksi utama maupun struktur tugas.',
      level2: 'Hasil kerja memenuhi sebagian instruksi dasar tetapi belum tuntas.',
      level3: 'Hasil kerja lengkap, sesuai instruksi, dan memenuhi indikator utama TP.',
      level4: 'Hasil kerja sangat lengkap, orisinal, rapi, dan melampaui indikator dasar TP.',
    },
    {
      id: createSafeId('rub'),
      aspect: 'Sistematika & Refleksi Diri',
      indicator: 'Penyajian jawaban runtut, bahasa mudah dipahami, dan refleksi terisi jujur.',
      tpLink: tpCode,
      weightPercent: 15,
      level1: 'Jawaban tidak terstruktur dan bagian refleksi belum dikerjakan.',
      level2: 'Struktur cukup terbaca namun refleksi masih terlalu singkat/umum.',
      level3: 'Struktur runtut, bahasa jelas, dan refleksi menunjukkan kesadaran belajar.',
      level4: 'Struktur sangat sistematis, bahasa efektif, dan refleksi mendalam serta konkret.',
    },
  ];

  const presentationCriteria: RpmRubricCriterion[] = anyPresentationTp
    ? [
        {
          id: createSafeId('rub'),
          aspect: 'Kejelasan Penyampaian Lisan',
          indicator: 'Volume suara, artikulasi, dan tempo bicara terdengar jelas.',
          tpLink: tpCode,
          weightPercent: 40,
          level1: 'Suara kurang terdengar dan penyampaian terputus-putus.',
          level2: 'Cukup terdengar tetapi artikulasi/tempo belum konsisten.',
          level3: 'Suara jelas, artikulasi baik, dan mudah diikuti audiens.',
          level4: 'Sangat jelas, ekspresif, percaya diri, dan memikat perhatian audiens.',
        },
        {
          id: createSafeId('rub'),
          aspect: 'Penguasaan Isi & Argumentasi',
          indicator: 'Mampu menjelaskan isi dan menanggapi pertanyaan dengan alasan tepat.',
          tpLink: tpCode,
          weightPercent: 40,
          level1: 'Hanya membaca catatan tanpa memahami isi saat ditanya.',
          level2: 'Menjelaskan isi sebagian namun masih ragu menanggapi pertanyaan.',
          level3: 'Menguasai isi utama dan menjawab pertanyaan secara relevan.',
          level4: 'Menguasai materi mendalam dan memberi argumentasi logis serta santun.',
        },
        {
          id: createSafeId('rub'),
          aspect: 'Sikap Komunikasi & Kolaborasi',
          indicator: 'Kontak mata, bahasa santun, dan pembagian peran yang adil.',
          tpLink: tpCode,
          weightPercent: 20,
          level1: 'Kurang menghargai audiens atau peran kelompok tidak seimbang.',
          level2: 'Cukup santun tetapi kerja sama saat penyajian belum merata.',
          level3: 'Bahasa santun, kontak mata baik, dan pembagian peran cukup adil.',
          level4: 'Sangat santun, interaktif, dan kolaborasi kelompok sangat kompak.',
        },
      ]
    : [];

  return {
    scoreFormulaNote:
      'Nilai akhir = (Skor perolehan / Skor maksimal) × 100. Untuk penilaian berbobot, setiap kriteria dihitung: (Level / 4) × Bobot%. Total bobot harus sama dengan 100%.',
    lkpdRubricTitle: `Rubrik Penilaian LKPD & Tugas Utama — ${matLabel}`,
    lkpdCriteria,
    includePresentationRubric: anyPresentationTp,
    presentationRationale: anyPresentationTp
      ? 'Rubrik presentasi ditambahkan karena salah satu TP secara eksplisit menuntut keterampilan berbicara/penyajian lisan.'
      : 'Rubrik presentasi tidak wajib ditampilkan karena TP utama tidak menuntut unjuk kerja presentasi lisan. Guru dapat mengaktifkannya manual bila diperlukan.',
    presentationCriteria,
    teacherScoringNotes:
      'Gunakan umpan balik kualitatif singkat di samping skor angka agar peserta didik memahami langkah perbaikan yang konkret.',
  };
}

export function generateAlignmentLocally(ctx: RppModuleGenContext): RpmAlignmentReport {
  const checks: RpmAlignmentItem[] = [];
  const tpCount = ctx.tps.length;
  const designOk = Boolean(ctx.existingDesign?.selectedModel);
  const expSteps = ctx.existingExperience
    ? [
        ...ctx.existingExperience.memahami.steps,
        ...ctx.existingExperience.mengaplikasi.steps,
        ...ctx.existingExperience.merefleksi.steps,
      ]
    : [];
  const totalStepMins = expSteps.reduce((acc, s) => acc + (Number(s.durationMinutes) || 0), 0);
  const timeOk = ctx.totalMinutes > 0 && totalStepMins === ctx.totalMinutes;
  const hasLkpd = Boolean(ctx.existingLkpd?.tasks?.length);
  const hasAssess = Boolean(ctx.existingAssessment?.summative?.instrumentTitle);
  const hasRubric = Boolean(ctx.existingRubric?.lkpdCriteria?.length);
  const weightSum = (ctx.existingRubric?.lkpdCriteria || []).reduce(
    (acc, c) => acc + (Number(c.weightPercent) || 0),
    0,
  );
  const weightOk = hasRubric && Math.abs(weightSum - 100) < 0.01;

  checks.push({
    dimension: 'TP → Desain & Model Pembelajaran',
    sourceRef: `${tpCount} TP terpilih`,
    targetRef: ctx.existingDesign?.selectedModel || 'Belum dipilih',
    status:
      !designOk || tpCount === 0
        ? 'Belum terukur'
        : ctx.existingDesign?.modelFitStatus === 'perlu_penyesuaian'
          ? 'Perlu perbaikan'
          : 'Sesuai',
    finding:
      !designOk || tpCount === 0
        ? 'TP atau model pembelajaran belum lengkap.'
        : ctx.existingDesign?.modelFitStatus === 'perlu_penyesuaian'
          ? `Model ${ctx.existingDesign.selectedModel} mungkin kurang optimal dibanding ${ctx.existingDesign.suggestedAlternativeModel}.`
          : `Model ${ctx.existingDesign?.selectedModel} selaras dengan karakteristik TP.`,
    recommendation:
      !designOk || tpCount === 0
        ? 'Pilih minimal 1 TP dan tentukan Praktik Pedagogis.'
        : ctx.existingDesign?.modelFitStatus === 'perlu_penyesuaian'
          ? 'Tinjau saran model alternatif atau pastikan seluruh KKO TP terakomodasi dalam aktivitas inti.'
          : 'Pertahankan keterkaitan antara sintaks model dan kata kerja operasional TP.',
  });

  checks.push({
    dimension: 'Alokasi Waktu → Langkah Pembelajaran',
    sourceRef: `${ctx.totalMinutes} menit (${ctx.jpCount} JP × ${ctx.minutesPerJp} mnt)`,
    targetRef: `${totalStepMins} menit terjadwal`,
    status: expSteps.length === 0 ? 'Belum terukur' : timeOk ? 'Sesuai' : 'Perlu perbaikan',
    finding:
      expSteps.length === 0
        ? 'Belum ada langkah pembelajaran pada modul Pengalaman Belajar.'
        : timeOk
          ? 'Total durasi aktivitas tepat sama dengan alokasi waktu yang ditetapkan.'
          : `Selisih waktu ${totalStepMins - ctx.totalMinutes > 0 ? '+' : ''}${totalStepMins - ctx.totalMinutes} menit.`,
    recommendation:
      expSteps.length === 0
        ? 'Generate atau susun langkah Memahami, Mengaplikasi, dan Merefleksi.'
        : timeOk
          ? 'Pembagian waktu siap dilaksanakan di kelas.'
          : 'Gunakan tombol "Sesuaikan Waktu Otomatis" agar jumlah menit tepat seimbang.',
  });

  checks.push({
    dimension: 'TP & ATP → LKPD',
    sourceRef: ctx.atpSteps.length > 0 ? `${tpCount} TP · ${ctx.atpSteps.length} ATP terpilih` : `${tpCount} TP terpilih`,
    targetRef: hasLkpd ? `${ctx.existingLkpd!.tasks.length} tugas LKPD` : 'LKPD belum dibuat',
    status: hasLkpd ? 'Sesuai' : 'Belum terukur',
    finding: hasLkpd
      ? 'LKPD sudah memuat tujuan, stimulus, langkah aktivitas, dan tugas yang merujuk pada TP dan ATP terpilih.'
      : 'Modul LKPD belum tersedia untuk diverifikasi terhadap TP dan ATP.',
    recommendation: hasLkpd
      ? 'Pastikan setiap TP dan ATP terpilih memiliki minimal satu aktivitas/tugas spesifik di LKPD.'
      : 'Generate modul LKPD pada tahap 6.',
  });

  checks.push({
    dimension: 'TP & ATP → Indikator Asesmen',
    sourceRef: ctx.atpSteps.length > 0 ? `${tpCount} TP · ${ctx.atpSteps.length} ATP terpilih` : `${tpCount} TP terpilih`,
    targetRef: hasAssess ? ctx.existingAssessment!.summative.alignedType : 'Asesmen belum dibuat',
    status: hasAssess ? 'Sesuai' : 'Belum terukur',
    finding: hasAssess
      ? `Asesmen sumatif (${ctx.existingAssessment!.summative.alignedType}) beserta diagnostik dan formatif telah disusun.`
      : 'Modul Asesmen belum disusun sehingga indikator belum terukur.',
    recommendation: hasAssess
      ? 'Verifikasi bahwa bentuk tagihan sumatif sesuai kompetensi utama setiap TP dan alur ATP terpilih.'
      : 'Generate modul Asesmen pada tahap 5.',
  });

  checks.push({
    dimension: 'Asesmen & LKPD → Rubrik Penilaian',
    sourceRef: hasLkpd ? ctx.existingLkpd!.title : 'LKPD',
    targetRef: hasRubric ? `${ctx.existingRubric!.lkpdCriteria.length} kriteria (bobot ${weightSum}%)` : 'Rubrik belum dibuat',
    status: !hasRubric ? 'Belum terukur' : weightOk ? 'Sesuai' : 'Perlu perbaikan',
    finding: !hasRubric
      ? 'Rubrik penilaian skala 1–4 belum dibuat.'
      : weightOk
        ? 'Rubrik skala 1–4 lengkap dengan total bobot tepat 100%.'
        : `Total bobot kriteria saat ini ${weightSum}%, belum tepat 100%.`,
    recommendation: !hasRubric
      ? 'Generate modul Rubrik pada tahap 7.'
      : weightOk
        ? 'Rubrik siap digunakan untuk penilaian transparan.'
        : 'Sesuaikan persentase bobot kriteria hingga tepat 100%.',
  });

  const sesuaiCount = checks.filter((c) => c.status === 'Sesuai').length;
  const unmeasuredCount = checks.filter((c) => c.status === 'Belum terukur').length;
  const scorePercent = Math.round((sesuaiCount / checks.length) * 100);
  const overallStatus: RpmAlignmentReport['overallStatus'] =
    unmeasuredCount > 0
      ? 'Belum terukur'
      : sesuaiCount === checks.length
        ? 'Sesuai'
        : 'Perlu perbaikan';

  return {
    overallStatus,
    overallScorePercent: scorePercent,
    summary:
      overallStatus === 'Sesuai'
        ? 'Seluruh komponen utama RPP/RPM saling selaras, terukur, dan memiliki alokasi waktu yang tepat.'
        : `Ditemukan ${checks.length - sesuaiCount} area yang perlu dilengkapi atau disesuaikan sebelum dokumen difinalisasi.`,
    checks,
    checkedAt: new Date().toISOString(),
    engine: 'local',
  };
}
