import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Assessment,
  RegistrationFieldConfig,
  Student,
  StudentPayment,
  StudentRegistration,
  UserRole,
} from '../types';
import {
  getCompetencyShortLabel,
  isCompetencyCategory,
  isPsikotesCategory,
} from './categories';
import { sha256Hex } from './crypto';
import { formatRupiah } from './financeAccess';
import { DEFAULT_LOGO_SVG_SOURCE, getActiveBrandLogoUrl } from './brandLogo';
import { splitBirthPlaceDate } from './birthInfo';
import type { GuideSection } from '../data/teamItGuideData';

export type ReportExportScope = 'monthly' | 'all' | 'all_months';
export type MultiMonthDownloadMode = 'merged' | 'separate';

function stripOuterWhiteBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const total = width * height;
  const visited = new Uint8Array(total);
  const stack: number[] = [];

  const isNearWhite = (idx: number) => {
    const off = idx * 4;
    const a = data[off + 3];
    if (a === 0) return true;
    const r = data[off];
    const g = data[off + 1];
    const b = data[off + 2];
    return r >= 238 && g >= 238 && b >= 238;
  };

  const pushIfBackdrop = (x: number, y: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const idx = y * width + x;
    if (visited[idx]) return;
    if (!isNearWhite(idx)) return;
    visited[idx] = 1;
    stack.push(idx);
  };

  for (let x = 0; x < width; x++) {
    pushIfBackdrop(x, 0);
    pushIfBackdrop(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    pushIfBackdrop(0, y);
    pushIfBackdrop(width - 1, y);
  }

  while (stack.length > 0) {
    const idx = stack.pop()!;
    const off = idx * 4;
    data[off + 3] = 0;
    const x = idx % width;
    const y = (idx - x) / width;
    pushIfBackdrop(x - 1, y);
    pushIfBackdrop(x + 1, y);
    pushIfBackdrop(x, y - 1);
    pushIfBackdrop(x, y + 1);
  }

  ctx.putImageData(imgData, 0, 0);
}

async function loadImageForCanvas(srcUrl: string): Promise<HTMLImageElement | null> {
  const tryLoad = (url: string, withCors: boolean) =>
    new Promise<HTMLImageElement | null>((resolve) => {
      try {
        const img = new Image();
        if (withCors && /^https?:\/\//i.test(url)) {
          img.crossOrigin = 'anonymous';
        }
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
      } catch {
        resolve(null);
      }
    });

  const direct = await tryLoad(srcUrl, true);
  if (direct) return direct;

  if (/^https?:\/\//i.test(srcUrl)) {
    try {
      const resp = await fetch(srcUrl);
      if (resp.ok) {
        const blob = await resp.blob();
        const objUrl = URL.createObjectURL(blob);
        const loaded = await tryLoad(objUrl, false);
        URL.revokeObjectURL(objUrl);
        if (loaded) return loaded;
      }
    } catch {
      // Ignore fetch/CORS fallback errors and fall back to default emblem
    }
  }
  return null;
}

export async function renderLogoPng(
  alpha: number,
  sizePx = 360,
  options?: {
    logoUrlOverride?: string;
    backgroundColor?: string;
    stripWhiteBackdrop?: boolean;
    paddingRatio?: number;
  }
): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  const customLogo = options?.logoUrlOverride || getActiveBrandLogoUrl();
  const buildDefaultSvgUrl = () => {
    const tightSvg = DEFAULT_LOGO_SVG_SOURCE.replace(
      'viewBox="0 0 120 120"',
      'viewBox="9 12.5 102 102"'
    );
    const svgBlob = new Blob([tightSvg], {
      type: 'image/svg+xml;charset=utf-8',
    });
    return URL.createObjectURL(svgBlob);
  };

  let objectUrl: string | null = null;
  try {
    let img: HTMLImageElement | null = null;
    if (customLogo) {
      img = await loadImageForCanvas(customLogo);
    }
    if (!img) {
      img = await loadImageForCanvas('/brand-logo.png');
    }
    if (!img) {
      objectUrl = buildDefaultSvgUrl();
      img = await loadImageForCanvas(objectUrl);
    }
    if (!img) {
      return null;
    }

    const natW = img.naturalWidth || img.width || sizePx;
    const natH = img.naturalHeight || img.height || sizePx;
    const padRatio = options?.paddingRatio ?? 0.04;
    const avail = sizePx * (1 - padRatio * 2);
    const ratio = Math.min(avail / natW, avail / natH);
    const drawW = Math.max(1, natW * ratio);
    const drawH = Math.max(1, natH * ratio);
    const offsetX = (sizePx - drawW) / 2;
    const offsetY = (sizePx - drawH) / 2;

    if (options?.stripWhiteBackdrop) {
      const workCanvas = document.createElement('canvas');
      workCanvas.width = sizePx;
      workCanvas.height = sizePx;
      const workCtx = workCanvas.getContext('2d');
      if (!workCtx) return null;
      workCtx.clearRect(0, 0, sizePx, sizePx);
      workCtx.drawImage(img, offsetX, offsetY, drawW, drawH);
      stripOuterWhiteBackdrop(workCtx, sizePx, sizePx);

      const outCanvas = document.createElement('canvas');
      outCanvas.width = sizePx;
      outCanvas.height = sizePx;
      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) return null;
      outCtx.clearRect(0, 0, sizePx, sizePx);
      outCtx.globalAlpha = alpha;
      outCtx.drawImage(workCanvas, 0, 0);
      return outCanvas.toDataURL('image/png');
    }

    const canvas = document.createElement('canvas');
    canvas.width = sizePx;
    canvas.height = sizePx;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    if (options?.backgroundColor) {
      ctx.fillStyle = options.backgroundColor;
      ctx.fillRect(0, 0, sizePx, sizePx);
    } else {
      ctx.clearRect(0, 0, sizePx, sizePx);
    }
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export function drawPdfHeaderLogoBadge(
  doc: jsPDF,
  headerLogoPng: string | null,
  options?: { x?: number; y?: number; boxSize?: number; imgPadding?: number }
): void {
  const x = options?.x ?? 13.5;
  const y = options?.y ?? 6.5;
  const boxSize = options?.boxSize ?? 21;
  const imgPad = options?.imgPadding ?? 2.2;

  doc.setFillColor(255, 255, 255);
  doc.roundedRect(x, y, boxSize, boxSize, 3.2, 3.2, 'F');

  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.45);
  doc.roundedRect(x + 0.8, y + 0.8, boxSize - 1.6, boxSize - 1.6, 2.5, 2.5, 'S');

  if (headerLogoPng) {
    const imgSize = boxSize - imgPad * 2;
    doc.addImage(
      headerLogoPng,
      'PNG',
      x + imgPad,
      y + imgPad,
      imgSize,
      imgSize
    );
  } else {
    doc.setFillColor(14, 165, 233);
    doc.roundedRect(x + boxSize * 0.28, y + boxSize * 0.28, boxSize * 0.44, boxSize * 0.44, 1.5, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('BC', x + boxSize / 2, y + boxSize / 2 + 1.2, { align: 'center' });
  }
}

interface PdfLineSeries {
  name: string;
  color: [number, number, number];
  values: number[];
  dashed?: boolean;
  decimals?: number;
  showLabels?: boolean;
}

function formatLinePointValue(val: number, decimals = 0): string {
  if (!Number.isFinite(val)) return '0';
  if (decimals <= 0) {
    return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, '');
  }
  return val.toFixed(decimals).replace(/\.?0+$/, '');
}

