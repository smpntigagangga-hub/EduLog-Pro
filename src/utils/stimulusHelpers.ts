import type {
  RpmStimulus,
  RpmStimulusChartData,
  RpmStimulusChartPoint,
  RpmStimulusChartType,
  RpmStimulusType,
} from '../types/edulog';
import { escapeHtml, renderHtmlLines } from './adminExport';

export const STIMULUS_CHART_PALETTE = [
  '#4f46e5',
  '#059669',
  '#d97706',
  '#0284c7',
  '#e11d48',
  '#7c3aed',
  '#0d9488',
  '#ea580c',
];

export const COMIC_PANEL_BACKGROUNDS = [
  '#eef2ff',
  '#ecfdf5',
  '#fefce8',
  '#f0f9ff',
];

export function getStimulusType(stim?: RpmStimulus | null): RpmStimulusType {
  if (!stim?.type) return 'text';
  if (stim.type === 'image' || stim.type === 'chart' || stim.type === 'comic') return stim.type;
  return 'text';
}

export function isSafeImageDataUrl(url?: string | null): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  return /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml)(;charset=utf-8|;base64)?,/i.test(trimmed);
}

export function hasStimulusPayload(stim?: RpmStimulus | null): boolean {
  if (!stim) return false;
  if ((stim.content || '').trim().length > 0) return true;
  if (isSafeImageDataUrl(stim.imageDataUrl)) return true;
  if (Array.isArray(stim.chartData?.points) && stim.chartData.points.length > 0) return true;
  if (Array.isArray(stim.comicData?.panels) && stim.comicData.panels.length > 0) return true;
  return false;
}

export function buildStimulusSummaryForAi(stim?: RpmStimulus | null): string {
  if (!stim) return '';
  const type = getStimulusType(stim);
  const parts: string[] = [];

  if (type === 'image') {
    parts.push(`[Format Stimulus: Gambar/Ilustrasi${stim.imageAlt ? ` — ${stim.imageAlt}` : ''}]`);
  } else if (type === 'chart' && stim.chartData) {
    const c = stim.chartData;
    const typeLabel =
      c.chartType === 'line' ? 'Grafik Garis' : c.chartType === 'pie' ? 'Diagram Lingkaran' : 'Grafik Batang';
    parts.push(`[Format Stimulus: ${typeLabel} — ${c.title || stim.title || 'Data'}]`);
    if (c.subtitle) parts.push(`Subjudul: ${c.subtitle}`);
    if (Array.isArray(c.points) && c.points.length > 0) {
      const unitSuffix = c.unit ? ` ${c.unit}` : '';
      parts.push(
        `Data: ${c.points.map((p) => `${p.label}: ${formatChartNumber(p.value)}${unitSuffix}`).join('; ')}`,
      );
    }
    if (c.source) parts.push(`Sumber: ${c.source}`);
  } else if (type === 'comic' && stim.comicData) {
    const k = stim.comicData;
    parts.push(`[Format Stimulus: Strip Komik ${k.panels.length} Panel — ${k.title || stim.title || 'Komik'}]`);
    k.panels.forEach((p) => {
      const dialogText = (p.dialogue || [])
        .map((d) => `${d.speaker}: "${d.text}"`)
        .join(' | ');
      parts.push(
        `Panel ${p.panelNumber} (${p.setting}): ${p.visualDescription}${dialogText ? ` — Dialog: ${dialogText}` : ''}${p.caption ? ` — Keterangan: ${p.caption}` : ''}`,
      );
    });
  }

  if ((stim.content || '').trim()) {
    parts.push(stim.content.trim());
  }
  return parts.join('\n').trim().slice(0, 4000);
}

/**
 * Strictly sanitizes AI-generated SVG markup before encoding it into an isolated data URL image.
 */
