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

function estimateBloomLevel(text: string): number {
  const norm = (text || '').toLowerCase();
  if (/\b(merancang|menciptakan|memproduksi|mengembangkan|menulis|menyusun|menyunting|merevisi|membuat|mempresentasikan|berdebat|berpidato)\b/.test(norm)) {
    return 6;
  }
  if (/\b(mengevaluasi|menilai|mengkritisi|menyimpulkan|merefleksikan|memvalidasi|menanggapi|mempertahankan)\b/.test(norm)) {
    return 5;
  }
  if (/\b(menganalisis|nganalisis|menelaah|membandingkan|menguraikan|menyelidiki|menghubungkan|membedah|membuktikan|menyintesis)\b/.test(norm)) {
    return 4;
  }
  if (/\b(menerapkan|menggunakan|mengelompokkan|mengklasifikasikan|mendemonstrasikan|mempraktikkan|menentukan|memecahkan|menghitung|memilah)\b/.test(norm)) {
    return 3;
  }
  if (/\b(menjelaskan|memahami|mengidentifikasi|menemukan|membedakan|menafsirkan|meringkas|merangkum|menceritakan)\b/.test(norm)) {
    return 2;
  }
  return 1;
}

function normalizeTpCore(raw: string): string {
  return (raw || '')
    .replace(/^peserta\s+didik\s+(?:diharapkan\s+)?(?:mampu|dapat)\s+/i, '')
    .replace(/^(?:siswa|murid)\s+(?:diharapkan\s+)?(?:mampu|dapat)\s+/i, '')
    .replace(/^(?:mampu|dapat)\s+/i, '')
    .replace(/\bnganalisis\b/gi, 'menganalisis')
    .replace(/\s+/g, ' ')
    .replace(/[.,;:]+$/, '')
    .trim();
}

function extractIndicatorHint(indicators?: string): string {
  if (!indicators) return '';
  const cleaned = indicators
    .split(/[\n;•]+/)
    .map((line) => line.replace(/^\d+[.)]\s*|^[-*]\s*/, '').trim())
    .filter((line) => line.length >= 6 && line.length <= 90);
  if (cleaned.length === 0) return '';
  return cleaned.slice(0, 2).join(' serta ').toLowerCase();
}

function buildDepthStepFromTp(
  tp: { code?: string; description: string; indicators?: string },
  element: string,
  bloom: number,
  mat: string,
): string {
  const core = normalizeTpCore(tp.description).replace(/\s+(?:dengan|secara)\s+tepat$/i, '');
  if (core.length < 8) return '';
  const indicatorHint = extractIndicatorHint(tp.indicators);
  const elLower = element.trim().toLowerCase();

  let suffix = '';
  if (indicatorHint && !core.toLowerCase().includes(indicatorHint.slice(0, 14))) {
    suffix = ` dengan berfokus pada ${indicatorHint}`;
  } else if (bloom <= 2) {
    suffix = ` sebagai fondasi awal memahami ${mat}`;
  } else if (bloom === 3) {
    suffix = ` secara runtut sesuai konteks ${mat}`;
  } else if (bloom === 4) {
    suffix = ' secara cermat beserta alasan atau bukti pendukungnya';
  } else if (bloom === 5) {
    suffix = ' secara logis berdasarkan bukti dan pemahaman utuh';
  } else if (elLower.includes('menulis')) {
    suffix = ' sesuai struktur, kaidah kebahasaan, dan kerapian penyajian';
  } else if (elLower.includes('bicara') || elLower.includes('presentasi')) {
    suffix = ' secara runtut, santun, dan terbuka terhadap tanggapan audiens';
  } else {
    suffix = ' secara utuh, terstruktur, dan bertanggung jawab';
  }

  // Keep sentence rich yet crisp without sounding repetitive
  const combined = core.length > 135 ? core : `${core}${suffix}`;
  return ensurePeriod(capitalize(combined));
}

function buildFoundationStep(biKey: BiElementKey | null, mat: string, element: string): string {
  if (biKey === 'menyimak') {
    return ensurePeriod(
      `Mengenal dan menjelaskan konsep dasar, tujuan komunikatif, struktur umum, serta ciri kebahasaan ${mat} sebagai bekal menyimak teks aural`,
    );
  }
  if (biKey === 'membaca') {
    return ensurePeriod(
      `Mengenal dan menjelaskan pengertian, fungsi, struktur umum, serta karakteristik ${mat} sebelum menelaah isi bacaan atau tayangan`,
    );
  }
  if (biKey === 'berbicara') {
    return ensurePeriod(
      `Mengidentifikasi tujuan komunikasi, pokok gagasan, dan etika berbicara yang tepat untuk membahas ${mat} di depan audiens`,
    );
  }
  if (biKey === 'menulis') {
    return ensurePeriod(
      `Mengenal karakteristik, tujuan, struktur, dan kaidah kebahasaan ${mat} sebagai acuan awal sebelum merancang tulisan`,
    );
  }
  return ensurePeriod(
    element.trim()
      ? `Mengenal dan menjelaskan konsep dasar, ruang lingkup, serta tujuan pembelajaran ${mat} pada elemen ${element.trim().toLowerCase()}`
      : `Mengenal dan menjelaskan konsep dasar serta ruang lingkup utama ${mat} sebagai fondasi pembelajaran`,
  );
}

