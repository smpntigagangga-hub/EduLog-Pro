import { GoogleGenAI } from '@google/genai';
import crypto from 'node:crypto';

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
      items: {
        type: 'object',
        properties: {
          tpId: { type: 'string' },
          isMatch: { type: 'boolean' },
          reason: { type: 'string' },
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
    summary: { type: 'string' },
    generatedTps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          description: { type: 'string' },
          indicators: { type: 'string' },
          rationale: { type: 'string' },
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
    summary: { type: 'string' },
    assignments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          tpId: { type: 'string' },
          targetRowId: { type: 'string' },
          confidence: { type: 'string', enum: ['tinggi', 'sedang', 'rendah'] },
          reason: { type: 'string' },
        },
        required: ['tpId', 'targetRowId', 'confidence', 'reason'],
      },
    },
  },
  required: ['summary', 'assignments'],
};

const TP_ANALYZE_SCHEMA = {
  type: 'object',
  properties: {
    mappings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          tpId: { type: 'string' },
          isRelevantToCp: { type: 'boolean' },
          primaryElementId: { type: 'string' },
          secondaryElementIds: { type: 'array', items: { type: 'string' } },
          mainCompetency: { type: 'string' },
          dominantActivity: { type: 'string' },
          objectMaterial: { type: 'string' },
          expectedProduct: { type: 'string' },
          indicatorSummary: { type: 'string' },
          cpAlignment: { type: 'string' },
          rationale: { type: 'string' },
          confidenceLevel: { type: 'string', enum: ['tinggi', 'sedang', 'rendah'] },
          confidenceNote: { type: 'string' },
          issues: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                type: {
                  type: 'string',
                  enum: [
                    'unmapped',
                    'possible_wrong_element',
                    'too_general',
                    'dual_competency',
                    'overlap',
                    'duplicate',
                    'weak_cp_link',
                    'element_empty',
                    'imbalanced_distribution',
                  ],
                },
                severity: { type: 'string', enum: ['info', 'warning'] },
                message: { type: 'string' },
              },
              required: ['type', 'severity', 'message'],
            },
          },
        },
        required: ['tpId', 'isRelevantToCp', 'primaryElementId', 'rationale', 'confidenceLevel'],
      },
    },
    diagnostics: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string' },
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
          elementId: { type: 'string' },
          sourceTpIds: { type: 'array', items: { type: 'string' } },
          formulation: { type: 'string' },
          pedagogicalRationale: { type: 'string' },
          crossElementLink: { type: 'string' },
          estimatedJp: { type: 'integer' },
        },
        required: ['elementId', 'sourceTpIds', 'formulation', 'pedagogicalRationale'],
      },
    },
  },
  required: ['atpItems'],
};

