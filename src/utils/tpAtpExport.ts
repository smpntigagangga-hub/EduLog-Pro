import ExcelJS from 'exceljs';
import {
  formatDateIndo,
  type TpAtpMappingDoc,
  type UserProfile,
} from '../types/edulog';
import { escapeHtml, printDocumentWithLetterhead } from './adminExport';
import { TP_CONFIDENCE_META, TP_VERIF_META } from './tpAtpPresets';

function triggerDownloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function safeSlug(text: string): string {
  return (text || 'dokumen')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48);
}

function buildMetaHeaderHtml(doc: TpAtpMappingDoc, user: UserProfile): string {
  return `<table class="meta-table" style="margin-bottom:10px;">
    <tr>
      <td style="width:18%"><strong>Satuan Pendidikan</strong></td>
      <td style="width:32%">: ${escapeHtml(user.schoolName)}</td>
      <td style="width:18%"><strong>Tahun Pelajaran</strong></td>
      <td style="width:32%">: ${escapeHtml(doc.academicYear)} (Semester ${escapeHtml(doc.semester)})</td>
    </tr>
    <tr>
      <td><strong>Mata Pelajaran</strong></td>
      <td>: ${escapeHtml(doc.subject)}</td>
      <td><strong>Fase / Kelas</strong></td>
      <td>: Fase ${escapeHtml(doc.phase)}${doc.className ? ` / ${escapeHtml(doc.className)}` : ''}</td>
    </tr>
    <tr>
      <td><strong>Guru Penyusun</strong></td>
      <td>: ${escapeHtml(user.fullName)}</td>
      <td><strong>Tanggal Susun</strong></td>
      <td>: ${escapeHtml(formatDateIndo(doc.updatedAt.slice(0, 10)))}</td>
    </tr>
  </table>
  ${
    doc.cpText.trim()
      ? `<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:8px 10px;margin-bottom:12px;font-size:9.5pt;">
           <strong>Capaian Pembelajaran (CP):</strong><br/>
           ${escapeHtml(doc.cpText).replace(/\n/g, '<br/>')}
           ${doc.cpSourceReference ? `<br/><em style="color:#475569;">Sumber: ${escapeHtml(doc.cpSourceReference)}</em>` : ''}
         </div>`
      : ''
  }`;
}

export function printTpMappingWithLetterhead(user: UserProfile, doc: TpAtpMappingDoc) {
  const sections = doc.elements
    .map((el) => {
      const items = doc.tpMappings.filter((m) => m.primaryElementId === el.id);
      const rows = items
        .map(
          (m, idx) => `<tr>
            <td class="text-center">${idx + 1}</td>
            <td class="text-center"><strong>${escapeHtml(m.tpCode)}</strong></td>
            <td>${escapeHtml(m.tpDescription)}</td>
            <td>${escapeHtml(m.mainCompetency || '-')}</td>
            <td>${escapeHtml(m.rationale || '-')}</td>
            <td class="text-center">${escapeHtml(TP_CONFIDENCE_META[m.confidenceLevel].label)}</td>
            <td class="text-center">${escapeHtml(TP_VERIF_META[m.verificationStatus].label)}${m.isManualOverride ? '<br/><small>(Koreksi Guru)</small>' : ''}</td>
          </tr>`,
        )
        .join('');
      return `<div class="section-title">Elemen: ${escapeHtml(el.name)} (${items.length} TP)</div>
      <p style="font-size:9pt;color:#475569;margin:2px 0 6px;">${escapeHtml(el.description)}</p>
      <table>
        <thead>
          <tr>
            <th style="width:5%">No</th>
            <th style="width:10%">Kode TP</th>
            <th style="width:27%">Rumusan TP</th>
            <th style="width:14%">Kompetensi Utama</th>
            <th>Alasan Pemetaan</th>
            <th style="width:9%">Keyakinan</th>
            <th style="width:12%">Status</th>
          </tr>
        </thead>
        <tbody>${rows || '<tr><td colspan="7" class="text-center">Belum ada TP pada elemen ini.</td></tr>'}</tbody>
      </table>`;
    })
    .join('');

  const unmapped = doc.tpMappings.filter(
    (m) => !m.primaryElementId || !doc.elements.some((e) => e.id === m.primaryElementId),
  );
  const unmappedSection =
    unmapped.length > 0
      ? `<div class="section-title">Belum Terpetakan (${unmapped.length} TP)</div>
         <table>
           <thead><tr><th style="width:6%">No</th><th style="width:14%">Kode TP</th><th>Rumusan TP</th><th style="width:22%">Catatan</th></tr></thead>
           <tbody>${unmapped
             .map(
               (m, i) => `<tr>
                 <td class="text-center">${i + 1}</td>
                 <td class="text-center"><strong>${escapeHtml(m.tpCode)}</strong></td>
                 <td>${escapeHtml(m.tpDescription)}</td>
                 <td>${escapeHtml(m.teacherNote || 'Menunggu pemetaan')}</td>
               </tr>`,
             )
             .join('')}</tbody>
         </table>`
      : '';

  printDocumentWithLetterhead({
    user,
    title: 'PEMETAAN TUJUAN PEMBELAJARAN (TP) BERDASARKAN ELEMEN CP',
    subtitle: `${doc.subject} · Fase ${doc.phase}${doc.className ? ` · Kelas ${doc.className}` : ''} · TA ${doc.academicYear} · Semester ${doc.semester}`,
    orientation: 'landscape',
    bodyHtml: `${buildMetaHeaderHtml(doc, user)}${sections}${unmappedSection}`,
  });
}

