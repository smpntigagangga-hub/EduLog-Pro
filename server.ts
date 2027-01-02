import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import mammoth from 'mammoth';
import ExcelJS from 'exceljs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type AiAssistTask =
  | 'analyze_cp'
  | 'suggest_tp'
  | 'suggest_atp_order'
  | 'draft_rpp'
  | 'suggest_questions'
  | 'suggest_assessment';

const TASK_PROMPTS: Record<AiAssistTask, string> = {
  analyze_cp:
    'Analisis teks Capaian Pembelajaran (CP) yang diberikan menjadi: (1) Elemen utama, (2) Konsep/pengetahuan inti, (3) Keterampilan yang ditargetkan, dan (4) Saran ruang lingkup materi. Jangan mengubah teks sumber CP resmi.',
  suggest_tp:
    'Berdasarkan CP dan mata pelajaran yang diberikan, susun 3–5 usulan rumusan Tujuan Pembelajaran (TP) yang ringkas, menggunakan kata kerja operasional (KKO) yang terukur, dan siap diinput ke buku nilai.',
  suggest_atp_order:
    'Urutkan daftar Tujuan Pembelajaran (TP) dari konsep dasar menuju kompleks, disertai alasan pedagogis singkat dan estimasi alokasi JP per TP.',
  draft_rpp:
    'Susun draf langkah pembelajaran modular yang rapi terdiri dari: Kegiatan Pembukaan, Kegiatan Inti, Kegiatan Penutup, dan Asesmen Formatif singkat sesuai konteks TP dan model belajar.',
  suggest_questions:
    'Buat 3 pertanyaan pemantik kontekstual yang mendorong penalaran kritis dan rasa ingin tahu peserta didik.',
  suggest_assessment:
    'Susun usulan asesmen formatif & sumatif sederhana beserta bentuk tindak lanjut remedial dan pengayaan.',
};

const VALID_TASKS = new Set<string>(Object.keys(TASK_PROMPTS));

const ALLOWED_EXTS = new Set(['pdf', 'docx', 'xlsx', 'xls', 'csv', 'jpg', 'jpeg', 'png']);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const CALENDAR_DETAIL_CATEGORIES = [
  'hari_belajar_efektif',
  'libur_nasional',
  'libur_keagamaan',
  'libur_daerah',
  'libur_sekolah',
  'asesmen',
  'ujian',
  'kegiatan_sekolah',
  'pembagian_rapor',
  'kegiatan_lainnya',
] as const;

const CALENDAR_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    issuerName: { type: 'string', description: 'Nama instansi penerbit dokumen bila tertulis' },
    region: { type: 'string', description: 'Wilayah/daerah pemberlakuan bila tertulis' },
    academicYear: { type: 'string', description: 'Contoh: 2026/2027' },
    schoolYearStart: { type: 'string', description: 'Tanggal YYYY-MM-DD atau string kosong jika tidak tertulis' },
    schoolYearEnd: { type: 'string', description: 'Tanggal YYYY-MM-DD atau string kosong jika tidak tertulis' },
    pageCount: { type: 'integer', description: 'Perkiraan jumlah halaman atau sheet yang terbaca' },
    summary: { type: 'string', description: 'Ringkasan singkat isi kalender pendidikan yang terbaca' },
    semesters: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          semester: { type: 'string', enum: ['Ganjil', 'Genap'] },
          startDate: { type: 'string', description: 'YYYY-MM-DD atau kosong' },
          endDate: { type: 'string', description: 'YYYY-MM-DD atau kosong' },
        },
        required: ['semester', 'startDate', 'endDate'],
      },
    },
    events: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          startDate: { type: 'string', description: 'YYYY-MM-DD atau string kosong jika tidak terbaca' },
          endDate: { type: 'string', description: 'YYYY-MM-DD atau string kosong jika tidak terbaca' },
          category: { type: 'string', enum: [...CALENDAR_DETAIL_CATEGORIES] },
          description: { type: 'string' },
          semester: { type: 'string', enum: ['Ganjil', 'Genap', 'Tahunan'] },
          sourcePage: { type: 'integer', description: 'Nomor halaman atau sheet (1-indexed), 0 jika tidak diketahui' },
          sourceQuote: { type: 'string', description: 'Kutipan singkat baris asli dari dokumen sebagai bukti' },
          confidence: { type: 'number', description: 'Tingkat keyakinan 0 sampai 1' },
          impactLevel: { type: 'string', enum: ['none', 'partial', 'full'] },
          verificationStatus: { type: 'string', enum: ['ok', 'needs_verification', 'conflict'] },
        },
        required: [
          'name',
          'startDate',
          'endDate',
          'category',
          'semester',
          'sourcePage',
          'confidence',
          'impactLevel',
          'verificationStatus',
        ],
      },
    },
    conflicts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          message: { type: 'string' },
          sourcePage: { type: 'integer' },
        },
        required: ['message'],
      },
    },
    warnings: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['academicYear', 'summary', 'semesters', 'events', 'conflicts', 'warnings'],
};

function createAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatGeminiErrorServer(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; code?: number; message?: string };
  const status = Number(e?.status || e?.code || 0);
  const raw = String(e?.message || err || '').slice(0, 260);
  if (status === 429 || /429|RESOURCE_EXHAUSTED|quota|rate limit/i.test(raw)) {
    return {
      status: 429,
      message:
        'Kuota atau batas kecepatan API Gemini sementara penuh (HTTP 429). Tunggu sekitar 30–60 detik lalu coba ulang.',
    };
  }
  if (status === 401 || status === 403 || /API_KEY_INVALID|invalid api key|PERMISSION_DENIED|unauthenticated/i.test(raw)) {
    return {
      status: 403,
      message:
        'GEMINI_API_KEY tidak valid atau belum memiliki akses Gemini API. Periksa panel Settings > Secrets.',
    };
  }
  if (status === 503 || /503|UNAVAILABLE|overloaded/i.test(raw)) {
    return {
      status: 503,
      message: 'Server Gemini sedang padat sementara (HTTP 503). Tunggu beberapa detik lalu coba ulang.',
    };
  }
  if (/timeout|timed out|DEADLINE_EXCEEDED|aborted/i.test(raw)) {
    return {
      status: 504,
      message: 'Permintaan AI melewati batas waktu. Coba kurangi jumlah TP/teks lalu ulangi.',
    };
  }
  return {
    status: 500,
    message: `Gagal menghubungi Gemini AI${status ? ` (HTTP ${status})` : ''}: ${raw.slice(0, 140) || 'kesalahan tak terduga'}.`,
  };
}

async function callFastGemini(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['interactions']['create']>[0],
) {
  const { model: _m, generation_config: _g, ...rest } = params as Record<string, unknown>;
  const attempts: Array<Record<string, unknown>> = [
    { model: 'gemini-3.5-flash-lite' },
    { model: 'gemini-helium', generation_config: { thinking_level: 'minimal' } },
  ];
  let lastErr: unknown = null;
  for (const attempt of attempts) {
    try {
      const interaction = await ai.interactions.create({
        ...rest,
        ...attempt,
        store: false,
      } as Parameters<GoogleGenAI['interactions']['create']>[0]);
      if (interaction && String((interaction as { output_text?: string }).output_text || '').trim()) {
        return interaction as { output_text?: string };
      }
      lastErr = new Error(`Model ${String(attempt.model)} mengembalikan respons kosong.`);
    } catch (err) {
      lastErr = err;
      const e = err as { status?: number; message?: string };
      const raw = String(e?.message || '');
      if (Number(e?.status) === 401 || Number(e?.status) === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(raw)) {
        throw err;
      }
      console.warn(`Gemini attempt failed (${String(attempt.model)}):`, raw.slice(0, 180));
    }
  }
  throw lastErr || new Error('Layanan Gemini AI tidak mengembalikan hasil.');
}

type StimulusArtStyle = 'chibi' | 'anime' | 'flat';

function resolveStimulusArtStyle(raw: unknown): StimulusArtStyle {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'anime' || s === 'manga') return 'anime';
  if (s === 'flat' || s === 'diagram') return 'flat';
  return 'chibi';
}

function getStimulusArtStyleLabel(style: StimulusArtStyle): string {
  if (style === 'anime') return 'Anime / Manga Edukasi';
  if (style === 'flat') return 'Flat Edukasi / Diagram';
  return 'Anime Chibi';
}

function buildStimulusArtStyleGuide(style: StimulusArtStyle, isComicPanel: boolean): string[] {
  const outlineSpec =
    style === 'flat'
      ? 'stroke="#1e293b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'
      : 'stroke="#231942" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';

  if (style === 'chibi') {
    return [
      'GAYA VISUAL WAJIB: ANIME CHIBI JEPANG YANG IMUT, CERAH, DETAIL & EKSPRESIF (bukan gambar datar/kaku/stick-figure!).',
      `- Lineart lembut warna ungu-navy gelap (${outlineSpec}) dengan sudut membulat.`,
      '- PROPORSI CHIBI: Kepala besar bulat agak pipi tembam (45–50% tinggi total karakter), badan mungil membulat, bahu kecil, lengan & kaki pendek imut dengan sepatu bulat mengkilap.',
      '- MATA ANIME CHIBI BERKILAU (WAJIB BERLAPIS): (1) lengkung bulu mata atas tebal gelap, (2) sklera oval putih besar dengan bayangan tipis di atas, (3) iris besar bergradasi (`linearGradient` vertikal gelap di atas → warna cerah → pastel terang di bawah), (4) pupil gelap oval, (5) DUA–TIGA highlight putih (1 oval besar kiri atas + 1 titik kecil kanan bawah + kilau bintang opsional).',
      '- EKSPRESI & BLUSH: pipi merona pink pastel (`ellipse fill="#ff8fb1" opacity="0.48"`) + 2–3 garis miring blush mungil, alis & mulut imut (senyum kucing `w`, kaget `o`, gembira, atau bingung).',
      '- RAMBUT / HIJAB ANIME: poni berlapis dengan ujung meruncing halus (`path` melengkung), helai ahoge imut di puncak kepala, dan PITA KILAU RAMBUT (hair shine highlight lengkung warna terang `opacity="0.55"`). Untuk siswi berhijab: hijab pastel lembut mengalir dengan lipatan cel-shading & pin kecil manis.',
      '- PAKAIAN & CEL-SHADING: seragam sekolah Indonesia (Putih–Merah SD / Putih–Biru SMP / Putih–Abu SMA) atau pakaian sesuai konteks dengan kerah, dasi/badge saku, dan bayangan cel-shading 2 tingkat (warna dasar + sisi bayangan lebih gelap tipis).',
      '- EMOTE & EFEK ANIME: tambahkan elemen emote di dekat karakter sesuai emosi panel (bintang sparkle 4-ujung kuning `#fde047`, tetesan keringat biru langit, tanda `!`/`?`, hati kecil, garis semangat/puff asap imut).',
      `- LATAR ANIME PASTEL: gradasi langit/dinding pastel harmonis (\`linearGradient\`/\`radialGradient\`), awan fluffy melengkung, bintik bokeh cahaya lembut, sinar matahari diagonal (\`opacity="0.22"\`), dan bayangan elips lembut di bawah kaki karakter (\`opacity="0.18"\`).`,
      isComicPanel
        ? '- JANGAN menulis dialog/balon kata di dalam SVG panel komik (dialog tampil rapi di luar gambar). Fokus penuh pada ilustrasi karakter anime chibi & properti adegan!'
        : '- Jika ada label konsep IPA/Matematika/materi, buat label pill membulat mungil yang bersih berbahasa Indonesia agar mudah dibaca (maks 4–5 label singkat).',
    ];
  }

  if (style === 'anime') {
    return [
      'GAYA VISUAL WAJIB: ANIME / MANGA EDUKASI JEPANG YANG DINAMIS, HIDUP & BERKARAKTER.',
      `- Lineart tegas berwarna gelap lembut (${outlineSpec}) dengan detail lekuk kain & rambut.`,
      '- PROPORSI ANIME: proporsi remaja anime (3.5–4 kepala), dagu sedikit tirus halus, leher proporsional, postur aktif (menunjuk, mengamati, membawa buku/alat eksperimen, melambai).',
      '- MATA ANIME DETAIL: bulu mata atas tegas melengkung, sklera berbayang atas, iris bergradasi vertikal (`linearGradient`), pupil tajam, 2 highlight putih kontras untuk kesan hidup.',
      '- RAMBUT & HIJAB BERALUN: helaian rambut berlapis (`path` kurva dinamis) dengan pita kilau anime (halo highlight) & bayangan rambut. Hijab digambar dengan lipatan kain lembut yang realistis ala anime.',
      '- CEL-SHADING & RIM LIGHT: dua tingkat warna tegas pada pakaian/wajah/objek (base + shadow) ditambah highlight cahaya tepi tipis hangat (rim light) dari arah matahari/jendela.',
      '- LATAR SINEMATIK ANIME: gradasi langit pagi/siang/senja yang indah (`linearGradient`), awan berlapis cerah, sinar cahaya diagonal, bokeh lembut, dan garis fokus/kecepatan manga tipis untuk momen kaget atau seru.',
      '- Emote manga ringan (sparkle, `!`, `?`, tetes keringat) untuk memperkuat ekspresi.',
      isComicPanel
        ? '- JANGAN menulis dialog/balon kata di dalam SVG panel komik (dialog tampil rapi di luar gambar).'
        : '- Label konsep Indonesia (jika diperlukan) singkat, rapi, menggunakan kapsul putih semi-transparan agar ilustrasi tetap dominan.',
    ];
  }

  return [
    'GAYA VISUAL: Ilustrasi vektor flat-design edukasi modern yang rapi, berwarna harmonis, dan jelas secara konseptual.',
    `- Gunakan outline rapi tipis (${outlineSpec}), bentuk geometris halus, bayangan lembut, dan label bahasa Indonesia singkat yang mudah dibaca (font-family="system-ui,sans-serif").`,
    isComicPanel
      ? '- JANGAN menggambar balon kata / teks dialog di dalam SVG.'
      : '- Susun komposisi diagram/ilustrasi seimbang dan informatif.',
  ];
}

async function callCreativeSvgGemini(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['interactions']['create']>[0],
  preferredThinking: 'low' | 'medium' = 'low',
) {
  const { model: _m, generation_config: _g, ...rest } = params as Record<string, unknown>;
  const attempts: Array<Record<string, unknown>> = [
    { model: 'gemini-helium', generation_config: { thinking_level: preferredThinking } },
    { model: 'gemini-helium', generation_config: { thinking_level: 'minimal' } },
  ];
  let lastErr: unknown = null;
  for (const attempt of attempts) {
    try {
      const interaction = await ai.interactions.create({
        ...rest,
        ...attempt,
        store: false,
      } as Parameters<GoogleGenAI['interactions']['create']>[0]);
      if (interaction && String((interaction as { output_text?: string }).output_text || '').trim()) {
        return interaction as { output_text?: string };
      }
      lastErr = new Error(`Model ${String(attempt.model)} mengembalikan respons kosong.`);
    } catch (err) {
      lastErr = err;
      const e = err as { status?: number; message?: string };
      const raw = String(e?.message || '');
      if (Number(e?.status) === 401 || Number(e?.status) === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(raw)) {
        throw err;
      }
      console.warn(`Creative SVG attempt failed (${String(attempt.model)}):`, raw.slice(0, 180));
    }
  }
  throw lastErr || new Error('Layanan Gemini AI tidak mengembalikan ilustrasi.');
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Timeout setelah ${Math.round(ms / 1000)} detik (${label}).`)),
          ms,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callAccurateGemini(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['interactions']['create']>[0],
  timeoutMs = 95000,
  preferFast = false,
) {
  const { model: _m, generation_config: _g, ...rest } = params as Record<string, unknown>;
  const attempts: Array<{ config: Record<string, unknown>; ms: number }> = preferFast
    ? [
        {
          config: { model: 'gemini-3.5-flash-lite' },
          ms: Math.min(timeoutMs, 50000),
        },
        {
          config: { model: 'gemini-helium', generation_config: { thinking_level: 'minimal' } },
          ms: Math.min(timeoutMs, 80000),
        },
      ]
    : [
        {
          config: { model: 'gemini-helium', generation_config: { thinking_level: 'minimal' } },
          ms: timeoutMs,
        },
        {
          config: { model: 'gemini-3.5-flash-lite' },
          ms: Math.min(timeoutMs, 50000),
        },
      ];
  let lastErr: unknown = null;
  for (const { config, ms } of attempts) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          ...rest,
          ...config,
          store: false,
        } as Parameters<GoogleGenAI['interactions']['create']>[0]),
        ms,
        String(config.model),
      );
      if (interaction && String((interaction as { output_text?: string }).output_text || '').trim()) {
        return interaction as { output_text?: string };
      }
      lastErr = new Error(`Model ${String(config.model)} mengembalikan respons kosong.`);
    } catch (err) {
      lastErr = err;
      const e = err as { status?: number; message?: string };
      const raw = String(e?.message || '');
      if (Number(e?.status) === 401 || Number(e?.status) === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(raw)) {
        throw err;
      }
      console.warn(`Accurate Gemini attempt failed (${String(config.model)}):`, raw.slice(0, 180));
    }
  }
  throw lastErr || new Error('Layanan Gemini AI tidak mengembalikan hasil.');
}

function getFileExt(fileName: string): string {
  const parts = fileName.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function isValidYmd(v: unknown): string {
  if (typeof v !== 'string') return '';
  const trimmed = v.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

function formatSpreadsheetCellValue(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'object') {
    if ('result' in value && value.result !== undefined) {
      return formatSpreadsheetCellValue(value.result as ExcelJS.CellValue);
    }
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || '').join('');
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text;
    }
    return '';
  }
  return String(value);
}

function escapeCsvCell(text: string): string {
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

async function extractSpreadsheetText(buffer: Buffer): Promise<{ text: string; sheetCount: number }> {
  // Detect legacy binary .xls (OLE2 compound document header) which ExcelJS does not parse
  if (
    buffer.length >= 4 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0
  ) {
    throw new Error(
      'Format Excel lama (.xls) belum didukung langsung. Simpan ulang file ke format .xlsx, .csv, atau PDF lalu unggah kembali.',
    );
  }

  const workbook = new ExcelJS.Workbook();
  // ExcelJS expects a Node Buffer / ArrayBuffer compatible type
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

  const sections: string[] = [];
  workbook.worksheets.forEach((sheet, idx) => {
    const lines: string[] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const vals: string[] = [];
      const colCount = Math.max(row.cellCount, row.actualCellCount);
      for (let c = 1; c <= colCount; c += 1) {
        const raw = formatSpreadsheetCellValue(row.getCell(c).value).replace(/\r?\n/g, ' ').trim();
        vals.push(escapeCsvCell(raw));
      }
      if (vals.some((v) => v !== '' && v !== '""')) {
        lines.push(vals.join(','));
      }
    });
    const csv = lines.join('\n');
    if (csv.trim()) {
      sections.push(`=== SHEET ${idx + 1}: ${sheet.name} ===\n${csv.slice(0, 12000)}`);
    }
  });

  return {
    text: sections.join('\n\n').slice(0, 48000),
    sheetCount: workbook.worksheets.length,
  };
}

interface CalendarAnalysisPayload {
  fileName: string;
  mimeType: string;
  base64Data: string;
  academicYearHint: string;
  semesterHint: string;
}

type CalendarJobResult =
  | { ok: true; statusCode: 200; data: Record<string, unknown> }
  | { ok: false; statusCode: number; error: string };

interface CalendarJobRecord {
  id: string;
  ownerUid?: string;
  status: 'processing' | 'done' | 'error';
  stageMessage?: string;
  createdAt: number;
  finishedAt?: number;
  statusCode?: number;
  data?: Record<string, unknown>;
  error?: string;
}

const CALENDAR_JOBS = new Map<string, CalendarJobRecord>();
const CALENDAR_JOB_TTL_MS = 15 * 60 * 1000;
const MAX_CALENDAR_JOBS = 30;

const SCHEDULE_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Judul jadwal pelajaran sekolah bila tertulis' },
    academicYear: { type: 'string', description: 'Contoh: 2026/2027' },
    semester: { type: 'string', enum: ['Ganjil', 'Genap'] },
    breakTimes: {
      type: 'string',
      description: 'Ringkasan jam istirahat bila tertulis, contoh: Istirahat 1: 09:30-09:45',
    },
    summary: { type: 'string', description: 'Ringkasan singkat hasil pembacaan jadwal sekolah' },
    warnings: { type: 'array', items: { type: 'string' } },
    slots: {
      type: 'array',
      description: 'Daftar semua slot pelajaran per kelas dan guru dengan kunci ringkas.',
      items: {
        type: 'object',
        properties: {
          d: { type: 'integer', description: 'Hari: 1=Senin, 2=Selasa, 3=Rabu, 4=Kamis, 5=Jumat, 6=Sabtu' },
          p: { type: 'string', description: 'Label jam pelajaran, contoh: Jam 1 atau Jam 1-2' },
          st: { type: 'string', description: 'Jam mulai HH:mm (24 jam)' },
          et: { type: 'string', description: 'Jam selesai HH:mm (24 jam)' },
          s: { type: 'string', description: 'Nama mata pelajaran' },
          c: { type: 'string', description: 'Nama kelas, contoh: VII-A, VIII-B, IX-1' },
          t: { type: 'string', description: 'Nama guru pengampu bila tertulis' },
          r: { type: 'string', description: 'Ruang/lab bila tertulis' },
          jp: { type: 'integer', description: 'Jumlah JP slot ini (minimal 1)' },
        },
        required: ['d', 'p', 's', 'c'],
      },
    },
  },
  required: ['summary', 'slots', 'warnings'],
};

interface ScheduleAnalysisPayload {
  fileName: string;
  mimeType: string;
  base64Data: string;
  extractedText: string;
  academicYearHint: string;
  semesterHint: string;
  titleHint: string;
}

const SCHEDULE_JOBS = new Map<string, CalendarJobRecord>();

function pruneScheduleJobs() {
  const now = Date.now();
  for (const [id, job] of SCHEDULE_JOBS.entries()) {
    if (now - job.createdAt > CALENDAR_JOB_TTL_MS) {
      SCHEDULE_JOBS.delete(id);
    }
  }
  if (SCHEDULE_JOBS.size > MAX_CALENDAR_JOBS) {
    const oldest = Array.from(SCHEDULE_JOBS.entries()).sort(
      (a, b) => a[1].createdAt - b[1].createdAt,
    );
    while (SCHEDULE_JOBS.size > MAX_CALENDAR_JOBS && oldest.length > 0) {
      const [removeId] = oldest.shift()!;
      SCHEDULE_JOBS.delete(removeId);
    }
  }
}

function normalizeHmTime(v: unknown, fallback = ''): string {
  if (typeof v !== 'string') return fallback;
  const trimmed = v.trim().replace('.', ':');
  const m = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fallback;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function normalizeScheduleResult(
  parsed: Record<string, unknown>,
  hints: { academicYearHint: string; semesterHint: string; titleHint: string },
): Record<string, unknown> {
  const nowStamp = Date.now().toString(36);
  const rawSlots = Array.isArray(parsed.slots) ? parsed.slots : [];
  const slots = rawSlots
    .slice(0, 600)
    .map((item, idx) => {
      const obj = (item || {}) as Record<string, unknown>;
      const dayRaw = Number(obj.d ?? obj.dayOfWeek ?? 1);
      const dayOfWeek = Number.isFinite(dayRaw) ? Math.min(6, Math.max(1, Math.round(dayRaw))) : 1;
      const subject = String(obj.s ?? obj.subject ?? '').trim().slice(0, 120);
      const className = String(obj.c ?? obj.className ?? '').trim().slice(0, 80);
      if (!subject || !className) return null;
      const teacherName = String(obj.t ?? obj.teacherName ?? '').trim().slice(0, 120);
      const room = String(obj.r ?? obj.room ?? '').trim().slice(0, 80);
      const periodLabel = String(obj.p ?? obj.periodLabel ?? `Jam ${idx + 1}`).trim().slice(0, 60) || 'Jam 1';
      const startTime = normalizeHmTime(obj.st ?? obj.startTime, '07:30');
      const endTime = normalizeHmTime(obj.et ?? obj.endTime, startTime);
      const jpRaw = Number(obj.jp ?? 1);
      const jp = Number.isFinite(jpRaw) && jpRaw >= 1 ? Math.min(12, Math.round(jpRaw)) : 1;
      return {
        id: `sl_ai_${nowStamp}_${idx}`,
        dayOfWeek,
        periodLabel,
        startTime,
        endTime,
        subject,
        className,
        ...(teacherName ? { teacherName } : {}),
        ...(room ? { room } : {}),
        jp,
      };
    })
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  const classSet = new Set<string>();
  const teacherSet = new Set<string>();
  for (const sl of slots) {
    if (sl.className) classSet.add(sl.className);
    if (sl.teacherName) teacherSet.add(sl.teacherName);
  }
  const detectedClasses = Array.from(classSet).sort((a, b) => a.localeCompare(b, 'id'));
  const detectedTeachers = Array.from(teacherSet).sort((a, b) => a.localeCompare(b, 'id'));

  const semRaw = String(parsed.semester ?? hints.semesterHint ?? 'Ganjil');
  const semester = semRaw === 'Genap' ? 'Genap' : 'Ganjil';
  const rawWarnings = Array.isArray(parsed.warnings) ? parsed.warnings : [];
  const warnings = rawWarnings
    .map((w) => String(w ?? '').trim().slice(0, 260))
    .filter(Boolean)
    .slice(0, 30);

  return {
    title:
      String(parsed.title ?? hints.titleHint ?? '').trim().slice(0, 160) ||
      `Jadwal Pelajaran ${String(parsed.academicYear ?? hints.academicYearHint ?? '').trim()} (${semester})`.trim(),
    academicYear: String(parsed.academicYear ?? hints.academicYearHint ?? '').trim().slice(0, 20),
    semester,
    breakTimes: String(parsed.breakTimes ?? '').trim().slice(0, 240),
    summary: String(parsed.summary ?? '').trim().slice(0, 900),
    warnings,
    slots,
    detectedClasses,
    detectedTeachers,
  };
}

function parseScheduleRequestBody(body: Record<string, unknown>): {
  ok: true;
  payload: ScheduleAnalysisPayload;
  rawBuffer: Buffer;
  ext: string;
} | { ok: false; statusCode: number; error: string } {
  const fileName = String(body.fileName ?? '').trim().slice(0, 200);
  const mimeType = String(body.mimeType ?? '').trim().slice(0, 120);
  const base64Data =
    typeof body.base64Data === 'string' && body.base64Data.trim()
      ? body.base64Data.trim()
      : typeof body.fileBase64 === 'string'
        ? body.fileBase64.trim()
        : '';
  const extractedText =
    typeof body.extractedText === 'string' ? body.extractedText.trim().slice(0, 60000) : '';
  const academicYearHint = String(body.academicYearHint ?? '').trim().slice(0, 20);
  const semesterHint = String(body.semesterHint ?? '').trim().slice(0, 20);
  const titleHint = String(body.titleHint ?? '').trim().slice(0, 160);

  if (!fileName || (!base64Data && !extractedText)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Dokumen jadwal tidak lengkap. Silakan pilih ulang file jadwal sekolah.',
    };
  }

  const ext = getFileExt(fileName);
  const allowedScheduleExts = new Set([...ALLOWED_EXTS, 'xml']);
  if (!allowedScheduleExts.has(ext)) {
    return {
      ok: false,
      statusCode: 415,
      error: `Format file ".${ext || '?'}" tidak didukung. Gunakan XML, PDF, DOCX, XLSX, XLS, CSV, JPG, atau PNG.`,
    };
  }

  const rawBuffer = base64Data ? Buffer.from(base64Data, 'base64') : Buffer.alloc(0);
  if (!extractedText && rawBuffer.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Isi file jadwal kosong atau rusak. Silakan unggah ulang dokumen.',
    };
  }
  if (rawBuffer.length > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      statusCode: 413,
      error: 'Ukuran file melebihi batas maksimal 10 MB.',
    };
  }

  return {
    ok: true,
    payload: {
      fileName,
      mimeType,
      base64Data,
      extractedText,
      academicYearHint,
      semesterHint,
      titleHint,
    },
    rawBuffer,
    ext,
  };
}

const SCHEDULE_DAY_NAMES: Record<number, string> = {
  1: 'SENIN',
  2: 'SELASA',
  3: 'RABU',
  4: 'KAMIS',
  5: 'JUMAT',
  6: 'SABTU',
};

const SCHEDULE_META_SCHEMA = {
  type: 'object',
  properties: {
    layoutType: {
      type: 'string',
      enum: ['matrix_coded', 'matrix_text', 'list'],
      description:
        'matrix_coded jika tabel matriks kolom=kelas dan sel berisi kode (misal 24-D, 8/6/22-A, 12-BK) dengan legenda di bawah/samping; matrix_text jika tabel matriks kolom=kelas berisi teks langsung; list jika format daftar baris per sesi.',
    },
    title: { type: 'string' },
    academicYear: { type: 'string', description: 'Contoh: 2026/2027' },
    semester: { type: 'string', enum: ['Ganjil', 'Genap'] },
    breakTimes: { type: 'string' },
    summary: { type: 'string' },
    classes: {
      type: 'array',
      description: 'Daftar semua nama kolom kelas persis dari kiri ke kanan (contoh: VII.1, VII.2, ... IX.4).',
      items: { type: 'string' },
    },
    activeDays: {
      type: 'array',
      description: 'Semua hari yang ada dalam dokumen jadwal (1=Senin, 2=Selasa, 3=Rabu, 4=Kamis, 5=Jumat, 6=Sabtu).',
      items: { type: 'integer' },
    },
    teacherLegend: {
      type: 'array',
      description: 'Semua entri legenda kode guru (code -> name lengkap beserta gelar).',
      items: {
        type: 'object',
        properties: {
          code: { type: 'string' },
          name: { type: 'string' },
        },
        required: ['code', 'name'],
      },
    },
    subjectLegend: {
      type: 'array',
      description: 'Semua entri legenda kode mata pelajaran (code -> nama mata pelajaran).',
      items: {
        type: 'object',
        properties: {
          code: { type: 'string' },
          name: { type: 'string' },
        },
        required: ['code', 'name'],
      },
    },
    warnings: { type: 'array', items: { type: 'string' } },
  },
  required: ['layoutType', 'summary', 'classes', 'activeDays', 'teacherLegend', 'subjectLegend', 'warnings'],
};

const SCHEDULE_DAY_MATRIX_SCHEMA = {
  type: 'object',
  properties: {
    dayOfWeek: { type: 'integer' },
    rows: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          p: { type: 'string', description: 'Nomor/label jam pada kolom JAM (contoh: 1, 2, 3, atau -)' },
          st: { type: 'string', description: 'Jam mulai HH:mm (24 jam)' },
          et: { type: 'string', description: 'Jam selesai HH:mm (24 jam)' },
          isBreak: {
            type: 'boolean',
            description:
              'true HANYA bila seluruh baris adalah kegiatan non-KBM (UPACARA BENDERA, SENAM PAGI, IMTAK, LITERASI NUMERASI, ISTIRAHAT, ISTIRAHAT JUMAT).',
          },
          cells: {
            type: 'array',
            description:
              'Array teks sel persis satu per satu dari kiri ke kanan sesuai urutan classes. Gunakan "" jika sel kosong atau baris non-KBM.',
            items: { type: 'string' },
          },
        },
        required: ['p', 'st', 'et', 'isBreak', 'cells'],
      },
    },
    warnings: { type: 'array', items: { type: 'string' } },
  },
  required: ['dayOfWeek', 'rows', 'warnings'],
};

function safeParseJsonObj(raw: string): Record<string, unknown> | null {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

const NON_TEACHING_RE = /^(?:upacara|senam|imtak|imtaq|literasi|numerasi|istirahat|sholat|shalat|kultum|apel|kokurikuler|-\s*$|kosong$|libur$)/i;

function decodeMatrixCell(
  rawCell: string,
  layoutType: string,
  teacherMap: Map<string, string>,
  subjectMap: Map<string, string>,
  unmappedCodes: Set<string>,
): { subject: string; teacherName: string } | null {
  const text = rawCell.replace(/\s+/g, ' ').trim();
  if (!text || text === '-' || text === '—' || NON_TEACHING_RE.test(text)) return null;

  // Format KodeGuru-KodeMapel, e.g. "24-D", "8/6/22-A", "5/25-A", "12-BK"
  const compact = text.replace(/\s+/g, '');
  const codedMatch = compact.match(/^(\d+(?:[/,]\d+)*)-([A-Za-z0-9]+)$/);
  if (codedMatch && (layoutType === 'matrix_coded' || teacherMap.size > 0 || subjectMap.size > 0)) {
    const teacherCodes = codedMatch[1].split(/[/,]/).filter(Boolean);
    const subjCode = codedMatch[2].toUpperCase();
    const subjName = subjectMap.get(subjCode);
    if (!subjName) unmappedCodes.add(`Mapel:${subjCode}`);

    const resolvedTeachers = teacherCodes.map((code) => {
      const found = teacherMap.get(code);
      if (!found) {
        unmappedCodes.add(`Guru:${code}`);
        return `Guru #${code}`;
      }
      return found;
    });

    return {
      subject: subjName || subjCode,
      teacherName: resolvedTeachers.join(' / '),
    };
  }

  // Fallback text matrix cell (e.g. "Matematika | Budi" or "IPA - Ibu Susi" or "Matematika")
  if (text.includes('|')) {
    const [subj, tch] = text.split('|').map((x) => x.trim());
    return subj ? { subject: subj.slice(0, 120), teacherName: (tch || '').slice(0, 160) } : null;
  }
  const parenMatch = text.match(/^(.+?)\s*\(([^)]+)\)$/);
  if (parenMatch) {
    return {
      subject: parenMatch[1].trim().slice(0, 120),
      teacherName: parenMatch[2].trim().slice(0, 160),
    };
  }
  return { subject: text.slice(0, 120), teacherName: '' };
}

