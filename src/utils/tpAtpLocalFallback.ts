/**
 * Free, zero-server local fallback for static hosting (e.g. GitHub Pages without a Node.js backend).
 * Processes the teacher's real Element, CP, Material, and TP entries directly in the browser.
 * Always clearly labeled as "Mode Lokal (Gratis)" so it is never confused with Gemini AI.
 */

export interface LocalTpEvaluation {
  tpId: string;
  isMatch: boolean;
  reason: string;
}

export interface LocalTpFilterResult {
  summary: string;
  matchedIds: string[];
  evaluations: LocalTpEvaluation[];
}

export interface LocalTpInput {
  id: string;
  code: string;
  description: string;
  indicators?: string;
}

const STOP_WORDS = new Set([
  'yang', 'dan', 'atau', 'dengan', 'untuk', 'pada', 'dari', 'dalam', 'ke', 'di',
  'adalah', 'peserta', 'didik', 'mampu', 'dapat', 'secara', 'tentang', 'berdasarkan',
  'melalui', 'serta', 'sebagai', 'tersebut', 'ini', 'itu', 'lebih', 'akan', 'juga',
  'siswa', 'teks', 'bahasa', 'secara', 'tepat', 'baik', 'benar', 'sesuai', 'harus',
  'agar', 'karena', 'sehingga', 'antara', 'lain', 'berbagai', 'suatu', 'secara',
  'jenis', 'unsur', 'bentuk', 'seperti', 'maupun', 'sering', 'selain', 'dengan',
]);

type BiElementKey = 'menyimak' | 'membaca' | 'berbicara' | 'menulis';

const BI_ELEMENT_RULES: Record<
  BiElementKey,
  {
    label: string;
    elementTriggers: string[];
    strongPatterns: RegExp[];
    mediumPatterns: RegExp[];
  }
> = {
  menyimak: {
    label: 'Menyimak',
    elementTriggers: ['menyimak', 'simak', 'aural', 'mendengar'],
    strongPatterns: [
      /\bmenyimak\b/i,
      /\bdisimak\b/i,
      /\bsimakan\b/i,
      /\bdidengar(?:kan)?\b/i,
      /\bmendengar(?:kan)?\b/i,
      /\bdibacakan\b/i,
      /\bteks\s+aural\b/i,
      /\bpodcast\b/i,
      /\brekaman\s+(?:suara|audio|lisan)\b/i,
      /\btuturan\b/i,
    ],
    mediumPatterns: [
      /\bpesan\s+lisan\b/i,
      /\barahan\s+lisan\b/i,
      /\bwawancara\b/i,
      /\binformasi\s+lisan\b/i,
    ],
  },
  membaca: {
    label: 'Membaca dan Memirsa',
    elementTriggers: ['membaca', 'memirsa', 'baca', 'pirsa'],
    strongPatterns: [
      /\bmembaca\b/i,
      /\bdibaca\b/i,
      /\bmemirsa\b/i,
      /\bdipirsa\b/i,
      /\binfografik\b/i,
      /\bmultimodal\b/i,
      /\bvisual\b/i,
      /\btersurat\b/i,
      /\btersirat\b/i,
    ],
    mediumPatterns: [
      /\bmenelaah\b/i,
      /\bstruktur\s+dan\s+(?:ciri\s+)?kebahasaan\b/i,
      /\bfakta\s+dan\s+opini\b/i,
      /\bkaidah\s+kebahasaan\b/i,
      /\bvideo\b/i,
      /\bgambar\b/i,
      /\bposter\b/i,
      /\bdiagram\b/i,
      /\bgrafik\b/i,
    ],
  },
  berbicara: {
    label: 'Berbicara dan Mempresentasikan',
    elementTriggers: ['berbicara', 'mempresentasikan', 'presentasi', 'bicara', 'lisan'],
    strongPatterns: [
      /\bberbicara\b/i,
      /\bmempresentasikan\b/i,
      /\bpresentasi\b/i,
      /\bmemaparkan\s+(?:secara\s+)?lisan\b/i,
      /\bmenyampaikan\s+(?:secara\s+)?lisan\b/i,
      /\bberdiskusi\b/i,
      /\bberargumentasi\b/i,
      /\bberdialog\b/i,
      /\bbermain\s+peran\b/i,
      /\bmenceritakan\s+kembali\b/i,
      /\bdi\s+depan\s+kelas\b/i,
      /\bpidato\b/i,
      /\bberdebat\b/i,
    ],
    mediumPatterns: [
      /\bsecara\s+lisan\b/i,
      /\blisan\b/i,
      /\bmenanggapi\b/i,
      /\baudiens\b/i,
      /\bintonasi\b/i,
      /\bpelafalan\b/i,
    ],
  },
  menulis: {
    label: 'Menulis',
    elementTriggers: ['menulis', 'tulis', 'mengarang', 'menyunting'],
    strongPatterns: [
      /\bmenulis\b/i,
      /\bditulis\b/i,
      /\bmenyunting\b/i,
      /\bmerevisi\b/i,
      /\bmenuangkan\s+(?:gagasan|ide|pikiran)\s+(?:ke\s+dalam|dalam\s+bentuk)\s+tulisan\b/i,
      /\bmenghasilkan\s+(?:teks|karya\s+tulis|tulisan|artikel|cerita|puisi|surat|laporan)\b/i,
      /\bmembuat\s+(?:teks|tulisan|artikel|paragraf|ringkasan|karangan|laporan|cerpen|puisi)\b/i,
      /\bmenyusun\s+(?:teks|tulisan|artikel|paragraf|kerangka|draf|laporan|ringkasan|esai|surat)\b/i,
      /\bmengembangkan\s+(?:paragraf|kerangka|tulisan|teks)\b/i,
    ],
    mediumPatterns: [
      /\bmerancang\s+(?:tulisan|kerangka|draf|teks)\b/i,
      /\btulisan\b/i,
      /\btulis\b/i,
      /\bejaan\b/i,
      /\btanda\s+baca\b/i,
      /\bpuebi\b/i,
      /\beyd\b/i,
      /\bparagraf\b/i,
    ],
  },
};

