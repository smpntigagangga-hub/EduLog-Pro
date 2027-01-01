import { describe, expect, it } from 'vitest';
import {
  detectScheduleConflicts,
  formatMonthKeyIndo,
  getIsoWeekday,
  isDateInEvent,
  parseYmdUtc,
  splitScheduleTeachers,
  toYmdUtc,
} from '../utils/adminCalc';
import type { ScheduleSlot } from '../types/edulog';

function makeSlot(overrides: Partial<ScheduleSlot>): ScheduleSlot {
  return {
    id: 'slot_1',
    dayOfWeek: 1,
    periodLabel: 'Jam 1–2',
    startTime: '07:30',
    endTime: '09:00',
    jp: 2,
    subject: 'Matematika',
    className: 'VII A',
    teacherName: 'Budi Santoso',
    room: 'R-101',
    ...overrides,
  };
}

describe('date helpers in adminCalc', () => {
  it('parses and formats UTC YYYY-MM-DD consistently', () => {
    const date = parseYmdUtc('2026-07-13');
    expect(date).not.toBeNull();
    expect(toYmdUtc(date!)).toBe('2026-07-13');
    expect(getIsoWeekday(date!)).toBe(1); // Monday
    expect(parseYmdUtc('invalid-date')).toBeNull();
  });

  it('maps Sunday to ISO weekday 7', () => {
    const sunday = parseYmdUtc('2026-07-12');
    expect(getIsoWeekday(sunday!)).toBe(7);
  });

  it('formats month keys in Indonesian', () => {
    expect(formatMonthKeyIndo('2026-07')).toBe('Juli 2026');
    expect(formatMonthKeyIndo('2027-01')).toBe('Januari 2027');
    expect(formatMonthKeyIndo('bad')).toBe('bad');
  });

  it('checks event date ranges inclusively', () => {
    const ev = { startDate: '2026-07-13', endDate: '2026-07-18' };
    expect(isDateInEvent('2026-07-12', ev)).toBe(false);
    expect(isDateInEvent('2026-07-13', ev)).toBe(true);
    expect(isDateInEvent('2026-07-18', ev)).toBe(true);
    expect(isDateInEvent('2026-07-19', ev)).toBe(false);
  });
});

describe('splitScheduleTeachers', () => {
  it('splits slash-separated team teaching names and deduplicates case-insensitively', () => {
    expect(splitScheduleTeachers('Pak Budi / Bu Siti / pak budi')).toEqual([
      'Pak Budi',
      'Bu Siti',
    ]);
    expect(splitScheduleTeachers('')).toEqual([]);
  });
});

describe('detectScheduleConflicts', () => {
  it('detects no conflict for adjacent non-overlapping slots', () => {
    const conflicts = detectScheduleConflicts([
      makeSlot({ id: 'a', startTime: '07:30', endTime: '09:00' }),
      makeSlot({ id: 'b', startTime: '09:00', endTime: '10:30' }),
    ]);
    expect(conflicts).toHaveLength(0);
  });

  it('detects class, room, and teacher overlaps on the same day', () => {
    const conflicts = detectScheduleConflicts([
      makeSlot({ id: 'a', startTime: '07:30', endTime: '09:00' }),
      makeSlot({ id: 'b', startTime: '08:30', endTime: '10:00' }),
    ]);
    expect(conflicts.map((c) => c.type).sort()).toEqual(['class', 'room', 'teacher']);
  });

  it('ignores overlaps on different days', () => {
    const conflicts = detectScheduleConflicts([
      makeSlot({ id: 'a', dayOfWeek: 1 }),
      makeSlot({ id: 'b', dayOfWeek: 2 }),
    ]);
    expect(conflicts).toHaveLength(0);
  });

  it('detects teacher double-booking across different classes', () => {
    const conflicts = detectScheduleConflicts([
      makeSlot({ id: 'a', className: 'VII A', room: 'R-101' }),
      makeSlot({ id: 'b', className: 'VII B', room: 'R-102' }),
    ]);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].type).toBe('teacher');
  });
});
