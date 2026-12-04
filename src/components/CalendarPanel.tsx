import React, { useEffect, useState } from 'react';
import {
  CalendarDays,
  Plus,
  Trash2,
  MapPin,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';
import {
  ConfirmDialogState,
  UserRole,
  WorkspaceCalendarEvent,
} from '../types';
import { getAccessToken, googleSignIn } from '../lib/firebase';
import {
  createCalendarEvent,
  deleteCalendarEvent,
  listUpcomingCalendarEvents,
  WorkspaceAuthError,
} from '../lib/workspaceApi';

interface CalendarPanelProps {
  roleView: UserRole;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onStatusToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const CalendarPanel: React.FC<CalendarPanelProps> = ({
  roleView,
  onRequestConfirm,
  onStatusToast,
}) => {
  const canManage = roleView === 'team_it' || roleView === 'pengajar';
  const isReadOnlyAdmin = roleView === 'admin';
  const [events, setEvents] = useState<WorkspaceCalendarEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [needsReauth, setNeedsReauth] = useState(false);

  const [summary, setSummary] = useState('Tes Kesamaptaan Jasmani Berkala');
  const [location, setLocation] = useState('Lapangan Bintang Cendekia');
  const [date, setDate] = useState('2026-12-12');
  const [startTime, setStartTime] = useState('07:00');
  const [endTime, setEndTime] = useState('11:00');
  const [description, setDescription] = useState(
    'Evaluasi lari 12 menit, pull up/chinning, push up, sit up, dan shuttle run.'
  );

  const fetchEvents = async () => {
    setLoading(true);
    setNeedsReauth(false);
    try {
      const token = await getAccessToken();
      const items = await listUpcomingCalendarEvents(token);
      setEvents(items);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        setNeedsReauth(true);
      } else {
        onStatusToast(
          err instanceof Error
            ? err.message
            : 'Gagal memuat jadwal Google Calendar.',
          'error'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchEvents();
  }, []);

  const handleCreateEvent = (e: React.FormEvent) => {
    e.preventDefault();
    onRequestConfirm({
      open: true,
      title: 'Tambahkan Agenda ke Google Calendar?',
      description: `Agenda "${summary}" akan ditambahkan ke Google Calendar Anda pada ${date} (${startTime}–${endTime}).`,
      confirmLabel: 'Simpan ke Calendar',
      details: [`Lokasi: ${location}`, `Waktu: ${date} ${startTime} - ${endTime}`],
      onConfirm: async () => {
        try {
          const token = await getAccessToken();
          const startIso = `${date}T${startTime}:00+07:00`;
          const endIso = `${date}T${endTime}:00+07:00`;
          await createCalendarEvent(token, {
            summary,
            description,
            location,
            startIso,
            endIso,
          });
          await fetchEvents();
          onStatusToast('Agenda berhasil ditambahkan ke Google Calendar.', 'success');
        } catch (err) {
          onStatusToast(
            err instanceof Error
              ? err.message
              : 'Gagal menambahkan agenda ke Google Calendar.',
            'error'
          );
        }
      },
    });
  };

  const handleDeleteEvent = (ev: WorkspaceCalendarEvent) => {
    onRequestConfirm({
      open: true,
      title: 'Hapus Agenda dari Google Calendar?',
      description: `Agenda "${ev.summary}" akan dihapus secara permanen dari Google Calendar Anda.`,
      confirmLabel: 'Hapus Agenda',
      tone: 'danger',
      onConfirm: async () => {
        try {
          const token = await getAccessToken();
          await deleteCalendarEvent(token, ev.id);
          await fetchEvents();
          onStatusToast('Agenda dihapus dari Google Calendar.', 'success');
        } catch (err) {
          onStatusToast(
            err instanceof Error ? err.message : 'Gagal menghapus agenda.',
            'error'
          );
        }
      },
    });
  };

  const handleReauth = async () => {
    try {
      await googleSignIn();
      await fetchEvents();
    } catch {
      onStatusToast('Autentikasi ulang dibatalkan.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Jadwal Tes &amp; Pembagian Rapot (Google Calendar)
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Agenda evaluasi Kesamaptaan Jasmani, Try Out SKD, dan penerbitan
            rapot berkala.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchEvents}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap self-start xl:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang Kalender</span>
        </button>
      </div>

      {isReadOnlyAdmin && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          Mode Lihat Saja (Admin): Anda dapat meninjau agenda Google Calendar, sedangkan penambahan atau penghapusan agenda hanya dapat dilakukan oleh Team IT atau Pengajar.
        </div>
      )}

      {needsReauth && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-xs text-amber-900 dark:text-amber-200">
            Token Google Calendar diperlukan untuk membaca dan menjadwalkan
            agenda secara langsung.
          </p>
          <button
            type="button"
            onClick={handleReauth}
            className="px-4 py-2 bg-amber-700 text-white text-xs font-semibold rounded-lg hover:bg-amber-800 whitespace-nowrap shrink-0"
          >
            Hubungkan Google Calendar
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Upcoming Events List */}
        <div
          className={`${
            canManage ? 'xl:col-span-2' : 'xl:col-span-3'
          } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6`}
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4 flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
            <span>Agenda Mendatang</span>
          </h2>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {events.map((ev) => {
              const startVal = ev.start.dateTime || ev.start.date || '';
              return (
                <div
                  key={ev.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {ev.summary}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1">
                      <span className="font-mono">
                        {startVal
                          ? new Date(startVal).toLocaleString('id-ID', {
                              dateStyle: 'medium',
                              timeStyle: ev.start.dateTime ? 'short' : undefined,
                            })
                          : '-'}
                      </span>
                      {ev.location && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            {ev.location}
                          </span>
                        </>
                      )}
                    </div>
                    {ev.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                        {ev.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {ev.htmlLink && (
                      <a
                        href={ev.htmlLink}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#0F4C81] dark:hover:text-sky-400 rounded-md"
                        title="Buka di Google Calendar"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleDeleteEvent(ev)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md"
                        title="Hapus Agenda"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {events.length === 0 && (
              <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Belum ada agenda mendatang pada Google Calendar Anda.
              </p>
            )}
          </div>
        </div>

        {/* Create Calendar Event Form */}
        {canManage && (
          <form
            onSubmit={handleCreateEvent}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 h-fit"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Jadwalkan Agenda Evaluasi
            </h2>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Nama Kegiatan
              </label>
              <input
                type="text"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Lokasi
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Tanggal
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Mulai
                </label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Selesai
                </label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Deskripsi
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              />
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F4C81] text-white text-sm font-medium rounded-lg hover:bg-[#0c3d68] transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Tambahkan ke Calendar</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
