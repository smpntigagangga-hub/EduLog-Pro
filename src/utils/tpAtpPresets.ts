import type {
  AtpGenerationSettings,
  AtpValidationReport,
  CurriculumElementItem,
  GeneratedAtpItem,
  LearningMaterial,
  LearningObjective,
  MappingDiagnosticItem,
  Semester,
  TpAtpMappingDoc,
  TpElementMapping,
  TpMappingConfidence,
  TpMappingIssue,
} from '../types/edulog';
import { createSafeId } from '../types/edulog';

export interface SubjectElementPreset {
  key: string;
  label: string;
  elements: Array<{ name: string; description: string }>;
}

/**
 * Dynamic editable presets per subject.
 * Teachers can freely add, rename, edit descriptions, reorder, or remove any element —
 * Bahasa Indonesia is NEVER hardcoded as the only allowed structure.
 */
export const SUBJECT_ELEMENT_PRESETS: SubjectElementPreset[] = [
  {
    key: 'bahasa_indonesia',
    label: 'Bahasa Indonesia (4 Elemen)',
    elements: [
      {
        name: 'Menyimak',
        description:
          'Memahami, mengidentifikasi, menafsirkan, menganalisis, dan mengevaluasi informasi, gagasan, pendapat, dan pesan dari tuturan, wawancara, diskusi, atau sumber lisan lainnya.',
      },
      {
        name: 'Membaca dan Memirsa',
        description:
          'Memahami informasi tersurat dan tersirat, menyimpulkan, menganalisis struktur dan kebahasaan, serta mengevaluasi teks tertulis, gambar, infografik, video, atau teks multimodal.',
      },
      {
        name: 'Berbicara dan Mempresentasikan',
        description:
          'Menyampaikan gagasan, mengemukakan pendapat, menceritakan kembali, berdiskusi, berargumentasi, menanggapi orang lain, dan mempresentasikan hasil analisis secara lisan kepada audiens.',
      },
      {
        name: 'Menulis',
        description:
          'Menyusun gagasan dalam bentuk tulisan, menulis berbagai jenis teks sesuai struktur dan kaidah kebahasaan, mengembangkan paragraf, menyunting, serta merevisi karya tulis.',
      },
    ],
  },
  {
    key: 'matematika',
    label: 'Matematika (5 Elemen)',
    elements: [
      { name: 'Bilangan', description: 'Pemahaman konsep bilangan, operasi hitung, pecahan, rasio, dan sifat bilangan.' },
      { name: 'Aljabar', description: 'Pola bilangan, ekspresi aljabar, persamaan, pertidaksamaan, fungsi, dan relasi.' },
      { name: 'Pengukuran', description: 'Besaran, satuan baku, keliling, luas, volume, dan estimasi pengukuran.' },
      { name: 'Geometri', description: 'Bangun datar, bangun ruang, sudut, transformasi, kesebangunan, dan pembuktian.' },
      { name: 'Analisis Data dan Peluang', description: 'Pengumpulan, penyajian, interpretasi data statistik, serta peluang kejadian.' },
    ],
  },
  {
    key: 'ipa',
    label: 'IPA (2 Elemen)',
    elements: [
      { name: 'Pemahaman IPA', description: 'Konsep makhluk hidup, zat dan perubahannya, energi, bumi, antariksa, serta interaksinya.' },
      { name: 'Keterampilan Proses', description: 'Mengamati, mempertanyakan, merencanakan penyelidikan, menganalisis data, dan mengomunikasikan hasil.' },
    ],
  },
  {
    key: 'ips',
    label: 'IPS (2 Elemen)',
    elements: [
      { name: 'Pemahaman Konsep', description: 'Konektivitas ruang dan waktu, interaksi sosial, ekonomi, budaya, dan perubahan masyarakat.' },
      { name: 'Keterampilan Proses', description: 'Mengamati fenomena sosial, mencari informasi, menganalisis, menyimpulkan, dan mengomunikasikan hasil.' },
    ],
  },
  {
    key: 'bahasa_inggris',
    label: 'Bahasa Inggris (3 Elemen)',
    elements: [
      { name: 'Menyimak – Berbicara', description: 'Memahami dan merespons interaksi lisan serta menyampaikan gagasan dalam Bahasa Inggris.' },
      { name: 'Membaca – Memirsa', description: 'Memahami dan menafsirkan teks tulis dan multimodal dalam Bahasa Inggris.' },
      { name: 'Menulis – Mempresentasikan', description: 'Menyusun teks tulis dan mempresentasikan gagasan secara efektif dalam Bahasa Inggris.' },
    ],
  },
  {
    key: 'informatika',
    label: 'Informatika (4 Elemen Inti)',
    elements: [
      { name: 'Berpikir Komputasional', description: 'Dekomposisi, pola, abstraksi, dan perancangan algoritma pemecahan masalah.' },
      { name: 'Literasi Digital', description: 'Pemanfaatan teknologi digital, keamanan siber, dan etika berinternet.' },
      { name: 'Analisis Data', description: 'Pengolahan, visualisasi, dan penarikan kesimpulan berbasis data.' },
      { name: 'Algoritma dan Pemrograman', description: 'Penulisan, pengujian, dan debugging program terstruktur.' },
    ],
  },
  {
    key: 'pendidikan_pancasila',
    label: 'Pendidikan Pancasila (4 Elemen)',
    elements: [
      { name: 'Pancasila', description: 'Nilai, kronologi, dan penerapan Pancasila dalam kehidupan sehari-hari.' },
      { name: 'Undang-Undang Dasar Negara RI Tahun 1945', description: 'Konstitusi, norma, hak, dan kewajiban warga negara.' },
      { name: 'Bhinneka Tunggal Ika', description: 'Keberagaman, toleransi, dan harmoni dalam masyarakat majemuk.' },
      { name: 'Negara Kesatuan Republik Indonesia', description: 'Keutuhan wilayah, gotong royong, dan semangat kebangsaan.' },
    ],
  },
];