function buildBridgeStep(biKey: BiElementKey | null, mat: string): string {
  if (biKey === 'menyimak') {
    return ensurePeriod(
      `Mengidentifikasi isu utama, fakta penting, dan gagasan pokok yang disampaikan pembicara dalam ${mat} yang didengar`,
    );
  }
  if (biKey === 'membaca') {
    return ensurePeriod(
      `Mengidentifikasi informasi tersurat dan fakta penting dalam ${mat} untuk memetakan isi pokok sebelum masuk ke analisis mendalam`,
    );
  }
  if (biKey === 'berbicara') {
    return ensurePeriod(
      `Mengelompokkan poin gagasan, fakta pendukung, dan alur penyampaian lisan yang runtut terkait ${mat}`,
    );
  }
  if (biKey === 'menulis') {
    return ensurePeriod(
      `Merancang kerangka tulisan serta mengumpulkan data atau informasi pendukung yang relevan untuk mengembangkan ${mat}`,
    );
  }
  return ensurePeriod(
    `Mengidentifikasi unsur penting dan mengelompokkan konsep-konsep utama dalam ${mat} sebagai jembatan menuju analisis`,
  );
}

function buildClosingStep(biKey: BiElementKey | null, mat: string, element: string): string {
  if (biKey === 'menyimak') {
    return ensurePeriod(
      `Mengevaluasi keberimbangan informasi dan menyimpulkan pesan atau makna tersirat dari keseluruhan simakan ${mat}`,
    );
  }
  if (biKey === 'membaca') {
    return ensurePeriod(
      `Mengevaluasi ketepatan informasi serta menyimpulkan gagasan utama dan pesan penting dari ${mat} secara menyeluruh`,
    );
  }
  if (biKey === 'berbicara') {
    return ensurePeriod(
      `Menanggapi pertanyaan dan masukan secara argumentatif lalu merefleksikan kejelasan penyampaian ${mat} secara lisan`,
    );
  }
  if (biKey === 'menulis') {
    return ensurePeriod(
      `Menyunting, merevisi, dan memfinalisasi karya ${mat} dari segi isi, struktur, dan ejaan agar siap dipublikasikan`,
    );
  }
  return ensurePeriod(
    element.trim()
      ? `Mengevaluasi dan menyimpulkan hasil pemahaman ${mat} secara utuh sesuai tuntutan elemen ${element.trim().toLowerCase()}`
      : `Mengevaluasi dan menyimpulkan hasil pemahaman ${mat} secara utuh dan sistematis`,
  );
}

/**
 * Generates deeper, TP-grounded, process-oriented numbered ATP steps locally,
 * logically ordered from EASY to DIFFICULT (Bloom C1-C2 -> C3-C4 -> C5-C6).
 */
export function generateMatrixAtpLocally(params: {
  element: string;
  cpText: string;
  materialNames: string[];
  tps: Array<{ code?: string; description: string; indicators?: string }>;
}): string[] {
  const mat = cleanMaterialLabel(params.materialNames);
  const biKey = detectBiElementKey(params.element);

  const enrichedTps = params.tps
    .filter((tp) => tp.description && tp.description.trim().length > 0)
    .map((tp, originalIndex) => {
      const descBloom = estimateBloomLevel(tp.description);
      const bloom = descBloom > 1 ? descBloom : estimateBloomLevel(tp.indicators || '');
      return { tp, originalIndex, bloom };
    })
    .sort((a, b) => a.bloom - b.bloom || a.originalIndex - b.originalIndex);

  if (enrichedTps.length === 0) {
    return [
      buildFoundationStep(biKey, mat, params.element),
      buildBridgeStep(biKey, mat),
      ensurePeriod(`Menganalisis keterkaitan antarunsur serta penerapan konsep ${mat} dalam konteks nyata`),
      buildClosingStep(biKey, mat, params.element),
    ];
  }

  const steps: string[] = [];
  const usedSignatures = new Set<string>();
  const pushUnique = (sentence: string) => {
    const clean = sentence.trim();
    if (!clean) return;
    const sig = clean.toLowerCase().slice(0, 42);
    if (usedSignatures.has(sig)) return;
    usedSignatures.add(sig);
    steps.push(clean);
  };

  // 1. Add foundation (C1-C2 · Mudah) only when TPs start above basic comprehension
  const minBloom = enrichedTps[0].bloom;
  const maxBloom = enrichedTps[enrichedTps.length - 1].bloom;
  if (minBloom >= 3) {
    pushUnique(buildFoundationStep(biKey, mat, params.element));
  }

  // 2. Add bridging scaffolding (C2-C3) if TPs jump straight into analysis/evaluation/creation
  if (minBloom >= 4) {
    pushUnique(buildBridgeStep(biKey, mat));
  }

  // 3. Direct deeper steps derived from EVERY active TP, ordered Easy -> Difficult
  enrichedTps.forEach(({ tp, bloom }) => {
    const step = buildDepthStepFromTp(tp, params.element, bloom, mat);
    pushUnique(step);
  });

  // 4. Add closing evaluation/synthesis/refinement step when not yet reaching C5-C6
  if (maxBloom < 5) {
    pushUnique(buildClosingStep(biKey, mat, params.element));
  } else if (steps.length < 4 && biKey === 'menulis') {
    pushUnique(buildClosingStep(biKey, mat, params.element));
  }

  return steps.slice(0, 10);
}