export function printTpListWithLetterhead(user: UserProfile, doc: TpAtpMappingDoc) {
  const elMap = new Map(doc.elements.map((e) => [e.id, e.name]));
  const rows = doc.tpMappings
    .map(
      (m, idx) => `<tr>
        <td class="text-center">${idx + 1}</td>
        <td class="text-center"><strong>${escapeHtml(m.tpCode)}</strong></td>
        <td>${escapeHtml(m.tpDescription)}</td>
        <td>${escapeHtml(elMap.get(m.primaryElementId) || 'Belum dipetakan')}</td>
        <td>${escapeHtml(m.mainCompetency || '-')}</td>
        <td class="text-center">${escapeHtml(TP_VERIF_META[m.verificationStatus].label)}</td>
      </tr>`,
    )
    .join('');

  printDocumentWithLetterhead({
    user,
    title: 'DAFTAR TUJUAN PEMBELAJARAN (TP)',
    subtitle: `${doc.subject} · Fase ${doc.phase}${doc.className ? ` · Kelas ${doc.className}` : ''} · TA ${doc.academicYear} · Semester ${doc.semester}`,
    orientation: 'portrait',
    bodyHtml: `${buildMetaHeaderHtml(doc, user)}
    <table>
      <thead>
        <tr>
          <th style="width:6%">No</th>
          <th style="width:13%">Kode TP</th>
          <th>Rumusan Tujuan Pembelajaran</th>
          <th style="width:20%">Elemen CP</th>
          <th style="width:18%">Kompetensi Utama</th>
          <th style="width:14%">Status</th>
        </tr>
      </thead>
      <tbody>${rows || '<tr><td colspan="6" class="text-center">Belum ada daftar TP.</td></tr>'}</tbody>
    </table>`,
  });
}

