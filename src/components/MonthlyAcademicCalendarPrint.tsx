import React from 'react';
import type { CalendarEvent, CalendarEventCategory, SchoolCalendar } from '../types/edulog';
import { INDO_MONTHS, isDateInEvent, parseYmdUtc, toYmdUtc } from '../utils/adminCalc';

export type CalendarPrintScope = 'Ganjil' | 'Genap' | '1 Tahun';

interface MonthlyAcademicCalendarPrintProps {
  calendars: SchoolCalendar[];
  scope: CalendarPrintScope;
  academicYear: string;
  compact?: boolean;
  fontSizePx?: number;
}

interface EventStyle {
  bg: string;
  text: string;
  ring?: string;
  dot: string;
  labelColor: string;
  priority: number;
  legendKey: string;
}

const DAY_HEADERS = [
  { label: 'Minggu', isSunday: true },
  { label: 'Senin', isSunday: false },
  { label: 'Selasa', isSunday: false },
  { label: 'Rabu', isSunday: false },
  { label: 'Kamis', isSunday: false },
  { label: "Jum'at", isSunday: false },
  { label: 'Sabtu', isSunday: false },
];

function classifyEventStyle(ev: CalendarEvent): EventStyle {
  const titleLower = (ev.title || '').toLowerCase();
  const cat: CalendarEventCategory = ev.category;

  if (cat === 'libur') {
    if (
      titleLower.includes('semester') ||
      titleLower.includes('tahun ajaran') ||
      titleLower.includes('akhir tahun')
    ) {
      return {
        bg: '#fde047',
        text: '#0f172a',
        dot: '#eab308',
        labelColor: '#854d0e',
        priority: 4,
        legendKey: 'libur_semester',
      };
    }
    return {
      bg: '#fecaca',
      text: '#7f1d1d',
      dot: '#dc2626',
      labelColor: '#991b1b',
      priority: 5,
      legendKey: 'libur',
    };
  }
  if (cat === 'asesmen') {
    if (
      titleLower.includes('akhir semester') ||
      titleLower.includes('asas') ||
      titleLower.includes('asat') ||
      titleLower.includes('sas') ||
      titleLower.includes('sat') ||
      titleLower.includes('pas') ||
      titleLower.includes('pat')
    ) {
      return {
        bg: '#1d4ed8',
        text: '#ffffff',
        dot: '#1d4ed8',
        labelColor: '#1e3a8a',
        priority: 6,
        legendKey: 'sumatif_akhir',
      };
    }
    return {
      bg: '#d8b4fe',
      text: '#3b0764',
      dot: '#9333ea',
      labelColor: '#6b21a8',
      priority: 4,
      legendKey: 'asesmen',
    };
  }
  if (cat === 'ujian') {
    return {
      bg: '#fb923c',
      text: '#0f172a',
      dot: '#ea580c',
      labelColor: '#9a3412',
      priority: 6,
      legendKey: 'ujian',
    };
  }
  if (cat === 'kegiatan_sekolah') {
    if (titleLower.includes('rapor') || titleLower.includes('rapot')) {
      return {
        bg: '#38bdf8',
        text: '#0f172a',
        ring: '#0f172a',
        dot: '#0284c7',
        labelColor: '#075985',
        priority: 7,
        legendKey: 'kegiatan_sekolah',
      };
    }
    return {
      bg: '#67e8f9',
      text: '#0f172a',
      dot: '#0891b2',
      labelColor: '#0e7490',
      priority: 3,
      legendKey: 'kegiatan_sekolah',
    };
  }
  if (cat === 'kegiatan_khusus') {
    return {
      bg: '#34d399',
      text: '#064e3b',
      dot: '#059669',
      labelColor: '#047857',
      priority: 3,
      legendKey: 'kegiatan_khusus',
    };
  }
  return {
    bg: '#a7f3d0',
    text: '#065f46',
    dot: '#10b981',
    labelColor: '#047857',
    priority: 2,
    legendKey: 'pribadi',
  };
}

function parseAcademicYearBounds(academicYear: string, fallbackYear: number): {
  startYear: number;
  endYear: number;
} {
  const match = (academicYear || '').match(/(\d{4})\s*[/–-]\s*(\d{4})/);
  if (match) {
    return { startYear: Number(match[1]), endYear: Number(match[2]) };
  }
  return { startYear: fallbackYear, endYear: fallbackYear + 1 };
}

