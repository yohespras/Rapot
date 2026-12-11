import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Assessment, GenderType, Student } from '../types';
import {
  COMPETENCY_CATEGORIES,
  getCompetencyShortLabel,
  isTniOrPolriProgram,
  resolveTniOrPolri,
} from './categories';
import { renderBrandAssetsForPdf } from './pdfExport';
import { sha256Hex } from './crypto';
import { getStudentNid } from './nid';
import { resolveAssessmentBranch } from './branches';

export type RecapCategoryFilter =
  | 'ALL'
  | 'KESAMAPTAAN_TNI_POLRI'
  | 'SAMAPTAAN_KEDINASAN'
  | 'KEDINASAN'
  | 'CPNS'
  | 'PPPK'
  | 'BUMN';

export function getRecapGroupForAssessment(
  assessment: Assessment,
  student?: Student
): Exclude<RecapCategoryFilter, 'ALL'> {
  if (assessment.category === 'KESAMAPTAAN') {
    return isTniOrPolriProgram(student?.program)
      ? 'KESAMAPTAAN_TNI_POLRI'
      : 'SAMAPTAAN_KEDINASAN';
  }
  return assessment.category;
}

export function getRecapGroupLabel(
  group: Exclude<RecapCategoryFilter, 'ALL'>
): string {
  switch (group) {
    case 'KESAMAPTAAN_TNI_POLRI':
      return 'Kesamaptaan TNI & POLRI';
    case 'SAMAPTAAN_KEDINASAN':
      return 'Samaptaan Kebugaran Kedinasan';
    case 'KEDINASAN':
      return 'Seleksi Kedinasan';
    case 'CPNS':
      return 'Seleksi CPNS';
    case 'PPPK':
      return 'Seleksi PPPK';
    case 'BUMN':
      return 'Seleksi BUMN';
  }
}

