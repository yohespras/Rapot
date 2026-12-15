import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  SiteConfigData,
  Student,
  TemporaryAccount,
  TemporaryAccountCredentialExport,
  UserRole,
} from '../types';
import {
  PRIMARY_BRANCH_ID,
  PRIMARY_BRANCH_LABEL,
  resolveBranchSelection,
  resolveStudentBranch,
} from './branches';
import { getStudentNid } from './nid';
import {
  drawPdfHeaderLogoBadge,
  renderBrandAssetsForPdf,
} from './pdfExport';

const ROLE_LABELS: Record<UserRole, string> = {
  team_it: 'Team IT',
  admin: 'Admin',
  bendahara: 'Bendahara',
  pengajar: 'Pengajar',
  murid: 'Murid',
  orang_tua: 'Orang Tua',
};

const FINANCE_LABELS: Record<string, string> = {
  none: 'Tidak Ada',
  view: 'Lihat Saja',
  manage: 'Kelola Penuh',
};

function sanitizeSheetName(raw: string): string {
  return (
    raw
      .replace(/[\\/?*[\]:]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 31) || 'Akun'
  );
}

function sanitizeFileSlug(raw: string): string {
  return (
    raw
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'Semua_Cabang'
  );
}

function formatExpiryLabel(expiresAt: string | null): string {
  if (!expiresAt) return 'Tanpa Batas';
  const ms = Date.parse(expiresAt);
  if (!Number.isFinite(ms)) return 'Tanpa Batas';
  if (ms <= Date.now()) {
    return `Kedaluwarsa (${new Date(ms).toLocaleDateString('id-ID')})`;
  }
  return new Date(ms).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTimeId(iso: string | null): string {
  if (!iso) return 'Belum Pernah';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '-';
  return new Date(ms).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function resolveTempAccountBranch(
  acc: Pick<TemporaryAccount, 'linkedStudentIds' | 'branchId' | 'branchName'>,
  studentMap: Map<string, Student>,
  siteConfig?: SiteConfigData | null
): { branchId: string; branchName: string } {
  for (const sid of acc.linkedStudentIds || []) {
    const stu = studentMap.get(sid);
    if (stu) {
      return resolveStudentBranch(stu, siteConfig);
    }
  }
  if (acc.branchId || acc.branchName) {
    return resolveBranchSelection(siteConfig, acc.branchId, acc.branchName);
  }
  return { branchId: PRIMARY_BRANCH_ID, branchName: PRIMARY_BRANCH_LABEL };
}

export interface NormalizedCredentialExportRow {
  account: TemporaryAccountCredentialExport;
  branchId: string;
  branchName: string;
  roleLabel: string;
  studentNames: string;
  studentNids: string;
  studentPrograms: string;
  passwordDisplay: string;
  statusLabel: string;
  expiryLabel: string;
  financeLabel: string;
  lastLoginLabel: string;
}

export function prepareCredentialExportRows(
  accounts: TemporaryAccountCredentialExport[],
  students: Student[],
  siteConfig: SiteConfigData | null | undefined,
  branchFilter: string
): {
  rows: NormalizedCredentialExportRow[];
  scopeLabel: string;
} {
  const studentMap = new Map(students.map((s) => [s.id, s]));

  const normalizedAll: NormalizedCredentialExportRow[] = accounts.map((acc) => {
    const resolvedBranch = resolveTempAccountBranch(acc, studentMap, siteConfig);
    const liveLinked = (acc.linkedStudentIds || [])
      .map((sid) => studentMap.get(sid))
      .filter((s): s is Student => Boolean(s));

    const studentNames =
      liveLinked.length > 0
        ? liveLinked.map((s) => s.name).join(', ')
        : acc.linkedStudents.map((s) => s.name).join(', ') || '-';
    const studentNids =
      liveLinked.length > 0
        ? liveLinked.map((s) => getStudentNid(s)).join(', ')
        : acc.linkedStudents
            .map((s) => s.nid || s.nis || '')
            .filter(Boolean)
            .join(', ') || '-';
    const studentPrograms =
      liveLinked.length > 0
        ? liveLinked.map((s) => s.program).join(', ')
        : acc.linkedStudents
            .map((s) => s.program || '')
            .filter(Boolean)
            .join(', ') || '-';

    const isExpired =
      Boolean(acc.expiresAt) &&
      Number.isFinite(Date.parse(acc.expiresAt || '')) &&
      Date.parse(acc.expiresAt || '') <= Date.now();

    const statusLabel =
      acc.status === 'disabled'
        ? 'Dinonaktifkan'
        : isExpired
        ? 'Kedaluwarsa'
        : 'Aktif';

    const passwordDisplay =
      acc.hasStoredPassword && acc.password
        ? acc.password
        : '(Perlu reset password)';

    return {
      account: acc,
      branchId: resolvedBranch.branchId,
      branchName: resolvedBranch.branchName,
      roleLabel: ROLE_LABELS[acc.role] || acc.role,
      studentNames,
      studentNids,
      studentPrograms,
      passwordDisplay,
      statusLabel,
      expiryLabel: formatExpiryLabel(acc.expiresAt),
      financeLabel: FINANCE_LABELS[acc.financeAccess] || acc.financeAccess,
      lastLoginLabel: formatDateTimeId(acc.lastLoginAt),
    };
  });

  const filtered =
    branchFilter && branchFilter !== 'ALL'
      ? normalizedAll.filter((r) => r.branchId === branchFilter)
      : normalizedAll;

  filtered.sort((a, b) => {
    const branchCmp = a.branchName.localeCompare(b.branchName, 'id');
    if (branchCmp !== 0) return branchCmp;
    const roleCmp = a.roleLabel.localeCompare(b.roleLabel, 'id');
    if (roleCmp !== 0) return roleCmp;
    return a.account.displayName.localeCompare(b.account.displayName, 'id');
  });

  const scopeLabel =
    branchFilter && branchFilter !== 'ALL'
      ? resolveBranchSelection(siteConfig, branchFilter).branchName
      : 'Keseluruhan (Semua Cabang)';

  return { rows: filtered, scopeLabel };
}

function buildCredentialSheetAoA(
  rows: NormalizedCredentialExportRow[],
  title: string,
  scopeLabel: string,
  portalLoginUrl: string
): (string | number)[][] {
  const aoa: (string | number)[][] = [
    ['LEMBAGA BIMBINGAN BELAJAR BINTANG CENDEKIA'],
    [title],
    [`Cakupan Cabang: ${scopeLabel} | Link Login Peserta: ${portalLoginUrl}`],
    [
      `Dicetak: ${new Date().toLocaleString('id-ID')} | Total Akun: ${rows.length}`,
    ],
    [],
    [
      'No',
      'Cabang',
      'Peran',
      'Nama Akun',
      'Siswa Tertaut',
      'NID',
      'Program',
      'Username',
      'Password',
      'Status',
      'Masa Berlaku',
      'Hak Akses Biaya',
      'Login Terakhir',
    ],
  ];

  rows.forEach((r, idx) => {
    aoa.push([
      idx + 1,
      r.branchName,
      r.roleLabel,
      r.account.displayName,
      r.studentNames,
      r.studentNids,
      r.studentPrograms,
      r.account.username,
      r.passwordDisplay,
      r.statusLabel,
      r.expiryLabel,
      r.financeLabel,
      r.lastLoginLabel,
    ]);
  });

  return aoa;
}

export function exportTempCredentialsToExcel(params: {
  accounts: TemporaryAccountCredentialExport[];
  students: Student[];
  siteConfig?: SiteConfigData | null;
  branchFilter: string;
  portalLoginUrl: string;
}): number {
  const { accounts, students, siteConfig, branchFilter, portalLoginUrl } = params;
  const { rows, scopeLabel } = prepareCredentialExportRows(
    accounts,
    students,
    siteConfig,
    branchFilter
  );

  if (rows.length === 0) {
    throw new Error('Tidak ada akun username & password pada cakupan cabang ini.');
  }

  const wb = XLSX.utils.book_new();
  const mainAoA = buildCredentialSheetAoA(
    rows,
    'DAFTAR USERNAME & PASSWORD AKUN PORTAL BINTANG CENDEKIA',
    scopeLabel,
    portalLoginUrl
  );
  const mainWs = XLSX.utils.aoa_to_sheet(mainAoA);
  mainWs['!cols'] = [
    { wch: 5 },
    { wch: 24 },
    { wch: 14 },
    { wch: 24 },
    { wch: 24 },
    { wch: 14 },
    { wch: 12 },
    { wch: 20 },
    { wch: 20 },
    { wch: 14 },
    { wch: 16 },
    { wch: 14 },
    { wch: 18 },
  ];

  const mainSheetName =
    branchFilter === 'ALL'
      ? 'Semua Cabang'
      : sanitizeSheetName(scopeLabel);
  XLSX.utils.book_append_sheet(wb, mainWs, mainSheetName);

  // If Keseluruhan (ALL), append separate sheets per branch for easy distribution
  if (branchFilter === 'ALL') {
    const byBranch = new Map<string, NormalizedCredentialExportRow[]>();
    for (const r of rows) {
      const list = byBranch.get(r.branchName) || [];
      list.push(r);
      byBranch.set(r.branchName, list);
    }

    const usedNames = new Set<string>([mainSheetName]);
    for (const [bName, bRows] of Array.from(byBranch.entries())) {
      let sheetTitle = sanitizeSheetName(bName);
      if (usedNames.has(sheetTitle)) {
        sheetTitle = sanitizeSheetName(`Cbg_${bName}`).slice(0, 31);
      }
      usedNames.add(sheetTitle);
      const bAoA = buildCredentialSheetAoA(
        bRows,
        `DAFTAR USERNAME & PASSWORD — ${bName.toUpperCase()}`,
        bName,
        portalLoginUrl
      );
      const bWs = XLSX.utils.aoa_to_sheet(bAoA);
      bWs['!cols'] = mainWs['!cols'];
      XLSX.utils.book_append_sheet(wb, bWs, sheetTitle);
    }
  }

  const dateTag = new Date().toISOString().slice(0, 10);
  const fileSlug =
    branchFilter === 'ALL' ? 'Semua_Cabang' : sanitizeFileSlug(scopeLabel);
  XLSX.writeFile(wb, `Username_Password_${fileSlug}_${dateTag}.xlsx`);
  return rows.length;
}

export async function exportTempCredentialsToPdf(params: {
  accounts: TemporaryAccountCredentialExport[];
  students: Student[];
  siteConfig?: SiteConfigData | null;
  branchFilter: string;
  portalLoginUrl: string;
  teamItLoginUrl: string;
}): Promise<number> {
  const {
    accounts,
    students,
    siteConfig,
    branchFilter,
    portalLoginUrl,
    teamItLoginUrl,
  } = params;

  const { rows, scopeLabel } = prepareCredentialExportRows(
    accounts,
    students,
    siteConfig,
    branchFilter
  );

  if (rows.length === 0) {
    throw new Error('Tidak ada akun username & password pada cakupan cabang ini.');
  }

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { headerLogoPng, watermarkPng } = await renderBrandAssetsForPdf(
    siteConfig?.profile?.logoUrl
  );

  const instName = (
    siteConfig?.profile?.name || 'LEMBAGA BIMBINGAN BELAJAR BINTANG CENDEKIA'
  ).toUpperCase();
  const instPhone = siteConfig?.profile?.phone || '0822 3470 8236';

  const drawHeaderAndWatermark = (pageNum: number) => {
    if (watermarkPng) {
      const wmSize = 110;
      doc.addImage(
        watermarkPng,
        'PNG',
        (pageWidth - wmSize) / 2,
        (pageHeight - wmSize) / 2 + 10,
        wmSize,
        wmSize
      );
    }
    doc.setFillColor(15, 76, 129);
    doc.rect(0, 0, pageWidth, 27, 'F');
    drawPdfHeaderLogoBadge(doc, headerLogoPng, {
      x: 11,
      y: 4.5,
      boxSize: 18,
      imgPadding: 1.8,
    });

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(instName, 33, 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(224, 242, 254);
    doc.text(
      `DAFTAR USERNAME & PASSWORD AKUN LOGIN PORTAL · Cakupan: ${scopeLabel} · Telp. ${instPhone}`,
      33,
      17
    );
    doc.text(
      `Link Peserta: ${portalLoginUrl}   |   Link Team IT: ${teamItLoginUrl}`,
      33,
      22.2
    );

    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Dokumen Rahasia Team IT · Dicetak ${new Date().toLocaleString('id-ID')}`,
      12,
      pageHeight - 7
    );
    doc.text(`Halaman ${pageNum}`, pageWidth - 12, pageHeight - 7, {
      align: 'right',
    });
  };

  drawHeaderAndWatermark(1);

  const missingPasswordCount = rows.filter(
    (r) => !r.account.hasStoredPassword || !r.account.password
  ).length;

  autoTable(doc, {
    startY: 31,
    margin: { left: 10, right: 10, top: 31, bottom: 13 },
    head: [
      [
        'No',
        'Cabang',
        'Peran',
        'Nama Akun',
        'Siswa / NID',
        'Username',
        'Password',
        'Status',
        'Masa Berlaku',
      ],
    ],
    body: rows.map((r, i) => [
      i + 1,
      r.branchName,
      r.roleLabel,
      r.account.displayName,
      r.studentNames !== '-'
        ? `${r.studentNames}${r.studentNids !== '-' ? ` (${r.studentNids})` : ''}`
        : '-',
      r.account.username,
      r.passwordDisplay,
      r.statusLabel,
      r.expiryLabel,
    ]),
    styles: {
      fontSize: 7.8,
      cellPadding: 2.1,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 76, 129],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 36 },
      2: { cellWidth: 22 },
      3: { cellWidth: 40 },
      4: { cellWidth: 46 },
      5: { cellWidth: 36, font: 'courier', fontStyle: 'bold' },
      6: { cellWidth: 38, font: 'courier', fontStyle: 'bold' },
      7: { halign: 'center', cellWidth: 23 },
      8: { cellWidth: 27 },
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        drawHeaderAndWatermark(data.pageNumber);
      }
    },
  });

  if (missingPasswordCount > 0) {
    const finalY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
        ?.finalY || 180) + 5;
    if (finalY < pageHeight - 16) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(180, 83, 9);
      doc.text(
        `Catatan: Terdapat ${missingPasswordCount} akun lama bertanda "(Perlu reset password)" yang dibuat sebelum fitur penyimpanan terenkripsi aktif. Klik "Reset Password" agar password tersimpan untuk unduhan berikutnya.`,
        10,
        finalY
      );
    }
  }

  const dateTag = new Date().toISOString().slice(0, 10);
  const fileSlug =
    branchFilter === 'ALL' ? 'Semua_Cabang' : sanitizeFileSlug(scopeLabel);
  doc.save(`Username_Password_${fileSlug}_${dateTag}.pdf`);
  return rows.length;
}
