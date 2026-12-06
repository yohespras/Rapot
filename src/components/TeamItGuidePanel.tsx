import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { TEAM_IT_GUIDE_SECTIONS } from '../data/teamItGuideData';
import { exportTeamItGuidePdf } from '../lib/pdfExport';

interface TeamItGuidePanelProps {
  onStatusToast: (message: string, tone: 'success' | 'error') => void;
}

export const TeamItGuidePanel: React.FC<TeamItGuidePanelProps> = ({
  onStatusToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : '';
  const quickLinks = [
    {
      label: 'Link Khusus Team IT',
      url: `${origin}/?akses=teamit`,
      desc: 'Khusus akun ber-role Team IT.',
    },
    {
      label: 'Link Khusus Peserta',
      url: `${origin}/?akses=peserta`,
      desc: 'Dibagikan ke Murid, Orang Tua & Staf.',
    },
    {
      label: 'Portal Publik & Daftar',
      url: `${origin}/`,
      desc: 'Profil lembaga & pendaftaran siswa baru.',
    },
  ];

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return TEAM_IT_GUIDE_SECTIONS;
    return TEAM_IT_GUIDE_SECTIONS.filter((sec) => {
      const textPool = [
        sec.chapter,
        sec.title,
        sec.summary,
        ...sec.steps,
        ...(sec.notes || []),
        ...(sec.table ? [...sec.table.headers, ...sec.table.rows.flat()] : []),
      ]
        .join(' ')
        .toLowerCase();
      return textPool.includes(q);
    });
  }, [searchQuery]);

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      const fileName = await exportTeamItGuidePdf(TEAM_IT_GUIDE_SECTIONS);
      onStatusToast(`Panduan PDF (${fileName}) berhasil diunduh.`, 'success');
    } catch (err) {
      onStatusToast(
        err instanceof Error
          ? err.message
          : 'Gagal membuat file PDF panduan Team IT.',
        'error'
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleCopy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl(null), 1600);
    } catch {
      onStatusToast('Gagal menyalin link ke clipboard.', 'error');
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(`guide-sec-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
            <ShieldCheck className="w-4 h-4" />
            <span>Dokumentasi Operasional Khusus Team IT</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Panduan Pengelolaan Portal Rapot Bintang Cendikia
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Buku petunjuk lengkap pengelolaan akun, pembagian link login,
            absensi barcode 5 menit, input nilai, pembayaran, logo, hingga
            backup otomatis Google Spreadsheets.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleDownloadPdf()}
          disabled={downloadingPdf}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F4C81] text-white text-sm font-semibold rounded-lg hover:bg-[#0c3d68] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>
            {downloadingPdf ? 'Menyiapkan PDF...' : 'Download Panduan PDF'}
          </span>
        </button>
      </div>

      {/* Quick Links Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {quickLinks.map((item) => (
          <div
            key={item.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#0F4C81] dark:text-sky-300">
                {item.label}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {item.desc}
              </p>
              <p className="text-xs font-mono text-slate-800 dark:text-slate-200 truncate mt-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700">
                {item.url}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopy(item.url)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors"
              >
                {copiedUrl === item.url ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Link</span>
                  </>
                )}
              </button>
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center p-1.5 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors"
                title={`Buka ${item.label}`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        ))}
      </div>

      {/* Search & Chapter Navigation */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <BookOpen className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
            <span>Daftar Isi Panduan ({filteredSections.length} Bab)</span>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari topik panduan (mis. barcode, pdf, sheets)..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {TEAM_IT_GUIDE_SECTIONS.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => scrollToSection(sec.id)}
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:border-[#0F4C81] hover:text-[#0F4C81] dark:hover:text-sky-300 transition-colors"
            >
              {sec.chapter}: {sec.title}
            </button>
          ))}
        </div>
      </div>

      {/* Sections */}
      <div className="space-y-4">
        {filteredSections.map((sec) => (
          <section
            key={sec.id}
            id={`guide-sec-${sec.id}`}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4 scroll-mt-20"
          >
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#0F4C81] dark:text-sky-400">
                {sec.chapter}
              </p>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {sec.title}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                {sec.summary}
              </p>
            </div>

            <ol className="space-y-2.5">
              {sec.steps.map((step, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                >
                  <span className="w-6 h-6 rounded-md bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-[#0F4C81] dark:text-sky-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                    {idx + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>

            {sec.table && (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-lg">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
                      {sec.table.headers.map((head) => (
                        <th
                          key={head}
                          className="px-3.5 py-2.5 font-semibold text-slate-800 dark:text-slate-100"
                        >
                          {head}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sec.table.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={`px-3.5 py-2.5 align-top text-slate-700 dark:text-slate-300 ${
                              cIdx === 0
                                ? 'font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap'
                                : ''
                            }`}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {sec.notes && sec.notes.length > 0 && (
              <div className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg px-3.5 py-2.5 space-y-1">
                {sec.notes.map((note, nIdx) => (
                  <p
                    key={nIdx}
                    className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed"
                  >
                    <strong>Catatan:</strong> {note}
                  </p>
                ))}
              </div>
            )}
          </section>
        ))}

        {filteredSections.length === 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Tidak ada bab panduan yang cocok dengan kata kunci &ldquo;
            {searchQuery}&rdquo;.
          </div>
        )}
      </div>
    </div>
  );
};
