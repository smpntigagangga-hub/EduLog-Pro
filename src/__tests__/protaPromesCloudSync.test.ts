import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/firebase', () => ({
  auth: { currentUser: null },
  db: {},
}));

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
}));

import {
  getProtaMatrixStorageKey,
  getProtaPromesConfigDocId,
  getProtaPromesStorageKey,
  parseProtaPromesRecord,
} from '../services/protaPromesCloudSync';
import type { ProtaPromesCloudRecord } from '../types/edulog';

describe('protaPromesCloudSync helpers', () => {
  it('builds deterministic sanitized Firestore doc IDs', () => {
    const id1 = getProtaPromesConfigDocId('uid.abc/1', 'school:3 gangga');
    const id2 = getProtaPromesConfigDocId('uid.abc/1', 'school:3 gangga');
    expect(id1).toBe(id2);
    expect(id1).toBe('prota_uid_abc_1_school_3_gangga');
    expect(id1.length).toBeLessThanOrEqual(150);
  });

  it('builds consistent localStorage keys', () => {
    expect(getProtaMatrixStorageKey('u1', 's1')).toBe('edulog_prota_matrix_cfg_u1_s1');
    expect(getProtaPromesStorageKey('u1', 's1')).toBe('edulog_prota_promes_u1_s1');
  });

  it('parses valid JSON fields from cloud records', () => {
    const record: ProtaPromesCloudRecord = {
      id: 'prota_u1_s1',
      ownerId: 'u1',
      schoolId: 's1',
      academicYear: '2026/2027',
      subject: 'Bahasa Indonesia',
      gradeLevel: 'Kelas VII',
      phase: 'D',
      matrixConfigJson: JSON.stringify({
        manualTargetJp: 36,
        matrixSemesterFilter: 'Genap',
        jpOverrides: { row1: 6 },
      }),
      promesOverridesJson: JSON.stringify({
        item1: { '2027-01-W1': 2 },
      }),
      notes: 'Catatan semester',
      updatedAt: '2026-12-31T10:00:00.000Z',
    };

    const parsed = parseProtaPromesRecord(record);
    expect(parsed.matrixConfig.manualTargetJp).toBe(36);
    expect(parsed.matrixConfig.matrixSemesterFilter).toBe('Genap');
    expect(parsed.matrixConfig.jpOverrides).toEqual({ row1: 6 });
    expect(parsed.promesOverrides).toEqual({ item1: { '2027-01-W1': 2 } });
    expect(parsed.notes).toBe('Catatan semester');
  });

  it('falls back safely when JSON payloads are corrupt', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const record: ProtaPromesCloudRecord = {
      id: 'prota_u1_s1',
      ownerId: 'u1',
      schoolId: 's1',
      academicYear: '2026/2027',
      subject: 'IPA',
      gradeLevel: 'Kelas VIII',
      phase: 'D',
      matrixConfigJson: '{corrupt json',
      promesOverridesJson: 'null',
      notes: '',
      updatedAt: '2026-12-31T10:00:00.000Z',
    };

    const parsed = parseProtaPromesRecord(record);
    expect(parsed.matrixConfig).toEqual({});
    expect(parsed.promesOverrides).toEqual({});
    warnSpy.mockRestore();
  });
});