export function sanitizeSvgMarkup(rawSvg?: string | null): string {
  if (typeof rawSvg !== 'string') return '';
  let svg = rawSvg.trim();
  // Strip markdown code fences if present
  svg = svg.replace(/^```(?:svg|xml)?\s*/i, '').replace(/```\s*$/i, '').trim();

  const startIdx = svg.search(/<svg[\s>]/i);
  const endIdx = svg.lastIndexOf('</svg>');
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) return '';
  svg = svg.slice(startIdx, endIdx + 6);

  // Remove dangerous elements completely
  const forbiddenTags = ['script', 'foreignObject', 'iframe', 'object', 'embed', 'link', 'audio', 'video', 'image'];
  for (const tag of forbiddenTags) {
    const pairRegex = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi');
    const selfCloseRegex = new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi');
    svg = svg.replace(pairRegex, '').replace(selfCloseRegex, '');
  }

  // Strip event handlers, unsafe URL schemes, and external references
  svg = svg.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  svg = svg.replace(/\s+(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|vbscript:|data:|https?:|\/\/)[^"]*"|'\s*(?:javascript:|vbscript:|data:|https?:|\/\/)[^']*')/gi, '');
  svg = svg.replace(/url\(\s*(?:"|')?\s*(?:https?:|\/\/|javascript:|data:)[^)]*\)/gi, 'none');
  svg = svg.replace(/@import[^;]*;?/gi, '');

  // Ensure xmlns and reasonable viewBox exist
  svg = svg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    let nextAttrs = attrs;
    if (!/\bxmlns\s*=/i.test(nextAttrs)) {
      nextAttrs = ` xmlns="http://www.w3.org/2000/svg"${nextAttrs}`;
    }
    if (!/\bviewBox\s*=/i.test(nextAttrs)) {
      nextAttrs = `${nextAttrs} viewBox="0 0 640 360"`;
    }
    return `<svg${nextAttrs}>`;
  });

  if (svg.length > 120_000) return '';
  return svg;
}

export function svgToSafeDataUrl(svgMarkup: string): string {
  const clean = sanitizeSvgMarkup(svgMarkup);
  if (!clean) return '';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
}

/**
 * Compresses an uploaded image file to a lightweight WebP/JPEG data URL safe for Firestore rpmData.
 */
export function compressUploadedImageFile(file: File, maxDimension = 820): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('File harus berupa gambar (PNG, JPG, WebP, atau GIF).'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      reject(new Error('Ukuran file terlalu besar (maksimal 12 MB sebelum kompresi).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('Data gambar kosong.'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak dapat dimuat.'));
      img.onload = () => {
        const ratio = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round((img.width || 1) * ratio));
        const height = Math.max(1, Math.round((img.height || 1) * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser tidak mendukung kompresi gambar.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const tryEncode = (mime: string, quality: number) => canvas.toDataURL(mime, quality);
        let output = tryEncode('image/webp', 0.74);
        if (!output.startsWith('data:image/webp')) {
          output = tryEncode('image/jpeg', 0.72);
        }
        if (output.length > 260_000) {
          output = tryEncode('image/jpeg', 0.56);
        }
        if (output.length > 320_000) {
          const shrinkCanvas = document.createElement('canvas');
          shrinkCanvas.width = Math.max(1, Math.round(width * 0.72));
          shrinkCanvas.height = Math.max(1, Math.round(height * 0.72));
          const sCtx = shrinkCanvas.getContext('2d');
          if (sCtx) {
            sCtx.fillStyle = '#ffffff';
            sCtx.fillRect(0, 0, shrinkCanvas.width, shrinkCanvas.height);
            sCtx.drawImage(canvas, 0, 0, shrinkCanvas.width, shrinkCanvas.height);
            output = shrinkCanvas.toDataURL('image/jpeg', 0.58);
          }
        }
        if (output.length > 360_000) {
          reject(new Error('Gambar setelah dikompres masih terlalu besar. Gunakan gambar yang lebih sederhana.'));
          return;
        }
        resolve(output);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function escapeXml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateText(str: string, maxLen: number): string {
  const s = String(str ?? '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(1, maxLen - 1))}…`;
}

export function formatChartNumber(value: number): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num)
    ? num.toLocaleString('id-ID')
    : num.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

export function normalizeChartData(raw?: Partial<RpmStimulusChartData> | null): RpmStimulusChartData {
  const chartType: RpmStimulusChartType =
    raw?.chartType === 'line' || raw?.chartType === 'pie' ? raw.chartType : 'bar';
  const points: RpmStimulusChartPoint[] = (Array.isArray(raw?.points) ? raw.points : [])
    .slice(0, 12)
    .map((p, idx) => ({
      label: String(p?.label ?? `Data ${idx + 1}`).trim().slice(0, 40) || `Data ${idx + 1}`,
      value: Number.isFinite(Number(p?.value)) ? Number(p?.value) : 0,
      color: typeof p?.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(p.color)
        ? p.color
        : STIMULUS_CHART_PALETTE[idx % STIMULUS_CHART_PALETTE.length],
    }));

  return {
    chartType,
    title: String(raw?.title ?? '').trim().slice(0, 120) || undefined,
    subtitle: String(raw?.subtitle ?? '').trim().slice(0, 160) || undefined,
    xLabel: String(raw?.xLabel ?? '').trim().slice(0, 60) || undefined,
    yLabel: String(raw?.yLabel ?? '').trim().slice(0, 60) || undefined,
    unit: String(raw?.unit ?? '').trim().slice(0, 24) || undefined,
    source: String(raw?.source ?? '').trim().slice(0, 140) || undefined,
    points,
  };
}

/**
 * Generates crisp, self-contained SVG markup for bar, line, or pie charts.
 */
export function renderChartSvgMarkup(inputChart: RpmStimulusChartData): string {
  const chart = normalizeChartData(inputChart);
  const W = 680;
  const H = 360;
  const points = chart.points;
  const title = chart.title || 'Grafik Data Stimulus';
  const subtitle = chart.subtitle || '';
  const unit = chart.unit ? ` ${chart.unit}` : '';

  const headerSvg = `
    <text x="34" y="34" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="16" font-weight="700" fill="#0f172a">${escapeXml(truncateText(title, 64))}</text>
    ${subtitle ? `<text x="34" y="52" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="11.5" fill="#475569">${escapeXml(truncateText(subtitle, 84))}</text>` : ''}
  `;
  const sourceSvg = chart.source
    ? `<text x="34" y="${H - 12}" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="10" fill="#64748b">Sumber: ${escapeXml(truncateText(chart.source, 90))}</text>`
    : '';

  if (points.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" rx="12" fill="#f8fafc" stroke="#e2e8f0" />
      ${headerSvg}
      <text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" fill="#64748b">Belum ada data grafik.</text>
    </svg>`;
  }

  if (chart.chartType === 'pie') {
    const cx = 200;
    const cy = subtitle ? 202 : 194;
    const r = 112;
    const positivePoints = points.map((p) => ({ ...p, value: Math.max(0, p.value) }));
    const total = positivePoints.reduce((acc, p) => acc + p.value, 0) || 1;
    let angle = -Math.PI / 2;

    const slices = positivePoints.map((p, idx) => {
      const sliceAngle = (p.value / total) * Math.PI * 2;
      const startX = cx + r * Math.cos(angle);
      const startY = cy + r * Math.sin(angle);
      angle += sliceAngle;
      const endX = cx + r * Math.cos(angle);
      const endY = cy + r * Math.sin(angle);
      const largeArc = sliceAngle > Math.PI ? 1 : 0;
      const color = p.color || STIMULUS_CHART_PALETTE[idx % STIMULUS_CHART_PALETTE.length];
      if (positivePoints.length === 1 || p.value === total) {
        return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" stroke="#ffffff" stroke-width="2" />`;
      }
      return `<path d="M ${cx} ${cy} L ${startX.toFixed(2)} ${startY.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${endX.toFixed(2)} ${endY.toFixed(2)} Z" fill="${color}" stroke="#ffffff" stroke-width="2" />`;
    });

    const legendYStart = 96;
    const legendStep = Math.min(26, Math.floor(210 / Math.max(1, positivePoints.length)));
    const legend = positivePoints.map((p, idx) => {
      const ly = legendYStart + idx * legendStep;
      const pct = ((p.value / total) * 100).toFixed(1).replace('.', ',');
      const color = p.color || STIMULUS_CHART_PALETTE[idx % STIMULUS_CHART_PALETTE.length];
      return `
        <rect x="356" y="${ly - 10}" width="12" height="12" rx="3" fill="${color}" />
        <text x="376" y="${ly}" font-family="system-ui,sans-serif" font-size="11.5" font-weight="600" fill="#1e293b">${escapeXml(truncateText(p.label, 24))}</text>
        <text x="646" y="${ly}" text-anchor="end" font-family="system-ui,sans-serif" font-size="11" fill="#475569">${escapeXml(`${formatChartNumber(p.value)}${unit} (${pct}%)`)}</text>
      `;
    });

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" rx="12" fill="#ffffff" stroke="#e2e8f0" />
      ${headerSvg}
      ${slices.join('')}
      ${legend.join('')}
      ${sourceSvg}
    </svg>`;
  }

  const plotLeft = 68;
  const plotRight = W - 36;
  const plotTop = subtitle ? 76 : 64;
  const plotBottom = chart.xLabel ? H - 62 : H - 48;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const rawMax = Math.max(...points.map((p) => p.value), 1);
  const rawMin = Math.min(...points.map((p) => p.value), 0);
  const niceMax = rawMax <= 0 ? 10 : Math.ceil((rawMax * 1.12) / Math.pow(10, Math.floor(Math.log10(rawMax)))) * Math.pow(10, Math.floor(Math.log10(rawMax)));
  const niceMin = rawMin < 0 ? Math.floor(rawMin * 1.1) : 0;
  const range = niceMax - niceMin || 1;

  const yTicks = 4;
  const gridLines: string[] = [];
  for (let i = 0; i <= yTicks; i += 1) {
    const val = niceMin + (range * i) / yTicks;
    const y = plotBottom - (plotH * i) / yTicks;
    gridLines.push(`
      <line x1="${plotLeft}" y1="${y.toFixed(1)}" x2="${plotRight}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="${i === 0 ? '' : '4 3'}" />
      <text x="${plotLeft - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="system-ui,sans-serif" font-size="10.5" fill="#64748b">${escapeXml(formatChartNumber(val))}</text>
    `);
  }

  const yLabelSvg = chart.yLabel
    ? `<text x="18" y="${((plotTop + plotBottom) / 2).toFixed(1)}" text-anchor="middle" transform="rotate(-90 18 ${((plotTop + plotBottom) / 2).toFixed(1)})" font-family="system-ui,sans-serif" font-size="11" font-weight="600" fill="#475569">${escapeXml(truncateText(chart.yLabel, 32))}</text>`
    : '';
  const xLabelSvg = chart.xLabel
    ? `<text x="${((plotLeft + plotRight) / 2).toFixed(1)}" y="${H - 28}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="600" fill="#475569">${escapeXml(truncateText(chart.xLabel, 40))}</text>`
    : '';

  if (chart.chartType === 'line') {
    const coords = points.map((p, idx) => {
      const x =
        points.length === 1
          ? plotLeft + plotW / 2
          : plotLeft + (plotW * idx) / (points.length - 1);
      const y = plotBottom - ((p.value - niceMin) / range) * plotH;
      return { x, y, p };
    });
    const pathD = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaD =
      coords.length >= 2
        ? `${pathD} L ${coords[coords.length - 1].x.toFixed(1)} ${plotBottom} L ${coords[0].x.toFixed(1)} ${plotBottom} Z`
        : '';

    const nodes = coords.map((c) => {
      const lbl = truncateText(c.p.label, points.length > 6 ? 10 : 14);
      return `
        <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="5" fill="#4f46e5" stroke="#ffffff" stroke-width="2" />
        <text x="${c.x.toFixed(1)}" y="${Math.max(plotTop + 10, c.y - 10).toFixed(1)}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10.5" font-weight="700" fill="#312e81">${escapeXml(`${formatChartNumber(c.p.value)}${unit}`)}</text>
        <text x="${c.x.toFixed(1)}" y="${plotBottom + 16}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10.5" fill="#334155">${escapeXml(lbl)}</text>
      `;
    });

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" rx="12" fill="#ffffff" stroke="#e2e8f0" />
      ${headerSvg}
      ${gridLines.join('')}
      <line x1="${plotLeft}" y1="${plotTop}" x2="${plotLeft}" y2="${plotBottom}" stroke="#94a3b8" />
      <line x1="${plotLeft}" y1="${plotBottom}" x2="${plotRight}" y2="${plotBottom}" stroke="#94a3b8" />
      ${areaD ? `<path d="${areaD}" fill="#4f46e5" fill-opacity="0.1" />` : ''}
      ${coords.length >= 2 ? `<path d="${pathD}" fill="none" stroke="#4f46e5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      ${nodes.join('')}
      ${yLabelSvg}
      ${xLabelSvg}
      ${sourceSvg}
    </svg>`;
  }

  // Bar chart (default)
  const slotW = plotW / points.length;
  const barW = Math.min(68, Math.max(18, slotW * 0.6));
  const zeroY = plotBottom - ((0 - niceMin) / range) * plotH;
  const bars = points.map((p, idx) => {
    const cx = plotLeft + slotW * idx + slotW / 2;
    const x = cx - barW / 2;
    const valY = plotBottom - ((p.value - niceMin) / range) * plotH;
    const y = Math.min(valY, zeroY);
    const h = Math.max(2, Math.abs(zeroY - valY));
    const color = p.color || STIMULUS_CHART_PALETTE[idx % STIMULUS_CHART_PALETTE.length];
    const lbl = truncateText(p.label, points.length > 6 ? 10 : 15);
    return `
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="5" fill="${color}" />
      <text x="${cx.toFixed(1)}" y="${Math.max(plotTop + 10, y - 6).toFixed(1)}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10.5" font-weight="700" fill="#1e293b">${escapeXml(`${formatChartNumber(p.value)}${unit}`)}</text>
      <text x="${cx.toFixed(1)}" y="${plotBottom + 16}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10.5" fill="#334155">${escapeXml(lbl)}</text>
    `;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <rect width="${W}" height="${H}" rx="12" fill="#ffffff" stroke="#e2e8f0" />
    ${headerSvg}
    ${gridLines.join('')}
    <line x1="${plotLeft}" y1="${plotTop}" x2="${plotLeft}" y2="${plotBottom}" stroke="#94a3b8" />
    <line x1="${plotLeft}" y1="${plotBottom}" x2="${plotRight}" y2="${plotBottom}" stroke="#94a3b8" />
    ${bars.join('')}
    ${yLabelSvg}
    ${xLabelSvg}
    ${sourceSvg}
  </svg>`;
}

export function buildStimulusPrintableHtml(stim?: RpmStimulus | null): string {
  if (!hasStimulusPayload(stim) || !stim) return '';
  const type = getStimulusType(stim);
  const parts: string[] = [];

  if (type === 'image' && isSafeImageDataUrl(stim.imageDataUrl)) {
    parts.push(
      `<div style="margin:6px 0;text-align:center;"><img src="${escapeHtml(stim.imageDataUrl!)}" alt="${escapeHtml(stim.imageAlt || stim.title || 'Gambar stimulus')}" style="max-width:100%;max-height:340px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;" /></div>`,
    );
  } else if (type === 'chart' && stim.chartData?.points?.length) {
    const svgUrl = svgToSafeDataUrl(renderChartSvgMarkup(stim.chartData));
    if (svgUrl) {
      parts.push(
        `<div style="margin:6px 0;text-align:center;"><img src="${escapeHtml(svgUrl)}" alt="${escapeHtml(stim.chartData.title || stim.title || 'Grafik stimulus')}" style="max-width:100%;border-radius:6px;background:#fff;" /></div>`,
      );
    }
  } else if (type === 'comic' && stim.comicData?.panels?.length) {
    const panelsHtml = stim.comicData.panels
      .map((p, idx) => {
        const bg = COMIC_PANEL_BACKGROUNDS[idx % COMIC_PANEL_BACKGROUNDS.length];
        const dialogHtml = (p.dialogue || [])
          .map(
            (d) =>
              `<div style="background:#fff;border:1.5px solid #334155;border-radius:8px;padding:4px 7px;margin-top:4px;font-size:10px;"><strong>${escapeHtml(d.speaker)}:</strong> “${escapeHtml(d.text)}”</div>`,
          )
          .join('');
        const visualHtml = isSafeImageDataUrl(p.imageDataUrl)
          ? `<div style="border:1.5px solid #1e293b;border-radius:4px;overflow:hidden;background:#fff;margin-bottom:4px;"><img src="${escapeHtml(p.imageDataUrl!)}" alt="${escapeHtml(p.visualDescription || p.setting || `Ilustrasi panel ${p.panelNumber}`)}" style="width:100%;height:auto;display:block;" /></div>`
          : `<div style="font-size:9.5px;color:#475569;font-style:italic;background:#ffffffaa;border:1px dashed #94a3b8;border-radius:4px;padding:4px 6px;">${escapeHtml(p.visualDescription || '')}</div>`;
        return `
          <div style="border:2px solid #1e293b;border-radius:6px;padding:7px;background:${bg};break-inside:avoid;">
            <div style="font-size:10px;font-weight:700;color:#1e293b;margin-bottom:3px;">PANEL ${p.panelNumber} · ${escapeHtml(p.setting || '')}</div>
            ${visualHtml}
            ${dialogHtml}
            ${p.caption ? `<div style="margin-top:5px;background:#fef08a;border:1px solid #eab308;padding:3px 6px;font-size:9.5px;font-weight:600;color:#422006;">${escapeHtml(p.caption)}</div>` : ''}
          </div>
        `;
      })
      .join('');
    parts.push(
      `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:6px 0;">${panelsHtml}</div>`,
    );
    if (isSafeImageDataUrl(stim.imageDataUrl)) {
      parts.push(
        `<div style="margin:6px 0;text-align:center;"><img src="${escapeHtml(stim.imageDataUrl!)}" alt="${escapeHtml(stim.title || 'Komik stimulus')}" style="max-width:100%;max-height:360px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;" /></div>`,
      );
    }
  }

  if ((stim.content || '').trim()) {
    parts.push(`<div style="margin-top:5px;">${renderHtmlLines(stim.content)}</div>`);
  }

  const badgeLabel =
    type === 'image'
      ? 'Gambar'
      : type === 'chart'
        ? 'Grafik'
        : type === 'comic'
          ? 'Komik'
          : 'Teks';

  return `<div style="background:#eef2ff;border:1px solid #c7d2fe;border-left:4px solid #4f46e5;padding:8px 10px;margin:8px 0;font-size:11px;break-inside:avoid;"><strong>Stimulus Pembelajaran (${badgeLabel})${stim.title ? `: ${escapeHtml(stim.title)}` : ''}</strong>${parts.join('')}</div>`;
}
