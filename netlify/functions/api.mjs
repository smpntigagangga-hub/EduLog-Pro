import { GoogleGenAI } from '@google/genai';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __fnDir = path.dirname(fileURLToPath(import.meta.url));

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
    required: ['activityFormat', 'approach', 'estimatedMinutes', 'title', 'objective', 'studentInstructions', 'toolsAndMaterials', 'stimulusText', 'activitySteps', 'tasks', 'successCriteria', 'scaffoldingHint', 'qualityChecklist', 'expectedProduct', 'studentReflection'],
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
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
  }
  return headers;
}

function loadFirebaseProjectId() {
  const fromEnv = String(process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const cfgPath = path.resolve(__fnDir, '../../firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (typeof parsed?.projectId === 'string' && parsed.projectId.trim()) {
        return parsed.projectId.trim();
      }
    }
  } catch {
    // Fallback below
  }
  return '';
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedFirebaseCerts = {};
let firebaseCertsExpiresAt = 0;
let firebaseCertsLastFetchedAt = 0;

async function getFirebasePublicCerts(forceRefresh = false) {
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
  const certs = await resp.json();
  const cacheControl = String(resp.headers.get('cache-control') || '');
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(86_400, Number(maxAgeMatch[1]))) : 3600;
  cachedFirebaseCerts = certs;
  firebaseCertsLastFetchedAt = now;
  firebaseCertsExpiresAt = now + maxAgeSec * 1000;
  return cachedFirebaseCerts;
}