function drawLineChartSection(params: {
  doc: jsPDF;
  title: string;
  xLabels: string[];
  series: PdfLineSeries[];
  yMax?: number;
  currentY: number;
  pageWidth: number;
  pageHeight: number;
  ensurePageWatermark: (pageNumber: number) => void;
}): number {
  const {
    doc,
    title,
    xLabels,
    series,
    yMax: explicitYMax,
    pageWidth,
    pageHeight,
    ensurePageWatermark,
  } = params;
  if (xLabels.length === 0 || series.length === 0) return params.currentY;

  let currentY = params.currentY;
  const chartH = 39;

  if (currentY + chartH + 10 > pageHeight - 16) {
    doc.addPage();
    ensurePageWatermark(doc.getNumberOfPages());
    currentY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 76, 129);
  doc.text(title, 14, currentY);
  currentY += 3.5;

  const chartX = 14;
  const chartW = pageWidth - 28;
  doc.setDrawColor(203, 213, 225);
  doc.setLineDashPattern([], 0);
  doc.setLineWidth(0.35);
  doc.roundedRect(chartX, currentY, chartW, chartH, 2, 2, 'S');

  // Compute Y scale ceiling
  const maxDataVal = series.reduce(
    (maxAcc, s) => Math.max(maxAcc, ...s.values.map((v) => (Number.isFinite(v) ? v : 0))),
    0
  );
  const yMax =
    explicitYMax ??
    (maxDataVal <= 100 ? 100 : Math.ceil(maxDataVal / 50) * 50);

  // Legend row (top-right inside box)
  let legendCursorX = chartX + chartW - 5;
  const legendY = currentY + 4.3;
  doc.setFontSize(6.8);
  for (let sIdx = series.length - 1; sIdx >= 0; sIdx--) {
    const s = series[sIdx];
    doc.setFont('helvetica', 'normal');
    const nameW = doc.getTextWidth(s.name);
    const textX = legendCursorX - nameW;
    doc.setTextColor(51, 65, 85);
    doc.text(s.name, textX, legendY);

    const swatchRight = textX - 1.5;
    const swatchLeft = swatchRight - 5;
    doc.setDrawColor(s.color[0], s.color[1], s.color[2]);
    doc.setLineWidth(0.65);
    if (s.dashed) {
      doc.setLineDashPattern([1.2, 1.0], 0);
    } else {
      doc.setLineDashPattern([], 0);
    }
    doc.line(swatchLeft, legendY - 1.0, swatchRight, legendY - 1.0);
    doc.setLineDashPattern([], 0);
    doc.setFillColor(s.color[0], s.color[1], s.color[2]);
    doc.circle((swatchLeft + swatchRight) / 2, legendY - 1.0, 0.7, 'F');

    legendCursorX = swatchLeft - 4;
  }

  // Plot geometry
  const plotLeft = chartX + 12;
  const plotRight = chartX + chartW - 8;
  const plotW = plotRight - plotLeft;
  const plotTop = currentY + 8.8;
  const plotBottom = currentY + chartH - 8.2;
  const plotH = plotBottom - plotTop;

  // Horizontal gridlines & Y ticks
  const ySteps = yMax === 250 ? 5 : 4;
  for (let step = 0; step <= ySteps; step++) {
    const frac = step / ySteps;
    const tickVal = Math.round(yMax * frac);
    const yPos = plotBottom - frac * plotH;
    doc.setDrawColor(step === 0 ? 148 : 226, step === 0 ? 163 : 232, step === 0 ? 184 : 240);
    doc.setLineWidth(step === 0 ? 0.3 : 0.2);
    doc.setLineDashPattern([], 0);
    doc.line(plotLeft, yPos, plotRight, yPos);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(String(tickVal), plotLeft - 2, yPos + 1, { align: 'right' });
  }

  // X positions
  const padX = xLabels.length === 1 ? plotW / 2 : Math.min(14, plotW * 0.085);
  const usableW = plotW - 2 * padX;
  const getX = (idx: number) =>
    xLabels.length === 1
      ? plotLeft + plotW / 2
      : plotLeft + padX + (idx / (xLabels.length - 1)) * usableW;
  const getY = (val: number) => {
    const clamped = Math.max(0, Math.min(yMax, Number.isFinite(val) ? val : 0));
    return plotBottom - (clamped / yMax) * plotH;
  };

  // X-axis vertical guide ticks & labels
  const maxLabelW = xLabels.length > 1 ? Math.max(20, usableW / (xLabels.length - 1) - 2) : 60;
  xLabels.forEach((lbl, idx) => {
    const xPos = getX(idx);
    doc.setDrawColor(241, 245, 249);
    doc.setLineWidth(0.2);
    doc.line(xPos, plotTop, xPos, plotBottom);

    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.line(xPos, plotBottom, xPos, plotBottom + 1.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(51, 65, 85);
    const fitted = doc.splitTextToSize(lbl, maxLabelW)[0] || lbl;
    doc.text(fitted, xPos, plotBottom + 4.7, { align: 'center' });
  });

  // Draw series lines
  series.forEach((s) => {
    const points = xLabels.map((_, idx) => ({
      x: getX(idx),
      y: getY(s.values[idx] ?? 0),
      val: s.values[idx] ?? 0,
    }));

    doc.setDrawColor(s.color[0], s.color[1], s.color[2]);
    doc.setLineWidth(s.dashed ? 0.55 : 0.78);
    if (s.dashed) {
      doc.setLineDashPattern([1.6, 1.2], 0);
    } else {
      doc.setLineDashPattern([], 0);
    }

    if (points.length === 1) {
      const span = Math.min(26, plotW * 0.25);
      doc.line(points[0].x - span, points[0].y, points[0].x + span, points[0].y);
    } else {
      for (let i = 0; i < points.length - 1; i++) {
        doc.line(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
      }
    }
    doc.setLineDashPattern([], 0);

    // Draw markers & value labels
    points.forEach((pt) => {
      doc.setFillColor(255, 255, 255);
      doc.circle(pt.x, pt.y, 1.45, 'F');
      doc.setFillColor(s.color[0], s.color[1], s.color[2]);
      doc.circle(pt.x, pt.y, 1.0, 'F');

      if (s.showLabels !== false) {
        const labelStr = formatLinePointValue(pt.val, s.decimals ?? 0);
        const labelY = pt.y < plotTop + 4.5 ? pt.y + 3.8 : pt.y - 2.1;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(15, 23, 42);
        doc.text(labelStr, pt.x, labelY, { align: 'center' });
      }
    });
  });

  return currentY + chartH + 5;
}

interface StudentPdfBuildContext {
  doc: jsPDF;
  pageWidth: number;
  pageHeight: number;
  headerLogoPng: string | null;
  watermarkPng: string | null;
  watermarkedPages: Set<number>;
}

function ensurePageWatermarkOnDoc(
  ctx: StudentPdfBuildContext,
  pageNumber: number
): void {
  if (!ctx.watermarkPng || ctx.watermarkedPages.has(pageNumber)) return;
  ctx.watermarkedPages.add(pageNumber);
  const wmSize = 104;
  const wmX = (ctx.pageWidth - wmSize) / 2;
  const wmY = (ctx.pageHeight - wmSize) / 2 + 12;
  ctx.doc.addImage(ctx.watermarkPng, 'PNG', wmX, wmY, wmSize, wmSize);
}

export async function renderBrandAssetsForPdf(
  logoUrlOverride?: string
): Promise<{
  headerLogoPng: string | null;
  watermarkPng: string | null;
}> {
  const [headerLogoPng, watermarkPng] = await Promise.all([
    renderLogoPng(1, 280, {
      logoUrlOverride,
      backgroundColor: '#FFFFFF',
      paddingRatio: 0.04,
    }),
    renderLogoPng(0.095, 440, {
      logoUrlOverride,
      stripWhiteBackdrop: true,
      paddingRatio: 0.02,
    }),
  ]);
  return { headerLogoPng, watermarkPng };
}

async function appendStudentReportToDoc(
  ctx: StudentPdfBuildContext,
  student: Student,
  assessments: Assessment[],
  selectedPeriod: string | undefined,
  scope: ReportExportScope,
  roleView: UserRole
): Promise<{ digest: string; startPage: number; endPage: number }> {
  const { doc, pageWidth, pageHeight, headerLogoPng } = ctx;
  const isLearnerSide = roleView === 'murid' || roleView === 'orang_tua';
  const startPage = doc.getNumberOfPages();
  const ensurePageWatermark = (pageNumber: number) =>
    ensurePageWatermarkOnDoc(ctx, pageNumber);

  ensurePageWatermark(startPage);

  const allSorted = [...assessments].sort((a, b) =>
    a.period.localeCompare(b.period)
  );
  const focusAssessment =
    (selectedPeriod
      ? allSorted.find((a) => a.period === selectedPeriod)
      : undefined) || allSorted[allSorted.length - 1];

  const allKesamaptaan = allSorted.filter((a) => a.category === 'KESAMAPTAAN');
  const allPsikotes = allSorted.filter((a) => isPsikotesCategory(a.category));
  const allCompetency = allSorted.filter((a) =>
    isCompetencyCategory(a.category)
  );

  const kesUpToFocus = focusAssessment
    ? allKesamaptaan.filter((a) => a.period <= focusAssessment.period)
    : allKesamaptaan;
  const psiUpToFocus = focusAssessment
    ? allPsikotes.filter((a) => a.period <= focusAssessment.period)
    : allPsikotes;
  const compUpToFocus = focusAssessment
    ? allCompetency.filter((a) => a.period <= focusAssessment.period)
    : allCompetency;

  const kesamaptaanRows =
    scope === 'monthly' && focusAssessment
      ? kesUpToFocus.filter((a) => a.period === focusAssessment.period)
      : scope === 'all_months'
      ? kesUpToFocus
      : kesUpToFocus.slice(-3);

  const psikotesRows =
    scope === 'monthly' && focusAssessment
      ? psiUpToFocus.filter((a) => a.period === focusAssessment.period)
      : scope === 'all_months'
      ? psiUpToFocus
      : psiUpToFocus.slice(-3);

  const competencyRows =
    scope === 'monthly' && focusAssessment
      ? compUpToFocus.filter((a) => a.period === focusAssessment.period)
      : scope === 'all_months'
      ? compUpToFocus
      : compUpToFocus.slice(-3);

  const prevKes =
    kesUpToFocus.length >= 2 ? kesUpToFocus[kesUpToFocus.length - 2] : undefined;
  const prevPsi =
    psiUpToFocus.length >= 2 ? psiUpToFocus[psiUpToFocus.length - 2] : undefined;
  const prevComp =
    compUpToFocus.length >= 2
      ? compUpToFocus[compUpToFocus.length - 2]
      : undefined;

  const displayedAssessments = [
    ...kesamaptaanRows,
    ...psikotesRows,
    ...competencyRows,
  ];

  const signaturePayload = `${student.id}|${student.nis}|${scope}|${displayedAssessments
    .map((a) => `${a.period}:${a.totalNilai}`)
    .join(',')}`;
  const fullHash = await sha256Hex(signaturePayload);
  const digest = fullHash.slice(0, 16).toUpperCase();

  // Header Crest & Institution Block
  doc.setFillColor(15, 76, 129); // #0F4C81
  doc.rect(0, 0, pageWidth, 34, 'F');

  drawPdfHeaderLogoBadge(doc, headerLogoPng);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.5);
  doc.text('LEMBAGA BIMBINGAN BELAJAR BINTANG CENDEKIA', 38.5, 13.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    'Bimbingan Belajar TNI, POLRI, Kedinasan, CPNS, PPPK & BUMN  |  Telp. 0822 3470 8236',
    38.5,
    20
  );
  doc.setFontSize(8.5);
  doc.text(
    scope === 'monthly'
      ? `LAPORAN HASIL EVALUASI BULANAN (${(focusAssessment?.periodLabel || '-').toUpperCase()})`
      : scope === 'all_months'
      ? 'LAPORAN HASIL EVALUASI & REKAP RAPOT (SEMUA BULAN TERINPUT)'
      : 'LAPORAN HASIL EVALUASI & REKAP RAPOT (3 BULAN TERAKHIR)',
    38.5,
    26.5
  );

  // Student Profile Box
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(14, 40, pageWidth - 28, 28, 2, 2, 'S');

  doc.setDrawColor(226, 232, 240);
  doc.line(118, 43, 118, 65);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Nama Siswa', 18, 47);
  doc.text('NID / No. Peserta', 18, 54);
  doc.text('Kategori / Batch', 18, 61);

  doc.setFont('helvetica', 'normal');
  const maxLeftValW = 64;
  const studentNameLine =
    doc.splitTextToSize(`: ${student.name}`, maxLeftValW)[0] ||
    `: ${student.name}`;
  const displayNid = (student.nid || student.nis || '-').trim();
  const idRawValue =
    student.nid && student.nis && student.nis !== student.nid
      ? `: ${displayNid} (${student.nis})`
      : `: ${displayNid}`;
  const idLine = doc.splitTextToSize(idRawValue, maxLeftValW)[0] || idRawValue;
  const branchLabel = student.branchName || 'Sekretariat Pusat';
  const programLine =
    doc.splitTextToSize(
      `: ${student.gender} · ${student.program} (${branchLabel})`,
      maxLeftValW
    )[0] || `: ${student.gender} · ${student.program}`;
  doc.text(studentNameLine, 51, 47);
  doc.text(idLine, 51, 54);
  doc.text(programLine, 51, 61);

  doc.setFont('helvetica', 'bold');
  doc.text(scope === 'monthly' ? 'Periode Laporan' : 'Cakupan Laporan', 121, 47);
  doc.text('Peringkat', 121, 54);
  doc.text('Verifikasi SHA-256', 121, 61);

  doc.setFont('helvetica', 'normal');
  const periodSummaryText =
    scope === 'monthly'
      ? `: ${focusAssessment?.periodLabel || '-'}`
      : scope === 'all_months'
      ? `: Semua Bulan (${displayedAssessments.length > 0 ? allSorted[0]?.periodLabel : '-'} – ${focusAssessment?.periodLabel || '-'})`
      : `: s.d. ${focusAssessment?.periodLabel || '3 Bulan Terakhir'}`;
  doc.text(doc.splitTextToSize(periodSummaryText, 41)[0] || periodSummaryText, 151, 47);
  const rankValueText = focusAssessment
    ? `: Cabang #${focusAssessment.branchRanking ?? focusAssessment.ranking} · Semua #${focusAssessment.ranking}`
    : ': -';
  const compactRankText = focusAssessment
    ? `: Cbg #${focusAssessment.branchRanking ?? focusAssessment.ranking} · Semua #${focusAssessment.ranking}`
    : ': -';
  doc.text(
    doc.getTextWidth(rankValueText) <= 41 ? rankValueText : compactRankText,
    151,
    54
  );
  doc.setFont('courier', 'bold');
  doc.setFontSize(8.5);
  doc.text(`: ${digest}`, 151, 61);

  let currentY = 73;
  let nextSectionCharCode = 65; // 'A'
  const consumeSectionLetter = () => String.fromCharCode(nextSectionCharCode++);

  // Section: Kesamaptaan Jasmani Table + Charts
  if (kesamaptaanRows.length > 0) {
    const kesLetter = consumeSectionLetter();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 76, 129);
    doc.text(
      scope === 'monthly'
        ? `${kesLetter}. Rekapitulasi Nilai Tes Kesamaptaan Jasmani Berkala`
        : scope === 'all_months'
        ? `${kesLetter}. Rekapitulasi Nilai Tes Kesamaptaan Jasmani (Semua Bulan)`
        : `${kesLetter}. Rekapitulasi Nilai Tes Kesamaptaan Jasmani Berkala (3 Bulan Terakhir)`,
      14,
      currentY
    );
    currentY += 3.5;

    autoTable(doc, {
      startY: currentY,
      head: [
        [
          'Periode',
          'Peringkat',
          'Lari',
          student.gender === 'PUTRI' ? 'Chinning' : 'Pull Up',
          'Push Up',
          'Sit Up',
          'Shuttle Run',
          'Baterai A',
          'Baterai B',
          'Total Nilai',
        ],
      ],
      body: kesamaptaanRows.map((row) => [
        row.periodLabel,
        `Cabang #${row.branchRanking ?? row.ranking}\nSemua #${row.ranking}`,
        String(row.lari ?? '-'),
        String(row.pullUpOrChinning ?? '-'),
        String(row.pushUp ?? '-'),
        String(row.sitUp ?? '-'),
        String(row.shuttleRun ?? '-'),
        String(row.bateraiA ?? '-'),
        String(row.bateraiB ?? '-'),
        row.totalNilai.toFixed(3).replace(/\.?0+$/, ''),
      ]),
      theme: 'grid',
      styles: {
        fontSize: 8.5,
        cellPadding: 2.5,
        halign: 'center',
        valign: 'middle',
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        textColor: [30, 41, 59],
      },
      bodyStyles: {
        fillColor: undefined,
      },
      columnStyles: {
        0: { halign: 'left', fontStyle: 'bold', textColor: [15, 23, 42] },
        1: { fontSize: 7.4, fontStyle: 'bold', textColor: [15, 76, 129] },
        9: { fontStyle: 'bold', textColor: [15, 76, 129] },
      },
      headStyles: {
        fillColor: [15, 76, 129],
        textColor: 255,
        fontStyle: 'bold',
      },
      margin: { left: 14, right: 14 },
      willDrawPage: (data) => {
        ensurePageWatermark(data.pageNumber);
      },
    });

    currentY =
      ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
        ?.finalY || currentY + 26) + 5;

    // Chart 1: Multi-month line trend OR Monthly Baterai line chart
    const focusKes = kesamaptaanRows[kesamaptaanRows.length - 1];
    const kesChartLetter = consumeSectionLetter();
    if (kesamaptaanRows.length > 1) {
      currentY = drawLineChartSection({
        doc,
        title: `${kesChartLetter}. Grafik Garis Perkembangan Kesamaptaan (${kesamaptaanRows[0].periodLabel} – ${focusKes.periodLabel})`,
        xLabels: kesamaptaanRows.map((item) => item.periodLabel),
        series: [
          {
            name: 'Total Nilai',
            color: [14, 165, 233],
            values: kesamaptaanRows.map((item) => item.totalNilai),
            decimals: 2,
            showLabels: true,
          },
          {
            name: 'Baterai A (Lari)',
            color: [245, 158, 11],
            values: kesamaptaanRows.map((item) => item.bateraiA ?? 0),
            decimals: 2,
            showLabels: false,
          },
          {
            name: 'Baterai B',
            color: [20, 184, 166],
            values: kesamaptaanRows.map((item) => item.bateraiB ?? 0),
            decimals: 2,
            showLabels: false,
          },
        ],
        yMax: 100,
        currentY,
        pageWidth,
        pageHeight,
        ensurePageWatermark,
      });
    } else if (focusKes) {
      currentY = drawLineChartSection({
        doc,
        title: `${kesChartLetter}. Grafik Garis Ringkasan Baterai Kesamaptaan (${focusKes.periodLabel})`,
        xLabels: ['Baterai A (Lari)', 'Baterai B (Rata-rata)', 'Total Nilai'],
        series: [
          {
            name: focusKes.periodLabel,
            color: [13, 148, 136],
            values: [
              focusKes.bateraiA ?? 0,
              focusKes.bateraiB ?? 0,
              focusKes.totalNilai,
            ],
            decimals: 2,
            showLabels: true,
          },
        ],
        yMax: 100,
        currentY,
        pageWidth,
        pageHeight,
        ensurePageWatermark,
      });
    }

    // Chart 2: Component Line Chart for the focus Kesamaptaan month
    if (focusKes) {
      const comparePrev = scope === 'all' ? prevKes : undefined;
      const pullLabel = student.gender === 'PUTRI' ? 'Chinning' : 'Pull Up';
      const compSeries: PdfLineSeries[] = [];
      if (comparePrev) {
        compSeries.push({
          name: comparePrev.periodLabel,
          color: [148, 163, 184],
          values: [
            comparePrev.lari ?? 0,
            comparePrev.pullUpOrChinning ?? 0,
            comparePrev.pushUp ?? 0,
            comparePrev.sitUp ?? 0,
            comparePrev.shuttleRun ?? 0,
          ],
          dashed: true,
          decimals: 0,
          showLabels: false,
        });
      }
      compSeries.push({
        name: focusKes.periodLabel,
        color: [14, 165, 233],
        values: [
          focusKes.lari ?? 0,
          focusKes.pullUpOrChinning ?? 0,
          focusKes.pushUp ?? 0,
          focusKes.sitUp ?? 0,
          focusKes.shuttleRun ?? 0,
        ],
        decimals: 0,
        showLabels: true,
      });

      currentY = drawLineChartSection({
        doc,
        title: comparePrev
          ? `Grafik Garis Komponen Tes (${focusKes.periodLabel} vs ${comparePrev.periodLabel})`
          : `Grafik Garis Komponen Tes Kesamaptaan (${focusKes.periodLabel})`,
        xLabels: ['Lari', pullLabel, 'Push Up', 'Sit Up', 'Shuttle Run'],
        series: compSeries,
        yMax: 100,
        currentY,
        pageWidth,
        pageHeight,
        ensurePageWatermark,
      });
    }
  }

  // Section: Tes Psikotes (TNI & POLRI) Table + Line Charts
  if (psikotesRows.length > 0) {
    if (currentY > pageHeight - 60) {
      doc.addPage();
      ensurePageWatermark(doc.getNumberOfPages());
      currentY = 20;
    }

    const hasPsiComponents = psikotesRows.some(
      (r) =>
        r.psikotesKecerdasan !== undefined ||
        r.psikotesKepribadian !== undefined ||
        r.psikotesKecermatan !== undefined
    );

    const psiLetter = consumeSectionLetter();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 76, 129);
    doc.text(
      scope === 'monthly'
        ? `${psiLetter}. Rekapitulasi Nilai Tes Psikotes (TNI & POLRI)`
        : scope === 'all_months'
        ? `${psiLetter}. Rekapitulasi Nilai Tes Psikotes TNI & POLRI (Semua Bulan)`
        : `${psiLetter}. Rekapitulasi Nilai Tes Psikotes TNI & POLRI (3 Bulan Terakhir)`,
      14,
      currentY
    );
    currentY += 3.5;

    autoTable(doc, {
      startY: currentY,
      head: hasPsiComponents
        ? [
            [
              'Periode',
              'Peringkat',
              'Kecerdasan',
              'Kepribadian',
              'Kecermatan',
              'Nilai Akhir',
              'Keterangan',
            ],
          ]
        : [['Periode', 'Peringkat', 'Total Nilai', 'Keterangan']],
      body: psikotesRows.map((row) =>
        hasPsiComponents
          ? [
              row.periodLabel,
              `Cabang #${row.branchRanking ?? row.ranking}\nSemua #${row.ranking}`,
              String(row.psikotesKecerdasan ?? '-'),
              String(row.psikotesKepribadian ?? '-'),
              String(row.psikotesKecermatan ?? '-'),
              row.totalNilai.toFixed(2).replace(/\.?0+$/, ''),
              row.psikotes || row.statusKelulusan || '-',
            ]
          : [
              row.periodLabel,
              `Cabang #${row.branchRanking ?? row.ranking}\nSemua #${row.ranking}`,
              row.totalNilai.toFixed(2).replace(/\.?0+$/, ''),
              row.psikotes || row.statusKelulusan || '-',
            ]
      ),
      theme: 'grid',
      styles: {
        fontSize: 8.4,
        cellPadding: 2.3,
        halign: 'center',
        valign: 'middle',
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        textColor: [30, 41, 59],
      },
      bodyStyles: {
        fillColor: undefined,
      },
      columnStyles: hasPsiComponents
        ? {
            0: { halign: 'left', fontStyle: 'bold', textColor: [15, 23, 42] },
            1: { fontSize: 7.4, fontStyle: 'bold', textColor: [15, 76, 129] },
            5: { fontStyle: 'bold', textColor: [15, 76, 129] },
            6: { fontStyle: 'bold' },
          }
        : {
            0: { halign: 'left', fontStyle: 'bold', textColor: [15, 23, 42] },
            1: { fontSize: 7.4, fontStyle: 'bold', textColor: [15, 76, 129] },
            2: { fontStyle: 'bold', textColor: [15, 76, 129] },
            3: { fontStyle: 'bold' },
          },
      headStyles: {
        fillColor: [15, 76, 129],
        textColor: 255,
        fontStyle: 'bold',
      },
      margin: { left: 14, right: 14 },
      willDrawPage: (data) => {
        ensurePageWatermark(data.pageNumber);
      },
    });

    currentY =
      ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
        ?.finalY || currentY + 24) + 5;

    const focusPsi = psikotesRows[psikotesRows.length - 1];
    if (psikotesRows.length > 1) {
      const psiTrendSeries: PdfLineSeries[] = [
        {
          name: hasPsiComponents ? 'Nilai Akhir' : 'Total Nilai',
          color: [15, 76, 129],
          values: psikotesRows.map((item) => item.totalNilai),
          decimals: 2,
          showLabels: true,
        },
      ];
      if (hasPsiComponents) {
        psiTrendSeries.push(
          {
            name: 'Kecerdasan',
            color: [14, 165, 233],
            values: psikotesRows.map((item) => item.psikotesKecerdasan ?? 0),
            decimals: 0,
            showLabels: false,
          },
          {
            name: 'Kepribadian',
            color: [20, 184, 166],
            values: psikotesRows.map((item) => item.psikotesKepribadian ?? 0),
            decimals: 0,
            showLabels: false,
          },
          {
            name: 'Kecermatan',
            color: [245, 158, 11],
            values: psikotesRows.map((item) => item.psikotesKecermatan ?? 0),
            decimals: 0,
            showLabels: false,
          }
        );
      }

      currentY = drawLineChartSection({
        doc,
        title: `Grafik Garis Perkembangan Psikotes (${psikotesRows[0].periodLabel} – ${focusPsi.periodLabel})`,
        xLabels: psikotesRows.map((item) => item.periodLabel),
        series: psiTrendSeries,
        yMax: 100,
        currentY,
        pageWidth,
        pageHeight,
        ensurePageWatermark,
      });
    } else if (focusPsi) {
      const comparePrevPsi = scope === 'all' ? prevPsi : undefined;
      const focusHasComps =
        hasPsiComponents ||
        Boolean(
          comparePrevPsi &&
            (comparePrevPsi.psikotesKecerdasan !== undefined ||
              comparePrevPsi.psikotesKepribadian !== undefined ||
              comparePrevPsi.psikotesKecermatan !== undefined)
        );
      const psiCompSeries: PdfLineSeries[] = [];
      if (comparePrevPsi) {
        psiCompSeries.push({
          name: comparePrevPsi.periodLabel,
          color: [148, 163, 184],
          values: focusHasComps
            ? [
                comparePrevPsi.psikotesKecerdasan ?? 0,
                comparePrevPsi.psikotesKepribadian ?? 0,
                comparePrevPsi.psikotesKecermatan ?? 0,
                comparePrevPsi.totalNilai,
              ]
            : [comparePrevPsi.totalNilai],
          dashed: true,
          decimals: 2,
          showLabels: false,
        });
      }
      psiCompSeries.push({
        name: focusPsi.periodLabel,
        color: [15, 76, 129],
        values: focusHasComps
          ? [
              focusPsi.psikotesKecerdasan ?? 0,
              focusPsi.psikotesKepribadian ?? 0,
              focusPsi.psikotesKecermatan ?? 0,
              focusPsi.totalNilai,
            ]
          : [focusPsi.totalNilai],
        decimals: 2,
        showLabels: true,
      });

      currentY = drawLineChartSection({
        doc,
        title: comparePrevPsi
          ? `Grafik Garis Psikotes (${focusPsi.periodLabel} vs ${comparePrevPsi.periodLabel})`
          : `Grafik Garis Psikotes TNI & POLRI (${focusPsi.periodLabel})`,
        xLabels: focusHasComps
          ? ['Kecerdasan', 'Kepribadian', 'Kecermatan', 'Nilai Akhir']
          : ['Total Nilai Psikotes'],
        series: psiCompSeries,
        yMax: 100,
        currentY,
        pageWidth,
        pageHeight,
        ensurePageWatermark,
      });
    }
  }

  // Section: Seleksi Kompetensi Dasar & Lanjutan (Kedinasan, CPNS, PPPK, BUMN) Table + Charts
  if (competencyRows.length > 0) {
    if (currentY > pageHeight - 60) {
      doc.addPage();
      ensurePageWatermark(doc.getNumberOfPages());
      currentY = 20;
    }

    const focusComp = competencyRows[competencyRows.length - 1];
    const compLabel = getCompetencyShortLabel(focusComp.category);
    const compLetter = consumeSectionLetter();

    const sectionTitle = isLearnerSide
      ? `${compLetter}. Hasil Akhir Seleksi ${compLabel}`
      : `${compLetter}. Rekapitulasi Seleksi Kompetensi Dasar & Lanjutan ${compLabel}`;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 76, 129);
    doc.text(sectionTitle, 14, currentY);
    currentY += 3.5;

    autoTable(doc, {
      startY: currentY,
      head: isLearnerSide
        ? [['Periode', 'Peringkat Cabang', 'Peringkat Keseluruhan', 'Hasil Akhir', 'Status Kelulusan']]
        : [
            [
              'Periode',
              'Peringkat',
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
      body: isLearnerSide
        ? competencyRows.map((row) => [
            row.periodLabel,
            `#${row.branchRanking ?? row.ranking}`,
            `#${row.ranking}`,
            (row.finalScore ?? row.totalNilai).toFixed(3),
            row.statusKelulusan || '-',
          ])
        : competencyRows.map((row) => {
            const totalSkd =
              row.skdTotal ??
              (row.twk !== undefined ||
              row.tiu !== undefined ||
              row.tkp !== undefined
                ? (row.twk ?? 0) + (row.tiu ?? 0) + (row.tkp ?? 0)
                : undefined);
            return [
              row.periodLabel,
              `Cabang #${row.branchRanking ?? row.ranking}\nSemua #${row.ranking}`,
              row.twk !== undefined && row.twk > 0 ? String(row.twk) : '-',
              row.tiu !== undefined && row.tiu > 0 ? String(row.tiu) : '-',
              row.tkp !== undefined && row.tkp > 0 ? String(row.tkp) : '-',
              totalSkd !== undefined ? String(totalSkd) : '-',
              row.kesehatan || '-',
              row.psikotes || '-',
              row.kebugaran !== undefined ? row.kebugaran.toFixed(2) : '-',
              row.wawancara !== undefined ? row.wawancara.toFixed(2) : '-',
              (row.finalScore ?? row.totalNilai).toFixed(3),
              row.statusKelulusan || '-',
            ];
          }),
      theme: 'grid',
      styles: {
        fontSize: isLearnerSide ? 8.8 : 7.8,
        cellPadding: isLearnerSide ? 2.4 : 2.0,
        halign: 'center',
        valign: 'middle',
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        textColor: [30, 41, 59],
      },
      bodyStyles: {
        fillColor: undefined,
      },
      columnStyles: isLearnerSide
        ? {
            0: { halign: 'left', fontStyle: 'bold' },
            1: { fontStyle: 'bold', textColor: [13, 148, 136] },
            2: { fontStyle: 'bold', textColor: [15, 76, 129] },
            3: { fontStyle: 'bold', textColor: [15, 76, 129] },
          }
        : {
            0: { halign: 'left', fontStyle: 'bold' },
            1: { fontSize: 6.8, fontStyle: 'bold', textColor: [15, 76, 129] },
            7: { fontStyle: 'bold', textColor: [15, 76, 129] },
          },
      headStyles: {
        fillColor: [13, 148, 136],
        textColor: 255,
        fontStyle: 'bold',
      },
      margin: { left: 14, right: 14 },
      willDrawPage: (data) => {
        ensurePageWatermark(data.pageNumber);
      },
    });

    currentY =
      ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
        ?.finalY || currentY + 24) + 5;

    // Competency Line Charts (Always included — role-aware!)
    if (isLearnerSide) {
      currentY = drawLineChartSection({
        doc,
        title:
          competencyRows.length > 1
            ? `Grafik Garis Hasil Akhir ${compLabel} (${competencyRows[0].periodLabel} – ${focusComp?.periodLabel || '-'})`
            : `Grafik Garis Hasil Akhir ${compLabel} (${focusComp?.periodLabel || '-'})`,
        xLabels: competencyRows.map((item) => item.periodLabel),
        series: [
          {
            name: 'Hasil Akhir',
            color: [13, 148, 136],
            values: competencyRows.map((item) => item.finalScore ?? item.totalNilai),
            decimals: 3,
            showLabels: true,
          },
        ],
        yMax: 100,
        currentY,
        pageWidth,
        pageHeight,
        ensurePageWatermark,
      });
    } else if (focusComp) {
      if (competencyRows.length > 1) {
        currentY = drawLineChartSection({
          doc,
          title: `Grafik Garis Nilai Akhir ${compLabel} (${competencyRows[0].periodLabel} – ${focusComp.periodLabel})`,
          xLabels: competencyRows.map((item) => item.periodLabel),
          series: [
            {
              name: 'Hasil Akhir',
              color: [13, 148, 136],
              values: competencyRows.map((item) => item.finalScore ?? item.totalNilai),
              decimals: 3,
              showLabels: true,
            },
          ],
          yMax: 100,
          currentY,
          pageWidth,
          pageHeight,
          ensurePageWatermark,
        });
      }

      const getCompSkdTotal = (row: Assessment) =>
        row.skdTotal ?? (row.twk ?? 0) + (row.tiu ?? 0) + (row.tkp ?? 0);
      const comparePrevComp = scope === 'all' ? prevComp : undefined;
      const compBreakdownSeries: PdfLineSeries[] = [];
      if (comparePrevComp) {
        compBreakdownSeries.push({
          name: comparePrevComp.periodLabel,
          color: [148, 163, 184],
          values: [
            getCompSkdTotal(comparePrevComp),
            comparePrevComp.kebugaran ?? 0,
            comparePrevComp.wawancara ?? 0,
            comparePrevComp.finalScore ?? comparePrevComp.totalNilai,
          ],
          dashed: true,
          decimals: 2,
          showLabels: false,
        });
      }
      compBreakdownSeries.push({
        name: focusComp.periodLabel,
        color: [15, 76, 129],
        values: [
          getCompSkdTotal(focusComp),
          focusComp.kebugaran ?? 0,
          focusComp.wawancara ?? 0,
          focusComp.finalScore ?? focusComp.totalNilai,
        ],
        decimals: 2,
        showLabels: true,
      });

      currentY = drawLineChartSection({
        doc,
        title: comparePrevComp
          ? `Grafik Garis Komponen Seleksi ${compLabel} (${focusComp.periodLabel} vs ${comparePrevComp.periodLabel})`
          : `Grafik Garis Komponen Seleksi ${compLabel} (${focusComp.periodLabel})`,
        xLabels: ['Total SKD', 'Kebugaran', 'Wawancara', 'Nilai Akhir'],
        series: compBreakdownSeries,
        yMax: 550,
        currentY,
        pageWidth,
        pageHeight,
        ensurePageWatermark,
      });
    }
  }

  // Teacher Evaluation Notes (combine distinct notes in focus period if both Kesamaptaan & Psikotes exist)
  const focusPeriodNotes = focusAssessment
    ? Array.from(
        new Set(
          displayedAssessments
            .filter(
              (a) =>
                a.period === focusAssessment.period &&
                typeof a.teacherNotes === 'string' &&
                a.teacherNotes.trim().length > 0
            )
            .map((a) => a.teacherNotes!.trim())
        )
      )
    : [];
  const notes =
    focusPeriodNotes.join('\n') ||
    focusAssessment?.teacherNotes ||
    'Pertahankan kedisiplinan latihan fisik rutin dan pemantapan materi tes akademik sesuai target kelulusan.';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const splitNotes = doc.splitTextToSize(notes, pageWidth - 36);
  const notesBoxH = Math.max(14, splitNotes.length * 4.2 + 6.5);

  if (currentY + notesBoxH + 38 > pageHeight - 14) {
    doc.addPage();
    ensurePageWatermark(doc.getNumberOfPages());
    currentY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 76, 129);
  doc.text('Catatan Evaluasi Pembina & Pengajar', 14, currentY);
  currentY += 3.5;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(14, currentY, pageWidth - 28, notesBoxH, 2, 2, 'S');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text(splitNotes, 18, currentY + 5.5);
  currentY += notesBoxH + 6;

  // Official Signature Block
  if (currentY > pageHeight - 44) {
    doc.addPage();
    ensurePageWatermark(doc.getNumberOfPages());
    currentY = 20;
  }

  const sigRightX = pageWidth - 14;
  const sigLeftX = pageWidth - 94;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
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
  doc.text('Kepala Lembaga Bintang Cendekia', sigLeftX, currentY + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  const headmasterName = 'KRT. WIJANARKO YUDHA PRADANA, S.Psi., M.Pd.';
  doc.text(headmasterName, sigRightX, currentY + 25, { align: 'right' });
  const nameW = doc.getTextWidth(headmasterName);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.line(sigRightX - nameW, currentY + 26.3, sigRightX, currentY + 26.3);

  const endPage = doc.getNumberOfPages();
  return { digest, startPage, endPage };
}