function formatPeriodRange(labels: string[]): string {
  const cleaned = labels.map((l) => l.replace(/^jam\s*/i, '').trim()).filter(Boolean);
  if (cleaned.length === 0) return 'Jam 1';
  if (cleaned.length === 1) return /^jam/i.test(labels[0]) ? labels[0] : `Jam ${cleaned[0]}`;
  return `Jam ${cleaned[0]}–${cleaned[cleaned.length - 1]}`;
}

interface RawMatrixSlot {
  dayOfWeek: number;
  segmentId: number;
  periodLabel: string;
  startTime: string;
  endTime: string;
  subject: string;
  className: string;
  teacherName: string;
  jp: number;
}

function mergeConsecutiveMatrixSlots(items: RawMatrixSlot[]): Array<{
  id: string;
  dayOfWeek: number;
  periodLabel: string;
  startTime: string;
  endTime: string;
  subject: string;
  className: string;
  teacherName?: string;
  jp: number;
}> {
  const nowStamp = Date.now().toString(36);
  const byClassDay = new Map<string, RawMatrixSlot[]>();
  for (const item of items) {
    const key = `${item.dayOfWeek}__${item.className}`;
    const arr = byClassDay.get(key) || [];
    arr.push(item);
    byClassDay.set(key, arr);
  }

  const merged: Array<{
    id: string;
    dayOfWeek: number;
    periodLabel: string;
    startTime: string;
    endTime: string;
    subject: string;
    className: string;
    teacherName?: string;
    jp: number;
  }> = [];

  let counter = 0;
  for (const arr of byClassDay.values()) {
    let cur: (RawMatrixSlot & { labels: string[] }) | null = null;
    for (const s of arr) {
      if (
        cur &&
        cur.segmentId === s.segmentId &&
        cur.subject === s.subject &&
        cur.teacherName === s.teacherName &&
        (cur.endTime === s.startTime || !cur.endTime || !s.startTime)
      ) {
        cur.endTime = s.endTime || cur.endTime;
        cur.jp += s.jp;
        cur.labels.push(s.periodLabel);
      } else {
        if (cur) {
          merged.push({
            id: `sl_ai_${nowStamp}_${counter++}`,
            dayOfWeek: cur.dayOfWeek,
            periodLabel: formatPeriodRange(cur.labels),
            startTime: cur.startTime,
            endTime: cur.endTime || cur.startTime,
            subject: cur.subject,
            className: cur.className,
            ...(cur.teacherName ? { teacherName: cur.teacherName } : {}),
            jp: Math.min(12, cur.jp),
          });
        }
        cur = { ...s, labels: [s.periodLabel] };
      }
    }
    if (cur) {
      merged.push({
        id: `sl_ai_${nowStamp}_${counter++}`,
        dayOfWeek: cur.dayOfWeek,
        periodLabel: formatPeriodRange(cur.labels),
        startTime: cur.startTime,
        endTime: cur.endTime || cur.startTime,
        subject: cur.subject,
        className: cur.className,
        ...(cur.teacherName ? { teacherName: cur.teacherName } : {}),
        jp: Math.min(12, cur.jp),
      });
    }
  }

  return merged
    .sort((a, b) =>
      a.dayOfWeek !== b.dayOfWeek
        ? a.dayOfWeek - b.dayOfWeek
        : a.startTime.localeCompare(b.startTime) || a.className.localeCompare(b.className, 'id', { numeric: true }),
    )
    .slice(0, 600);
}

function collectIndividualTeachers(slots: Array<{ teacherName?: string }>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of slots) {
    if (!s.teacherName) continue;
    s.teacherName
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
  }
  return out.sort((a, b) => a.localeCompare(b, 'id'));
}

const COMPACT_FULL_SCHEDULE_SCHEMA = {
  type: 'object',
  properties: {
    layoutType: { type: 'string', enum: ['matrix_coded', 'matrix_text', 'list'] },
    title: { type: 'string' },
    academicYear: { type: 'string' },
    semester: { type: 'string', enum: ['Ganjil', 'Genap'] },
    breakTimes: { type: 'string' },
    classes: { type: 'array', items: { type: 'string' } },
    expectedDays: {
      type: 'array',
      description: 'Nomor hari yang ada pada jadwal (1=Senin, 2=Selasa, 3=Rabu, 4=Kamis, 5=Jumat, 6=Sabtu)',
      items: { type: 'integer' },
    },
    teacherLegend: {
      type: 'array',
      description: 'Setiap entri berformat "KODE=NAMA GURU LENGKAP", contoh: "2=Zasnul Arifin, S.Pd."',
      items: { type: 'string' },
    },
    subjectLegend: {
      type: 'array',
      description: 'Setiap entri berformat "KODE=NAMA MAPEL", contoh: "A=PABP", "BK=BIMBINGAN KONSELING"',
      items: { type: 'string' },
    },
    matrixRows: {
      type: 'array',
      description:
        'SEMUA baris jadwal dari hari pertama sampai hari terakhir (Senin s.d. Sabtu), format string dipisah tanda | : DAY|JAM|MULAI|SELESAI|SEL1|SEL2|...|SEL_N. Untuk baris non-KBM (UPACARA/SENAM/IMTAK/LITERASI/ISTIRAHAT), tulis DAY|-|MULAI|SELESAI|BREAK.',
      items: { type: 'string' },
    },
    warnings: { type: 'array', items: { type: 'string' } },
  },
  required: ['layoutType', 'classes', 'expectedDays', 'teacherLegend', 'subjectLegend', 'matrixRows', 'warnings'],
};

const COMPACT_DAY_ROWS_SCHEMA = {
  type: 'object',
  properties: {
    rows: {
      type: 'array',
      description:
        'Baris jadwal HANYA untuk hari yang diminta, format pipe: DAY|JAM|MULAI|SELESAI|SEL1|SEL2|...|SEL_N. Untuk non-KBM/istirahat tulis DAY|-|MULAI|SELESAI|BREAK.',
      items: { type: 'string' },
    },
    warnings: { type: 'array', items: { type: 'string' } },
  },
  required: ['rows', 'warnings'],
};

function parseDayToken(raw: string): number {
  const s = raw.trim().toUpperCase();
  if (/^[1-6]$/.test(s)) return Number(s);
  if (s.startsWith('SEN')) return 1;
  if (s.startsWith('SEL')) return 2;
  if (s.startsWith('RAB')) return 3;
  if (s.startsWith('KAM')) return 4;
  if (s.startsWith('JUM')) return 5;
  if (s.startsWith('SAB')) return 6;
  return 0;
}

function parseLegendEntries(entries: unknown, upperKey: boolean): Map<string, string> {
  const map = new Map<string, string>();
  if (!Array.isArray(entries)) return map;
  for (const item of entries) {
    if (typeof item === 'string') {
      const idx = item.indexOf('=');
      const colonIdx = idx < 0 ? item.indexOf(':') : -1;
      const splitIdx = idx >= 0 ? idx : colonIdx;
      if (splitIdx <= 0) continue;
      let k = item.slice(0, splitIdx).trim();
      const v = item.slice(splitIdx + 1).trim();
      if (upperKey) k = k.toUpperCase();
      if (k && v) map.set(k, v);
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      let k = String(obj.code ?? '').trim();
      const v = String(obj.name ?? '').trim();
      if (upperKey) k = k.toUpperCase();
      if (k && v) map.set(k, v);
    }
  }
  return map;
}

interface ParsedPipeRow {
  dayNum: number;
  periodLabel: string;
  startTime: string;
  endTime: string;
  isBreak: boolean;
  cells: string[];
}

function parsePipeMatrixRow(line: string, defaultDay = 0): ParsedPipeRow | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const parts = trimmed.split('|').map((p) => p.trim());
  if (parts.length < 4) return null;

  let dayNum = parseDayToken(parts[0]);
  let offset = 1;
  if (!dayNum && defaultDay > 0) {
    dayNum = defaultDay;
    offset = 0;
  }
  if (dayNum < 1 || dayNum > 6) return null;

  const periodLabel = (parts[offset] || '').trim();
  const startTime = normalizeHmTime(parts[offset + 1] || '', '');
  const endTime = normalizeHmTime(parts[offset + 2] || '', startTime);
  const cells = parts.slice(offset + 3);
  const firstCell = (cells[0] || '').trim();
  const isBreak =
    /^BREAK$/i.test(firstCell) ||
    (cells.length <= 2 && NON_TEACHING_RE.test(firstCell)) ||
    /^(?:istirahat|upacara|senam|imtak|imtaq|literasi|numerasi)/i.test(periodLabel);

  return { dayNum, periodLabel, startTime, endTime, isBreak, cells };
}

async function executeScheduleAnalysis(
  ai: GoogleGenAI,
  payload: ScheduleAnalysisPayload,
  rawBuffer: Buffer,
  ext: string,
  onProgress?: (message: string) => void,
): Promise<CalendarJobResult> {
  const { fileName, mimeType, base64Data, extractedText, academicYearHint, semesterHint, titleHint } = payload;

  type InputBlock =
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'document'; mime_type: string; data: string };

  const sourceBlocks: InputBlock[] = [];

  if (extractedText) {
    sourceBlocks.push({
      type: 'text',
      text: `=== ISI DOKUMEN JADWAL (${fileName}) ===\n${extractedText.slice(0, 60000)}`,
    });
  } else if (ext === 'pdf') {
    sourceBlocks.push({ type: 'document', mime_type: 'application/pdf', data: base64Data });
  } else if (ext === 'jpg' || ext === 'jpeg' || ext === 'png') {
    const imgMime = ext === 'png' ? 'image/png' : 'image/jpeg';
    sourceBlocks.push({
      type: 'image',
      mime_type: mimeType.startsWith('image/') ? mimeType : imgMime,
      data: base64Data,
    });
  } else if (ext === 'docx') {
    const extracted = await mammoth.extractRawText({ buffer: rawBuffer });
    const text = (extracted.value || '').trim().slice(0, 60000);
    if (!text) {
      return {
        ok: false,
        statusCode: 422,
        error:
          'Dokumen DOCX tidak memiliki teks jadwal yang dapat dibaca (kemungkinan berupa gambar scan). Konversi ke PDF atau JPG lalu unggah ulang.',
      };
    }
    sourceBlocks.push({ type: 'text', text: `=== ISI TEKS DOCX (${fileName}) ===\n${text}` });
  } else if (ext === 'xlsx' || ext === 'xls') {
    const sheetRes = await extractSpreadsheetText(rawBuffer);
    if (!sheetRes.text.trim()) {
      return {
        ok: false,
        statusCode: 422,
        error: 'File spreadsheet jadwal tidak memiliki data yang dapat dibaca.',
      };
    }
    sourceBlocks.push({ type: 'text', text: sheetRes.text });
  } else if (ext === 'csv') {
    const csvText = rawBuffer.toString('utf-8').trim().slice(0, 60000);
    if (!csvText) {
      return {
        ok: false,
        statusCode: 422,
        error: 'File CSV jadwal kosong atau tidak terbaca.',
      };
    }
    sourceBlocks.push({ type: 'text', text: `=== ISI CSV (${fileName}) ===\n${csvText}` });
  } else if (ext === 'xml') {
    const xmlText = rawBuffer
      .toString('utf-8')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<\?xml[\s\S]*?\?>/gi, '')
      .replace(/>\s+</g, '>\n<')
      .trim()
      .slice(0, 60000);
    if (!xmlText) {
      return {
        ok: false,
        statusCode: 422,
        error: 'File XML jadwal kosong atau tidak terbaca.',
      };
    }
    sourceBlocks.push({ type: 'text', text: `=== ISI XML JADWAL (${fileName}) ===\n${xmlText}` });
  }

  // Stage 1: Single ultra-compact pass reading legend + ALL days (Senin-Sabtu) as pipe-delimited rows
  onProgress?.('Membaca legenda guru/mapel dan seluruh tabel jadwal (Senin–Sabtu)...');
  const fullPrompt = [
    `Dokumen Jadwal: ${fileName}`,
    titleHint ? `Judul dari Admin: ${titleHint}` : '',
    academicYearHint ? `Petunjuk Tahun Pelajaran: ${academicYearHint}` : '',
    semesterHint ? `Petunjuk Semester: ${semesterHint}` : '',
    'Ekstrak SELURUH jadwal sekolah dalam SATU respons JSON ultra-ringkas:',
    '- layoutType: "matrix_coded" jika sel berupa kode (24-D, 8/6/22-A, 12-BK), "matrix_text" jika matriks berisi teks langsung, atau "list" jika bukan matriks.',
    '- classes: SEMUA nama kolom kelas persis urut kiri-ke-kanan (misal: ["VII.1","VII.2",...,"IX.4"]).',
    '- expectedDays: SEMUA hari yang ada di tabel (1=Senin, 2=Selasa, 3=Rabu, 4=Kamis, 5=Jumat, 6=Sabtu).',
    '- teacherLegend: SEMUA kode guru format "KODE=NAMA LENGKAP", contoh: "2=Zasnul Arifin, S.Pd.".',
    '- subjectLegend: SEMUA kode mapel format "KODE=NAMA MAPEL", contoh: "A=PABP", "BK=BIMBINGAN KONSELING".',
    '- matrixRows: WAJIB ekstrak SEMUA hari dari Senin (1) sampai Sabtu (6) tanpa berhenti di Senin! Format tiap baris dipisah tanda | :',
    '  DAY|JAM|MULAI|SELESAI|SEL1|SEL2|...|SEL_N',
    '  Contoh KBM: "1|2|08:10|08:50|24-D|29-C|20-C|9-B|12-BK|17-D|15-C|27-I|8/6/22-A|2-I|2-I|7-E|13-D"',
    '  Contoh Non-KBM/Istirahat: "1|-|10:10|10:30|BREAK" (untuk UPACARA, SENAM, IMTAK, LITERASI, ISTIRAHAT).',
    '  Salin kode sel PERSIS apa adanya (perhatikan 8/6/22-A, 5/22/25-A, 12-BK, dll), biarkan "" jika sel kosong.',
  ]
    .filter(Boolean)
    .join('\n');

  const isTextSource = sourceBlocks.every((b) => b.type === 'text');
  const mainRes = await callAccurateGemini(
    ai,
    {
      model: isTextSource ? 'gemini-3.5-flash-lite' : 'gemini-helium',
      generation_config: { thinking_level: 'minimal' },
      system_instruction:
        'Anda adalah OCR matriks jadwal sekolah berkecepatan tinggi. Kembalikan format pipe-delimited yang sangat ringkas sehingga SELURUH hari (Senin, Selasa, Rabu, Kamis, Jumat, Sabtu) terbaca lengkap dalam satu respons tanpa terpotong. Jangan mengarang data.',
      input: [...sourceBlocks, { type: 'text', text: fullPrompt }],
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: COMPACT_FULL_SCHEDULE_SCHEMA,
      },
    },
    isTextSource ? 65000 : 95000,
    isTextSource,
  );

  const meta = safeParseJsonObj(mainRes.output_text || '');
  if (!meta) {
    return {
      ok: false,
      statusCode: 502,
      error: 'AI gagal membaca struktur file jadwal. Pastikan dokumen jelas dan terbaca.',
    };
  }

  const layoutType = String(meta.layoutType || 'matrix_coded');
  const classes = (Array.isArray(meta.classes) ? meta.classes : [])
    .map((c) => String(c ?? '').trim())
    .filter(Boolean);
  const rawExpected = Array.isArray(meta.expectedDays) ? meta.expectedDays : [1, 2, 3, 4, 5, 6];
  const expectedDays = Array.from(
    new Set(
      rawExpected
        .map((d) => Math.round(Number(d)))
        .filter((d) => Number.isFinite(d) && d >= 1 && d <= 6),
    ),
  ).sort((a, b) => a - b);
  const targetDays = expectedDays.length > 0 ? expectedDays : [1, 2, 3, 4, 5, 6];

  // Fallback for non-matrix list layout
  if (layoutType === 'list' || classes.length === 0) {
    onProgress?.('Mengekstrak daftar sesi jadwal...');
    const listRes = await callAccurateGemini(
      ai,
      {
        model: 'gemini-helium',
        generation_config: { thinking_level: 'minimal' },
        system_instruction:
          'Ekstrak seluruh slot jadwal pelajaran (hari 1=Senin..6=Sabtu) dengan kunci ringkas (d, p, st, et, s, c, t, r, jp).',
        input: [
          ...sourceBlocks,
          {
            type: 'text',
            text: `Ekstrak semua slot jadwal untuk seluruh hari (${targetDays.map((d) => SCHEDULE_DAY_NAMES[d]).join(', ')}).`,
          },
        ],
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SCHEDULE_ANALYSIS_SCHEMA,
        },
      },
      isTextSource ? 55000 : 80000,
      isTextSource,
    );
    const parsedList = safeParseJsonObj(listRes.output_text || '');
    if (!parsedList) {
      return {
        ok: false,
        statusCode: 502,
        error: 'Format hasil analisis jadwal belum lengkap. Coba unggah format Excel/CSV.',
      };
    }
    return {
      ok: true,
      statusCode: 200,
      data: normalizeScheduleResult(parsedList, { academicYearHint, semesterHint, titleHint }),
    };
  }

  const teacherMap = parseLegendEntries(meta.teacherLegend, false);
  const subjectMap = parseLegendEntries(meta.subjectLegend, true);

  const dayRowsMap = new Map<number, ParsedPipeRow[]>();
  const rawLines = Array.isArray(meta.matrixRows) ? meta.matrixRows : [];
  for (const line of rawLines) {
    if (typeof line !== 'string') continue;
    const parsed = parsePipeMatrixRow(line);
    if (!parsed) continue;
    const list = dayRowsMap.get(parsed.dayNum) || [];
    list.push(parsed);
    dayRowsMap.set(parsed.dayNum, list);
  }

  // Stage 2: ONLY if any expected day has zero teaching rows, fill ONLY those missing days concurrently!
  const missingDays = targetDays.filter((d) => {
    const rows = dayRowsMap.get(d) || [];
    return rows.filter((r) => !r.isBreak && r.cells.some((c) => c.trim().length > 0)).length === 0;
  });

  const dayWarnings: string[] = [];
  if (missingDays.length > 0) {
    const missingNames = missingDays.map((d) => SCHEDULE_DAY_NAMES[d]).join(', ');
    onProgress?.(`Melengkapi hari yang belum terbaca: ${missingNames}...`);
    await Promise.all(
      missingDays.map(async (dayNum) => {
        const dayName = SCHEDULE_DAY_NAMES[dayNum] || `HARI ${dayNum}`;
        try {
          const fillPrompt = [
            `Ekstrak HANYA baris jadwal hari **${dayName}** (day=${dayNum}).`,
            `Urutan kolom kelas (${classes.length} kolom): ${classes.join(' | ')}`,
            `Format tiap baris dipisah tanda | : ${dayNum}|JAM|MULAI|SELESAI|SEL1|SEL2|...|SEL_${classes.length}`,
            `Untuk baris non-KBM/istirahat tulis "${dayNum}|-|MULAI|SELESAI|BREAK". Kosongkan sel bila tidak ada kelas.`,
          ].join('\n');
          const res = await callAccurateGemini(
            ai,
            {
              model: 'gemini-helium',
              generation_config: { thinking_level: 'minimal' },
              system_instruction:
                'Salin persis semua baris kode sel pada hari yang diminta dalam format pipe-delimited ringkas.',
              input: [...sourceBlocks, { type: 'text', text: fillPrompt }],
              store: false,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: COMPACT_DAY_ROWS_SCHEMA,
              },
            },
            45000,
            isTextSource,
          );
          const pd = safeParseJsonObj(res.output_text || '');
          const lines = Array.isArray(pd?.rows) ? pd!.rows : [];
          const parsedRows: ParsedPipeRow[] = [];
          for (const ln of lines) {
            if (typeof ln !== 'string') continue;
            const pr = parsePipeMatrixRow(ln, dayNum);
            if (pr) parsedRows.push({ ...pr, dayNum });
          }
          if (parsedRows.length > 0) {
            dayRowsMap.set(dayNum, parsedRows);
          } else {
            dayWarnings.push(`${dayName}: tidak ada baris pelajaran yang terbaca.`);
          }
        } catch (err) {
          dayWarnings.push(
            `${dayName}: gagal dilengkapi (${err instanceof Error ? err.message.slice(0, 90) : 'timeout'}).`,
          );
        }
      }),
    );
  }

  onProgress?.('Memetakan kode guru/mapel dan menggabungkan blok JP...');
  const rawSlots: RawMatrixSlot[] = [];
  const unmappedCodes = new Set<string>();
  const daySlotCounts: string[] = [];

  for (const dayNum of targetDays) {
    const rows = dayRowsMap.get(dayNum) || [];
    let segmentId = 0;
    let dayTeachingCells = 0;

    for (let rIdx = 0; rIdx < rows.length; rIdx += 1) {
      const row = rows[rIdx];
      if (row.isBreak) {
        segmentId += 1;
        continue;
      }
      if (row.cells.length !== classes.length && row.cells.some((c) => c.trim().length > 0)) {
        dayWarnings.push(
          `${SCHEDULE_DAY_NAMES[dayNum]} (${row.periodLabel || row.startTime}): ${row.cells.length} kolom terbaca (seharusnya ${classes.length}).`,
        );
      }
      for (let cIdx = 0; cIdx < classes.length; cIdx += 1) {
        const rawCell = String(row.cells[cIdx] ?? '').trim();
        if (!rawCell) continue;
        const decoded = decodeMatrixCell(rawCell, layoutType, teacherMap, subjectMap, unmappedCodes);
        if (!decoded) continue;
        rawSlots.push({
          dayOfWeek: dayNum,
          segmentId,
          periodLabel: row.periodLabel || `${rIdx + 1}`,
          startTime: row.startTime || '07:30',
          endTime: row.endTime || row.startTime || '08:10',
          subject: decoded.subject,
          className: classes[cIdx],
          teacherName: decoded.teacherName,
          jp: 1,
        });
        dayTeachingCells += 1;
      }
    }
    daySlotCounts.push(`${SCHEDULE_DAY_NAMES[dayNum]}: ${dayTeachingCells} jam-kelas`);
  }

  const mergedSlots = mergeConsecutiveMatrixSlots(rawSlots);
  const detectedClasses = Array.from(new Set(mergedSlots.map((s) => s.className).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'id', { numeric: true }),
  );
  const detectedTeachers = collectIndividualTeachers(mergedSlots);

  const metaWarnings = (Array.isArray(meta.warnings) ? meta.warnings : [])
    .map((w) => String(w ?? '').trim().slice(0, 260))
    .filter(Boolean);
  if (unmappedCodes.size > 0) {
    dayWarnings.push(`Kode belum ada di legenda: ${Array.from(unmappedCodes).slice(0, 15).join(', ')}.`);
  }
  const allWarnings = [...metaWarnings, ...dayWarnings].slice(0, 30);

  const semRaw = String(meta.semester ?? semesterHint ?? 'Ganjil');
  const semester = semRaw === 'Genap' ? 'Genap' : 'Ganjil';
  const academicYear = String(meta.academicYear ?? academicYearHint ?? '').trim().slice(0, 20);
  const summaryText = `Berhasil membaca ${targetDays.length} hari (${daySlotCounts.join(', ')}), ${detectedClasses.length} kelas, dan ${detectedTeachers.length} guru (${mergedSlots.length} blok JP tergabung dari ${rawSlots.length} sesi).`;

  return {
    ok: true,
    statusCode: 200,
    data: {
      title:
        String(meta.title ?? titleHint ?? '').trim().slice(0, 160) ||
        `Jadwal Pelajaran ${academicYear} (${semester})`.trim(),
      academicYear,
      semester,
      breakTimes: String(meta.breakTimes ?? '').trim().slice(0, 240),
      summary: summaryText.slice(0, 900),
      warnings: allWarnings,
      slots: mergedSlots,
      detectedClasses,
      detectedTeachers,
    },
  };
}

function pruneCalendarJobs() {
  const now = Date.now();
  for (const [id, job] of CALENDAR_JOBS.entries()) {
    if (now - job.createdAt > CALENDAR_JOB_TTL_MS) {
      CALENDAR_JOBS.delete(id);
    }
  }
  if (CALENDAR_JOBS.size > MAX_CALENDAR_JOBS) {
    const oldest = Array.from(CALENDAR_JOBS.entries()).sort(
      (a, b) => a[1].createdAt - b[1].createdAt,
    );
    while (CALENDAR_JOBS.size > MAX_CALENDAR_JOBS && oldest.length > 0) {
      const [removeId] = oldest.shift()!;
      CALENDAR_JOBS.delete(removeId);
    }
  }
}