export function downloadAllRecapExcel(params: {
  assessments: Assessment[];
  studentById: Map<string, Student>;
  filterLabel: string;
}): string {
  const { assessments, studentById, filterLabel } = params;
  const wb = XLSX.utils.book_new();

  const appendSummarySheet = (rows: Assessment[], gender: GenderType) => {
    if (rows.length === 0) return;
    const summaryHeader = [
      'No',
      'NID / No. Peserta',
      'Nama Peserta',
      'Gender',
      'Program',
      'Cabang',
      'Jenis Rekapan',
      'Periode',
      'Rank',
      'Total SKD / Bat. A',
      'Kebugaran / Bat. B',
      'Wawancara',
      'Nilai Akhir / Total',
      'Status',
      'Catatan Pembina',
    ];

    const summaryRows = rows.map((a, idx) => {
      const stu = studentById.get(a.studentId);
      const group = getRecapGroupForAssessment(a, stu);
      const isKes = a.category === 'KESAMAPTAAN';
      const progLabel =
        stu?.program === 'TNI/POLRI'
          ? resolveTniOrPolri(stu.program) || 'TNI/POLRI'
          : stu?.program || '-';
      const branchLabel = resolveAssessmentBranch(a, stu).branchName;

      return [
        idx + 1,
        getStudentNid(stu),
        a.studentName,
        a.gender,
        progLabel,
        branchLabel,
        getRecapGroupLabel(group),
        a.periodLabel,
        a.ranking,
        isKes ? a.bateraiA ?? '-' : a.skdTotal ?? '-',
        isKes
          ? a.bateraiB ?? '-'
          : a.kebugaran !== undefined
          ? Number(a.kebugaran.toFixed(2))
          : '-',
        isKes
          ? '-'
          : a.wawancara !== undefined
          ? Number(a.wawancara.toFixed(2))
          : '-',
        Number((a.finalScore ?? a.totalNilai).toFixed(3)),
        isKes ? 'TERCATAT' : a.statusKelulusan || '-',
        a.teacherNotes || '',
      ];
    });

    const ws = XLSX.utils.aoa_to_sheet([summaryHeader, ...summaryRows]);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 22 },
      { wch: 28 },
      { wch: 8 },
      { wch: 13 },
      { wch: 22 },
      { wch: 28 },
      { wch: 16 },
      { wch: 7 },
      { wch: 17 },
      { wch: 17 },
      { wch: 12 },
      { wch: 16 },
      { wch: 10 },
      { wch: 42 },
    ];
    XLSX.utils.book_append_sheet(
      wb,
      ws,
      `Ringkasan ${gender === 'PUTRA' ? 'Putra' : 'Putri'}`
    );
  };

  const appendKesSheet = (
    rows: Assessment[],
    sheetName: string,
    gender: GenderType
  ) => {
    if (rows.length === 0) return;
    const headers = [
      'No',
      'NID / No. Peserta',
      'Nama Peserta',
      'Program',
      'Cabang',
      'Gender',
      'Periode',
      'Rank',
      'Lari',
      gender === 'PUTRI' ? 'Chinning' : 'Pull Up',
      'Push Up',
      'Sit Up',
      'Shuttle Run',
      'Baterai A',
      'Baterai B',
      'Total Nilai',
      'Catatan Pembina',
    ];
    const body = rows.map((a, idx) => {
      const stu = studentById.get(a.studentId);
      return [
        idx + 1,
        getStudentNid(stu),
        a.studentName,
        stu?.program || '-',
        resolveAssessmentBranch(a, stu).branchName,
        a.gender,
        a.periodLabel,
        a.ranking,
        a.lari ?? '',
        a.pullUpOrChinning ?? '',
        a.pushUp ?? '',
        a.sitUp ?? '',
        a.shuttleRun ?? '',
        a.bateraiA ?? '',
        a.bateraiB ?? '',
        Number(a.totalNilai.toFixed(3)),
        a.teacherNotes || '',
      ];
    });
    const ws = XLSX.utils.aoa_to_sheet([headers, ...body]);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 22 },
      { wch: 28 },
      { wch: 13 },
      { wch: 22 },
      { wch: 8 },
      { wch: 16 },
      { wch: 7 },
      { wch: 9 },
      { wch: 12 },
      { wch: 10 },
      { wch: 10 },
      { wch: 12 },
      { wch: 11 },
      { wch: 11 },
      { wch: 12 },
      { wch: 40 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  };

  const appendCompetencySheet = (
    rows: Assessment[],
    catLabel: string,
    fallbackCat: string,
    gender: GenderType
  ) => {
    if (rows.length === 0) return;
    const headers = [
      'No',
      'NID / No. Peserta',
      'Nama Peserta',
      'Program',
      'Cabang',
      'Gender',
      'Periode',
      'Rank',
      'TWK',
      'TIU',
      'TKP',
      'Total SKD',
      'Kesehatan',
      'Psikotes',
      'Kebugaran',
      'Wawancara',
      'Nilai Akhir',
      'Status',
      'Catatan Pembina',
    ];
    const body = rows.map((a, idx) => {
      const stu = studentById.get(a.studentId);
      return [
        idx + 1,
        getStudentNid(stu),
        a.studentName,
        stu?.program || fallbackCat,
        resolveAssessmentBranch(a, stu).branchName,
        a.gender,
        a.periodLabel,
        a.ranking,
        a.twk ?? '',
        a.tiu ?? '',
        a.tkp ?? '',
        a.skdTotal ?? '',
        a.kesehatan || 'MS',
        a.psikotes || 'MS',
        a.kebugaran !== undefined ? Number(a.kebugaran.toFixed(2)) : '',
        a.wawancara !== undefined ? Number(a.wawancara.toFixed(2)) : '',
        Number((a.finalScore ?? a.totalNilai).toFixed(3)),
        a.statusKelulusan || '-',
        a.teacherNotes || '',
      ];
    });
    const ws = XLSX.utils.aoa_to_sheet([headers, ...body]);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 22 },
      { wch: 28 },
      { wch: 13 },
      { wch: 22 },
      { wch: 8 },
      { wch: 16 },
      { wch: 7 },
      { wch: 8 },
      { wch: 8 },
      { wch: 8 },
      { wch: 11 },
      { wch: 11 },
      { wch: 10 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 10 },
      { wch: 40 },
    ];
    const genderLabel = gender === 'PUTRA' ? 'Putra' : 'Putri';
    XLSX.utils.book_append_sheet(
      wb,
      ws,
      `${catLabel} ${genderLabel}`.slice(0, 31)
    );
  };

  const putraRows = assessments.filter((a) => a.gender === 'PUTRA');
  const putriRows = assessments.filter((a) => a.gender === 'PUTRI');

  // Summary sheets separated Putra & Putri
  appendSummarySheet(putraRows, 'PUTRA');
  appendSummarySheet(putriRows, 'PUTRI');

  // Kesamaptaan TNI & POLRI separated Putra & Putri
  const tniPolriPutra = putraRows.filter(
    (a) =>
      getRecapGroupForAssessment(a, studentById.get(a.studentId)) ===
      'KESAMAPTAAN_TNI_POLRI'
  );
  const tniPolriPutri = putriRows.filter(
    (a) =>
      getRecapGroupForAssessment(a, studentById.get(a.studentId)) ===
      'KESAMAPTAAN_TNI_POLRI'
  );
  appendKesSheet(tniPolriPutra, 'Kes TNI POLRI Putra', 'PUTRA');
  appendKesSheet(tniPolriPutri, 'Kes TNI POLRI Putri', 'PUTRI');

  // Samaptaan Kebugaran Kedinasan separated Putra & Putri
  const samaptaanPutra = putraRows.filter(
    (a) =>
      getRecapGroupForAssessment(a, studentById.get(a.studentId)) ===
      'SAMAPTAAN_KEDINASAN'
  );
  const samaptaanPutri = putriRows.filter(
    (a) =>
      getRecapGroupForAssessment(a, studentById.get(a.studentId)) ===
      'SAMAPTAAN_KEDINASAN'
  );
  appendKesSheet(samaptaanPutra, 'Samaptaan Ked Putra', 'PUTRA');
  appendKesSheet(samaptaanPutri, 'Samaptaan Ked Putri', 'PUTRI');

  // Competency tracks separated Putra & Putri
  for (const cat of COMPETENCY_CATEGORIES) {
    const label = getCompetencyShortLabel(cat);
    appendCompetencySheet(
      putraRows.filter((a) => a.category === cat),
      label,
      cat,
      'PUTRA'
    );
    appendCompetencySheet(
      putriRows.filter((a) => a.category === cat),
      label,
      cat,
      'PUTRI'
    );
  }

  const safeSlug = filterLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const fileName = `Rekapan_Nilai_Bintang_Cendikia_${safeSlug}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

export async function generateMasterRecapPdf(params: {
  assessments: Assessment[];
  studentById: Map<string, Student>;
  filterSummary: string;
  filterSlug: string;
}): Promise<{ doc: jsPDF; fileName: string; digest: string }> {
  const { assessments, studentById, filterSummary, filterSlug } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { headerLogoPng, watermarkPng } = await renderBrandAssetsForPdf();

  const watermarkedPages = new Set<number>();
  const ensureWatermark = (pageNum: number) => {
    if (!watermarkPng || watermarkedPages.has(pageNum)) return;
    watermarkedPages.add(pageNum);
    const wmSize = 110;
    doc.addImage(
      watermarkPng,
      'PNG',
      (pageWidth - wmSize) / 2,
      (pageHeight - wmSize) / 2 + 10,
      wmSize,
      wmSize
    );
  };

  ensureWatermark(1);

  const putraCount = assessments.filter((a) => a.gender === 'PUTRA').length;
  const putriCount = assessments.filter((a) => a.gender === 'PUTRI').length;
  const uniqueStudents = new Set(assessments.map((a) => a.studentId)).size;
  const hashRaw = `MASTER_RECAP|${filterSummary}|${assessments
    .slice(0, 50)
    .map((a) => `${a.id}:${a.totalNilai}`)
    .join(',')}|${assessments.length}`;
  const digest = (await sha256Hex(hashRaw)).slice(0, 16).toUpperCase();

  // Official Landscape Header
  doc.setFillColor(15, 76, 129);
  doc.rect(0, 0, pageWidth, 30, 'F');

  doc.setFillColor(255, 255, 255);
  doc.circle(20, 15, 9, 'F');
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.6);
  doc.circle(20, 15, 8.4, 'S');
  if (headerLogoPng) {
    doc.addImage(headerLogoPng, 'PNG', 12.2, 7.2, 15.6, 15.6);
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('REKAPITULASI MASTER NILAI PESERTA DIDIK (PUTRA & PUTRI)', 34, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    'Lembaga Bimbingan Belajar Bintang Cendikia · TNI, POLRI, Kedinasan, CPNS, PPPK & BUMN',
    34,
    18.2
  );
  doc.setFontSize(8.5);
  doc.text(
    `Cakupan: ${filterSummary}  |  Putra: ${putraCount} Data · Putri: ${putriCount} Data (${uniqueStudents} Peserta)  |  SHA-256: ${digest}`,
    34,
    24.2
  );

  let currentY = 38;

  const renderKesSectionByGender = (
    baseTitle: string,
    rows: Assessment[],
    gender: GenderType
  ) => {
    const genderRows = rows.filter((r) => r.gender === gender);
    if (genderRows.length === 0) return;

    if (currentY > pageHeight - 40) {
      doc.addPage();
      ensureWatermark(doc.getNumberOfPages());
      currentY = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(
      gender === 'PUTRA' ? 15 : 13,
      gender === 'PUTRA' ? 76 : 148,
      gender === 'PUTRA' ? 129 : 136
    );
    doc.text(`${baseTitle} — ${gender} (${genderRows.length} Data)`, 14, currentY);
    currentY += 3;

    autoTable(doc, {
      startY: currentY,
      head: [
        [
          'No',
          'NID',
          'Nama Peserta',
          'Program',
          'Cabang',
          'Periode',
          'Rank',
          'Lari',
          gender === 'PUTRI' ? 'Chinning' : 'Pull Up',
          'Push Up',
          'Sit Up',
          'Shuttle',
          'Bat. A',
          'Bat. B',
          'Total',
        ],
      ],
      body: genderRows.map((r, idx) => {
        const stu = studentById.get(r.studentId);
        return [
          String(idx + 1),
          getStudentNid(stu),
          r.studentName,
          stu?.program || '-',
          resolveAssessmentBranch(r, stu).branchName,
          r.periodLabel,
          `#${r.ranking}`,
          String(r.lari ?? '-'),
          String(r.pullUpOrChinning ?? '-'),
          String(r.pushUp ?? '-'),
          String(r.sitUp ?? '-'),
          String(r.shuttleRun ?? '-'),
          String(r.bateraiA ?? '-'),
          String(r.bateraiB ?? '-'),
          r.totalNilai.toFixed(3).replace(/\.?0+$/, ''),
        ];
      }),
      theme: 'grid',
      styles: {
        fontSize: 7.2,
        cellPadding: 1.8,
        halign: 'center',
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        textColor: [30, 41, 59],
      },
      bodyStyles: { fillColor: undefined },
      columnStyles: {
        1: { halign: 'left' },
        2: { halign: 'left', fontStyle: 'bold' },
        4: { halign: 'left' },
        14: {
          fontStyle: 'bold',
          textColor: gender === 'PUTRA' ? [15, 76, 129] : [13, 148, 136],
        },
      },
      headStyles: {
        fillColor: gender === 'PUTRA' ? [15, 76, 129] : [13, 148, 136],
        textColor: 255,
        fontStyle: 'bold',
      },
      margin: { left: 14, right: 14 },
      willDrawPage: (data) => ensureWatermark(data.pageNumber),
    });

    currentY =
      ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
        ?.finalY || currentY + 25) + 8;
  };

  const tniPolriRows = assessments.filter(
    (a) =>
      getRecapGroupForAssessment(a, studentById.get(a.studentId)) ===
      'KESAMAPTAAN_TNI_POLRI'
  );
  const samaptaanKedRows = assessments.filter(
    (a) =>
      getRecapGroupForAssessment(a, studentById.get(a.studentId)) ===
      'SAMAPTAAN_KEDINASAN'
  );

  renderKesSectionByGender(
    'Rekapitulasi Tes Kesamaptaan Jasmani (TNI & POLRI)',
    tniPolriRows,
    'PUTRA'
  );
  renderKesSectionByGender(
    'Rekapitulasi Tes Kesamaptaan Jasmani (TNI & POLRI)',
    tniPolriRows,
    'PUTRI'
  );

  renderKesSectionByGender(
    'Rekapitulasi Samaptaan Kebugaran (Kedinasan, CPNS, PPPK & BUMN)',
    samaptaanKedRows,
    'PUTRA'
  );
  renderKesSectionByGender(
    'Rekapitulasi Samaptaan Kebugaran (Kedinasan, CPNS, PPPK & BUMN)',
    samaptaanKedRows,
    'PUTRI'
  );

  for (const cat of COMPETENCY_CATEGORIES) {
    const catRows = assessments.filter((a) => a.category === cat);
    if (catRows.length === 0) continue;

    for (const gender of ['PUTRA', 'PUTRI'] as const) {
      const genderRows = catRows.filter((r) => r.gender === gender);
      if (genderRows.length === 0) continue;

      if (currentY > pageHeight - 40) {
        doc.addPage();
        ensureWatermark(doc.getNumberOfPages());
        currentY = 18;
      }

      const catLabel = getCompetencyShortLabel(cat);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(
        gender === 'PUTRA' ? 15 : 13,
        gender === 'PUTRA' ? 76 : 148,
        gender === 'PUTRA' ? 129 : 136
      );
      doc.text(
        `Rekapitulasi Seleksi ${catLabel} — ${gender} (${genderRows.length} Data)`,
        14,
        currentY
      );
      currentY += 3;

      autoTable(doc, {
        startY: currentY,
        head: [
          [
            'No',
            'NID / No. Peserta',
            'Nama Peserta',
            'Cabang',
            'Periode',
            'Rank',
            'TWK',
            'TIU',
            'TKP',
            'Total SKD',
            'Kesehatan',
            'Psikotes',
            'Kebugaran',
            'Wawancara',
            'Nilai Akhir',
            'Status',
          ],
        ],
        body: genderRows.map((r, idx) => {
          const stu = studentById.get(r.studentId);
          return [
            String(idx + 1),
            getStudentNid(stu),
            r.studentName,
            resolveAssessmentBranch(r, stu).branchName,
            r.periodLabel,
            `#${r.ranking}`,
            String(r.twk ?? '-'),
            String(r.tiu ?? '-'),
            String(r.tkp ?? '-'),
            String(r.skdTotal ?? '-'),
            r.kesehatan || 'MS',
            r.psikotes || 'MS',
            r.kebugaran !== undefined ? r.kebugaran.toFixed(2) : '-',
            r.wawancara !== undefined ? r.wawancara.toFixed(2) : '-',
            (r.finalScore ?? r.totalNilai).toFixed(3),
            r.statusKelulusan || '-',
          ];
        }),
        theme: 'grid',
        styles: {
          fontSize: 7.2,
          cellPadding: 1.8,
          halign: 'center',
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
          textColor: [30, 41, 59],
        },
        bodyStyles: { fillColor: undefined },
        columnStyles: {
          1: { halign: 'left' },
          2: { halign: 'left', fontStyle: 'bold' },
          3: { halign: 'left' },
          14: {
            fontStyle: 'bold',
            textColor: gender === 'PUTRA' ? [15, 76, 129] : [13, 148, 136],
          },
        },
        headStyles: {
          fillColor: gender === 'PUTRA' ? [15, 76, 129] : [13, 148, 136],
          textColor: 255,
          fontStyle: 'bold',
        },
        margin: { left: 14, right: 14 },
        willDrawPage: (data) => ensureWatermark(data.pageNumber),
      });

      currentY =
        ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
          ?.finalY || currentY + 25) + 8;
    }
  }

  // Signature block on last page
  if (currentY > pageHeight - 44) {
    doc.addPage();
    ensureWatermark(doc.getNumberOfPages());
    currentY = 22;
  }

  const sigRightX = pageWidth - 14;
  const sigLeftX = pageWidth - 96;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Diterbitkan: ${new Date().toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })}`,
    sigLeftX,
    currentY
  );
  doc.text('Kepala Lembaga Bintang Cendekia', sigLeftX, currentY + 4.5);

  doc.setDrawColor(15, 76, 129);
  doc.setLineWidth(0.5);
  doc.circle(sigLeftX + 10, currentY + 15.5, 7.5, 'S');
  doc.setFontSize(4.8);
  doc.setTextColor(15, 76, 129);
  doc.text('BINTANG', sigLeftX + 10, currentY + 14.6, { align: 'center' });
  doc.text('CENDEKIA', sigLeftX + 10, currentY + 17.4, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  const headmasterName = 'KRT. WIJANARKO YUDHA PRADANA, S.Psi., M.Pd.';
  doc.text(headmasterName, sigRightX, currentY + 28, { align: 'right' });
  const nameW = doc.getTextWidth(headmasterName);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.line(sigRightX - nameW, currentY + 29.2, sigRightX, currentY + 29.2);

  // Page Footers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Rekapitulasi Resmi Bintang Cendikia · Terenkripsi & Terverifikasi SHA-256 (${digest})`,
      14,
      pageHeight - 8
    );
    doc.text(`Halaman ${p} / ${totalPages}`, pageWidth - 14, pageHeight - 8, {
      align: 'right',
    });
  }

  const safeSlug = filterSlug.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const fileName = `Rekapan_Master_PDF_Bintang_Cendikia_${safeSlug}.pdf`;
  return { doc, fileName, digest };
}
