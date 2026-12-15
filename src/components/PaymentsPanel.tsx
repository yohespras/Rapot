import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Wallet,
  Plus,
  Search,
  Download,
  CheckCircle2,
  Clock,
  AlertCircle,
  Pencil,
  Trash2,
  X,
  FileSpreadsheet,
  CreditCard,
  ShieldCheck,
  Receipt,
  Table2,
  BarChart2,
  ArrowRight,
} from 'lucide-react';
import {
  FinanceAccessLevel,
  PaymentCategory,
  PaymentMethod,
  PaymentStatus,
  Student,
  StudentPayment,
  UserRole,
} from '../types';
import { formatRupiah } from '../lib/financeAccess';
import { getStudentNid } from '../lib/nid';
import { generatePaymentReceiptPdf } from '../lib/pdfExport';

interface PaymentsPanelProps {
  viewMode?: 'overview' | 'table';
  onSwitchView?: (target: 'overview' | 'table') => void;
  roleView: UserRole;
  financeAccess: FinanceAccessLevel;
  students: Student[];
  payments: StudentPayment[];
  linkedStudentIds: string[];
  onSavePayment: (
    payload: Omit<
      StudentPayment,
      'authorizedUids' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'
    >
  ) => Promise<void>;
  onRecordInstallment: (params: {
    paymentId: string;
    amount: number;
    paidDate: string;
    paymentMethod: PaymentMethod;
    note: string;
  }) => Promise<void>;
  onDeletePayment: (paymentId: string) => Promise<void>;
  onStatusToast: (msg: string, tone?: 'success' | 'error') => void;
  onOpenAccessSettings?: () => void;
  isDark?: boolean;
}

const CATEGORY_LABELS: Record<PaymentCategory, string> = {
  PENDAFTARAN: 'Biaya Pendaftaran',
  PAKET_BIMBEL: 'Paket Bimbel',
  SPP_BULANAN: 'Iuran / SPP Bulanan',
  SERAGAM_PERLENGKAPAN: 'Seragam & Perlengkapan',
  TRYOUT_SELEKSI: 'Tryout & Seleksi',
  LAINNYA: 'Lainnya',
};

const METHOD_LABELS: Record<PaymentMethod, string> = {
  TRANSFER_BANK: 'Transfer Bank',
  TUNAI: 'Tunai',
  QRIS: 'QRIS',
  VA: 'Virtual Account',
};

const STATUS_BADGE: Record<
  PaymentStatus,
  { label: string; className: string }
