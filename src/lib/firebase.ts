import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

// Least-privilege Google Workspace OAuth scope for school backup folders/files created by EduLog Pro
export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
] as const;

// Strictly in-memory Drive access token cache (NEVER persisted to localStorage, sessionStorage, or IndexedDB)
let cachedDriveAccessToken: string | null = null;
let cachedDriveAccountEmail: string | null = null;
let cachedDriveTokenExpiryMs: number | null = null;
let cachedDriveConnectedAt: string | null = null;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    clearInMemoryDriveAccessToken();
  }
});

export interface DriveTokenInfo {
  connected: boolean;
  email: string | null;
  expiresAtMs: number | null;
  connectedAt: string | null;
}

export function getInMemoryDriveAccessToken(): string | null {
  if (!cachedDriveAccessToken) return null;
  if (cachedDriveTokenExpiryMs && Date.now() >= cachedDriveTokenExpiryMs - 30_000) {
    return null;
  }
  return cachedDriveAccessToken;
}

export function getDriveTokenInfo(): DriveTokenInfo {
  const active = getInMemoryDriveAccessToken();
  return {
    connected: Boolean(active),
    email: active ? cachedDriveAccountEmail : null,
    expiresAtMs: active ? cachedDriveTokenExpiryMs : null,
    connectedAt: active ? cachedDriveConnectedAt : null,
  };
}

export function clearInMemoryDriveAccessToken(): void {
  cachedDriveAccessToken = null;
  cachedDriveAccountEmail = null;
  cachedDriveTokenExpiryMs = null;
  cachedDriveConnectedAt = null;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleGisGlobal {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        prompt?: string;
        callback: (response: GisTokenResponse) => void;
        error_callback?: (error: { type?: string; message?: string }) => void;
      }) => GisTokenClient;
      revoke?: (token: string, done?: () => void) => void;
    };
  };
}

let gisScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityServicesScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Identity Services hanya tersedia di browser.'));
  }
  const g = (window as unknown as { google?: GoogleGisGlobal }).google;
  if (g?.accounts?.oauth2?.initTokenClient) {
    return Promise.resolve();
  }
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisScriptPromise = null;
          reject(new Error('Gagal memuat skrip otorisasi Google Drive. Periksa koneksi atau pemblokir iklan.'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('Gagal memuat skrip otorisasi Google Drive. Periksa koneksi atau pemblokir iklan.'));
    };
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

export function revokeInMemoryDriveAccessToken(): void {
  const tok = cachedDriveAccessToken;
  clearInMemoryDriveAccessToken();
  if (tok && typeof window !== 'undefined') {
    const g = (window as unknown as { google?: GoogleGisGlobal }).google;
    try {
      g?.accounts?.oauth2?.revoke?.(tok);
    } catch {
      // non-fatal revoke failure
    }
  }
}

/**
 * Connects ONE official school Google Drive account using standalone Google Identity Services
 * (OAuth2 token popup) — completely isolated from Firebase Authentication so the currently
 * logged-in Admin/teacher account NEVER switches.
 * The access token is kept strictly in memory (never written to localStorage, sessionStorage,
 * IndexedDB, or Firestore).
 */
export async function connectGoogleDriveWithPopup(): Promise<{
  accessToken: string;
  email: string;
  connectedAt: string;
}> {
  const clientId = String(
    (firebaseConfig as { oAuthClientId?: string }).oAuthClientId || '',
  ).trim();
  if (!clientId) {
    throw new Error(
      'Konfigurasi oAuthClientId Google Drive belum tersedia di firebase-applet-config.json.',
    );
  }

  await loadGoogleIdentityServicesScript();

  const oauth2 = (window as unknown as { google?: GoogleGisGlobal }).google?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) {
    throw new Error(
      'Layanan Google Identity Services tidak siap. Muat ulang halaman atau nonaktifkan pemblokir pop-up lalu coba lagi.',
    );
  }

  const tokenResp = await new Promise<GisTokenResponse>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_DRIVE_SCOPES.join(' '),
      prompt: 'select_account consent',
      callback: (response) => {
        if (response.error) {
          reject(
            new Error(
              response.error_description ||
                `Otorisasi Google Drive dibatalkan atau gagal (${response.error}).`,
            ),
          );
          return;
        }
        resolve(response);
      },
      error_callback: (err) => {
        reject(
          new Error(
            err?.type === 'popup_closed'
              ? 'Jendela pemilihan akun Google Drive ditutup sebelum selesai.'
              : err?.type === 'popup_failed_to_open'
                ? 'Pop-up Google Drive diblokir browser. Izinkan pop-up untuk situs ini lalu coba lagi.'
                : err?.message || 'Gagal membuka jendela izin Google Drive.',
          ),
        );
      },
    });
    client.requestAccessToken({ prompt: 'select_account consent' });
  });

  const accessToken = tokenResp.access_token;
  if (!accessToken) {
    throw new Error(
      'Token akses Google Drive tidak diterima. Pastikan pop-up diizinkan dan coba lagi.',
    );
  }

  // Resolve the connected Drive account email without touching Firebase Auth
  let email = '';
  try {
    const aboutRes = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)',
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (aboutRes.ok) {
      const aboutData = (await aboutRes.json()) as {
        user?: { emailAddress?: string; displayName?: string };
      };
      email = String(aboutData.user?.emailAddress || '').trim();
    }
  } catch {
    // non-fatal; Drive email will stay empty if /about is blocked
  }

  const expiresSec = Math.max(60, Number(tokenResp.expires_in) || 3300);
  const connectedAt = new Date().toISOString();
  cachedDriveAccessToken = accessToken;
  cachedDriveAccountEmail = email;
  cachedDriveTokenExpiryMs = Date.now() + expiresSec * 1000;
  cachedDriveConnectedAt = connectedAt;

  return { accessToken, email, connectedAt };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  code?: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function extractFirestoreErrorCode(error: unknown): string {
  if (error && typeof error === 'object') {
    const directCode = (error as { code?: unknown }).code;
    if (typeof directCode === 'string' && directCode.trim()) {
      return directCode.trim().toLowerCase();
    }
  }
  const raw = error instanceof Error ? error.message : String(error ?? '');
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.code === 'string' && parsed.code.trim()) {
      return parsed.code.trim().toLowerCase();
    }
    if (parsed && typeof parsed.error === 'string') {
      const msg = parsed.error;
      if (/permission-denied|Missing or insufficient permissions/i.test(msg)) return 'permission-denied';
      if (/unauthenticated|requires authentication/i.test(msg)) return 'unauthenticated';
      if (/resource-exhausted|Quota exceeded/i.test(msg)) return 'resource-exhausted';
      if (/invalid-argument|exceeds the maximum|too large/i.test(msg)) return 'invalid-argument';
      if (/failed-precondition/i.test(msg)) return 'failed-precondition';
      if (/deadline-exceeded|timeout/i.test(msg)) return 'deadline-exceeded';
      if (/offline|unavailable|network|Failed to fetch|ERR_INTERNET/i.test(msg)) return 'unavailable';
    }
  } catch {
    // plain error string
  }
  if (/permission-denied|Missing or insufficient permissions/i.test(raw)) return 'permission-denied';
  if (/unauthenticated|requires authentication/i.test(raw)) return 'unauthenticated';
  if (/resource-exhausted|Quota exceeded/i.test(raw)) return 'resource-exhausted';
  if (/invalid-argument|exceeds the maximum|too large/i.test(raw)) return 'invalid-argument';
  if (/failed-precondition/i.test(raw)) return 'failed-precondition';
  if (/deadline-exceeded|timeout/i.test(raw)) return 'deadline-exceeded';
  if (/offline|unavailable|network|Failed to fetch|ERR_INTERNET/i.test(raw)) return 'unavailable';
  return 'unknown';
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const code = extractFirestoreErrorCode(error);
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    code,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface SaveOptions {
  silent?: boolean;
  skipRevision?: boolean;
  onError?: (message: string, code: string) => void;
}

