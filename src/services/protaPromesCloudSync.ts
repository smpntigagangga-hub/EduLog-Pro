import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { ProtaPromesCloudRecord, UserProfile } from '../types/edulog';
import { resolveSchoolId } from '../utils/adminCalc';

export interface ProtaMatrixLocalConfig {
  mappingId?: string;
  manualTargetJp?: number;
  jpOverrides?: Record<string, number>;
  semesterOverrides?: Record<string, 'Ganjil' | 'Genap'>;
  atpMergeGroups?: Array<{ id: string; memberKeys: string[]; label?: string }>;
  matrixSemesterFilter?: 'Ganjil' | 'Genap' | '1 Tahun';
}

export interface ParsedProtaPromesCloudState {
  id: string;
  matrixConfig: ProtaMatrixLocalConfig;
  promesOverrides: Record<string, Record<string, number>>;
  notes: string;
  updatedAt: string;
}

const MAX_JSON_FIELD_LEN = 120_000;

function sanitizeIdPart(raw: string): string {
  return (raw || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
}

export function getProtaPromesConfigDocId(uid: string, schoolId: string): string {
  return `prota_${sanitizeIdPart(uid)}_${sanitizeIdPart(schoolId)}`.slice(0, 150);
}

export function getProtaMatrixStorageKey(uid: string, schoolId: string): string {
  return `edulog_prota_matrix_cfg_${uid}_${schoolId}`;
}

export function getProtaPromesStorageKey(uid: string, schoolId: string): string {
  return `edulog_prota_promes_${uid}_${schoolId}`;
}

function safeParseObject<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

export function parseProtaPromesRecord(
  record: ProtaPromesCloudRecord,
): ParsedProtaPromesCloudState {
  return {
    id: record.id,
    matrixConfig: safeParseObject<ProtaMatrixLocalConfig>(record.matrixConfigJson, {}),
    promesOverrides: safeParseObject<Record<string, Record<string, number>>>(
      record.promesOverridesJson,
      {},
    ),
    notes: record.notes || '',
    updatedAt: record.updatedAt || '',
  };
}

export function applyCloudProtaPromesToLocalCache(record: ProtaPromesCloudRecord): void {
  const uid = record.ownerId;
  const schoolId = record.schoolId;
  if (!uid || !schoolId) return;

  const matrixKey = getProtaMatrixStorageKey(uid, schoolId);
  const promesKey = getProtaPromesStorageKey(uid, schoolId);
  const parsed = parseProtaPromesRecord(record);

  try {
    localStorage.setItem(matrixKey, JSON.stringify(parsed.matrixConfig));
  } catch {
    // Ignore storage quota issues on constrained browsers
  }

  try {
    const existingRaw = localStorage.getItem(promesKey);
    const existing = safeParseObject<Record<string, unknown>>(existingRaw, {});
    const merged = {
      ...existing,
      id: existing.id || record.id,
      ownerId: uid,
      schoolId,
      academicYear: record.academicYear || existing.academicYear || '2026/2027',
      subject: record.subject || existing.subject || '',
      gradeLevel: record.gradeLevel || existing.gradeLevel || '',
      phase: record.phase || existing.phase || 'D',
      items: Array.isArray(existing.items) ? existing.items : [],
      promesOverrides: parsed.promesOverrides,
      notes: parsed.notes,
      updatedAt: record.updatedAt || new Date().toISOString(),
    };
    localStorage.setItem(promesKey, JSON.stringify(merged));
  } catch {
    // Ignore storage quota issues on constrained browsers
  }
}

export async function fetchCloudProtaPromesConfig(
  uid: string,
  schoolId: string,
): Promise<ParsedProtaPromesCloudState | null> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return null;
  const docId = getProtaPromesConfigDocId(uid, schoolId);
  const snap = await getDoc(doc(db, 'protaPromesConfigs', docId));
  if (!snap.exists()) return null;
  const data = snap.data() as ProtaPromesCloudRecord;
  return parseProtaPromesRecord(data);
}

export async function saveCloudProtaPromesConfig(params: {
  user: UserProfile;
  academicYear: string;
  subject: string;
  gradeLevel: string;
  phase: string;
  matrixConfig: ProtaMatrixLocalConfig;
  promesOverrides: Record<string, Record<string, number>>;
  notes?: string;
  updatedAt?: string;
}): Promise<{ ok: true; record: ProtaPromesCloudRecord } | { ok: false; error: string }> {
  const { user } = params;
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
    return { ok: false, error: 'Belum terhubung ke sesi cloud Firebase.' };
  }

  const schoolId = resolveSchoolId(user);
  const docId = getProtaPromesConfigDocId(user.uid, schoolId);
  const matrixConfigJson = JSON.stringify(params.matrixConfig || {});
  const promesOverridesJson = JSON.stringify(params.promesOverrides || {});

  if (matrixConfigJson.length > MAX_JSON_FIELD_LEN) {
    return {
      ok: false,
      error: 'Konfigurasi matriks Prota terlalu besar untuk disimpan ke cloud.',
    };
  }
  if (promesOverridesJson.length > MAX_JSON_FIELD_LEN) {
    return {
      ok: false,
      error: 'Data distribusi Prosem terlalu besar untuk disimpan ke cloud.',
    };
  }

  const nowIso = params.updatedAt || new Date().toISOString();
  const record: ProtaPromesCloudRecord = {
    id: docId,
    ownerId: user.uid,
    schoolId,
    academicYear: (params.academicYear || '2026/2027').slice(0, 20),
    subject: (params.subject || user.subject || 'Umum').slice(0, 120),
    gradeLevel: (params.gradeLevel || '').slice(0, 100),
    phase: (params.phase || 'D').slice(0, 20),
    matrixConfigJson,
    promesOverridesJson,
    notes: (params.notes || '').slice(0, 1000),
    updatedAt: nowIso,
  };

  try {
    await setDoc(doc(db, 'protaPromesConfigs', docId), record);
    return { ok: true, record };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Gagal menyinkronkan konfigurasi Prota & Prosem ke cloud.',
    };
  }
}