function parseCalendarRequestBody(body: Record<string, unknown>): {
  ok: true;
  payload: CalendarAnalysisPayload;
  rawBuffer: Buffer;
  ext: string;
} | { ok: false; statusCode: number; error: string } {
  const fileName = String(body.fileName ?? '').trim().slice(0, 200);
  const mimeType = String(body.mimeType ?? '').trim().slice(0, 120);
  const base64Data =
    typeof body.base64Data === 'string' && body.base64Data.trim()
      ? body.base64Data.trim()
      : typeof body.fileBase64 === 'string'
        ? body.fileBase64.trim()
        : '';
  const academicYearHint = String(body.academicYearHint ?? '').trim().slice(0, 20);
  const semesterHint = String(body.semesterHint ?? '').trim().slice(0, 20);

  if (!fileName || !base64Data) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Dokumen tidak lengkap. Silakan pilih ulang file Kalender Pendidikan.',
    };
  }

  const ext = getFileExt(fileName);
  if (!ALLOWED_EXTS.has(ext)) {
    return {
      ok: false,
      statusCode: 415,
      error: `Format file ".${ext || '?'}" tidak didukung. Gunakan PDF, DOCX, XLSX, XLS, CSV, JPG, atau PNG.`,
    };
  }

  const rawBuffer = Buffer.from(base64Data, 'base64');
  if (rawBuffer.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Isi file kosong atau rusak. Silakan unggah ulang dokumen.',
    };
  }
  if (rawBuffer.length > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      statusCode: 413,
      error: 'Ukuran file melebihi batas maksimal 10 MB.',
    };
  }

  return {
    ok: true,
    payload: { fileName, mimeType, base64Data, academicYearHint, semesterHint },
    rawBuffer,
    ext,
  };
}

async function executeCalendarAnalysis(
  ai: GoogleGenAI,
  payload: CalendarAnalysisPayload,
  rawBuffer: Buffer,
  ext: string,
): Promise<CalendarJobResult> {
  const { fileName, mimeType, base64Data, academicYearHint, semesterHint } = payload;

  const systemInstruction = [
    'Anda adalah AI Calendar Analyzer untuk EduLog Pro (Kurikulum Merdeka Indonesia).',
    'Tugas Anda HANYA membaca, mengekstrak, mengklasifikasikan tanggal/kegiatan, menandai konflik, dan menyebutkan bukti halaman/sheet sumber.',
    'DILARANG KERAS mengarang tanggal libur nasional, awal/akhir semester, atau kegiatan yang tidak tertulis di dokumen.',
    'Jika suatu tanggal tidak terbaca atau ambigu, kosongkan startDate/endDate ("") dan beri verificationStatus="needs_verification".',
    'Jika terdapat dua informasi tanggal yang saling bertentangan, beri verificationStatus="conflict" dan cantumkan di array conflicts.',
    'Gunakan impactLevel: "full" untuk libur penuh/ujian penuh yang meniadakan KBM reguler, "partial" untuk kegiatan sebagian hari, "none" untuk kegiatan yang tidak mengurangi JP.',
    'Jangan melakukan penghitungan jumlah minggu efektif atau total JP — perhitungan aritmetika dilakukan oleh mesin aplikasi.',
    'Seluruh deskripsi, ringkasan, konflik, dan peringatan wajib dalam Bahasa Indonesia baku dan ringkas.',
  ].join('\n');

  const basePrompt = [
    `Dokumen: ${fileName}`,
    academicYearHint ? `Petunjuk Tahun Pelajaran dari Admin: ${academicYearHint}` : '',
    semesterHint ? `Petunjuk Semester dari Admin: ${semesterHint}` : '',
    'Ekstrak seluruh informasi kalender pendidikan resmi dari dokumen ini ke dalam format JSON sesuai skema: instansi penerbit, wilayah, tahun pelajaran, rentang semester ganjil/genap, seluruh kegiatan (hari pertama masuk, hari belajar efektif, libur nasional, libur keagamaan, libur daerah, libur sekolah/semester, asesmen, ujian, kegiatan sekolah, pembagian rapor, kegiatan lainnya), konflik data, dan peringatan keterbacaan.',
  ]
    .filter(Boolean)
    .join('\n');

  type InputBlock =
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'document'; mime_type: string; data: string };

  const inputBlocks: InputBlock[] = [];
  let detectedPageCount = 0;

  if (ext === 'pdf') {
    inputBlocks.push({
      type: 'document',
      mime_type: 'application/pdf',
      data: base64Data,
    });
    inputBlocks.push({
      type: 'text',
      text: `${basePrompt}\nCatatan: PDF dapat berupa teks digital maupun hasil scan/gambar. Baca seluruh halaman secara visual dan cantumkan sourcePage (1-indexed).`,
    });
  } else if (ext === 'jpg' || ext === 'jpeg' || ext === 'png') {
    const imgMime = ext === 'png' ? 'image/png' : 'image/jpeg';
    detectedPageCount = 1;
    inputBlocks.push({
      type: 'image',
      mime_type: mimeType.startsWith('image/') ? mimeType : imgMime,
      data: base64Data,
    });
    inputBlocks.push({
      type: 'text',
      text: `${basePrompt}\nCatatan: Dokumen adalah gambar kalender pendidikan. Lakukan OCR teliti dan isi sourcePage = 1.`,
    });
  } else if (ext === 'docx') {
    const extracted = await mammoth.extractRawText({ buffer: rawBuffer });
    const text = (extracted.value || '').trim().slice(0, 48000);
    if (!text) {
      return {
        ok: false,
        statusCode: 422,
        error:
          'Dokumen DOCX tidak memiliki teks yang dapat dibaca (kemungkinan berisi gambar scan). Konversi ke PDF atau JPG lalu unggah ulang.',
      };
    }
    detectedPageCount = 1;
    inputBlocks.push({
      type: 'text',
      text: `${basePrompt}\n\n=== ISI TEKS DOKUMEN DOCX ===\n${text}`,
    });
  } else if (ext === 'xlsx' || ext === 'xls') {
    const sheetRes = await extractSpreadsheetText(rawBuffer);
    if (!sheetRes.text.trim()) {
      return {
        ok: false,
        statusCode: 422,
        error: 'File spreadsheet tidak memiliki sel teks/tanggal yang dapat dibaca.',
      };
    }
    detectedPageCount = sheetRes.sheetCount;
    inputBlocks.push({
      type: 'text',
      text: `${basePrompt}\nCatatan: Gunakan nomor urut sheet (1..${sheetRes.sheetCount}) sebagai nilai sourcePage.\n\n${sheetRes.text}`,
    });
  } else if (ext === 'csv') {
    const csvText = rawBuffer.toString('utf-8').trim().slice(0, 48000);
    if (!csvText) {
      return {
        ok: false,
        statusCode: 422,
        error: 'File CSV kosong atau tidak terbaca.',
      };
    }
    detectedPageCount = 1;
    inputBlocks.push({
      type: 'text',
      text: `${basePrompt}\n\n=== ISI CSV ===\n${csvText}`,
    });
  }

  // Use gemini-helium for high-accuracy structured extraction & OCR
  const interaction = await callFastGemini(ai, {
    model: 'gemini-helium',
        generation_config: { thinking_level: 'low' },
    system_instruction: systemInstruction,
    input: inputBlocks,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: CALENDAR_ANALYSIS_SCHEMA,
    },
  });

  const rawJson = (interaction.output_text || '').trim();
  if (!rawJson) {
    return {
      ok: false,
      statusCode: 502,
      error:
        'AI tidak mengembalikan hasil analisis. Silakan coba lagi atau periksa kualitas dokumen.',
    };
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawJson) as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      statusCode: 502,
      error:
        'Respons AI tidak dalam format struktur yang valid. Silakan coba analisis ulang.',
    };
  }

  const rawEvents = Array.isArray(parsed.events) ? parsed.events : [];
  const validCatSet = new Set<string>(CALENDAR_DETAIL_CATEGORIES);
  const nowStamp = Date.now().toString(36);
  const events = rawEvents.slice(0, 150).map((item, idx) => {
    const e = (item || {}) as Record<string, unknown>;
    const startDate = isValidYmd(e.startDate);
    const endDate = isValidYmd(e.endDate) || startDate;
    const catRaw = String(e.category ?? 'kegiatan_lainnya');
    const category = validCatSet.has(catRaw) ? catRaw : 'kegiatan_lainnya';
    const impactRaw = String(e.impactLevel ?? 'none');
    const impactLevel =
      impactRaw === 'full' || impactRaw === 'partial' ? impactRaw : 'none';
    const verifRaw = String(e.verificationStatus ?? 'needs_verification');
    const verificationStatus = !startDate
      ? 'needs_verification'
      : verifRaw === 'ok' || verifRaw === 'conflict' || verifRaw === 'needs_verification'
        ? verifRaw
        : 'needs_verification';
    const confNum = Number(e.confidence);
    const confidence = Number.isFinite(confNum)
      ? Math.max(0, Math.min(1, confNum))
      : 0.5;
    const pageNum = Number(e.sourcePage);
    const semRaw = String(e.semester ?? 'Tahunan');
    const semester =
      semRaw === 'Ganjil' || semRaw === 'Genap' ? semRaw : 'Tahunan';
    return {
      id: `ev_ai_${nowStamp}_${idx}`,
      name:
        String(e.name ?? `Kegiatan ${idx + 1}`).trim().slice(0, 140) ||
        `Kegiatan ${idx + 1}`,
      startDate,
      endDate: endDate && startDate && endDate < startDate ? startDate : endDate,
      category,
      description: String(e.description ?? '').trim().slice(0, 300),
      semester,
      sourcePage: Number.isFinite(pageNum) && pageNum > 0 ? Math.round(pageNum) : 0,
      sourceQuote: String(e.sourceQuote ?? '').trim().slice(0, 220),
      confidence,
      impactLevel,
      verificationStatus:
        confidence < 0.65 && verificationStatus === 'ok'
          ? 'needs_verification'
          : verificationStatus,
    };
  });

  const rawSemesters = Array.isArray(parsed.semesters) ? parsed.semesters : [];
  const semesters = rawSemesters
    .map((item) => {
      const s = (item || {}) as Record<string, unknown>;
      const sem = s.semester === 'Genap' ? 'Genap' : 'Ganjil';
      return {
        semester: sem,
        startDate: isValidYmd(s.startDate),
        endDate: isValidYmd(s.endDate),
      };
    })
    .filter((s) => s.startDate || s.endDate);

  const rawConflicts = Array.isArray(parsed.conflicts) ? parsed.conflicts : [];
  const conflicts = rawConflicts
    .slice(0, 30)
    .map((c, idx) => {
      const obj = (c || {}) as Record<string, unknown>;
      return {
        id: `cnf_${nowStamp}_${idx}`,
        message: String(obj.message ?? '').trim().slice(0, 300),
        eventIds: [] as string[],
        sourcePage: Number.isFinite(Number(obj.sourcePage))
          ? Math.round(Number(obj.sourcePage))
          : undefined,
      };
    })
    .filter((c) => c.message.length > 0);

  const rawWarnings = Array.isArray(parsed.warnings) ? parsed.warnings : [];
  const warnings = rawWarnings
    .map((w) => String(w ?? '').trim().slice(0, 250))
    .filter(Boolean)
    .slice(0, 25);

  return {
    ok: true,
    statusCode: 200,
    data: {
      issuerName: String(parsed.issuerName ?? '').trim().slice(0, 160),
      region: String(parsed.region ?? '').trim().slice(0, 120),
      academicYear: String(parsed.academicYear ?? academicYearHint).trim().slice(0, 20),
      schoolYearStart: isValidYmd(parsed.schoolYearStart),
      schoolYearEnd: isValidYmd(parsed.schoolYearEnd),
      pageCount:
        detectedPageCount ||
        (Number.isFinite(Number(parsed.pageCount)) && Number(parsed.pageCount) > 0
          ? Math.round(Number(parsed.pageCount))
          : 1),
      summary: String(parsed.summary ?? '').trim().slice(0, 1200),
      semesters,
      semesterSpans: semesters,
      events,
      conflicts,
      warnings,
    },
  };
}