export function printGeneratedAtpWithLetterhead(
  user: UserProfile,
  doc: TpAtpMappingDoc,
  filterElementId?: string,
) {
  const isFiltered = Boolean(filterElementId && filterElementId !== 'all');
  const elName = isFiltered
    ? doc.elements.find((e) => e.id === filterElementId)?.name || 'Elemen'
    : 'Semua Elemen';

  const items = [...doc.atpItems]
    .filter((i) => !isFiltered || i.elementId === filterElementId)
    .sort((a, b) => a.order - b.order);

  const rows = items
    .map(
      (item, idx) => `<tr>
        <td class="text-center">${idx + 1}</td>
        <td>${escapeHtml(item.elementName)}</td>
        <td class="text-center"><strong>${escapeHtml(item.sourceTpCodes.join(', ') || '-')}</strong></td>
        <td>${escapeHtml(item.formulation)}</td>
        <td class="text-center">${item.order}</td>
        <td>${escapeHtml(item.teacherNote || item.pedagogicalRationale || '-')}${item.crossElementLink ? `<br/><small style="color:#475569;">Lintas elemen: ${escapeHtml(item.crossElementLink)}</small>` : ''}</td>
      </tr>`,
    )
    .join('');

  printDocumentWithLetterhead({
    user,
    title: `ALUR TUJUAN PEMBELAJARAN (ATP) — ${elName.toUpperCase()}`,
    subtitle: `${doc.subject} · Fase ${doc.phase}${doc.className ? ` · Kelas ${doc.className}` : ''} · TA ${doc.academicYear} · Semester ${doc.semester}`,
    orientation: 'landscape',
    bodyHtml: `${buildMetaHeaderHtml(doc, user)}
    <table>
      <thead>
        <tr>
          <th style="width:5%">No</th>
          <th style="width:16%">Elemen</th>
          <th style="width:12%">Kode TP Acuan</th>
          <th>Rumusan Alur Tujuan Pembelajaran (ATP)</th>
          <th style="width:7%">Urutan</th>
          <th style="width:22%">Catatan</th>
        </tr>
      </thead>
      <tbody>${rows || '<tr><td colspan="6" class="text-center">Belum ada rumusan ATP pada pilihan ini.</td></tr>'}</tbody>
    </table>`,
  });
}