const TASK_PROMPTS = {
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

const RPP_STEP_SCHEMA = {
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
};

const RPP_RUBRIC_ITEM_SCHEMA = {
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
};

const RPP_SCHEMAS = {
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
    required: ['modelFitStatus', 'modelRationale', 'pedagogicalStrategy', 'methodDetail', 'partnership', 'learningEnvironment', 'digitalUtilization', 'mediaResources', 'differentiation', 'essentialQuestions', 'initialKnowledge', 'recommendedDimensions', 'dimensionRecommendationReason'],
  },
  experience: {
    type: 'object',
    properties: {
      memahami: RPP_STEP_SCHEMA,
      mengaplikasi: RPP_STEP_SCHEMA,
      merefleksi: RPP_STEP_SCHEMA,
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
    required: ['activityFormat', 'title', 'objective', 'studentInstructions', 'toolsAndMaterials', 'stimulusText', 'activitySteps', 'tasks', 'expectedProduct', 'studentReflection'],
  },
  rubric: {
    type: 'object',
    properties: {
      scoreFormulaNote: { type: 'string' },
      lkpdRubricTitle: { type: 'string' },
      lkpdCriteria: { type: 'array', items: RPP_RUBRIC_ITEM_SCHEMA },
      includePresentationRubric: { type: 'boolean' },
      presentationRationale: { type: 'string' },
      presentationCriteria: { type: 'array', items: RPP_RUBRIC_ITEM_SCHEMA },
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

function safeParseJsonObject(raw) {
  const cleaned = String(raw || '').trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  if (!cleaned) return null;
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function normalizePrincipleTag(raw) {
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

function normalizeStepDurationsToTotal(phases, targetMinutes) {
  const target = Math.max(20, Math.round(targetMinutes || 80));
  const keys = ['memahami', 'mengaplikasi', 'merefleksi'];
  const refs = [];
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

function normalizeRubricWeightsTo100(criteria) {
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

function getCorsHeaders(req) {
  const extra = String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const allowed = new Set(['https://smpntigagangga-hub.github.io', ...extra]);
  const origin = String(req.headers.get('origin') || '').replace(/\/+$/, '');
  const headers = { 'Content-Type': 'application/json' };
  if (origin && allowed.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
  }
  return headers;
}

function jsonResponse(req, body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: getCorsHeaders(req),
  });
}

function createAiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatGeminiError(err) {
  const status = Number(err?.status || err?.code || 0);
  const raw = String(err?.message || err || '').slice(0, 260);
  if (status === 429 || /429|RESOURCE_EXHAUSTED|quota|rate limit/i.test(raw)) {
    return {
      status: 429,
      message:
        'Kuota atau batas kecepatan API Gemini sementara penuh (HTTP 429). Tunggu sekitar 30–60 detik lalu coba ulang, atau periksa kuota GEMINI_API_KEY Anda.',
    };
  }
  if (status === 401 || status === 403 || /API_KEY_INVALID|invalid api key|PERMISSION_DENIED|unauthenticated/i.test(raw)) {
    return {
      status: 403,
      message:
        'GEMINI_API_KEY di Vercel/Netlify tidak valid atau tidak memiliki izin akses Gemini API. Perbarui key lalu Redeploy.',
    };
  }
  if (status === 503 || /503|UNAVAILABLE|overloaded/i.test(raw)) {
    return {
      status: 503,
      message:
        'Server Gemini sedang padat sementara (HTTP 503). Tunggu beberapa detik lalu klik Generate Ulang.',
    };
  }
  if (/timeout|timed out|DEADLINE_EXCEEDED|aborted/i.test(raw)) {
    return {
      status: 504,
      message:
        'Permintaan AI terlalu lama dan melewati batas waktu server. Coba kurangi jumlah TP/teks lalu ulangi.',
    };
  }
  if (status === 400 || /INVALID_ARGUMENT/i.test(raw)) {
    return {
      status: 400,
      message: `Permintaan AI ditolak oleh Gemini (HTTP 400): ${raw.slice(0, 140)}`,
    };
  }
  return {
    status: 500,
    message: `Gagal menghubungi Gemini AI${status ? ` (HTTP ${status})` : ''}: ${raw.slice(0, 140) || 'kesalahan tak terduga'}.`,
  };
}

/**
 * Runs real-time Gemini AI using the fastest model first (`gemini-3.5-flash-lite`, ~1s)
 * and automatically falls back once to `gemini-helium` with `thinking_level: "minimal"` (~1.7s)
 * if the primary call fails or returns empty text. Keeps responses well inside Vercel's 60s limit.
 */
async function callFastGemini(ai, params) {
  const { model: _ignored, generation_config: _cfg, ...baseParams } = params;
  const attempts = [
    { model: 'gemini-3.5-flash-lite' },
    { model: 'gemini-helium', generation_config: { thinking_level: 'minimal' } },
  ];
  let lastErr = null;
  for (const attempt of attempts) {
    try {
      const interaction = await ai.interactions.create({
        ...baseParams,
        ...attempt,
        store: false,
      });
      if (interaction && String(interaction.output_text || '').trim()) {
        return interaction;
      }
      lastErr = new Error(`Model ${attempt.model} mengembalikan respons kosong.`);
    } catch (err) {
      lastErr = err;
      const raw = String(err?.message || '');
      const status = Number(err?.status || 0);
      // Do not waste time retrying invalid API key errors
      if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(raw)) {
        throw err;
      }
      console.warn(`Gemini attempt failed (${attempt.model}):`, raw.slice(0, 180));
    }
  }
  throw lastErr || new Error('Layanan Gemini AI tidak mengembalikan hasil.');
}

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }

  const url = new URL(req.url);
  const pathname = url.pathname.replace(/\/+$/, '');

  // Health/status check
  if (req.method === 'GET' && pathname === '/api/tp-atp/status') {
    return jsonResponse(req, {
      ok: true,
      runtime: 'netlify-functions',
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Endpoint atau metode HTTP tidak didukung.' }, 404);
  }

  const ai = createAiClient();
  if (!ai) {
    return jsonResponse(
      req,
      {
        error:
          'GEMINI_API_KEY belum dikonfigurasi di Environment Variables server (Vercel / Netlify). Tambahkan GEMINI_API_KEY lalu lakukan Redeploy.',
      },
      503,
    );
  }

  let body = {};
  try {
    body = (await req.json()) || {};
  } catch {
    return jsonResponse(req, { error: 'Format permintaan JSON tidak valid.' }, 400);
  }

  try {
    // 1. Filter TP per Elemen & CP (5-column matrix)
    if (pathname === '/api/tp-atp/filter-matrix-tps/start') {
      const subject = String(body.subject ?? 'Umum').trim().slice(0, 120);
      const phase = String(body.phase ?? '').trim().slice(0, 20);
      const className = String(body.className ?? '').trim().slice(0, 80);
      const element = String(body.element ?? '').trim().slice(0, 160);
      const cpText = String(body.cpText ?? '').trim().slice(0, 4000);
      const materialNames = Array.isArray(body.materialNames)
        ? body.materialNames.map((m) => String(m ?? '').trim().slice(0, 200)).filter(Boolean).slice(0, 20)
        : [];
      const tps = (Array.isArray(body.tps) ? body.tps : [])
        .slice(0, 60)
        .map((t) => ({
          id: String(t?.id ?? '').trim().slice(0, 160),
          code: String(t?.code ?? '').trim().slice(0, 40),
          description: String(t?.description ?? '').trim().slice(0, 600),
          indicators: String(t?.indicators ?? '').trim().slice(0, 400),
        }))
        .filter((t) => t.id && t.description);

      if (!element && !cpText) {
        return jsonResponse(req, { error: 'Isi kolom Elemen atau CP terlebih dahulu.' }, 400);
      }
      if (tps.length === 0) {
        return jsonResponse(req, { error: 'Belum ada TP yang terhubung dengan materi ini.' }, 400);
      }

      const allowedIds = new Set(tps.map((t) => t.id));
      const systemInstruction = [
        'Anda adalah analis kesesuaian Tujuan Pembelajaran (TP) Kurikulum Merdeka untuk aplikasi EduLog Pro.',
        'Saring daftar TP dari materi esensial agar HANYA TP yang benar-benar sesuai dengan ELEMEN dan CP baris ini yang bernilai isMatch = true.',
        'Analisis substansi setiap TP berdasarkan aktivitas belajar utama — bukan kecocokan kata semata.',
        'Untuk Bahasa Indonesia: Menyimak (teks aural/didengar), Membaca dan Memirsa (baca/visual/multimodal), Berbicara dan Mempresentasikan (lisan/presentasi/diskusi), Menulis (menyusun/menulis/menyunting tulisan).',
        'Tidak semua TP harus cocok; bisa 1, beberapa, atau 0 TP yang sesuai. Evaluasi SELURUH tpId input tanpa terlewat.',
      ].join('\n');

      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: `Saring TP yang sesuai dengan elemen dan CP target:\n${JSON.stringify({
          mataPelajaran: subject,
          fase: phase || undefined,
          kelas: className || undefined,
          elemenTarget: element || '(Tidak diisi)',
          cpTarget: cpText || '(Tidak diisi)',
          materiEsensial: materialNames,
          daftarTp: tps,
        })}`,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MATRIX_TP_FILTER_SCHEMA,
        },
      });

      const parsed = safeParseJsonObject(interaction.output_text);
      if (!parsed) {
        return jsonResponse(req, { error: 'Respons AI tidak valid. Silakan coba saring ulang.' }, 502);
      }
      const seen = new Set();
      const evaluations = (Array.isArray(parsed.evaluations) ? parsed.evaluations : [])
        .map((item) => {
          const tpId = String(item?.tpId ?? '').trim();
          if (!allowedIds.has(tpId) || seen.has(tpId)) return null;
          seen.add(tpId);
          return {
            tpId,
            isMatch: Boolean(item?.isMatch),
            reason: String(item?.reason ?? '').trim().slice(0, 180),
          };
        })
        .filter(Boolean);

      tps.forEach((tp) => {
        if (!seen.has(tp.id)) {
          evaluations.push({
            tpId: tp.id,
            isMatch: false,
            reason: 'Belum dinilai sesuai elemen oleh AI; cek manual jika relevan.',
          });
        }
      });

      const matchedIds = evaluations.filter((e) => e.isMatch).map((e) => e.tpId);
      const summary =
        String(parsed.summary ?? '').trim().slice(0, 300) ||
        `${matchedIds.length} dari ${tps.length} TP sesuai elemen "${element || 'target'}".`;

      return jsonResponse(req, {
        status: 'done',
        result: { summary, matchedIds, evaluations },
      });
    }

    // 1b. Auto-generate deep element-aligned TP when none match
    if (pathname === '/api/tp-atp/generate-element-tp/start') {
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
        .map((t) => ({
          code: String(t?.code ?? '').trim().slice(0, 40),
          description: String(t?.description ?? '').trim().slice(0, 400),
        }))
        .filter((t) => t.description);
      const desiredCount = Math.max(1, Math.min(2, Math.round(Number(body.desiredCount) || 1)));

      if (!element && !cpText) {
        return jsonResponse(req, { error: 'Isi kolom Elemen atau CP terlebih dahulu.' }, 400);
      }

      const systemInstruction = [
        'Anda adalah pakar perumusan Tujuan Pembelajaran (TP) Kurikulum Merdeka untuk aplikasi EduLog Pro.',
        `Belum ada TP yang sesuai elemen target. Rumuskan ${desiredCount} TP BARU yang mendalam, spesifik, operasional (diawali "Peserta didik mampu..."), dan 100% selaras dengan ELEMEN, CP, dan MATERI ESENSIAL.`,
        'Sertakan 2–3 indikator konkret dipisahkan tanda titik koma (;) berurutan dari mudah ke sulit. Jangan mengulang substansi existingTps.',
      ].join('\n');

      const variationId = crypto.randomUUID();
      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        system_instruction: `${systemInstruction}\nVARIASI KREATIF (ID: ${variationId}): Rumuskan kalimat TP dengan struktur dan konteks segar yang berbeda dari template umum.`,
        input: `Buatkan ${desiredCount} TP baru sesuai elemen & CP (ID variasi: ${variationId}):\n${JSON.stringify({
          mataPelajaran: subject,
          fase: phase || undefined,
          kelas: className || undefined,
          elemenTarget: element || '(Belum diisi)',
          cpTarget: cpText || '(Belum diisi)',
          materiEsensial: materialNames,
          deskripsiMateri: materialDescriptions.length > 0 ? materialDescriptions : undefined,
          existingTpsYangBelumSesuaiElemen: existingTps,
        })}`,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ELEMENT_TP_GENERATE_SCHEMA,
        },
      });

      const parsed = safeParseJsonObject(interaction.output_text);
      if (!parsed) {
        return jsonResponse(req, { error: 'Respons AI tidak valid. Silakan coba ulang.' }, 502);
      }
      const generatedTps = (Array.isArray(parsed.generatedTps) ? parsed.generatedTps : [])
        .map((item) => {
          const description = String(item?.description ?? '').trim().slice(0, 560);
          if (description.length < 12) return null;
          return {
            description,
            indicators: String(item?.indicators ?? '').trim().slice(0, 900),
            rationale: String(item?.rationale ?? '').trim().slice(0, 220),
          };
        })
        .filter(Boolean)
        .slice(0, 2);

      if (generatedTps.length === 0) {
        return jsonResponse(req, { error: 'AI belum menghasilkan TP baru yang valid.' }, 502);
      }

      return jsonResponse(req, {
        status: 'done',
        result: {
          summary:
            String(parsed.summary ?? '').trim().slice(0, 300) ||
            `AI merumuskan ${generatedTps.length} TP baru sesuai elemen "${element || 'target'}".`,
          generatedTps,
        },
      });
    }

    // 1c. Analyze leftover TPs and match each to the closest matrix element row
    if (pathname === '/api/tp-atp/assign-leftover-tps/start') {
      const subject = String(body.subject ?? 'Umum').trim().slice(0, 120);
      const phase = String(body.phase ?? '').trim().slice(0, 20);
      const className = String(body.className ?? '').trim().slice(0, 80);
      const rows = (Array.isArray(body.rows) ? body.rows : [])
        .slice(0, 40)
        .map((r) => ({
          rowId: String(r?.rowId ?? '').trim().slice(0, 120),
          element: String(r?.element ?? '').trim().slice(0, 160),
          cpText: String(r?.cpText ?? '').trim().slice(0, 2000),
          materialNames: Array.isArray(r?.materialNames)
            ? r.materialNames.map((m) => String(m ?? '').trim().slice(0, 180)).filter(Boolean).slice(0, 15)
            : [],
        }))
        .filter((r) => r.rowId && (r.element || r.cpText));
      const leftoverTps = (Array.isArray(body.leftoverTps) ? body.leftoverTps : [])
        .slice(0, 60)
        .map((t) => ({
          id: String(t?.id ?? '').trim().slice(0, 120),
          code: String(t?.code ?? '').trim().slice(0, 40),
          description: String(t?.description ?? '').trim().slice(0, 600),
          indicators: String(t?.indicators ?? '').trim().slice(0, 600),
          materialNames: Array.isArray(t?.materialNames)
            ? t.materialNames.map((m) => String(m ?? '').trim().slice(0, 160)).filter(Boolean).slice(0, 10)
            : [],
          rejectedReasons: Array.isArray(t?.rejectedReasons)
            ? t.rejectedReasons.map((x) => String(x ?? '').trim().slice(0, 240)).filter(Boolean).slice(0, 8)
            : [],
        }))
        .filter((t) => t.id && t.description);

      if (rows.length === 0 || leftoverTps.length === 0) {
        return jsonResponse(req, { error: 'Baris elemen atau Sisa TP tidak boleh kosong.' }, 400);
      }

      const validRowIds = new Set(rows.map((r) => r.rowId));
      const validTpIds = new Set(leftoverTps.map((t) => t.id));
      const systemInstruction = [
        'Anda adalah pakar kurikulum Kurikulum Merdeka untuk EduLog Pro.',
        'Analisis secara mendalam setiap TP di `sisaTp` (KKO utama, aktivitas siswa, modalitas/media, materi, indikator) lalu rekomendasikan SATU `targetRowId` dari `daftarBarisElemen` yang paling mendekati.',
        'Tulis `reason` pedagogis yang spesifik (1–2 kalimat Bahasa Indonesia) serta `confidence` (tinggi|sedang|rendah).',
      ].join('\n');

      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: `Analisis dan tempatkan setiap Sisa TP ke baris elemen yang paling mendekati:\n${JSON.stringify({
          mataPelajaran: subject,
          fase: phase || undefined,
          kelas: className || undefined,
          daftarBarisElemen: rows,
          sisaTp: leftoverTps,
        })}`,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: LEFTOVER_TP_ASSIGN_SCHEMA,
        },
      });

      const parsed = safeParseJsonObject(interaction.output_text);
      if (!parsed) {
        return jsonResponse(req, { error: 'Respons AI tidak valid. Silakan coba ulang.' }, 502);
      }
      const seenTp = new Set();
      const assignments = (Array.isArray(parsed.assignments) ? parsed.assignments : [])
        .map((item) => {
          const tpId = String(item?.tpId ?? '').trim();
          const targetRowId = String(item?.targetRowId ?? '').trim();
          if (!validTpIds.has(tpId) || !validRowIds.has(targetRowId) || seenTp.has(tpId)) return null;
          seenTp.add(tpId);
          const conf = String(item?.confidence ?? '').toLowerCase();
          return {
            tpId,
            targetRowId,
            confidence: conf === 'tinggi' ? 'tinggi' : conf === 'rendah' ? 'rendah' : 'sedang',
            reason: String(item?.reason ?? '').trim().slice(0, 320) || 'Paling mendekati fokus elemen tujuan.',
          };
        })
        .filter(Boolean);

      if (assignments.length === 0) {
        return jsonResponse(req, { error: 'AI belum berhasil memetakan Sisa TP.' }, 502);
      }

      return jsonResponse(req, {
        status: 'done',
        result: {
          summary:
            String(parsed.summary ?? '').trim().slice(0, 320) ||
            `AI merekomendasikan elemen terdekat untuk ${assignments.length} Sisa TP.`,
          assignments,
        },
      });
    }

    // 1c-bis. Real-time AI Stimulus Generator for RPP Tahap 1
    if (pathname === '/api/rpp/generate-stimulus/start') {
      const title = String(body.title ?? '').trim().slice(0, 200);
      const brief = String(body.brief ?? '').trim().slice(0, 1500);
      if (!title && !brief) {
        return jsonResponse(req, { error: 'Isi judul atau gambaran singkat stimulus terlebih dahulu.' }, 400);
      }
      const subject = String(body.subject ?? '').trim().slice(0, 120);
      const className = String(body.className ?? '').trim().slice(0, 60);
      const materialNames = (Array.isArray(body.materialNames) ? body.materialNames : [])
        .map((m) => String(m ?? '').trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 10);
      const tps = (Array.isArray(body.tps) ? body.tps : [])
        .slice(0, 15)
        .map((t) => `${String(t?.code ?? '').trim()}: ${String(t?.description ?? '').trim()}`.slice(0, 400))
        .filter((s) => s.length > 2);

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
          schema: {
            type: 'object',
            properties: {
              content: { type: 'string' },
            },
            required: ['content'],
          },
        },
      });
      const parsed = safeParseJsonObject(interaction.output_text);
      const content = String(parsed?.content ?? '').trim();
      if (!content) {
        return jsonResponse(req, { error: 'Respons AI stimulus belum valid. Silakan coba lagi.' }, 502);
      }
      return jsonResponse(req, { status: 'done', result: { content } });
    }

    // 1d. Modular AI RPP/RPM Generator
    if (pathname === '/api/rpp/generate-module/start') {
      const moduleKey = String(body.module ?? '').trim();
      const ctx = body.context || {};
      const validModules = new Set(['design', 'experience', 'assessment', 'lkpd', 'rubric', 'alignment']);
      if (!validModules.has(moduleKey)) {
        return jsonResponse(req, { error: 'Modul RPP/RPM tidak valid.' }, 400);
      }
      const tps = (Array.isArray(ctx.tps) ? ctx.tps : []).filter((t) => t && t.description).slice(0, 20);
      if (tps.length === 0) {
        return jsonResponse(req, { error: 'Pilih minimal 1 Tujuan Pembelajaran (TP).' }, 400);
      }
      const selectedModel = String(ctx.selectedModel ?? 'PBL').trim();
      const meetingCount = Math.max(1, Math.min(20, Math.round(Number(ctx.meetingCount) || 1)));
      const minutesPerJp = Math.max(10, Math.min(120, Math.round(Number(ctx.minutesPerJp) || 40)));
      const jpPerMeeting = Math.max(
        1,
        Math.min(20, Math.round(Number(ctx.jpPerMeeting) || ((Number(ctx.jpCount) || 2) / meetingCount) || 2)),
      );
      const totalJp = Math.max(1, Math.round(Number(ctx.jpCount) || jpPerMeeting * meetingCount));
      const totalMinutes = Math.max(20, Math.min(4000, Math.round(Number(ctx.totalMinutes) || totalJp * minutesPerJp)));
      const minutesPerMeeting = jpPerMeeting * minutesPerJp;
      const rawStimulus = ctx.stimulus && typeof ctx.stimulus === 'object' ? ctx.stimulus : null;
      const stimulusTitle = String(rawStimulus?.title ?? '').trim().slice(0, 200);
      const stimulusBrief = String(rawStimulus?.brief ?? '').trim().slice(0, 1000);
      const stimulusContent = String(rawStimulus?.content ?? '').trim().slice(0, 4000);
      const hasStimulus = Boolean(stimulusContent || stimulusTitle || stimulusBrief);

      const meetingRule =
        meetingCount > 1
          ? `ATURAN PERTEMUAN (${meetingCount} PERTEMUAN — WAJIB DIPISAH UTUH): Seluruh TP diajarkan selama ${meetingCount} pertemuan (${jpPerMeeting} JP/pertemuan × ${minutesPerJp} menit = ${minutesPerMeeting} menit per pertemuan; total ${totalJp} JP = ${totalMinutes} menit). Setiap pertemuan WAJIB berdiri sendiri secara lengkap dan TIDAK BOLEH dicampur antara pertemuan ke-1, ke-2, dst.`
          : `ATURAN PERTEMUAN: 1 kali pertemuan (${jpPerMeeting} JP × ${minutesPerJp} menit = ${totalMinutes} menit).`;

      const stimulusRule = hasStimulus
        ? `ATURAN STIMULUS GURU (WAJIB DIINTEGRASIKAN): Guru telah menyiapkan stimulus berjudul "${stimulusTitle || 'Stimulus Utama'}". Gunakan isi/gambaran stimulus ini sebagai jangkar kontekstual utama pada pertanyaan pemantik, kegiatan awal/mengamati, LKPD (masukkan/rujuk di stimulusText), asesmen, dan rubrik.`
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
      const suggestedFormats = [...lkpdFormatCatalog]
        .sort(() => Math.random() - 0.5)
        .slice(0, Math.max(2, Math.min(meetingCount, 5)));

      const systemMap = {
        design: `Susun Desain Pembelajaran Kurikulum Merdeka/Pembelajaran Mendalam (JSON). Nilai kecocokan selectedModel terhadap KKO TP, rekomendasikan 2-4 Dimensi Profil Lulusan paling relevan, pemanfaatan digital opsional, diferensiasi, pertanyaan pemantik, pengetahuan awal.\n${meetingRule}\n${stimulusRule}`,
        experience: meetingCount > 1
          ? `Susun array meetingExperiences berisi TEPAT ${meetingCount} pertemuan TERPISAH UTUH (Pertemuan 1, Pertemuan 2, ...). Selesaikan dulu seluruh siklus Pertemuan 1 (memahami → mengaplikasi → merefleksi, TEPAT ${minutesPerMeeting} menit), BARU di bawahnya objek Pertemuan 2 (memahami → mengaplikasi → merefleksi, TEPAT ${minutesPerMeeting} menit), dst. DILARANG mencampur langkah antar pertemuan. Setiap fase mengaplikasi selaras dengan model "${selectedModel}". Sertakan Mindful/Meaningful/Joyful.\n${meetingRule}\n${stimulusRule}`
          : `Susun Pengalaman Belajar operasional 3 fase: memahami, mengaplikasi (WAJIB persis mengikuti urutan modelSyntax model "${selectedModel}"), merefleksi. Total durationMinutes semua langkah HARUS ${totalMinutes} menit. Sertakan Mindful/Meaningful/Joyful.\n${meetingRule}\n${stimulusRule}`,
        assessment: `Analisis elemen TP dulu (tpAnalyses), lalu susun diagnostic (2-3 pertanyaan lisan + tujuan + aspek + interpretasi), formative (tabel observasi), summative (selaras kompetensi TP, jangan default presentasi jika TP bukan lisan).\n${meetingRule}\n${stimulusRule}`,
        lkpd: [
          'Susun LKPD kreatif & anti-monoton (JANGAN default ke pola "jawab soal lalu isi tabel").',
          meetingCount > 1
            ? `WAJIB hasilkan array meetingLkpds berisi TEPAT ${meetingCount} dokumen LKPD TERPISAH (LKPD Pertemuan 1, LKPD Pertemuan 2, ...). Jangan menggabungkan dua pertemuan ke dalam satu LKPD! Setiap LKPD wajib memiliki meetingNumber, title yang mencantumkan "Pertemuan X", dan activityFormat yang BERBEDA satu sama lain (saran: ${suggestedFormats.join(' vs ')}).`
            : `Pilih activityFormat kreatif yang segar & sesuai TP (saran: ${suggestedFormats[0]}).`,
          `Ragam format yang bisa dipilih: ${lkpdFormatCatalog.join(', ')}.`,
          'Jika formatnya non-tabel (Peta Konsep, Poster, Komik Strip, Roleplay, Debat Mini, Kartu Argumen), kosongkan workspaceTable (title:"", columns:[], rows:[]) dan tulis panduan ruang kerja kreatif konkret di creativeWorkspacePrompt. Hanya isi workspaceTable bila format benar-benar memerlukan tabel.',
          'Jika stimulus guru tersedia, WAJIB gunakan/adaptasi stimulus guru tersebut di stimulusText.',
          meetingRule,
          stimulusRule,
        ].filter(Boolean).join('\n'),
        rubric: `Susun Rubrik skala 1-4 spesifik & teramati. Total weightPercent lkpdCriteria = 100. includePresentationRubric true hanya jika TP menuntut keterampilan lisan/presentasi. Cantumkan rumus (Skor perolehan / Skor maksimal) × 100.\n${meetingRule}\n${stimulusRule}`,
        alignment: `Audit keselarasan TP -> Model -> Waktu & Jumlah Pertemuan (${meetingCount}×${jpPerMeeting} JP = ${totalJp} JP/${totalMinutes} mnt) -> Langkah -> Stimulus & LKPD (termasuk variasi format) -> Asesmen -> Rubrik secara jujur (Sesuai | Perlu perbaikan | Belum terukur). Jangan mengklaim Sesuai jika ada komponen kosong/belum terukur.\n${meetingRule}\n${stimulusRule}`,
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
      const moduleSchema =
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
                      memahami: RPP_STEP_SCHEMA,
                      mengaplikasi: RPP_STEP_SCHEMA,
                      merefleksi: RPP_STEP_SCHEMA,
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
        system_instruction: `Anda pakar Kurikulum Merdeka & Pembelajaran Mendalam EduLog Pro. Jawab JSON murni sesuai struktur modul "${moduleKey}".\n${systemMap[moduleKey]}\nATURAN ORISINALITAS REAL-TIME (ID: ${variationId}, waktu: ${variationTimestamp}): Tulis isi secara orisinal dengan gaya ${chosenStyle} — jangan mengulang kalimat template.`,
        input: JSON.stringify({
          ...ctx,
          tps,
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
        }),
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: moduleSchema,
        },
      });

      const parsed = safeParseJsonObject(interaction.output_text);
      if (!parsed) {
        return jsonResponse(
          req,
          { error: 'Respons AI untuk modul ini belum valid. Silakan tekan Generate Ulang.' },
          502,
        );
      }

      const makeId = (prefix, idx) => `${prefix}-${Date.now().toString(36)}-${idx}`;
      const customModelName = String(ctx.customModelName ?? '').trim().slice(0, 100);

      if (moduleKey === 'design') {
        return jsonResponse(req, {
          status: 'done',
          result: {
            selectedModel,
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
        });
      }

      if (moduleKey === 'experience') {
        const mapSteps = (phaseObj, prefix) => {
          const steps = Array.isArray(phaseObj?.steps) ? phaseObj.steps : [];
          return steps.slice(0, 10).map((s, idx) => ({
            id: makeId(prefix, idx),
            syntaxLabel: String(s?.syntaxLabel ?? `Langkah ${idx + 1}`).trim(),
            teacherActivity: String(s?.teacherActivity ?? '').trim(),
            studentActivity: String(s?.studentActivity ?? '').trim(),
            mediaResource: String(s?.mediaResource ?? 'LKPD & buku teks').trim(),
            durationMinutes: Math.max(2, Math.round(Number(s?.durationMinutes) || 10)),
            tpLink: String(s?.tpLink ?? tps[0]?.code ?? 'TP').trim(),
            assessmentLink: String(s?.assessmentLink ?? 'Observasi Formatif').trim(),
            principleTag: normalizePrincipleTag(s?.principleTag),
            specialNote: String(s?.specialNote ?? '').trim() || undefined,
          }));
        };
        const buildPhaseBlockSet = (source, idSuffix, targetMins) => {
          const rawPhases = {
            memahami: mapSteps(source?.memahami, `mem${idSuffix}`),
            mengaplikasi: mapSteps(source?.mengaplikasi, `apl${idSuffix}`),
            merefleksi: mapSteps(source?.merefleksi, `ref${idSuffix}`),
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
          const meetingExperiences = parsed.meetingExperiences.slice(0, meetingCount).map((m, idx) => {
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
          return jsonResponse(req, {
            status: 'done',
            result: {
              memahami: first.memahami,
              mengaplikasi: first.mengaplikasi,
              merefleksi: first.merefleksi,
              meetingExperiences,
              teacherReflection: String(parsed.teacherReflection ?? '').trim(),
              remedialEnrichment: String(parsed.remedialEnrichment ?? '').trim(),
            },
          });
        }

        const singleBlocks = buildPhaseBlockSet(parsed, '', totalMinutes);
        return jsonResponse(req, {
          status: 'done',
          result: {
            ...singleBlocks,
            teacherReflection: String(parsed.teacherReflection ?? '').trim(),
            remedialEnrichment: String(parsed.remedialEnrichment ?? '').trim(),
          },
        });
      }

      if (moduleKey === 'assessment') {
        const tpAnalyses = (Array.isArray(parsed.tpAnalyses) ? parsed.tpAnalyses : []).map((a) => ({
          tpCode: String(a?.tpCode ?? '').trim(),
          tpDescription: String(a?.tpDescription ?? '').trim(),
          competency: String(a?.competency ?? '').trim(),
          materialObject: String(a?.materialObject ?? '').trim(),
          activityType: String(a?.activityType ?? '').trim(),
          expectedProductOrPerformance: String(a?.expectedProductOrPerformance ?? '').trim(),
          indicators: Array.isArray(a?.indicators) ? a.indicators.map((x) => String(x ?? '').trim()).filter(Boolean) : [],
          recommendedSummativeType: String(a?.recommendedSummativeType ?? '').trim(),
        }));
        const diag = parsed.diagnostic && typeof parsed.diagnostic === 'object' ? parsed.diagnostic : {};
        const form = parsed.formative && typeof parsed.formative === 'object' ? parsed.formative : {};
        const summ = parsed.summative && typeof parsed.summative === 'object' ? parsed.summative : {};
        return jsonResponse(req, {
          status: 'done',
          result: {
            tpAnalyses,
            diagnostic: {
              summary: String(diag.summary ?? '').trim(),
              questions: (Array.isArray(diag.questions) ? diag.questions : []).map((q) => ({
                question: String(q?.question ?? '').trim(),
                purpose: String(q?.purpose ?? '').trim(),
                observedAspect: String(q?.observedAspect ?? '').trim(),
                interpretation: String(q?.interpretation ?? '').trim(),
              })),
            },
            formative: {
              summary: String(form.summary ?? '').trim(),
              technique: String(form.technique ?? '').trim(),
              observations: (Array.isArray(form.observations) ? form.observations : []).map((o) => ({
                aspect: String(o?.aspect ?? '').trim(),
                indicator: String(o?.indicator ?? '').trim(),
                technique: String(o?.technique ?? '').trim(),
                evidenceExample: String(o?.evidenceExample ?? '').trim(),
                followUpAction: String(o?.followUpAction ?? '').trim(),
              })),
            },
            summative: {
              alignedType: String(summ.alignedType ?? '').trim(),
              rationale: String(summ.rationale ?? '').trim(),
              instrumentTitle: String(summ.instrumentTitle ?? '').trim(),
              instructions: String(summ.instructions ?? '').trim(),
              tasks: Array.isArray(summ.tasks) ? summ.tasks.map((t) => String(t ?? '').trim()).filter(Boolean) : [],
              expectedProduct: String(summ.expectedProduct ?? '').trim(),
              answerKeyOrCriteria: String(summ.answerKeyOrCriteria ?? '').trim(),
            },
          },
        });
      }

      if (moduleKey === 'rubric') {
        const mapCriteria = (list, prefix) =>
          (Array.isArray(list) ? list : []).slice(0, 8).map((c, idx) => ({
            id: makeId(prefix, idx),
            aspect: String(c?.aspect ?? `Aspek ${idx + 1}`).trim(),
            indicator: String(c?.indicator ?? '').trim(),
            tpLink: String(c?.tpLink ?? tps[0]?.code ?? 'TP').trim(),
            weightPercent: Math.max(5, Math.round(Number(c?.weightPercent) || 25)),
            level1: String(c?.level1 ?? '').trim(),
            level2: String(c?.level2 ?? '').trim(),
            level3: String(c?.level3 ?? '').trim(),
            level4: String(c?.level4 ?? '').trim(),
          }));
        const lkpdCriteria = mapCriteria(parsed.lkpdCriteria, 'rlk');
        normalizeRubricWeightsTo100(lkpdCriteria);
        const tpText = tps.map((t) => `${t.description || ''} ${t.indicators || ''}`).join(' ').toLowerCase();
        const needsPres = /(berbicara|mempresentasi|menyajikan secara lisan|berargumen|pidato|wawancara|ceramah|debat|diskusi lisan|unjuk kerja lisan)/.test(tpText);
        const includePres = Boolean(parsed.includePresentationRubric) && needsPres;
        const presCriteria = includePres ? mapCriteria(parsed.presentationCriteria, 'rpr') : [];
        if (presCriteria.length > 0) normalizeRubricWeightsTo100(presCriteria);
        return jsonResponse(req, {
          status: 'done',
          result: {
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
        });
      }

      if (moduleKey === 'lkpd') {
        const normalizeLkpdObject = (item, fallbackMeetingNum) => {
          const wt = item?.workspaceTable && typeof item.workspaceTable === 'object' ? item.workspaceTable : {};
          const cols = Array.isArray(wt.columns) ? wt.columns.map((c) => String(c ?? '').trim()).filter(Boolean) : [];
          const rows = cols.length > 0 && Array.isArray(wt.rows)
            ? wt.rows.map((row) =>
                Array.isArray(row)
                  ? { cells: row.map((cell) => String(cell ?? '')) }
                  : row && typeof row === 'object' && Array.isArray(row.cells)
                    ? { cells: row.cells.map((cell) => String(cell ?? '')) }
                    : { cells: [] },
              )
            : [];
          return {
            meetingNumber: fallbackMeetingNum ?? (Number(item?.meetingNumber) || undefined),
            activityFormat: String(item?.activityFormat ?? '').trim() || undefined,
            creativeWorkspacePrompt: String(item?.creativeWorkspacePrompt ?? '').trim() || undefined,
            title: String(item?.title ?? (fallbackMeetingNum ? `LKPD Pertemuan ${fallbackMeetingNum}` : 'LKPD')).trim(),
            subtitle: String(item?.subtitle ?? '').trim(),
            objective: String(item?.objective ?? '').trim(),
            studentInstructions: Array.isArray(item?.studentInstructions)
              ? item.studentInstructions.map((x) => String(x ?? '').trim()).filter(Boolean)
              : [],
            toolsAndMaterials: Array.isArray(item?.toolsAndMaterials)
              ? item.toolsAndMaterials.map((x) => String(x ?? '').trim()).filter(Boolean)
              : [],
            stimulusText: String(item?.stimulusText ?? '').trim(),
            activitySteps: Array.isArray(item?.activitySteps)
              ? item.activitySteps.map((x) => String(x ?? '').trim()).filter(Boolean)
              : [],
            tasks: (Array.isArray(item?.tasks) ? item.tasks : []).map((t, idx) => ({
              number: Math.max(1, Number(t?.number) || idx + 1),
              prompt: String(t?.prompt ?? '').trim(),
              responseHint: String(t?.responseHint ?? '').trim() || undefined,
            })),
            workspaceTable: {
              title: cols.length > 0 ? String(wt.title ?? 'Tabel Kerja Peserta Didik').trim() : '',
              columns: cols,
              rows,
            },
            expectedProduct: String(item?.expectedProduct ?? '').trim(),
            studentReflection: Array.isArray(item?.studentReflection)
              ? item.studentReflection.map((x) => String(x ?? '').trim()).filter(Boolean)
              : [],
          };
        };

        if (meetingCount > 1 && Array.isArray(parsed.meetingLkpds) && parsed.meetingLkpds.length > 0) {
          const meetingLkpds = parsed.meetingLkpds
            .slice(0, meetingCount)
            .map((item, idx) => normalizeLkpdObject(item || {}, Math.max(1, Math.round(Number(item?.meetingNumber) || idx + 1))));
          const first = meetingLkpds[0];
          return jsonResponse(req, {
            status: 'done',
            result: {
              ...first,
              meetingLkpds,
            },
          });
        }

        return jsonResponse(req, {
          status: 'done',
          result: normalizeLkpdObject(parsed),
        });
      }

      if (moduleKey === 'alignment') {
        const checks = (Array.isArray(parsed.checks) ? parsed.checks : []).slice(0, 10).map((item) => {
          const st = String(item?.status ?? '');
          const status = st === 'Sesuai' || st === 'Perlu perbaikan' || st === 'Belum terukur' ? st : 'Perlu perbaikan';
          return {
            dimension: String(item?.dimension ?? '').trim(),
            sourceRef: String(item?.sourceRef ?? '').trim(),
            targetRef: String(item?.targetRef ?? '').trim(),
            status,
            finding: String(item?.finding ?? '').trim(),
            recommendation: String(item?.recommendation ?? '').trim(),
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
        return jsonResponse(req, {
          status: 'done',
          result: {
            overallStatus,
            overallScorePercent: score,
            summary: String(parsed.summary ?? '').trim(),
            checks,
            checkedAt: new Date().toISOString(),
            engine: 'ai',
          },
        });
      }

      return jsonResponse(req, { status: 'done', result: parsed });
    }

    // 2. Generate natural process-oriented ATP steps (5-column matrix)
    if (pathname === '/api/tp-atp/generate-matrix-atp/start') {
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
      const tps = (Array.isArray(body.tps) ? body.tps : [])
        .slice(0, 40)
        .map((t) => ({
          code: String(t?.code ?? '').trim().slice(0, 40),
          description: String(t?.description ?? '').trim().slice(0, 600),
          indicators: String(t?.indicators ?? '').trim().slice(0, 400),
        }))
        .filter((t) => t.description.length > 0);
      const desiredCount = Math.max(
        3,
        Math.min(10, Math.round(Number(body.desiredCount) || (tps.length > 0 ? tps.length + 3 : 5))),
      );

      if (!element && !cpText && materialNames.length === 0 && tps.length === 0) {
        return jsonResponse(req, { error: 'Isi Elemen, CP, Materi Esensial, atau TP terlebih dahulu.' }, 400);
      }

      const systemInstruction = [
        'Anda adalah pakar penyusunan Alur Tujuan Pembelajaran (ATP) Kurikulum Merdeka untuk aplikasi EduLog Pro.',
        `Hasilkan sekitar ${desiredCount} langkah ATP mendalam (rentang 4–10 langkah) yang mengacu kuat pada SELURUH TP dan indikator pada tpTerkait, berorientasi PROSES, serta DIURUTKAN LOGIS DARI MUDAH KE SULIT (LOTS → MOTS → HOTS).`,
        'Urutan wajib: Tahap Awal (C1–C2: mengenali/menjelaskan konsep dasar & informasi eksplisit) → Tahap Tengah (C3–C4: menerapkan, mengelompokkan, membandingkan, menganalisis unsur/hubungan/argumen sesuai TP) → Tahap Akhir (C5–C6: mengevaluasi, menyimpulkan makna tersirat, menyusun/menyunting/mempresentasikan karya sesuai tuntutan tertinggi TP & elemen).',
        'Setiap langkah kaya dan konkret (~14–28 kata, diakhiri titik), menyebutkan proses belajar aktif, aspek materi spesifik dari TP/indikator, dan tujuan penalaran atau bukti pemahamannya.',
        'Jika ada TP kompleks (C4–C6), pecah menjadi tahapan prasyarat yang lebih mudah terlebih dahulu sebelum mencapai puncak TP tersebut.',
        'Awali LANGSUNG dengan kata kerja operasional aktif yang bervariasi; DILARANG mengawali dengan "Peserta didik mampu", "Siswa dapat", atau nomor urut (1., 2., -). DILARANG menyalin kalimat TP mentah kata per kata.',
        'Jaga konsistensi penuh dengan ELEMEN dan CP baris ini.',
      ].join('\n');

      const variationId = crypto.randomUUID();
      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        system_instruction: `${systemInstruction}\nVARIASI KREATIF (ID: ${variationId}): Susun rumusan ATP yang autentik, segar, dan tidak mengulang kalimat baku yang sama jika diminta generate ulang.`,
        input: `Susun langkah ATP yang mendalam, mengacu kuat pada seluruh TP dan indikator, serta berurutan logis dari mudah ke sulit (LOTS -> MOTS -> HOTS) untuk baris tabel berikut (ID variasi: ${variationId}):\n${JSON.stringify({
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
        })}`,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MATRIX_ATP_SCHEMA,
        },
      });

      const parsed = safeParseJsonObject(interaction.output_text);
      if (!parsed) {
        return jsonResponse(req, { error: 'Respons AI tidak valid. Silakan coba ulang.' }, 502);
      }
      const steps = (Array.isArray(parsed.steps) ? parsed.steps : [])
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
        return jsonResponse(req, { error: 'AI belum menghasilkan langkah ATP yang valid.' }, 502);
      }

      return jsonResponse(req, { status: 'done', result: { steps } });
    }

    // 3. Wizard: Analyze TP elements
    if (pathname === '/api/tp-atp/analyze-elements/start') {
      const elements = (Array.isArray(body.elements) ? body.elements : [])
        .slice(0, 20)
        .map((e) => ({
          id: String(e?.id ?? '').trim().slice(0, 160),
          name: String(e?.name ?? '').trim().slice(0, 120),
          description: String(e?.description ?? '').trim().slice(0, 800),
          cpExcerpt: String(e?.cpExcerpt ?? '').trim().slice(0, 600),
        }))
        .filter((e) => e.id && e.name);
      const tps = (Array.isArray(body.tps) ? body.tps : [])
        .slice(0, 100)
        .map((t) => ({
          id: String(t?.id ?? '').trim().slice(0, 160),
          code: String(t?.code ?? '').trim().slice(0, 40),
          description: String(t?.description ?? '').trim().slice(0, 600),
          material: String(t?.material ?? '').trim().slice(0, 300),
          indicators: String(t?.indicators ?? '').trim().slice(0, 800),
        }))
        .filter((t) => t.id && t.description);

      if (elements.length === 0 || tps.length === 0) {
        return jsonResponse(req, { error: 'Elemen CP dan daftar TP harus tersedia sebelum analisis.' }, 400);
      }

      const allowedElementIds = new Set(elements.map((e) => e.id));
      const allowedTpIds = new Set(tps.map((t) => t.id));
      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        system_instruction:
          'Anda adalah AI TP Element Mapper Kurikulum Merdeka untuk EduLog Pro. Analisis substansi setiap TP terhadap CP & elemen input. Jika TP tidak relevan dengan CP, isi isRelevantToCp = false dan primaryElementId = "". Jangan mengarang tpId atau elementId.',
        input: JSON.stringify({
          mataPelajaran: String(body.subject ?? 'Umum').slice(0, 120),
          fase: String(body.phase ?? '').slice(0, 20),
          materiPembelajaran: String(body.materialName ?? '').slice(0, 200),
          cpResmiGuru: String(body.cpText ?? '').slice(0, 8000),
          elemen: elements,
          daftarTp: tps,
        }),
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: TP_ANALYZE_SCHEMA,
        },
      });

      const parsed = safeParseJsonObject(interaction.output_text);
      if (!parsed) {
        return jsonResponse(req, { error: 'Respons AI tidak valid. Silakan coba ulang.' }, 502);
      }
      const mappings = (Array.isArray(parsed.mappings) ? parsed.mappings : [])
        .map((m) => {
          const tpId = String(m?.tpId ?? '').trim();
          if (!allowedTpIds.has(tpId)) return null;
          const isRelevant = m?.isRelevantToCp !== false;
          const rawEl = String(m?.primaryElementId ?? '').trim();
          const primaryElementId = isRelevant && allowedElementIds.has(rawEl) ? rawEl : '';
          return {
            ...m,
            tpId,
            isRelevantToCp: isRelevant,
            primaryElementId,
            secondaryElementIds: Array.isArray(m?.secondaryElementIds)
              ? m.secondaryElementIds.filter((id) => allowedElementIds.has(id) && id !== primaryElementId)
              : [],
            confidenceLevel: ['tinggi', 'sedang', 'rendah'].includes(m?.confidenceLevel)
              ? m.confidenceLevel
              : 'sedang',
          };
        })
        .filter(Boolean);

      return jsonResponse(req, {
        status: 'done',
        result: { mappings, diagnostics: Array.isArray(parsed.diagnostics) ? parsed.diagnostics : [] },
      });
    }

    // 4. Wizard: Generate ATP items
    if (pathname === '/api/tp-atp/generate-atp/start') {
      const elements = (Array.isArray(body.elements) ? body.elements : [])
        .slice(0, 20)
        .map((e) => ({
          id: String(e?.id ?? '').trim().slice(0, 160),
          name: String(e?.name ?? '').trim().slice(0, 120),
          description: String(e?.description ?? '').trim().slice(0, 600),
        }))
        .filter((e) => e.id && e.name);
      const mappedTps = (Array.isArray(body.mappedTps) ? body.mappedTps : [])
        .slice(0, 100)
        .map((t) => ({
          tpId: String(t?.tpId ?? '').trim().slice(0, 160),
          tpCode: String(t?.tpCode ?? '').trim().slice(0, 40),
          tpDescription: String(t?.tpDescription ?? '').trim().slice(0, 600),
          primaryElementId: String(t?.primaryElementId ?? '').trim().slice(0, 160),
        }))
        .filter((t) => t.tpId && t.tpDescription && t.primaryElementId);

      if (mappedTps.length === 0) {
        return jsonResponse(req, { error: 'Tidak ada TP yang sudah dipetakan.' }, 400);
      }

      const elNameMap = new Map(elements.map((e) => [e.id, e.name]));
      const allowedTpMap = new Map(mappedTps.map((t) => [t.tpId, t]));

      const variationId = crypto.randomUUID();
      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        system_instruction:
          `Susun Alur Tujuan Pembelajaran (ATP) Kurikulum Merdeka yang mendalam, mengacu kuat pada seluruh TP sumber, berorientasi proses, dan diurutkan logis dari MUDAH ke SULIT (LOTS -> MOTS -> HOTS / C1–C2 -> C3–C4 -> C5–C6). Wajib olah substansi TP secara alami (bukan salinan mentah), boleh memecah TP kompleks menjadi prasyarat mudah lalu puncak kompetensi, dan wajib pakai elementId serta sourceTpIds persis dari input. Variasi segar ID: ${variationId}.`,
        input: JSON.stringify({
          mataPelajaran: String(body.subject ?? 'Umum').slice(0, 120),
          fase: String(body.phase ?? '').slice(0, 20),
          materiPembelajaran: String(body.materialName ?? '').slice(0, 200),
          cpResmiGuru: String(body.cpText ?? '').slice(0, 8000),
          elemen: elements,
          tpTerpetakan: mappedTps,
        }),
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ATP_GENERATE_SCHEMA,
        },
      });

      const parsed = safeParseJsonObject(interaction.output_text);
      if (!parsed) {
        return jsonResponse(req, { error: 'Respons AI tidak valid. Silakan coba ulang.' }, 502);
      }
      const atpItems = (Array.isArray(parsed.atpItems) ? parsed.atpItems : [])
        .map((it) => {
          const srcIds = Array.isArray(it?.sourceTpIds)
            ? Array.from(new Set(it.sourceTpIds.map((id) => String(id)).filter((id) => allowedTpMap.has(id))))
            : [];
          if (srcIds.length === 0) return null;
          const fallbackEl = allowedTpMap.get(srcIds[0]).primaryElementId;
          const elementId = elNameMap.has(it?.elementId) ? it.elementId : fallbackEl;
          const formulation = String(it?.formulation ?? '').trim().slice(0, 1000);
          if (!formulation) return null;
          return {
            elementId,
            elementName: elNameMap.get(elementId) || 'Elemen',
            sourceTpIds: srcIds,
            sourceTpCodes: srcIds.map((id) => allowedTpMap.get(id).tpCode),
            formulation,
            pedagogicalRationale: String(it?.pedagogicalRationale ?? '').trim().slice(0, 600),
            crossElementLink: String(it?.crossElementLink ?? '').trim().slice(0, 300),
            estimatedJp: Number(it?.estimatedJp) > 0 ? Math.min(200, Math.round(Number(it.estimatedJp))) : undefined,
          };
        })
        .filter(Boolean);

      return jsonResponse(req, { status: 'done', result: { atpItems } });
    }

    // 5. General AI Assistant drawer
    if (pathname === '/api/ai/assist') {
      const task = String(body.task ?? '');
      if (!TASK_PROMPTS[task]) {
        return jsonResponse(req, { error: 'Jenis tugas asisten tidak valid.' }, 400);
      }
      const interaction = await callFastGemini(ai, {
        model: 'gemini-helium',
        system_instruction:
          'Anda adalah asisten administrasi Kurikulum Merdeka Indonesia untuk guru. Berikan respons ringkas, terstruktur, segar, dan praktis dalam Bahasa Indonesia.',
        input: `Tugas: ${TASK_PROMPTS[task]}\nMata Pelajaran: ${String(body.subject ?? 'Umum').slice(0, 100)}\nKonteks:\n${String(body.context ?? '').slice(0, 3500)}`,
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      const text = (interaction.output_text || '').trim();
      if (!text) return jsonResponse(req, { error: 'Asisten tidak mengembalikan teks.' }, 502);
      return jsonResponse(req, { text });
    }

    return jsonResponse(req, { error: 'Endpoint AI tidak ditemukan di Netlify Functions.' }, 404);
  } catch (err) {
    console.error('Netlify/Vercel AI function error:', err);
    const formatted = formatGeminiError(err);
    return jsonResponse(req, { error: formatted.message }, formatted.status);
  }
};

export const config = {
  path: '/api/*',
};
