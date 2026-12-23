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

export async function connectGoogleDriveWithPopup(): Promise<{
  accessToken: string;
  email: string;
  connectedAt: string;
}> {
  const driveProvider = new GoogleAuthProvider();
  for (const scope of GOOGLE_DRIVE_SCOPES) {
    driveProvider.addScope(scope);
  }
  driveProvider.setCustomParameters({ prompt: 'select_account consent' });

  const result = await signInWithPopup(auth, driveProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;
  if (!accessToken) {
    throw new Error('Token akses Google Drive tidak diterima. Pastikan pop-up diizinkan dan coba lagi.');
  }

  const email = result.user.email || '';
  const connectedAt = new Date().toISOString();
  cachedDriveAccessToken = accessToken;
  cachedDriveAccountEmail = email;
  // Standard Google OAuth access tokens expire after ~3600s
  cachedDriveTokenExpiryMs = Date.now() + 55 * 60 * 1000;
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