function loadFirebaseProjectId(): string {
  try {
    const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: unknown };
      if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
        return parsed.projectId.trim();
      }
    }
  } catch {
    // Fallback to environment variables below
  }
  return String(process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '').trim();
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedFirebaseCerts: Record<string, string> = {};
let firebaseCertsExpiresAt = 0;
let firebaseCertsLastFetchedAt = 0;

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && now < firebaseCertsExpiresAt && Object.keys(cachedFirebaseCerts).length > 0) {
    return cachedFirebaseCerts;
  }
  if (forceRefresh && now - firebaseCertsLastFetchedAt < 30_000 && Object.keys(cachedFirebaseCerts).length > 0) {
    return cachedFirebaseCerts;
  }

  const resp = await fetch(FIREBASE_CERTS_URL, { signal: AbortSignal.timeout(8_000) });
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public certs (HTTP ${resp.status})`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = String(resp.headers.get('cache-control') || '');
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(86_400, Number(maxAgeMatch[1]))) : 3600;

  cachedFirebaseCerts = certs;
  firebaseCertsLastFetchedAt = now;
  firebaseCertsExpiresAt = now + maxAgeSec * 1000;
  return cachedFirebaseCerts;
}

function decodeJwtPart(segment: string): Record<string, unknown> | null {
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function verifyFirebaseIdToken(token: string): Promise<{ uid: string; email?: string } | null> {
  if (!FIREBASE_PROJECT_ID) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  const header = decodeJwtPart(headerB64);
  const payload = decodeJwtPart(payloadB64);
  if (!header || !payload) return null;

  if (header.alg !== 'RS256') return null;
  const kid = typeof header.kid === 'string' ? header.kid : '';
  if (!kid) return null;

  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  const nowSec = Math.floor(Date.now() / 1000);
  const exp = typeof payload.exp === 'number' ? payload.exp : NaN;
  const iat = typeof payload.iat === 'number' ? payload.iat : NaN;
  const authTime = typeof payload.auth_time === 'number' ? payload.auth_time : undefined;
  const uid = typeof payload.sub === 'string' ? payload.sub.trim() : '';

  if (payload.iss !== expectedIssuer) return null;
  if (payload.aud !== FIREBASE_PROJECT_ID) return null;
  if (!uid || uid.length > 128) return null;
  if (!Number.isFinite(exp) || exp <= nowSec) return null;
  if (!Number.isFinite(iat) || iat > nowSec + 60) return null;
  if (authTime !== undefined && (!Number.isFinite(authTime) || authTime > nowSec + 60)) return null;

  let certs = await getFirebasePublicCerts(false);
  let certPem = certs[kid];
  if (!certPem) {
    certs = await getFirebasePublicCerts(true);
    certPem = certs[kid];
  }
  if (!certPem) return null;

  try {
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
    const signature = Buffer.from(sigB64, 'base64url');
    const valid = crypto.verify('RSA-SHA256', signingInput, certPem, signature);
    if (!valid) return null;
  } catch {
    return null;
  }

  return {
    uid,
    email: typeof payload.email === 'string' ? payload.email : undefined,
  };
}

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_BUCKETS = new Map<string, number[]>();
let lastRateLimitPruneAt = 0;

function isRateLimited(key: string, maxRequests: number): boolean {
  const now = Date.now();
  if (now - lastRateLimitPruneAt > 60_000) {
    lastRateLimitPruneAt = now;
    for (const [k, timestamps] of RATE_LIMIT_BUCKETS.entries()) {
      const recent = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
      if (recent.length === 0) RATE_LIMIT_BUCKETS.delete(k);
      else RATE_LIMIT_BUCKETS.set(k, recent);
    }
  }
  const existing = RATE_LIMIT_BUCKETS.get(key) || [];
  const recent = existing.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= maxRequests) {
    RATE_LIMIT_BUCKETS.set(key, recent);
    return true;
  }
  recent.push(now);
  RATE_LIMIT_BUCKETS.set(key, recent);
  return false;
}

function getClientIp(req: express.Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.ip || req.socket?.remoteAddress || 'unknown';
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  // Explicit CORS allowlist for cross-origin static frontend (e.g. GitHub Pages)
  const extraOrigins = String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const allowedOrigins = new Set<string>([
    'https://smpntigagangga-hub.github.io',
    ...extraOrigins,
  ]);
  app.use('/api', async (req, res, next) => {
    const origin = String(req.headers.origin || '').replace(/\/+$/, '');
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    // Public read-only status probe (no AI execution, no user data)
    if (req.method === 'GET' && req.path === '/tp-atp/status') {
      next();
      return;
    }

    if (!FIREBASE_PROJECT_ID) {
      res.status(503).json({
        error: 'Konfigurasi autentikasi server belum lengkap. Silakan hubungi pengelola aplikasi.',
      });
      return;
    }

    const authHeader = String(req.headers.authorization || '').trim();
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const idToken = match ? match[1].trim() : '';
    if (!idToken) {
      res.status(401).json({
        error: 'Sesi login Google diperlukan untuk menggunakan fitur AI.',
      });
      return;
    }

    let verified: { uid: string; email?: string } | null = null;
    try {
      verified = await verifyFirebaseIdToken(idToken);
    } catch (err) {
      console.error('Firebase ID token verification error:', err);
      res.status(503).json({
        error: 'Gagal memverifikasi sesi login Google saat ini. Coba ulangi beberapa saat lagi.',
      });
      return;
    }
    if (!verified) {
      res.status(401).json({
        error: 'Sesi login Google tidak valid atau telah berakhir. Silakan masuk ulang.',
      });
      return;
    }

    res.locals.authUid = verified.uid;
    res.locals.authEmail = verified.email || '';

    const ip = getClientIp(req);
    const isPost = req.method === 'POST';
    const uidLimit = isPost ? 25 : 120;
    const ipLimit = isPost ? 40 : 180;
    const scope = isPost ? 'post' : 'get';

    if (
      isRateLimited(`${scope}:uid:${verified.uid}`, uidLimit) ||
      isRateLimited(`${scope}:ip:${ip}`, ipLimit)
    ) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan AI. Tunggu sebentar lalu coba lagi.',
      });
      return;
    }

    next();
  });

  // Async background job start (prevents HTTP 504 on large/scanned PDFs behind reverse proxies)
  app.post(
    '/api/calendar/analyze/start',
    express.json({ limit: '16mb' }),
    (req, res) => {
      const ai = createAiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Layanan AI Calendar Analyzer belum dikonfigurasi pada server ini (GEMINI_API_KEY belum tersedia). Anda tetap dapat memasukkan dan menghitung kalender secara manual.',
        });
        return;
      }

      const parsedReq = parseCalendarRequestBody((req.body || {}) as Record<string, unknown>);
      if (!parsedReq.ok) {
        res.status(parsedReq.statusCode).json({ error: parsedReq.error });
        return;
      }

      pruneCalendarJobs();
      const jobId = crypto.randomUUID();
      const job: CalendarJobRecord = {
        id: jobId,
        ownerUid: String(res.locals.authUid || ''),
        status: 'processing',
        createdAt: Date.now(),
      };
      CALENDAR_JOBS.set(jobId, job);

      res.status(202).json({ jobId, status: 'processing' });

      // Run analysis asynchronously after sending HTTP 202
      executeCalendarAnalysis(ai, parsedReq.payload, parsedReq.rawBuffer, parsedReq.ext)
        .then((result) => {
          const current = CALENDAR_JOBS.get(jobId);
          if (!current) return;
          current.finishedAt = Date.now();
          if (result.ok) {
            current.status = 'done';
            current.statusCode = 200;
            current.data = result.data;
          } else {
            current.status = 'error';
            current.statusCode = result.statusCode;
            current.error = result.error;
          }
        })
        .catch((err) => {
          console.error('Calendar analyze background error:', err);
          const current = CALENDAR_JOBS.get(jobId);
          if (!current) return;
          current.finishedAt = Date.now();
          current.status = 'error';
          current.statusCode = 500;
          current.error =
            'Gagal menganalisis dokumen kalender dengan AI. Pastikan koneksi stabil dan file tidak rusak, lalu coba kembali.';
        });
    },
  );

  // Fast status polling endpoint (responds in <10ms)
  app.get('/api/calendar/analyze/status/:jobId', (req, res) => {
    pruneCalendarJobs();
    const job = CALENDAR_JOBS.get(req.params.jobId);
    if (!job) {
      res.status(404).json({
        error: 'Sesi analisis tidak ditemukan atau telah kedaluwarsa. Silakan ulangi analisis.',
      });
      return;
    }
    if (job.ownerUid && res.locals.authUid && job.ownerUid !== res.locals.authUid) {
      res.status(403).json({
        error: 'Anda tidak memiliki akses ke sesi analisis ini.',
      });
      return;
    }
    const elapsedMs = (job.finishedAt || Date.now()) - job.createdAt;
    if (job.status === 'processing') {
      res.json({ status: 'processing', elapsedMs });
      return;
    }
    if (job.status === 'done') {
      res.json({ status: 'done', elapsedMs, result: job.data });
      return;
    }
    res.json({
      status: 'error',
      elapsedMs,
      statusCode: job.statusCode || 500,
      error: job.error || 'Gagal menganalisis dokumen kalender.',
    });
  });

  // Async background job start for AI School Schedule Analyzer
  app.post(
    '/api/schedule/analyze/start',
    express.json({ limit: '16mb' }),
    (req, res) => {
      const ai = createAiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Layanan AI Analisis Jadwal belum dikonfigurasi pada server ini (GEMINI_API_KEY belum tersedia). Anda tetap dapat mengimpor Excel/CSV atau input manual.',
        });
        return;
      }

      const parsedReq = parseScheduleRequestBody((req.body || {}) as Record<string, unknown>);
      if (!parsedReq.ok) {
        res.status(parsedReq.statusCode).json({ error: parsedReq.error });
        return;
      }

      pruneScheduleJobs();
      const jobId = crypto.randomUUID();
      SCHEDULE_JOBS.set(jobId, {
        id: jobId,
        ownerUid: String(res.locals.authUid || ''),
        status: 'processing',
        stageMessage: 'Memulai analisis dokumen jadwal...',
        createdAt: Date.now(),
      });

      res.status(202).json({ jobId, status: 'processing', stageMessage: 'Memulai analisis dokumen jadwal...' });

      executeScheduleAnalysis(ai, parsedReq.payload, parsedReq.rawBuffer, parsedReq.ext, (msg) => {
        const cur = SCHEDULE_JOBS.get(jobId);
        if (cur && cur.status === 'processing') cur.stageMessage = msg;
      })
        .then((result) => {
          const current = SCHEDULE_JOBS.get(jobId);
          if (!current) return;
          current.finishedAt = Date.now();
          if (result.ok) {
            current.status = 'done';
            current.statusCode = 200;
            current.data = result.data;
          } else {
            current.status = 'error';
            current.statusCode = result.statusCode;
            current.error = result.error;
          }
        })
        .catch((err) => {
          console.error('Schedule analyze background error:', err);
          const formatted = formatGeminiErrorServer(err);
          const current = SCHEDULE_JOBS.get(jobId);
          if (!current) return;
          current.finishedAt = Date.now();
          current.status = 'error';
          current.statusCode = formatted.status;
          current.error = formatted.message;
        });
    },
  );

  app.get('/api/schedule/analyze/status/:jobId', (req, res) => {
    pruneScheduleJobs();
    const job = SCHEDULE_JOBS.get(req.params.jobId);
    if (!job) {
      res.status(404).json({
        error: 'Sesi analisis jadwal tidak ditemukan atau telah kedaluwarsa. Silakan ulangi analisis.',
      });
      return;
    }
    if (job.ownerUid && res.locals.authUid && job.ownerUid !== res.locals.authUid) {
      res.status(403).json({
        error: 'Anda tidak memiliki akses ke sesi analisis jadwal ini.',
      });
      return;
    }
    const elapsedMs = (job.finishedAt || Date.now()) - job.createdAt;
    if (job.status === 'processing') {
      res.json({ status: 'processing', elapsedMs, stageMessage: job.stageMessage || '' });
      return;
    }
    if (job.status === 'done') {
      res.json({ status: 'done', elapsedMs, result: job.data });
      return;
    }
    res.json({
      status: 'error',
      elapsedMs,
      statusCode: job.statusCode || 500,
      error: job.error || 'Gagal menganalisis dokumen jadwal sekolah.',
    });
  });

  app.post(
    '/api/schedule/analyze',
    express.json({ limit: '16mb' }),
    async (req, res) => {
      try {
        const ai = createAiClient();
        if (!ai) {
          res.status(503).json({
            error:
              'Layanan AI Analisis Jadwal belum dikonfigurasi pada server ini (GEMINI_API_KEY belum tersedia).',
          });
          return;
        }
        const parsedReq = parseScheduleRequestBody((req.body || {}) as Record<string, unknown>);
        if (!parsedReq.ok) {
          res.status(parsedReq.statusCode).json({ error: parsedReq.error });
          return;
        }
        const result = await executeScheduleAnalysis(ai, parsedReq.payload, parsedReq.rawBuffer, parsedReq.ext);
        if (!result.ok) {
          res.status(result.statusCode).json({ error: result.error });
          return;
        }
        res.json({ status: 'done', result: result.data });
      } catch (err) {
        console.error('Schedule analyze sync error:', err);
        const formatted = formatGeminiErrorServer(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    },
  );

  // AI Schedule Generator from Admin Prompt (returns slots ready for 3 views: Keseluruhan, Per Guru, Per Kelas)
  app.post(
    '/api/schedule/generate-from-prompt',
    express.json({ limit: '2mb' }),
    async (req, res) => {
      try {
        const ai = createAiClient();
        if (!ai) {
          res.status(503).json({
            error:
              'Layanan AI Generator Jadwal belum dikonfigurasi pada server ini (GEMINI_API_KEY belum tersedia).',
          });
          return;
        }

        const body = (req.body || {}) as Record<string, unknown>;
        const prompt = String(body.prompt ?? '').trim().slice(0, 40000);
        const academicYearHint = String(body.academicYearHint ?? '2026/2027').trim().slice(0, 20);
        const semesterHint = body.semesterHint === 'Genap' ? 'Genap' : 'Ganjil';
        const titleHint = String(body.titleHint ?? '').trim().slice(0, 160);
        const schoolNameHint = String(body.schoolNameHint ?? '').trim().slice(0, 160);

        if (prompt.length < 15) {
          res.status(400).json({
            error:
              'Prompt jadwal terlalu singkat. Jelaskan daftar kelas, mata pelajaran, guru pengampu, jam belajar, atau tempelkan rincian jadwal yang diinginkan.',
          });
          return;
        }

        const promptSchema = {
          type: 'object',
          properties: {
            title: { type: 'string' },
            academicYear: { type: 'string' },
            semester: { type: 'string', enum: ['Ganjil', 'Genap'] },
            breakTimes: { type: 'string' },
            summary: { type: 'string' },
            warnings: { type: 'array', items: { type: 'string' } },
            rows: {
              type: 'array',
              items: { type: 'string' },
              description: 'Setiap baris berformat pipe-delimited: DAY|JAM|MULAI|SELESAI|KELAS|MAPEL|GURU|RUANG|JP (DAY: 1=Senin..6=Sabtu)',
            },
          },
          required: ['title', 'academicYear', 'semester', 'breakTimes', 'summary', 'warnings', 'rows'],
        };

        const userText = [
          schoolNameHint ? `Sekolah: ${schoolNameHint}` : '',
          titleHint ? `Judul: ${titleHint}` : '',
          `Tahun Pelajaran: ${academicYearHint}`,
          `Semester: ${semesterHint}`,
          '',
          '=== PROMPT JADWAL DARI ADMIN ===',
          prompt,
          '',
          'ATURAN PENYUSUNAN:',
          '1. Susun jadwal pelajaran LENGKAP berdasarkan prompt di atas (hindari bentrok guru atau bentrok kelas pada jam yang sama).',
          '2. Gunakan format ultra-ringkas di array `rows`, setiap elemen 1 blok pelajaran:',
          '   DAY|JAM|MULAI|SELESAI|KELAS|MAPEL|GURU|RUANG|JP',
          '   Contoh: "1|Jam 1–2|07:30|08:50|VII.1|Matematika|Ardianto, S.Pd.|R.VII.1|2"',
          '   Keterangan DAY: 1=Senin, 2=Selasa, 3=Rabu, 4=Kamis, 5=Jumat, 6=Sabtu.',
          '   Jika satu sesi memiliki guru tim (lebih dari satu guru), pisahkan dengan tanda " / " (misal: "Guru A / Guru B").',
          '3. Jangan masukkan baris istirahat/upacara/senam ke `rows` — catat jam istirahat di kolom `breakTimes`.',
          '4. Pastikan setiap kelas dan guru yang disebut dalam prompt tercakup rapi di semua hari aktif.',
        ]
          .filter((x) => x !== undefined && x !== null)
          .join('\n');

        const aiRes = await callAccurateGemini(
          ai,
          {
            model: 'gemini-3.5-flash-lite',
            system_instruction:
              'Anda adalah perancang jadwal pelajaran sekolah profesional di Indonesia. Hasilkan jadwal yang seimbang, rapi, bebas bentrok guru/kelas, dan mematuhi format pipe-delimited JSON secara ketat.',
            input: userText,
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: promptSchema,
            },
          },
          75000,
          true,
        );

        const parsed = safeParseJsonObj(aiRes.output_text || '');
        if (!parsed || !Array.isArray(parsed.rows)) {
          res.status(502).json({
            error: 'AI gagal menghasilkan format jadwal yang valid. Coba perjelas prompt lalu ulangi.',
          });
          return;
        }

        const slots: Array<{
          id: string;
          dayOfWeek: number;
          periodLabel: string;
          startTime: string;
          endTime: string;
          subject: string;
          className: string;
          teacherName?: string;
          room?: string;
          jp: number;
        }> = [];
        const classSet = new Set<string>();
        const teacherSet = new Set<string>();
        const nowKey = Date.now().toString(36);

        (parsed.rows as unknown[]).forEach((rawLine, idx) => {
          if (typeof rawLine !== 'string') return;
          const parts = rawLine.split('|').map((p) => p.trim());
          if (parts.length < 6) return;
          const dayNum = parseDayToken(parts[0] || '');
          if (dayNum < 1 || dayNum > 6) return;
          const periodLabel = (parts[1] || 'Jam 1').slice(0, 40);
          const startTime = normalizeHmTime(parts[2] || '', '07:30');
          const endTime = normalizeHmTime(parts[3] || '', startTime);
          const className = (parts[4] || '').slice(0, 60);
          const subject = (parts[5] || '').slice(0, 120);
          if (!className || !subject) return;
          if (NON_TEACHING_RE.test(subject)) return;
          const teacherName = (parts[6] || '').slice(0, 140);
          const room = (parts[7] || '').slice(0, 60);
          const jpNum = Number(parts[8]);
          const jp = Number.isFinite(jpNum) && jpNum > 0 ? Math.min(12, Math.round(jpNum)) : 2;

          classSet.add(className);
          if (teacherName) {
            teacherName
              .split(/\s*\/\s*/)
              .map((t) => t.trim())
              .filter(Boolean)
              .forEach((t) => teacherSet.add(t));
          }
          slots.push({
            id: `sl_p_${nowKey}_${idx}`,
            dayOfWeek: dayNum,
            periodLabel,
            startTime,
            endTime,
            subject,
            className,
            teacherName: teacherName || undefined,
            room: room || undefined,
            jp,
          });
        });

        if (slots.length === 0) {
          res.status(422).json({
            error:
              'AI belum menghasilkan slot pelajaran yang terbaca dari prompt tersebut. Tambahkan contoh daftar kelas, mapel, dan guru di prompt.',
          });
          return;
        }

        slots.sort(
          (a, b) =>
            a.dayOfWeek - b.dayOfWeek ||
            a.startTime.localeCompare(b.startTime) ||
            a.className.localeCompare(b.className, 'id', { numeric: true }),
        );

        const finalSlots = slots.slice(0, 600);
        const warnings = Array.isArray(parsed.warnings)
          ? (parsed.warnings as unknown[]).map((w) => String(w ?? '').trim()).filter(Boolean).slice(0, 15)
          : [];
        if (slots.length > 600) {
          warnings.push('Hasil melebihi batas 600 blok jadwal; hanya 600 blok pertama yang dimuat.');
        }

        res.json({
          status: 'done',
          result: {
            title:
              String(parsed.title || '').trim().slice(0, 160) ||
              titleHint ||
              `Jadwal Pelajaran ${academicYearHint} (${semesterHint})`,
            academicYear: String(parsed.academicYear || academicYearHint).trim().slice(0, 20),
            semester: parsed.semester === 'Genap' ? 'Genap' : semesterHint,
            breakTimes: String(parsed.breakTimes || '').trim().slice(0, 240),
            summary:
              String(parsed.summary || '').trim().slice(0, 900) ||
              `Jadwal berhasil disusun AI: ${finalSlots.length} blok pelajaran, ${classSet.size} kelas, ${teacherSet.size} guru.`,
            warnings,
            slots: finalSlots,
            detectedClasses: Array.from(classSet).sort((a, b) =>
              a.localeCompare(b, 'id', { numeric: true }),
            ),
            detectedTeachers: Array.from(teacherSet).sort((a, b) => a.localeCompare(b, 'id')),
          },
        });
      } catch (err) {
        console.error('Schedule prompt generate error:', err);
        const formatted = formatGeminiErrorServer(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    },
  );

  // Synchronous endpoint kept for compatibility (now also using fast gemini-3.5-flash-lite)
  app.post(
    '/api/calendar/analyze',
    express.json({ limit: '16mb' }),
    async (req, res) => {
      try {
        const ai = createAiClient();
        if (!ai) {
          res.status(503).json({
            error:
              'Layanan AI Calendar Analyzer belum dikonfigurasi pada server ini (GEMINI_API_KEY belum tersedia). Anda tetap dapat memasukkan dan menghitung kalender secara manual.',
          });
          return;
        }

        const parsedReq = parseCalendarRequestBody((req.body || {}) as Record<string, unknown>);
        if (!parsedReq.ok) {
          res.status(parsedReq.statusCode).json({ error: parsedReq.error });
          return;
        }

        const result = await executeCalendarAnalysis(
          ai,
          parsedReq.payload,
          parsedReq.rawBuffer,
          parsedReq.ext,
        );
        if (result.ok) {
          res.status(200).json(result.data);
        } else {
          res.status(result.statusCode).json({ error: result.error });
        }
      } catch (err) {
        console.error('Calendar analyze error:', err);
        res.status(500).json({
          error:
            'Gagal menganalisis dokumen kalender dengan AI. Pastikan koneksi stabil dan file tidak rusak, lalu coba kembali.',
        });
      }
    },
  );

  // ===== AI TP–ATP Mapper (Async HTTP 202 + Schema-Validated Gemini Interactions API) =====
  const TP_ELEMENT_MAP_SCHEMA = {
    type: 'object',
    properties: {
      mappings: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            tpId: { type: 'string', description: 'HARUS sama persis dengan tpId input' },
            primaryElementId: { type: 'string', description: 'HARUS sama persis dengan salah satu id elemen input, atau string kosong jika TP tidak relevan dengan CP/elemen' },
            isRelevantToCp: { type: 'boolean', description: 'false jika substansi TP benar-benar tidak sesuai dengan rumusan CP dan elemen yang diberikan guru' },
            secondaryElementIds: { type: 'array', items: { type: 'string' } },
            mainCompetency: { type: 'string', description: 'Kompetensi utama yang dituju' },
            dominantActivity: { type: 'string', description: 'Aktivitas belajar/berbahasa dominan' },
            objectMaterial: { type: 'string', description: 'Objek atau materi yang dipelajari' },
            expectedProduct: { type: 'string', description: 'Produk atau performa peserta didik' },
            indicatorSummary: { type: 'string', description: 'Ringkasan indikator ketercapaian' },
            cpAlignment: { type: 'string', description: 'Hubungan TP dengan rumusan CP' },
            rationale: { type: 'string', description: 'Alasan pedagogis substansial penempatan elemen (bukan sekadar pencocokan kata kunci)' },
            confidenceLevel: { type: 'string', enum: ['tinggi', 'sedang', 'rendah'] },
            confidenceNote: { type: 'string', description: 'Wajib dijelaskan bila keyakinan sedang atau rendah' },
            issues: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  type: {
                    type: 'string',
                    enum: ['unmapped', 'possible_wrong_element', 'too_general', 'dual_competency', 'overlap', 'duplicate', 'weak_cp_link'],
                  },
                  severity: { type: 'string', enum: ['info', 'warning'] },
                  message: { type: 'string' },
                },
                required: ['type', 'severity', 'message'],
              },
            },
          },
          required: ['tpId', 'primaryElementId', 'isRelevantToCp', 'secondaryElementIds', 'mainCompetency', 'dominantActivity', 'rationale', 'confidenceLevel', 'issues'],
        },
      },
      diagnostics: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            type: {
              type: 'string',
              enum: ['unmapped', 'possible_wrong_element', 'too_general', 'dual_competency', 'overlap', 'duplicate', 'weak_cp_link', 'element_empty', 'imbalanced_distribution'],
            },
            severity: { type: 'string', enum: ['info', 'warning'] },
            message: { type: 'string' },
          },
          required: ['type', 'severity', 'message'],
        },
      },
    },
    required: ['mappings', 'diagnostics'],
  };

  const ATP_GENERATE_SCHEMA = {
    type: 'object',
    properties: {
      atpItems: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            elementId: { type: 'string', description: 'HARUS sama persis dengan id elemen input' },
            sourceTpIds: { type: 'array', items: { type: 'string' }, description: 'Array tpId acuan (HARUS berasal dari daftar input)' },
            formulation: { type: 'string', description: 'Rumusan ATP alami, operasional, mengalir, dan TIDAK menyalin kalimat TP mentah' },
            pedagogicalRationale: { type: 'string', description: 'Alasan penempatan urutan & keterkaitan perkembangan belajar' },
            crossElementLink: { type: 'string', description: 'Opsional: rekomendasi keterkaitan lintas elemen tanpa mengubah pemetaan utama' },
            estimatedJp: { type: 'integer', description: 'Estimasi jam pelajaran yang wajar (0 jika tidak yakin)' },
          },
          required: ['elementId', 'sourceTpIds', 'formulation', 'pedagogicalRationale'],
        },
      },
    },
    required: ['atpItems'],
  };

  const ATP_SINGLE_REGEN_SCHEMA = {
    type: 'object',
    properties: {
      formulation: { type: 'string' },
      pedagogicalRationale: { type: 'string' },
      crossElementLink: { type: 'string' },
      estimatedJp: { type: 'integer' },
    },
    required: ['formulation', 'pedagogicalRationale'],
  };

  const ATP_VALIDATE_SCHEMA = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      checks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            key: { type: 'string' },
            label: { type: 'string' },
            status: { type: 'string', enum: ['ok', 'warning'] },
            detail: { type: 'string' },
          },
          required: ['key', 'label', 'status', 'detail'],
        },
      },
      recommendations: {
        type: 'array',
        items: { type: 'string' },
      },
    },
    required: ['summary', 'checks', 'recommendations'],
  };

  const MATRIX_ATP_SCHEMA = {
    type: 'object',
    properties: {
      steps: {
        type: 'array',
        description:
          'Daftar 4 sampai 8 langkah ATP mendalam yang mengacu kuat pada seluruh TP dan indikator, diurutkan secara logis dari mudah ke sulit (C1–C2 fondasi -> C3–C4 penerapan/analisis -> C5–C6 evaluasi/kreasi/simpulan), diawali langsung kata kerja operasional aktif tanpa nomor urut dan tanpa frasa "Peserta didik mampu".',
        items: { type: 'string' },
      },
    },
    required: ['steps'],
  };

  const MATRIX_TP_FILTER_SCHEMA = {
    type: 'object',
    properties: {
      summary: {
        type: 'string',
        description: 'Ringkasan singkat (1 kalimat) hasil pemilihan TP yang sesuai elemen pada baris ini.',
      },
      evaluations: {
        type: 'array',
        description: 'Evaluasi untuk SETIAP tpId input tanpa ada yang terlewat.',
        items: {
          type: 'object',
          properties: {
            tpId: { type: 'string', description: 'HARUS persis sama dengan id TP pada input.' },
            isMatch: {
              type: 'boolean',
              description: 'true jika kompetensi utama/aktivitas dominan TP benar-benar sesuai dengan elemen dan CP pada baris ini; false jika lebih cocok ke elemen lain atau tidak relevan.',
            },
            reason: {
              type: 'string',
              description: 'Alasan singkat (maksimal 15 kata) mengapa TP cocok atau tidak cocok dengan elemen.',
            },
          },
          required: ['tpId', 'isMatch', 'reason'],
        },
      },
    },
    required: ['summary', 'evaluations'],
  };

  const ELEMENT_TP_GENERATE_SCHEMA = {
    type: 'object',
    properties: {
      summary: {
        type: 'string',
        description: 'Ringkasan singkat (1 kalimat) TP baru yang dirumuskan AI untuk mengisi kekosongan elemen.',
      },
      generatedTps: {
        type: 'array',
        description: 'Daftar 1 sampai 2 Tujuan Pembelajaran (TP) yang mendalam, spesifik sesuai Elemen, CP, dan Materi Esensial.',
        items: {
          type: 'object',
          properties: {
            description: {
              type: 'string',
              description: 'Rumusan TP lengkap Kurikulum Merdeka (diawali "Peserta didik mampu..."), operasional, terukur, mendalam, dan sesuai persis dengan elemen target (maksimal 500 karakter).',
            },
            indicators: {
              type: 'string',
              description: '2 sampai 3 indikator ketercapaian TP konkret dipisahkan tanda titik koma (;) dari yang mudah ke sulit (maksimal 800 karakter).',
            },
            rationale: {
              type: 'string',
              description: 'Alasan singkat (maksimal 20 kata) mengapa TP ini tepat untuk elemen dan CP baris ini.',
            },
          },
          required: ['description', 'indicators', 'rationale'],
        },
      },
    },
    required: ['summary', 'generatedTps'],
  };

  const LEFTOVER_TP_ASSIGN_SCHEMA = {
    type: 'object',
    properties: {
      summary: {
        type: 'string',
        description: 'Ringkasan singkat (1 kalimat) hasil analisis penempatan sisa TP ke elemen yang paling mendekati.',
      },
      assignments: {
        type: 'array',
        description: 'Rekomendasi elemen paling mendekati untuk setiap TP sisa yang dianalisis.',
        items: {
          type: 'object',
          properties: {
            tpId: {
              type: 'string',
              description: 'Salin persis `id` TP sisa dari input.',
            },
            targetRowId: {
              type: 'string',
              description: 'Salin persis `rowId` baris tabel elemen yang paling mendekati kompetensi TP ini.',
            },
            confidence: {
              type: 'string',
              enum: ['tinggi', 'sedang', 'rendah'],
              description: 'Tingkat kedekatan kompetensi TP dengan elemen tujuan.',
            },
            reason: {
              type: 'string',
              description: 'Alasan pedagogis mendalam dan spesifik (1–2 kalimat, Bahasa Indonesia) mengapa TP ini paling mendekati elemen dan CP tersebut.',
            },
          },
          required: ['tpId', 'targetRowId', 'confidence', 'reason'],
        },
      },
    },
    required: ['summary', 'assignments'],
  };

  const TP_ATP_JOBS = new Map<string, CalendarJobRecord>();
  const pruneTpAtpJobs = () => {
    const now = Date.now();
    for (const [id, job] of TP_ATP_JOBS.entries()) {
      if (now - job.createdAt > CALENDAR_JOB_TTL_MS) {
        TP_ATP_JOBS.delete(id);
      }
    }
    if (TP_ATP_JOBS.size > MAX_CALENDAR_JOBS) {
      const oldest = Array.from(TP_ATP_JOBS.entries()).sort((a, b) => a[1].createdAt - b[1].createdAt);
      while (TP_ATP_JOBS.size > MAX_CALENDAR_JOBS && oldest.length > 0) {
        const [rem] = oldest.shift()!;
        TP_ATP_JOBS.delete(rem);
      }
    }
  };

  const startTpAtpJob = (
    res: express.Response,
    runner: (ai: GoogleGenAI) => Promise<CalendarJobResult>,
  ) => {
    const ai = createAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Layanan AI TP–ATP Mapper belum dikonfigurasi pada server ini (GEMINI_API_KEY belum tersedia). Anda tetap dapat memetakan TP dan menyusun ATP secara manual.',
      });
      return;
    }
    pruneTpAtpJobs();
    const jobId = crypto.randomUUID();
    TP_ATP_JOBS.set(jobId, {
      id: jobId,
      ownerUid: String(res.locals.authUid || ''),
      status: 'processing',
      createdAt: Date.now(),
    });
    res.status(202).json({ jobId, status: 'processing' });

    runner(ai)
      .then((result) => {
        const current = TP_ATP_JOBS.get(jobId);
        if (!current) return;
        current.finishedAt = Date.now();
        if (result.ok) {
          current.status = 'done';
          current.statusCode = 200;
          current.data = result.data;
        } else {
          current.status = 'error';
          current.statusCode = result.statusCode;
          current.error = result.error;
        }
      })
      .catch((err) => {
        console.error('TP-ATP AI job error:', err);
        const current = TP_ATP_JOBS.get(jobId);
        if (!current) return;
        const formatted = formatGeminiErrorServer(err);
        current.finishedAt = Date.now();
        current.status = 'error';
        current.statusCode = formatted.status;
        current.error = formatted.message;
      });
  };

  app.get('/api/tp-atp/job/:jobId', (req, res) => {
    pruneTpAtpJobs();
    const job = TP_ATP_JOBS.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Sesi pemrosesan AI tidak ditemukan atau telah kedaluwarsa. Silakan ulangi.' });
      return;
    }
    if (job.ownerUid && res.locals.authUid && job.ownerUid !== res.locals.authUid) {
      res.status(403).json({ error: 'Anda tidak memiliki akses ke sesi pemrosesan AI ini.' });
      return;
    }
    const elapsedMs = (job.finishedAt || Date.now()) - job.createdAt;
    if (job.status === 'processing') {
      res.json({ status: 'processing', elapsedMs });
      return;
    }
    if (job.status === 'done') {
      res.json({ status: 'done', elapsedMs, result: job.data });
      return;
    }
    res.json({
      status: 'error',
      elapsedMs,
      statusCode: job.statusCode || 500,
      error: job.error || 'Gagal menjalankan analisis AI TP–ATP.',
    });
  });

  app.post('/api/tp-atp/analyze-elements/start', express.json({ limit: '1mb' }), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const subject = String(body.subject ?? 'Umum').trim().slice(0, 120);
    const phase = String(body.phase ?? '').trim().slice(0, 20);
    const className = String(body.className ?? '').trim().slice(0, 80);
    const materialName = String(body.materialName ?? '').trim().slice(0, 200);
    const materialDescription = String(body.materialDescription ?? '').trim().slice(0, 1500);
    const cpText = String(body.cpText ?? '').trim().slice(0, 8000);
    const rawElements = Array.isArray(body.elements) ? body.elements : [];
    const rawTps = Array.isArray(body.tps) ? body.tps : [];

    const elements = rawElements
      .slice(0, 20)
      .map((e) => {
        const obj = (e || {}) as Record<string, unknown>;
        return {
          id: String(obj.id ?? '').trim().slice(0, 160),
          name: String(obj.name ?? '').trim().slice(0, 120),
          description: String(obj.description ?? '').trim().slice(0, 800),
          cpExcerpt: String(obj.cpExcerpt ?? '').trim().slice(0, 600),
        };
      })
      .filter((e) => e.id && e.name);

    const tps = rawTps
      .slice(0, 100)
      .map((t) => {
        const obj = (t || {}) as Record<string, unknown>;
        return {
          id: String(obj.id ?? '').trim().slice(0, 160),
          code: String(obj.code ?? '').trim().slice(0, 40),
          description: String(obj.description ?? '').trim().slice(0, 600),
          material: String(obj.material ?? '').trim().slice(0, 300),
          indicators: String(obj.indicators ?? '').trim().slice(0, 800),
        };
      })
      .filter((t) => t.id && t.description);

    if (elements.length === 0) {
      res.status(400).json({ error: 'Tambahkan minimal 1 elemen CP terlebih dahulu sebelum analisis.' });
      return;
    }
    if (tps.length === 0) {
      res.status(400).json({ error: 'Tidak ada TP yang dipilih untuk dianalisis.' });
      return;
    }

    const allowedElementIds = new Set(elements.map((e) => e.id));
    const allowedTpIds = new Set(tps.map((t) => t.id));

    startTpAtpJob(res, async (ai) => {
      const systemInstruction = [
        'Anda adalah AI TP Element Mapper untuk EduLog Pro, ahli Kurikulum Merdeka Indonesia.',
        'Analisis SUBSTANSI setiap Tujuan Pembelajaran (TP) satu per satu berdasarkan CP dan daftar elemen dinamis yang diberikan guru — DILARANG mengklasifikasikan hanya berdasarkan kecocokan kata kunci!',
        'Pahami: (1) kompetensi utama, (2) aktivitas dominan, (3) objek/materi, (4) produk/performa, (5) indikator ketercapaian, (6) hubungan dengan CP, (7) elemen paling tepat.',
        'Panduan khusus Bahasa Indonesia (jika relevan dengan mata pelajaran & elemen input):',
        '- Menyimak: memahami/mengidentifikasi/menafsirkan/menganalisis/mengevaluasi informasi dari tuturan, diskusi, wawancara, atau sumber lisan.',
        '- Membaca dan Memirsa: memahami informasi tersurat/tersirat, menyimpulkan, menganalisis struktur/kebahasaan, mengevaluasi teks tertulis, gambar, infografik, video, atau teks multimodal.',
        '- Berbicara dan Mempresentasikan: menyampaikan gagasan secara lisan, berpendapat, menceritakan kembali, berdiskusi, berargumentasi, presentasi, menanggapi.',
        '- Menulis: menyusun gagasan tertulis, mengembangkan paragraf, menulis teks sesuai struktur/kaidah, menyunting, merevisi karya tulis.',
        'PENTING: Kata "menganalisis" pada tuturan lisan lebih tepat ke Menyimak, bukan otomatis Membaca! Jika TP memuat >1 keterampilan, pilih SATU elemen utama berdasarkan fokus penilaian dan catat sisanya di secondaryElementIds tanpa menggandakan TP.',
        'Gunakan confidenceLevel: "tinggi" (jelas), "sedang" (terkait >1 elemen — wajib isi confidenceNote), "rendah" (ambigu/kurang jelas — wajib isi confidenceNote). JANGAN cantumkan persentase akurasi palsu.',
        'ATURAN RELEVANSI KETAT (ANTI-PEMAKSAAN):',
        '- JANGAN memaksakan TP masuk ke elemen/CP jika kompetensi TP tidak benar-benar didukung oleh CP dan elemen yang diberikan guru!',
        '- Jika TP tidak relevan dengan CP atau elemen tersebut, set isRelevantToCp: false, primaryElementId: "", tambahkan issue type "weak_cp_link", dan jelaskan alasan objektifnya.',
        '- Jika tidak yakin antara dua elemen, set confidenceLevel: "rendah" atau "sedang", isi confidenceNote, agar guru memverifikasi.',
        'Deteksi masalah: TP terlalu umum, kompetensi ganda tak jelas, tumpang tindih, duplikat, kaitan CP lemah, elemen tanpa TP (jangan buat TP baru!). Jangan memaksa jumlah TP setiap elemen harus sama.',
        'HARUS gunakan tpId dan elementId PERSIS seperti input. DILARANG mengarang CP, mengubah teks TP asli, membuat ID TP baru, atau ID elemen baru.',
        'Seluruh teks dalam Bahasa Indonesia yang jelas, objektif, dan profesional.',
      ].join('\n');

      const prompt = JSON.stringify({
        materiPembelajaran: materialName || '(Tidak spesifik)',
        deskripsiMateri: materialDescription || undefined,
        mataPelajaran: subject,
        fase: phase,
        kelas: className,
        cpResmiGuru: cpText || '(Guru belum menempelkan teks CP lengkap)',
        daftarElemen: elements,
        daftarTpYangDianalisis: tps,
      });

      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        generation_config: { thinking_level: 'low' },
        system_instruction: systemInstruction,
        input: `Analisis dan petakan seluruh TP berikut ke elemen yang paling tepat:\n${prompt}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: TP_ELEMENT_MAP_SCHEMA,
        },
      });

      const rawJson = (interaction.output_text || '').trim();
      if (!rawJson) return { ok: false, statusCode: 502, error: 'AI tidak mengembalikan hasil pemetaan.' };
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawJson) as Record<string, unknown>;
      } catch {
        return { ok: false, statusCode: 502, error: 'Format respons AI tidak valid. Silakan coba analisis ulang.' };
      }

      const rawMappings = Array.isArray(parsed.mappings) ? parsed.mappings : [];
      const mappings = rawMappings
        .map((m) => {
          const obj = (m || {}) as Record<string, unknown>;
          const tpId = String(obj.tpId ?? '').trim();
          if (!allowedTpIds.has(tpId)) return null;
          const isRelevantRaw = obj.isRelevantToCp !== false;
          const primaryRaw = String(obj.primaryElementId ?? '').trim();
          const primaryElementId = isRelevantRaw && allowedElementIds.has(primaryRaw) ? primaryRaw : '';
          const isRelevantToCp = isRelevantRaw && Boolean(primaryElementId);
          const secIds = Array.isArray(obj.secondaryElementIds)
            ? Array.from(
                new Set(
                  obj.secondaryElementIds
                    .map((s) => String(s ?? '').trim())
                    .filter((s) => allowedElementIds.has(s) && s !== primaryElementId),
                ),
              ).slice(0, 5)
            : [];
          const confRaw = String(obj.confidenceLevel ?? 'sedang');
          const confidenceLevel =
            !primaryElementId
              ? 'rendah'
              : confRaw === 'tinggi' || confRaw === 'sedang' || confRaw === 'rendah'
                ? confRaw
                : 'sedang';
          const issues = Array.isArray(obj.issues) ? obj.issues.slice(0, 8) : [];
          return {
            tpId,
            primaryElementId,
            isRelevantToCp,
            secondaryElementIds: secIds,
            mainCompetency: String(obj.mainCompetency ?? '').trim().slice(0, 240),
            dominantActivity: String(obj.dominantActivity ?? '').trim().slice(0, 240),
            objectMaterial: String(obj.objectMaterial ?? '').trim().slice(0, 240),
            expectedProduct: String(obj.expectedProduct ?? '').trim().slice(0, 240),
            indicatorSummary: String(obj.indicatorSummary ?? '').trim().slice(0, 300),
            cpAlignment: String(obj.cpAlignment ?? '').trim().slice(0, 300),
            rationale: String(obj.rationale ?? '').trim().slice(0, 700),
            confidenceLevel,
            confidenceNote: String(obj.confidenceNote ?? '').trim().slice(0, 350),
            issues,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const rawDiagnostics = Array.isArray(parsed.diagnostics) ? parsed.diagnostics : [];
      const diagnostics = rawDiagnostics
        .slice(0, 30)
        .map((d, idx) => {
          const obj = (d || {}) as Record<string, unknown>;
          return {
            id: `diag_ai_${Date.now().toString(36)}_${idx}`,
            type: String(obj.type ?? 'too_general'),
            severity: obj.severity === 'warning' ? 'warning' : 'info',
            message: String(obj.message ?? '').trim().slice(0, 350),
          };
        })
        .filter((d) => d.message.length > 0);

      return { ok: true, statusCode: 200, data: { mappings, diagnostics } };
    });
  });

  app.post('/api/tp-atp/generate-atp/start', express.json({ limit: '1mb' }), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const subject = String(body.subject ?? 'Umum').trim().slice(0, 120);
    const phase = String(body.phase ?? '').trim().slice(0, 20);
    const className = String(body.className ?? '').trim().slice(0, 80);
    const materialName = String(body.materialName ?? '').trim().slice(0, 200);
    const materialDescription = String(body.materialDescription ?? '').trim().slice(0, 1500);
    const cpText = String(body.cpText ?? '').trim().slice(0, 8000);
    const scope = String(body.scope ?? 'all').trim().slice(0, 160);
    const depthLevel = String(body.depthLevel ?? 'standar');
    const languageStyle = String(body.languageStyle ?? 'operasional');
    const rawElements = Array.isArray(body.elements) ? body.elements : [];
    const rawMappedTps = Array.isArray(body.mappedTps) ? body.mappedTps : [];

    const elements = rawElements
      .slice(0, 20)
      .map((e) => {
        const obj = (e || {}) as Record<string, unknown>;
        return {
          id: String(obj.id ?? '').trim().slice(0, 160),
          name: String(obj.name ?? '').trim().slice(0, 120),
          description: String(obj.description ?? '').trim().slice(0, 600),
        };
      })
      .filter((e) => e.id && e.name);

    const mappedTps = rawMappedTps
      .slice(0, 100)
      .map((t) => {
        const obj = (t || {}) as Record<string, unknown>;
        return {
          tpId: String(obj.tpId ?? '').trim().slice(0, 160),
          tpCode: String(obj.tpCode ?? '').trim().slice(0, 40),
          tpDescription: String(obj.tpDescription ?? '').trim().slice(0, 600),
          primaryElementId: String(obj.primaryElementId ?? '').trim().slice(0, 160),
          mainCompetency: String(obj.mainCompetency ?? '').trim().slice(0, 200),
          timeAllocation: Number(obj.timeAllocation) || 0,
        };
      })
      .filter((t) => t.tpId && t.tpDescription && t.primaryElementId);

    const targetTps = scope === 'all' ? mappedTps : mappedTps.filter((t) => t.primaryElementId === scope);
    if (targetTps.length === 0) {
      res.status(400).json({ error: 'Tidak ada TP yang sudah dipetakan pada elemen yang dipilih.' });
      return;
    }

    const allowedElementIds = new Set(elements.map((e) => e.id));
    const elNameMap = new Map(elements.map((e) => [e.id, e.name]));
    const allowedTpMap = new Map(targetTps.map((t) => [t.tpId, t]));

    startTpAtpJob(res, async (ai) => {
      const styleGuide =
        languageStyle === 'sederhana'
          ? 'Bahasa sederhana, lugas, mudah dipahami guru maupun siswa.'
          : languageStyle === 'formal_akademik'
            ? 'Bahasa formal-akademik Kurikulum Merdeka yang tetap jernih dan tidak bertele-tele.'
            : 'Bahasa operasional yang mengalir, berorientasi proses kompetensi nyata peserta didik.';
      const depthGuide =
        depthLevel === 'ringkas'
          ? 'Rumusan ringkas (1 kalimat padat per alur).'
          : depthLevel === 'mendalam'
            ? 'Rumusan mendalam yang menampakkan konteks, proses berpikir, dan koneksi kompetensi (1–2 kalimat kaya).'
            : 'Rumusan standar (1–2 kalimat jernih dan seimbang).';

      const systemInstruction = [
        'Anda adalah AI ATP Generator untuk EduLog Pro, pakar penyusunan Alur Tujuan Pembelajaran Kurikulum Merdeka.',
        'Susun ATP yang mendalam, mengacu kuat pada setiap TP sumber, dan berurutan secara logis dari MUDAH ke SULIT (LOTS → MOTS → HOTS / Taksonomi Bloom revisi C1–C2 → C3–C4 → C5–C6).',
        'PRINSIP MUTLAK:',
        '1. Setiap TP yang dipetakan harus terwakili substansi, objek materi, dan tingkat kompetensinya secara nyata. Jangan melenceng atau mengabaikan TP tertentu.',
        '2. Urutkan alur secara progresif dan logis: mulai dari pengenalan konsep/pemahaman dasar (C1–C2), lanjut ke penerapan atau analisis unsur/hubungan/bukti (C3–C4), hingga evaluasi, penyimpulan mendalam, atau penciptaan/presentasi karya (C5–C6).',
        '3. Olah kalimat secara mendalam, alami, dan berorientasi PROSES — gambarkan aktivitas belajar, aspek materi spesifik yang ditelaah, dan bentuk penalaran atau hasil belajar peserta didik (bukan salinan mentah kalimat TP).',
        '4. Contoh mutu: Jika TP berbunyi "Peserta didik mampu mengidentifikasi informasi tersurat dan tersirat dalam teks deskripsi", rumusan ATP mengarah pada proses seperti: "Peserta didik menelusuri gagasan dan detail penting dalam teks deskripsi, membedakan informasi tersurat dari makna tersirat berdasarkan petunjuk konteks, lalu merangkum gambaran utuh objek yang dideskripsikan."',
        '5. Hindari pengulangan kata kerja yang monoton dan hindari melompat langsung ke tugas sulit tanpa tahapan prasyarat yang jelas.',
        '6. Pertahankan makna dan kompetensi utama TP; DILARANG menambah kompetensi di luar dukungan CP/TP.',
        '7. Anda BOLEH memecah 1 TP kompleks menjadi 2 tahap alur berurutan (mudah/prasyarat → sulit/puncak) dengan tpId sumber yang sama, atau menggabungkan 2 TP yang erat bila logis secara pedagogis.',
        '8. Setiap item wajib mencantumkan elementId & sourceTpIds PERSIS dari input. JANGAN buat TP baru.',
        '9. Rekomendasi lintas elemen dicatat di crossElementLink tanpa mengubah pemetaan utama TP.',
        `Gaya bahasa: ${styleGuide}`,
        `Kedalaman: ${depthGuide}`,
      ].join('\n');

      const prompt = JSON.stringify({
        materiPembelajaran: materialName || '(Tidak spesifik)',
        deskripsiMateri: materialDescription || undefined,
        mataPelajaran: subject,
        fase: phase,
        kelas: className,
        cpResmiGuru: cpText,
        elemen: scope === 'all' ? elements : elements.filter((e) => e.id === scope),
        tpTerpetakan: targetTps,
      });

      const variationId = crypto.randomUUID();
      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        generation_config: { thinking_level: 'low' },
        system_instruction: `${systemInstruction}\nWAJIB: Setiap kali diminta menyusun ulang, gunakan sudut pandang pedagogis, pilihan kata kerja, dan susunan kalimat Bahasa Indonesia yang SEGAR dan BERBEDA (jangan menyalin pola template yang sama). ID variasi: ${variationId}.`,
        input: `Susun Alur Tujuan Pembelajaran (ATP) yang runtut, alami, segar, dan operasional (ID variasi: ${variationId}) berdasarkan data berikut:\n${prompt}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ATP_GENERATE_SCHEMA,
        },
      });

      const rawJson = (interaction.output_text || '').trim();
      if (!rawJson) return { ok: false, statusCode: 502, error: 'AI tidak mengembalikan rumusan ATP.' };
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawJson) as Record<string, unknown>;
      } catch {
        return { ok: false, statusCode: 502, error: 'Respons ATP dari AI tidak valid. Silakan coba lagi.' };
      }

      const rawItems = Array.isArray(parsed.atpItems) ? parsed.atpItems : [];
      const atpItems = rawItems
        .slice(0, 120)
        .map((it) => {
          const obj = (it || {}) as Record<string, unknown>;
          const srcIds = Array.isArray(obj.sourceTpIds)
            ? Array.from(new Set(obj.sourceTpIds.map((id) => String(id).trim()).filter((id) => allowedTpMap.has(id))))
            : [];
          if (srcIds.length === 0) return null;
          const fallbackEl = allowedTpMap.get(srcIds[0])!.primaryElementId;
          const rawEl = String(obj.elementId ?? '').trim();
          const elementId = allowedElementIds.has(rawEl) ? rawEl : fallbackEl;
          const formulation = String(obj.formulation ?? '').trim().slice(0, 1000);
          if (!formulation) return null;
          const jpNum = Number(obj.estimatedJp);
          return {
            elementId,
            elementName: elNameMap.get(elementId) || 'Elemen',
            sourceTpIds: srcIds,
            sourceTpCodes: srcIds.map((id) => allowedTpMap.get(id)!.tpCode),
            formulation,
            pedagogicalRationale: String(obj.pedagogicalRationale ?? '').trim().slice(0, 600),
            crossElementLink: String(obj.crossElementLink ?? '').trim().slice(0, 300),
            estimatedJp: Number.isFinite(jpNum) && jpNum > 0 ? Math.min(200, Math.round(jpNum)) : undefined,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      if (atpItems.length === 0) {
        return { ok: false, statusCode: 502, error: 'AI tidak menghasilkan butir ATP yang valid dengan referensi TP sumber.' };
      }
      return { ok: true, statusCode: 200, data: { atpItems } };
    });
  });

  app.post('/api/tp-atp/regenerate-single-atp/start', express.json({ limit: '512kb' }), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const subject = String(body.subject ?? '').trim().slice(0, 120);
    const phase = String(body.phase ?? '').trim().slice(0, 20);
    const cpText = String(body.cpText ?? '').trim().slice(0, 6000);
    const elementName = String(body.elementName ?? '').trim().slice(0, 120);
    const materialName = String(body.materialName ?? '').trim().slice(0, 200);
    const sourceTps = Array.isArray(body.sourceTps) ? body.sourceTps.slice(0, 10) : [];
    const currentFormulation = String(body.currentFormulation ?? '').trim().slice(0, 1000);
    const languageStyle = String(body.languageStyle ?? 'operasional');
    const depthLevel = String(body.depthLevel ?? 'standar');
    const note = String(body.note ?? '').trim().slice(0, 400);

    if (sourceTps.length === 0) {
      res.status(400).json({ error: 'Butir ATP harus memiliki minimal satu TP acuan.' });
      return;
    }

    startTpAtpJob(res, async (ai) => {
      const variationId = crypto.randomUUID();
      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        generation_config: { thinking_level: 'low' },
        system_instruction:
          `Perbarui SATU rumusan ATP agar lugas, alami, jelas, berorientasi pada PROSES pembelajaran peserta didik, dan TIDAK sekadar menyalin atau mengganti sinonim kalimat TP sumber. Gunakan variasi kalimat yang baru dan unik (ID variasi: ${variationId}). Pertahankan kompetensi utama TP dan kesetiaan pada CP serta materi. Gunakan Bahasa Indonesia baku yang ringkas dan operasional.`,
        input: JSON.stringify({
          materiPembelajaran: materialName || undefined,
          mataPelajaran: subject,
          fase: phase,
          elemen: elementName,
          cp: cpText,
          tpSumber: sourceTps,
          rumusanSebelumnya: currentFormulation,
          gayaBahasa: languageStyle,
          kedalaman: depthLevel,
          arahanGuru: note,
        }),
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ATP_SINGLE_REGEN_SCHEMA,
        },
      });
      const rawJson = (interaction.output_text || '').trim();
      if (!rawJson) return { ok: false, statusCode: 502, error: 'AI tidak mengembalikan pembaruan rumusan ATP.' };
      try {
        const parsed = JSON.parse(rawJson) as Record<string, unknown>;
        return {
          ok: true,
          statusCode: 200,
          data: {
            formulation: String(parsed.formulation ?? '').trim().slice(0, 1000),
            pedagogicalRationale: String(parsed.pedagogicalRationale ?? '').trim().slice(0, 600),
            crossElementLink: String(parsed.crossElementLink ?? '').trim().slice(0, 300),
            estimatedJp: Number.isFinite(Number(parsed.estimatedJp)) && Number(parsed.estimatedJp) > 0
              ? Math.min(200, Math.round(Number(parsed.estimatedJp)))
              : undefined,
          },
        };
      } catch {
        return { ok: false, statusCode: 502, error: 'Respons AI tidak valid.' };
      }
    });
  });

  app.post('/api/tp-atp/validate-atp/start', express.json({ limit: '1mb' }), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const subject = String(body.subject ?? '').trim().slice(0, 120);
    const phase = String(body.phase ?? '').trim().slice(0, 20);
    const cpText = String(body.cpText ?? '').trim().slice(0, 8000);
    const elements = Array.isArray(body.elements) ? body.elements.slice(0, 20) : [];
    const tpMappings = Array.isArray(body.tpMappings) ? body.tpMappings.slice(0, 100) : [];
    const atpItems = Array.isArray(body.atpItems) ? body.atpItems.slice(0, 120) : [];

    if (atpItems.length === 0) {
      res.status(400).json({ error: 'Belum ada butir ATP untuk diperiksa.' });
      return;
    }

    startTpAtpJob(res, async (ai) => {
      const systemInstruction = [
        'Anda adalah validator kualitas Alur Tujuan Pembelajaran (ATP) Kurikulum Merdeka untuk EduLog Pro.',
        'Lakukan TEPAT 10 pemeriksaan berikut:',
        '1. cp_alignment — Kesesuaian dengan CP',
        '2. tp_link — Keterkaitan dengan TP sumber',
        '3. element_fit — Ketepatan elemen',
        '4. sequence_logic — Kelogisan urutan',
        '5. continuity — Kesinambungan antartujuan',
        '6. clarity — Kejelasan kompetensi',
        '7. measurability — Keterukuran pencapaian',
        '8. complexity — Kewajaran kompleksitas',
        '9. redundancy — Tidak ada pengulangan yang tidak diperlukan',
        '10. no_unsupported — Tidak ada kompetensi baru tanpa dasar CP/TP',
        'JANGAN pernah menyatakan ATP sudah "100% sempurna" atau "resmi" — tekankan bahwa keputusan akhir tetap berada pada guru.',
        'Gunakan Bahasa Indonesia objektif, ringkas, dan konstruktif.',
      ].join('\n');

      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        generation_config: { thinking_level: 'low' },
        system_instruction: systemInstruction,
        input: JSON.stringify({
          mataPelajaran: subject,
          fase: phase,
          cp: cpText,
          elemen: elements,
          tpSumber: tpMappings,
          daftarAtp: atpItems,
        }),
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ATP_VALIDATE_SCHEMA,
        },
      });

      const rawJson = (interaction.output_text || '').trim();
      if (!rawJson) return { ok: false, statusCode: 502, error: 'AI tidak mengembalikan laporan validasi ATP.' };
      try {
        const parsed = JSON.parse(rawJson) as Record<string, unknown>;
        const checks = Array.isArray(parsed.checks)
          ? parsed.checks.slice(0, 12).map((c) => {
              const obj = (c || {}) as Record<string, unknown>;
              return {
                key: String(obj.key ?? 'check').slice(0, 40),
                label: String(obj.label ?? 'Pemeriksaan').slice(0, 120),
                status: obj.status === 'ok' ? 'ok' : 'warning',
                detail: String(obj.detail ?? '').slice(0, 400),
              };
            })
          : [];
        const recommendations = Array.isArray(parsed.recommendations)
          ? parsed.recommendations.map((r) => String(r ?? '').trim().slice(0, 300)).filter(Boolean).slice(0, 10)
          : [];
        return {
          ok: true,
          statusCode: 200,
          data: {
            checkedAt: new Date().toISOString(),
            summary: String(parsed.summary ?? '').trim().slice(0, 600),
            checks,
            recommendations,
          },
        };
      } catch {
        return { ok: false, statusCode: 502, error: 'Respons validasi AI tidak valid.' };
      }
    });
  });

  app.post('/api/tp-atp/generate-matrix-atp/start', express.json({ limit: '512kb' }), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const subject = String(body.subject ?? 'Umum').trim().slice(0, 120);
    const phase = String(body.phase ?? '').trim().slice(0, 20);
    const className = String(body.className ?? '').trim().slice(0, 80);
    const element = String(body.element ?? '').trim().slice(0, 160);
    const cpText = String(body.cpText ?? '').trim().slice(0, 4000);
    const materialNames = Array.isArray(body.materialNames)
      ? body.materialNames.map((m) => String(m ?? '').trim().slice(0, 200)).filter(Boolean).slice(0, 20)
      : [];
    const materialDescriptions = Array.isArray(body.materialDescriptions)
      ? body.materialDescriptions.map((m) => String(m ?? '').trim().slice(0, 800)).filter(Boolean).slice(0, 10)
      : [];
    const rawTps = Array.isArray(body.tps) ? body.tps : [];
    const tps = rawTps
      .slice(0, 40)
      .map((t) => {
        const obj = (t || {}) as Record<string, unknown>;
        return {
          code: String(obj.code ?? '').trim().slice(0, 40),
          description: String(obj.description ?? '').trim().slice(0, 600),
          indicators: String(obj.indicators ?? '').trim().slice(0, 400),
        };
      })
      .filter((t) => t.description.length > 0);
    const desiredCountRaw = Number(body.desiredCount);
    const desiredCount = Number.isFinite(desiredCountRaw)
      ? Math.max(3, Math.min(10, Math.round(desiredCountRaw)))
      : Math.max(4, Math.min(8, tps.length > 0 ? tps.length + 3 : 5));

    if (!element && !cpText && materialNames.length === 0 && tps.length === 0) {
      res.status(400).json({ error: 'Isi Elemen, CP, Materi Esensial, atau TP terlebih dahulu sebelum menghasilkan ATP.' });
      return;
    }

    startTpAtpJob(res, async (ai) => {
      const systemInstruction = [
        'Anda adalah pakar penyusunan Alur Tujuan Pembelajaran (ATP) Kurikulum Merdeka untuk aplikasi EduLog Pro.',
        'Tugas Anda: menyusun langkah-langkah ATP yang MENDALAM, mengacu kuat pada seluruh TP dan indikatornya, berorientasi PROSES, serta DIURUTKAN SECARA LOGIS DARI YANG MUDAH KE YANG SULIT untuk SATU baris tabel CP–TP–ATP (Elemen | CP | Materi Esensial | TP | ATP).',
        'ATURAN WAJIB:',
        `1. Hasilkan sekitar ${desiredCount} langkah berurutan (rentang 4–10 langkah sesuai jumlah dan keluasan TP). Pastikan seluruh substansi TP dan indikator pada daftar tpTerkait tercakup tanpa ada yang terlewat.`,
        '2. URUTAN WAJIB DARI MUDAH KE SULIT (scaffolding Taksonomi Bloom revisi / LOTS → MOTS → HOTS):',
        '   - Tahap Awal (C1–C2 · Mudah / Fondasi): mengenali konteks, menjelaskan konsep dasar, tujuan, struktur, atau menemukan informasi eksplisit dari materi.',
        '   - Tahap Tengah (C3–C4 · Sedang / Pendalaman): menerapkan pemahaman, mengklasifikasikan, membandingkan, menelaah hubungan antarunsur, struktur, kaidah bahasa, fakta/opini, atau argumen pendukung yang dirujuk TP.',
        '   - Tahap Akhir (C5–C6 · Sulit / Penguasaan): mengevaluasi secara kritis, menyimpulkan pesan/makna tersirat, merumuskan gagasan utuh, atau menghasilkan/menyunting/mempresentasikan karya sesuai tuntutan tertinggi TP & elemen.',
        '   Jika suatu TP langsung menuntut kompetensi tinggi (C4–C6), pecah menjadi tahapan prasyarat yang lebih mudah terlebih dahulu sebelum mencapai puncak kompetensi TP tersebut.',
        '3. KEDALAMAN & ACUAN TP: Setiap langkah harus kaya dan konkret (~14–28 kata, diakhiri tanda titik) dengan menyebutkan secara spesifik: (a) proses belajar aktif yang dilakukan, (b) unsur/aspek materi yang diambil langsung dari TP/indikator, dan (c) tujuan penalaran atau bukti pemahamannya.',
        '4. BAHASA ALAMI & OPERASIONAL: Awali LANGSUNG dengan kata kerja operasional aktif yang bervariasi dan meningkat tingkat kesulitannya (contoh urutan: Mengenal/Menjelaskan → Mengidentifikasi → Mengklasifikasikan/Menerapkan → Menganalisis/Membandingkan → Mengevaluasi/Menyimpulkan → Menyusun/Menyunting/Mempresentasikan).',
        '5. DILARANG mengawali dengan "Peserta didik mampu", "Siswa dapat", atau nomor urut (1., 2., -, •). DILARANG menyalin kalimat TP mentah kata per kata; olah kembali menjadi alur proses belajar yang mengalir namun tetap setia pada substansi TP.',
        '6. Jaga konsistensi penuh dengan ELEMEN dan CP baris ini (misal elemen "Menyimak" berfokus pada teks aural/didengar; "Membaca dan Memirsa" pada bacaan/visual/multimodal; "Berbicara dan Mempresentasikan" pada komunikasi lisan/diskusi/presentasi; "Menulis" pada perancangan, penulisan, penyuntingan, dan finalisasi teks). Jangan menambah kompetensi di luar dukungan CP/TP.',
        'CONTOH MUTU YANG DIHARAPKAN (Elemen: Menyimak, Materi: Teks diskusi, Mudah → Sulit):',
        '- Mengenal dan menjelaskan konsep dasar, tujuan komunikatif, struktur umum, serta ciri kebahasaan teks diskusi sebagai bekal awal memahami isi simakan.',
        '- Mengidentifikasi isu utama, fakta penting, dan gagasan pokok yang disampaikan pembicara dalam teks diskusi berbentuk teks aural.',
        '- Mengelompokkan serta membandingkan pandangan pro dan kontra yang muncul beserta alasan atau bukti yang digunakan untuk mendukung masing-masing sudut pandang.',
        '- Menganalisis kekuatan, kelogisan, dan keterkaitan antara argumen pendukung dan sanggahan dalam teks diskusi yang disimak secara cermat.',
        '- Mengevaluasi keberimbangan sudut pandang pembicara lalu menyimpulkan pesan, sikap moderat, serta makna tersirat dari keseluruhan simakan teks diskusi.',
      ].join('\n');

      const prompt = JSON.stringify({
        mataPelajaran: subject,
        fase: phase || undefined,
        kelas: className || undefined,
        elemen: element || '(Belum diisi)',
        cp: cpText || '(Belum diisi)',
        materiEsensial: materialNames,
        deskripsiMateri: materialDescriptions.length > 0 ? materialDescriptions : undefined,
        tpTerkait: tps.map((t) => ({
          code: t.code || undefined,
          description: t.description,
          indicators: t.indicators || undefined,
        })),
      });

      const variationId = crypto.randomUUID();
      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        generation_config: { thinking_level: 'low' },
        system_instruction: `${systemInstruction}\nVARIASI KREATIF (ID: ${variationId}): Susun rumusan ATP yang autentik, segar, dan tidak mengulang kalimat baku yang sama jika diminta generate ulang.`,
        input: `Susun langkah ATP yang mendalam, mengacu kuat pada seluruh TP dan indikator, serta berurutan logis dari mudah ke sulit (LOTS -> MOTS -> HOTS) untuk satu baris tabel berikut (ID variasi: ${variationId}):\n${prompt}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MATRIX_ATP_SCHEMA,
        },
      });

      const rawJson = (interaction.output_text || '').trim();
      if (!rawJson) {
        return { ok: false, statusCode: 502, error: 'AI tidak mengembalikan langkah ATP.' };
      }
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawJson) as Record<string, unknown>;
      } catch {
        return { ok: false, statusCode: 502, error: 'Respons langkah ATP dari AI tidak valid. Silakan coba lagi.' };
      }

      const rawSteps = Array.isArray(parsed.steps) ? parsed.steps : [];
      const steps = rawSteps
        .map((s) =>
          String(s ?? '')
            .trim()
            .replace(/^(?:\d+[.)]\s*|[-•*]\s*)/, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 480),
        )
        .filter((s) => s.length >= 6)
        .slice(0, 12);

      if (steps.length === 0) {
        return { ok: false, statusCode: 502, error: 'AI belum menghasilkan langkah ATP yang valid. Silakan coba lagi.' };
      }

      return { ok: true, statusCode: 200, data: { steps } };
    });
  });

  app.post('/api/tp-atp/filter-matrix-tps/start', express.json({ limit: '512kb' }), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const subject = String(body.subject ?? 'Umum').trim().slice(0, 120);
    const phase = String(body.phase ?? '').trim().slice(0, 20);
    const className = String(body.className ?? '').trim().slice(0, 80);
    const element = String(body.element ?? '').trim().slice(0, 160);
    const cpText = String(body.cpText ?? '').trim().slice(0, 4000);
    const materialNames = Array.isArray(body.materialNames)
      ? body.materialNames.map((m) => String(m ?? '').trim().slice(0, 200)).filter(Boolean).slice(0, 20)
      : [];
    const rawTps = Array.isArray(body.tps) ? body.tps : [];
    const tps = rawTps
      .slice(0, 60)
      .map((t) => {
        const obj = (t || {}) as Record<string, unknown>;
        return {
          id: String(obj.id ?? '').trim().slice(0, 160),
          code: String(obj.code ?? '').trim().slice(0, 40),
          description: String(obj.description ?? '').trim().slice(0, 600),
          indicators: String(obj.indicators ?? '').trim().slice(0, 400),
        };
      })
      .filter((t) => t.id && t.description);

    if (!element && !cpText) {
      res.status(400).json({ error: 'Isi kolom Elemen atau CP terlebih dahulu agar AI dapat menyaring TP yang sesuai.' });
      return;
    }
    if (tps.length === 0) {
      res.status(400).json({ error: 'Belum ada TP yang terhubung dengan materi esensial yang dipilih.' });
      return;
    }

    const allowedIds = new Set(tps.map((t) => t.id));

    startTpAtpJob(res, async (ai) => {
      const systemInstruction = [
        'Anda adalah analis kesesuaian Tujuan Pembelajaran (TP) Kurikulum Merdeka untuk aplikasi EduLog Pro.',
        'Tugas Anda: menyaring daftar TP dari suatu materi esensial agar HANYA TP yang benar-benar sesuai dengan ELEMEN dan CP pada baris tabel ini yang diberi nilai isMatch = true.',
        'PRINSIP ANALISIS SUBSTANSI (WAJIB):',
        '1. Nilai setiap TP SATU PER SATU berdasarkan aktivitas belajar dan kompetensi UTAMA yang dominan — jangan hanya mencocokkan kata yang muncul sepintas!',
        '2. Untuk Bahasa Indonesia (jika relevan):',
        '   - Menyimak: fokus teks aural/lisan yang didengarkan atau dibacakan (memahami, mengidentifikasi, menganalisis, menyimpulkan simakan).',
        '   - Membaca dan Memirsa: fokus teks tulis, cetak, digital, grafik, gambar, atau video yang dibaca/dipirsa.',
        '   - Berbicara dan Mempresentasikan: fokus menyampaikan gagasan lisan, berdiskusi, berargumentasi, menceritakan kembali, mempresentasikan.',
        '   - Menulis: fokus merancang, menyusun, mengembangkan, menulis, menyunting, merevisi karya tulis.',
        '   (Jika satu TP menggabungkan keterampilan umum seperti "berdasarkan teks yang dibaca, didengar, atau disimak", tetap evaluasi kompetensi/tujuan utamanya dan apakah sangat relevan dengan elemen/CP baris ini.)',
        '3. Untuk mata pelajaran lain (Matematika, IPA, IPS, Informatika, Bahasa Inggris, dll.), gunakan nama elemen dan rumusan CP dari input sebagai acuan utama.',
        '4. SANGAT WAJIB: tidak semua TP harus cocok! Bisa saja dari 5 TP hanya 1, 2, 3, atau bahkan 0 TP yang cocok dengan elemen tersebut. Jangan memaksakan TP yang jelas milik elemen lain menjadi true.',
        '5. Evaluasi SELURUH tpId pada input tanpa terlewat satu pun dan berikan alasan singkat (maksimal 15 kata) yang jelas dalam Bahasa Indonesia.',
      ].join('\n');

      const prompt = JSON.stringify({
        mataPelajaran: subject,
        fase: phase || undefined,
        kelas: className || undefined,
        elemenTarget: element || '(Tidak diisi)',
        cpTarget: cpText || '(Tidak diisi)',
        materiEsensial: materialNames,
        daftarTp: tps,
      });

      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        generation_config: { thinking_level: 'low' },
        system_instruction: systemInstruction,
        input: `Saring TP berikut yang benar-benar sesuai dengan elemen dan CP target:\n${prompt}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MATRIX_TP_FILTER_SCHEMA,
        },
      });

      const rawJson = (interaction.output_text || '').trim();
      if (!rawJson) {
        return { ok: false, statusCode: 502, error: 'AI tidak mengembalikan hasil analisis kesesuaian TP.' };
      }
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawJson) as Record<string, unknown>;
      } catch {
        return { ok: false, statusCode: 502, error: 'Respons analisis TP dari AI tidak valid. Silakan coba lagi.' };
      }

      const rawEvals = Array.isArray(parsed.evaluations) ? parsed.evaluations : [];
      const seen = new Set<string>();
      const evaluations = rawEvals
        .map((item) => {
          const obj = (item || {}) as Record<string, unknown>;
          const tpId = String(obj.tpId ?? '').trim();
          if (!allowedIds.has(tpId) || seen.has(tpId)) return null;
          seen.add(tpId);
          return {
            tpId,
            isMatch: Boolean(obj.isMatch),
            reason: String(obj.reason ?? '').trim().slice(0, 180),
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      if (evaluations.length === 0) {
        return { ok: false, statusCode: 502, error: 'AI tidak menghasilkan evaluasi TP yang valid.' };
      }

      // Ensure every input TP has an evaluation entry
      tps.forEach((tp) => {
        if (!seen.has(tp.id)) {
          evaluations.push({
            tpId: tp.id,
            isMatch: false,
            reason: 'Belum dinilai sesuai elemen oleh AI; periksa manual jika relevan.',
          });
        }
      });

      const matchedIds = evaluations.filter((e) => e.isMatch).map((e) => e.tpId);
      const summary =
        String(parsed.summary ?? '').trim().slice(0, 300) ||
        `${matchedIds.length} dari ${tps.length} TP dinilai sesuai dengan elemen "${element || 'target'}".`;

      return { ok: true, statusCode: 200, data: { summary, matchedIds, evaluations } };
    });
  });

  app.post('/api/tp-atp/generate-element-tp/start', express.json({ limit: '512kb' }), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const subject = String(body.subject ?? 'Umum').trim().slice(0, 120);
    const phase = String(body.phase ?? '').trim().slice(0, 20);
    const className = String(body.className ?? '').trim().slice(0, 80);
    const element = String(body.element ?? '').trim().slice(0, 160);
    const cpText = String(body.cpText ?? '').trim().slice(0, 4000);
    const materialNames = Array.isArray(body.materialNames)
      ? body.materialNames.map((m) => String(m ?? '').trim().slice(0, 200)).filter(Boolean).slice(0, 20)
      : [];
    const materialDescriptions = Array.isArray(body.materialDescriptions)
      ? body.materialDescriptions.map((m) => String(m ?? '').trim().slice(0, 800)).filter(Boolean).slice(0, 10)
      : [];
    const existingTps = (Array.isArray(body.existingTps) ? body.existingTps : [])
      .slice(0, 40)
      .map((t) => {
        const obj = (t || {}) as Record<string, unknown>;
        return {
          code: String(obj.code ?? '').trim().slice(0, 40),
          description: String(obj.description ?? '').trim().slice(0, 400),
        };
      })
      .filter((t) => t.description);
    const desiredCountRaw = Number(body.desiredCount);
    const desiredCount = Number.isFinite(desiredCountRaw)
      ? Math.max(1, Math.min(2, Math.round(desiredCountRaw)))
      : 1;

    if (!element && !cpText) {
      res.status(400).json({ error: 'Isi kolom Elemen atau CP terlebih dahulu agar AI dapat membuatkan TP.' });
      return;
    }

    startTpAtpJob(res, async (ai) => {
      const systemInstruction = [
        'Anda adalah pakar perumusan Tujuan Pembelajaran (TP) Kurikulum Merdeka untuk aplikasi EduLog Pro.',
        'KONDISI: Pada materi esensial yang dipilih guru, belum ada satupun TP yang sesuai dengan ELEMEN dan CP pada baris ini.',
        `TUGAS: Rumuskan ${desiredCount} Tujuan Pembelajaran (TP) BARU yang MENDALAM, spesifik, terukur, dan 100% selaras dengan ELEMEN, CP, dan MATERI ESENSIAL tersebut.`,
        'ATURAN MUTLAK:',
        '1. Rumusan TP wajib diawali dengan "Peserta didik mampu..." dan menggunakan kata kerja operasional (KKO) yang mencerminkan AKTIVITAS UTAMA elemen target secara tegas.',
        '   - Bahasa Indonesia: Menyimak (menyimak teks aural/didengar/dibacakan); Membaca dan Memirsa (membaca/memirsa teks tulis/visual/multimodal); Berbicara dan Mempresentasikan (memaparkan, berdiskusi, berargumentasi, mempresentasikan secara lisan di depan audiens); Menulis (merancang, menulis, menyunting, merevisi tulisan).',
        '   - Mata pelajaran lain: ikuti fokus spesifik elemen dan rumusan CP input.',
        '2. TP harus MENDALAM dan operasional: memuat kompetensi utama (KKO tepat) + lingkup materi spesifik dari `materiEsensial` + konteks/tujuan atau kualitas capaian.',
        '3. Sertakan 2–3 `indicators` konkret yang dipisahkan tanda titik koma (;), tersusun logis dari MUDAH ke SULIT (misal: mengidentifikasi/menyiapkan -> menganalisis/menyusun -> mengevaluasi/menyampaikan secara kritis).',
        '4. DILARANG mengulang substansi TP yang sudah ada di `existingTps` — buat TP yang benar-benar mengisi celah elemen target.',
        '5. Jaga agar `description` padat dan jelas (sekitar 18–35 kata, maksimal 500 karakter) dan siap masuk ke halaman Kelola TP & buku nilai.',
      ].join('\n');

      const prompt = JSON.stringify({
        mataPelajaran: subject,
        fase: phase || undefined,
        kelas: className || undefined,
        elemenTarget: element || '(Belum diisi)',
        cpTarget: cpText || '(Belum diisi)',
        materiEsensial: materialNames,
        deskripsiMateri: materialDescriptions.length > 0 ? materialDescriptions : undefined,
        existingTpsYangBelumSesuaiElemen: existingTps,
      });

      const variationId = crypto.randomUUID();
      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        generation_config: { thinking_level: 'low' },
        system_instruction: `${systemInstruction}\nVARIASI KREATIF (ID: ${variationId}): Rumuskan kalimat TP dengan struktur dan konteks segar yang berbeda dari template umum.`,
        input: `Buatkan ${desiredCount} TP baru yang mendalam, operasional, dan sesuai persis dengan elemen & CP target berikut (ID variasi: ${variationId}):\n${prompt}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ELEMENT_TP_GENERATE_SCHEMA,
        },
      });

      const rawJson = (interaction.output_text || '').trim();
      if (!rawJson) {
        return { ok: false, statusCode: 502, error: 'AI tidak mengembalikan rumusan TP baru.' };
      }
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawJson) as Record<string, unknown>;
      } catch {
        return { ok: false, statusCode: 502, error: 'Respons rumusan TP dari AI tidak valid. Silakan coba lagi.' };
      }

      const rawList = Array.isArray(parsed.generatedTps) ? parsed.generatedTps : [];
      const generatedTps = rawList
        .map((item) => {
          const obj = (item || {}) as Record<string, unknown>;
          const description = String(obj.description ?? '').trim().slice(0, 560);
          if (description.length < 12) return null;
          return {
            description,
            indicators: String(obj.indicators ?? '').trim().slice(0, 900),
            rationale: String(obj.rationale ?? '').trim().slice(0, 220),
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .slice(0, 2);

      if (generatedTps.length === 0) {
        return { ok: false, statusCode: 502, error: 'AI belum berhasil menghasilkan TP baru yang valid.' };
      }

      const summary =
        String(parsed.summary ?? '').trim().slice(0, 300) ||
        `AI merumuskan ${generatedTps.length} TP baru yang sesuai elemen "${element || 'target'}".`;

      return { ok: true, statusCode: 200, data: { summary, generatedTps } };
    });
  });

  app.post('/api/tp-atp/assign-leftover-tps/start', express.json({ limit: '512kb' }), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const subject = String(body.subject ?? 'Umum').trim().slice(0, 120);
    const phase = String(body.phase ?? '').trim().slice(0, 20);
    const className = String(body.className ?? '').trim().slice(0, 80);
    const rows = (Array.isArray(body.rows) ? body.rows : [])
      .slice(0, 40)
      .map((r) => {
        const obj = (r || {}) as Record<string, unknown>;
        return {
          rowId: String(obj.rowId ?? '').trim().slice(0, 120),
          element: String(obj.element ?? '').trim().slice(0, 160),
          cpText: String(obj.cpText ?? '').trim().slice(0, 2000),
          materialNames: Array.isArray(obj.materialNames)
            ? obj.materialNames.map((m) => String(m ?? '').trim().slice(0, 180)).filter(Boolean).slice(0, 15)
            : [],
        };
      })
      .filter((r) => r.rowId && (r.element || r.cpText));

    const leftoverTps = (Array.isArray(body.leftoverTps) ? body.leftoverTps : [])
      .slice(0, 60)
      .map((t) => {
        const obj = (t || {}) as Record<string, unknown>;
        return {
          id: String(obj.id ?? '').trim().slice(0, 120),
          code: String(obj.code ?? '').trim().slice(0, 40),
          description: String(obj.description ?? '').trim().slice(0, 600),
          indicators: String(obj.indicators ?? '').trim().slice(0, 600),
          materialNames: Array.isArray(obj.materialNames)
            ? obj.materialNames.map((m) => String(m ?? '').trim().slice(0, 160)).filter(Boolean).slice(0, 10)
            : [],
          rejectedReasons: Array.isArray(obj.rejectedReasons)
            ? obj.rejectedReasons.map((x) => String(x ?? '').trim().slice(0, 240)).filter(Boolean).slice(0, 8)
            : [],
        };
      })
      .filter((t) => t.id && t.description);

    if (rows.length === 0) {
      res.status(400).json({ error: 'Belum ada baris elemen/CP pada Tabel CP–TP–ATP sebagai tujuan penempatan.' });
      return;
    }
    if (leftoverTps.length === 0) {
      res.status(400).json({ error: 'Tidak ada Sisa TP untuk dianalisis.' });
      return;
    }

    startTpAtpJob(res, async (ai) => {
      const validRowIds = new Set(rows.map((r) => r.rowId));
      const validTpIds = new Set(leftoverTps.map((t) => t.id));
      const systemInstruction = [
        'Anda adalah pakar kurikulum & pedagogi Kurikulum Merdeka untuk aplikasi EduLog Pro.',
        'KONDISI: Terdapat beberapa Tujuan Pembelajaran (TP) di daftar `sisaTp` yang sebelumnya TIDAK masuk ke dalam baris tabel CP–TP–ATP karena tidak cocok secara ketat atau belum terhubung.',
        'TUGAS: Analisis secara mendalam setiap TP sisa (kata kerja operasional/KKO, aktivitas utama siswa, modalitas/media belajar, lingkup materi, dan indikator), lalu rekomendasikan SATU `targetRowId` dari `daftarBarisElemen` yang PALING MENDEKATI secara substansi dan pedagogis.',
        'ATURAN ANALISIS MENDALAM:',
        '1. Setiap TP sisa di `sisaTp` WAJIB mendapatkan tepat 1 rekomendasi `targetRowId` yang PERSIS sama dengan salah satu `rowId` di `daftarBarisElemen`.',
        '2. Prioritaskan AKTIVITAS UTAMA/KOMPETENSI INTI siswa (KKO utama), bukan sekadar kesamaan nama materi:',
        '   - Bahasa Indonesia: teks aural/didengar/dibacakan -> Menyimak; teks tulis/grafis/visual/video/memirsa -> Membaca dan Memirsa; lisan/diskusi/presentasi/berargumentasi -> Berbicara dan Mempresentasikan; merancang/menulis/menyunting/merevisi teks -> Menulis.',
        '   - Mata pelajaran lain: cocokan dengan fokus konsep/keterampilan pada `element` dan `cpText` masing-masing baris.',
        '3. Jika sebuah TP bersifat lintas-elemen atau ambigu, pilih elemen dengan dominasi KKO dan tujuan akhir yang paling dekat, lalu beri `confidence`:',
        '   - "tinggi": KKO & fokus sangat selaras dengan elemen tujuan.',
        '   - "sedang": ada keterkaitan substansi yang kuat namun bisa berkaitan dengan >1 elemen atau perlu sedikit penyesuaian redaksi.',
        '   - "rendah": kedekatan paling memungkinkan dari opsi yang ada, namun guru perlu meninjau kembali.',
        '4. Tulis `reason` secara mendalam, konkret, dan jelas (1–2 kalimat Bahasa Indonesia) yang menyebut KKO/aktivitas inti TP tersebut serta bagaimana ia terhubung ke elemen & CP tujuan.',
      ].join('\n');

      const prompt = JSON.stringify({
        mataPelajaran: subject,
        fase: phase || undefined,
        kelas: className || undefined,
        daftarBarisElemen: rows,
        sisaTp: leftoverTps,
      });

      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        generation_config: { thinking_level: 'low' },
        system_instruction: systemInstruction,
        input: `Analisis secara mendalam dan tempatkan setiap Sisa TP ke baris elemen yang paling mendekati:\n${prompt}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: LEFTOVER_TP_ASSIGN_SCHEMA,
        },
      });

      const rawJson = (interaction.output_text || '').trim();
      if (!rawJson) {
        return { ok: false, statusCode: 502, error: 'AI tidak mengembalikan hasil analisis Sisa TP.' };
      }
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawJson) as Record<string, unknown>;
      } catch {
        return { ok: false, statusCode: 502, error: 'Respons analisis Sisa TP dari AI tidak valid. Silakan coba lagi.' };
      }

      const rawList = Array.isArray(parsed.assignments) ? parsed.assignments : [];
      const seenTp = new Set<string>();
      const assignments: Array<{
        tpId: string;
        targetRowId: string;
        confidence: 'tinggi' | 'sedang' | 'rendah';
        reason: string;
      }> = [];

      for (const item of rawList) {
        const obj = (item || {}) as Record<string, unknown>;
        const tpId = String(obj.tpId ?? '').trim();
        const targetRowId = String(obj.targetRowId ?? '').trim();
        if (!validTpIds.has(tpId) || !validRowIds.has(targetRowId) || seenTp.has(tpId)) continue;
        seenTp.add(tpId);
        const confRaw = String(obj.confidence ?? '').toLowerCase();
        const confidence: 'tinggi' | 'sedang' | 'rendah' =
          confRaw === 'tinggi' ? 'tinggi' : confRaw === 'rendah' ? 'rendah' : 'sedang';
        assignments.push({
          tpId,
          targetRowId,
          confidence,
          reason:
            String(obj.reason ?? '').trim().slice(0, 320) ||
            'Paling mendekati fokus kompetensi dan CP pada elemen tujuan.',
        });
      }

      if (assignments.length === 0) {
        return { ok: false, statusCode: 502, error: 'AI belum berhasil memetakan Sisa TP ke baris elemen yang tersedia.' };
      }

      const summary =
        String(parsed.summary ?? '').trim().slice(0, 320) ||
        `AI merekomendasikan elemen terdekat untuk ${assignments.length} dari ${leftoverTps.length} Sisa TP.`;

      return { ok: true, statusCode: 200, data: { summary, assignments } };
    });
  });

  // ---------------------------------------------------------------------------
  // Modular AI RPP/RPM Generator (async job polling via /api/tp-atp/job/:jobId)
  // ---------------------------------------------------------------------------
  const RPP_VALID_MODULES = new Set([
    'design',
    'experience',
    'assessment',
    'lkpd',
    'rubric',
    'alignment',
  ]);

  const RPP_SCHEMAS: Record<string, Record<string, unknown>> = {
    design: {
      type: 'object',
      properties: {
        modelFitStatus: { type: 'string', enum: ['sesuai', 'perlu_penyesuaian'] },
        modelRationale: { type: 'string' },
        modelWarning: { type: 'string' },
        suggestedAlternativeModel: { type: 'string' },
        pedagogicalStrategy: { type: 'string' },
        methodDetail: { type: 'string' },
        partnership: { type: 'string' },
        learningEnvironment: { type: 'string' },
        digitalUtilization: { type: 'string' },
        mediaResources: { type: 'string' },
        differentiation: { type: 'string' },
        essentialQuestions: { type: 'string' },
        initialKnowledge: { type: 'string' },
        recommendedDimensions: { type: 'array', items: { type: 'string' } },
        dimensionRecommendationReason: { type: 'string' },
      },
      required: [
        'modelFitStatus',
        'modelRationale',
        'pedagogicalStrategy',
        'methodDetail',
        'partnership',
        'learningEnvironment',
        'digitalUtilization',
        'mediaResources',
        'differentiation',
        'essentialQuestions',
        'initialKnowledge',
        'recommendedDimensions',
        'dimensionRecommendationReason',
      ],
    },
    experience: {
      type: 'object',
      properties: {
        memahami: {
          type: 'object',
          properties: {
            steps: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  syntaxLabel: { type: 'string' },
                  teacherActivity: { type: 'string' },
                  studentActivity: { type: 'string' },
                  mediaResource: { type: 'string' },
                  durationMinutes: { type: 'number' },
                  tpLink: { type: 'string' },
                  assessmentLink: { type: 'string' },
                  principleTag: { type: 'string' },
                  specialNote: { type: 'string' },
                },
                required: ['syntaxLabel', 'teacherActivity', 'studentActivity', 'mediaResource', 'durationMinutes', 'tpLink', 'assessmentLink', 'principleTag'],
              },
            },
          },
          required: ['steps'],
        },
        mengaplikasi: {
          type: 'object',
          properties: {
            steps: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  syntaxLabel: { type: 'string' },
                  teacherActivity: { type: 'string' },
                  studentActivity: { type: 'string' },
                  mediaResource: { type: 'string' },
                  durationMinutes: { type: 'number' },
                  tpLink: { type: 'string' },
                  assessmentLink: { type: 'string' },
                  principleTag: { type: 'string' },
                  specialNote: { type: 'string' },
                },
                required: ['syntaxLabel', 'teacherActivity', 'studentActivity', 'mediaResource', 'durationMinutes', 'tpLink', 'assessmentLink', 'principleTag'],
              },
            },
          },
          required: ['steps'],
        },
        merefleksi: {
          type: 'object',
          properties: {
            steps: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  syntaxLabel: { type: 'string' },
                  teacherActivity: { type: 'string' },
                  studentActivity: { type: 'string' },
                  mediaResource: { type: 'string' },
                  durationMinutes: { type: 'number' },
                  tpLink: { type: 'string' },
                  assessmentLink: { type: 'string' },
                  principleTag: { type: 'string' },
                  specialNote: { type: 'string' },
                },
                required: ['syntaxLabel', 'teacherActivity', 'studentActivity', 'mediaResource', 'durationMinutes', 'tpLink', 'assessmentLink', 'principleTag'],
              },
            },
          },
          required: ['steps'],
        },
        teacherReflection: { type: 'string' },
        remedialEnrichment: { type: 'string' },
      },
      required: ['memahami', 'mengaplikasi', 'merefleksi', 'teacherReflection', 'remedialEnrichment'],
    },
    assessment: {
      type: 'object',
      properties: {
        tpAnalyses: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              tpCode: { type: 'string' },
              tpDescription: { type: 'string' },
              competency: { type: 'string' },
              materialObject: { type: 'string' },
              activityType: { type: 'string' },
              expectedProductOrPerformance: { type: 'string' },
              indicators: { type: 'array', items: { type: 'string' } },
              recommendedSummativeType: { type: 'string' },
            },
            required: ['tpCode', 'tpDescription', 'competency', 'materialObject', 'activityType', 'expectedProductOrPerformance', 'indicators', 'recommendedSummativeType'],
          },
        },
        atpAnalyses: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              atpNumber: { type: 'integer' },
              atpLabel: { type: 'string' },
              linkedTpCodes: { type: 'array', items: { type: 'string' } },
              keywords: { type: 'array', items: { type: 'string' } },
              cognitiveAction: { type: 'string' },
              alignedAssessmentFocus: { type: 'string' },
              recommendedInstrument: { type: 'string' },
            },
            required: ['atpNumber', 'atpLabel', 'keywords', 'cognitiveAction', 'alignedAssessmentFocus', 'recommendedInstrument'],
          },
        },
        diagnostic: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  question: { type: 'string' },
                  purpose: { type: 'string' },
                  observedAspect: { type: 'string' },
                  interpretation: { type: 'string' },
                  atpKeywordFocus: { type: 'string' },
                },
                required: ['question', 'purpose', 'observedAspect', 'interpretation'],
              },
            },
          },
          required: ['summary', 'questions'],
        },
        formative: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            technique: { type: 'string' },
            observations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  aspect: { type: 'string' },
                  indicator: { type: 'string' },
                  technique: { type: 'string' },
                  evidenceExample: { type: 'string' },
                  followUpAction: { type: 'string' },
                  atpKeywordFocus: { type: 'string' },
                },
                required: ['aspect', 'indicator', 'technique', 'evidenceExample', 'followUpAction'],
              },
            },
          },
          required: ['summary', 'technique', 'observations'],
        },
        summative: {
          type: 'object',
          properties: {
            alignedType: { type: 'string' },
            rationale: { type: 'string' },
            instrumentTitle: { type: 'string' },
            instructions: { type: 'string' },
            tasks: { type: 'array', items: { type: 'string' } },
            expectedProduct: { type: 'string' },
            answerKeyOrCriteria: { type: 'string' },
          },
          required: ['alignedType', 'rationale', 'instrumentTitle', 'instructions', 'tasks', 'expectedProduct', 'answerKeyOrCriteria'],
        },
      },
      required: ['tpAnalyses', 'diagnostic', 'formative', 'summative'],
    },
    lkpd: {
      type: 'object',
      properties: {
        meetingNumber: { type: 'number' },
        activityFormat: { type: 'string' },
        approach: { type: 'string' },
        estimatedMinutes: { type: 'number' },
        creativeWorkspacePrompt: { type: 'string' },
        title: { type: 'string' },
        subtitle: { type: 'string' },
        objective: { type: 'string' },
        studentInstructions: { type: 'array', items: { type: 'string' } },
        toolsAndMaterials: { type: 'array', items: { type: 'string' } },
        stimulusText: { type: 'string' },
        activitySteps: { type: 'array', items: { type: 'string' } },
        tasks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              number: { type: 'number' },
              cognitiveLevel: { type: 'string' },
              prompt: { type: 'string' },
              responseHint: { type: 'string' },
              answerSpace: { type: 'string' },
              successNote: { type: 'string' },
            },
            required: ['number', 'cognitiveLevel', 'prompt', 'answerSpace'],
          },
        },
        workspaceTable: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            columns: { type: 'array', items: { type: 'string' } },
            rows: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
          },
          required: ['title', 'columns', 'rows'],
        },
        successCriteria: { type: 'array', items: { type: 'string' } },
        scaffoldingHint: { type: 'string' },
        qualityChecklist: { type: 'array', items: { type: 'string' } },
        expectedProduct: { type: 'string' },
        studentReflection: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'activityFormat',
        'approach',
        'estimatedMinutes',
        'title',
        'objective',
        'studentInstructions',
        'toolsAndMaterials',
        'stimulusText',
        'activitySteps',
        'tasks',
        'successCriteria',
        'scaffoldingHint',
        'qualityChecklist',
        'expectedProduct',
        'studentReflection',
      ],
    },
    rubric: {
      type: 'object',
      properties: {
        scoreFormulaNote: { type: 'string' },
        lkpdRubricTitle: { type: 'string' },
        lkpdCriteria: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              aspect: { type: 'string' },
              indicator: { type: 'string' },
              tpLink: { type: 'string' },
              weightPercent: { type: 'number' },
              level1: { type: 'string' },
              level2: { type: 'string' },
              level3: { type: 'string' },
              level4: { type: 'string' },
            },
            required: ['aspect', 'indicator', 'tpLink', 'weightPercent', 'level1', 'level2', 'level3', 'level4'],
          },
        },
        includePresentationRubric: { type: 'boolean' },
        presentationRationale: { type: 'string' },
        presentationCriteria: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              aspect: { type: 'string' },
              indicator: { type: 'string' },
              tpLink: { type: 'string' },
              weightPercent: { type: 'number' },
              level1: { type: 'string' },
              level2: { type: 'string' },
              level3: { type: 'string' },
              level4: { type: 'string' },
            },
            required: ['aspect', 'indicator', 'tpLink', 'weightPercent', 'level1', 'level2', 'level3', 'level4'],
          },
        },
        teacherScoringNotes: { type: 'string' },
      },
      required: ['scoreFormulaNote', 'lkpdRubricTitle', 'lkpdCriteria', 'includePresentationRubric', 'presentationRationale', 'presentationCriteria'],
    },
    alignment: {
      type: 'object',
      properties: {
        overallStatus: { type: 'string', enum: ['Sesuai', 'Perlu perbaikan', 'Belum terukur'] },
        overallScorePercent: { type: 'number' },
        summary: { type: 'string' },
        checks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              dimension: { type: 'string' },
              sourceRef: { type: 'string' },
              targetRef: { type: 'string' },
              status: { type: 'string', enum: ['Sesuai', 'Perlu perbaikan', 'Belum terukur'] },
              finding: { type: 'string' },
              recommendation: { type: 'string' },
            },
            required: ['dimension', 'sourceRef', 'targetRef', 'status', 'finding', 'recommendation'],
          },
        },
      },
      required: ['overallStatus', 'overallScorePercent', 'summary', 'checks'],
    },
  };

  function normalizePrincipleTag(raw: unknown): string {
    const s = String(raw ?? '').toLowerCase();
    const hasM = s.includes('mindful');
    const hasMe = s.includes('meaningful');
    const hasJ = s.includes('joyful');
    if (hasM && hasMe) return 'Mindful & Meaningful';
    if (hasMe && hasJ) return 'Meaningful & Joyful';
    if (hasM && hasJ) return 'Mindful & Joyful';
    if (hasJ) return 'Joyful';
    if (hasM) return 'Mindful';
    return 'Meaningful';
  }

  function normalizeStepDurationsToTotal(
    phases: Record<'memahami' | 'mengaplikasi' | 'merefleksi', Array<Record<string, unknown>>>,
    targetMinutes: number,
  ) {
    const target = Math.max(20, Math.round(targetMinutes || 80));
    const keys: Array<'memahami' | 'mengaplikasi' | 'merefleksi'> = ['memahami', 'mengaplikasi', 'merefleksi'];
    const refs: Array<{ key: 'memahami' | 'mengaplikasi' | 'merefleksi'; idx: number; raw: number }> = [];
    for (const key of keys) {
      phases[key].forEach((step, idx) => {
        refs.push({ key, idx, raw: Math.max(2, Number(step.durationMinutes) || 5) });
      });
    }
    if (refs.length === 0) return;
    const rawSum = refs.reduce((a, r) => a + r.raw, 0);
    const minStep = target >= refs.length * 3 ? 3 : 1;
    const scaled = refs.map((r) => Math.max(minStep, Math.round((r.raw / rawSum) * target)));
    let delta = target - scaled.reduce((a, v) => a + v, 0);
    const order = refs
      .map((r, i) => ({ i, key: r.key, v: scaled[i] }))
      .sort((a, b) => {
        if (a.key === 'mengaplikasi' && b.key !== 'mengaplikasi') return -1;
        if (b.key === 'mengaplikasi' && a.key !== 'mengaplikasi') return 1;
        return b.v - a.v;
      });
    let g = 0;
    while (delta !== 0 && g < 200) {
      const p = order[g % order.length];
      if (delta > 0) {
        scaled[p.i] += 1;
        delta -= 1;
      } else if (scaled[p.i] > minStep) {
        scaled[p.i] -= 1;
        delta += 1;
      }
      g += 1;
    }
    refs.forEach((r, i) => {
      phases[r.key][r.idx].durationMinutes = scaled[i];
    });
  }

  function normalizeRubricWeightsTo100(criteria: Array<Record<string, unknown>>) {
    if (criteria.length === 0) return;
    const raw = criteria.map((c) => Math.max(1, Math.round(Number(c.weightPercent) || 0)));
    const sum = raw.reduce((a, v) => a + v, 0);
    const scaled = raw.map((v) => Math.max(5, Math.round((v / sum) * 100)));
    let delta = 100 - scaled.reduce((a, v) => a + v, 0);
    let idx = 0;
    while (delta !== 0 && idx < 100) {
      const pos = idx % scaled.length;
      if (delta > 0) {
        scaled[pos] += 1;
        delta -= 1;
      } else if (scaled[pos] > 5) {
        scaled[pos] -= 1;
        delta += 1;
      }
      idx += 1;
    }
    criteria.forEach((c, i) => {
      c.weightPercent = scaled[i];
    });
  }

  const RPP_STIMULUS_SCHEMA: Record<string, unknown> = {
    type: 'object',
    properties: {
      content: {
        type: 'string',
        description:
          'Teks stimulus pembelajaran yang kaya, kontekstual, otentik bagi siswa Indonesia, siap digunakan sebagai bahan ajar, pemantik diskusi, dan acuan LKPD (2–4 paragraf ringkas, tidak memakai markdown ** atau #).',
      },
    },
    required: ['content'],
  };

  const sanitizeServerSvg = (rawSvg: string): string => {
    let svg = String(rawSvg || '')
      .trim()
      .replace(/^```(?:svg|xml)?\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    const startIdx = svg.search(/<svg[\s>]/i);
    const endIdx = svg.lastIndexOf('</svg>');
    if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) return '';
    svg = svg.slice(startIdx, endIdx + 6);
    const forbidden = ['script', 'foreignObject', 'iframe', 'object', 'embed', 'link', 'audio', 'video', 'image'];
    for (const tag of forbidden) {
      svg = svg
        .replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi'), '')
        .replace(new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi'), '');
    }
    svg = svg
      .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\s+(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|vbscript:|data:|https?:|\/\/)[^"]*"|'\s*(?:javascript:|vbscript:|data:|https?:|\/\/)[^']*')/gi, '')
      .replace(/url\(\s*(?:"|')?\s*(?:https?:|\/\/|javascript:|data:)[^)]*\)/gi, 'none')
      .replace(/@import[^;]*;?/gi, '');
    return svg.length <= 120_000 ? svg : '';
  };

  app.post('/api/rpp/generate-stimulus/start', express.json({ limit: '128kb' }), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const title = String(body.title ?? '').trim().slice(0, 200);
    const brief = String(body.brief ?? '').trim().slice(0, 1500);
    const rawStimType = String(body.stimulusType ?? 'text').trim().toLowerCase();
    const stimulusType =
      rawStimType === 'image' || rawStimType === 'chart' || rawStimType === 'comic'
        ? rawStimType
        : 'text';
    const preferredChartType =
      body.chartType === 'bar' || body.chartType === 'line' || body.chartType === 'pie'
        ? body.chartType
        : undefined;
    const artStyle = resolveStimulusArtStyle(body.artStyle);
    const artStyleLabel = getStimulusArtStyleLabel(artStyle);
    if (!title && !brief) {
      res.status(400).json({ error: 'Isi judul atau gambaran singkat stimulus terlebih dahulu.' });
      return;
    }
    const subject = String(body.subject ?? '').trim().slice(0, 120);
    const className = String(body.className ?? '').trim().slice(0, 60);
    const materialNames = (Array.isArray(body.materialNames) ? body.materialNames : [])
      .map((m) => String(m ?? '').trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 10);
    const tps = (Array.isArray(body.tps) ? body.tps : [])
      .slice(0, 15)
      .map((t) => {
        const o = (t || {}) as Record<string, unknown>;
        return `${String(o.code ?? '').trim()}: ${String(o.description ?? '').trim()}`.slice(0, 400);
      })
      .filter((s) => s.length > 2);
    const atpSteps = (Array.isArray(body.atpSteps) ? body.atpSteps : [])
      .slice(0, 15)
      .map((a) => {
        const o = (a || {}) as Record<string, unknown>;
        return String(o.label ?? '').trim().slice(0, 400);
      })
      .filter(Boolean);

    startTpAtpJob(res, async (ai) => {
      const variationId = crypto.randomUUID();
      const inputPayload = JSON.stringify({
        title: title || 'Stimulus Pembelajaran',
        brief,
        stimulusType,
        preferredChartType,
        subject,
        className,
        materialNames,
        tps,
        atpSteps: atpSteps.length > 0 ? atpSteps : undefined,
        variationSeed: variationId,
      });

      if (stimulusType === 'chart') {
        const interaction = await callFastGemini(ai, {
          model: 'gemini-helium',
          generation_config: { thinking_level: 'low' },
          system_instruction: [
            'Anda adalah penulis bahan ajar dan pakar literasi numerasi Kurikulum Merdeka EduLog Pro.',
            'Tugas: Buat STIMULUS PEMBELAJARAN berupa GRAFIK DATA yang realistis, edukatif, relevan dengan topik, dan sesuai jenjang siswa.',
            'ATURAN:',
            `- Jika \`preferredChartType\` diberikan, WAJIB gunakan jenis itu. Jika kosong, pilih paling tepat: "bar" (perbandingan), "line" (tren waktu), atau "pie" (proporsi/persentase).`,
            '- Sediakan 4–7 titik data (`points`) dengan label singkat (maks 18 karakter) dan nilai numerik positif yang masuk akal.',
            '- Di kolom `content`, tulis pengantar singkat 1–2 paragraf + 2 pertanyaan pemantik membaca grafik tanpa markdown ** atau #.',
            '- Cantumkan catatan sumber yang jujur (mis. "Data simulasi edukatif" bila bukan data resmi spesifik).',
            `- ID variasi real-time: ${variationId}.`,
          ].join('\n'),
          input: inputPayload,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                content: { type: 'string' },
                chartData: {
                  type: 'object',
                  properties: {
                    chartType: { type: 'string', enum: ['bar', 'line', 'pie'] },
                    title: { type: 'string' },
                    subtitle: { type: 'string' },
                    xLabel: { type: 'string' },
                    yLabel: { type: 'string' },
                    unit: { type: 'string' },
                    source: { type: 'string' },
                    points: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          label: { type: 'string' },
                          value: { type: 'number' },
                        },
                        required: ['label', 'value'],
                      },
                    },
                  },
                  required: ['chartType', 'title', 'points'],
                },
              },
              required: ['content', 'chartData'],
            },
          },
        });
        const rawJson = (interaction.output_text || '').trim();
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(rawJson) as Record<string, unknown>;
        } catch {
          return { ok: false, statusCode: 502, error: 'Respons AI grafik tidak valid. Silakan coba lagi.' };
        }
        const chartData = parsed.chartData as Record<string, unknown> | undefined;
        if (!chartData || !Array.isArray(chartData.points) || chartData.points.length === 0) {
          return { ok: false, statusCode: 502, error: 'Data grafik AI kosong. Silakan coba lagi.' };
        }
        return {
          ok: true,
          statusCode: 200,
          data: {
            type: 'chart',
            content: String(parsed.content ?? '').trim(),
            chartData,
          },
        };
      }

      if (stimulusType === 'comic') {
        // Pass 1: Storyboard 4-panel + consistent character sheet
        const scriptInteraction = await callFastGemini(ai, {
          model: 'gemini-helium',
          generation_config: { thinking_level: 'low' },
          system_instruction: [
            'Anda adalah penulis skenario komik edukasi Indonesia bergaya anime/chibi untuk EduLog Pro.',
            'Tugas: Rancang NASKAH STRIP KOMIK 4 panel yang seru, lucu ringan, bermakna, dekat dengan keseharian siswa Indonesia, dan selaras dengan materi/TP.',
            'ATURAN:',
            `- Gaya visual komik: ${artStyleLabel}.`,
            '- Isi `characterSheet`: deskripsi visual KONSISTEN setiap tokoh (warna & model rambut/hijab, warna mata, warna kulit, seragam/pakaian, aksesori khas) agar keempat panel menampilkan tokoh yang seragam dan mudah dikenali.',
            '- Buat TEPAT 4 panel runtut: Panel 1 (situasi awal), Panel 2 (masalah/pertanyaan muncul), Panel 3 (eksplorasi/diskusi seru), Panel 4 (punchline/pertanyaan pemantik terbuka).',
            '- Setiap panel memuat: `setting` singkat, `characters`, `emotion` (mis. ceria, kaget, penasaran, bingung, bersemangat, bangga), `visualDescription` detail (pose, ekspresi, posisi kamera, properti materi), `caption` singkat, dan 1–2 baris `dialogue` pendek & natural.',
            '- Di kolom `content`, tulis pengantar singkat + 2 pertanyaan diskusi setelah membaca komik (tanpa markdown ** atau #).',
            `- ID variasi real-time: ${variationId}.`,
          ].join('\n'),
          input: inputPayload,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                content: { type: 'string' },
                comicData: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    style: { type: 'string' },
                    characterSheet: { type: 'string' },
                    panels: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          panelNumber: { type: 'integer' },
                          setting: { type: 'string' },
                          characters: { type: 'string' },
                          emotion: { type: 'string' },
                          visualDescription: { type: 'string' },
                          caption: { type: 'string' },
                          dialogue: {
                            type: 'array',
                            items: {
                              type: 'object',
                              properties: {
                                speaker: { type: 'string' },
                                text: { type: 'string' },
                              },
                              required: ['speaker', 'text'],
                            },
                          },
                        },
                        required: ['panelNumber', 'setting', 'characters', 'emotion', 'visualDescription', 'dialogue'],
                      },
                    },
                  },
                  required: ['title', 'characterSheet', 'panels'],
                },
              },
              required: ['content', 'comicData'],
            },
          },
        });
        const rawJson = (scriptInteraction.output_text || '').trim();
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(rawJson) as Record<string, unknown>;
        } catch {
          return { ok: false, statusCode: 502, error: 'Respons AI komik tidak valid. Silakan coba lagi.' };
        }
        const comicData = parsed.comicData as Record<string, unknown> | undefined;
        if (!comicData || !Array.isArray(comicData.panels) || comicData.panels.length === 0) {
          return { ok: false, statusCode: 502, error: 'Panel komik AI kosong. Silakan coba lagi.' };
        }
        const characterSheet = String(comicData.characterSheet ?? '').trim().slice(0, 1200);
        const rawPanels = (comicData.panels as Array<Record<string, unknown>>).slice(0, 4);

        // Pass 2: Generate detailed anime/chibi SVG for each panel in parallel
        const artRules = buildStimulusArtStyleGuide(artStyle, true);
        const safePanels = await Promise.all(
          rawPanels.map(async (p, idx) => {
            const panelNumber = Math.max(1, Math.round(Number(p?.panelNumber) || idx + 1));
            const setting = String(p?.setting ?? '').trim();
            const characters = String(p?.characters ?? '').trim();
            const emotion = String(p?.emotion ?? 'ceria').trim();
            const visualDescription = String(p?.visualDescription ?? '').trim();
            const caption = String(p?.caption ?? '').trim() || undefined;
            const dialogue = Array.isArray(p?.dialogue) ? p.dialogue : [];

            let safeSvg = '';
            try {
              const panelInteraction = await callCreativeSvgGemini(
                ai,
                {
                  model: 'gemini-helium',
                  system_instruction: [
                    `Anda adalah ilustrator ${artStyleLabel} profesional untuk panel komik edukasi Indonesia EduLog Pro.`,
                    'Tugas: Gambar SATU panel komik SVG yang SANGAT MENARIK, detail, penuh ekspresi, dengan root tag tepat: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 260">...</svg>`.',
                    ...artRules,
                    'ATURAN TEKNIS SVG KETAT:',
                    '- Gunakan elemen vektor murni (`defs`, `linearGradient`, `radialGradient`, `clipPath`, `stop`, `g`, `rect`, `circle`, `ellipse`, `path`, `polygon`, `line`, `polyline`).',
                    '- DILARANG `<script>`, `<foreignObject>`, `<image>`, URL eksternal, `on*`, atau `@import`.',
                    '- Susun layer berurutan: (1) latar gradasi & awan/ruangan, (2) properti belakang & meja/benda materi, (3) karakter utama ber-layer (bayangan kaki → badan/pakaian/cel-shading → kepala → rambut/hijab → mata anime berlapis + highlight → blush & mulut → tangan & properti), (4) foreground & efek sparkle/emote anime.',
                    '- Berikan kedalaman dan kualitas gambar tinggi (~45–85 elemen vektor halus, bukan sekadar lingkaran & kotak polos!).',
                    '- Pastikan seluruh kepala, rambut, ahoge, dan sparkle berada aman di dalam viewBox (padding minimal 12px dari tepi).',
                  ].join('\n'),
                  input: JSON.stringify({
                    comicTitle: String(comicData.title ?? title),
                    subject,
                    className,
                    panelNumber,
                    totalPanels: rawPanels.length,
                    characterSheet,
                    setting,
                    characters,
                    emotion,
                    visualDescription,
                    dialogueContext: dialogue.slice(0, 2),
                    artStyle,
                  }),
                  store: false,
                  response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                    schema: {
                      type: 'object',
                      properties: { svgMarkup: { type: 'string' } },
                      required: ['svgMarkup'],
                    },
                  },
                },
                'low',
              );
              const panelParsed = JSON.parse((panelInteraction.output_text || '').trim()) as Record<string, unknown>;
              safeSvg = sanitizeServerSvg(String(panelParsed?.svgMarkup ?? ''));
            } catch (panelErr) {
              console.warn(`Comic panel ${panelNumber} SVG generation failed:`, panelErr instanceof Error ? panelErr.message : String(panelErr));
            }

            return {
              panelNumber,
              setting,
              characters,
              visualDescription,
              caption,
              dialogue,
              ...(safeSvg ? { svgMarkup: safeSvg } : {}),
            };
          }),
        );

        return {
          ok: true,
          statusCode: 200,
          data: {
            type: 'comic',
            content: String(parsed.content ?? '').trim(),
            comicData: {
              title: String(comicData.title ?? title).trim() || undefined,
              style: artStyleLabel,
              panels: safePanels,
            },
          },
        };
      }

      if (stimulusType === 'image') {
        const artRules = buildStimulusArtStyleGuide(artStyle, false);
        const interaction = await callCreativeSvgGemini(
          ai,
          {
            model: 'gemini-helium',
            system_instruction: [
              `Anda adalah ilustrator vektor ${artStyleLabel} profesional untuk EduLog Pro.`,
              'Tugas: Buat SATU STIMULUS PEMBELAJARAN berupa ILUSTRASI SVG yang memukau, kaya detail, imut/ekspresif sesuai gaya, berwarna harmonis, dengan root tag tepat: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">...</svg>`.',
              ...artRules,
              'ATURAN TEKNIS SVG KETAT:',
              '- Gunakan elemen vektor murni (`defs`, `linearGradient`, `radialGradient`, `clipPath`, `stop`, `rect`, `circle`, `ellipse`, `path`, `polygon`, `line`, `polyline`, `text`, `g`).',
              '- DILARANG menggunakan `<script>`, `<foreignObject>`, `<image>`, URL eksternal, `on*`, atau `@import`.',
              '- Susun layer rapi: (1) latar gradasi pastel/sinematik + awan/ruangan + sinar cahaya, (2) objek/lingkungan utama terkait materi, (3) karakter anime/chibi ekspresif (jika relevan dengan adegan/topik — pakai seragam sekolah Indonesia/baju kontekstual), (4) sparkle/emote/bokeh & maks 4–5 label pendek berbahasa Indonesia (font-family="system-ui,sans-serif").',
              '- Utamakan keindahan visual dan detail kurva `path` halus (~60–110 elemen vektor, ukuran rapi ≤ 35 KB).',
              '- Di kolom `content`, tulis pengantar singkat + 2 pertanyaan pengamatan gambar (tanpa markdown ** atau #).',
              `- ID variasi real-time: ${variationId}.`,
            ].join('\n'),
            input: JSON.stringify({
              ...JSON.parse(inputPayload),
              artStyle,
              artStyleLabel,
            }),
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  imageAlt: { type: 'string' },
                  content: { type: 'string' },
                  svgMarkup: { type: 'string' },
                },
                required: ['imageAlt', 'content', 'svgMarkup'],
              },
            },
          },
          'medium',
        );
        const rawJson = (interaction.output_text || '').trim();
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(rawJson) as Record<string, unknown>;
        } catch {
          return { ok: false, statusCode: 502, error: 'Respons AI ilustrasi tidak valid. Silakan coba lagi.' };
        }
        const safeSvg = sanitizeServerSvg(String(parsed.svgMarkup ?? ''));
        if (!safeSvg) {
          return { ok: false, statusCode: 502, error: 'Ilustrasi SVG AI tidak valid. Coba ulang atau unggah gambar.' };
        }
        return {
          ok: true,
          statusCode: 200,
          data: {
            type: 'image',
            imageAlt: String(parsed.imageAlt ?? title).trim(),
            content: String(parsed.content ?? '').trim(),
            svgMarkup: safeSvg,
          },
        };
      }

      // Default: text stimulus
      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        generation_config: { thinking_level: 'low' },
        system_instruction: [
          'Anda adalah penulis bahan ajar dan pakar Kurikulum Merdeka EduLog Pro.',
          'Tugas: Kembangkan STIMULUS PEMBELAJARAN berbahasa Indonesia yang hidup, kontekstual, dekat dengan pengalaman peserta didik di Indonesia, dan selaras dengan materi, TP, serta ATP terpilih (jika tersedia).',
          'ATURAN:',
          '- Gunakan judul dan gambaran singkat guru sebagai inti cerita/fakta/fenomena.',
          '- Tulis 2–4 paragraf utuh (sekitar 160–320 kata) yang menggugah rasa ingin tahu, bernalar kritis, dan siap dipakai di kegiatan awal maupun LKPD.',
          '- Gunakan bahasa yang sesuai jenjang kelas siswa, tanpa simbol markdown seperti ** atau #.',
          `- ID variasi real-time: ${variationId}. Buat kalimat orisinal dan tidak klise.`,
        ].join('\n'),
        input: inputPayload,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RPP_STIMULUS_SCHEMA,
        },
      });
      const rawJson = (interaction.output_text || '').trim();
      if (!rawJson) {
        return { ok: false, statusCode: 502, error: 'AI tidak mengembalikan teks stimulus. Silakan coba lagi.' };
      }
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawJson) as Record<string, unknown>;
      } catch {
        return { ok: false, statusCode: 502, error: 'Respons AI stimulus tidak valid. Silakan coba lagi.' };
      }
      const content = String(parsed.content ?? '').trim();
      if (!content) {
        return { ok: false, statusCode: 502, error: 'Teks stimulus AI kosong. Silakan coba lagi.' };
      }
      return { ok: true, statusCode: 200, data: { type: 'text', content } };
    });
  });

  app.post('/api/rpp/generate-module/start', express.json({ limit: '2mb' }), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const moduleKey = String(body.module ?? '').trim();
    if (!RPP_VALID_MODULES.has(moduleKey)) {
      res.status(400).json({ error: 'Modul RPP/RPM tidak valid.' });
      return;
    }
    const ctx = ((body.context || {}) as Record<string, unknown>);
    const selectedModel = String(ctx.selectedModel ?? 'PBL').trim().slice(0, 80);
    const customModelName = String(ctx.customModelName ?? '').trim().slice(0, 100);
    const modelSyntax = (Array.isArray(ctx.modelSyntax) ? ctx.modelSyntax : [])
      .map((x) => String(x ?? '').trim().slice(0, 140))
      .filter(Boolean)
      .slice(0, 10);
    const meetingCount = Math.max(1, Math.min(20, Math.round(Number(ctx.meetingCount) || 1)));
    const minutesPerJp = Math.max(10, Math.min(120, Math.round(Number(ctx.minutesPerJp) || 40)));
    const jpPerMeeting = Math.max(
      1,
      Math.min(20, Math.round(Number(ctx.jpPerMeeting) || ((Number(ctx.jpCount) || 2) / meetingCount) || 2)),
    );
    const rawSchedules = Array.isArray(ctx.meetingSchedules) ? ctx.meetingSchedules : [];
    const meetingSchedules =
      meetingCount > 1
        ? Array.from({ length: meetingCount }, (_, idx) => {
            const o = (rawSchedules[idx] || {}) as Record<string, unknown>;
            const jp = Math.max(1, Math.min(20, Math.round(Number(o.jp) || jpPerMeeting)));
            const mPerJp = Math.max(10, Math.min(120, Math.round(Number(o.minutesPerJp) || minutesPerJp)));
            return { meetingNumber: idx + 1, jp, minutesPerJp: mPerJp, targetMinutes: jp * mPerJp };
          })
        : null;
    const totalJp = meetingSchedules
      ? meetingSchedules.reduce((acc, s) => acc + s.jp, 0)
      : Math.max(1, Math.round(Number(ctx.jpCount) || jpPerMeeting * meetingCount));
    const totalMinutes = meetingSchedules
      ? meetingSchedules.reduce((acc, s) => acc + s.targetMinutes, 0)
      : Math.max(20, Math.min(4000, Math.round(Number(ctx.totalMinutes) || totalJp * minutesPerJp)));
    const minutesPerMeeting = jpPerMeeting * minutesPerJp;
    const scheduleBreakdownText = meetingSchedules
      ? meetingSchedules
          .map((s) => `Pertemuan ${s.meetingNumber}: ${s.jp} JP × ${s.minutesPerJp} menit = ${s.targetMinutes} menit`)
          .join('; ')
      : '';
    const rawStimulus = (ctx.stimulus && typeof ctx.stimulus === 'object')
      ? (ctx.stimulus as Record<string, unknown>)
      : null;
    const stimulusTitle = String(rawStimulus?.title ?? '').trim().slice(0, 200);
    const stimulusBrief = String(rawStimulus?.brief ?? '').trim().slice(0, 1000);
    const stimulusContent = String(rawStimulus?.content ?? '').trim().slice(0, 4000);
    const hasStimulus = Boolean(stimulusContent || stimulusTitle || stimulusBrief);
    const lkpdTeacherBrief = String(ctx.lkpdTeacherBrief ?? '').trim().slice(0, 1500);
    const lkpdPreferredApproach = String(ctx.lkpdPreferredApproach ?? '').trim().slice(0, 120);
    const lkpdSystemInstruction = String(ctx.lkpdSystemInstruction ?? '').trim();

    const tps = (Array.isArray(ctx.tps) ? ctx.tps : [])
      .slice(0, 20)
      .map((t) => {
        const o = (t || {}) as Record<string, unknown>;
        return {
          id: String(o.id ?? '').trim().slice(0, 120),
          code: String(o.code ?? '').trim().slice(0, 40),
          description: String(o.description ?? '').trim().slice(0, 600),
          indicators: String(o.indicators ?? '').trim().slice(0, 600),
        };
      })
      .filter((t) => t.description);

    if (tps.length === 0) {
      res.status(400).json({ error: 'Pilih minimal 1 Tujuan Pembelajaran (TP) terlebih dahulu.' });
      return;
    }

    const atpSteps = (Array.isArray(ctx.atpSteps) ? ctx.atpSteps : [])
      .slice(0, 20)
      .map((a) => {
        const o = (a || {}) as Record<string, unknown>;
        const tpCodes = Array.isArray(o.tpCodes)
          ? o.tpCodes.map((c) => String(c ?? '').trim().slice(0, 40)).filter(Boolean).slice(0, 12)
          : [];
        const estJp = Number(o.estimatedJp);
        return {
          id: String(o.id ?? '').trim().slice(0, 120) || undefined,
          label: String(o.label ?? '').trim().slice(0, 600),
          element: String(o.element ?? '').trim().slice(0, 160) || undefined,
          tpCodes: tpCodes.length > 0 ? tpCodes : undefined,
          estimatedJp: Number.isFinite(estJp) && estJp > 0 ? estJp : undefined,
        };
      })
      .filter((a) => a.label);

    startTpAtpJob(res, async (ai) => {
      const meetingRule =
        meetingCount > 1
          ? `ATURAN PERTEMUAN (${meetingCount} PERTEMUAN — WAJIB DIPISAH UTUH): Seluruh TP diajarkan dalam ${meetingCount} pertemuan (${scheduleBreakdownText}; total ${totalJp} JP = ${totalMinutes} menit). Setiap pertemuan WAJIB berdiri sendiri secara lengkap dan TIDAK BOLEH dicampur antara pertemuan ke-1, ke-2, dst.`
          : `ATURAN PERTEMUAN: 1 kali pertemuan (${jpPerMeeting} JP × ${minutesPerJp} menit = ${totalMinutes} menit).`;

      const atpStopwords = new Set([
        'yang', 'dan', 'atau', 'dengan', 'untuk', 'pada', 'dalam', 'dari', 'ke', 'di',
        'akan', 'dapat', 'secara', 'melalui', 'serta', 'agar', 'sebagai', 'peserta', 'didik',
        'siswa', 'mampu', 'bisa', 'oleh', 'ini', 'itu', 'tersebut', 'tentang', 'berbagai',
        'sesuai', 'berdasarkan', 'antara', 'lain', 'lainnya', 'hingga', 'maupun', 'juga',
      ]);
      const extractAtpKw = (text: string): string[] => {
        const seen = new Set<string>();
        const out: string[] = [];
        for (const rawWord of text.toLowerCase().replace(/[^a-z0-9\s-]/gi, ' ').split(/\s+/)) {
          const w = rawWord.trim();
          if (w.length < 4 || atpStopwords.has(w) || seen.has(w)) continue;
          seen.add(w);
          out.push(w);
          if (out.length >= 6) break;
        }
        return out;
      };

      const atpRule = atpSteps.length > 0
        ? `ATURAN ATP TERPILIH (WAJIB DIPERTIMBANGKAN & DISELARASKAN KE KATA KUNCI):\nGuru memilih ${atpSteps.length} Alur Tujuan Pembelajaran (ATP) berikut yang terkoneksi dengan TP:\n${atpSteps.map((a, i) => {
            const kws = extractAtpKw(a.label);
            return `${i + 1}. ${a.label}${a.tpCodes?.length ? ` [TP: ${a.tpCodes.join(', ')}]` : ''}${kws.length ? `\n   ↳ Kata kunci awal ATP ${i + 1}: ${kws.join(', ')}` : ''}`;
          }).join('\n')}\nPastikan pengalaman belajar, tahapan aktivitas, pertanyaan pemantik, asesmen (awal, formatif, sumatif), LKPD, dan rubrik disusun berdasarkan pertimbangan TP DAN kata kunci setiap ATP terpilih secara utuh.`
        : '';

      const stimulusRule = hasStimulus
        ? `ATURAN STIMULUS GURU (WAJIB DIINTEGRASIKAN): Guru telah menyiapkan stimulus berjudul "${stimulusTitle || 'Stimulus Utama'}". Gunakan isi/gambaran stimulus ini sebagai jangkar kontekstual utama pada pertanyaan pemantik, kegiatan awal/mengamati, soal LKPD (masukkan atau rujuk stimulus ini di stimulusText), serta asesmen dan rubrik.`
        : '';

      const lkpdFormatCatalog = [
        'Peta Konsep Visual / Mind Mapping',
        'Studi Kasus & Debat Mini',
        'Poster / Infografis Kampanye',
        'Investigasi & Wawancara Mini',
        'Bermain Peran (Roleplay / Simulasi)',
        'Kartu Argumen / Sortir & Klasifikasi',
        'Jurnal Observasi / Eksperimen Mini',
        'Tantangan Detektif Teks / Teka-Teki Analisis',
        'Komik Strip / Cerita Visual Kreatif',
        'Galeri Berjalan (Gallery Walk)',
      ];
      const shuffledFormats = [...lkpdFormatCatalog].sort(() => Math.random() - 0.5);
      const suggestedFormats = shuffledFormats.slice(0, Math.max(2, Math.min(meetingCount, 5)));

      const moduleInstructions: Record<string, string> = {
        design: [
          'Anda adalah pakar desain pembelajaran Kurikulum Merdeka dan Pembelajaran Mendalam (Deep Learning).',
          'Tugas: Susun Desain Pembelajaran (Praktik Pedagogis, Kemitraan, Lingkungan, Pemanfaatan Digital, Media, Diferensiasi, Pertanyaan Pemantik, Pengetahuan Awal, dan Rekomendasi Dimensi Profil Lulusan).',
          meetingRule,
          atpRule,
          stimulusRule,
          'ATURAN KETAT:',
          '1. Nilai apakah `selectedModel` cocok dengan kata kerja operasional (KKO), produk pada `tps`, serta alur `atpSteps` terpilih. Jika kurang cocok, isi `modelFitStatus: "perlu_penyesuaian"`, jelaskan secara jujur di `modelWarning`, dan usulkan model alternatif di `suggestedAlternativeModel`.',
          '2. Gunakan istilah 8 Dimensi Profil Lulusan resmi: "Keimanan dan Ketakwaan terhadap Tuhan YME", "Kewargaan", "Penalaran Kritis", "Kreativitas", "Kolaborasi", "Kemandirian", "Kesehatan", "Komunikasi". Rekomendasikan hanya 2–4 dimensi yang PALING relevan (jangan pilih semua 8).',
          '3. Pemanfaatan digital harus bersifat opsional/realistis (tetap jalan jika fasilitas minim).',
          '4. Bahasa Indonesia formal, konkret, langsung dapat dipakai guru SMP/SD/SMA.',
        ].filter(Boolean).join('\n'),
        experience: [
          'Anda adalah praktisi Pembelajaran Mendalam (Mindful, Meaningful, Joyful) untuk EduLog Pro.',
          meetingCount > 1
            ? `Tugas: Susun array \`meetingExperiences\` berisi TEPAT ${meetingCount} objek pertemuan yang TERPISAH UTUH (Pertemuan 1, Pertemuan 2, ..., Pertemuan ${meetingCount}).`
            : 'Tugas: Susun modul PENGALAMAN BELAJAR operasional dalam 3 fase wajib: `memahami` (Pendahuluan), `mengaplikasi` (Kegiatan Inti), dan `merefleksi` (Penutup).',
          meetingRule,
          atpRule,
          stimulusRule,
          meetingCount > 1
            ? `ATURAN PEMISAHAN PERTEMUAN (WAJIB):
- Selesaikan dulu seluruh rangkaian tiap pertemuan (\`memahami\` → \`mengaplikasi\` → \`merefleksi\` sampai tuntas sesuai durasi masing-masing: ${scheduleBreakdownText}).
- DILARANG mencampur langkah Pertemuan 1 dan Pertemuan 2 dalam satu fase/tabel.
- Isi \`title\` (fokus materi pertemuan tersebut) dan \`focusTp\` (kode TP yang disasar pertemuan tersebut).
- Pada setiap pertemuan, fase \`mengaplikasi\` mengikuti sintaks model "${selectedModel === 'Lainnya' ? customModelName || 'Model Kustom' : selectedModel}" yang relevan untuk pertemuan itu (boleh menyelesaikan siklus sintaks penuh tiap pertemuan dengan pendalaman bertahap, atau membagi sintaks logis tanpa membingungkan guru).`
            : `ATURAN SINTAKS: Fase \`mengaplikasi\` WAJIB mengikuti urutan sintaks model "${selectedModel === 'Lainnya' ? customModelName || 'Model Kustom' : selectedModel}" yang diberikan di \`modelSyntax\` secara PERSIS (satu step per sintaks).`,
          meetingCount > 1
            ? `ATURAN WAKTU: Di SETIAP objek pertemuan dalam \`meetingExperiences\`, jumlah \`durationMinutes\` dari \`memahami\` + \`mengaplikasi\` + \`merefleksi\` HARUS tepat sesuai jadwalnya (${scheduleBreakdownText}).`
            : `ATURAN WAKTU: Total \`durationMinutes\` seluruh step di \`memahami\` + \`mengaplikasi\` + \`merefleksi\` HARUS tepat sama dengan ${totalMinutes} menit.`,
          'ATURAN KUALITAS:',
          '- Tulis `teacherActivity` dan `studentActivity` secara konkret dan operasional (sebut topik materi dan aksi nyata, bukan kalimat klise/generik) serta selaraskan urutan tahapan dengan `atpSteps` terpilih.',
          '- Integrasikan prinsip Mindful (kesadaran/fokus), Meaningful (konteks nyata/alasan), dan Joyful (interaktif/apresiasi/ice breaking ringan) secara alami.',
          '- Cantumkan tautan `tpLink` (kode TP) dan `assessmentLink` pada setiap langkah.',
          '- Sertakan `teacherReflection` dan `remedialEnrichment` yang aplikatif.',
        ].filter(Boolean).join('\n'),
        assessment: [
          'Anda adalah pakar asesmen autentik Kurikulum Merdeka.',
          meetingRule,
          atpRule,
          stimulusRule,
          'Tugas: Lakukan DUA analisis wajib terlebih dahulu:',
          '- `tpAnalyses`: analisis elemen setiap TP (kompetensi, objek/materi, aktivitas, produk/unjuk kerja, indikator, bentuk sumatif yang tepat).',
          atpSteps.length > 0
            ? `- \`atpAnalyses\`: WAJIB buat TEPAT ${atpSteps.length} entri (satu untuk SETIAP ATP terpilih, berurutan 1..${atpSteps.length}). Ekstrak 3–6 KATA KUNCI paling penting dari setiap kalimat ATP (\`keywords\`: KKO + istilah konsep/objek materi inti), tulis \`cognitiveAction\` (tuntutan berpikir/keterampilan dari KKO ATP tersebut), \`alignedAssessmentFocus\` (fokus terukur yang langsung menguji kata kunci ATP), dan \`recommendedInstrument\` (bentuk instrumen/bukti paling tepat).`
            : '- `atpAnalyses`: kembalikan array kosong `[]` karena belum ada ATP terpilih.',
          'Kemudian susun ketiga komponen asesmen yang WAJIB terkoneksi langsung dengan kata kunci setiap ATP terpilih:',
          '1. `diagnostic` (Asesmen Awal): tepat 2–3 pertanyaan lisan pemantik + tujuan + aspek diamati + interpretasi hasil + `atpKeywordFocus` (kata kunci ATP yang dipetakan).',
          '2. `formative` (Asesmen Formatif): 3–5 baris tabel observasi proses yang mencakup SELURUH ATP terpilih. Setiap baris wajib mencantumkan `atpKeywordFocus` berisi kata kunci spesifik dari ATP terkait, indikator teramati, teknik, contoh bukti nyata, dan tindak lanjut.',
          '3. `summative` (Asesmen Sumatif): WAJIB selaras dengan kompetensi dominan TP DAN seluruh kata kunci ATP terpilih (Menulis→Produk/Karya tertulis, Berbicara→Unjuk kerja lisan/presentasi, Menyimak→Pemahaman simakan, Membaca/Memirsa→Analisis teks, Menganalisis/Membandingkan→Tugas analisis berbasis bukti). Pastikan setiap butir dalam `tasks` secara eksplisit menguji kata kunci ATP terkait, dan jelaskan di `rationale` bagaimana instrumen mencakup TP sekaligus kata kunci ATP.',
        ].filter(Boolean).join('\n'),
        lkpd: [
          '### INSTRUKSI SISTEM AI — GENERATOR LKPD ADAPTIF DAN MENDALAM',
          lkpdSystemInstruction
            ? `PEDOMAN SISTEM AKTIF (DIATUR ADMIN — WAJIB DIIKUTI SEPENUHNYA):\n${lkpdSystemInstruction}`
            : [
                'Bertindaklah sebagai ahli desain pembelajaran, pengembang perangkat ajar, dan perancang LKPD profesional yang memahami karakteristik pembelajaran Kurikulum Merdeka.',
                'Tugas Anda adalah menghasilkan LKPD yang berkualitas tinggi, kontekstual, mendalam, variatif, dan benar-benar sesuai dengan karakteristik materi serta tujuan pembelajaran yang diberikan.',
                'A. PRINSIP UTAMA PENYUSUNAN: Analisis terlebih dahulu seluruh data RRP Modular yang tersedia (`cpText`, `tps`, `atpSteps`, `materialNames`, `materialDescription`, `selectedModel`, `existingDesign`, `existingExperience`, `existingAssessment`, `stimulus`, `totalMinutes`, `meetingSchedules`). Gunakan spesifikasi atau arahan tambahan guru sebagai pertimbangan utama. Pastikan setiap aktivitas berhubungan langsung dengan `tps`. Hindari pola monoton dan sekadar mengganti judul template yang sama.',
                'B. PRINSIP VARIASI DAN ADAPTASI: Pilih pendekatan (`approach`) dan format (`activityFormat`) paling relevan: Investigasi dan pengamatan, Eksperimen dan praktik, Problem Based Learning, Project Based Learning, Studi kasus, Analisis teks dan informasi, Simulasi dan permainan edukatif, Diskusi dan kolaborasi, atau Kreasi produk/karya.',
                'C. PRINSIP KEDALAMAN PEMBELAJARAN: Hindari hafalan/soal sederhana. Kembangkan 4–5 `tasks` bertahap (isi `cognitiveLevel` tiap tugas): Memahami informasi/fenomena → Menerapkan konsep → Menganalisis hubungan → Mengevaluasi/Berargumentasi → Menghasilkan solusi/karya/produk bila sesuai TP.',
                'D. PRINSIP KONTEKSTUALISASI: Gunakan situasi kehidupan siswa Indonesia, sekolah, masyarakat, dan budaya lokal. Stimulus (`stimulusText`) autentik, informatif, dan dibutuhkan untuk menyelesaikan tugas.',
                'E. PRINSIP KUALITAS INSTRUKSI: Wajib memuat `objective` jelas, `studentInstructions` spesifik, `stimulusText` memadai, `activitySteps` operasional, `tasks` dengan `answerSpace` & `successNote`, serta `successCriteria`. DILARANG instruksi kabur seperti "diskusikan bersama kelompok" tanpa topik dan hasil yang dituntut.',
                'F. PRINSIP DIFERENSIASI: Isi `scaffoldingHint` dengan bantuan bertahap/pengayaan sesuai fase dan kelas tanpa menghilangkan tantangan berpikir.',
                'G. PEMERIKSAAN KUALITAS 8 BUTIR (`qualityChecklist`): Evaluasi & perbaiki sebelum output; isi 8 ringkasan verifikasi singkat.',
              ].join('\n'),
          meetingRule,
          atpRule,
          stimulusRule,
          lkpdPreferredApproach
            ? `PENDEKATAN PILIHAN GURU (PRIORITAS UTAMA): "${lkpdPreferredApproach}". Rancang struktur aktivitas, format tugas, dan produk akhir agar benar-benar mencerminkan pendekatan ini.`
            : '',
          lkpdTeacherBrief
            ? `ARAHAN / SPESIFIKASI TAMBAHAN GURU (WAJIB MENJADI PERTIMBANGAN UTAMA):\n${lkpdTeacherBrief}`
            : '',
          meetingCount > 1
            ? `WAJIB hasilkan array \`meetingLkpds\` berisi TEPAT ${meetingCount} dokumen LKPD TERPISAH (LKPD Pertemuan 1, ..., Pertemuan ${meetingCount}). SETIAP LKPD wajib memiliki \`meetingNumber\`, \`title\` menyebutkan "Pertemuan X", \`estimatedMinutes\` sesuai jadwalnya (${scheduleBreakdownText}), serta \`approach\`/\`activityFormat\` yang BERBEDA & progresif antarpertemuan (saran kombinasi: ${suggestedFormats.join(' vs ')}).`
            : `Set \`estimatedMinutes\` realistis sesuai alokasi waktu inti/total (${totalMinutes} menit). Saran format segar: ${suggestedFormats[0]}.`,
          `Ragam format inspirasi: ${lkpdFormatCatalog.join(', ')}. Jika format bersifat visual/kreatif/interaktif (Peta Konsep, Poster/Infografis, Komik Strip, Roleplay, Debat Mini, Kartu Argumen), kosongkan \`workspaceTable\` (\`{ "title": "", "columns": [], "rows": [] }\`) dan tulis panduan ruang kerja konkret di \`creativeWorkspacePrompt\`. Hanya isi \`workspaceTable\` bila aktivitas benar-benar membutuhkan tabel data/observasi/perbandingan.`,
          'Isi lengkap seluruh field JSON wajib: `activityFormat`, `approach`, `estimatedMinutes`, `title`, `objective`, `studentInstructions`, `toolsAndMaterials`, `stimulusText`, `activitySteps`, `tasks` (dengan `cognitiveLevel`, `prompt`, `answerSpace`, `successNote`), `successCriteria`, `scaffoldingHint`, `qualityChecklist` (8 butir), `expectedProduct`, dan `studentReflection`.',
          'Prioritaskan kualitas pengalaman belajar, bahasa Indonesia komunikatif, sistematis, operasional, rapi, dan siap dicetak.',
        ].filter(Boolean).join('\n'),
        rubric: [
          'Anda adalah pakar penilaian rubrik autentik Kurikulum Merdeka.',
          meetingRule,
          atpRule,
          stimulusRule,
          'Tugas: Susun RUBRIK PENILAIAN skala 1–4 yang spesifik, teramati, dan terukur per indikator (1 Kurang, 2 Cukup, 3 Baik, 4 Sangat Baik).',
          'ATURAN KETAT:',
          '1. Buat 4–5 kriteria `lkpdCriteria` yang mengacu langsung pada TP, ATP terpilih, dan LKPD, dengan deskriptor level 1–4 yang JELAS perbedaannya secara kualitatif/kuantitatif (hindari kalimat malas seperti "baik/sangat baik" tanpa bukti teramati).',
          '2. Total `weightPercent` di `lkpdCriteria` harus berjumlah 100.',
          '3. Set `includePresentationRubric: true` dan isi `presentationCriteria` (bobot total 100) HANYA jika TP secara eksplisit menuntut keterampilan berbicara/presentasi/unjuk kerja lisan. Jika tidak, set `false` dan `presentationCriteria: []` lalu jelaskan alasannya di `presentationRationale`.',
          '4. Cantumkan rumus transparan: "Nilai akhir = (Skor perolehan / Skor maksimal) × 100" di `scoreFormulaNote`.',
        ].filter(Boolean).join('\n'),
        alignment: [
          'Anda adalah auditor kualitas perangkat ajar (Learning Alignment Checker) EduLog Pro.',
          meetingRule,
          atpRule,
          stimulusRule,
          'Tugas: Periksa secara JUJUR, KRITIS, dan mendalam keselarasan antara:',
          '1. TP & ATP terpilih → Desain & Model Pembelajaran',
          `2. Alokasi Waktu & Jumlah Pertemuan (${meetingCount} pertemuan × ${jpPerMeeting} JP = ${totalJp} JP / ${totalMinutes} menit) → Langkah Pembelajaran`,
          '3. TP & ATP terpilih → Langkah Pengalaman Belajar',
          '4. TP, ATP terpilih & Stimulus Guru → LKPD (termasuk variasi bentuk aktivitas)',
          '5. TP & ATP terpilih → Indikator Asesmen (Awal, Formatif, Sumatif)',
          '6. Asesmen & LKPD → Rubrik Penilaian',
          'ATURAN KEJUJURAN: Beri status "Sesuai" | "Perlu perbaikan" | "Belum terukur". JANGAN pernah memberi "Sesuai" jika ada komponen yang kosong, tidak terukur, keterampilan TP/ATP tidak muncul di asesmen/rubrik, atau waktu tidak seimbang.',
        ].filter(Boolean).join('\n'),
      };

      const variationId = crypto.randomUUID();
      const variationTimestamp = new Date().toISOString();
      const variationStyles = [
        'fokus pada studi kasus keseharian peserta didik Indonesia yang autentik',
        'fokus pada pendekatan penemuan kontekstual dan dialog kolaboratif yang segar',
        'fokus pada analogi konkret, observasi lingkungan sekitar, dan pemecahan masalah nyata',
        'fokus pada tantangan kreatif bertahap dan refleksi kritis yang menggugah rasa ingin tahu',
        'fokus pada skenario proyek mini aplikatif yang memicu keterlibatan aktif setiap siswa',
      ];
      const chosenStyle = variationStyles[Math.floor(Math.random() * variationStyles.length)];

      const promptPayload = JSON.stringify({
        ...ctx,
        tps,
        atpSteps: atpSteps.length > 0 ? atpSteps : undefined,
        modelSyntax: modelSyntax.length > 0 ? modelSyntax : undefined,
        meetingCount,
        jpPerMeeting,
        jpCount: totalJp,
        minutesPerJp,
        totalMinutes,
        minutesPerMeeting,
        stimulus: hasStimulus
          ? { title: stimulusTitle, brief: stimulusBrief, content: stimulusContent }
          : undefined,
        variationSeed: variationId,
        generatedAt: variationTimestamp,
      });

      const expSchemaBase = RPP_SCHEMAS.experience as { properties: Record<string, unknown> };
      const singlePhaseProps = {
        memahami: expSchemaBase.properties.memahami,
        mengaplikasi: expSchemaBase.properties.mengaplikasi,
        merefleksi: expSchemaBase.properties.merefleksi,
      };
      const moduleSchema: Record<string, unknown> =
        moduleKey === 'experience' && meetingCount > 1
          ? {
              type: 'object',
              properties: {
                meetingExperiences: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      meetingNumber: { type: 'number' },
                      title: { type: 'string' },
                      focusTp: { type: 'string' },
                      ...singlePhaseProps,
                    },
                    required: ['meetingNumber', 'title', 'focusTp', 'memahami', 'mengaplikasi', 'merefleksi'],
                  },
                },
                teacherReflection: { type: 'string' },
                remedialEnrichment: { type: 'string' },
              },
              required: ['meetingExperiences', 'teacherReflection', 'remedialEnrichment'],
            }
          : moduleKey === 'lkpd' && meetingCount > 1
            ? {
                type: 'object',
                properties: {
                  meetingLkpds: {
                    type: 'array',
                    items: RPP_SCHEMAS.lkpd,
                  },
                },
                required: ['meetingLkpds'],
              }
            : RPP_SCHEMAS[moduleKey];

      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        generation_config: { thinking_level: 'low' },
        system_instruction: `${moduleInstructions[moduleKey]}\n\nATURAN ORISINALITAS & VARIASI REAL-TIME (ID: ${variationId}, waktu: ${variationTimestamp}):\n- Tulis seluruh isi secara ORISINAL dari awal menggunakan pemikiran pedagogis nyata — DILARANG menggunakan kalimat template berulang atau klise buku teks generik.\n- Gunakan gaya pengembangan: ${chosenStyle}.\n- Variasikan pembukaan, contoh konkret, analogi, pertanyaan pemantik, dan struktur kalimat agar setiap kali guru menekan Generate/Generate Ulang, hasilnya selalu berbeda, kaya, dan relevan langsung dengan materi.`,
        input: `Hasilkan modul "${moduleKey}" secara lengkap, kontekstual, unik (ID variasi: ${variationId}), dan siap dipakai guru berdasarkan data EduLog Pro berikut:\n${promptPayload}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: moduleSchema,
        },
      });

      const rawJson = (interaction.output_text || '').trim();
      if (!rawJson) {
        return { ok: false, statusCode: 502, error: 'AI tidak mengembalikan data modul. Silakan coba ulang.' };
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawJson) as Record<string, unknown>;
      } catch {
        return { ok: false, statusCode: 502, error: 'Respons AI tidak dalam format JSON yang valid. Silakan coba lagi.' };
      }

      const makeId = (prefix: string, idx: number) => `${prefix}-${Date.now().toString(36)}-${idx}`;

      if (moduleKey === 'design') {
        return {
          ok: true,
          statusCode: 200,
          data: {
            selectedModel: selectedModel as string,
            customModelName: customModelName || undefined,
            modelFitStatus: parsed.modelFitStatus === 'perlu_penyesuaian' ? 'perlu_penyesuaian' : 'sesuai',
            modelRationale: String(parsed.modelRationale ?? '').trim(),
            modelWarning: String(parsed.modelWarning ?? '').trim() || undefined,
            suggestedAlternativeModel: String(parsed.suggestedAlternativeModel ?? '').trim() || undefined,
            pedagogicalStrategy: String(parsed.pedagogicalStrategy ?? '').trim(),
            methodDetail: String(parsed.methodDetail ?? '').trim(),
            partnership: String(parsed.partnership ?? '').trim(),
            learningEnvironment: String(parsed.learningEnvironment ?? '').trim(),
            digitalUtilization: String(parsed.digitalUtilization ?? '').trim(),
            mediaResources: String(parsed.mediaResources ?? '').trim(),
            differentiation: String(parsed.differentiation ?? '').trim(),
            essentialQuestions: String(parsed.essentialQuestions ?? '').trim(),
            initialKnowledge: String(parsed.initialKnowledge ?? '').trim(),
            recommendedDimensions: Array.isArray(parsed.recommendedDimensions)
              ? parsed.recommendedDimensions.map((d) => String(d ?? '').trim()).filter(Boolean).slice(0, 5)
              : [],
            dimensionRecommendationReason: String(parsed.dimensionRecommendationReason ?? '').trim(),
            cpTextSnapshot: String(ctx.cpText ?? '').trim(),
          },
        };
      }

      if (moduleKey === 'experience') {
        const mapSteps = (phaseObj: unknown, prefix: string) => {
          const steps = Array.isArray((phaseObj as Record<string, unknown>)?.steps)
            ? ((phaseObj as Record<string, unknown>).steps as Array<Record<string, unknown>>)
            : [];
          return steps.slice(0, 10).map((s, idx) => ({
            id: makeId(prefix, idx),
            syntaxLabel: String(s.syntaxLabel ?? `Langkah ${idx + 1}`).trim(),
            teacherActivity: String(s.teacherActivity ?? '').trim(),
            studentActivity: String(s.studentActivity ?? '').trim(),
            mediaResource: String(s.mediaResource ?? 'LKPD & buku teks').trim(),
            durationMinutes: Math.max(2, Math.round(Number(s.durationMinutes) || 10)),
            tpLink: String(s.tpLink ?? tps[0]?.code ?? 'TP').trim(),
            assessmentLink: String(s.assessmentLink ?? 'Observasi Formatif').trim(),
            principleTag: normalizePrincipleTag(s.principleTag),
            specialNote: String(s.specialNote ?? '').trim() || undefined,
          }));
        };
        const buildPhaseBlockSet = (source: Record<string, unknown>, idSuffix: string, targetMins: number) => {
          const rawPhases = {
            memahami: mapSteps(source.memahami, `mem${idSuffix}`),
            mengaplikasi: mapSteps(source.mengaplikasi, `apl${idSuffix}`),
            merefleksi: mapSteps(source.merefleksi, `ref${idSuffix}`),
          };
          normalizeStepDurationsToTotal(rawPhases, targetMins);
          return {
            memahami: {
              title: 'Memahami (Pendahuluan)',
              subtitle: 'Menghadirkan kesadaran penuh, koneksi bermakna, dan kesiapan belajar',
              principleFocus: 'Mindful & Meaningful',
              steps: rawPhases.memahami,
            },
            mengaplikasi: {
              title: 'Mengaplikasi (Kegiatan Inti)',
              subtitle: `Sintaks ${selectedModel === 'Lainnya' ? customModelName || 'Model Kustom' : selectedModel}`,
              principleFocus: 'Meaningful & Joyful',
              steps: rawPhases.mengaplikasi,
            },
            merefleksi: {
              title: 'Merefleksi (Penutup)',
              subtitle: 'Penguatan makna, refleksi diri, apresiasi, dan tindak lanjut',
              principleFocus: 'Mindful & Joyful',
              steps: rawPhases.merefleksi,
            },
          };
        };

        if (meetingCount > 1 && Array.isArray(parsed.meetingExperiences) && parsed.meetingExperiences.length > 0) {
          const rawMeetings = parsed.meetingExperiences.slice(0, meetingCount) as Array<Record<string, unknown>>;
          const meetingExperiences = rawMeetings.map((m, idx) => {
            const mNum = Math.max(1, Math.round(Number(m?.meetingNumber) || idx + 1));
            const mTarget = meetingSchedules?.[idx]?.targetMinutes || minutesPerMeeting;
            const blocks = buildPhaseBlockSet(m || {}, `-p${mNum}`, mTarget);
            return {
              meetingNumber: mNum,
              title: String(m?.title ?? `Pertemuan ${mNum}`).trim(),
              focusTp: String(m?.focusTp ?? tps[0]?.code ?? 'TP').trim(),
              targetMinutes: mTarget,
              ...blocks,
            };
          });
          const first = meetingExperiences[0];
          return {
            ok: true,
            statusCode: 200,
            data: {
              memahami: first.memahami,
              mengaplikasi: first.mengaplikasi,
              merefleksi: first.merefleksi,
              meetingExperiences,
              teacherReflection: String(parsed.teacherReflection ?? '').trim(),
              remedialEnrichment: String(parsed.remedialEnrichment ?? '').trim(),
            },
          };
        }

        const singleBlocks = buildPhaseBlockSet(parsed, '', totalMinutes);
        return {
          ok: true,
          statusCode: 200,
          data: {
            ...singleBlocks,
            teacherReflection: String(parsed.teacherReflection ?? '').trim(),
            remedialEnrichment: String(parsed.remedialEnrichment ?? '').trim(),
          },
        };
      }

      if (moduleKey === 'rubric') {
        const mapCriteria = (list: unknown, prefix: string) =>
          (Array.isArray(list) ? list : []).slice(0, 8).map((c, idx) => {
            const o = (c || {}) as Record<string, unknown>;
            return {
              id: makeId(prefix, idx),
              aspect: String(o.aspect ?? `Aspek ${idx + 1}`).trim(),
              indicator: String(o.indicator ?? '').trim(),
              tpLink: String(o.tpLink ?? tps[0]?.code ?? 'TP').trim(),
              weightPercent: Math.max(5, Math.round(Number(o.weightPercent) || 25)),
              level1: String(o.level1 ?? '').trim(),
              level2: String(o.level2 ?? '').trim(),
              level3: String(o.level3 ?? '').trim(),
              level4: String(o.level4 ?? '').trim(),
            };
          });
        const lkpdCriteria = mapCriteria(parsed.lkpdCriteria, 'rlk');
        normalizeRubricWeightsTo100(lkpdCriteria);
        const tpCombinedText = tps.map((t) => `${t.description} ${t.indicators}`).join(' ').toLowerCase();
        const tpNeedsPresentation =
          /(berbicara|mempresentasi|menyajikan secara lisan|berargumen|pidato|wawancara|ceramah|debat|diskusi lisan|unjuk kerja lisan)/.test(
            tpCombinedText,
          );
        const includePres = Boolean(parsed.includePresentationRubric) && tpNeedsPresentation;
        const presCriteria = includePres ? mapCriteria(parsed.presentationCriteria, 'rpr') : [];
        if (presCriteria.length > 0) normalizeRubricWeightsTo100(presCriteria);
        return {
          ok: true,
          statusCode: 200,
          data: {
            scoreFormulaNote:
              String(parsed.scoreFormulaNote ?? '').trim() ||
              'Nilai akhir = (Skor perolehan / Skor maksimal) × 100. Total bobot kriteria = 100%.',
            lkpdRubricTitle: String(parsed.lkpdRubricTitle ?? 'Rubrik Penilaian LKPD').trim(),
            lkpdCriteria,
            includePresentationRubric: includePres && presCriteria.length > 0,
            presentationRationale:
              includePres && presCriteria.length > 0
                ? String(parsed.presentationRationale ?? '').trim()
                : 'Rubrik presentasi tidak diaktifkan karena TP yang dipilih tidak secara eksplisit menuntut keterampilan berbicara/presentasi lisan.',
            presentationCriteria: presCriteria,
            teacherScoringNotes: String(parsed.teacherScoringNotes ?? '').trim() || undefined,
          },
        };
      }

      if (moduleKey === 'alignment') {
        const checks = (Array.isArray(parsed.checks) ? parsed.checks : []).slice(0, 10).map((item) => {
          const o = (item || {}) as Record<string, unknown>;
          const st = String(o.status ?? '');
          const status =
            st === 'Sesuai' || st === 'Perlu perbaikan' || st === 'Belum terukur' ? st : 'Perlu perbaikan';
          return {
            dimension: String(o.dimension ?? '').trim(),
            sourceRef: String(o.sourceRef ?? '').trim(),
            targetRef: String(o.targetRef ?? '').trim(),
            status,
            finding: String(o.finding ?? '').trim(),
            recommendation: String(o.recommendation ?? '').trim(),
          };
        });
        const sesuaiCount = checks.filter((c) => c.status === 'Sesuai').length;
        const hasUnmeasured = checks.some((c) => c.status === 'Belum terukur');
        const score = checks.length > 0 ? Math.round((sesuaiCount / checks.length) * 100) : 0;
        const overallStatus = hasUnmeasured
          ? 'Belum terukur'
          : sesuaiCount === checks.length && checks.length > 0
            ? 'Sesuai'
            : 'Perlu perbaikan';
        return {
          ok: true,
          statusCode: 200,
          data: {
            overallStatus,
            overallScorePercent: score,
            summary: String(parsed.summary ?? '').trim(),
            checks,
            checkedAt: new Date().toISOString(),
            engine: 'ai',
          },
        };
      }

      if (moduleKey === 'lkpd') {
        const normalizeLkpdObject = (item: Record<string, unknown>, fallbackMeetingNum?: number) => {
          const wt =
            item.workspaceTable && typeof item.workspaceTable === 'object'
              ? (item.workspaceTable as Record<string, unknown>)
              : {};
          const columns = Array.isArray(wt.columns)
            ? wt.columns.map((c) => String(c ?? '').trim()).filter(Boolean)
            : [];
          const rows =
            columns.length > 0 && Array.isArray(wt.rows)
              ? wt.rows.map((row) =>
                  Array.isArray(row)
                    ? { cells: row.map((cell) => String(cell ?? '')) }
                    : row && typeof row === 'object' && Array.isArray((row as { cells?: unknown }).cells)
                      ? { cells: (row as { cells: unknown[] }).cells.map((cell) => String(cell ?? '')) }
                      : { cells: [] },
                )
              : [];
          return {
            meetingNumber: fallbackMeetingNum ?? (Number(item.meetingNumber) || undefined),
            activityFormat: String(item.activityFormat ?? '').trim() || undefined,
            approach: String(item.approach ?? '').trim() || undefined,
            estimatedMinutes: Number.isFinite(Number(item.estimatedMinutes)) && Number(item.estimatedMinutes) > 0
              ? Math.round(Number(item.estimatedMinutes))
              : undefined,
            ...(lkpdTeacherBrief ? { teacherGuidance: lkpdTeacherBrief } : {}),
            creativeWorkspacePrompt: String(item.creativeWorkspacePrompt ?? '').trim() || undefined,
            title: String(item.title ?? (fallbackMeetingNum ? `LKPD Pertemuan ${fallbackMeetingNum}` : 'LKPD')).trim(),
            subtitle: String(item.subtitle ?? '').trim(),
            objective: String(item.objective ?? '').trim(),
            studentInstructions: Array.isArray(item.studentInstructions)
              ? item.studentInstructions.map((x) => String(x ?? '').trim()).filter(Boolean)
              : [],
            toolsAndMaterials: Array.isArray(item.toolsAndMaterials)
              ? item.toolsAndMaterials.map((x) => String(x ?? '').trim()).filter(Boolean)
              : [],
            stimulusText: String(item.stimulusText ?? '').trim(),
            activitySteps: Array.isArray(item.activitySteps)
              ? item.activitySteps.map((x) => String(x ?? '').trim()).filter(Boolean)
              : [],
            tasks: (Array.isArray(item.tasks) ? item.tasks : []).map((t, idx) => {
              const tObj = (t || {}) as Record<string, unknown>;
              return {
                number: Math.max(1, Number(tObj.number) || idx + 1),
                cognitiveLevel: String(tObj.cognitiveLevel ?? '').trim() || undefined,
                prompt: String(tObj.prompt ?? '').trim(),
                responseHint: String(tObj.responseHint ?? '').trim() || undefined,
                answerSpace: String(tObj.answerSpace ?? '').trim() || undefined,
                successNote: String(tObj.successNote ?? '').trim() || undefined,
              };
            }),
            workspaceTable: {
              title: columns.length > 0 ? String(wt.title ?? 'Tabel Kerja Peserta Didik').trim() : '',
              columns,
              rows,
            },
            successCriteria: Array.isArray(item.successCriteria)
              ? item.successCriteria.map((x) => String(x ?? '').trim()).filter(Boolean)
              : undefined,
            scaffoldingHint: String(item.scaffoldingHint ?? '').trim() || undefined,
            qualityChecklist: Array.isArray(item.qualityChecklist)
              ? item.qualityChecklist.map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 8)
              : undefined,
            expectedProduct: String(item.expectedProduct ?? '').trim(),
            studentReflection: Array.isArray(item.studentReflection)
              ? item.studentReflection.map((x) => String(x ?? '').trim()).filter(Boolean)
              : [],
          };
        };

        if (meetingCount > 1 && Array.isArray(parsed.meetingLkpds) && parsed.meetingLkpds.length > 0) {
          const meetingLkpds = (parsed.meetingLkpds as Array<Record<string, unknown>>)
            .slice(0, meetingCount)
            .map((item, idx) => normalizeLkpdObject(item || {}, Math.max(1, Math.round(Number(item?.meetingNumber) || idx + 1))));
          const first = meetingLkpds[0];
          return {
            ok: true,
            statusCode: 200,
            data: {
              ...first,
              meetingLkpds,
            },
          };
        }

        return { ok: true, statusCode: 200, data: normalizeLkpdObject(parsed) };
      }

      // assessment returns structured JSON directly matching schema
      return { ok: true, statusCode: 200, data: parsed };
    });
  });

  app.use(express.json({ limit: '128kb' }));

  app.post('/api/ai/assist', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const task = typeof body.task === 'string' ? body.task : '';
      if (!VALID_TASKS.has(task)) {
        res.status(400).json({ error: 'Jenis tugas asisten tidak valid.' });
        return;
      }

      const ai = createAiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Layanan asisten belum dikonfigurasi pada server ini (GEMINI_API_KEY belum tersedia). Seluruh fitur administrasi manual tetap dapat digunakan sepenuhnya.',
        });
        return;
      }

      const subject = String(body.subject ?? 'Umum').trim().slice(0, 100);
      const phase = String(body.phase ?? '').trim().slice(0, 40);
      const context = String(body.context ?? '').trim().slice(0, 3500);
      const extraInstruction = String(body.extraInstruction ?? '').trim().slice(0, 600);

      const promptParts = [
        `Tugas: ${TASK_PROMPTS[task as AiAssistTask]}`,
        `Mata Pelajaran: ${subject}${phase ? ` | Fase: ${phase}` : ''}`,
        context ? `Konteks Dokumen:\n${context}` : 'Konteks Dokumen: (belum diisi)',
      ];
      if (extraInstruction) {
        promptParts.push(`Arahan Tambahan Guru:\n${extraInstruction}`);
      }

      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        generation_config: { thinking_level: 'low' },
        system_instruction:
          'Anda adalah asisten penyusunan administrasi kurikulum Indonesia (Kurikulum Merdeka) untuk guru. Berikan respons ringkas, terstruktur, praktis dalam Bahasa Indonesia yang baku dan sopan. Hanya buat draf saran untuk ditinjau guru. Jangan pernah mengarang tanggal libur nasional resmi atau menyertakan identitas pribadi siswa.',
        input: promptParts.join('\n\n'),
        store: false,
      });

      const text = (interaction.output_text || '').trim();
      if (!text) {
        res.status(502).json({
          error: 'Asisten tidak mengembalikan teks saran. Silakan coba lagi atau isi secara manual.',
        });
        return;
      }

      res.json({ text });
    } catch (err) {
      console.error('AI assist error:', err);
      res.status(500).json({
        error:
          'Gagal menghubungi layanan asisten saat ini. Anda tetap dapat melanjutkan pekerjaan secara manual.',
      });
    }
  });

  app.get('/api/tp-atp/status', (_req, res) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan pada server ini.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`EduLog Pro server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