function detectBiElementKey(elementText: string): BiElementKey | null {
  const norm = (elementText || '').toLowerCase();
  if (!norm.trim()) return null;
  for (const key of ['menyimak', 'membaca', 'berbicara', 'menulis'] as BiElementKey[]) {
    if (BI_ELEMENT_RULES[key].elementTriggers.some((w) => norm.includes(w))) {
      return key;
    }
  }
  return null;
}

function tokenize(text: string): Set<string> {
  const words = (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
  return new Set(words);
}

/**
 * Deterministically filters TPs from a material against the row's Element & CP.
 * Handles Bahasa Indonesia's 4 core elements with high precision and uses semantic
 * token overlap for all other subjects.
 */
export function filterMatrixTpsLocally(params: {
  element: string;
  cpText: string;
  tps: LocalTpInput[];
}): LocalTpFilterResult {
  const { element, cpText, tps } = params;
  const targetBi = detectBiElementKey(element);

  if (targetBi) {
    const evaluations: LocalTpEvaluation[] = tps.map((tp) => {
      const text = `${tp.description} ${tp.indicators || ''}`;
      const scores: Record<BiElementKey, number> = {
        menyimak: 0,
        membaca: 0,
        berbicara: 0,
        menulis: 0,
      };
      (Object.keys(BI_ELEMENT_RULES) as BiElementKey[]).forEach((key) => {
        const rule = BI_ELEMENT_RULES[key];
        rule.strongPatterns.forEach((re) => {
          if (re.test(text)) scores[key] += 3;
        });
        rule.mediumPatterns.forEach((re) => {
          if (re.test(text)) scores[key] += 1;
        });
      });

      const targetScore = scores[targetBi];
      const bestOther = (Object.keys(BI_ELEMENT_RULES) as BiElementKey[])
        .filter((k) => k !== targetBi)
        .sort((a, b) => scores[b] - scores[a])[0];
      const bestOtherScore = scores[bestOther];

      // Determine the dominant verb action right after "mampu/dapat"
      const leadAction = (
        text
          .toLowerCase()
          .replace(/^.*?\b(?:mampu|dapat)\s+/, '')
          .slice(0, 48)
      );
      const leadIsTarget = BI_ELEMENT_RULES[targetBi].strongPatterns.some((re) => re.test(leadAction));
      const leadIsOther = (Object.keys(BI_ELEMENT_RULES) as BiElementKey[])
        .filter((k) => k !== targetBi)
        .find((k) => BI_ELEMENT_RULES[k].strongPatterns.some((re) => re.test(leadAction)));

      if (leadIsTarget && !leadIsOther) {
        return {
          tpId: tp.id,
          isMatch: true,
          reason: `Mode lokal: aktivitas utama sesuai elemen ${BI_ELEMENT_RULES[targetBi].label}.`,
        };
      }
      if (targetScore >= 3 && targetScore >= bestOtherScore) {
        return {
          tpId: tp.id,
          isMatch: true,
          reason: `Mode lokal: mengandung aktivitas dominan elemen ${BI_ELEMENT_RULES[targetBi].label}.`,
        };
      }
      if (targetScore > 0 && bestOtherScore === 0) {
        return {
          tpId: tp.id,
          isMatch: true,
          reason: `Mode lokal: relevan dengan fokus elemen ${BI_ELEMENT_RULES[targetBi].label}.`,
        };
      }
      if (bestOtherScore > targetScore) {
        return {
          tpId: tp.id,
          isMatch: false,
          reason: `Mode lokal: lebih dominan ke elemen ${BI_ELEMENT_RULES[bestOther].label}.`,
        };
      }
      if (leadIsOther) {
        return {
          tpId: tp.id,
          isMatch: false,
          reason: `Mode lokal: aktivitas utama mengarah ke elemen ${BI_ELEMENT_RULES[leadIsOther].label}.`,
        };
      }
      return {
        tpId: tp.id,
        isMatch: false,
        reason: `Mode lokal: tidak terdeteksi indikator jelas untuk elemen ${BI_ELEMENT_RULES[targetBi].label} (cek manual bila perlu).`,
      };
    });

    const matchedIds = evaluations.filter((e) => e.isMatch).map((e) => e.tpId);
    return {
      summary: `Mode lokal: ${matchedIds.length} dari ${tps.length} TP cocok dengan elemen "${element}".`,
      matchedIds,
      evaluations,
    };
  }

  // Generic dynamic matching for non-BI subjects using token overlap against element + CP
  const refTokens = tokenize(`${element} ${cpText}`);
  const elemTokens = tokenize(element);
  const scored = tps.map((tp) => {
    const tpTokens = tokenize(`${tp.description} ${tp.indicators || ''}`);
    let hits = 0;
    let elemHits = 0;
    tpTokens.forEach((tok) => {
      if (refTokens.has(tok)) hits += 1;
      if (elemTokens.has(tok)) elemHits += 1;
    });
    return { tp, hits, elemHits, total: hits + elemHits * 2 };
  });

  const hasAnyHit = scored.some((s) => s.total > 0);
  const evaluations: LocalTpEvaluation[] = scored.map(({ tp, hits, elemHits, total }) => {
    const isMatch = hasAnyHit ? total > 0 && (elemHits > 0 || hits >= 2 || scored.every((s) => s.hits < 2)) : true;
    return {
      tpId: tp.id,
      isMatch,
      reason: isMatch
        ? hasAnyHit
          ? 'Mode lokal: memiliki kesamaan konsep utama dengan Elemen/CP.'
          : 'Mode lokal: ditampilkan sementara (silakan cek ulang manual).'
        : 'Mode lokal: tidak terdeteksi keterkaitan kata kunci kuat dengan Elemen/CP.',
    };
  });

  const matchedIds = evaluations.filter((e) => e.isMatch).map((e) => e.tpId);
  return {
    summary: `Mode lokal: ${matchedIds.length} dari ${tps.length} TP cocok dengan elemen "${element || 'target'}".`,
    matchedIds,
    evaluations,
  };
}

function cleanMaterialLabel(names: string[]): string {
  const clean = names.map((n) => n.trim()).filter(Boolean);
  if (clean.length === 0) return 'materi yang dipelajari';
  if (clean.length === 1) return clean[0].toLowerCase();
  if (clean.length === 2) return `${clean[0].toLowerCase()} dan ${clean[1].toLowerCase()}`;
  return `${clean.slice(0, -1).map((n) => n.toLowerCase()).join(', ')}, dan ${clean[clean.length - 1].toLowerCase()}`;
}

function ensurePeriod(sentence: string): string {
  const s = sentence.trim().replace(/[.,;:]+$/, '');
  return s ? `${s}.` : '';
}

function capitalize(text: string): string {
  if (!text) return '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Generates concise, natural, process-oriented numbered ATP steps locally
 * without copying raw "Peserta didik mampu..." TP phrasing.
 */
export function generateMatrixAtpLocally(params: {
  element: string;
  cpText: string;
  materialNames: string[];
  tps: Array<{ code?: string; description: string }>;
}): string[] {
  const mat = cleanMaterialLabel(params.materialNames);
  const biKey = detectBiElementKey(params.element);

  if (biKey === 'menyimak') {
    return [
      `Menjelaskan konsep dasar, tujuan, struktur, dan ciri kebahasaan ${mat}.`,
      `Mengidentifikasi topik, informasi penting, dan gagasan utama dari ${mat} yang didengar.`,
      `Menganalisis pandangan, arahan, serta argumen pendukung dalam ${mat} berbentuk teks aural.`,
      `Menyimpulkan pesan dan makna tersirat berdasarkan keseluruhan simakan ${mat}.`,
    ];
  }

  if (biKey === 'membaca') {
    return [
      `Menjelaskan pengertian, tujuan, dan karakteristik umum ${mat}.`,
      `Mengidentifikasi informasi tersurat dan tersirat dari ${mat} yang dibaca atau dipirsa.`,
      `Menganalisis struktur, penggunaan bahasa, serta keterkaitan antarbagian dalam ${mat}.`,
      `Mengevaluasi dan menyimpulkan gagasan utama serta pesan penting dari ${mat}.`,
    ];
  }

  if (biKey === 'berbicara') {
    return [
      `Menyiapkan poin gagasan, fakta, dan argumen pendukung berdasarkan ${mat}.`,
      `Menyusun alur penyampaian lisan yang runtut, santun, dan sesuai audiens.`,
      `Menyampaikan hasil telaah atau pendapat terkait ${mat} dengan intonasi dan artikulasi jelas.`,
      `Menanggapi pertanyaan dan masukan secara logis serta merefleksikan penampilan presentasi.`,
    ];
  }

  if (biKey === 'menulis') {
    return [
      `Mengidentifikasi karakteristik, struktur, dan kaidah kebahasaan ${mat} sebagai acuan menulis.`,
      `Merancang kerangka dan mengumpulkan bahan atau data pendukung sesuai topik ${mat}.`,
      `Menyusun draf ${mat} secara padu, logis, dan sesuai struktur serta ejaan yang baku.`,
      `Menyunting, merevisi, dan memfinalisasi karya ${mat} agar siap dipublikasikan.`,
    ];
  }

  // Generic process-oriented sequence for any other subject / custom element
  const steps: string[] = [
    `Menjelaskan konsep dasar dan ruang lingkup ${mat} sesuai konteks pembelajaran.`,
    `Mengidentifikasi ciri, unsur utama, atau informasi penting yang berkaitan dengan ${mat}.`,
  ];

  // Derive 1-2 middle operational steps from active TPs without copying "Peserta didik mampu..."
  const seenVerbs = new Set<string>(['menjelaskan', 'mengidentifikasi']);
  params.tps.slice(0, 3).forEach((tp) => {
    const stripped = tp.description
      .replace(/^peserta\s+didik\s+(?:mampu|dapat)\s+/i, '')
      .replace(/^(?:siswa|murid)\s+(?:mampu|dapat)\s+/i, '')
      .replace(/^(?:mampu|dapat)\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (stripped.length < 10) return;
    const firstWord = stripped.split(/\s+/)[0].toLowerCase().replace(/[^a-z]/g, '');
    if (!firstWord || seenVerbs.has(firstWord)) return;
    seenVerbs.add(firstWord);
    const concise = stripped.length > 110 ? `${stripped.slice(0, 107).replace(/\s+\S*$/, '')}` : stripped;
    steps.push(ensurePeriod(capitalize(concise)));
  });

  if (steps.length < 3) {
    steps.push(`Menganalisis penerapan konsep ${mat} untuk memecahkan persoalan sederhana secara runtut.`);
  }
  steps.push(
    params.element.trim()
      ? `Menyimpulkan dan mengomunikasikan hasil pemahaman ${mat} sesuai elemen ${params.element.trim().toLowerCase()}.`
      : `Menyimpulkan dan mengomunikasikan hasil pemahaman ${mat} secara jelas dan tepat.`,
  );

  return steps.slice(0, 5);
}