export function matchPresetKeyForSubject(subject: string): string {
  const s = (subject || '').toLowerCase();
  if (s.includes('indonesia')) return 'bahasa_indonesia';
  if (s.includes('inggris') || s.includes('english')) return 'bahasa_inggris';
  if (s.includes('matematika') || s.includes('math')) return 'matematika';
  if (s.includes('ipa') || s.includes('fisika') || s.includes('biologi') || s.includes('kimia')) return 'ipa';
  if (s.includes('ips') || s.includes('sejarah') || s.includes('geografi') || s.includes('ekonomi')) return 'ips';
  if (s.includes('informatika') || s.includes('tik')) return 'informatika';
  if (s.includes('pancasila') || s.includes('ppkn') || s.includes('pkn')) return 'pendidikan_pancasila';
  return 'bahasa_indonesia';
}

export function buildElementsFromPreset(presetKey: string): CurriculumElementItem[] {
  const found =
    SUBJECT_ELEMENT_PRESETS.find((p) => p.key === presetKey) ||
    SUBJECT_ELEMENT_PRESETS[0];
  return found.elements.map((el, idx) => ({
    id: createSafeId('elm'),
    name: el.name,
    description: el.description,
    cpExcerpt: '',
    order: idx + 1,
  }));
}

export const TP_CONFIDENCE_META: Record<
  TpMappingConfidence,
  { label: string; badgeClass: string; helper: string }
> = {
  tinggi: {
    label: 'Tinggi',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900',
    helper: 'Substansi TP jelas sesuai dengan elemen yang direkomendasikan.',
  },
  sedang: {
    label: 'Sedang',
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900',
    helper: 'TP memiliki keterkaitan dengan lebih dari satu elemen.',
  },
  rendah: {
    label: 'Rendah',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900',
    helper: 'Rumusan TP ambigu atau belum cukup jelas untuk dipetakan.',
  },
};

export const TP_VERIF_META: Record<
  TpElementMapping['verificationStatus'],
  { label: string; badgeClass: string }
