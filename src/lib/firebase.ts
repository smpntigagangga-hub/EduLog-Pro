import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  onAuthStateChanged,
  setPersistence,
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

const DRIVE_OAUTH_APP_NAME = 'edulog-drive-oauth';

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

function getIsolatedDriveAuth() {
  const existing = getApps().find((item) => item.name === DRIVE_OAUTH_APP_NAME);
  const driveApp = existing || initializeApp(firebaseConfig, DRIVE_OAUTH_APP_NAME);
  return getAuth(driveApp);
}

export function revokeInMemoryDriveAccessToken(): void {
  const tok = cachedDriveAccessToken;
  clearInMemoryDriveAccessToken();
  if (tok && typeof fetch === 'function') {
    void fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tok)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    }).catch(() => {
      // non-fatal revoke failure
    });
  }
}

/**
 * Connects ONE official school Google Drive account via an isolated secondary Firebase App
 * instance (`edulog-drive-oauth`) with `inMemoryPersistence`.
 * Routing the OAuth popup through Firebase Auth's allowlisted `authDomain` prevents
 * `Error 400: origin_mismatch` on dynamic preview URLs, while signing out the secondary
 * auth instance immediately ensures the primary `auth.currentUser` NEVER switches.
 * The access token is kept strictly in memory (never written to localStorage, sessionStorage,
 * IndexedDB, or Firestore).
 */
export async function connectGoogleDriveWithPopup(): Promise<{
  accessToken: string;
  email: string;
  connectedAt: string;
}> {
  const driveAuth = getIsolatedDriveAuth();
  await setPersistence(driveAuth, inMemoryPersistence);

  const driveProvider = new GoogleAuthProvider();
  for (const scope of GOOGLE_DRIVE_SCOPES) {
    driveProvider.addScope(scope);
  }
  driveProvider.setCustomParameters({
    prompt: 'select_account consent',
  });

  let accessToken = '';
  let email = '';

  try {
    const result = await signInWithPopup(driveAuth, driveProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    accessToken = String(credential?.accessToken || '').trim();
    email = String(result.user?.email || '').trim();
  } catch (err) {
    const code = String((err as { code?: string })?.code || '');
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Jendela pemilihan akun Google Drive ditutup sebelum selesai.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error(
        'Pop-up Google Drive diblokir browser. Izinkan pop-up untuk situs ini lalu coba lagi.',
      );
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        'Domain ini belum terdaftar di Firebase Authorized Domains. Tambahkan domain aplikasi di Firebase Console → Authentication → Settings.',
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Otorisasi Google Drive gagal: ${msg}`);
  } finally {
    // Always discard the secondary session immediately so primary auth.currentUser stays untouched
    try {
      await signOut(driveAuth);
    } catch {
      // ignore signOut cleanup error on in-memory secondary auth
    }
  }

  if (!accessToken) {
    throw new Error(
      'Token akses Google Drive tidak diterima. Pastikan Anda mencentang izin Google Drive saat memilih akun sekolah lalu coba lagi.',
    );
  }

  // Prefer canonical Drive account email from /drive/v3/about if available
  try {
    const aboutRes = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)',
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (aboutRes.ok) {
      const aboutData = (await aboutRes.json()) as {
        user?: { emailAddress?: string; displayName?: string };
      };
      const resolvedEmail = String(aboutData.user?.emailAddress || '').trim();
      if (resolvedEmail) email = resolvedEmail;
    }
  } catch {
    // non-fatal; keep email from Firebase result
  }

  const expiresSec = 3300; // ~55 minutes safety margin for Google OAuth access tokens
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
  onCompactFallback?: (reason: 'drive_only' | 'local_only') => void;
  onIndexSaveFailed?: (reason: 'drive_only' | 'local_only', message: string) => void;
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

/**
 * Returns an Authorization Bearer header containing the signed-in user's Firebase ID token.
 * Returns an empty object when no Firebase session is active (e.g. Demo mode).
 */
export async function getAuthBearerHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  try {
    const token = await user.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}