export async function generateStudentReportPdf(
  student: Student,
  assessments: Assessment[],
  selectedPeriod?: string,
  scope: ReportExportScope = 'all',
  roleView: UserRole = 'admin'
): Promise<{ doc: jsPDF; fileName: string; digest: string }> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { headerLogoPng, watermarkPng } = await renderBrandAssetsForPdf();

  const ctx: StudentPdfBuildContext = {
    doc,
    pageWidth,
    pageHeight,
    headerLogoPng,
    watermarkPng,
    watermarkedPages: new Set<number>(),
  };

  const { digest } = await appendStudentReportToDoc(
    ctx,
    student,
    assessments,
    selectedPeriod,
    scope,
    roleView
  );

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Dokumen Resmi Rapot Bintang Cendikia (A4) · Terenkripsi & Terverifikasi SHA-256 (${digest})`,
      14,
      pageHeight - 10
    );
    doc.text(`Halaman ${p} / ${totalPages}`, pageWidth - 14, pageHeight - 10, {
      align: 'right',
    });
  }

  const allSorted = [...assessments].sort((a, b) =>
    a.period.localeCompare(b.period)
  );
  const focusAssessment =
    (selectedPeriod
      ? allSorted.find((a) => a.period === selectedPeriod)
      : undefined) || allSorted[allSorted.length - 1];

  const safeName = student.name.replace(/[^a-zA-Z0-9]+/g, '_');
  const periodSlug =
    scope === 'monthly'
      ? focusAssessment?.period || 'Bulan'
      : scope === 'all_months'
      ? 'Semua_Bulan'
      : '3_Bulan_Terakhir';
  const fileName = `Rapot_Bintang_Cendekia_${safeName}_${periodSlug}.pdf`;

  return { doc, fileName, digest };
}

export async function generateStudentMultiMonthPdfs(
  student: Student,
  assessments: Assessment[],
  selectedPeriods: string[],
  mode: MultiMonthDownloadMode = 'merged',
  roleView: UserRole = 'admin'
): Promise<Array<{ doc: jsPDF; fileName: string; period: string; periodLabel: string }>> {
  const sortedAssessments = [...assessments].sort((a, b) =>
    a.period.localeCompare(b.period)
  );
  const availablePeriods = Array.from(
    new Set(sortedAssessments.map((a) => a.period))
  );
  const chosenSet = new Set(selectedPeriods);
  const targetPeriods = (
    chosenSet.size > 0
      ? availablePeriods.filter((p) => chosenSet.has(p))
      : availablePeriods
  ).sort((a, b) => a.localeCompare(b));

  if (targetPeriods.length === 0) {
    const single = await generateStudentReportPdf(
      student,
      sortedAssessments,
      undefined,
      'monthly',
      roleView
    );
    return [
      {
        doc: single.doc,
        fileName: single.fileName,
        period: 'all',
        periodLabel: 'Semua Bulan',
      },
    ];
  }

  if (mode === 'separate') {
    const outputs: Array<{
      doc: jsPDF;
      fileName: string;
      period: string;
      periodLabel: string;
    }> = [];
    for (const period of targetPeriods) {
      const match = sortedAssessments.find((a) => a.period === period);
      const { doc, fileName } = await generateStudentReportPdf(
        student,
        sortedAssessments,
        period,
        'monthly',
        roleView
      );
      outputs.push({
        doc,
        fileName,
        period,
        periodLabel: match?.periodLabel || period,
      });
    }
    return outputs;
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { headerLogoPng, watermarkPng } = await renderBrandAssetsForPdf();

  const ctx: StudentPdfBuildContext = {
    doc,
    pageWidth,
    pageHeight,
    headerLogoPng,
    watermarkPng,
    watermarkedPages: new Set<number>(),
  };

  const pageDigestMap = new Map<number, string>();

  for (let i = 0; i < targetPeriods.length; i++) {
    if (i > 0) {
      doc.addPage();
    }
    const period = targetPeriods[i];
    const { digest, startPage, endPage } = await appendStudentReportToDoc(
      ctx,
      student,
      sortedAssessments,
      period,
      'monthly',
      roleView
    );
    for (let p = startPage; p <= endPage; p++) {
      pageDigestMap.set(p, digest);
    }
  }

  const totalPages = doc.getNumberOfPages();
  const monthCountLabel =
    targetPeriods.length === availablePeriods.length
      ? `Semua Bulan (${targetPeriods.length} Periode)`
      : `${targetPeriods.length} Bulan Terpilih`;

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const pageDigest = pageDigestMap.get(p) || 'VERIFIED';
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Dokumen Resmi Rapot Bintang Cendikia (A4) · ${monthCountLabel} · SHA-256 (${pageDigest})`,
      14,
      pageHeight - 10
    );
    doc.text(`Halaman ${p} / ${totalPages}`, pageWidth - 14, pageHeight - 10, {
      align: 'right',
    });
  }

  const safeName = student.name.replace(/[^a-zA-Z0-9]+/g, '_');
  const slug =
    targetPeriods.length === availablePeriods.length
      ? 'Semua_Bulan'
      : `${targetPeriods.length}_Bulan_Terpilih`;
  const fileName = `Rapot_Bintang_Cendekia_${safeName}_${slug}.pdf`;

  return [
    {
      doc,
      fileName,
      period: targetPeriods.join(','),
      periodLabel: monthCountLabel,
    },
  ];
}

