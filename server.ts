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

  // Use gemini-3.5-flash-lite for fast structured extraction & OCR (~5–15s vs 50–109s on default high thinking)
  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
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

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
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
      app.get('/{*splat}', (_req, res) => {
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