export async function exportTpAtpExcel(user: UserProfile, doc: TpAtpMappingDoc) {
  const wb = new ExcelJS.Workbook();
  const elMap = new Map(doc.elements.map((e) => [e.id, e.name]));

  // Sheet 1: Identitas & CP
  const wsMeta = wb.addWorksheet('Identitas & CP');
  wsMeta.mergeCells('A1:D1');
  wsMeta.getCell('A1').value = `PEMETAAN TP–ATP — ${doc.subject.toUpperCase()}`;
  wsMeta.getCell('A1').font = { bold: true, size: 13 };
  wsMeta.getCell('A1').alignment = { horizontal: 'center' };
  wsMeta.addRow([]);
  const metaRows: Array<[string, string]> = [
    ['Satuan Pendidikan', user.schoolName],
    ['Guru Penyusun', user.fullName],
    ['Mata Pelajaran', doc.subject],
    ['Fase / Kelas', `Fase ${doc.phase}${doc.className ? ` / ${doc.className}` : ''}`],
    ['Tahun Pelajaran', `${doc.academicYear} · Semester ${doc.semester}`],
    ['Kurikulum', doc.curriculumName],
    ['Tanggal Pembaruan', formatDateIndo(doc.updatedAt.slice(0, 10))],
    ['Sumber CP', doc.cpSourceReference || '-'],
    ['Rumusan CP', doc.cpText || '-'],
  ];
  metaRows.forEach(([k, v]) => {
    const r = wsMeta.addRow([k, v]);
    r.getCell(1).font = { bold: true };
    r.getCell(2).alignment = { wrapText: true };
  });
  wsMeta.addRow([]);
  const eHeader = wsMeta.addRow(['No', 'Nama Elemen', 'Deskripsi Elemen', 'Jumlah TP']);
  eHeader.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF3730A3' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  doc.elements.forEach((el, idx) => {
    const count = doc.tpMappings.filter((m) => m.primaryElementId === el.id).length;
    const r = wsMeta.addRow([idx + 1, el.name, el.description, count]);
    r.alignment = { wrapText: true, vertical: 'top' };
  });
  wsMeta.columns = [{ width: 22 }, { width: 32 }, { width: 60 }, { width: 12 }];

  // Sheet 2: Pemetaan TP per Elemen
  const wsMap = wb.addWorksheet('Pemetaan TP');
  const mHeader = wsMap.addRow([
    'No',
    'Kode TP',
    'Rumusan TP',
    'Elemen CP',
    'Kompetensi Utama',
    'Alasan Pemetaan',
    'Tingkat Keyakinan',
    'Status Verifikasi',
    'Catatan Guru',
  ]);
  mHeader.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F46E5' } };
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  doc.tpMappings.forEach((m, idx) => {
    const r = wsMap.addRow([
      idx + 1,
      m.tpCode,
      m.tpDescription,
      elMap.get(m.primaryElementId) || 'Belum dipetakan',
      m.mainCompetency || '-',
      m.rationale || '-',
      TP_CONFIDENCE_META[m.confidenceLevel].label,
      TP_VERIF_META[m.verificationStatus].label,
      m.teacherNote || '-',
    ]);
    r.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
      cell.alignment = { wrapText: true, vertical: 'top' };
    });
  });
  wsMap.columns = [
    { width: 6 },
    { width: 12 },
    { width: 40 },
    { width: 24 },
    { width: 24 },
    { width: 38 },
    { width: 14 },
    { width: 18 },
    { width: 24 },
  ];

  // Sheet 3: ATP
  const wsAtp = wb.addWorksheet('Alur Tujuan Pembelajaran');
  const aHeader = wsAtp.addRow([
    'No',
    'Elemen',
    'Kode TP Acuan',
    'Rumusan ATP',
    'Urutan',
    'Estimasi JP',
    'Alasan Pedagogis',
    'Lintas Elemen',
    'Catatan Guru',
    'Status',
  ]);
  aHeader.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  [...doc.atpItems]
    .sort((a, b) => a.order - b.order)
    .forEach((item, idx) => {
      const r = wsAtp.addRow([
        idx + 1,
        item.elementName,
        item.sourceTpCodes.join(', ') || '-',
        item.formulation,
        item.order,
        item.estimatedJp ?? '-',
        item.pedagogicalRationale || '-',
        item.crossElementLink || '-',
        item.teacherNote || '-',
        item.status === 'approved' ? 'Disetujui' : 'Draf',
      ]);
      r.eachCell((cell) => {
        cell.border = {
          top: { style: 'thin' },
          left: { style: 'thin' },
          bottom: { style: 'thin' },
          right: { style: 'thin' },
        };
        cell.alignment = { wrapText: true, vertical: 'top' };
      });
    });
  wsAtp.columns = [
    { width: 6 },
    { width: 24 },
    { width: 16 },
    { width: 52 },
    { width: 9 },
    { width: 11 },
    { width: 32 },
    { width: 24 },
    { width: 24 },
    { width: 12 },
  ];

  // Sheet 4: Validasi & Diagnostik
  const wsVal = wb.addWorksheet('Validasi & Diagnostik');
  wsVal.addRow(['Pemeriksaan', 'Status / Tingkat', 'Keterangan']).eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
  });
  doc.mappingDiagnostics.forEach((d) => {
    wsVal.addRow([d.type, d.severity, d.message]);
  });
  if (doc.atpValidation) {
    wsVal.addRow([]);
    wsVal.addRow(['VALIDASI KUALITAS ATP', doc.atpValidation.checkedAt.slice(0, 10), doc.atpValidation.summary]);
    doc.atpValidation.checks.forEach((c) => {
      wsVal.addRow([c.label, c.status === 'ok' ? 'Baik' : 'Perlu Tinjauan', c.detail]);
    });
  }
  wsVal.columns = [{ width: 30 }, { width: 18 }, { width: 70 }];

  const buffer = await wb.xlsx.writeBuffer();
  triggerDownloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `tp_atp_${safeSlug(doc.subject)}_${safeSlug(doc.academicYear)}_${safeSlug(doc.semester)}.xlsx`,
  );
}