> = {
  unmapped: {
    label: 'Belum Dipetakan',
    badgeClass:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  pending: {
    label: 'Direkomendasikan',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900',
  },
  approved: {
    label: 'Disetujui Guru',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900',
  },
  not_relevant: {
    label: 'Tidak Relevan dengan CP',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900',
  },
  needs_revision: {
    label: 'Perlu Verifikasi',
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900',
  },
  ignored: {
    label: 'Dilewati',
    badgeClass:
      'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
  },
};

export const WORKFLOW_STATUS_META: Record<
  TpAtpMappingDoc['status'],
  { label: string; badgeClass: string }
> = {
  draft: {
    label: 'Belum dianalisis',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
  analyzed: {
    label: 'Menunggu verifikasi',
    badgeClass: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  },
  verified: {
    label: 'Disetujui',
    badgeClass: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  },
  atp_ready: {
    label: 'Perlu revisi / Tinjau ATP',
    badgeClass: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
  },
  approved: {
    label: 'ATP tersimpan',
    badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
};

export function createEmptyTpAtpMapping(params: {
  ownerId: string;
  schoolId: string;
  subject: string;
  phase: string;
  classId?: string;
  className?: string;
  academicYear: string;
  semester: Semester;
  materialId?: string;
  materialName?: string;
  materialDescription?: string;
  cpId?: string;
  cpText?: string;
  cpSourceReference?: string;
  tps: LearningObjective[];
}): TpAtpMappingDoc {
  const now = new Date().toISOString();
  const presetKey = matchPresetKeyForSubject(params.subject);
  const elements = buildElementsFromPreset(presetKey);
  const tpMappings: TpElementMapping[] = params.tps.map((tp) => ({
    tpId: tp.id,
    tpCode: tp.code,
    tpDescription: tp.description,
    primaryElementId: '',
    secondaryElementIds: [],
    rationale: '',
    confidenceLevel: 'rendah',
    verificationStatus: 'unmapped',
    isManualOverride: false,
    issues: [],
  }));
  const defaultSettings: AtpGenerationSettings = {
    scope: 'all',
    depthLevel: 'standar',
    languageStyle: 'operasional',
  };
  return {
    id: createSafeId('tpatp'),
    ownerId: params.ownerId,
    schoolId: params.schoolId,
    subject: params.subject || 'Bahasa Indonesia',
    phase: params.phase || 'D',
    ...(params.classId ? { classId: params.classId } : {}),
    ...(params.className ? { className: params.className } : {}),
    academicYear: params.academicYear || '2026/2027',
    semester: params.semester || 'Ganjil',
    curriculumName: 'Kurikulum Merdeka',
    ...(params.materialId ? { materialId: params.materialId } : {}),
    ...(params.materialName ? { materialName: params.materialName } : {}),
    ...(params.materialDescription ? { materialDescription: params.materialDescription } : {}),
    ...(params.cpId ? { cpId: params.cpId } : {}),
    cpText: params.cpText || '',
    cpSourceReference: params.cpSourceReference || '',
    elements,
    tpMappings,
    mappingDiagnostics: [],
    atpItems: [],
    atpSettings: defaultSettings,
    status: 'draft',
    version: 1,
    history: [
      {
        version: 1,
        summary: 'Inisialisasi dokumen AI TP–ATP Mapper',
        at: now,
        by: 'Sistem',
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Syncs existing LearningObjective list into mapping rows WITHOUT ever replacing TP IDs
 * or overwriting teacher manual edits / AI results.
 */
export function syncTpListIntoMappings(
  currentMappings: TpElementMapping[],
  tps: LearningObjective[],
): TpElementMapping[] {
  const byId = new Map(currentMappings.map((m) => [m.tpId, m]));
  return tps.map((tp) => {
    const existing = byId.get(tp.id);
    if (existing) {
      return {
        ...existing,
        tpCode: tp.code,
        tpDescription: tp.description,
      };
    }
    return {
      tpId: tp.id,
      tpCode: tp.code,
      tpDescription: tp.description,
      primaryElementId: '',
      secondaryElementIds: [],
      rationale: '',
      confidenceLevel: 'rendah',
      verificationStatus: 'unmapped',
      isManualOverride: false,
      issues: [],
    };
  });
}

function tokenizeIndonesian(text: string): Set<string> {
  const stop = new Set([
    'yang', 'dan', 'atau', 'dengan', 'untuk', 'pada', 'dari', 'dalam', 'ke', 'di',
    'adalah', 'peserta', 'didik', 'mampu', 'dapat', 'secara', 'tentang', 'berdasarkan',
    'melalui', 'serta', 'sebagai', 'tersebut', 'ini', 'itu', 'lebih', 'akan', 'juga',
    'siswa', 'teks', 'bahasa',
  ]);
  const tokens = (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w));
  return new Set(tokens);
}

export function jaccardSimilarity(a: string, b: string): number {
  const setA = tokenizeIndonesian(a);
  const setB = tokenizeIndonesian(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  setA.forEach((t) => {
    if (setB.has(t)) inter += 1;
  });
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

/**
 * Checks whether an ATP formulation is almost identical / copied verbatim from its source TP.
 */
export function isAtpTooSimilarToTp(sourceTpTexts: string[], atpFormulation: string): boolean {
  const normAtp = (atpFormulation || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!normAtp) return false;
  for (const tpText of sourceTpTexts) {
    const normTp = (tpText || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!normTp) continue;
    if (normAtp === normTp) return true;
    const sim = jaccardSimilarity(normTp, normAtp);
    if (sim >= 0.85) return true;
  }
  return false;
}

/**
 * Deterministic local diagnostics complementing AI analysis.
 * Never forces equal TP counts across elements — only informs teacher review.
 */
export function computeLocalMappingDiagnostics(
  elements: CurriculumElementItem[],
  mappings: TpElementMapping[],
  aiDiagnostics: MappingDiagnosticItem[] = [],
): MappingDiagnosticItem[] {
  const out: MappingDiagnosticItem[] = [];
  const validElementIds = new Set(elements.map((e) => e.id));

  // 1. Unmapped TPs
  const unmapped = mappings.filter(
    (m) => !m.primaryElementId || !validElementIds.has(m.primaryElementId),
  );
  if (unmapped.length > 0) {
    out.push({
      id: 'diag_unmapped',
      type: 'unmapped',
      severity: 'warning',
      message: `${unmapped.length} TP belum dipetakan ke elemen CP (${unmapped
        .slice(0, 4)
        .map((m) => m.tpCode)
        .join(', ')}${unmapped.length > 4 ? '...' : ''}).`,
      tpIds: unmapped.map((m) => m.tpId),
    });
  }

  // 2. Empty elements (do NOT auto-create TP — only recommend teacher review)
  const countByEl = new Map<string, number>();
  elements.forEach((e) => countByEl.set(e.id, 0));
  mappings.forEach((m) => {
    if (m.primaryElementId && countByEl.has(m.primaryElementId)) {
      countByEl.set(m.primaryElementId, (countByEl.get(m.primaryElementId) || 0) + 1);
    }
  });
  elements.forEach((el) => {
    if ((countByEl.get(el.id) || 0) === 0) {
      out.push({
        id: `diag_empty_${el.id}`,
        type: 'element_empty',
        severity: 'warning',
        elementId: el.id,
        message: `Elemen "${el.name}" belum memiliki TP. Tinjau kembali apakah CP elemen ini perlu diturunkan menjadi TP (sistem tidak membuat TP otomatis).`,
      });
    }
  });

  // 3. Duplicate / overlap detection
  for (let i = 0; i < mappings.length; i += 1) {
    for (let j = i + 1; j < mappings.length; j += 1) {
      const a = mappings[i];
      const b = mappings[j];
      const normA = a.tpDescription.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const normB = b.tpDescription.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (normA && normA === normB) {
        out.push({
          id: `diag_dup_${a.tpId}_${b.tpId}`,
          type: 'duplicate',
          severity: 'warning',
          tpIds: [a.tpId, b.tpId],
          message: `Potensi duplikat: ${a.tpCode} dan ${b.tpCode} memiliki rumusan TP yang sangat identik.`,
        });
      } else {
        const sim = jaccardSimilarity(a.tpDescription, b.tpDescription);
        if (sim >= 0.72) {
          out.push({
            id: `diag_ovl_${a.tpId}_${b.tpId}`,
            type: 'overlap',
            severity: 'info',
            tpIds: [a.tpId, b.tpId],
            message: `Potensi tumpang tindih: ${a.tpCode} dan ${b.tpCode} memiliki kemiripan substansi cukup tinggi. Pastikan pembedaan kompetensi atau urutannya jelas.`,
          });
        }
      }
    }
  }

  // 4. Distribution imbalance (informational only — never enforces equality!)
  const counts = Array.from(countByEl.values()).filter((c) => c > 0);
  if (counts.length >= 2 && mappings.length >= 5) {
    const max = Math.max(...counts);
    const min = Math.min(...counts);
    if (max >= min * 3 && max - min >= 3) {
      out.push({
        id: 'diag_imbalance',
        type: 'imbalanced_distribution',
        severity: 'info',
        message: `Distribusi TP terkonsentrasi cukup padat pada satu elemen (${max} TP berbanding ${min} TP). Pastikan hal ini memang sesuai keluasan dan kedalaman CP (jumlah TP antarelemen tidak harus sama).`,
      });
    }
  }

  // 5. Merge unique AI diagnostics
  const existingKeys = new Set(out.map((d) => `${d.type}:${d.message}`));
  aiDiagnostics.forEach((d, idx) => {
    const key = `${d.type}:${d.message}`;
    if (!existingKeys.has(key) && d.message.trim()) {
      existingKeys.add(key);
      out.push({
        ...d,
        id: d.id || `diag_ai_${idx}`,
      });
    }
  });

  return out.slice(0, 60);
}

export function sanitizeIssuesList(raw: unknown): TpMappingIssue[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set([
    'unmapped',
    'possible_wrong_element',
    'too_general',
    'dual_competency',
    'overlap',
    'duplicate',
    'weak_cp_link',
    'element_empty',
    'imbalanced_distribution',
  ]);
  return raw
    .slice(0, 8)
    .map((item) => {
      const obj = (item || {}) as Record<string, unknown>;
      const t = String(obj.type ?? 'too_general');
      return {
        type: (allowed.has(t) ? t : 'too_general') as TpMappingIssue['type'],
        severity: (obj.severity === 'warning' ? 'warning' : 'info') as 'info' | 'warning',
        message: String(obj.message ?? '').trim().slice(0, 300),
        relatedTpIds: Array.isArray(obj.relatedTpIds)
          ? obj.relatedTpIds.map((x) => String(x)).slice(0, 10)
          : undefined,
      };
    })
    .filter((x) => x.message.length > 0);
}

export function computeValidationFallback(
  doc: TpAtpMappingDoc,
  atpItems: GeneratedAtpItem[],
): AtpValidationReport {
  const tpMap = new Map(doc.tpMappings.map((m) => [m.tpId, m]));
  const copiedCount = atpItems.filter((item) => {
    const srcs = item.sourceTpIds.map((id) => tpMap.get(id)?.tpDescription || '').filter(Boolean);
    return isAtpTooSimilarToTp(srcs, item.formulation);
  }).length;
  const orphanCount = atpItems.filter((i) => i.sourceTpIds.length === 0).length;
  const checks = [
    {
      key: 'cp_alignment',
      label: 'Kesesuaian dengan CP',
      status: doc.cpText.trim() ? ('ok' as const) : ('warning' as const),
      detail: doc.cpText.trim()
        ? 'Rumusan CP telah tersedia sebagai acuan.'
        : 'Teks CP masih kosong; lengkapi CP agar validasi lebih akurat.',
    },
    {
      key: 'tp_reference',
      label: 'Keterkaitan dengan TP sumber',
      status: orphanCount === 0 ? ('ok' as const) : ('warning' as const),
      detail:
        orphanCount === 0
          ? 'Seluruh baris ATP memiliki referensi TP sumber.'
          : `${orphanCount} baris ATP belum memiliki referensi TP sumber.`,
    },
    {
      key: 'non_verbatim',
      label: 'Pembedaan rumusan dari TP (bukan salinan)',
      status: copiedCount === 0 ? ('ok' as const) : ('warning' as const),
      detail:
        copiedCount === 0
          ? 'Seluruh rumusan ATP berbeda secara bermakna dari kalimat TP sumber.'
          : `${copiedCount} baris ATP masih sangat mirip/menyalin kalimat TP sumber.`,
    },
  ];
  return {
    checkedAt: new Date().toISOString(),
    summary:
      'Pemeriksaan struktur lokal selesai. Jalankan validasi AI untuk pemeriksaan kualitas pedagogis 10-poin yang lebih mendalam.',
    checks,
    recommendations:
      copiedCount > 0
        ? ['Tinjau ulang baris ATP yang masih sangat mirip dengan TP agar lebih menggambarkan alur belajar.']
        : ['Periksa kesesuaian alur kompetensi dan estimasi JP sebelum mengunci ATP final.'],
  };
}

export type MaterialWorkflowStatus =
  | 'Belum dimulai'
  | 'Menunggu input CP'
  | 'Menunggu analisis AI'
  | 'Menunggu verifikasi pemetaan TP'
  | 'Menunggu generate ATP'
  | 'ATP perlu revisi'
  | 'ATP selesai dan disetujui';

export interface MaterialWorkflowInfo {
  status: MaterialWorkflowStatus;
  badgeClass: string;
  linkedTpCount: number;
  mappedTpCount: number;
  verifiedTpCount: number;
  atpCount: number;
  approvedAtpCount: number;
  mappingDoc: TpAtpMappingDoc | null;
}

export function getTpsForMaterial(
  materialId: string,
  tps: LearningObjective[],
): LearningObjective[] {
  return tps.filter((tp) => Array.isArray(tp.materialIds) && tp.materialIds.includes(materialId));
}

export function computeMaterialWorkflowStatus(
  material: LearningMaterial,
  tps: LearningObjective[],
  mappings: TpAtpMappingDoc[],
): MaterialWorkflowInfo {
  const linkedTps = getTpsForMaterial(material.id, tps);
  const matchingDocs = mappings
    .filter((m) => m.materialId === material.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const mappingDoc = matchingDocs[0] || null;

  if (!mappingDoc) {
    const status: MaterialWorkflowStatus =
      linkedTps.length === 0 ? 'Belum dimulai' : 'Menunggu input CP';
    return {
      status,
      badgeClass:
        linkedTps.length === 0
          ? 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
          : 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900',
      linkedTpCount: linkedTps.length,
      mappedTpCount: 0,
      verifiedTpCount: 0,
      atpCount: 0,
      approvedAtpCount: 0,
      mappingDoc: null,
    };
  }

  const validElIds = new Set(mappingDoc.elements.map((e) => e.id));
  const linkedIdSet = new Set(linkedTps.map((t) => t.id));
  const relevantRows = mappingDoc.tpMappings.filter((m) => linkedIdSet.has(m.tpId));
  const mappedTpCount = relevantRows.filter(
    (m) =>
      (m.primaryElementId && validElIds.has(m.primaryElementId)) ||
      m.verificationStatus === 'not_relevant',
  ).length;
  const verifiedTpCount = relevantRows.filter(
    (m) =>
      m.verificationStatus === 'approved' ||
      m.verificationStatus === 'not_relevant' ||
      m.verificationStatus === 'ignored',
  ).length;
  const atpCount = mappingDoc.atpItems.length;
  const approvedAtpCount = mappingDoc.atpItems.filter(
    (it) => it.isLocked || it.status === 'approved',
  ).length;

  const hasCp = Boolean(mappingDoc.cpText?.trim()) && mappingDoc.elements.length > 0;
  let status: MaterialWorkflowStatus;
  let badgeClass: string;

  if (!hasCp) {
    status = 'Menunggu input CP';
    badgeClass =
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900';
  } else if (atpCount > 0 && mappingDoc.status === 'approved') {
    status = 'ATP selesai dan disetujui';
    badgeClass =
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900';
  } else if (atpCount > 0) {
    status = 'ATP perlu revisi';
    badgeClass =
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-900';
  } else if (relevantRows.length > 0 && verifiedTpCount === relevantRows.length) {
    status = 'Menunggu generate ATP';
    badgeClass =
      'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-900';
  } else if (mappedTpCount > 0) {
    status = 'Menunggu verifikasi pemetaan TP';
    badgeClass =
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900';
  } else {
    status = 'Menunggu analisis AI';
    badgeClass =
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-900';
  }

  return {
    status,
    badgeClass,
    linkedTpCount: linkedTps.length,
    mappedTpCount,
    verifiedTpCount,
    atpCount,
    approvedAtpCount,
    mappingDoc,
  };
}

export interface MaterialDashboardStats {
  totalMaterials: number;
  withAtp: number;
  withoutAtp: number;
  inProgress: number;
  totalTps: number;
  mappedTps: number;
  unmappedTps: number;
  approvedAtps: number;
}

export function computeMaterialDashboardStats(
  materials: LearningMaterial[],
  tps: LearningObjective[],
  mappings: TpAtpMappingDoc[],
): MaterialDashboardStats {
  const infos = materials.map((m) => computeMaterialWorkflowStatus(m, tps, mappings));
  const withAtp = infos.filter((i) => i.atpCount > 0).length;
  const approvedAtps = infos.filter((i) => i.status === 'ATP selesai dan disetujui').length;
  const inProgress = infos.filter(
    (i) => i.status !== 'Belum dimulai' && i.status !== 'ATP selesai dan disetujui',
  ).length;
  const withoutAtp = Math.max(0, materials.length - withAtp);

  const mappedTpIds = new Set<string>();
  mappings.forEach((doc) => {
    const validEls = new Set(doc.elements.map((e) => e.id));
    doc.tpMappings.forEach((row) => {
      if (
        (row.primaryElementId && validEls.has(row.primaryElementId)) ||
        row.verificationStatus === 'not_relevant'
      ) {
        mappedTpIds.add(row.tpId);
      }
    });
  });

  const mappedTps = tps.filter((t) => mappedTpIds.has(t.id)).length;
  const unmappedTps = Math.max(0, tps.length - mappedTps);

  return {
    totalMaterials: materials.length,
    withAtp,
    withoutAtp,
    inProgress,
    totalTps: tps.length,
    mappedTps,
    unmappedTps,
    approvedAtps,
  };
}

export function createEmptyMatrixRow(partial?: {
  element?: string;
  cpText?: string;
  materialIds?: string[];
  materialNames?: string[];
}): {
  id: string;
  element: string;
  cpText: string;
  materialIds: string[];
  materialNames: string[];
  selectedTpIds: string[];
  excludedTpIds: string[];
  atpSteps: string[];
  updatedAt: string;
} {
  return {
    id: createSafeId('mrow'),
    element: partial?.element ?? '',
    cpText: partial?.cpText ?? '',
    materialIds: partial?.materialIds ?? [],
    materialNames: partial?.materialNames ?? [],
    selectedTpIds: [],
    excludedTpIds: [],
    atpSteps: [],
    updatedAt: new Date().toISOString(),
  };
}

export function createEmptyMatrixDoc(params: {
  ownerId: string;
  schoolId: string;
  subject: string;
  phase: string;
  classId?: string;
  className?: string;
  academicYear: string;
  semester: Semester;
}): TpAtpMappingDoc {
  const now = new Date().toISOString();
  const initialRow = createEmptyMatrixRow();
  return {
    id: createSafeId('tpatp'),
    ownerId: params.ownerId,
    schoolId: params.schoolId,
    subject: params.subject || 'Bahasa Indonesia',
    phase: params.phase || 'D',
    ...(params.classId ? { classId: params.classId } : {}),
    ...(params.className ? { className: params.className } : {}),
    academicYear: params.academicYear || '2026/2027',
    semester: params.semester || 'Ganjil',
    curriculumName: 'Kurikulum Merdeka',
    cpText: '',
    cpSourceReference: '',
    elements: [],
    tpMappings: [],
    mappingDiagnostics: [],
    atpItems: [],
    atpSettings: {
      scope: 'all',
      depthLevel: 'standar',
      languageStyle: 'operasional',
    },
    matrixRows: [initialRow],
    status: 'draft',
    version: 1,
    history: [
      {
        version: 1,
        summary: 'Membuat tabel matriks CP–TP–ATP baru',
        at: now,
        by: 'Sistem',
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Resolves all unique LearningObjectives linked to the given materialIds via `tp.materialIds`.
 * Preserves exact original TP objects/IDs without duplicating or mutating them.
 */
export function getLinkedTpsForMaterials(
  materialIds: string[],
  tps: LearningObjective[],
): LearningObjective[] {
  if (!materialIds || materialIds.length === 0) return [];
  const matSet = new Set(materialIds);
  const seen = new Set<string>();
  const out: LearningObjective[] = [];
  for (const tp of tps) {
    if (seen.has(tp.id)) continue;
    if (Array.isArray(tp.materialIds) && tp.materialIds.some((id) => matSet.has(id))) {
      seen.add(tp.id);
      out.push(tp);
    }
  }
  return out;
}

/**
 * Returns the active (included) TPs for a matrix row, respecting teacher exclusions while
 * automatically including any newly linked TPs by default.
 */
export function getActiveTpsForMatrixRow(
  row: { materialIds: string[]; excludedTpIds?: string[] },
  tps: LearningObjective[],
): LearningObjective[] {
  const linked = getLinkedTpsForMaterials(row.materialIds, tps);
  const excluded = new Set(row.excludedTpIds || []);
  return linked.filter((tp) => !excluded.has(tp.id));
}

export function stripUndefinedForFirestore<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedForFirestore(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedForFirestore(v);
      }
    }
    return out as T;
  }
  return value;
}