function decodeJwtPart(segment) {
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function verifyFirebaseIdToken(token) {
  if (!FIREBASE_PROJECT_ID) return null;
  const parts = String(token || '').split('.');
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
const RATE_LIMIT_BUCKETS = new Map();
let lastRateLimitPruneAt = 0;

function isRateLimited(key, maxRequests) {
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

function getClientIp(req) {
  const forwarded = String(req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  return forwarded || String(req.headers.get('x-nf-client-connection-ip') || '').trim() || 'unknown';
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

function resolveStimulusArtStyle(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'anime' || s === 'manga') return 'anime';
  if (s === 'flat' || s === 'diagram') return 'flat';
  return 'chibi';
}

function getStimulusArtStyleLabel(style) {
  if (style === 'anime') return 'Anime / Manga Edukasi';
  if (style === 'flat') return 'Flat Edukasi / Diagram';
  return 'Anime Chibi';
}

function buildStimulusArtStyleGuide(style, isComicPanel) {
  const outlineSpec =
    style === 'flat'
      ? 'stroke="#1e293b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'
      : 'stroke="#231942" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';

  if (style === 'chibi') {
    return [
      'GAYA VISUAL WAJIB: ANIME CHIBI JEPANG YANG IMUT, CERAH, DETAIL & EKSPRESIF (bukan gambar datar/kaku/stick-figure!).',
      `- Lineart lembut warna ungu-navy gelap (${outlineSpec}) dengan sudut membulat.`,
      '- PROPORSI CHIBI: Kepala besar bulat pipi tembam (45–50% tinggi total karakter), badan mungil membulat, tangan & kaki pendek imut.',
      '- MATA ANIME CHIBI BERKILAU: bulu mata atas tebal gelap, sklera oval putih besar dengan bayangan tipis di atas, iris besar bergradasi (`linearGradient`), pupil gelap, 2–3 highlight putih (1 oval besar kiri atas + 1 titik kecil kanan bawah + kilau bintang opsional).',
      '- EKSPRESI & BLUSH: pipi merona pink pastel (`ellipse fill="#ff8fb1" opacity="0.48"`) + garis blush mungil, alis & mulut imut.',
      '- RAMBUT / HIJAB ANIME: poni berlapis berujung halus, helai ahoge imut, PITA KILAU RAMBUT terang (`opacity="0.55"`), atau hijab pastel dengan lipatan cel-shading.',
      '- PAKAIAN & CEL-SHADING: seragam sekolah Indonesia atau pakaian kontekstual dengan kerah, dasi/badge, cel-shading 2 tingkat.',
      '- EMOTE & EFEK: bintang sparkle kuning `#fde047`, tetes keringat, `!`/`?`, hati, puff asap.',
      '- LATAR ANIME PASTEL: gradasi pastel harmonis, awan fluffy, bokeh cahaya, sinar matahari diagonal (`opacity="0.22"`), bayangan elips di kaki (`opacity="0.18"`).',
      isComicPanel
        ? '- JANGAN menulis dialog/balon kata di dalam SVG panel komik.'
        : '- Label konsep Indonesia (jika ada) dibuat dalam kapsul membulat mungil yang bersih (maks 4–5 label).',
    ];
  }

  if (style === 'anime') {
    return [
      'GAYA VISUAL WAJIB: ANIME / MANGA EDUKASI JEPANG YANG DINAMIS, HIDUP & BERKARAKTER.',
      `- Lineart tegas berwarna gelap lembut (${outlineSpec}).`,
      '- PROPORSI ANIME: proporsi remaja anime (3.5–4 kepala), dagu tirus halus, postur aktif.',
      '- MATA ANIME DETAIL: bulu mata melengkung tegas, iris bergradasi vertikal (`linearGradient`), pupil tajam, 2 highlight putih kontras.',
      '- RAMBUT & HIJAB BERALUN: helaian rambut berlapis dengan halo highlight & bayangan rambut.',
      '- CEL-SHADING & RIM LIGHT: dua tingkat warna tegas + highlight tepi tipis hangat.',
      '- LATAR SINEMATIK ANIME: gradasi langit indah, awan berlapis, sinar diagonal, bokeh lembut, garis fokus manga tipis bila seru.',
      isComicPanel
        ? '- JANGAN menulis dialog/balon kata di dalam SVG panel komik.'
        : '- Label konsep Indonesia singkat & rapi dalam kapsul putih semi-transparan.',
    ];
  }

  return [
    'GAYA VISUAL: Ilustrasi vektor flat-design edukasi modern yang rapi, berwarna harmonis, dan jelas.',
    `- Outline rapi tipis (${outlineSpec}), bentuk halus, label bahasa Indonesia singkat (font-family="system-ui,sans-serif").`,
    isComicPanel ? '- JANGAN menggambar balon kata / teks dialog di dalam SVG.' : '- Komposisi seimbang dan informatif.',
  ];
}

async function callCreativeSvgGemini(ai, params, preferredThinking = 'low') {
  const { model: _ignored, generation_config: _cfg, ...baseParams } = params;
  const attempts = [
    { model: 'gemini-helium', generation_config: { thinking_level: preferredThinking } },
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
      if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(raw)) {
        throw err;
      }
      console.warn(`Creative SVG attempt failed (${attempt.model}):`, raw.slice(0, 180));
    }
  }
  throw lastErr || new Error('Layanan Gemini AI tidak mengembalikan ilustrasi.');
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

  if (!FIREBASE_PROJECT_ID) {
    return jsonResponse(
      req,
      { error: 'Konfigurasi autentikasi server belum lengkap (FIREBASE_PROJECT_ID).' },
      503,
    );
  }

  const authHeader = String(req.headers.get('authorization') || '').trim();
  const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = tokenMatch ? tokenMatch[1].trim() : '';
  if (!idToken) {
    return jsonResponse(
      req,
      { error: 'Sesi login Google diperlukan untuk menggunakan fitur AI.' },
      401,
    );
  }

  let verified = null;
  try {
    verified = await verifyFirebaseIdToken(idToken);
  } catch (err) {
    console.error('Firebase ID token verification error:', err);
    return jsonResponse(
      req,
      { error: 'Gagal memverifikasi sesi login Google saat ini. Coba ulangi beberapa saat lagi.' },
      503,
    );
  }
  if (!verified) {
    return jsonResponse(
      req,
      { error: 'Sesi login Google tidak valid atau telah berakhir. Silakan masuk ulang.' },
      401,
    );
  }

  const ip = getClientIp(req);
  if (
    isRateLimited(`post:uid:${verified.uid}`, 25) ||
    isRateLimited(`post:ip:${ip}`, 40)
  ) {
    return jsonResponse(
      req,
      { error: 'Terlalu banyak permintaan AI. Tunggu sebentar lalu coba lagi.' },
      429,
    );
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

    // 1c-bis. Real-time AI Stimulus Generator for RPP Tahap 1 (text | image | chart | comic)
    if (pathname === '/api/rpp/generate-stimulus/start') {
      const sanitizeServerSvg = (rawSvg) => {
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
      const atpSteps = (Array.isArray(body.atpSteps) ? body.atpSteps : [])
        .slice(0, 15)
        .map((a) => String(a?.label ?? '').trim().slice(0, 400))
        .filter(Boolean);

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
            '- Jika preferredChartType diberikan, WAJIB gunakan jenis itu. Jika kosong, pilih: "bar", "line", atau "pie".',
            '- Sediakan 4–7 titik data (points) dengan label singkat (maks 18 karakter) dan nilai numerik positif.',
            '- Di content, tulis pengantar singkat 1–2 paragraf + 2 pertanyaan pemantik membaca grafik tanpa markdown ** atau #.',
            '- Cantumkan catatan sumber yang jujur (mis. "Data simulasi edukatif").',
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
                        properties: { label: { type: 'string' }, value: { type: 'number' } },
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
        const parsed = safeParseJsonObject(interaction.output_text);
        if (!parsed?.chartData || !Array.isArray(parsed.chartData.points) || parsed.chartData.points.length === 0) {
          return jsonResponse(req, { error: 'Respons AI grafik belum valid. Silakan coba lagi.' }, 502);
        }
        return jsonResponse(req, {
          status: 'done',
          result: { type: 'chart', content: String(parsed.content ?? '').trim(), chartData: parsed.chartData },
        });
      }

      if (stimulusType === 'comic') {
        const scriptInteraction = await callFastGemini(ai, {
          model: 'gemini-helium',
          generation_config: { thinking_level: 'low' },
          system_instruction: [
            'Anda adalah penulis skenario komik edukasi Indonesia bergaya anime/chibi untuk EduLog Pro.',
            'Tugas: Rancang NASKAH STRIP KOMIK 4 panel yang seru, lucu ringan, bermakna, dekat dengan siswa Indonesia, dan selaras dengan materi/TP.',
            `- Gaya visual komik: ${artStyleLabel}.`,
            '- Isi characterSheet: deskripsi visual KONSISTEN tiap tokoh (warna/model rambut atau hijab, warna mata, warna kulit, seragam/pakaian, aksesori) agar keempat panel seragam.',
            '- Buat TEPAT 4 panel runtut dengan setting singkat, characters, emotion, visualDescription detail (pose, ekspresi, kamera, properti), caption singkat, dan 1–2 baris dialogue.',
            '- Di content, tulis pengantar singkat + 2 pertanyaan diskusi setelah membaca komik (tanpa markdown ** atau #).',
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
                              properties: { speaker: { type: 'string' }, text: { type: 'string' } },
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
        const parsed = safeParseJsonObject(scriptInteraction.output_text);
        if (!parsed?.comicData || !Array.isArray(parsed.comicData.panels) || parsed.comicData.panels.length === 0) {
          return jsonResponse(req, { error: 'Respons AI komik belum valid. Silakan coba lagi.' }, 502);
        }
        const characterSheet = String(parsed.comicData.characterSheet ?? '').trim().slice(0, 1200);
        const rawPanels = parsed.comicData.panels.slice(0, 4);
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
                    'Tugas: Gambar SATU panel komik SVG detail & ekspresif dengan root tag: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 260">...</svg>.',
                    ...artRules,
                    '- Elemen vektor murni (defs, linearGradient, radialGradient, clipPath, stop, g, rect, circle, ellipse, path, polygon, line, polyline). DILARANG script, foreignObject, image, URL eksternal, on*, atau @import.',
                    '- Layer: latar gradasi & awan/ruangan → properti → karakter ber-layer (cel-shading, mata anime berlapis + highlight, blush, rambut/hijab berlapis) → emote/sparkle.',
                    '- Pastikan seluruh karakter dan sparkle aman di dalam viewBox (padding minimal 12px).',
                  ].join('\n'),
                  input: JSON.stringify({
                    comicTitle: String(parsed.comicData.title ?? title),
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
              const panelParsed = safeParseJsonObject(panelInteraction.output_text);
              safeSvg = sanitizeServerSvg(String(panelParsed?.svgMarkup ?? ''));
            } catch (panelErr) {
              console.warn(`Comic panel ${panelNumber} SVG generation failed:`, panelErr?.message || String(panelErr));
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

        return jsonResponse(req, {
          status: 'done',
          result: {
            type: 'comic',
            content: String(parsed.content ?? '').trim(),
            comicData: {
              title: String(parsed.comicData.title ?? title).trim() || undefined,
              style: artStyleLabel,
              panels: safePanels,
            },
          },
        });
      }

      if (stimulusType === 'image') {
        const artRules = buildStimulusArtStyleGuide(artStyle, false);
        const interaction = await callCreativeSvgGemini(
          ai,
          {
            model: 'gemini-helium',
            system_instruction: [
              `Anda adalah ilustrator vektor ${artStyleLabel} profesional untuk EduLog Pro.`,
              'Tugas: Buat SATU ILUSTRASI SVG yang memukau, kaya detail, imut/ekspresif, dengan viewBox="0 0 640 360" dan xmlns="http://www.w3.org/2000/svg".',
              ...artRules,
              '- Elemen vektor murni (defs, linearGradient, radialGradient, clipPath, stop, rect, circle, ellipse, path, polygon, line, polyline, text, g). DILARANG script, foreignObject, image, URL eksternal, on*, atau @import.',
              '- Utamakan keindahan visual dan kurva path halus (~60–110 elemen vektor, ≤ 35 KB).',
              '- Di content, tulis pengantar singkat + 2 pertanyaan pengamatan gambar (tanpa markdown ** atau #).',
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
        const parsed = safeParseJsonObject(interaction.output_text);
        const safeSvg = sanitizeServerSvg(String(parsed?.svgMarkup ?? ''));
        if (!safeSvg) {
          return jsonResponse(req, { error: 'Ilustrasi SVG AI tidak valid. Coba ulang atau unggah gambar.' }, 502);
        }
        return jsonResponse(req, {
          status: 'done',
          result: {
            type: 'image',
            imageAlt: String(parsed?.imageAlt ?? title).trim(),
            content: String(parsed?.content ?? '').trim(),
            svgMarkup: safeSvg,
          },
        });
      }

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
      return jsonResponse(req, { status: 'done', result: { type: 'text', content } });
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
      const rawSchedules = Array.isArray(ctx.meetingSchedules) ? ctx.meetingSchedules : [];
      const meetingSchedules =
        meetingCount > 1
          ? Array.from({ length: meetingCount }, (_, idx) => {
              const o = rawSchedules[idx] && typeof rawSchedules[idx] === 'object' ? rawSchedules[idx] : {};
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
      const rawStimulus = ctx.stimulus && typeof ctx.stimulus === 'object' ? ctx.stimulus : null;
      const stimulusTitle = String(rawStimulus?.title ?? '').trim().slice(0, 200);
      const stimulusBrief = String(rawStimulus?.brief ?? '').trim().slice(0, 1000);
      const stimulusContent = String(rawStimulus?.content ?? '').trim().slice(0, 4000);
      const hasStimulus = Boolean(stimulusContent || stimulusTitle || stimulusBrief);
      const lkpdTeacherBrief = String(ctx.lkpdTeacherBrief ?? '').trim().slice(0, 1500);
      const lkpdPreferredApproach = String(ctx.lkpdPreferredApproach ?? '').trim().slice(0, 120);
      const lkpdSystemInstruction = String(ctx.lkpdSystemInstruction ?? '').trim();

      const atpSteps = (Array.isArray(ctx.atpSteps) ? ctx.atpSteps : [])
        .slice(0, 20)
        .map((a) => {
          const tpCodes = Array.isArray(a?.tpCodes)
            ? a.tpCodes.map((c) => String(c ?? '').trim().slice(0, 40)).filter(Boolean).slice(0, 12)
            : [];
          const estJp = Number(a?.estimatedJp);
          return {
            id: String(a?.id ?? '').trim().slice(0, 120) || undefined,
            label: String(a?.label ?? '').trim().slice(0, 600),
            element: String(a?.element ?? '').trim().slice(0, 160) || undefined,
            tpCodes: tpCodes.length > 0 ? tpCodes : undefined,
            estimatedJp: Number.isFinite(estJp) && estJp > 0 ? estJp : undefined,
          };
        })
        .filter((a) => a.label);

      const meetingRule =
        meetingCount > 1
          ? `ATURAN PERTEMUAN (${meetingCount} PERTEMUAN — WAJIB DIPISAH UTUH): Seluruh TP diajarkan selama ${meetingCount} pertemuan (${scheduleBreakdownText}; total ${totalJp} JP = ${totalMinutes} menit). Setiap pertemuan WAJIB berdiri sendiri secara lengkap dan TIDAK BOLEH dicampur antara pertemuan ke-1, ke-2, dst.`
          : `ATURAN PERTEMUAN: 1 kali pertemuan (${jpPerMeeting} JP × ${minutesPerJp} menit = ${totalMinutes} menit).`;

      const atpStopwords = new Set([
        'yang', 'dan', 'atau', 'dengan', 'untuk', 'pada', 'dalam', 'dari', 'ke', 'di',
        'akan', 'dapat', 'secara', 'melalui', 'serta', 'agar', 'sebagai', 'peserta', 'didik',
        'siswa', 'mampu', 'bisa', 'oleh', 'ini', 'itu', 'tersebut', 'tentang', 'berbagai',
        'sesuai', 'berdasarkan', 'antara', 'lain', 'lainnya', 'hingga', 'maupun', 'juga',
      ]);
      const extractAtpKw = (text) => {
        const seen = new Set();
        const out = [];
        for (const rawWord of String(text || '').toLowerCase().replace(/[^a-z0-9\s-]/gi, ' ').split(/\s+/)) {
          const w = rawWord.trim();
          if (w.length < 4 || atpStopwords.has(w) || seen.has(w)) continue;
          seen.add(w);
          out.push(w);
          if (out.length >= 6) break;
        }
        return out;
      };

      const atpRule = atpSteps.length > 0
        ? `ATURAN ATP TERPILIH (WAJIB DISELARASKAN KE KATA KUNCI):\nGuru memilih ${atpSteps.length} ATP berikut:\n${atpSteps.map((a, i) => {
            const kws = extractAtpKw(a.label);
            return `${i + 1}. ${a.label}${a.tpCodes?.length ? ` [TP: ${a.tpCodes.join(', ')}]` : ''}${kws.length ? `\n   ↳ Kata kunci awal ATP ${i + 1}: ${kws.join(', ')}` : ''}`;
          }).join('\n')}\nPastikan pengalaman belajar, tahapan aktivitas, asesmen (awal, formatif, sumatif), LKPD, dan rubrik disusun berdasarkan TP DAN kata kunci setiap ATP terpilih secara utuh.`
        : '';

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
        design: `Susun Desain Pembelajaran Kurikulum Merdeka/Pembelajaran Mendalam (JSON). Nilai kecocokan selectedModel terhadap KKO TP dan ATP terpilih, rekomendasikan 2-4 Dimensi Profil Lulusan paling relevan, pemanfaatan digital opsional, diferensiasi, pertanyaan pemantik, pengetahuan awal.\n${meetingRule}\n${atpRule}\n${stimulusRule}`,
        experience: meetingCount > 1
          ? `Susun array meetingExperiences berisi TEPAT ${meetingCount} pertemuan TERPISAH UTUH (Pertemuan 1, Pertemuan 2, ...). Selesaikan dulu seluruh siklus tiap pertemuan (memahami → mengaplikasi → merefleksi) sesuai durasi masing-masing: ${scheduleBreakdownText}. DILARANG mencampur langkah antar pertemuan. Setiap fase mengaplikasi selaras dengan model "${selectedModel}" dan alur ATP terpilih. Sertakan Mindful/Meaningful/Joyful.\n${meetingRule}\n${atpRule}\n${stimulusRule}`
          : `Susun Pengalaman Belajar operasional 3 fase: memahami, mengaplikasi (WAJIB persis mengikuti urutan modelSyntax model "${selectedModel}"), merefleksi. Selaraskan dengan ATP terpilih. Total durationMinutes semua langkah HARUS ${totalMinutes} menit. Sertakan Mindful/Meaningful/Joyful.\n${meetingRule}\n${atpRule}\n${stimulusRule}`,
        assessment: [
          'Susun Asesmen Autentik Kurikulum Merdeka yang selaras TP DAN KATA KUNCI setiap ATP terpilih.',
          '1. tpAnalyses: analisis elemen setiap TP.',
          atpSteps.length > 0
            ? `2. atpAnalyses: WAJIB berisi TEPAT ${atpSteps.length} entri (berurutan 1..${atpSteps.length}) — ekstrak 3–6 kata kunci inti (keywords: KKO + konsep) dari setiap ATP, cognitiveAction, alignedAssessmentFocus, dan recommendedInstrument.`
            : '2. atpAnalyses: array kosong [] bila belum ada ATP terpilih.',
          '3. diagnostic: 2-3 pertanyaan lisan pemantik + tujuan + aspek + interpretasi + atpKeywordFocus.',
          '4. formative: 3-5 baris observasi proses yang mencakup seluruh ATP terpilih; tiap baris wajib mencantumkan atpKeywordFocus.',
          '5. summative: selaras kompetensi dominan TP DAN kata kunci seluruh ATP (jangan default presentasi jika TP bukan lisan); sebutkan kata kunci ATP secara eksplisit dalam rationale & tiap task.',
          meetingRule,
          atpRule,
          stimulusRule,
        ].filter(Boolean).join('\n'),
        lkpd: [
          '### INSTRUKSI SISTEM AI — GENERATOR LKPD ADAPTIF DAN MENDALAM',
          lkpdSystemInstruction
            ? `PEDOMAN SISTEM AKTIF (DIATUR ADMIN — WAJIB DIIKUTI SEPENUHNYA):\n${lkpdSystemInstruction}`
            : [
                'Bertindaklah sebagai ahli desain pembelajaran, pengembang perangkat ajar, dan perancang LKPD profesional yang memahami karakteristik pembelajaran Kurikulum Merdeka.',
                'Tugas Anda adalah menghasilkan LKPD yang berkualitas tinggi, kontekstual, mendalam, variatif, dan benar-benar sesuai dengan karakteristik materi serta tujuan pembelajaran yang diberikan.',
                'A. PRINSIP UTAMA: Analisis seluruh data RRP Modular (cpText, tps, atpSteps, materialNames, materialDescription, selectedModel, existingDesign, existingExperience, existingAssessment, stimulus, totalMinutes, meetingSchedules). Prioritaskan arahan guru. Setiap aktivitas terkait langsung TP. Hindari pola monoton dan template berulang.',
                'B. VARIASI & ADAPTASI: Pilih pendekatan (approach) dan format (activityFormat) paling relevan: Investigasi dan pengamatan, Eksperimen dan praktik, Problem Based Learning, Project Based Learning, Studi kasus, Analisis teks dan informasi, Simulasi dan permainan edukatif, Diskusi dan kolaborasi, atau Kreasi produk/karya.',
                'C. KEDALAMAN: Kembangkan 4–5 tasks bertahap (isi cognitiveLevel): Memahami -> Menerapkan -> Menganalisis -> Mengevaluasi/Berargumentasi -> Menghasilkan solusi/karya/produk.',
                'D. KONTEKSTUALISASI: Gunakan situasi nyata siswa Indonesia, sekolah, masyarakat, atau budaya lokal. Stimulus autentik dan relevan.',
                'E. KUALITAS INSTRUKSI: Wajib objective, studentInstructions spesifik, stimulusText memadai, activitySteps operasional, tasks dengan answerSpace & successNote, serta successCriteria.',
                'F. DIFERENSIASI: Isi scaffoldingHint sesuai fase/kelas tanpa menghilangkan tantangan berpikir.',
                'G. PEMERIKSAAN KUALITAS 8 BUTIR (qualityChecklist): Verifikasi 8 butir kualitas sebelum output.',
              ].join('\n'),
          meetingRule,
          atpRule,
          stimulusRule,
          lkpdPreferredApproach
            ? `PENDEKATAN PILIHAN GURU (PRIORITAS UTAMA): "${lkpdPreferredApproach}". Rancang struktur aktivitas, format tugas, dan produk akhir agar mencerminkan pendekatan ini.`
            : '',
          lkpdTeacherBrief
            ? `ARAHAN / SPESIFIKASI TAMBAHAN GURU (WAJIB MENJADI PERTIMBANGAN UTAMA):\n${lkpdTeacherBrief}`
            : '',
          meetingCount > 1
            ? `WAJIB hasilkan array meetingLkpds berisi TEPAT ${meetingCount} dokumen LKPD TERPISAH (LKPD Pertemuan 1, ..., Pertemuan ${meetingCount}). Setiap LKPD wajib memiliki meetingNumber, title mencantumkan "Pertemuan X", estimatedMinutes sesuai jadwalnya (${scheduleBreakdownText}), dan approach/activityFormat BERBEDA antarpertemuan (saran: ${suggestedFormats.join(' vs ')}).`
            : `Set estimatedMinutes realistis sesuai alokasi waktu (${totalMinutes} menit). Saran format: ${suggestedFormats[0]}.`,
          `Ragam format inspirasi: ${lkpdFormatCatalog.join(', ')}. Jika format non-tabel (Peta Konsep, Poster, Komik Strip, Roleplay, Debat Mini, Kartu Argumen), kosongkan workspaceTable dan tulis panduan konkret di creativeWorkspacePrompt.`,
          'Isi lengkap seluruh field JSON wajib: activityFormat, approach, estimatedMinutes, title, objective, studentInstructions, toolsAndMaterials, stimulusText, activitySteps, tasks (dengan cognitiveLevel, prompt, answerSpace, successNote), successCriteria, scaffoldingHint, qualityChecklist (8 butir), expectedProduct, dan studentReflection.',
        ].filter(Boolean).join('\n'),
        rubric: `Susun Rubrik skala 1-4 spesifik & teramati berdasarkan TP, ATP terpilih, dan LKPD. Total weightPercent lkpdCriteria = 100. includePresentationRubric true hanya jika TP menuntut keterampilan lisan/presentasi. Cantumkan rumus (Skor perolehan / Skor maksimal) × 100.\n${meetingRule}\n${atpRule}\n${stimulusRule}`,
        alignment: `Audit keselarasan TP & ATP terpilih -> Model -> Waktu & Jumlah Pertemuan (${meetingCount}×${jpPerMeeting} JP = ${totalJp} JP/${totalMinutes} mnt) -> Langkah -> Stimulus & LKPD (termasuk variasi format) -> Asesmen -> Rubrik secara jujur (Sesuai | Perlu perbaikan | Belum terukur). Jangan mengklaim Sesuai jika ada komponen kosong/belum terukur.\n${meetingRule}\n${atpRule}\n${stimulusRule}`,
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
          atpSteps: atpSteps.length > 0 ? atpSteps : undefined,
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
            approach: String(item?.approach ?? '').trim() || undefined,
            estimatedMinutes: Number.isFinite(Number(item?.estimatedMinutes)) && Number(item?.estimatedMinutes) > 0
              ? Math.round(Number(item?.estimatedMinutes))
              : undefined,
            ...(lkpdTeacherBrief ? { teacherGuidance: lkpdTeacherBrief } : {}),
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
              cognitiveLevel: String(t?.cognitiveLevel ?? '').trim() || undefined,
              prompt: String(t?.prompt ?? '').trim(),
              responseHint: String(t?.responseHint ?? '').trim() || undefined,
              answerSpace: String(t?.answerSpace ?? '').trim() || undefined,
              successNote: String(t?.successNote ?? '').trim() || undefined,
            })),
            workspaceTable: {
              title: cols.length > 0 ? String(wt.title ?? 'Tabel Kerja Peserta Didik').trim() : '',
              columns: cols,
              rows,
            },
            successCriteria: Array.isArray(item?.successCriteria)
              ? item.successCriteria.map((x) => String(x ?? '').trim()).filter(Boolean)
              : undefined,
            scaffoldingHint: String(item?.scaffoldingHint ?? '').trim() || undefined,
            qualityChecklist: Array.isArray(item?.qualityChecklist)
              ? item.qualityChecklist.map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 8)
              : undefined,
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

    // 5b. AI Schedule Generator from Admin Prompt
    if (pathname === '/api/schedule/generate-from-prompt') {
      const prompt = String(body.prompt ?? '').trim().slice(0, 40000);
      const academicYearHint = String(body.academicYearHint ?? '2026/2027').trim().slice(0, 20);
      const semesterHint = body.semesterHint === 'Genap' ? 'Genap' : 'Ganjil';
      const titleHint = String(body.titleHint ?? '').trim().slice(0, 160);
      const schoolNameHint = String(body.schoolNameHint ?? '').trim().slice(0, 160);

      if (prompt.length < 15) {
        return jsonResponse(
          req,
          { error: 'Prompt jadwal terlalu singkat. Jelaskan daftar kelas, mata pelajaran, guru pengampu, dan jam belajar.' },
          400,
        );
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
          rows: { type: 'array', items: { type: 'string' } },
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
        '1. Susun jadwal pelajaran LENGKAP bebas bentrok guru/kelas.',
        '2. Format tiap elemen `rows`: DAY|JAM|MULAI|SELESAI|KELAS|MAPEL|GURU|RUANG|JP (DAY: 1=Senin..6=Sabtu).',
        '3. Jangan masukkan istirahat/upacara ke `rows`; tulis di `breakTimes`.',
      ]
        .filter((x) => x !== undefined && x !== null)
        .join('\n');

      let outText = '';
      for (const cfg of [
        { model: 'gemini-3.5-flash-lite' },
        { model: 'gemini-helium', generation_config: { thinking_level: 'minimal' } },
      ]) {
        try {
          const inter = await ai.interactions.create({
            ...cfg,
            system_instruction:
              'Anda adalah perancang jadwal pelajaran sekolah profesional di Indonesia. Hasilkan jadwal seimbang bebas bentrok dalam format pipe-delimited JSON.',
            input: userText,
            store: false,
            response_format: { type: 'text', mime_type: 'application/json', schema: promptSchema },
          });
          if (inter && String(inter.output_text || '').trim()) {
            outText = String(inter.output_text);
            break;
          }
        } catch (err) {
          const st = Number(err?.status || 0);
          if (st === 401 || st === 403) throw err;
        }
      }

      const parsed = safeParseJsonObject(outText);
      if (!parsed || !Array.isArray(parsed.rows)) {
        return jsonResponse(req, { error: 'AI gagal menghasilkan format jadwal yang valid dari prompt.' }, 502);
      }

      const parseDay = (raw) => {
        const s = String(raw || '').trim().toUpperCase();
        if (/^[1-6]$/.test(s)) return Number(s);
        if (s.startsWith('SEN')) return 1;
        if (s.startsWith('SEL')) return 2;
        if (s.startsWith('RAB')) return 3;
        if (s.startsWith('KAM')) return 4;
        if (s.startsWith('JUM')) return 5;
        if (s.startsWith('SAB')) return 6;
        return 0;
      };
      const normHm = (raw, fb) => {
        const m = String(raw || '').trim().replace('.', ':').match(/(\d{1,2}):(\d{2})/);
        if (!m) return fb;
        return `${String(Math.min(23, Number(m[1]))).padStart(2, '0')}:${String(Math.min(59, Number(m[2]))).padStart(2, '0')}`;
      };

      const slots = [];
      const classSet = new Set();
      const teacherSet = new Set();
      const nowKey = Date.now().toString(36);
      parsed.rows.forEach((rawLine, idx) => {
        if (typeof rawLine !== 'string') return;
        const p = rawLine.split('|').map((x) => x.trim());
        if (p.length < 6) return;
        const d = parseDay(p[0]);
        if (!d) return;
        const className = (p[4] || '').slice(0, 60);
        const subject = (p[5] || '').slice(0, 120);
        if (!className || !subject) return;
        if (/^(?:istirahat|upacara|senam|imtak|imtaq|literasi|break)/i.test(subject)) return;
        const startTime = normHm(p[2], '07:30');
        const endTime = normHm(p[3], startTime);
        const teacherName = (p[6] || '').slice(0, 140);
        const room = (p[7] || '').slice(0, 60);
        const jpNum = Number(p[8]);
        classSet.add(className);
        if (teacherName) {
          teacherName.split(/\s*\/\s*/).map((t) => t.trim()).filter(Boolean).forEach((t) => teacherSet.add(t));
        }
        slots.push({
          id: `sl_p_${nowKey}_${idx}`,
          dayOfWeek: d,
          periodLabel: (p[1] || 'Jam 1').slice(0, 40),
          startTime,
          endTime,
          subject,
          className,
          ...(teacherName ? { teacherName } : {}),
          ...(room ? { room } : {}),
          jp: Number.isFinite(jpNum) && jpNum > 0 ? Math.min(12, Math.round(jpNum)) : 2,
        });
      });

      if (slots.length === 0) {
        return jsonResponse(req, { error: 'AI tidak menemukan slot jadwal yang terbaca dari prompt tersebut.' }, 422);
      }

      slots.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime) || a.className.localeCompare(b.className, 'id', { numeric: true }));
      const finalSlots = slots.slice(0, 600);
      return jsonResponse(req, {
        status: 'done',
        result: {
          title: String(parsed.title || titleHint || `Jadwal Pelajaran ${academicYearHint} (${semesterHint})`).slice(0, 160),
          academicYear: String(parsed.academicYear || academicYearHint).slice(0, 20),
          semester: parsed.semester === 'Genap' ? 'Genap' : semesterHint,
          breakTimes: String(parsed.breakTimes || '').slice(0, 240),
          summary: String(parsed.summary || `Jadwal berhasil disusun AI: ${finalSlots.length} blok.`).slice(0, 900),
          warnings: Array.isArray(parsed.warnings) ? parsed.warnings.map((w) => String(w || '').trim()).filter(Boolean).slice(0, 15) : [],
          slots: finalSlots,
          detectedClasses: Array.from(classSet).sort((a, b) => a.localeCompare(b, 'id', { numeric: true })),
          detectedTeachers: Array.from(teacherSet).sort((a, b) => a.localeCompare(b, 'id')),
        },
      });
    }

    // 6. AI School Schedule Analyzer (2-stage legend+classes + per-day matrix extraction)
    if (pathname === '/api/schedule/analyze/start' || pathname === '/api/schedule/analyze') {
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
        return jsonResponse(req, { error: 'Dokumen jadwal tidak lengkap. Silakan pilih ulang file jadwal sekolah.' }, 400);
      }

      const parts = fileName.toLowerCase().split('.');
      const ext = parts.length > 1 ? parts[parts.length - 1] : '';
      const allowed = new Set(['pdf', 'docx', 'xlsx', 'xls', 'csv', 'xml', 'jpg', 'jpeg', 'png']);
      if (!allowed.has(ext)) {
        return jsonResponse(
          req,
          { error: `Format file ".${ext || '?'}" tidak didukung. Gunakan XML, PDF, DOCX, XLSX, XLS, CSV, JPG, atau PNG.` },
          415,
        );
      }

      const sourceBlocks = [];
      if (extractedText) {
        sourceBlocks.push({
          type: 'text',
          text: `=== ISI DOKUMEN JADWAL (${fileName}) ===\n${extractedText}`,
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
      } else if (ext === 'csv') {
        const csvText = Buffer.from(base64Data, 'base64').toString('utf-8').trim().slice(0, 60000);
        if (!csvText) {
          return jsonResponse(req, { error: 'File CSV jadwal kosong atau tidak terbaca.' }, 422);
        }
        sourceBlocks.push({ type: 'text', text: `=== ISI CSV (${fileName}) ===\n${csvText}` });
      } else if (ext === 'xml') {
        const xmlText = Buffer.from(base64Data, 'base64')
          .toString('utf-8')
          .replace(/<!--[\s\S]*?-->/g, '')
          .replace(/<\?xml[\s\S]*?\?>/gi, '')
          .replace(/>\s+</g, '>\n<')
          .trim()
          .slice(0, 60000);
        if (!xmlText) {
          return jsonResponse(req, { error: 'File XML jadwal kosong atau tidak terbaca.' }, 422);
        }
        sourceBlocks.push({ type: 'text', text: `=== ISI XML JADWAL (${fileName}) ===\n${xmlText}` });
      } else {
        return jsonResponse(
          req,
          { error: 'Untuk file Excel/Word di mode serverless, kirim ulang dari aplikasi agar teks diekstrak otomatis terlebih dahulu.' },
          422,
        );
      }

      const withTimeout = (promise, ms, label) => {
        let t;
        return Promise.race([
          promise,
          new Promise((_, reject) => {
            t = setTimeout(() => reject(new Error(`Timeout setelah ${Math.round(ms / 1000)} detik (${label}).`)), ms);
          }),
        ]).finally(() => clearTimeout(t));
      };

      const callAccurate = async (params, timeoutMs = 55000, preferFast = false) => {
        const { model: _m, generation_config: _g, ...rest } = params;
        const attempts = preferFast
          ? [
              { config: { model: 'gemini-3.5-flash-lite' }, ms: Math.min(timeoutMs, 40000) },
              { config: { model: 'gemini-helium', generation_config: { thinking_level: 'minimal' } }, ms: timeoutMs },
            ]
          : [
              { config: { model: 'gemini-helium', generation_config: { thinking_level: 'minimal' } }, ms: timeoutMs },
              { config: { model: 'gemini-3.5-flash-lite' }, ms: Math.min(timeoutMs, 35000) },
            ];
        let lastErr = null;
        for (const { config, ms } of attempts) {
          try {
            const inter = await withTimeout(
              ai.interactions.create({ ...rest, ...config, store: false }),
              ms,
              config.model,
            );
            if (inter && String(inter.output_text || '').trim()) return inter;
            lastErr = new Error(`Model ${config.model} mengembalikan respons kosong.`);
          } catch (err) {
            lastErr = err;
            const status = Number(err?.status || 0);
            const raw = String(err?.message || '');
            if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(raw)) throw err;
          }
        }
        throw lastErr || new Error('Layanan Gemini AI tidak mengembalikan hasil.');
      };

      const DAY_NAMES = { 1: 'SENIN', 2: 'SELASA', 3: 'RABU', 4: 'KAMIS', 5: 'JUMAT', 6: 'SABTU' };
      const NON_TEACHING_RE =
        /^(?:upacara|senam|imtak|imtaq|literasi|numerasi|istirahat|sholat|shalat|kultum|apel|kokurikuler|-\s*$|kosong$|libur$)/i;

      const normTime = (v, fb = '') => {
        if (typeof v !== 'string') return fb;
        const m = v.trim().replace('.', ':').match(/^(\d{1,2}):(\d{2})$/);
        if (!m) return fb;
        const hh = Number(m[1]);
        const mm = Number(m[2]);
        if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fb;
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      };

      const parseDayToken = (raw) => {
        const s = String(raw || '').trim().toUpperCase();
        if (/^[1-6]$/.test(s)) return Number(s);
        if (s.startsWith('SEN')) return 1;
        if (s.startsWith('SEL')) return 2;
        if (s.startsWith('RAB')) return 3;
        if (s.startsWith('KAM')) return 4;
        if (s.startsWith('JUM')) return 5;
        if (s.startsWith('SAB')) return 6;
        return 0;
      };

      const parseLegend = (entries, upperKey) => {
        const map = new Map();
        if (!Array.isArray(entries)) return map;
        for (const it of entries) {
          if (typeof it === 'string') {
            const idx = it.indexOf('=');
            const cIdx = idx < 0 ? it.indexOf(':') : -1;
            const sp = idx >= 0 ? idx : cIdx;
            if (sp <= 0) continue;
            let k = it.slice(0, sp).trim();
            const v = it.slice(sp + 1).trim();
            if (upperKey) k = k.toUpperCase();
            if (k && v) map.set(k, v);
          } else if (it && typeof it === 'object') {
            let k = String(it.code ?? '').trim();
            const v = String(it.name ?? '').trim();
            if (upperKey) k = k.toUpperCase();
            if (k && v) map.set(k, v);
          }
        }
        return map;
      };

      const parsePipeRow = (line, defaultDay = 0) => {
        const trimmed = String(line || '').trim();
        if (!trimmed) return null;
        const parts = trimmed.split('|').map((p) => p.trim());
        if (parts.length < 4) return null;
        let dayNum = parseDayToken(parts[0]);
        let off = 1;
        if (!dayNum && defaultDay > 0) {
          dayNum = defaultDay;
          off = 0;
        }
        if (dayNum < 1 || dayNum > 6) return null;
        const periodLabel = (parts[off] || '').trim();
        const startTime = normTime(parts[off + 1] || '', '');
        const endTime = normTime(parts[off + 2] || '', startTime);
        const cells = parts.slice(off + 3);
        const first = (cells[0] || '').trim();
        const isBreak =
          /^BREAK$/i.test(first) ||
          (cells.length <= 2 && NON_TEACHING_RE.test(first)) ||
          /^(?:istirahat|upacara|senam|imtak|imtaq|literasi|numerasi)/i.test(periodLabel);
        return { dayNum, periodLabel, startTime, endTime, isBreak, cells };
      };

      const fullSchema = {
        type: 'object',
        properties: {
          layoutType: { type: 'string', enum: ['matrix_coded', 'matrix_text', 'list'] },
          title: { type: 'string' },
          academicYear: { type: 'string' },
          semester: { type: 'string', enum: ['Ganjil', 'Genap'] },
          breakTimes: { type: 'string' },
          classes: { type: 'array', items: { type: 'string' } },
          expectedDays: { type: 'array', items: { type: 'integer' } },
          teacherLegend: { type: 'array', items: { type: 'string' } },
          subjectLegend: { type: 'array', items: { type: 'string' } },
          matrixRows: { type: 'array', items: { type: 'string' } },
          warnings: { type: 'array', items: { type: 'string' } },
        },
        required: ['layoutType', 'classes', 'expectedDays', 'teacherLegend', 'subjectLegend', 'matrixRows', 'warnings'],
      };

      const fullPrompt = [
        `Dokumen Jadwal: ${fileName}`,
        titleHint ? `Judul dari Admin: ${titleHint}` : '',
        academicYearHint ? `Petunjuk Tahun Pelajaran: ${academicYearHint}` : '',
        semesterHint ? `Petunjuk Semester: ${semesterHint}` : '',
        'Ekstrak SELURUH jadwal sekolah dalam SATU respons JSON ultra-ringkas:',
        '- classes: semua kolom kelas urut kiri-ke-kanan',
        '- expectedDays: semua hari (1=Senin..6=Sabtu)',
        '- teacherLegend: format "KODE=NAMA LENGKAP"',
        '- subjectLegend: format "KODE=NAMA MAPEL"',
        '- matrixRows: WAJIB ekstrak SEMUA hari (Senin-Sabtu) format pipe: DAY|JAM|MULAI|SELESAI|SEL1|SEL2|...|SEL_N. Baris non-KBM/istirahat: DAY|-|MULAI|SELESAI|BREAK.',
      ]
        .filter(Boolean)
        .join('\n');

      const isTextSource = sourceBlocks.every((b) => b.type === 'text');
      const metaRes = await callAccurate(
        {
          system_instruction:
            'Anda adalah OCR matriks jadwal sekolah berkecepatan tinggi. Kembalikan format pipe-delimited ringkas sehingga SELURUH hari (Senin sampai Sabtu) terbaca lengkap dalam satu respons tanpa terpotong.',
          input: [...sourceBlocks, { type: 'text', text: fullPrompt }],
          response_format: { type: 'text', mime_type: 'application/json', schema: fullSchema },
        },
        isTextSource ? 50000 : 55000,
        isTextSource,
      );

      const meta = safeParseJsonObject(metaRes.output_text);
      if (!meta) {
        return jsonResponse(req, { error: 'AI gagal membaca struktur file jadwal.' }, 502);
      }

      const layoutType = String(meta.layoutType || 'matrix_coded');
      const classes = (Array.isArray(meta.classes) ? meta.classes : []).map((c) => String(c ?? '').trim()).filter(Boolean);
      const rawDays = Array.isArray(meta.expectedDays) ? meta.expectedDays : [1, 2, 3, 4, 5, 6];
      const targetDays = Array.from(
        new Set(rawDays.map((d) => Math.round(Number(d))).filter((d) => Number.isFinite(d) && d >= 1 && d <= 6)),
      ).sort((a, b) => a - b);
      const effectiveDays = targetDays.length > 0 ? targetDays : [1, 2, 3, 4, 5, 6];

      if (layoutType === 'list' || classes.length === 0) {
        const listSchema = {
          type: 'object',
          properties: {
            title: { type: 'string' },
            academicYear: { type: 'string' },
            semester: { type: 'string', enum: ['Ganjil', 'Genap'] },
            breakTimes: { type: 'string' },
            summary: { type: 'string' },
            warnings: { type: 'array', items: { type: 'string' } },
            slots: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  d: { type: 'integer' }, p: { type: 'string' }, st: { type: 'string' }, et: { type: 'string' },
                  s: { type: 'string' }, c: { type: 'string' }, t: { type: 'string' }, r: { type: 'string' }, jp: { type: 'integer' },
                },
                required: ['d', 'p', 's', 'c'],
              },
            },
          },
          required: ['summary', 'slots', 'warnings'],
        };
        const listRes = await callAccurate(
          {
            system_instruction: 'Ekstrak seluruh slot jadwal pelajaran (hari 1=Senin..6=Sabtu) dengan kunci ringkas (d, p, st, et, s, c, t, r, jp).',
            input: [...sourceBlocks, { type: 'text', text: 'Ekstrak semua slot jadwal untuk semua hari.' }],
            response_format: { type: 'text', mime_type: 'application/json', schema: listSchema },
          },
          40000,
        );
        const parsedList = safeParseJsonObject(listRes.output_text);
        if (!parsedList) {
          return jsonResponse(req, { error: 'Format hasil analisis jadwal belum lengkap.' }, 502);
        }
        const stamp = Date.now().toString(36);
        const slots = (Array.isArray(parsedList.slots) ? parsedList.slots : [])
          .slice(0, 600)
          .map((it, idx) => {
            const obj = it || {};
            const dayRaw = Number(obj.d ?? 1);
            const dayOfWeek = Number.isFinite(dayRaw) ? Math.min(6, Math.max(1, Math.round(dayRaw))) : 1;
            const subject = String(obj.s ?? '').trim().slice(0, 120);
            const className = String(obj.c ?? '').trim().slice(0, 80);
            if (!subject || !className) return null;
            const teacherName = String(obj.t ?? '').trim().slice(0, 120);
            const room = String(obj.r ?? '').trim().slice(0, 80);
            const startTime = normTime(obj.st, '07:30');
            return {
              id: `sl_ai_${stamp}_${idx}`,
              dayOfWeek,
              periodLabel: String(obj.p ?? `Jam ${idx + 1}`).trim().slice(0, 60) || 'Jam 1',
              startTime,
              endTime: normTime(obj.et, startTime),
              subject,
              className,
              ...(teacherName ? { teacherName } : {}),
              ...(room ? { room } : {}),
              jp: Number(obj.jp) >= 1 ? Math.min(12, Math.round(Number(obj.jp))) : 1,
            };
          })
          .filter(Boolean);
        const semester = String(parsedList.semester ?? semesterHint ?? 'Ganjil') === 'Genap' ? 'Genap' : 'Ganjil';
        const academicYear = String(parsedList.academicYear ?? academicYearHint ?? '').trim().slice(0, 20);
        return jsonResponse(req, {
          status: 'done',
          result: {
            title: String(parsedList.title ?? titleHint ?? '').trim().slice(0, 160) || `Jadwal Pelajaran ${academicYear} (${semester})`.trim(),
            academicYear,
            semester,
            breakTimes: String(parsedList.breakTimes ?? '').trim().slice(0, 240),
            summary: String(parsedList.summary ?? '').trim().slice(0, 900),
            warnings: (Array.isArray(parsedList.warnings) ? parsedList.warnings : []).map((w) => String(w ?? '').trim()).filter(Boolean).slice(0, 30),
            slots,
            detectedClasses: Array.from(new Set(slots.map((s) => s.className))).sort((a, b) => a.localeCompare(b, 'id', { numeric: true })),
            detectedTeachers: Array.from(new Set(slots.flatMap((s) => (s.teacherName || '').split(/\s*\/\s*/)).map((t) => t.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'id')),
          },
        });
      }

      const teacherMap = parseLegend(meta.teacherLegend, false);
      const subjectMap = parseLegend(meta.subjectLegend, true);
      const dayRowsMap = new Map();
      const rawLines = Array.isArray(meta.matrixRows) ? meta.matrixRows : [];
      for (const line of rawLines) {
        const pr = parsePipeRow(line);
        if (!pr) continue;
        if (!dayRowsMap.has(pr.dayNum)) dayRowsMap.set(pr.dayNum, []);
        dayRowsMap.get(pr.dayNum).push(pr);
      }

      const missingDays = effectiveDays.filter((d) => {
        const rows = dayRowsMap.get(d) || [];
        return rows.filter((r) => !r.isBreak && r.cells.some((c) => c.trim().length > 0)).length === 0;
      });
      const dayWarnings = [];
      if (missingDays.length > 0) {
        const daySchema = {
          type: 'object',
          properties: { rows: { type: 'array', items: { type: 'string' } }, warnings: { type: 'array', items: { type: 'string' } } },
          required: ['rows', 'warnings'],
        };
        await Promise.all(
          missingDays.map(async (dayNum) => {
            const dayName = DAY_NAMES[dayNum] || `HARI ${dayNum}`;
            try {
              const res = await callAccurate(
                {
                  system_instruction: 'Salin persis semua baris kode sel pada hari yang diminta dalam format pipe-delimited ringkas.',
                  input: [
                    ...sourceBlocks,
                    {
                      type: 'text',
                      text: `Ekstrak HANYA hari ${dayName} (${dayNum}). Kolom (${classes.length}): ${classes.join(' | ')}. Format: ${dayNum}|JAM|MULAI|SELESAI|SEL1|...|SEL_${classes.length}. Istirahat/non-KBM: ${dayNum}|-|MULAI|SELESAI|BREAK.`,
                    },
                  ],
                  response_format: { type: 'text', mime_type: 'application/json', schema: daySchema },
                },
                28000,
              );
              const pd = safeParseJsonObject(res.output_text);
              const parsedRows = (Array.isArray(pd?.rows) ? pd.rows : [])
                .map((ln) => parsePipeRow(ln, dayNum))
                .filter(Boolean)
                .map((r) => ({ ...r, dayNum }));
              if (parsedRows.length > 0) dayRowsMap.set(dayNum, parsedRows);
              else dayWarnings.push(`${dayName}: tidak ada baris terbaca.`);
            } catch (err) {
              dayWarnings.push(`${dayName}: gagal dilengkapi (${String(err?.message || '').slice(0, 70)}).`);
            }
          }),
        );
      }

      const unmapped = new Set();
      const rawSlots = [];
      const dayCounts = [];
      for (const dayNum of effectiveDays) {
        const rows = dayRowsMap.get(dayNum) || [];
        let seg = 0;
        let cnt = 0;
        for (let rIdx = 0; rIdx < rows.length; rIdx += 1) {
          const row = rows[rIdx];
          if (row.isBreak) {
            seg += 1;
            continue;
          }
          if (row.cells.length !== classes.length && row.cells.some((c) => c.trim().length > 0)) {
            dayWarnings.push(`${DAY_NAMES[dayNum]} (${row.periodLabel || row.startTime}): jumlah sel ${row.cells.length} != ${classes.length} kelas.`);
          }
          for (let cIdx = 0; cIdx < classes.length; cIdx += 1) {
            const rawCell = String(row.cells[cIdx] ?? '').replace(/\s+/g, ' ').trim();
            if (!rawCell || rawCell === '-' || rawCell === '—' || NON_TEACHING_RE.test(rawCell)) continue;
            const compact = rawCell.replace(/\s+/g, '');
            const cm = compact.match(/^(\d+(?:[/,]\d+)*)-([A-Za-z0-9]+)$/);
            let subject = rawCell.slice(0, 120);
            let teacherName = '';
            if (cm && (layoutType === 'matrix_coded' || teacherMap.size > 0 || subjectMap.size > 0)) {
              const tCodes = cm[1].split(/[/,]/).filter(Boolean);
              const sCode = cm[2].toUpperCase();
              subject = subjectMap.get(sCode) || sCode;
              if (!subjectMap.has(sCode)) unmapped.add(`Mapel:${sCode}`);
              teacherName = tCodes
                .map((tc) => {
                  const found = teacherMap.get(tc);
                  if (!found) {
                    unmapped.add(`Guru:${tc}`);
                    return `Guru #${tc}`;
                  }
                  return found;
                })
                .join(' / ');
            } else if (rawCell.includes('|')) {
              const partsCell = rawCell.split('|').map((x) => x.trim());
              subject = (partsCell[0] || rawCell).slice(0, 120);
              teacherName = (partsCell[1] || '').slice(0, 160);
            }
            rawSlots.push({
              dayOfWeek: dayNum,
              segmentId: seg,
              periodLabel: row.periodLabel || `${rIdx + 1}`,
              startTime: row.startTime || '07:30',
              endTime: row.endTime || row.startTime || '08:10',
              subject,
              className: classes[cIdx],
              teacherName,
              jp: 1,
            });
            cnt += 1;
          }
        }
        dayCounts.push(`${DAY_NAMES[dayNum]}: ${cnt} jam-kelas`);
      }

      const byClassDay = new Map();
      for (const s of rawSlots) {
        const key = `${s.dayOfWeek}__${s.className}`;
        if (!byClassDay.has(key)) byClassDay.set(key, []);
        byClassDay.get(key).push(s);
      }
      const fmtRange = (labels) => {
        const clean = labels.map((l) => l.replace(/^jam\s*/i, '').trim()).filter(Boolean);
        if (!clean.length) return 'Jam 1';
        if (clean.length === 1) return /^jam/i.test(labels[0]) ? labels[0] : `Jam ${clean[0]}`;
        return `Jam ${clean[0]}–${clean[clean.length - 1]}`;
      };
      const stamp = Date.now().toString(36);
      const mergedSlots = [];
      let mIdx = 0;
      for (const arr of byClassDay.values()) {
        let cur = null;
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
              mergedSlots.push({
                id: `sl_ai_${stamp}_${mIdx++}`,
                dayOfWeek: cur.dayOfWeek,
                periodLabel: fmtRange(cur.labels),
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
          mergedSlots.push({
            id: `sl_ai_${stamp}_${mIdx++}`,
            dayOfWeek: cur.dayOfWeek,
            periodLabel: fmtRange(cur.labels),
            startTime: cur.startTime,
            endTime: cur.endTime || cur.startTime,
            subject: cur.subject,
            className: cur.className,
            ...(cur.teacherName ? { teacherName: cur.teacherName } : {}),
            jp: Math.min(12, cur.jp),
          });
        }
      }
      mergedSlots.sort((a, b) =>
        a.dayOfWeek !== b.dayOfWeek
          ? a.dayOfWeek - b.dayOfWeek
          : a.startTime.localeCompare(b.startTime) || a.className.localeCompare(b.className, 'id', { numeric: true }),
      );
      const finalSlots = mergedSlots.slice(0, 600);
      const detectedClasses = Array.from(new Set(finalSlots.map((s) => s.className))).sort((a, b) =>
        a.localeCompare(b, 'id', { numeric: true }),
      );
      const detectedTeachers = Array.from(
        new Set(
          finalSlots
            .flatMap((s) => (s.teacherName || '').split(/\s*\/\s*/))
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      ).sort((a, b) => a.localeCompare(b, 'id'));

      if (unmapped.size > 0) {
        dayWarnings.push(`Kode belum ada di legenda: ${Array.from(unmapped).slice(0, 15).join(', ')}.`);
      }
      const semester = String(meta.semester ?? semesterHint ?? 'Ganjil') === 'Genap' ? 'Genap' : 'Ganjil';
      const academicYear = String(meta.academicYear ?? academicYearHint ?? '').trim().slice(0, 20);
      const result = {
        title:
          String(meta.title ?? titleHint ?? '').trim().slice(0, 160) ||
          `Jadwal Pelajaran ${academicYear} (${semester})`.trim(),
        academicYear,
        semester,
        breakTimes: String(meta.breakTimes ?? '').trim().slice(0, 240),
        summary: `Berhasil membaca ${effectiveDays.length} hari (${dayCounts.join(', ')}), ${detectedClasses.length} kelas, dan ${detectedTeachers.length} guru (${finalSlots.length} blok JP tergabung dari ${rawSlots.length} sesi).`.slice(0, 900),
        warnings: [
          ...(Array.isArray(meta.warnings) ? meta.warnings : []).map((w) => String(w ?? '').trim()).filter(Boolean),
          ...dayWarnings,
        ].slice(0, 30),
        slots: finalSlots,
        detectedClasses,
        detectedTeachers,
      };
      return jsonResponse(req, { status: 'done', result });
    }

    // 7. AI Calendar Analyzer (serverless synchronous handler for Netlify/Vercel)
    if (pathname === '/api/calendar/analyze/start' || pathname === '/api/calendar/analyze') {
      const fileName = String(body.fileName ?? '').trim().slice(0, 200);
      const mimeType = String(body.mimeType ?? '').trim().slice(0, 120);
      const base64Data =
        typeof body.base64Data === 'string' && body.base64Data.trim()
          ? body.base64Data.trim()
          : typeof body.fileBase64 === 'string'
            ? body.fileBase64.trim()
            : '';
      const extractedText =
        typeof body.extractedText === 'string' ? body.extractedText.trim().slice(0, 48000) : '';
      const academicYearHint = String(body.academicYearHint ?? '').trim().slice(0, 20);
      const semesterHint = String(body.semesterHint ?? '').trim().slice(0, 20);

      if (!fileName || (!base64Data && !extractedText)) {
        return jsonResponse(
          req,
          { error: 'Dokumen kalender tidak lengkap. Silakan pilih ulang file Kalender Pendidikan.' },
          400,
        );
      }

      const parts = fileName.toLowerCase().split('.');
      const ext = parts.length > 1 ? parts[parts.length - 1] : '';
      const allowed = new Set(['pdf', 'docx', 'xlsx', 'xls', 'csv', 'jpg', 'jpeg', 'png']);
      if (!allowed.has(ext)) {
        return jsonResponse(
          req,
          { error: `Format file ".${ext || '?'}" tidak didukung. Gunakan PDF, JPG, PNG, CSV, DOCX, XLSX, atau XLS.` },
          415,
        );
      }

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
      ];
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
                category: { type: 'string', enum: CALENDAR_DETAIL_CATEGORIES },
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

      const inputBlocks = [];
      let detectedPageCount = 0;

      if (extractedText) {
        detectedPageCount = 1;
        inputBlocks.push({
          type: 'text',
          text: `${basePrompt}\n\n=== ISI DOKUMEN KALENDER (${fileName}) ===\n${extractedText}`,
        });
      } else if (ext === 'pdf') {
        inputBlocks.push({ type: 'document', mime_type: 'application/pdf', data: base64Data });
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
      } else if (ext === 'csv') {
        const csvText = Buffer.from(base64Data, 'base64').toString('utf-8').trim().slice(0, 48000);
        if (!csvText) {
          return jsonResponse(req, { error: 'File CSV kosong atau tidak terbaca.' }, 422);
        }
        detectedPageCount = 1;
        inputBlocks.push({
          type: 'text',
          text: `${basePrompt}\n\n=== ISI CSV ===\n${csvText}`,
        });
      } else {
        return jsonResponse(
          req,
          {
            error:
              'Pada mode serverless (Netlify/Vercel), unggah kalender dalam format PDF, JPG, PNG, atau CSV — atau gunakan tombol "Impor Excel/CSV".',
          },
          422,
        );
      }

      const withTimeout = (promise, ms) => {
        let t;
        return Promise.race([
          promise,
          new Promise((_, reject) => {
            t = setTimeout(() => reject(new Error(`Timeout setelah ${Math.round(ms / 1000)} detik (calendar).`)), ms);
          }),
        ]).finally(() => clearTimeout(t));
      };

      let interaction = null;
      let lastErr = null;
      const attempts = [
        { model: 'gemini-helium', generation_config: { thinking_level: 'low' } },
        { model: 'gemini-3.5-flash-lite' },
      ];
      for (const attempt of attempts) {
        try {
          const res = await withTimeout(
            ai.interactions.create({
              ...attempt,
              system_instruction: systemInstruction,
              input: inputBlocks,
              store: false,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: CALENDAR_ANALYSIS_SCHEMA,
              },
            }),
            52000,
          );
          if (res && String(res.output_text || '').trim()) {
            interaction = res;
            break;
          }
          lastErr = new Error(`Model ${attempt.model} mengembalikan respons kosong.`);
        } catch (err) {
          lastErr = err;
          const raw = String(err?.message || '');
          const status = Number(err?.status || 0);
          if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(raw)) {
            throw err;
          }
          console.warn(`Calendar AI attempt failed (${attempt.model}):`, raw.slice(0, 180));
        }
      }

      if (!interaction) {
        throw lastErr || new Error('AI tidak mengembalikan hasil analisis kalender.');
      }

      const rawJson = String(interaction.output_text || '').trim();
      let parsed;
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        return jsonResponse(
          req,
          { error: 'Respons AI tidak dalam format struktur yang valid. Silakan coba analisis ulang.' },
          502,
        );
      }

      const isValidYmd = (val) => {
        const s = String(val ?? '').trim();
        return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
      };

      const rawEvents = Array.isArray(parsed.events) ? parsed.events : [];
      const validCatSet = new Set(CALENDAR_DETAIL_CATEGORIES);
      const nowStamp = Date.now().toString(36);
      const events = rawEvents.slice(0, 150).map((item, idx) => {
        const e = item || {};
        const startDate = isValidYmd(e.startDate);
        const endDate = isValidYmd(e.endDate) || startDate;
        const catRaw = String(e.category ?? 'kegiatan_lainnya');
        const category = validCatSet.has(catRaw) ? catRaw : 'kegiatan_lainnya';
        const impactRaw = String(e.impactLevel ?? 'none');
        const impactLevel = impactRaw === 'full' || impactRaw === 'partial' ? impactRaw : 'none';
        const verifRaw = String(e.verificationStatus ?? 'needs_verification');
        const verificationStatus = !startDate
          ? 'needs_verification'
          : verifRaw === 'ok' || verifRaw === 'conflict' || verifRaw === 'needs_verification'
            ? verifRaw
            : 'needs_verification';
        const confNum = Number(e.confidence);
        const confidence = Number.isFinite(confNum) ? Math.max(0, Math.min(1, confNum)) : 0.5;
        const pageNum = Number(e.sourcePage);
        const semRaw = String(e.semester ?? 'Tahunan');
        const semester = semRaw === 'Ganjil' || semRaw === 'Genap' ? semRaw : 'Tahunan';
        return {
          id: `ev_ai_${nowStamp}_${idx}`,
          name: String(e.name ?? `Kegiatan ${idx + 1}`).trim().slice(0, 140) || `Kegiatan ${idx + 1}`,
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
          const s = item || {};
          return {
            semester: s.semester === 'Genap' ? 'Genap' : 'Ganjil',
            startDate: isValidYmd(s.startDate),
            endDate: isValidYmd(s.endDate),
          };
        })
        .filter((s) => s.startDate || s.endDate);

      const rawConflicts = Array.isArray(parsed.conflicts) ? parsed.conflicts : [];
      const conflicts = rawConflicts
        .slice(0, 30)
        .map((c, idx) => {
          const obj = c || {};
          return {
            id: `cnf_${nowStamp}_${idx}`,
            message: String(obj.message ?? '').trim().slice(0, 300),
            eventIds: [],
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

      const result = {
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
      };
      return jsonResponse(req, { status: 'done', result });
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