export async function generateBulkStudentReportsPdf(
  entries: { student: Student; assessments: Assessment[] }[],
  selectedPeriod?: string,
  scope: ReportExportScope = 'all',
  roleView: UserRole = 'admin',
  labelSlug = 'Semua_Peserta'
): Promise<{ doc: jsPDF; fileName: string; studentCount: number }> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { headerLogoPng, watermarkPng } = await renderBrandAssetsForPdf();

  const ctx: StudentPdfBuildContext = {
    doc,
    pageWidth,
    pageHeight,
    headerLogoPng,
    watermarkPng,
    watermarkedPages: new Set<number>(),
  };

  const pageDigestMap = new Map<number, string>();

  for (let i = 0; i < entries.length; i++) {
    if (i > 0) {
      doc.addPage();
    }
    const { student, assessments } = entries[i];
    const { digest, startPage, endPage } = await appendStudentReportToDoc(
      ctx,
      student,
      assessments,
      selectedPeriod,
      scope,
      roleView
    );
    for (let p = startPage; p <= endPage; p++) {
      pageDigestMap.set(p, digest);
    }
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const pageDigest = pageDigestMap.get(p) || 'VERIFIED';
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Bundel Resmi Rapot Bintang Cendikia · Verifikasi SHA-256 (${pageDigest})`,
      14,
      pageHeight - 10
    );
    doc.text(`Halaman ${p} / ${totalPages}`, pageWidth - 14, pageHeight - 10, {
      align: 'right',
    });
  }

  const safeSlug = labelSlug.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const fileName = `Bundel_Rapot_Grafik_Bintang_Cendikia_${safeSlug}.pdf`;
  return { doc, fileName, studentCount: entries.length };
}

async function renderPhotoJpegForPdf(
  photoDataUrl: string
): Promise<string | null> {
  if (
    !photoDataUrl ||
    typeof document === 'undefined' ||
    typeof Image === 'undefined'
  ) {
    return null;
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const timer = window.setTimeout(() => finish(null), 4000);

    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const isSvg = photoDataUrl.startsWith('data:image/svg+xml');
          const targetW = isSvg ? 360 : img.naturalWidth || 360;
          const targetH = isSvg ? 480 : img.naturalHeight || 480;
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            finish(null);
            return;
          }
          ctx.fillStyle = '#C81E1E';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          finish(canvas.toDataURL('image/jpeg', 0.92));
        } catch {
          finish(null);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        finish(null);
      };
      img.src = photoDataUrl;
    } catch {
      window.clearTimeout(timer);
      finish(null);
    }
  });
}

const REG_STATUS_LABELS: Record<StudentRegistration['status'], string> = {
  BARU: 'Baru Masuk',
  DITERIMA: 'Diterima',
  CADANGAN: 'Cadangan',
  DITOLAK: 'Ditolak',
};

export async function generateRegistrationBiodataPdf(
  reg: StudentRegistration,
  formFields: RegistrationFieldConfig[] = []
): Promise<{ fileName: string; digest: string }> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const [{ headerLogoPng, watermarkPng }, photoJpeg] = await Promise.all([
    renderBrandAssetsForPdf(),
    renderPhotoJpegForPdf(reg.photoDataUrl),
  ]);

  const ctx: StudentPdfBuildContext = {
    doc,
    pageWidth,
    pageHeight,
    headerLogoPng,
    watermarkPng,
    watermarkedPages: new Set<number>(),
  };
  const ensurePageWatermark = (pageNumber: number) =>
    ensurePageWatermarkOnDoc(ctx, pageNumber);

  ensurePageWatermark(1);

  const signaturePayload = `BIODATA|${reg.id}|${reg.nid || '-'}|${reg.fullName}|${reg.program}|${reg.gender}`;
  const fullHash = await sha256Hex(signaturePayload);
  const digest = fullHash.slice(0, 16).toUpperCase();

  // Official Header Banner
  doc.setFillColor(15, 76, 129); // #0F4C81
  doc.rect(0, 0, pageWidth, 34, 'F');

  drawPdfHeaderLogoBadge(doc, headerLogoPng);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.text('LEMBAGA BIMBINGAN BELAJAR BINTANG CENDEKIA', 38.5, 13.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.text(
    'Bimbingan Belajar TNI, POLRI, Kedinasan, CPNS, PPPK & BUMN  |  Telp. 0822 3470 8236',
    38.5,
    19.8
  );
  doc.setFontSize(8.5);
  doc.text(
    'FORMULIR BIODATA CALON SISWA · DOKUMEN PENDAFTARAN RESMI',
    38.5,
    26.2
  );

  // Top Summary Card + Embedded 4x6 Photo
  const photoW = 30;
  const photoH = 40;
  const photoX = pageWidth - 14 - photoW;
  const photoY = 40;

  doc.setFillColor(200, 30, 30);
  doc.rect(photoX, photoY, photoW, photoH, 'F');
  doc.setDrawColor(185, 28, 28);
  doc.setLineWidth(0.5);
  doc.rect(photoX, photoY, photoW, photoH, 'S');

  if (photoJpeg) {
    doc.addImage(
      photoJpeg,
      'JPEG',
      photoX + 0.6,
      photoY + 0.6,
      photoW - 1.2,
      photoH - 1.2
    );
  } else {
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('PAS PHOTO\n4 x 6\nMERAH', photoX + photoW / 2, photoY + 17, {
      align: 'center',
    });
  }
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('Pas Photo 4x6 Merah', photoX + photoW / 2, photoY + photoH + 4, {
    align: 'center',
  });

  // Left Identity Summary next to Photo
  const summaryW = photoX - 18;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(14, 40, summaryW, 40, 2, 2, 'FD');

  doc.setTextColor(15, 76, 129);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  const nameLines = doc.splitTextToSize(
    (reg.fullName || '(TANPA NAMA)').toUpperCase(),
    summaryW - 10
  );
  doc.text(nameLines.slice(0, 2), 19, 48.5);

  const rawDate = reg.registeredAtIso || (typeof reg.createdAt === 'string' ? reg.createdAt : '');
  const formattedDate = rawDate
    ? new Date(rawDate).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : '-';

  const metaTopY = nameLines.length > 1 ? 58 : 55;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `NID: ${reg.nid || '-'}${reg.registrationOrder ? ` (Pendaftaran ke-${reg.registrationOrder})` : ''}`,
    19,
    metaTopY
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  doc.setTextColor(51, 65, 85);
  doc.text(`No. Registrasi : ${reg.id}`, 19, metaTopY + 5.5);
  doc.text(
    `Program / Kat. : ${reg.program} · ${reg.gender} · ${reg.branchName || 'Sekretariat Pusat'}`,
    19,
    metaTopY + 10.5
  );
  doc.text(
    `Status Berkas  : ${REG_STATUS_LABELS[reg.status] || reg.status}   |   Tanggal Daftar: ${formattedDate}`,
    19,
    metaTopY + 15.5
  );

  let currentY = 88;

  const schoolStatusText =
    reg.schoolStatus === 'LULUS'
      ? 'Sudah Lulus'
      : reg.schoolStatus === 'MASIH_SEKOLAH'
      ? 'Masih Sekolah'
      : '-';

  // Section I: Identitas Pribadi & Keluarga
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 76, 129);
  doc.text('A. DATA PRIBADI, KONTAK & KELUARGA', 14, currentY);

  autoTable(doc, {
    startY: currentY + 2.5,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: {
      fontSize: 8.6,
      cellPadding: 2.3,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: {
        cellWidth: 52,
        fontStyle: 'bold',
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
      },
      1: { cellWidth: 'auto' },
    },
    body: (() => {
      const birthSplit = splitBirthPlaceDate(reg);
      return [
        ['Cabang Bimbel', reg.branchName || 'Sekretariat Pusat'],
        ['Nama Lengkap', reg.fullName || '-'],
        ['Tempat Lahir', birthSplit.birthPlace],
        ['Tanggal Lahir', birthSplit.birthDateDisplay],
      ['Suku / Agama', `${reg.ethnicity || '-'} / ${reg.religion || '-'}`],
      ['No. HP Siswa', reg.phone || '-'],
      ['Nomor Telepon Orang Tua', reg.parentPhone || '-'],
      ['Alamat Email', reg.email || '-'],
      ['Alamat Lengkap', reg.address || '-'],
      [
        'Status Pendidikan',
        `${schoolStatusText}${reg.schoolDetail ? ` (${reg.schoolDetail})` : ''}`,
      ],
      [
        'Nama Ayah & Pekerjaan',
        `${reg.fatherName || '-'} (${reg.fatherJob || '-'})`,
      ],
      [
        'Nama Ibu & Pekerjaan',
        `${reg.motherName || '-'} (${reg.motherJob || '-'})`,
      ],
        ['Nama Saudara', reg.siblingNames || '-'],
        ['Tahu Bimbel Dari', reg.referralSource || '-'],
      ];
    })(),
    didDrawPage: (data) => {
      ensurePageWatermark(data.pageNumber);
    },
  });

  currentY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY || currentY + 60) + 7;

  // Section II: Riwayat Pendidikan
  if (currentY > pageHeight - 55) {
    doc.addPage();
    ensurePageWatermark(doc.getNumberOfPages());
    currentY = 20;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 76, 129);
  doc.text('B. RIWAYAT PENDIDIKAN FORMAL', 14, currentY);

  autoTable(doc, {
    startY: currentY + 2.5,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    headStyles: {
      fillColor: [15, 76, 129],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    styles: {
      fontSize: 8.5,
      cellPadding: 2.3,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { cellWidth: 28, fontStyle: 'bold' },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 34, halign: 'center' },
    },
    head: [['Jenjang', 'Nama Sekolah / Perguruan Tinggi', 'Tahun']],
    body: [
      ['SD', reg.educationHistory?.sd || '-', reg.educationHistory?.sdYear || '-'],
      ['SMP', reg.educationHistory?.smp || '-', reg.educationHistory?.smpYear || '-'],
      ['SMA / SMK', reg.educationHistory?.sma || '-', reg.educationHistory?.smaYear || '-'],
      ['Perguruan Tinggi', reg.educationHistory?.pt || '-', reg.educationHistory?.ptYear || '-'],
    ],
    didDrawPage: (data) => {
      ensurePageWatermark(data.pageNumber);
    },
  });

  currentY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY || currentY + 40) + 7;

  // Section III: Kursus & Prestasi
  if (currentY > pageHeight - 45) {
    doc.addPage();
    ensurePageWatermark(doc.getNumberOfPages());
    currentY = 20;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 76, 129);
  doc.text('C. KURSUS / PELATIHAN & PRESTASI', 14, currentY);

  const coursesText =
    reg.courses && reg.courses.length > 0
      ? reg.courses.map((item, idx) => `${idx + 1}. ${item}`).join('\n')
      : '-';
  const achievementsText =
    reg.achievements && reg.achievements.length > 0
      ? reg.achievements.map((item, idx) => `${idx + 1}. ${item}`).join('\n')
      : '-';

  const extraRows: [string, string][] = [
    ['Kursus / Pelatihan', coursesText],
    ['Prestasi', achievementsText],
  ];

  const customEntries = Object.entries(reg.customFields || {}).filter(
    ([, val]) => val !== undefined && val !== ''
  );
  if (customEntries.length > 0) {
    customEntries.forEach(([key, val]) => {
      const matched = formFields.find((f) => f.key === key);
      extraRows.push([matched?.label || key, String(val)]);
    });
  }

  if (reg.adminNotes && reg.adminNotes.trim()) {
    extraRows.push(['Catatan Admin / Pembina', reg.adminNotes.trim()]);
  }

  autoTable(doc, {
    startY: currentY + 2.5,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.3,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: {
        cellWidth: 52,
        fontStyle: 'bold',
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
      },
      1: { cellWidth: 'auto' },
    },
    body: extraRows,
    didDrawPage: (data) => {
      ensurePageWatermark(data.pageNumber);
    },
  });

  currentY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY || currentY + 35) + 10;

  // Signature Block
  if (currentY > pageHeight - 44) {
    doc.addPage();
    ensurePageWatermark(doc.getNumberOfPages());
    currentY = 24;
  }

  const printedDate = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Calon Siswa / Orang Tua Wali,', 22, currentY);
  doc.text(`Dicetak pada ${printedDate}`, pageWidth - 22, currentY - 4.5, {
    align: 'right',
  });
  doc.text('Admin / Pembina Bintang Cendekia,', pageWidth - 22, currentY, {
    align: 'right',
  });

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(reg.fullName || '_______________________', 22, currentY + 18);
  doc.text('_______________________', pageWidth - 22, currentY + 18, {
    align: 'right',
  });

  // Footer across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Dokumen Resmi Biodata Siswa · Bimbel Bintang Cendekia · Verifikasi SHA-256 (${digest})`,
      14,
      pageHeight - 10
    );
    doc.text(`Halaman ${p} / ${totalPages}`, pageWidth - 14, pageHeight - 10, {
      align: 'right',
    });
  }

  const safeName = (reg.fullName || 'Calon_Siswa')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  const safeNid = (reg.nid || reg.id || 'NID').replace(/[^a-zA-Z0-9-_]+/g, '');
  const fileName = `Biodata_${safeName || 'Siswa'}_${safeNid}.pdf`;
  doc.save(fileName);
  return { fileName, digest };
}