> = {
  LUNAS: {
    label: 'Lunas',
    className:
      'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800',
  },
  CICILAN: {
    label: 'Cicilan',
    className:
      'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  BELUM_BAYAR: {
    label: 'Belum Bayar',
    className:
      'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  },
};

export const PaymentsPanel: React.FC<PaymentsPanelProps> = ({
  viewMode = 'overview',
  onSwitchView,
  roleView,
  financeAccess,
  students,
  payments,
  linkedStudentIds,
  onSavePayment,
  onRecordInstallment,
  onDeletePayment,
  onStatusToast,
  onOpenAccessSettings,
  isDark = false,
}) => {
  const isTableView = viewMode === 'table';
  const canManage = financeAccess === 'manage';
  const isLearnerSide = roleView === 'murid' || roleView === 'orang_tua';

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | PaymentCategory>('ALL');
  const [programFilter, setProgramFilter] = useState('ALL');

  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null);
  const [detailPayment, setDetailPayment] = useState<StudentPayment | null>(null);

  // Create / Edit modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formStudentId, setFormStudentId] = useState(students[0]?.id || '');
  const [formInvoiceNo, setFormInvoiceNo] = useState('');
  const [formCategory, setFormCategory] = useState<PaymentCategory>('PAKET_BIMBEL');
  const [formTitle, setFormTitle] = useState('');
  const [formPeriod, setFormPeriod] = useState('Desember 2026');
  const [formTotalAmount, setFormTotalAmount] = useState('7500000');
  const [formPaidAmount, setFormPaidAmount] = useState('0');
  const [formDueDate, setFormDueDate] = useState('2026-12-20');
  const [formMethod, setFormMethod] = useState<PaymentMethod>('TRANSFER_BANK');
  const [formNotes, setFormNotes] = useState('');
  const [savingEditor, setSavingEditor] = useState(false);

  // Installment modal state
  const [payTarget, setPayTarget] = useState<StudentPayment | null>(null);
  const [payNominal, setPayNominal] = useState('');
  const [payDate, setPayDate] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [payMethod, setPayMethod] = useState<PaymentMethod>('TRANSFER_BANK');
  const [payNote, setPayNote] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  const scopedPayments = useMemo(() => {
    if (!isLearnerSide) return payments;
    const allowedIds =
      linkedStudentIds.length > 0
        ? linkedStudentIds
        : students[0]
        ? [students[0].id]
        : [];
    return payments.filter((p) => allowedIds.includes(p.studentId));
  }, [isLearnerSide, payments, linkedStudentIds, students]);

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedPayments
      .filter((p) => {
        if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
        if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
        if (programFilter !== 'ALL' && p.program !== programFilter) return false;
        if (!q) return true;
        return (
          p.studentName.toLowerCase().includes(q) ||
          p.nid.toLowerCase().includes(q) ||
          p.invoiceNo.toLowerCase().includes(q) ||
          p.title.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.id.localeCompare(a.id));
  }, [scopedPayments, searchQuery, statusFilter, categoryFilter, programFilter]);

  const summary = useMemo(() => {
    const totalBilled = scopedPayments.reduce((sum, p) => sum + p.totalAmount, 0);
    const totalPaid = scopedPayments.reduce((sum, p) => sum + p.paidAmount, 0);
    const totalRemaining = scopedPayments.reduce(
      (sum, p) => sum + Math.max(0, p.totalAmount - p.paidAmount),
      0
    );
    const lunasCount = scopedPayments.filter((p) => p.status === 'LUNAS').length;
    const cicilanCount = scopedPayments.filter((p) => p.status === 'CICILAN').length;
    const unpaidCount = scopedPayments.filter(
      (p) => p.status === 'BELUM_BAYAR'
    ).length;
    return {
      totalBilled,
      totalPaid,
      totalRemaining,
      lunasCount,
      cicilanCount,
      unpaidCount,
      totalRecords: scopedPayments.length,
    };
  }, [scopedPayments]);

  const filteredSummary = useMemo(() => {
    const billed = filteredPayments.reduce((sum, p) => sum + p.totalAmount, 0);
    const paid = filteredPayments.reduce((sum, p) => sum + p.paidAmount, 0);
    const remaining = filteredPayments.reduce(
      (sum, p) => sum + Math.max(0, p.totalAmount - p.paidAmount),
      0
    );
    return { count: filteredPayments.length, billed, paid, remaining };
  }, [filteredPayments]);

  const highlightPayments = useMemo(() => {
    const priority = [...scopedPayments].sort((a, b) => {
      if (a.status !== 'LUNAS' && b.status === 'LUNAS') return -1;
      if (a.status === 'LUNAS' && b.status !== 'LUNAS') return 1;
      return b.id.localeCompare(a.id);
    });
    return priority.slice(0, 4);
  }, [scopedPayments]);

  const programChartData = useMemo(() => {
    const programs = ['TNI', 'POLRI', 'KEDINASAN', 'CPNS', 'PPPK', 'BUMN'];
    const map = new Map<
      string,
      { program: string; Terbayar: number; Sisa: number }
    >();
    programs.forEach((p) => map.set(p, { program: p, Terbayar: 0, Sisa: 0 }));

    scopedPayments.forEach((p) => {
      const key = p.program === 'TNI/POLRI' ? 'TNI' : p.program;
      const entry = map.get(key) || { program: key, Terbayar: 0, Sisa: 0 };
      entry.Terbayar += Math.round(p.paidAmount / 1000);
      entry.Sisa += Math.round(p.remainingAmount / 1000);
      map.set(key, entry);
    });
    return Array.from(map.values());
  }, [scopedPayments]);

  const nextInvoiceSuggestion = () => {
    const year = new Date().getFullYear();
    const num = String(payments.length + 1).padStart(3, '0');
    return `INV/BC/${year}/${num}`;
  };

  const openCreateModal = () => {
    setEditingId(null);
    setFormStudentId(students[0]?.id || '');
    setFormInvoiceNo(nextInvoiceSuggestion());
    setFormCategory('PAKET_BIMBEL');
    setFormTitle('');
    setFormPeriod('Desember 2026');
    setFormTotalAmount('7500000');
    setFormPaidAmount('0');
    setFormDueDate(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
    setFormMethod('TRANSFER_BANK');
    setFormNotes('');
    setEditorOpen(true);
  };

  const openEditModal = (p: StudentPayment) => {
    setEditingId(p.id);
    setFormStudentId(p.studentId);
    setFormInvoiceNo(p.invoiceNo);
    setFormCategory(p.category);
    setFormTitle(p.title);
    setFormPeriod(p.period);
    setFormTotalAmount(String(p.totalAmount));
    setFormPaidAmount(String(p.paidAmount));
    setFormDueDate(p.dueDate);
    setFormMethod(p.paymentMethod);
    setFormNotes(p.paymentNotes || '');
    setEditorOpen(true);
  };

  const handleSubmitEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === formStudentId);
    if (!stu) {
      onStatusToast('Pilih siswa terlebih dahulu.', 'error');
      return;
    }
    const cleanInvoice = formInvoiceNo.trim().slice(0, 60);
    const cleanTitle = formTitle.trim().slice(0, 160);
    if (!cleanInvoice || !cleanTitle) {
      onStatusToast('Nomor invoice dan nama tagihan wajib diisi.', 'error');
      return;
    }

    const total = Math.max(0, Math.round(Number(formTotalAmount) || 0));
    const paid = Math.min(total, Math.max(0, Math.round(Number(formPaidAmount) || 0)));
    const remaining = Math.max(0, total - paid);
    const status: PaymentStatus =
      remaining === 0 && total > 0
        ? 'LUNAS'
        : paid > 0
        ? 'CICILAN'
        : 'BELUM_BAYAR';

    const existing = editingId ? payments.find((p) => p.id === editingId) : undefined;
    const todayStr = new Date().toISOString().slice(0, 10);
    const initialLog =
      !existing && paid > 0
        ? [
            `${new Date().toLocaleDateString('id-ID', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })} | ${formatRupiah(paid)} | ${METHOD_LABELS[formMethod]} | Pembayaran Awal`,
          ]
        : existing?.installmentLogs || [];

    setSavingEditor(true);
    try {
      await onSavePayment({
        id: editingId || `pay-${Date.now()}`,
        invoiceNo: cleanInvoice,
        studentId: stu.id,
        studentName: stu.name,
        nid: getStudentNid(stu),
        program: stu.program,
        category: formCategory,
        title: cleanTitle,
        period: formPeriod.trim().slice(0, 40) || '-',
        totalAmount: total,
        paidAmount: paid,
        remainingAmount: remaining,
        status,
        dueDate: formDueDate.trim().slice(0, 40) || todayStr,
        ...(paid > 0 ? { paidDate: existing?.paidDate || todayStr } : {}),
        ...(formNotes.trim() ? { paymentNotes: formNotes.trim().slice(0, 600) } : {}),
        paymentMethod: formMethod,
        installmentLogs: initialLog,
      });
      setEditorOpen(false);
    } finally {
      setSavingEditor(false);
    }
  };

  const openPayModal = (p: StudentPayment) => {
    setPayTarget(p);
    setPayNominal(String(p.remainingAmount));
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayMethod(p.paymentMethod || 'TRANSFER_BANK');
    setPayNote('');
  };

  const handleSubmitInstallment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const amount = Math.round(Number(payNominal) || 0);
    if (amount <= 0) {
      onStatusToast('Nominal pembayaran harus lebih dari Rp 0.', 'error');
      return;
    }
    setSavingPay(true);
    try {
      await onRecordInstallment({
        paymentId: payTarget.id,
        amount,
        paidDate: payDate || new Date().toISOString().slice(0, 10),
        paymentMethod: payMethod,
        note: payNote.trim() || 'Pembayaran / Angsuran Administrasi',
      });
      setPayTarget(null);
    } finally {
      setSavingPay(false);
    }
  };

  const handleDownloadReceipt = async (p: StudentPayment) => {
    setDownloadingPdfId(p.id);
    try {
      const { fileName } = await generatePaymentReceiptPdf(p);
      onStatusToast(`Kwitansi PDF diunduh (${fileName}).`, 'success');
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal membuat kwitansi PDF.',
        'error'
      );
    } finally {
      setDownloadingPdfId(null);
    }
  };

  const handleExportExcel = () => {
    if (filteredPayments.length === 0) {
      onStatusToast('Tidak ada data pembayaran untuk diekspor.', 'error');
      return;
    }
    const rows = filteredPayments.map((p, idx) => ({
      No: idx + 1,
      'No. Invoice': p.invoiceNo,
      NID: p.nid,
      'Nama Siswa': p.studentName,
      Program: p.program,
      Kategori: CATEGORY_LABELS[p.category],
      'Nama Tagihan': p.title,
      Periode: p.period,
      'Total Tagihan (Rp)': p.totalAmount,
      'Sudah Dibayar (Rp)': p.paidAmount,
      'Sisa Tagihan (Rp)': p.remainingAmount,
      Status: STATUS_BADGE[p.status].label,
      'Metode Terakhir': METHOD_LABELS[p.paymentMethod],
      'Jatuh Tempo': p.dueDate,
      'Tanggal Bayar': p.paidDate || '-',
      Catatan: p.paymentNotes || '-',
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 18 },
      { wch: 15 },
      { wch: 24 },
      { wch: 12 },
      { wch: 22 },
      { wch: 32 },
      { wch: 16 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 14 },
      { wch: 16 },
      { wch: 14 },
      { wch: 14 },
      { wch: 30 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Pembayaran');
    const fileName = `Rekap_Pembayaran_Bintang_Cendekia_${new Date()
      .toISOString()
      .slice(0, 10)}.xlsx`;
    XLSX.writeFile(wb, fileName);
    onStatusToast(`Rekap pembayaran Excel diunduh (${fileName}).`, 'success');
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    programFilter !== 'ALL';

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('ALL');
    setCategoryFilter('ALL');
    setProgramFilter('ALL');
  };

  return (
    <div className="space-y-6">
      {/* Header Banner + View Switcher */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#0F4C81] dark:text-sky-400 mb-1">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>
                {canManage
                  ? 'Hak Akses Biaya: Kelola Penuh'
                  : 'Hak Akses Biaya: Lihat & Unduh Kwitansi'}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                ·
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {summary.totalRecords} Tagihan
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight text-balance">
              {isTableView
                ? 'Tabel Pembayaran & Tagihan Siswa'
                : 'Pembayaran & Administrasi Biaya'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              {isTableView
                ? 'Cari, filter, catat angsuran atau pelunasan, ubah tagihan, serta unduh kwitansi PDF resmi.'
                : isLearnerSide
                ? 'Pantau ringkasan biaya bimbingan belajar, status pelunasan, dan buka tabel rincian tagihan.'
                : 'Ringkasan finansial pembinaan bimbel, grafik pembayaran per program, serta akses tabel transaksi lengkap.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {roleView === 'team_it' && onOpenAccessSettings && (
              <button
                type="button"
                onClick={onOpenAccessSettings}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400" />
                <span>Hak Akses Biaya</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span>Unduh Excel</span>
            </button>
            {canManage && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Buat Tagihan</span>
              </button>
            )}
          </div>
        </div>

        {/* Clean Segmented Switcher between Pembayaran & Biaya and Tabel Pembayaran */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {onSwitchView ? (
            <div
              role="tablist"
              aria-label="Tampilan menu pembayaran"
              className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start"
            >
              <button
                type="button"
                role="tab"
                aria-selected={!isTableView}
                onClick={() => onSwitchView('overview')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  !isTableView
                    ? 'bg-white dark:bg-slate-900 text-[#0F4C81] dark:text-sky-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <BarChart2 className="w-3.5 h-3.5" />
                <span>Pembayaran &amp; Biaya</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isTableView}
                onClick={() => onSwitchView('table')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  isTableView
                    ? 'bg-white dark:bg-slate-900 text-[#0F4C81] dark:text-sky-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>Tabel Pembayaran ({summary.totalRecords})</span>
              </button>
            </div>
          ) : (
            <div />
          )}

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span className="text-teal-700 dark:text-teal-400 font-semibold">
              {summary.lunasCount} Lunas
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-700 dark:text-amber-400 font-semibold">
              {summary.cicilanCount} Cicilan
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-rose-700 dark:text-rose-400 font-semibold">
              {summary.unpaidCount} Belum Bayar
            </span>
          </div>
        </div>
      </div>

      {/* Overview Mode: 4 Financial KPI Cards + Chart + Priority Ledger */}
      {!isTableView && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 min-w-0">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
                <span className="font-medium truncate">Total Tagihan Biaya</span>
                <Wallet className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
              </div>
              <p className="text-lg xl:text-base 2xl:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 truncate">
                {formatRupiah(summary.totalBilled)}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {summary.totalRecords} Tagihan tercatat
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 min-w-0">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
                <span className="font-medium truncate">Total Sudah Dibayar</span>
                <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              </div>
              <p className="text-lg xl:text-base 2xl:text-xl font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 truncate">
                {formatRupiah(summary.totalPaid)}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {summary.lunasCount} Tagihan sudah lunas
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 min-w-0">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
                <span className="font-medium truncate">Sisa Belum Lunas</span>
                <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              </div>
              <p className="text-lg xl:text-base 2xl:text-xl font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400 truncate">
                {formatRupiah(summary.totalRemaining)}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {summary.cicilanCount} Cicilan · {summary.unpaidCount} Belum bayar
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 min-w-0">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
                <span className="font-medium truncate">Persentase Pelunasan</span>
                <CreditCard className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
              </div>
              <p className="text-lg xl:text-base 2xl:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {summary.totalBilled > 0
                  ? `${Math.round((summary.totalPaid / summary.totalBilled) * 100)}%`
                  : '0%'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Rasio dana masuk dari total tagihan
              </p>
            </div>
          </div>

          {!isLearnerSide && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Grafik Pembayaran &amp; Sisa Tagihan per Program (dalam Ribuan Rupiah)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Perbandingan biaya yang sudah masuk vs sisa piutang per kategori pembinaan
                  </p>
                </div>
              </div>
              <div className="h-56 sm:h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={programChartData}
                    margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={isDark ? '#1e293b' : '#e2e8f0'}
                    />
                    <XAxis
                      dataKey="program"
                      tick={{ fill: isDark ? '#94a3b8' : '#475569', fontSize: 11 }}
                      axisLine={{ stroke: isDark ? '#1e293b' : '#e2e8f0' }}
                    />
                    <YAxis
                      tick={{ fill: isDark ? '#94a3b8' : '#475569', fontSize: 11 }}
                      axisLine={{ stroke: isDark ? '#1e293b' : '#e2e8f0' }}
                    />
                    <Tooltip
                      formatter={(value: unknown) =>
                        formatRupiah((Number(value) || 0) * 1000)
                      }
                      contentStyle={{
                        backgroundColor: isDark ? '#0f172a' : '#ffffff',
                        border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}`,
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: isDark ? '#f1f5f9' : '#0f172a',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="Terbayar"
                      name="Sudah Dibayar"
                      fill="#0d9488"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="Sisa"
                      name="Sisa Tagihan"
                      fill="#f59e0b"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Priority Ledger linking to Dedicated Tabel Pembayaran */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Tagihan Prioritas &amp; Aktivitas Terbaru
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ringkasan tagihan terbaru. Buka Tabel Pembayaran untuk filter dan pengelolaan penuh.
                </p>
              </div>
              {onSwitchView && (
                <button
                  type="button"
                  onClick={() => onSwitchView('table')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Buka Tabel Pembayaran ({summary.totalRecords})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {highlightPayments.length === 0 ? (
              <div className="px-5 py-8 text-center space-y-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Belum ada data tagihan pembayaran yang tercatat.
                </p>
                {canManage && (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Buat Tagihan Pertama</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {highlightPayments.map((p) => {
                  const badge = STATUS_BADGE[p.status];
                  return (
                    <div
                      key={p.id}
                      className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-bold text-[#0F4C81] dark:text-sky-400">
                            {p.invoiceNo}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{p.program}</span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${
                            p.status === 'LUNAS'
                              ? 'text-teal-700 dark:text-teal-400'
                              : p.status === 'CICILAN'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}>
                            {badge.label}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                          {p.studentName}
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            {' '}
                            — {p.title}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <div className="text-left sm:text-right font-mono tabular-nums">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Sisa Tagihan
                          </p>
                          <p
                            className={`text-xs font-bold ${
                              p.remainingAmount > 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-teal-700 dark:text-teal-400'
                            }`}
                          >
                            {formatRupiah(p.remainingAmount)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailPayment(p)}
                            className="px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                          >
                            Detail
                          </button>
                          {canManage && p.status !== 'LUNAS' && (
                            <button
                              type="button"
                              onClick={() => openPayModal(p)}
                              className="px-3 py-1.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] whitespace-nowrap"
                            >
                              Bayar
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Table Mode: Dedicated Filterable Payment Table (Landscape & Desktop Optimized) */}
      {isTableView && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-col gap-1 min-w-0">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                Data Tampil
              </span>
              <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {filteredSummary.count} / {summary.totalRecords} Tagihan
              </span>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-col gap-1 min-w-0">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                Total Terbayar (Filter)
              </span>
              <span className="text-base font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 truncate">
                {formatRupiah(filteredSummary.paid)}
              </span>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-col gap-1 min-w-0">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                Sisa Tagihan (Filter)
              </span>
              <span className="text-base font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400 truncate">
                {formatRupiah(filteredSummary.remaining)}
              </span>
            </div>
          </div>

          {/* Filter Toolbar (2x2 on Tablet Landscape, 4-col weighted on Desktop XL) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-3">
              <div className="relative xl:col-span-4">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, NID, no. invoice, tagihan..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'ALL' | PaymentStatus)
                }
                aria-label="Filter status pembayaran"
                className="xl:col-span-3 w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">Semua Status Pembayaran</option>
                <option value="LUNAS">Lunas</option>
                <option value="CICILAN">Cicilan / Sebagian</option>
                <option value="BELUM_BAYAR">Belum Bayar</option>
              </select>
              <select
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as 'ALL' | PaymentCategory)
                }
                aria-label="Filter kategori biaya"
                className="xl:col-span-3 w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">Semua Kategori Biaya</option>
                {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
              <select
                value={programFilter}
                onChange={(e) => setProgramFilter(e.target.value)}
                aria-label="Filter program"
                className="xl:col-span-2 w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">Semua Program</option>
                <option value="TNI">TNI</option>
                <option value="POLRI">POLRI</option>
                <option value="KEDINASAN">KEDINASAN</option>
                <option value="CPNS">CPNS</option>
                <option value="PPPK">PPPK</option>
                <option value="BUMN">BUMN</option>
              </select>
            </div>

            {hasActiveFilters && (
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
                <span>
                  Menampilkan {filteredSummary.count} hasil sesuai filter aktif
                </span>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline whitespace-nowrap"
                >
                  Reset Filter
                </button>
              </div>
            )}
          </div>

          {/* Payments List (Mobile / Compact Portrait & Phone Landscape < md) + Structured Table (md+ Tablet Landscape & Desktop) */}
          {filteredPayments.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Belum ada data pembayaran yang sesuai dengan filter.
              </p>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  Reset Filter Pencarian
                </button>
              ) : (
                canManage && (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68]"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Buat Tagihan Baru</span>
                  </button>
                )
              )}
            </div>
          ) : (
            <>
              {/* Mobile & Phone Landscape Card Grid (< 768px) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:hidden">
                {filteredPayments.map((p) => {
                  const badge = STATUS_BADGE[p.status];
                  return (
                    <div
                      key={p.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono text-xs font-bold text-[#0F4C81] dark:text-sky-400 truncate">
                              {p.invoiceNo}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                              Tempo: {p.dueDate || '-'}
                            </p>
                          </div>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-md border shrink-0 ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {p.studentName}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            NID: {p.nid} · {p.program}
                          </p>
                        </div>

                        <div className="min-w-0 pt-1 border-t border-slate-100 dark:border-slate-800">
                          <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                            {p.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {CATEGORY_LABELS[p.category]} · {p.period} ·{' '}
                            {METHOD_LABELS[p.paymentMethod]}
                          </p>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 font-mono tabular-nums text-[11px]">
                          <div>
                            <p className="text-slate-500 dark:text-slate-400">Total</p>
                            <p className="font-bold text-slate-900 dark:text-slate-100">
                              {formatRupiah(p.totalAmount)}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-500 dark:text-slate-400">Masuk</p>
                            <p className="font-semibold text-teal-700 dark:text-teal-400">
                              {formatRupiah(p.paidAmount)}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-500 dark:text-slate-400">Sisa</p>
                            <p
                              className={`font-semibold ${
                                p.remainingAmount > 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-teal-700 dark:text-teal-400'
                              }`}
                            >
                              {formatRupiah(p.remainingAmount)}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailPayment(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md whitespace-nowrap"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            <span>Detail</span>
                          </button>
                          <button
                            type="button"
                            disabled={downloadingPdfId === p.id}
                            onClick={() => handleDownloadReceipt(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-md hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>
                              {downloadingPdfId === p.id ? '...' : 'PDF'}
                            </span>
                          </button>
                          {canManage && p.status !== 'LUNAS' && (
                            <button
                              type="button"
                              onClick={() => openPayModal(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-md hover:bg-[#0c3d68] whitespace-nowrap"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>Bayar</span>
                            </button>
                          )}
                        </div>
                        {canManage && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              className="p-1.5 text-slate-500 hover:text-[#0F4C81] dark:hover:text-sky-400 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Edit tagihan"
                              aria-label="Edit tagihan"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeletePayment(p.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/50"
                              title="Hapus tagihan"
                              aria-label="Hapus tagihan"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Tablet Landscape & Desktop Table (>= 768px) */}
              <div className="hidden md:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="overflow-x-auto custom-scrollbar">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-800/80 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-3 xl:px-4 py-3 whitespace-nowrap">
                          Invoice &amp; Tempo
                        </th>
                        <th className="px-3 xl:px-4 py-3">
                          <span className="xl:hidden">Siswa &amp; Rincian Biaya</span>
                          <span className="hidden xl:inline">Siswa &amp; NID</span>
                        </th>
                        <th className="hidden xl:table-cell px-4 py-3">
                          Rincian Biaya
                        </th>
                        <th className="px-3 xl:px-4 py-3 text-right whitespace-nowrap">
                          Total / Dibayar / Sisa
                        </th>
                        <th className="px-3 xl:px-4 py-3 whitespace-nowrap">
                          Status &amp; Metode
                        </th>
                        <th className="px-3 xl:px-4 py-3 text-right whitespace-nowrap">
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 align-top">
                      {filteredPayments.map((p) => {
                        const badge = STATUS_BADGE[p.status];
                        return (
                          <tr
                            key={p.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="px-3 xl:px-4 py-3 whitespace-nowrap">
                              <p className="font-mono text-xs font-bold text-[#0F4C81] dark:text-sky-400">
                                {p.invoiceNo}
                              </p>
                              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                                Tempo: {p.dueDate || '-'}
                              </p>
                            </td>

                            <td className="px-3 xl:px-4 py-3 min-w-[180px] max-w-[260px]">
                              <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {p.studentName}
                              </p>
                              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                NID: {p.nid} · {p.program}
                              </p>
                              <div className="xl:hidden mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800/80">
                                <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                                  {p.title}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {CATEGORY_LABELS[p.category]} · {p.period}
                                </p>
                              </div>
                            </td>

                            <td className="hidden xl:table-cell px-4 py-3 max-w-[240px]">
                              <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                {p.title}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {CATEGORY_LABELS[p.category]} · {p.period}
                              </p>
                            </td>

                            <td className="px-3 xl:px-4 py-3 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                              <p className="font-bold text-slate-900 dark:text-slate-100">
                                {formatRupiah(p.totalAmount)}
                              </p>
                              <p className="text-teal-700 dark:text-teal-400 mt-0.5">
                                Masuk: {formatRupiah(p.paidAmount)}
                              </p>
                              {p.remainingAmount > 0 && (
                                <p className="text-rose-600 dark:text-rose-400 font-semibold mt-0.5">
                                  Sisa: {formatRupiah(p.remainingAmount)}
                                </p>
                              )}
                            </td>

                            <td className="px-3 xl:px-4 py-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-md border ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                                {METHOD_LABELS[p.paymentMethod]}
                              </p>
                            </td>

                            <td className="px-3 xl:px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex flex-col items-end gap-1.5">
                                <div className="flex items-center justify-end gap-1">
                                  {canManage && p.status !== 'LUNAS' && (
                                    <button
                                      type="button"
                                      onClick={() => openPayModal(p)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-[#0F4C81] text-white rounded-md hover:bg-[#0c3d68] whitespace-nowrap"
                                    >
                                      <CreditCard className="w-3.5 h-3.5" />
                                      <span>Bayar</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={downloadingPdfId === p.id}
                                    onClick={() => handleDownloadReceipt(p)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-emerald-600 text-white rounded-md hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap"
                                    title="Unduh Kwitansi Pembayaran PDF"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span className="xl:hidden">
                                      {downloadingPdfId === p.id ? '...' : 'PDF'}
                                    </span>
                                    <span className="hidden xl:inline">
                                      {downloadingPdfId === p.id
                                        ? 'Membuat...'
                                        : 'Kwitansi'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDetailPayment(p)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-700 whitespace-nowrap"
                                    title="Lihat detail & riwayat angsuran"
                                  >
                                    <Receipt className="w-3.5 h-3.5" />
                                    <span className="hidden 2xl:inline">Detail</span>
                                  </button>
                                </div>

                                {canManage && (
                                  <div className="flex items-center justify-end gap-2 text-[11px]">
                                    <button
                                      type="button"
                                      onClick={() => openEditModal(p)}
                                      className="inline-flex items-center gap-1 text-slate-500 hover:text-[#0F4C81] dark:hover:text-sky-400 font-medium"
                                      title="Edit tagihan"
                                    >
                                      <Pencil className="w-3 h-3" />
                                      <span>Ubah</span>
                                    </button>
                                    <span
                                      aria-hidden="true"
                                      className="text-slate-300 dark:text-slate-700"
                                    >
                                      ·
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => onDeletePayment(p.id)}
                                      className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-600 font-medium"
                                      title="Hapus tagihan"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Hapus</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* Modal: Detail & Riwayat Angsuran */}
      {detailPayment && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          onClick={() => setDetailPayment(null)}
        >
          <div
            className="w-full max-w-xl max-h-[90dvh] overflow-y-auto custom-scrollbar bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-mono font-bold text-[#0F4C81] dark:text-sky-400">
                  {detailPayment.invoiceNo}
                </p>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {detailPayment.studentName} · NID {detailPayment.nid}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailPayment(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 dark:bg-slate-800/70 rounded-xl text-xs">
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Tagihan</p>
                  <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {detailPayment.title}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Kategori</p>
                  <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {CATEGORY_LABELS[detailPayment.category]}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Total Biaya</p>
                  <p className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatRupiah(detailPayment.totalAmount)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Sisa Tagihan</p>
                  <p className="font-mono font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                    {formatRupiah(detailPayment.remainingAmount)}
                  </p>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Riwayat Pembayaran / Angsuran
                </h4>
                {detailPayment.installmentLogs.length > 0 ? (
                  <ol className="space-y-2 text-xs">
                    {detailPayment.installmentLogs.map((log, idx) => (
                      <li
                        key={idx}
                        className="p-2.5 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 font-medium text-slate-800 dark:text-slate-200"
                      >
                        {idx + 1}. {log}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Belum ada pembayaran yang masuk.</span>
                  </p>
                )}
              </div>

              {detailPayment.paymentNotes && (
                <div className="text-xs">
                  <p className="text-slate-500 dark:text-slate-400 mb-1">
                    Catatan Administrasi
                  </p>
                  <p className="p-2.5 bg-slate-50 dark:bg-slate-800 rounded-lg text-slate-700 dark:text-slate-300">
                    {detailPayment.paymentNotes}
                  </p>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadReceipt(detailPayment)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh Kwitansi PDF</span>
                </button>
                {canManage && detailPayment.status !== 'LUNAS' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailPayment;
                      setDetailPayment(null);
                      openPayModal(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68]"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Catat Pembayaran</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create / Edit Payment Record */}
      {editorOpen && canManage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          onClick={() => setEditorOpen(false)}
        >
          <form
            onSubmit={handleSubmitEditor}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[90dvh] overflow-y-auto custom-scrollbar bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingId ? 'Edit Tagihan Pembayaran' : 'Buat Tagihan Pembayaran Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Peserta Didik
                  </label>
                  <select
                    value={formStudentId}
                    disabled={Boolean(editingId)}
                    onChange={(e) => setFormStudentId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                  >
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({getStudentNid(s)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Nomor Invoice
                  </label>
                  <input
                    type="text"
                    required
                    value={formInvoiceNo}
                    onChange={(e) => setFormInvoiceNo(e.target.value)}
                    maxLength={60}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Kategori Biaya
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) =>
                      setFormCategory(e.target.value as PaymentCategory)
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Periode / Gelombang
                  </label>
                  <input
                    type="text"
                    value={formPeriod}
                    onChange={(e) => setFormPeriod(e.target.value)}
                    maxLength={40}
                    placeholder="Contoh: Desember 2026"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Nama Tagihan / Keterangan Biaya
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  maxLength={160}
                  placeholder="Contoh: Paket Pembinaan Intensif AKMIL Gelombang I"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Total Tagihan (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000000000}
                    required
                    value={formTotalAmount}
                    onChange={(e) => setFormTotalAmount(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Sudah Dibayar Awal (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000000000}
                    value={formPaidAmount}
                    onChange={(e) => setFormPaidAmount(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Metode Pembayaran
                  </label>
                  <select
                    value={formMethod}
                    onChange={(e) =>
                      setFormMethod(e.target.value as PaymentMethod)
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {Object.entries(METHOD_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Tanggal Jatuh Tempo
                  </label>
                  <input
                    type="date"
                    value={formDueDate}
                    onChange={(e) => setFormDueDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Catatan Administrasi (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  maxLength={600}
                  placeholder="Mis. Jadwal termin cicilan atau bukti transfer..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEditor}
                  className="px-4 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] disabled:opacity-60"
                >
                  {savingEditor ? 'Menyimpan...' : 'Simpan Tagihan'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Record Installment / Settlement */}
      {payTarget && canManage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          onClick={() => setPayTarget(null)}
        >
          <form
            onSubmit={handleSubmitInstallment}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto custom-scrollbar bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Catat Pembayaran / Angsuran
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {payTarget.studentName} · {payTarget.invoiceNo}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-lg flex items-center justify-between">
                <span className="text-slate-700 dark:text-slate-300 font-medium">
                  Sisa Tagihan Saat Ini:
                </span>
                <span className="font-mono text-sm font-bold text-[#0F4C81] dark:text-sky-300">
                  {formatRupiah(payTarget.remainingAmount)}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-600 dark:text-slate-400">
                    Nominal Pembayaran Masuk (Rp)
                  </label>
                  <button
                    type="button"
                    onClick={() => setPayNominal(String(payTarget.remainingAmount))}
                    className="text-[11px] font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline"
                  >
                    Lunasi Semua
                  </button>
                </div>
                <input
                  type="number"
                  min={1}
                  max={payTarget.remainingAmount}
                  required
                  value={payNominal}
                  onChange={(e) => setPayNominal(e.target.value)}
                  className="w-full px-3 py-2 font-mono font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Tanggal Bayar
                  </label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Metode
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {Object.entries(METHOD_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Keterangan Angsuran
                </label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  maxLength={120}
                  placeholder="Mis. Pelunasan atau Angsuran ke-2"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingPay}
                  className="px-4 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-60"
                >
                  {savingPay ? 'Memproses...' : 'Simpan Pembayaran'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