export interface GeneratedElementTp {
  description: string;
  indicators: string;
  rationale: string;
}

/**
 * Generates a deep, operational, Kurikulum Merdeka TP locally when none of the
 * existing TPs on a material match the row's target Element & CP.
 */
export function generateElementTpsLocally(params: {
  element: string;
  cpText: string;
  materialNames: string[];
  subject?: string;
}): { summary: string; generatedTps: GeneratedElementTp[] } {
  const mat = cleanMaterialLabel(params.materialNames);
  const biKey = detectBiElementKey(params.element);
  const elLabel = params.element.trim() || 'target';

  let item: GeneratedElementTp;
  if (biKey === 'berbicara') {
    item = {
      description: `Peserta didik mampu memaparkan dan mempresentasikan gagasan, pandangan, serta simpulan mengenai ${mat} secara lisan dengan runtut, santun, dan logis di depan audiens serta menanggapi masukan secara kritis.`,
      indicators:
        'Menyusun poin gagasan utama dan fakta pendukung untuk paparan lisan; Mempresentasikan isi materi dengan intonasi, artikulasi, dan bahasa tubuh yang efektif; Menanggapi pertanyaan dan sanggahan audiens secara logis dan santun.',
      rationale: `Mode lokal: mengisi celah elemen ${elLabel} berbasis materi ${mat}.`,
    };
  } else if (biKey === 'menyimak') {
    item = {
      description: `Peserta didik mampu menyimak dan menganalisis gagasan, pandangan, informasi penting, serta pesan tersirat dari ${mat} berbentuk teks aural secara cermat dan kritis.`,
      indicators:
        'Mengidentifikasi topik dan informasi eksplisit dari simakan; Membedakan fakta, gagasan pokok, serta sudut pandang pembicara; Menyimpulkan pesan dan makna tersirat berdasarkan keseluruhan simakan.',
      rationale: `Mode lokal: mengisi celah elemen ${elLabel} berbasis materi ${mat}.`,
    };
  } else if (biKey === 'membaca') {
    item = {
      description: `Peserta didik mampu membaca dan memirsa ${mat} untuk mengidentifikasi informasi tersurat-tersirat serta menganalisis struktur dan kebahasaannya secara kritis.`,
      indicators:
        'Menemukan informasi tersurat dan gagasan pokok dari teks atau tayangan; Menganalisis struktur, ciri kebahasaan, serta keterkaitan antarbagian; Mengevaluasi dan menyimpulkan makna tersirat secara tepat.',
      rationale: `Mode lokal: mengisi celah elemen ${elLabel} berbasis materi ${mat}.`,
    };
  } else if (biKey === 'menulis') {
    item = {
      description: `Peserta didik mampu merancang, menulis, dan menyunting ${mat} secara runtut, padu, serta sesuai struktur dan kaidah kebahasaan yang baku.`,
      indicators:
        'Merancang kerangka dan mengumpulkan data pendukung sesuai topik; Mengembangkan draf teks sesuai struktur dan kaidah kebahasaan; Menyunting isi, kohesi, dan ejaan hingga siap dipublikasikan.',
      rationale: `Mode lokal: mengisi celah elemen ${elLabel} berbasis materi ${mat}.`,
    };
  } else {
    const cpHint = params.cpText.trim()
      ? params.cpText.trim().replace(/\s+/g, ' ').slice(0, 140).replace(/\s+\S*$/, '')
      : `konsep dan keterampilan utama ${mat}`;
    item = {
      description: `Peserta didik mampu menjelaskan, menganalisis, dan menerapkan ${cpHint.toLowerCase()} melalui materi ${mat} secara runtut sesuai tuntutan elemen ${elLabel}.`,
      indicators: `Mengidentifikasi konsep dasar dan unsur penting ${mat}; Menganalisis keterkaitan konsep dengan konteks elemen ${elLabel}; Menyimpulkan dan menyajikan hasil pemahaman secara tepat.`,
      rationale: `Mode lokal: disusun dari Elemen "${elLabel}" dan materi ${mat}.`,
    };
  }

  return {
    summary: `Mode lokal merumuskan 1 TP baru untuk mengisi elemen "${elLabel}".`,
    generatedTps: [item],
  };
}

