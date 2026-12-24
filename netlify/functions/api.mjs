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

      const interaction = await ai.interactions.create({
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
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MATRIX_TP_FILTER_SCHEMA,
        },
      });

      const parsed = JSON.parse((interaction.output_text || '').trim());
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
      const interaction = await ai.interactions.create({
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
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ELEMENT_TP_GENERATE_SCHEMA,
        },
      });

      const parsed = JSON.parse((interaction.output_text || '').trim());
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

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: `Analisis dan tempatkan setiap Sisa TP ke baris elemen yang paling mendekati:\n${JSON.stringify({
          mataPelajaran: subject,
          fase: phase || undefined,
          kelas: className || undefined,
          daftarBarisElemen: rows,
          sisaTp: leftoverTps,
        })}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: LEFTOVER_TP_ASSIGN_SCHEMA,
        },
      });

      const parsed = JSON.parse((interaction.output_text || '').trim());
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
      const totalMinutes = Math.max(20, Math.min(2000, Math.round(Number(ctx.totalMinutes) || 80)));

      const systemMap = {
        design:
          'Susun Desain Pembelajaran Kurikulum Merdeka/Pembelajaran Mendalam (JSON). Nilai kecocokan selectedModel terhadap KKO TP, rekomendasikan 2-4 Dimensi Profil Lulusan paling relevan, pemanfaatan digital opsional, diferensiasi, pertanyaan pemantik, pengetahuan awal.',
        experience: `Susun Pengalaman Belajar operasional 3 fase: memahami, mengaplikasi (WAJIB persis mengikuti urutan modelSyntax model "${selectedModel}"), merefleksi. Total durationMinutes semua langkah HARUS ${totalMinutes} menit. Sertakan Mindful/Meaningful/Joyful.`,
        assessment:
          'Analisis elemen TP dulu (tpAnalyses), lalu susun diagnostic (2-3 pertanyaan lisan + tujuan + aspek + interpretasi), formative (tabel observasi), summative (selaras kompetensi TP, jangan default presentasi jika TP bukan lisan).',
        lkpd:
          'Susun LKPD lengkap 11 komponen (title, subtitle, objective, studentInstructions, toolsAndMaterials, stimulusText, activitySteps, tasks, workspaceTable, expectedProduct, studentReflection).',
        rubric:
          'Susun Rubrik skala 1-4 spesifik & teramati. Total weightPercent lkpdCriteria = 100. includePresentationRubric true hanya jika TP menuntut keterampilan lisan/presentasi. Cantumkan rumus (Skor perolehan / Skor maksimal) × 100.',
        alignment:
          'Audit keselarasan TP -> Model -> Waktu -> Langkah -> LKPD -> Asesmen -> Rubrik secara jujur (Sesuai | Perlu perbaikan | Belum terukur). Jangan mengklaim Sesuai jika ada komponen kosong/belum terukur.',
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
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: `Anda pakar Kurikulum Merdeka & Pembelajaran Mendalam EduLog Pro. Jawab JSON murni sesuai struktur modul "${moduleKey}".\n${systemMap[moduleKey]}\nATURAN ORISINALITAS REAL-TIME (ID: ${variationId}, waktu: ${variationTimestamp}): Tulis isi secara orisinal dengan gaya ${chosenStyle} — jangan mengulang kalimat template.`,
        input: JSON.stringify({ ...ctx, tps, totalMinutes, variationSeed: variationId, generatedAt: variationTimestamp }),
        store: false,
        response_format: { type: 'text', mime_type: 'application/json' },
      });

      const parsed = JSON.parse((interaction.output_text || '').trim());
      if (moduleKey === 'rubric') {
        const tpText = tps.map((t) => `${t.description || ''} ${t.indicators || ''}`).join(' ').toLowerCase();
        const needsPres = /(berbicara|mempresentasi|menyajikan secara lisan|berargumen|pidato|wawancara|ceramah|debat|diskusi lisan|unjuk kerja lisan)/.test(tpText);
        if (!needsPres) {
          parsed.includePresentationRubric = false;
          parsed.presentationCriteria = [];
          parsed.presentationRationale =
            'Rubrik presentasi tidak diaktifkan karena TP yang dipilih tidak secara eksplisit menuntut keterampilan berbicara/presentasi lisan.';
        }
      }
      if (moduleKey === 'lkpd' && parsed?.workspaceTable && Array.isArray(parsed.workspaceTable.rows)) {
        parsed.workspaceTable.rows = parsed.workspaceTable.rows.map((row) =>
          Array.isArray(row)
            ? { cells: row.map((cell) => String(cell ?? '')) }
            : row && typeof row === 'object' && Array.isArray(row.cells)
              ? { cells: row.cells.map((cell) => String(cell ?? '')) }
              : { cells: [] },
        );
      }
      if (moduleKey === 'alignment') {
        parsed.checkedAt = new Date().toISOString();
        parsed.engine = 'ai';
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
      const interaction = await ai.interactions.create({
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
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MATRIX_ATP_SCHEMA,
        },
      });

      const parsed = JSON.parse((interaction.output_text || '').trim());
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
      const interaction = await ai.interactions.create({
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
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: TP_ANALYZE_SCHEMA,
        },
      });

      const parsed = JSON.parse((interaction.output_text || '').trim());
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
      const interaction = await ai.interactions.create({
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
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ATP_GENERATE_SCHEMA,
        },
      });

      const parsed = JSON.parse((interaction.output_text || '').trim());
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
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'Anda adalah asisten administrasi Kurikulum Merdeka Indonesia untuk guru. Berikan respons ringkas, terstruktur, segar, dan praktis dalam Bahasa Indonesia.',
        input: `Tugas: ${TASK_PROMPTS[task]}\nMata Pelajaran: ${String(body.subject ?? 'Umum').slice(0, 100)}\nKonteks:\n${String(body.context ?? '').slice(0, 3500)}`,
        store: false,
      });
      const text = (interaction.output_text || '').trim();
      if (!text) return jsonResponse(req, { error: 'Asisten tidak mengembalikan teks.' }, 502);
      return jsonResponse(req, { text });
    }

    return jsonResponse(req, { error: 'Endpoint AI tidak ditemukan di Netlify Functions.' }, 404);
  } catch (err) {
    console.error('Netlify AI function error:', err);
    return jsonResponse(
      req,
      { error: 'Terjadi gangguan saat menghubungi layanan Gemini AI. Coba beberapa saat lagi.' },
      500,
    );
  }
};

export const config = {
  path: '/api/*',
};
