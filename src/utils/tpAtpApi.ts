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

function friendlyHttpError(status: number, fallback: string): string {
  if (status === 405) {
    return 'Server tidak mendukung permintaan POST pada endpoint AI (HTTP 405). Jika aplikasi diakses dari hosting statis (misalnya GitHub Pages), gunakan server EduLog Pro yang aktif atau lanjutkan secara manual.';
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
  try {
    const startRes = await fetch(startUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
    if (!startRes.ok) {
      let msg = '';
      try {
        const j = (await startRes.json()) as { error?: string };
        msg = j?.error || '';
      } catch {
        // non-JSON response
      }
      return { ok: false, error: friendlyHttpError(startRes.status, msg) };
    }
    const { jobId } = (await startRes.json()) as { jobId?: string };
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
      const pollRes = await fetch(`/api/tp-atp/job/${encodeURIComponent(jobId)}`, { signal });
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
