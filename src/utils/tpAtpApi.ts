import { getAuthBearerHeaders } from '../lib/firebase';

export interface TpAtpJobPollResult<T> {
  ok: true;
  data: T;
  elapsedMs: number;
}

export interface TpAtpJobPollError {
  ok: false;
  error: string;
}

export type TpAtpApiResponse<T> = TpAtpJobPollResult<T> | TpAtpJobPollError;

function resolveApiUrl(path: string): string {
  const rawBase =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL)
      : '';
  const base = rawBase.trim().replace(/\/+$/, '');
  return base ? `${base}${path}` : path;
}

function getCurrentHost(): string {
  try {
    return typeof window !== 'undefined' ? window.location.hostname : '';
  } catch {
    return '';
  }
}

export function isStaticHostWithoutBackend(): boolean {
  const configuredBase =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).trim()
      : '';
  if (configuredBase) return false;
  return getCurrentHost().endsWith('.github.io');
}

function friendlyHttpError(status: number, fallback: string): string {
  const configuredBase =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).trim()
      : '';
  if (status === 405) {
    const host = getCurrentHost();
    const hostLabel = host ? ` (${host})` : '';
    if (configuredBase) {
      return `Alamat backend AI (${configuredBase}) menolak permintaan POST (HTTP 405). Pastikan VITE_API_BASE_URL mengarah ke URL server Node.js EduLog Pro (server.ts) yang aktif, bukan ke hosting statis.`;
    }
    if (host.endsWith('.github.io')) {
      return `Hosting statis GitHub Pages${hostLabel} tidak menjalankan server backend Node.js untuk permintaan POST AI (HTTP 405). Buka EduLog Pro melalui URL server AI Studio/Node.js yang aktif, atau atur variabel VITE_API_BASE_URL di GitHub Actions agar mengarah ke server backend EduLog Pro yang aktif.`;
    }
    if (host.includes('ais-pre-')) {
      return `Endpoint AI belum aktif pada tautan Shared App ini${hostLabel} (HTTP 405). Klik tombol Publish ulang di AI Studio agar server backend terbaru berjalan, atau buka melalui pratinjau editor AI Studio. Seluruh fitur manual tetap berfungsi penuh.`;
    }
    return `Server${hostLabel} tidak mendukung permintaan POST pada endpoint AI (HTTP 405). Pastikan EduLog Pro dijalankan melalui server Node.js (server.ts), bukan hosting statis. Anda tetap dapat memetakan TP dan menyusun ATP secara manual.`;
  }
  if (status === 504 || status === 524 || status === 408) {
    return fallback || 'Proses AI terlalu lama dan melewati batas waktu server (HTTP 504). Coba kurangi jumlah TP/teks atau klik Generate Ulang — draf Anda tetap aman.';
  }
  if (status === 502 || status === 500) {
    return fallback || `Server AI mengalami gangguan sementara (HTTP ${status}). Draf Anda tetap aman — silakan coba klik Generate Ulang beberapa saat lagi.`;
  }
  if (status === 401) {
    return fallback || 'Sesi login Google diperlukan atau telah berakhir untuk menggunakan fitur AI. Silakan masuk ulang terlebih dahulu.';
  }
  if (status === 403) {
    return fallback || 'Anda tidak memiliki akses ke sesi pemrosesan AI ini.';
  }
  if (status === 429) {
    return fallback || 'Terlalu banyak permintaan AI dalam waktu singkat. Tunggu sebentar lalu coba kembali.';
  }
  if (status === 503) {
    return fallback || 'Layanan AI belum dikonfigurasi pada server ini. Anda tetap dapat memetakan TP dan menyusun ATP secara manual.';
  }
  return fallback || `Layanan AI mengembalikan status HTTP ${status}. Anda dapat mencoba ulang atau melanjutkan secara manual.`;
}