const PAYMENT_CAT_LABELS: Record<StudentPayment['category'], string> = {
  PENDAFTARAN: 'Biaya Pendaftaran',
  PAKET_BIMBEL: 'Paket Bimbingan Belajar',
  SPP_BULANAN: 'Iuran / SPP Bulanan',
  SERAGAM_PERLENGKAPAN: 'Seragam & Perlengkapan',
  TRYOUT_SELEKSI: 'Tryout & Simulasi Seleksi',
  LAINNYA: 'Administrasi Lainnya',
};

const PAYMENT_METHOD_LABELS: Record<StudentPayment['paymentMethod'], string> = {
  TRANSFER_BANK: 'Transfer Bank',
  TUNAI: 'Tunai (Sekretariat)',
  QRIS: 'QRIS',
  VA: 'Virtual Account',
};

const PAYMENT_STATUS_LABELS: Record<StudentPayment['status'], string> = {
  LUNAS: 'LUNAS',
  CICILAN: 'CICILAN / SEBAGIAN',
  BELUM_BAYAR: 'BELUM BAYAR',
};

export async function generatePaymentReceiptPdf(
  payment: StudentPayment
): Promise<{ fileName: string; digest: string }> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { headerLogoPng, watermarkPng } = await renderBrandAssetsForPdf();

  const ctx: StudentPdfBuildContext = {
    doc,
    pageWidth,
    pageHeight,
    headerLogoPng,
    watermarkPng,
    watermarkedPages: new Set<number>(),
  };
  const ensurePageWatermark = (pageNumber: number) =>
    ensurePageWatermarkOnDoc(ctx, pageNumber);

  ensurePageWatermark(1);

  const signaturePayload = `PAYMENT|${payment.id}|${payment.invoiceNo}|${payment.studentId}|${payment.totalAmount}|${payment.paidAmount}|${payment.status}`;
  const fullHash = await sha256Hex(signaturePayload);
  const digest = fullHash.slice(0, 16).toUpperCase();

  // Header Banner
  doc.setFillColor(15, 76, 129);
  doc.rect(0, 0, pageWidth, 34, 'F');

  drawPdfHeaderLogoBadge(doc, headerLogoPng);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.text('LEMBAGA BIMBINGAN BELAJAR BINTANG CENDEKIA', 38.5, 13.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.text(
    'Administrasi Keuangan & Pembayaran Peserta Didik  |  Telp. 0822 3470 8236',
    38.5,
    19.8
  );
  doc.setFontSize(8.5);
  doc.text(
    'KWITANSI RESMI PEMBAYARAN & BUKTI TAGIHAN ADMINISTRASI',
    38.5,
    26.2
  );

  // Invoice Summary Card + Status Badge
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(14, 41, pageWidth - 28, 30, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 76, 129);
  doc.text(`No. Invoice: ${payment.invoiceNo}`, 19, 49);

  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(payment.studentName.toUpperCase(), 19, 56.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `NID: ${payment.nid || '-'}  ·  Program: ${payment.program}  ·  Periode: ${payment.period || '-'}`,
    19,
    63.5
  );

  const badgeColors: Record<StudentPayment['status'], [number, number, number]> = {
    LUNAS: [15, 118, 110],
    CICILAN: [180, 83, 9],
    BELUM_BAYAR: [190, 18, 60],
  };
  const badgeColor = badgeColors[payment.status];
  doc.setFillColor(badgeColor[0], badgeColor[1], badgeColor[2]);
  doc.roundedRect(pageWidth - 62, 46, 43, 10, 1.5, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(PAYMENT_STATUS_LABELS[payment.status], pageWidth - 40.5, 52.3, {
    align: 'center',
  });

  // Billing Detail Table
  let currentY = 79;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 76, 129);
  doc.text('A. RINCIAN TAGIHAN & STATUS PEMBAYARAN', 14, currentY);

  autoTable(doc, {
    startY: currentY + 3,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: {
      fontSize: 9,
      cellPadding: 2.8,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: {
        cellWidth: 58,
        fontStyle: 'bold',
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
      },
      1: { cellWidth: 'auto' },
    },
    body: [
      ['Kategori Biaya', PAYMENT_CAT_LABELS[payment.category] || payment.category],
      ['Nama Tagihan / Program', payment.title],
      ['Total Tagihan', formatRupiah(payment.totalAmount)],
      ['Sudah Dibayar', formatRupiah(payment.paidAmount)],
      ['Sisa Tagihan', formatRupiah(payment.remainingAmount)],
      [
        'Metode Pembayaran Terakhir',
        PAYMENT_METHOD_LABELS[payment.paymentMethod] || payment.paymentMethod,
      ],
      ['Batas Jatuh Tempo', payment.dueDate || '-'],
      ['Tanggal Bayar Terakhir', payment.paidDate || '-'],
      ['Catatan Administrasi', payment.paymentNotes || '-'],
    ],
    didDrawPage: (data) => ensurePageWatermark(data.pageNumber),
  });

  currentY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY || currentY + 60) + 9;

  // Installment History Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 76, 129);
  doc.text('B. RIWAYAT ANGSURAN / TRANSAKSI TERCATAT', 14, currentY);

  const logRows =
    payment.installmentLogs && payment.installmentLogs.length > 0
      ? payment.installmentLogs.map((entry, idx) => [String(idx + 1), entry])
      : [['-', 'Belum ada transaksi pembayaran yang tercatat.']];

  autoTable(doc, {
    startY: currentY + 3,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    headStyles: {
      fillColor: [15, 76, 129],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.8,
    },
    styles: {
      fontSize: 8.6,
      cellPadding: 2.5,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 'auto' },
    },
    head: [['No', 'Rincian Pembayaran (Tanggal | Nominal | Metode | Keterangan)']],
    body: logRows,
    didDrawPage: (data) => ensurePageWatermark(data.pageNumber),
  });

  currentY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY || currentY + 35) + 12;

  if (currentY > pageHeight - 42) {
    doc.addPage();
    ensurePageWatermark(doc.getNumberOfPages());
    currentY = 24;
  }

  const printedDate = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Siswa / Orang Tua Wali,', 22, currentY);
  doc.text(`Dicetak pada ${printedDate}`, pageWidth - 22, currentY - 4.5, {
    align: 'right',
  });
  doc.text('Bendahara / Administrasi Bintang Cendekia,', pageWidth - 22, currentY, {
    align: 'right',
  });

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(payment.studentName, 22, currentY + 18);
  doc.text('Bagian Keuangan Resmi', pageWidth - 22, currentY + 18, {
    align: 'right',
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Kwitansi Resmi Bimbel Bintang Cendekia · Verifikasi SHA-256 (${digest})`,
      14,
      pageHeight - 10
    );
    doc.text(`Halaman ${p} / ${totalPages}`, pageWidth - 14, pageHeight - 10, {
      align: 'right',
    });
  }

  const safeInvoice = payment.invoiceNo.replace(/[^a-zA-Z0-9-_]+/g, '_');
  const safeName = payment.studentName
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .slice(0, 32);
  const fileName = `Kwitansi_${safeInvoice}_${safeName}.pdf`;
  doc.save(fileName);
  return { fileName, digest };
}

export async function exportTeamItGuidePdf(
  sections: GuideSection[]
): Promise<string> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { headerLogoPng, watermarkPng } = await renderBrandAssetsForPdf();

  const watermarkedPages = new Set<number>();
  const ensurePageWatermark = (pageNumber: number) => {
    if (!watermarkPng || watermarkedPages.has(pageNumber)) return;
    watermarkedPages.add(pageNumber);
    const wmSize = 104;
    doc.addImage(
      watermarkPng,
      'PNG',
      (pageWidth - wmSize) / 2,
      (pageHeight - wmSize) / 2 + 12,
      wmSize,
      wmSize
    );
  };

  ensurePageWatermark(1);

  // Header Banner
  doc.setFillColor(15, 76, 129);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFillColor(15, 118, 110);
  doc.rect(0, 34, pageWidth, 2.2, 'F');

  drawPdfHeaderLogoBadge(doc, headerLogoPng);

  const textLeft = 38.5;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('PANDUAN OPERASIONAL TEAM IT', textLeft, 14.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    'Portal Rapot Bintang Cendikia · TNI, POLRI, Kedinasan, CPNS, PPPK & BUMN',
    textLeft,
    21
  );

  const printedDate = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  doc.setFontSize(8.2);
  doc.text(`Pembaruan Dokumen: ${printedDate}`, textLeft, 27.5);

  let currentY = 44;
  const maxContentW = pageWidth - 28;

  const ensureSpace = (neededHeight: number) => {
    if (currentY + neededHeight > pageHeight - 18) {
      doc.addPage();
      ensurePageWatermark(doc.getNumberOfPages());
      currentY = 18;
    }
  };

  sections.forEach((sec, secIdx) => {
    ensureSpace(26);

    // Chapter pill-free header bar
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(14, currentY, maxContentW, 11.5, 1.5, 1.5, 'F');
    doc.setFillColor(15, 76, 129);
    doc.rect(14, currentY, 2.2, 11.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 76, 129);
    doc.text(`${sec.chapter.toUpperCase()} · ${sec.title}`, 19, currentY + 7.4);
    currentY += 15;

    // Summary
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    const summaryLines = doc.splitTextToSize(sec.summary, maxContentW) as string[];
    ensureSpace(summaryLines.length * 4.5 + 4);
    doc.text(summaryLines, 14, currentY);
    currentY += summaryLines.length * 4.5 + 3.5;

    // Numbered steps
    sec.steps.forEach((step, idx) => {
      const stepLines = doc.splitTextToSize(step, maxContentW - 8) as string[];
      ensureSpace(stepLines.length * 4.4 + 2.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 76, 129);
      doc.text(`${idx + 1}.`, 14.5, currentY);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      doc.text(stepLines, 21, currentY);
      currentY += stepLines.length * 4.4 + 2;
    });

    // Optional Table
    if (sec.table) {
      ensureSpace(24);
      autoTable(doc, {
        startY: currentY + 1.5,
        margin: { left: 14, right: 14 },
        theme: 'grid',
        headStyles: {
          fillColor: [15, 76, 129],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8.5,
        },
        styles: {
          fontSize: 8.2,
          cellPadding: 2.3,
          textColor: [30, 41, 59],
          lineColor: [203, 213, 225],
          lineWidth: 0.25,
          overflow: 'linebreak',
        },
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 42 },
        },
        head: [sec.table.headers],
        body: sec.table.rows,
        didDrawPage: (data) => ensurePageWatermark(data.pageNumber),
      });

      currentY =
        ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
          ?.finalY || currentY + 25) + 5;
    }

    // Optional Notes
    if (sec.notes && sec.notes.length > 0) {
      sec.notes.forEach((note) => {
        const noteText = `Catatan: ${note}`;
        const noteLines = doc.splitTextToSize(noteText, maxContentW - 6) as string[];
        const boxH = noteLines.length * 4.2 + 4.5;
        ensureSpace(boxH + 3);
        doc.setFillColor(254, 252, 232);
        doc.setDrawColor(253, 224, 71);
        doc.roundedRect(14, currentY, maxContentW, boxH, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.3);
        doc.setTextColor(120, 53, 15);
        doc.text(noteLines, 17, currentY + 4.8);
        currentY += boxH + 4;
      });
    }

    if (secIdx < sections.length - 1) {
      currentY += 4;
    }
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Panduan Resmi Team IT · Lembaga Bimbingan Belajar Bintang Cendekia',
      14,
      pageHeight - 9
    );
    doc.text(`Halaman ${p} / ${totalPages}`, pageWidth - 14, pageHeight - 9, {
      align: 'right',
    });
  }

  const fileName = 'Panduan_Team_IT_Rapot_Bintang_Cendikia.pdf';
  doc.save(fileName);
  return fileName;
}
