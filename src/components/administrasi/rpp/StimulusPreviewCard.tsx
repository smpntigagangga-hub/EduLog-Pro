import React from 'react';
import { BarChart3, BookOpen, Image as ImageIcon, FileText } from 'lucide-react';
import type { RpmStimulus } from '../../../types/edulog';
import {
  COMIC_PANEL_BACKGROUNDS,
  formatChartNumber,
  getStimulusType,
  hasStimulusPayload,
  isSafeImageDataUrl,
  renderChartSvgMarkup,
  svgToSafeDataUrl,
} from '../../../utils/stimulusHelpers';

interface StimulusPreviewCardProps {
  stimulus?: RpmStimulus | null;
  compact?: boolean;
  printable?: boolean;
}

const TYPE_META = {
  text: { label: 'Teks', icon: FileText, badge: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  image: { label: 'Gambar', icon: ImageIcon, badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  chart: { label: 'Grafik', icon: BarChart3, badge: 'bg-sky-100 text-sky-800 border-sky-200' },
  comic: { label: 'Komik', icon: BookOpen, badge: 'bg-amber-100 text-amber-800 border-amber-200' },
} as const;

export const StimulusPreviewCard: React.FC<StimulusPreviewCardProps> = ({
  stimulus,
  compact = false,
  printable = false,
}) => {
  if (!hasStimulusPayload(stimulus) || !stimulus) return null;
  const type = getStimulusType(stimulus);
  const meta = TYPE_META[type];
  const Icon = meta.icon;

  const chartSvgUrl =
    type === 'chart' && stimulus.chartData?.points?.length
      ? svgToSafeDataUrl(renderChartSvgMarkup(stimulus.chartData))
      : '';

  return (
    <div
      className={
        printable
          ? 'cetak-paper-section'
          : 'rounded-xl border border-indigo-200 border-l-4 border-l-indigo-600 bg-indigo-50/60 p-3.5 space-y-2.5'
      }
      style={
        printable
          ? {
              backgroundColor: '#eef2ff',
              border: '1px solid #c7d2fe',
              borderLeft: '4px solid #4f46e5',
              padding: '8px 10px',
              margin: '6px 0',
              breakInside: 'avoid',
            }
          : undefined
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={
              printable
                ? ''
                : `inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide ${meta.badge}`
            }
            style={
              printable
                ? {
                    fontSize: '9.5px',
                    fontWeight: 700,
                    padding: '1px 6px',
                    borderRadius: '4px',
                    backgroundColor: '#e0e7ff',
                    color: '#312e81',
                    border: '1px solid #c7d2fe',
                  }
                : undefined
            }
          >
            {!printable && <Icon className="w-3 h-3" />}
            <span>{meta.label}</span>
          </span>
          <strong className={printable ? '' : 'text-xs sm:text-sm font-bold text-slate-900'}>
            Stimulus Pembelajaran{stimulus.title ? `: ${stimulus.title}` : ''}
          </strong>
        </div>
      </div>

      {/* IMAGE */}
      {type === 'image' && isSafeImageDataUrl(stimulus.imageDataUrl) && (
        <div className="space-y-1.5">
          <div
            className={printable ? '' : 'rounded-lg border border-slate-200 bg-white p-2 flex justify-center'}
            style={printable ? { textAlign: 'center', margin: '4px 0' } : undefined}
          >
            <img
              src={stimulus.imageDataUrl}
              alt={stimulus.imageAlt || stimulus.title || 'Gambar stimulus pembelajaran'}
              className={printable ? '' : `rounded-md object-contain max-w-full ${compact ? 'max-h-64' : 'max-h-80'}`}
              style={
                printable
                  ? { maxWidth: '100%', maxHeight: '320px', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#fff' }
                  : undefined
              }
            />
          </div>
          {stimulus.imageAlt && (
            <p className={printable ? '' : 'text-[11px] italic text-slate-600 text-center'} style={printable ? { fontSize: '9.5px', fontStyle: 'italic', color: '#475569', textAlign: 'center', margin: 0 } : undefined}>
              {stimulus.imageAlt}
            </p>
          )}
        </div>
      )}

      {/* CHART */}
      {type === 'chart' && chartSvgUrl && stimulus.chartData && (
        <div className="space-y-2">
          <div
            className={printable ? '' : 'rounded-lg border border-slate-200 bg-white p-2 flex justify-center'}
            style={printable ? { textAlign: 'center', margin: '4px 0' } : undefined}
          >
            <img
              src={chartSvgUrl}
              alt={stimulus.chartData.title || stimulus.title || 'Grafik stimulus pembelajaran'}
              className={printable ? '' : 'w-full max-w-2xl h-auto rounded-md'}
              style={printable ? { width: '100%', maxWidth: '620px', height: 'auto', borderRadius: '6px' } : undefined}
            />
          </div>
          {!compact && stimulus.chartData.points.length > 0 && (
            <div className={printable ? '' : 'overflow-x-auto'}>
              <table
                className={printable ? '' : 'w-full text-[11px] border-collapse bg-white rounded-lg overflow-hidden border border-slate-200'}
                style={printable ? { width: '100%', borderCollapse: 'collapse', fontSize: '9.5px', backgroundColor: '#fff', marginTop: '4px' } : undefined}
              >
                <thead>
                  <tr className={printable ? '' : 'bg-slate-100 text-slate-700'}>
                    <th className={printable ? '' : 'text-left px-2.5 py-1.5 border border-slate-200 font-semibold'} style={printable ? { border: '1px solid #cbd5e1', padding: '3px 6px', textAlign: 'left', backgroundColor: '#f1f5f9' } : undefined}>
                      {stimulus.chartData.xLabel || 'Kategori'}
                    </th>
                    <th className={printable ? '' : 'text-right px-2.5 py-1.5 border border-slate-200 font-semibold'} style={printable ? { border: '1px solid #cbd5e1', padding: '3px 6px', textAlign: 'right', backgroundColor: '#f1f5f9' } : undefined}>
                      {stimulus.chartData.yLabel || 'Nilai'}{stimulus.chartData.unit ? ` (${stimulus.chartData.unit})` : ''}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {stimulus.chartData.points.map((pt, idx) => (
                    <tr key={`${pt.label}-${idx}`}>
                      <td className={printable ? '' : 'px-2.5 py-1 border border-slate-200 text-slate-800'} style={printable ? { border: '1px solid #cbd5e1', padding: '3px 6px' } : undefined}>
                        {pt.label}
                      </td>
                      <td className={printable ? '' : 'px-2.5 py-1 border border-slate-200 text-right font-semibold text-slate-900'} style={printable ? { border: '1px solid #cbd5e1', padding: '3px 6px', textAlign: 'right', fontWeight: 600 } : undefined}>
                        {formatChartNumber(pt.value)}{stimulus.chartData?.unit ? ` ${stimulus.chartData.unit}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* COMIC */}
      {type === 'comic' && (
        <div className="space-y-2">
          {isSafeImageDataUrl(stimulus.imageDataUrl) && (
            <div
              className={printable ? '' : 'rounded-lg border border-slate-200 bg-white p-2 flex justify-center'}
              style={printable ? { textAlign: 'center', margin: '4px 0' } : undefined}
            >
              <img
                src={stimulus.imageDataUrl}
                alt={stimulus.imageAlt || stimulus.title || 'Komik stimulus pembelajaran'}
                className={printable ? '' : 'rounded-md object-contain max-w-full max-h-80'}
                style={printable ? { maxWidth: '100%', maxHeight: '340px', borderRadius: '6px', border: '1px solid #cbd5e1' } : undefined}
              />
            </div>
          )}
          {Array.isArray(stimulus.comicData?.panels) && stimulus.comicData.panels.length > 0 && (
            <div
              className={printable ? '' : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'}
              style={
                printable
                  ? { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', margin: '4px 0' }
                  : undefined
              }
            >
              {stimulus.comicData.panels.map((panel, idx) => {
                const bg = panel.bgColor || COMIC_PANEL_BACKGROUNDS[idx % COMIC_PANEL_BACKGROUNDS.length];
                return (
                  <div
                    key={`panel-${panel.panelNumber}-${idx}`}
                    className={printable ? '' : 'rounded-lg border-2 border-slate-800 p-2.5 flex flex-col justify-between gap-2 shadow-xs'}
                    style={{
                      backgroundColor: bg,
                      ...(printable
                        ? { border: '2px solid #1e293b', borderRadius: '6px', padding: '7px', breakInside: 'avoid' }
                        : {}),
                    }}
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span
                          className={printable ? '' : 'px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold tracking-wide'}
                          style={
                            printable
                              ? { backgroundColor: '#0f172a', color: '#fff', padding: '1px 5px', borderRadius: '4px', fontSize: '9px', fontWeight: 700 }
                              : undefined
                          }
                        >
                          PANEL {panel.panelNumber}
                        </span>
                        {panel.setting && (
                          <span
                            className={printable ? '' : 'text-[10px] font-semibold text-slate-700'}
                            style={printable ? { fontSize: '9px', fontWeight: 600, color: '#334155' } : undefined}
                          >
                            {panel.setting}
                          </span>
                        )}
                      </div>

                      {isSafeImageDataUrl(panel.imageDataUrl) ? (
                        <div
                          className={printable ? '' : 'rounded-md border-2 border-slate-800 bg-white overflow-hidden'}
                          style={
                            printable
                              ? { border: '1.5px solid #1e293b', borderRadius: '4px', backgroundColor: '#ffffff', overflow: 'hidden', marginTop: '3px', textAlign: 'center' }
                              : undefined
                          }
                        >
                          <img
                            src={panel.imageDataUrl}
                            alt={panel.visualDescription || panel.setting || `Ilustrasi panel ${panel.panelNumber}`}
                            className={printable ? '' : 'w-full h-auto block object-cover aspect-[16/10]'}
                            style={printable ? { width: '100%', height: 'auto', display: 'block' } : undefined}
                          />
                        </div>
                      ) : panel.visualDescription ? (
                        <div
                          className={printable ? '' : 'text-[10.5px] italic text-slate-700 bg-white/75 border border-dashed border-slate-400 rounded-md px-2 py-1.5'}
                          style={
                            printable
                              ? { fontSize: '9px', fontStyle: 'italic', color: '#475569', backgroundColor: '#ffffffcc', border: '1px dashed #94a3b8', borderRadius: '4px', padding: '3px 6px', marginTop: '3px' }
                              : undefined
                          }
                        >
                          {panel.characters ? <strong>[{panel.characters}] </strong> : null}
                          {panel.visualDescription}
                        </div>
                      ) : null}

                      {(panel.dialogue || []).length > 0 && (
                        <div className={printable ? '' : 'space-y-1.5 pt-0.5'}>
                          {panel.dialogue.map((line, dIdx) => (
                            <div
                              key={`d-${dIdx}`}
                              className={printable ? '' : 'bg-white border-2 border-slate-700 rounded-xl px-2.5 py-1.5 text-[11px] text-slate-900 shadow-xs'}
                              style={
                                printable
                                  ? { backgroundColor: '#fff', border: '1.5px solid #334155', borderRadius: '8px', padding: '3px 6px', marginTop: '4px', fontSize: '9.5px' }
                                  : undefined
                              }
                            >
                              <strong className={printable ? '' : 'text-indigo-800'}>{line.speaker}:</strong>{' '}
                              <span>“{line.text}”</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {panel.caption && (
                      <div
                        className={printable ? '' : 'bg-amber-200 border border-amber-500 rounded px-2 py-1 text-[10.5px] font-semibold text-amber-950'}
                        style={
                          printable
                            ? { marginTop: '5px', backgroundColor: '#fef08a', border: '1px solid #eab308', borderRadius: '3px', padding: '2px 5px', fontSize: '9px', fontWeight: 600, color: '#422006' }
                            : undefined
                        }
                      >
                        {panel.caption}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* NARRATIVE / CAPTION / OBSERVATION TEXT */}
      {(stimulus.content || '').trim() && (
        <div
          className={printable ? '' : 'text-xs text-slate-800 leading-relaxed whitespace-pre-line'}
          style={printable ? { marginTop: '4px', whiteSpace: 'pre-line', fontSize: '10.5px' } : undefined}
        >
          {stimulus.content}
        </div>
      )}
    </div>
  );
};
