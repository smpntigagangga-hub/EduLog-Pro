import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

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

function createAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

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