export interface LeftoverTpAssignment {
  tpId: string;
  targetRowId: string;
  confidence: 'tinggi' | 'sedang' | 'rendah';
  reason: string;
}

/**
 * Matches leftover (unplaced/excluded) TPs to the closest matrix element row locally
 * when backend AI is unreachable (e.g., static GitHub Pages host).
 */
export function assignLeftoverTpsLocally(params: {
  rows: Array<{
    rowId: string;
    element: string;
    cpText: string;
    materialNames: string[];
  }>;
  leftoverTps: Array<{
    id: string;
    code: string;
    description: string;
    indicators?: string;
    materialNames?: string[];
  }>;
}): { summary: string; assignments: LeftoverTpAssignment[] } {
  const validRows = params.rows.filter((r) => r.rowId);
  if (validRows.length === 0 || params.leftoverTps.length === 0) {
    return {
      summary: 'Belum ada baris elemen atau Sisa TP untuk dipetakan.',
      assignments: [],
    };
  }

  const rowMeta = validRows.map((row) => ({
    row,
    biKey: detectBiElementKey(row.element),
    tokens: tokenize(`${row.element} ${row.cpText} ${row.materialNames.join(' ')}`),
    elTokens: tokenize(row.element),
  }));

  const assignments: LeftoverTpAssignment[] = params.leftoverTps.map((tp) => {
    const fullText = `${tp.description} ${tp.indicators || ''}`;
    const leadAction = fullText
      .toLowerCase()
      .replace(/^.*?\b(?:mampu|dapat)\s+/, '')
      .slice(0, 60);
    const tpTokens = tokenize(
      `${tp.description} ${tp.indicators || ''} ${(tp.materialNames || []).join(' ')}`,
    );

    let best = rowMeta[0];
    let bestScore = -1;
    let bestModeReason = '';

    for (const candidate of rowMeta) {
      let score = 0;
      let biBonus = 0;
      if (candidate.biKey) {
        const rule = BI_ELEMENT_RULES[candidate.biKey];
        rule.strongPatterns.forEach((re) => {
          if (re.test(leadAction)) {
            score += 4;
            biBonus += 4;
          }
          if (re.test(fullText)) {
            score += 3;
            biBonus += 3;
          }
        });
        rule.mediumPatterns.forEach((re) => {
          if (re.test(fullText)) {
            score += 1;
            biBonus += 1;
          }
        });
      }

      let tokenHits = 0;
      let elHits = 0;
      tpTokens.forEach((tok) => {
        if (candidate.tokens.has(tok)) tokenHits += 1;
        if (candidate.elTokens.has(tok)) elHits += 1;
      });
      score += tokenHits * 1.0 + elHits * 2.5;

      if (score > bestScore) {
        bestScore = score;
        best = candidate;
        if (biBonus >= 3 && candidate.biKey) {
          bestModeReason = `Mode lokal: kata kerja dan aktivitas inti TP paling dekat dengan elemen ${BI_ELEMENT_RULES[candidate.biKey].label}.`;
        } else if (tokenHits > 0 || elHits > 0) {
          bestModeReason = `Mode lokal: memiliki kedekatan kata kunci/konsep tertinggi dengan elemen "${candidate.row.element || 'baris tujuan'}".`;
        } else {
          bestModeReason = `Mode lokal: dipilih sebagai opsi elemen terdekat yang tersedia ("${candidate.row.element || 'baris tujuan'}"); disarankan tinjau ulang manual.`;
        }
      }
    }

    const confidence: 'tinggi' | 'sedang' | 'rendah' =
      bestScore >= 6 ? 'tinggi' : bestScore >= 2.5 ? 'sedang' : 'rendah';

    return {
      tpId: tp.id,
      targetRowId: best.row.rowId,
      confidence,
      reason: bestModeReason,
    };
  });

  return {
    summary: `Mode lokal merekomendasikan elemen terdekat untuk ${assignments.length} Sisa TP.`,
    assignments,
  };
}