export async function runTpAtpAsyncJob<T>(
  startUrl: string,
  payload: Record<string, unknown>,
  onTick?: (elapsedSec: number) => void,
  signal?: AbortSignal,
): Promise<TpAtpApiResponse<T>> {
  const startedAt = Date.now();
  const isCrossOrigin =
    typeof import.meta !== 'undefined' && Boolean(import.meta.env?.VITE_API_BASE_URL?.trim());
  const credentials: RequestCredentials = isCrossOrigin ? 'omit' : 'same-origin';

  try {
    const authHeaders = await getAuthBearerHeaders();
    const startRes = await fetch(resolveApiUrl(startUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      credentials,
      body: JSON.stringify(payload),
      signal,
    });
    if (!startRes.ok) {
      let msg = '';
      try {
        const j = (await startRes.json()) as { error?: string };
        msg = j?.error || '';
      } catch {
        // non-JSON response (e.g. Vercel 504 HTML timeout page)
      }
      return { ok: false, error: friendlyHttpError(startRes.status, msg) };
    }
    const startCt = startRes.headers.get('content-type') || '';
    if (!startCt.includes('application/json')) {
      return { ok: false, error: friendlyHttpError(startRes.status >= 400 ? startRes.status : 405, '') };
    }
    const startData = (await startRes.json()) as {
      jobId?: string;
      status?: 'processing' | 'done' | 'error';
      result?: T;
      error?: string;
    };
    if (startData.status === 'done' && startData.result) {
      return {
        ok: true,
        data: startData.result,
        elapsedMs: Date.now() - startedAt,
      };
    }
    if (startData.status === 'error') {
      return {
        ok: false,
        error: startData.error || 'Proses AI gagal. Silakan coba lagi atau lanjutkan secara manual.',
      };
    }
    const { jobId } = startData;
    if (!jobId) {
      return { ok: false, error: 'Server tidak mengembalikan ID sesi analisis AI.' };
    }

    const maxWaitMs = 150_000;
    while (Date.now() - startedAt < maxWaitMs) {
      if (signal?.aborted) {
        return { ok: false, error: 'Proses AI dibatalkan oleh pengguna.' };
      }
      onTick?.(Math.floor((Date.now() - startedAt) / 1000));
      await new Promise((r) => setTimeout(r, 1800));
      if (signal?.aborted) {
        return { ok: false, error: 'Proses AI dibatalkan oleh pengguna.' };
      }
      const pollAuthHeaders = await getAuthBearerHeaders();
      const pollRes = await fetch(resolveApiUrl(`/api/tp-atp/job/${encodeURIComponent(jobId)}`), {
        headers: pollAuthHeaders,
        credentials,
        signal,
      });
      if (!pollRes.ok) {
        let msg = '';
        try {
          const j = (await pollRes.json()) as { error?: string };
          msg = j?.error || '';
        } catch {
          // ignore
        }
        return { ok: false, error: friendlyHttpError(pollRes.status, msg) };
      }
      const pollCt = pollRes.headers.get('content-type') || '';
      if (!pollCt.includes('application/json')) {
        return { ok: false, error: friendlyHttpError(pollRes.status >= 400 ? pollRes.status : 405, '') };
      }
      const pollData = (await pollRes.json()) as {
        status?: 'processing' | 'done' | 'error';
        elapsedMs?: number;
        result?: T;
        error?: string;
      };
      if (pollData.status === 'done' && pollData.result) {
        return {
          ok: true,
          data: pollData.result,
          elapsedMs: pollData.elapsedMs || Date.now() - startedAt,
        };
      }
      if (pollData.status === 'error') {
        return {
          ok: false,
          error: pollData.error || 'Proses AI gagal. Silakan coba lagi atau lanjutkan secara manual.',
        };
      }
    }
    return {
      ok: false,
      error: 'Proses AI melewati batas waktu tunggu. Silakan coba dengan lebih sedikit TP atau lanjutkan secara manual.',
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'Proses AI dibatalkan.' };
    }
    return {
      ok: false,
      error: 'Tidak dapat menghubungi layanan AI. Periksa koneksi internet Anda atau lanjutkan secara manual.',
    };
  }
}