function formatMonthEventRange(
  ev: CalendarEvent,
  year: number,
  month1: number,
): string {
  const monthStart = `${year}-${String(month1).padStart(2, '0')}-01`;
  const lastDay = new Date(Date.UTC(year, month1, 0)).getUTCDate();
  const monthEnd = `${year}-${String(month1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  const effStart = ev.startDate > monthStart ? ev.startDate : monthStart;
  const effEnd = ev.endDate < monthEnd ? ev.endDate : monthEnd;
  const d1 = Number(effStart.slice(8, 10));
  const d2 = Number(effEnd.slice(8, 10));
  const mName = INDO_MONTHS[month1 - 1];
  if (d1 === d2) return `${d1} ${mName}`;
  return `${d1}–${d2} ${mName}`;
}

export function MonthlyAcademicCalendarPrint({
  calendars,
  scope,
  academicYear,
  compact = false,
}: MonthlyAcademicCalendarPrintProps) {
  // Collect and deduplicate all events across the calendars in scope
  const allEvents = React.useMemo(() => {
    const map = new Map<string, CalendarEvent>();
    calendars.forEach((cal) => {
      (cal.events || []).forEach((ev) => {
        if (!ev?.startDate) return;
        const key = `${ev.startDate}|${ev.endDate || ev.startDate}|${(ev.title || '').trim().toLowerCase()}`;
        if (!map.has(key)) {
          map.set(key, {
            ...ev,
            endDate: ev.endDate && ev.endDate >= ev.startDate ? ev.endDate : ev.startDate,
          });
        }
      });
    });
    return Array.from(map.values()).sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [calendars]);

  // Determine exact start/end year from academicYear or first calendar date
  const firstEventYear = (() => {
    const sampleDate = calendars[0]?.startDate || allEvents[0]?.startDate;
    const parsed = sampleDate ? parseYmdUtc(sampleDate) : null;
    if (!parsed) return new Date().getFullYear();
    return parsed.getUTCMonth() + 1 >= 7 ? parsed.getUTCFullYear() : parsed.getUTCFullYear() - 1;
  })();

  const { startYear, endYear } = parseAcademicYearBounds(academicYear, firstEventYear);

  // Build list of months strictly matching the chosen scope
  const monthsToRender = React.useMemo(() => {
    const list: Array<{ year: number; month: number }> = [];
    if (scope === 'Ganjil' || scope === '1 Tahun') {
      for (let m = 7; m <= 12; m += 1) {
        list.push({ year: startYear, month: m });
      }
    }
    if (scope === 'Genap' || scope === '1 Tahun') {
      for (let m = 1; m <= 6; m += 1) {
        list.push({ year: endYear, month: m });
      }
      // Include Juli endYear if any calendar event falls in July of endYear (matches KLU PDF layout)
      const julyKey = `${endYear}-07`;
      const hasJulyEvent = allEvents.some(
        (ev) => ev.startDate.slice(0, 7) <= julyKey && ev.endDate.slice(0, 7) >= julyKey,
      );
      if (hasJulyEvent) {
        list.push({ year: endYear, month: 7 });
      }
    }
    return list;
  }, [scope, startYear, endYear, allEvents]);

  const gridCols = scope === '1 Tahun' ? (compact ? 4 : 4) : 3;

  const legendItems = [
    { color: '#fde047', border: '#eab308', label: 'Libur Semester / TA' },
    { color: '#fecaca', border: '#dc2626', label: 'Hari Libur Nasional' },
    { color: '#67e8f9', border: '#0891b2', label: 'Kegiatan Sekolah / MPLS' },
    { color: '#1d4ed8', border: '#1e3a8a', label: 'Sumatif Akhir (ASAS/ASAT)' },
    { color: '#d8b4fe', border: '#9333ea', label: 'Asesmen / ASTS' },
    { color: '#fb923c', border: '#ea580c', label: 'Ujian / TKA / ANBK' },
    { color: '#34d399', border: '#059669', label: 'Kegiatan Khusus' },
  ];

  return (
    <div
      style={{
        WebkitPrintColorAdjust: 'exact',
        printColorAdjust: 'exact',
        colorAdjust: 'exact',
      }}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))`,
          gap: scope === '1 Tahun' ? '8px' : '10px',
          alignItems: 'start',
        }}
      >
        {monthsToRender.map(({ year, month }) => {
          const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
          const firstOfMonth = new Date(Date.UTC(year, month - 1, 1));
          const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
          const startDow = firstOfMonth.getUTCDay(); // 0 = Minggu .. 6 = Sabtu

          const monthEvents = allEvents.filter(
            (ev) => ev.startDate.slice(0, 7) <= monthPrefix && ev.endDate.slice(0, 7) >= monthPrefix,
          );

          // Build weeks array (Sunday to Saturday)
          const cells: Array<{
            ymd: string;
            day: number;
            inMonth: boolean;
            isSunday: boolean;
            events: CalendarEvent[];
          }> = [];

          // Leading days from previous month
          for (let i = startDow - 1; i >= 0; i -= 1) {
            const d = new Date(Date.UTC(year, month - 1, -i));
            cells.push({
              ymd: toYmdUtc(d),
              day: d.getUTCDate(),
              inMonth: false,
              isSunday: d.getUTCDay() === 0,
              events: [],
            });
          }

          // Current month days
          for (let day = 1; day <= daysInMonth; day += 1) {
            const d = new Date(Date.UTC(year, month - 1, day));
            const ymd = toYmdUtc(d);
            const matched = monthEvents.filter((ev) => isDateInEvent(ymd, ev));
            cells.push({
              ymd,
              day,
              inMonth: true,
              isSunday: d.getUTCDay() === 0,
              events: matched,
            });
          }

          // Trailing days from next month to finish last row
          const remainder = cells.length % 7;
          if (remainder !== 0) {
            const needed = 7 - remainder;
            for (let day = 1; day <= needed; day += 1) {
              const d = new Date(Date.UTC(year, month, day));
              cells.push({
                ymd: toYmdUtc(d),
                day: d.getUTCDate(),
                inMonth: false,
                isSunday: d.getUTCDay() === 0,
                events: [],
              });
            }
          }

          const weeks: Array<typeof cells> = [];
          for (let i = 0; i < cells.length; i += 7) {
            weeks.push(cells.slice(i, i + 7));
          }

          return (
            <div
              key={monthPrefix}
              style={{
                border: '1px solid #cbd5e1',
                borderRadius: '4px',
                overflow: 'hidden',
                backgroundColor: '#ffffff',
                breakInside: 'avoid',
                pageBreakInside: 'avoid',
              }}
            >
              {/* Month Header Bar (inspired by KLU PDF navy header) */}
              <div
                style={{
                  backgroundColor: '#1e3a8a',
                  color: '#ffffff',
                  padding: scope === '1 Tahun' ? '3.5px 6px' : '4.5px 8px',
                  fontSize: scope === '1 Tahun' ? '8.5px' : '10px',
                  fontWeight: 800,
                  letterSpacing: '0.4px',
                  textTransform: 'uppercase',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>
                  {INDO_MONTHS[month - 1]} {year}
                </span>
                <span style={{ fontSize: scope === '1 Tahun' ? '6.5px' : '7.5px', fontWeight: 500, opacity: 0.85 }}>
                  {month >= 7 ? 'Smt. Ganjil' : 'Smt. Genap'}
                </span>
              </div>

              {/* Day grid */}
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  tableLayout: 'fixed',
                  margin: 0,
                }}
              >
                <thead>
                  <tr>
                    {DAY_HEADERS.map((dh) => (
                      <th
                        key={dh.label}
                        style={{
                          padding: scope === '1 Tahun' ? '2px 0' : '3px 0',
                          fontSize: scope === '1 Tahun' ? '6.2px' : '7.2px',
                          fontWeight: 700,
                          textAlign: 'center',
                          color: dh.isSunday ? '#dc2626' : '#1e293b',
                          borderBottom: '1px solid #e2e8f0',
                          backgroundColor: '#f8fafc',
                        }}
                      >
                        {scope === '1 Tahun' ? dh.label.slice(0, 3) : dh.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {weeks.map((week, wIdx) => (
                    <tr key={`${monthPrefix}-w${wIdx}`}>
                      {week.map((cell) => {
                        const styles = cell.events.map(classifyEventStyle);
                        const primaryStyle = styles.sort((a, b) => b.priority - a.priority)[0];
                        const hasMultiple = cell.events.length > 1;
                        const cellBg =
                          cell.inMonth && primaryStyle ? primaryStyle.bg : 'transparent';
                        const cellColor = !cell.inMonth
                          ? '#cbd5e1'
                          : primaryStyle
                            ? primaryStyle.text
                            : cell.isSunday
                              ? '#dc2626'
                              : '#0f172a';

                        return (
                          <td
                            key={cell.ymd}
                            title={
                              cell.events.length > 0
                                ? cell.events.map((e) => e.title).join(' · ')
                                : undefined
                            }
                            style={{
                              textAlign: 'center',
                              verticalAlign: 'middle',
                              height: scope === '1 Tahun' ? '15.5px' : '19px',
                              padding: '1px 0',
                              fontSize: scope === '1 Tahun' ? '7.2px' : '8.5px',
                              fontWeight: cell.inMonth ? (primaryStyle || cell.isSunday ? 800 : 600) : 400,
                              backgroundColor: cellBg,
                              color: cellColor,
                              border: '0.5px solid #f1f5f9',
                              position: 'relative',
                              boxShadow:
                                cell.inMonth && (primaryStyle?.ring || hasMultiple)
                                  ? `inset 0 0 0 1.4px ${primaryStyle?.ring || '#0f172a'}`
                                  : undefined,
                              borderRadius: cell.inMonth && primaryStyle ? '2px' : undefined,
                            }}
                          >
                            {cell.day}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Per-month event legend / notes */}
              <div
                style={{
                  borderTop: '1px solid #e2e8f0',
                  padding: scope === '1 Tahun' ? '3px 5px' : '4px 6px',
                  minHeight: scope === '1 Tahun' ? '34px' : '42px',
                  fontSize: scope === '1 Tahun' ? '5.8px' : '6.8px',
                  lineHeight: 1.32,
                  backgroundColor: '#ffffff',
                }}
              >
                {monthEvents.length === 0 ? (
                  <div style={{ color: '#94a3b8', fontStyle: 'italic' }}>
                    Kegiatan belajar efektif normal.
                  </div>
                ) : (
                  monthEvents.slice(0, scope === '1 Tahun' ? 6 : 8).map((ev) => {
                    const st = classifyEventStyle(ev);
                    return (
                      <div
                        key={`${monthPrefix}-${ev.id}`}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '3px',
                          marginBottom: '1px',
                        }}
                      >
                        <span
                          style={{
                            display: 'inline-block',
                            width: '5px',
                            height: '5px',
                            borderRadius: '1px',
                            backgroundColor: st.bg,
                            border: `0.7px solid ${st.dot}`,
                            flexShrink: 0,
                            marginTop: '1.8px',
                          }}
                        />
                        <span style={{ color: st.labelColor }}>
                          <strong>{formatMonthEventRange(ev, year, month)}</strong> : {ev.title}
                        </span>
                      </div>
                    );
                  })
                )}
                {monthEvents.length > (scope === '1 Tahun' ? 6 : 8) && (
                  <div style={{ color: '#64748b', fontStyle: 'italic', marginTop: '1px' }}>
                    +{monthEvents.length - (scope === '1 Tahun' ? 6 : 8)} agenda lainnya (lihat tabel agenda)
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Color Legend Bar */}
      <div
        style={{
          marginTop: '8px',
          padding: '5px 8px',
          border: '1px solid #cbd5e1',
          borderRadius: '4px',
          backgroundColor: '#f8fafc',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '8px 12px',
          fontSize: '7.2px',
          color: '#1e293b',
          breakInside: 'avoid',
          pageBreakInside: 'avoid',
        }}
      >
        <strong style={{ textTransform: 'uppercase', letterSpacing: '0.3px', color: '#0f172a' }}>
          Keterangan:
        </strong>
        {legendItems.map((it) => (
          <span
            key={it.label}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}
          >
            <span
              style={{
                display: 'inline-block',
                width: '9px',
                height: '9px',
                borderRadius: '2px',
                backgroundColor: it.color,
                border: `0.8px solid ${it.border}`,
              }}
            />
            {it.label}
          </span>
        ))}
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
          <span
            style={{
              display: 'inline-block',
              width: '9px',
              height: '9px',
              borderRadius: '2px',
              border: '1.4px solid #0f172a',
              backgroundColor: '#ffffff',
            }}
          />
          Agenda Ganda / Rapor
        </span>
      </div>
    </div>
  );
}
