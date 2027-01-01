import { describe, expect, it } from 'vitest';
import {
  allocateJpProportionally,
  formatMergedAtpNumbers,
  scoreAtpStepWeight,
} from '../utils/protaPromesCalc';

describe('formatMergedAtpNumbers', () => {
  it('returns empty string for empty input', () => {
    expect(formatMergedAtpNumbers([])).toBe('');
  });

  it('returns single number as string', () => {
    expect(formatMergedAtpNumbers([3])).toBe('3');
  });

  it('formats contiguous numbers as a range', () => {
    expect(formatMergedAtpNumbers([4, 2, 3, 2])).toBe('2–4');
  });

  it('formats non-contiguous numbers as comma-separated list', () => {
    expect(formatMergedAtpNumbers([5, 1, 3])).toBe('1, 3, 5');
  });
});

describe('scoreAtpStepWeight', () => {
  it('assigns highest weight to practice/product activities', () => {
    const res = scoreAtpStepWeight('Menyusun draf laporan dan mempresentasikan hasil');
    expect(res.weight).toBe(2.25);
    expect(res.tierLabel).toBe('Praktik / Produk');
  });

  it('assigns analysis weight to analytical verbs', () => {
    const res = scoreAtpStepWeight('Menganalisis struktur teks argumentasi');
    expect(res.weight).toBe(1.65);
    expect(res.tierLabel).toBe('Analisis / Evaluasi');
  });

  it('assigns classification weight to grouping/explaining verbs', () => {
    const res = scoreAtpStepWeight('Mengelompokkan jenis kalimat berdasarkan fungsi');
    expect(res.weight).toBe(1.25);
    expect(res.tierLabel).toBe('Pemahaman / Klasifikasi');
  });

  it('falls back to introductory weight', () => {
    const res = scoreAtpStepWeight('Membaca ringkasan awal materi');
    expect(res.weight).toBe(1.0);
    expect(res.tierLabel).toBe('Pengenalan / Awal');
  });
});

describe('allocateJpProportionally', () => {
  it('handles empty weights and zero total JP', () => {
    expect(allocateJpProportionally([], 20)).toEqual([]);
    expect(allocateJpProportionally([1, 2, 3], 0)).toEqual([0, 0, 0]);
  });

  it('always preserves the exact total JP sum', () => {
    const weights = [1.0, 1.25, 1.65, 2.25, 1.65];
    for (const total of [5, 12, 18, 24, 36, 54]) {
      const alloc = allocateJpProportionally(weights, total);
      expect(alloc.reduce((s, v) => s + v, 0)).toBe(total);
      expect(alloc.every((v) => v >= 1)).toBe(true);
    }
  });

  it('gives higher or equal JP to heavier cognitive/product steps', () => {
    const alloc = allocateJpProportionally([1.0, 1.25, 1.65, 2.25], 24);
    expect(alloc[3]).toBeGreaterThanOrEqual(alloc[0]);
    expect(alloc[2]).toBeGreaterThanOrEqual(alloc[0]);
  });

  it('handles invalid or non-positive weights safely', () => {
    const alloc = allocateJpProportionally([0, -2, NaN], 9);
    expect(alloc).toEqual([3, 3, 3]);
  });
});
