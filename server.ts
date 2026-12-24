import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';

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

function getFileExt(fileName: string): string {
  const parts = fileName.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function isValidYmd(v: unknown): string {
  if (typeof v !== 'string') return '';
  const trimmed = v.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

async function extractSpreadsheetText(buffer: Buffer): Promise<{ text: string; sheetCount: number }> {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const sections: string[] = [];
  workbook.SheetNames.forEach((sheetName, idx) => {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) return;
    const csv = XLSX.utils.sheet_to_csv(sheet, { dateNF: 'yyyy-mm-dd', blankrows: false });
    if (csv.trim()) {
      sections.push(`=== SHEET ${idx + 1}: ${sheetName} ===\n${csv.slice(0, 12000)}`);
    }
  });
  return {
    text: sections.join('\n\n').slice(0, 48000),
    sheetCount: workbook.SheetNames.length,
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
  status: 'processing' | 'done' | 'error';
  createdAt: number;
  finishedAt?: number;
  statusCode?: number;
  data?: Record<string, unknown>;
  error?: string;
}

const CALENDAR_JOBS = new Map<string, CalendarJobRecord>();
const CALENDAR_JOB_TTL_MS = 15 * 60 * 1000;
const MAX_CALENDAR_JOBS = 30;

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
  app.use('/api', (req, res, next) => {
    const origin = String(req.headers.origin || '').replace(/\/+$/, '');
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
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
    TP_ATP_JOBS.set(jobId, { id: jobId, status: 'processing', createdAt: Date.now() });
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
              prompt: { type: 'string' },
              responseHint: { type: 'string' },
            },
            required: ['number', 'prompt'],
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
        expectedProduct: { type: 'string' },
        studentReflection: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'activityFormat',
        'title',
        'objective',
        'studentInstructions',
        'toolsAndMaterials',
        'stimulusText',
        'activitySteps',
        'tasks',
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

  app.post('/api/rpp/generate-stimulus/start', express.json({ limit: '128kb' }), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const title = String(body.title ?? '').trim().slice(0, 200);
    const brief = String(body.brief ?? '').trim().slice(0, 1500);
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

    startTpAtpJob(res, async (ai) => {
      const variationId = crypto.randomUUID();
      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        generation_config: { thinking_level: 'low' },
        system_instruction: [
          'Anda adalah penulis bahan ajar dan pakar Kurikulum Merdeka EduLog Pro.',
          'Tugas: Kembangkan STIMULUS PEMBELAJARAN berbahasa Indonesia yang hidup, kontekstual, dekat dengan pengalaman peserta didik di Indonesia, dan selaras dengan materi/TP.',
          'ATURAN:',
          '- Gunakan judul dan gambaran singkat guru sebagai inti cerita/fakta/fenomena.',
          '- Tulis 2–4 paragraf utuh (sekitar 160–320 kata) yang menggugah rasa ingin tahu, bernalar kritis, dan siap dipakai di kegiatan awal maupun LKPD.',
          '- Gunakan bahasa yang sesuai jenjang kelas siswa, tanpa simbol markdown seperti ** atau #.',
          `- ID variasi real-time: ${variationId}. Buat kalimat orisinal dan tidak klise.`,
        ].join('\n'),
        input: JSON.stringify({
          title: title || 'Stimulus Pembelajaran',
          brief,
          subject,
          className,
          materialNames,
          tps,
          variationSeed: variationId,
        }),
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
      return { ok: true, statusCode: 200, data: { content } };
    });
  });

  app.post('/api/rpp/generate-module/start', express.json({ limit: '512kb' }), (req, res) => {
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
    const totalJp = Math.max(1, Math.round(Number(ctx.jpCount) || jpPerMeeting * meetingCount));
    const totalMinutes = Math.max(20, Math.min(4000, Math.round(Number(ctx.totalMinutes) || totalJp * minutesPerJp)));
    const minutesPerMeeting = jpPerMeeting * minutesPerJp;
    const rawStimulus = (ctx.stimulus && typeof ctx.stimulus === 'object')
      ? (ctx.stimulus as Record<string, unknown>)
      : null;
    const stimulusTitle = String(rawStimulus?.title ?? '').trim().slice(0, 200);
    const stimulusBrief = String(rawStimulus?.brief ?? '').trim().slice(0, 1000);
    const stimulusContent = String(rawStimulus?.content ?? '').trim().slice(0, 4000);
    const hasStimulus = Boolean(stimulusContent || stimulusTitle || stimulusBrief);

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

    startTpAtpJob(res, async (ai) => {
      const meetingRule =
        meetingCount > 1
          ? `ATURAN PERTEMUAN (${meetingCount} PERTEMUAN — WAJIB DIPISAH UTUH): Seluruh TP diajarkan dalam ${meetingCount} pertemuan (${jpPerMeeting} JP/pertemuan × ${minutesPerJp} menit = ${minutesPerMeeting} menit per pertemuan; total ${totalJp} JP = ${totalMinutes} menit). Setiap pertemuan WAJIB berdiri sendiri secara lengkap dan TIDAK BOLEH dicampur antara pertemuan ke-1, ke-2, dst.`
          : `ATURAN PERTEMUAN: 1 kali pertemuan (${jpPerMeeting} JP × ${minutesPerJp} menit = ${totalMinutes} menit).`;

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
          stimulusRule,
          'ATURAN KETAT:',
          '1. Nilai apakah `selectedModel` cocok dengan kata kerja operasional (KKO) dan produk pada `tps`. Jika kurang cocok, isi `modelFitStatus: "perlu_penyesuaian"`, jelaskan secara jujur di `modelWarning`, dan usulkan model alternatif di `suggestedAlternativeModel`.',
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
          stimulusRule,
          meetingCount > 1
            ? `ATURAN PEMISAHAN PERTEMUAN (WAJIB):
- Selesaikan dulu seluruh rangkaian Pertemuan 1 (\`memahami\` → \`mengaplikasi\` → \`merefleksi\` sampai tuntas, total TEPAT ${minutesPerMeeting} menit), BARU kemudian objek Pertemuan 2 (\`memahami\` → \`mengaplikasi\` → \`merefleksi\` sampai tuntas, total TEPAT ${minutesPerMeeting} menit), dst.
- DILARANG mencampur langkah Pertemuan 1 dan Pertemuan 2 dalam satu fase/tabel.
- Isi \`title\` (fokus materi pertemuan tersebut) dan \`focusTp\` (kode TP yang disasar pertemuan tersebut).
- Pada setiap pertemuan, fase \`mengaplikasi\` mengikuti sintaks model "${selectedModel === 'Lainnya' ? customModelName || 'Model Kustom' : selectedModel}" yang relevan untuk pertemuan itu (boleh menyelesaikan siklus sintaks penuh tiap pertemuan dengan pendalaman bertahap, atau membagi sintaks logis tanpa membingungkan guru).`
            : `ATURAN SINTAKS: Fase \`mengaplikasi\` WAJIB mengikuti urutan sintaks model "${selectedModel === 'Lainnya' ? customModelName || 'Model Kustom' : selectedModel}" yang diberikan di \`modelSyntax\` secara PERSIS (satu step per sintaks).`,
          meetingCount > 1
            ? `ATURAN WAKTU: Di SETIAP objek pertemuan dalam \`meetingExperiences\`, jumlah \`durationMinutes\` dari \`memahami\` + \`mengaplikasi\` + \`merefleksi\` HARUS tepat ${minutesPerMeeting} menit.`
            : `ATURAN WAKTU: Total \`durationMinutes\` seluruh step di \`memahami\` + \`mengaplikasi\` + \`merefleksi\` HARUS tepat sama dengan ${totalMinutes} menit.`,
          'ATURAN KUALITAS:',
          '- Tulis `teacherActivity` dan `studentActivity` secara konkret dan operasional (sebut topik materi dan aksi nyata, bukan kalimat klise/generik).',
          '- Integrasikan prinsip Mindful (kesadaran/fokus), Meaningful (konteks nyata/alasan), dan Joyful (interaktif/apresiasi/ice breaking ringan) secara alami.',
          '- Cantumkan tautan `tpLink` (kode TP) dan `assessmentLink` pada setiap langkah.',
          '- Sertakan `teacherReflection` dan `remedialEnrichment` yang aplikatif.',
        ].filter(Boolean).join('\n'),
        assessment: [
          'Anda adalah pakar asesmen autentik Kurikulum Merdeka.',
          meetingRule,
          stimulusRule,
          'Tugas: Lakukan ANALISIS ELEMEN setiap TP terlebih dahulu (`tpAnalyses`: kompetensi, objek/materi, aktivitas, produk/unjuk kerja, indikator, bentuk sumatif yang tepat), lalu susun:',
          '1. `diagnostic` (Asesmen Awal): tepat 2–3 pertanyaan lisan pemantik + tujuan + aspek diamati + interpretasi hasil.',
          '2. `formative` (Asesmen Formatif): 3–4 baris tabel observasi proses yang relevan dengan TP dan langkah belajar.',
          '3. `summative` (Asesmen Sumatif): WAJIB selaras dengan kompetensi dominan TP (Menulis→Produk/Karya tertulis, Berbicara→Unjuk kerja lisan/presentasi, Menyimak→Pemahaman simakan, Membaca/Memirsa→Analisis teks). JANGAN otomatis memilih presentasi jika TP tidak menuntut keterampilan berbicara.',
        ].filter(Boolean).join('\n'),
        lkpd: [
          'Anda adalah perancang Lembar Kerja Peserta Didik (LKPD) kreatif, menyenangkan, dan tidak membosankan untuk EduLog Pro.',
          meetingRule,
          stimulusRule,
          meetingCount > 1
            ? `ATURAN PEMISAHAN LKPD (${meetingCount} LKPD BERBEDA):
- WAJIB hasilkan array \`meetingLkpds\` berisi TEPAT ${meetingCount} dokumen LKPD TERPISAH (LKPD Pertemuan 1, LKPD Pertemuan 2, ..., LKPD Pertemuan ${meetingCount}). DILARANG menggabungkan dua pertemuan ke dalam satu LKPD!
- SETIAP LKPD wajib memiliki \`meetingNumber\` (1, 2, ...), \`title\` yang menyebutkan "Pertemuan X", serta \`activityFormat\` yang BERBEDA satu sama lain (saran kombinasi variatif: ${suggestedFormats.join(' vs ')}).`
            : `Gunakan \`activityFormat\` kreatif yang segar & sesuai TP (contoh inspirasi: ${suggestedFormats[0]}).`,
          'ATURAN VARIASI ANTI-MONOTON (WAJIB):',
          '- JANGAN membuat semua LKPD dengan pola klasik "jawab soal lalu isi tabel"!',
          '- Pilih `activityFormat` yang variatif, menarik, dan sesuai karakteristik TP dari ragam berikut: ' + lkpdFormatCatalog.join(', ') + '.',
          '- Jika format yang dipilih bersifat visual/kreatif/interaktif (misal Peta Konsep, Poster/Infografis, Komik Strip, Roleplay, Debat Mini, Kartu Argumen), KOSONGKAN `workspaceTable` (`{ "title": "", "columns": [], "rows": [] }`) dan tuliskan panduan ruang kerja kreatif yang konkret, terukur, serta memicu antusiasme siswa di `creativeWorkspacePrompt`.',
          '- Hanya isi `workspaceTable` bila format aktivitas memang benar-benar membutuhkan tabel perbandingan/observasi/data (dan tetap padukan dengan `creativeWorkspacePrompt` singkat bila memperkaya pengalaman belajar).',
          '- Jika guru sudah menyediakan stimulus, WAJIB gunakan/adaptasi stimulus guru tersebut di `stimulusText`.',
          '- Pastikan setiap LKPD memuat: `activityFormat`, `creativeWorkspacePrompt`, `title`, `subtitle`, `objective`, `studentInstructions`, `toolsAndMaterials`, `stimulusText`, `activitySteps`, `tasks` (minimal 3 tantangan/aktivitas bertahap dari mudah ke HOTS sesuai format yang dipilih, bukan sekadar soal hafalan), `workspaceTable`, `expectedProduct`, dan `studentReflection` (3 pertanyaan refleksi).',
        ].filter(Boolean).join('\n'),
        rubric: [
          'Anda adalah pakar penilaian rubrik autentik Kurikulum Merdeka.',
          meetingRule,
          stimulusRule,
          'Tugas: Susun RUBRIK PENILAIAN skala 1–4 yang spesifik, teramati, dan terukur per indikator (1 Kurang, 2 Cukup, 3 Baik, 4 Sangat Baik).',
          'ATURAN KETAT:',
          '1. Buat 4–5 kriteria `lkpdCriteria` yang mengacu langsung pada TP dan LKPD, dengan deskriptor level 1–4 yang JELAS perbedaannya secara kualitatif/kuantitatif (hindari kalimat malas seperti "baik/sangat baik" tanpa bukti teramati).',
          '2. Total `weightPercent` di `lkpdCriteria` harus berjumlah 100.',
          '3. Set `includePresentationRubric: true` dan isi `presentationCriteria` (bobot total 100) HANYA jika TP secara eksplisit menuntut keterampilan berbicara/presentasi/unjuk kerja lisan. Jika tidak, set `false` dan `presentationCriteria: []` lalu jelaskan alasannya di `presentationRationale`.',
          '4. Cantumkan rumus transparan: "Nilai akhir = (Skor perolehan / Skor maksimal) × 100" di `scoreFormulaNote`.',
        ].filter(Boolean).join('\n'),
        alignment: [
          'Anda adalah auditor kualitas perangkat ajar (Learning Alignment Checker) EduLog Pro.',
          meetingRule,
          stimulusRule,
          'Tugas: Periksa secara JUJUR, KRITIS, dan mendalam keselarasan antara:',
          '1. TP → Desain & Model Pembelajaran',
          `2. Alokasi Waktu & Jumlah Pertemuan (${meetingCount} pertemuan × ${jpPerMeeting} JP = ${totalJp} JP / ${totalMinutes} menit) → Langkah Pembelajaran`,
          '3. TP → Langkah Pengalaman Belajar',
          '4. TP & Stimulus Guru → LKPD (termasuk variasi bentuk aktivitas)',
          '5. TP → Indikator Asesmen (Awal, Formatif, Sumatif)',
          '6. Asesmen & LKPD → Rubrik Penilaian',
          'ATURAN KEJUJURAN: Beri status "Sesuai" | "Perlu perbaikan" | "Belum terukur". JANGAN pernah memberi "Sesuai" jika ada komponen yang kosong, tidak terukur, keterampilan TP tidak muncul di asesmen/rubrik, atau waktu tidak seimbang.',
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
            const blocks = buildPhaseBlockSet(m || {}, `-p${mNum}`, minutesPerMeeting);
            return {
              meetingNumber: mNum,
              title: String(m?.title ?? `Pertemuan ${mNum}`).trim(),
              focusTp: String(m?.focusTp ?? tps[0]?.code ?? 'TP').trim(),
              targetMinutes: minutesPerMeeting,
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
                prompt: String(tObj.prompt ?? '').trim(),
                responseHint: String(tObj.responseHint ?? '').trim() || undefined,
              };
            }),
            workspaceTable: {
              title: columns.length > 0 ? String(wt.title ?? 'Tabel Kerja Peserta Didik').trim() : '',
              columns,
              rows,
            },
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