export function formatSaveErrorMessage(error: unknown, fallback: string): string {
  const code = extractFirestoreErrorCode(error);
  let emailVerified: boolean | null | undefined;
  let userId: string | null | undefined;
  let raw = error instanceof Error ? error.message : String(error ?? '');
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      raw = parsed.error;
    }
    emailVerified = parsed?.authInfo?.emailVerified;
    userId = parsed?.authInfo?.userId;
  } catch {
    // plain error message
  }

  if (code === 'unauthenticated' || /unauthenticated|requires authentication/i.test(raw)) {
    return 'Sesi login Anda tidak aktif atau sudah berakhir. Draf tetap disimpan di perangkat; silakan login ulang lalu tekan Coba Simpan Lagi.';
  }
  if (code === 'permission-denied' || /permission-denied|Missing or insufficient permissions/i.test(raw)) {
    if (!userId && !auth.currentUser) {
      return 'Sesi login belum siap sehingga database menolak penyimpanan. Draf aman di perangkat; silakan tunggu sebentar atau login ulang lalu tekan Coba Simpan Lagi.';
    }
    if (emailVerified === false || auth.currentUser?.emailVerified === false) {
      return 'Email akun Anda belum terverifikasi sehingga aturan keamanan database menolak penyimpanan. Verifikasi email akun atau login dengan akun Google terverifikasi.';
    }
    return 'Aturan keamanan database menolak perubahan ini (cek kepemilikan dokumen, kelengkapan kolom wajib, atau batas panjang data). Draf lokal tetap aman — coba simpan ulang atau periksa detail dokumen.';
  }
  if (code === 'resource-exhausted' || /resource-exhausted|Quota exceeded/i.test(raw)) {
    return 'Kuota penyimpanan database harian sementara penuh. Draf Anda tetap disimpan di perangkat; silakan coba kembali nanti.';
  }
  if (code === 'invalid-argument' || /invalid-argument|exceeds the maximum|too large|nested arrays|unsupported field value/i.test(raw)) {
    if (/nested arrays/i.test(raw)) {
      return 'Ada struktur tabel bersarang (nested array) yang tidak didukung database. Draf lokal tetap aman — coba tekan Simpan Dokumen lagi setelah pembaruan.';
    }
    if (/unsupported field value|invalid data/i.test(raw)) {
      return 'Ada format nilai data yang tidak didukung database. Draf lokal tetap aman — coba simpan ulang atau periksa kolom yang baru diubah.';
    }
    return 'Format atau ukuran data melewati batas penyimpanan database. Draf lokal tetap aman — ringkas teks yang terlalu panjang lalu coba simpan lagi.';
  }
  if (code === 'failed-precondition' || code === 'deadline-exceeded') {
    return 'Database sedang sibuk atau prasyarat penyimpanan belum terpenuhi. Draf aman di perangkat — silakan tekan Coba Simpan Lagi.';
  }
  if (code === 'unavailable' || /offline|unavailable|network|Failed to fetch|ERR_INTERNET/i.test(raw)) {
    return 'Koneksi internet atau layanan database sedang tidak tersedia. Draf Anda disimpan sementara di perangkat — tekan Coba Simpan Lagi saat terhubung.';
  }
  return fallback;
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const logOutFirebase = async () => {
  clearInMemoryDriveAccessToken();
  await signOut(auth);
};
