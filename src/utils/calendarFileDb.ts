import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../lib/firebase';

const DB_NAME = 'edulog_pro_calendar_files';
const DB_VERSION = 1;
const STORE_NAME = 'files';

export const ALLOWED_CALENDAR_EXTENSIONS = [
  'pdf',
  'docx',
  'xlsx',
  'xls',
  'csv',
  'jpg',
  'jpeg',
  'png',
] as const;

export const ALLOWED_SCHEDULE_EXTENSIONS = [
  ...ALLOWED_CALENDAR_EXTENSIONS,
  'xml',
] as const;

export const MAX_CALENDAR_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface StoredLocalCalendarFile {
  id: string;
  name: string;
  type: string;
  size: number;
  blob: Blob;
  savedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Browser ini tidak mendukung IndexedDB untuk penyimpanan file offline.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka database lokal IndexedDB.'));
  });
}

export async function saveFileToIndexedDb(id: string, file: File): Promise<StoredLocalCalendarFile> {
  const db = await openDb();
  const record: StoredLocalCalendarFile = {
    id,
    name: file.name,
    type: file.type || 'application/octet-stream',
    size: file.size,
    blob: file,
    savedAt: new Date().toISOString(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Gagal menyimpan file ke IndexedDB.'));
  });
  db.close();
  return record;
}

export async function loadFileFromIndexedDb(id: string): Promise<StoredLocalCalendarFile | null> {
  const db = await openDb();
  const record = await new Promise<StoredLocalCalendarFile | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve((req.result as StoredLocalCalendarFile | undefined) || null);
    req.onerror = () => reject(req.error || new Error('Gagal membaca file dari IndexedDB.'));
  });
  db.close();
  return record;
}

export async function deleteFileFromIndexedDb(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Gagal menghapus file dari IndexedDB.'));
  });
  db.close();
}

export function validateCalendarFile(file: File): {
  ok: boolean;
  ext: string;
  error?: string;
} {
  const parts = file.name.toLowerCase().split('.');
  const ext = parts.length > 1 ? parts[parts.length - 1] : '';
  if (!ALLOWED_CALENDAR_EXTENSIONS.includes(ext as (typeof ALLOWED_CALENDAR_EXTENSIONS)[number])) {
    return {
      ok: false,
      ext,
      error: `Format file ".${ext || '?'}" tidak didukung. Gunakan PDF, DOCX, XLSX, XLS, CSV, JPG, atau PNG.`,
    };
  }
  if (file.size === 0) {
    return {
      ok: false,
      ext,
      error: 'File kosong (0 byte). Pilih dokumen Kalender Pendidikan yang valid.',
    };
  }
  if (file.size > MAX_CALENDAR_FILE_BYTES) {
    return {
      ok: false,
      ext,
      error: `Ukuran file (${formatFileSize(file.size)}) melebihi batas maksimal 10 MB.`,
    };
  }
  return { ok: true, ext };
}

export function validateScheduleFile(file: File): {
  ok: boolean;
  ext: string;
  error?: string;
} {
  const parts = file.name.toLowerCase().split('.');
  const ext = parts.length > 1 ? parts[parts.length - 1] : '';
  if (!ALLOWED_SCHEDULE_EXTENSIONS.includes(ext as (typeof ALLOWED_SCHEDULE_EXTENSIONS)[number])) {
    return {
      ok: false,
      ext,
      error: `Format file ".${ext || '?'}" tidak didukung. Gunakan XML, PDF, DOCX, XLSX, XLS, CSV, JPG, atau PNG.`,
    };
  }
  if (file.size === 0) {
    return {
      ok: false,
      ext,
      error: 'File kosong (0 byte). Pilih file jadwal sekolah yang valid.',
    };
  }
  if (file.size > MAX_CALENDAR_FILE_BYTES) {
    return {
      ok: false,
      ext,
      error: `Ukuran file (${formatFileSize(file.size)}) melebihi batas maksimal 10 MB.`,
    };
  }
  return { ok: true, ext };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Gagal membaca isi file.'));
    reader.readAsDataURL(file);
  });
}

function sanitizeStorageFileName(fileName: string): string {
  return fileName
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 100);
}

export async function uploadCalendarFileToCloud(params: {
  schoolId: string;
  analysisId: string;
  file: File;
}): Promise<{ storagePath: string; downloadUrl: string }> {
  const safeName = sanitizeStorageFileName(params.file.name);
  const storagePath = `calendars/${params.schoolId}/${params.analysisId}_${safeName}`;
  const storageRef = ref(storage, storagePath);
  await uploadBytes(storageRef, params.file, {
    contentType: params.file.type || 'application/octet-stream',
  });
  const downloadUrl = await getDownloadURL(storageRef);
  return { storagePath, downloadUrl };
}

export async function deleteCalendarFileFromCloud(storagePath: string): Promise<void> {
  if (!storagePath) return;
  const storageRef = ref(storage, storagePath);
  await deleteObject(storageRef);
}
