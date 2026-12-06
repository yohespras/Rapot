export interface GuideTable {
  headers: string[];
  rows: string[][];
}

export interface GuideSection {
  id: string;
  chapter: string;
  title: string;
  summary: string;
  steps: string[];
  notes?: string[];
  table?: GuideTable;
}

export const TEAM_IT_GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'portal-links',
    chapter: 'Bab 1',
    title: 'Link Akses Portal & Login Team IT',
    summary:
      'Sistem menyediakan jalur masuk terpisah antara pengelola Team IT, peserta/wali, dan halaman profil publik agar pengelolaan akun tetap aman dan rapi.',
    steps: [
      'Gunakan Link Khusus Team IT (tambahkan /?akses=teamit di akhir URL web) untuk membuka halaman Login Khusus Team IT. Server menolak akun selain peran Team IT pada jalur ini.',
      'Bagikan Link Khusus Peserta (tambahkan /?akses=peserta di akhir URL web) kepada Murid, Orang Tua, dan staf agar langsung masuk ke form login tanpa akses aktivasi Team IT.',
      'Halaman utama (/) menampilkan Profil Lembaga Bintang Cendikia dan Formulir Pendaftaran Siswa Baru untuk calon peserta.',
      'Pada domain atau deployment baru yang belum memiliki akun Team IT, buka /?akses=teamit (atau klik Aktivasi akun pertama Team IT pada form masuk) untuk langsung mengaktifkan akun pengelola tanpa perlu mengatur variabel environment secara manual.',
    ],
    table: {
      headers: ['Jalur URL', 'Fungsi Portal', 'Siapa yang Menggunakan'],
      rows: [
        [
          '/?akses=teamit',
          'Login Khusus Team IT (verifikasi peran team_it di server)',
          'Khusus Team IT',
        ],
        [
          '/?akses=peserta',
          'Login Peserta & Staf (tanpa tombol daftar/aktivasi Team IT)',
          'Murid, Orang Tua, Pengajar, Admin, Bendahara',
        ],
        [
          '/?view=login',
          'Halaman masuk umum langsung tanpa profil publik',
          'Seluruh pengguna terdaftar',
        ],
        [
          '/',
          'Portal Profil Bimbel, Program, Peta Lokasi & Pendaftaran Baru',
          'Calon siswa & masyarakat umum',
        ],
      ],
    },
    notes: [
      'Kedua link cepat (Link Team IT dan Link Peserta) dapat disalin sekali klik dari menu Hak Akses & Enkripsi.',
    ],
  },
  {
    id: 'account-rbac',
    chapter: 'Bab 2',
    title: 'Manajemen Akun & Pembagian Hak Akses Peran',
    summary:
      'Team IT memegang kendali penuh untuk menerbitkan username & password, mengatur masa berlaku akun, menonaktifkan akses, serta membatasi hak lihat biaya per peran.',
    steps: [
      'Buka menu Hak Akses & Enkripsi di sidebar Team IT.',
      'Pilih peran akun pada formulir Buat Username & Password: Murid & Ortu (1 Paket), Murid Saja, Orang Tua Saja, Pengajar / Pembina, Admin, Bendahara, atau Team IT.',
      'Tentukan Masa Berlaku akun (24 Jam, 3 Hari, 7 Hari, 30 Hari, atau Tanpa Batas) dan atur Hak Akses Biaya (Tidak Bisa Lihat / Lihat Tagihan / Kelola Penuh).',
      'Klik Terbitkan Akun lalu salin ringkasan kredensial yang muncul sekali di layar untuk dikirim ke pengguna.',
      'Jika pengguna lupa password atau masa aktif habis, gunakan tombol Reset Password, Perpanjang, Nonaktifkan, atau Hapus pada daftar akun di sebelah kanan.',
    ],
    table: {
      headers: ['Peran', 'Hak Akses Utama', 'Pembatasan Sistem'],
      rows: [
        [
          'Team IT',
          'Kontrol penuh seluruh fitur, manajemen akun, logo, backup Sheets, simulasi peran, & panduan',
          'Tidak dibatasi (akses tertinggi)',
        ],
        [
          'Admin',
          'Melihat ringkasan, rapot, pendaftaran, pembayaran (lihat), & menjalankan Absensi Barcode',
          'Mode Lihat Saja untuk nilai/tagihan; menu Hak Akses & Panduan Team IT disembunyikan',
        ],
        [
          'Pengajar / Pembina',
          'Input nilai TNI/POLRI, Kebugaran Kedinasan, Kedinasan, CPNS, PPPK, BUMN, absensi & cetak rekapan',
          'Tidak dapat mengelola hak akses akun & tidak dapat mengubah pengaturan logo/profil',
        ],
        [
          'Bendahara',
          'Membuat tagihan, mencatat angsuran/pelunasan, & mencetak kwitansi pembayaran PDF',
          'Fokus penuh pada keuangan & jadwal; tidak mengakses input nilai atau hak akses',
        ],
        [
          'Murid & Orang Tua',
          'Melihat rapot pribadi, grafik perkembangan, mengunduh PDF rapot, absensi QR (Murid), & tagihan (jika diizinkan)',
          'Hanya melihat data siswa yang tertaut dengan akunnya',
        ],
      ],
    },
  },
  {
    id: 'registrations-nid',
    chapter: 'Bab 3',
    title: 'Penerimaan Siswa Baru & Penomoran NID',
    summary:
      'Formulir pendaftaran publik langsung masuk ke menu Pendaftaran Siswa untuk diverifikasi sebelum dipromosikan menjadi siswa aktif dengan Nomor Induk Daftar (NID).',
    steps: [
      'Calon siswa mengisi formulir pendaftaran dari halaman profil publik (menu Daftar Siswa).',
      'Buka menu Pendaftaran Siswa untuk meninjau biodata, pilihan program (TNI, POLRI, Kedinasan, CPNS, PPPK, BUMN), dan kontak orang tua.',
      'Perbarui status pendaftaran (Menunggu / Diverifikasi / Diterima / Ditolak) dan tambahkan catatan admin bila perlu.',
      'Klik Promosikan ke Siswa Aktif agar peserta otomatis masuk ke daftar siswa, memperoleh format NID berurutan (contoh: 032-12-2026), dan siap diterbitkan akun Murid & Ortu.',
    ],
  },
  {
    id: 'attendance-qr',
    chapter: 'Bab 4',
    title: 'Absensi Barcode Dinamis (Rotasi 5 Menit)',
    summary:
      'Sistem absensi menggunakan kode QR yang otomatis diperbarui setiap 5 menit untuk mencegah kecurangan atau titip absen.',
    steps: [
      'Masuk ke menu Absensi Barcode dan pastikan peran Anda memiliki akses sesi (Team IT, Admin, atau Pengajar).',
      'Aktifkan sesi absensi harian dan tampilkan kode QR di layar kelas atau proyektor.',
      'Siswa login melalui akun Murid, buka menu Absensi Barcode, lalu pindai QR menggunakan kamera perangkat atau masukkan kode sesi aktif.',
      'Untuk siswa yang berhalangan, gunakan tombol penandaan manual (Hadir, Izin, Sakit, atau Alpha) langsung pada tabel kehadiran hari itu.',
    ],
    notes: [
      'Setiap pergantian interval 5 menit, kode lama otomatis tidak berlaku dan QR baru langsung tampil di layar pengawas.',
    ],
  },
  {
    id: 'grades-rapot',
    chapter: 'Bab 5',
    title: 'Input Nilai, Rapot Digital & Unduh Rekapan',
    summary:
      'Mendukung seluruh kategori penilaian bimbel mulai dari Kesamaptaan Jasmani TNI/POLRI, Kebugaran Kedinasan, hingga kompetensi SKD/CPNS/PPPK/BUMN.',
    steps: [
      'Pilih kategori input nilai di kelompok Menu Input Nilai sesuai program siswa.',
      'Isi nilai secara individual per periode evaluasi atau gunakan fitur Impor Massal (Excel/CSV) untuk mempercepat input satu kelas.',
      'Buka menu Rapot & Grafik PDF untuk meninjau grafik perkembangan nilai siswa, catatan pembina, dan mengunduh Rapot PDF resmi lengkap dengan logo & watermark.',
      'Gunakan menu Unduh Rekapan Nilai untuk mengekspor kumpulan nilai seluruh siswa ke format PDF atau spreadsheet sekaligus.',
    ],
  },
  {
    id: 'finance-receipt',
    chapter: 'Bab 6',
    title: 'Administrasi Pembayaran & Kwitansi PDF',
    summary:
      'Pencatatan tagihan siswa, riwayat cicilan, metode pembayaran, serta cetak bukti kwitansi PDF yang dilengkapi kode verifikasi SHA-256.',
    steps: [
      'Buka menu Pembayaran & Biaya untuk membuat tagihan baru bagi siswa (Uang Pendaftaran, Biaya Bimbingan, Seragam/Perlengkapan, atau Try Out).',
      'Catat setiap pembayaran atau angsuran baru dengan nominal, tanggal bayar, dan metode pembayaran (Tunai, Transfer Bank, QRIS).',
      'Pantau ringkasan status Lunas, Cicilan, atau Belum Bayar pada menu Tabel Pembayaran.',
      'Klik Cetak Kwitansi PDF untuk menghasilkan bukti pembayaran resmi siap kirim kepada orang tua.',
    ],
  },
  {
    id: 'branding-maps',
    chapter: 'Bab 7',
    title: 'Pengaturan Logo, Favicon, Profil & Peta Lokasi',
    summary:
      'Seluruh identitas visual lembaga dapat disesuaikan oleh Team IT dan langsung diterapkan ke tab browser, halaman login, sidebar, dan dokumen PDF.',
    steps: [
      'Buka menu Pengaturan Logo & Profil di sidebar.',
      'Unggah file logo resmi lembaga (PNG/JPG/WEBP/SVG). Logo otomatis memperbarui ikon tab browser (favicon), kartu login, header, dan watermark PDF rapot/kwitansi.',
      'Perbarui deskripsi lembaga, daftar program bimbingan, nomor WhatsApp/kontak, alamat sekretariat, serta galeri kegiatan.',
      'Atur pin lokasi Google Maps atau cari alamat bimbingan agar peta pada portal publik akurat bagi pendaftar baru.',
    ],
  },
  {
    id: 'sheets-backup',
    chapter: 'Bab 8',
    title: 'Sinkronisasi & Backup Otomatis Google Spreadsheets',
    summary:
      'Seluruh data operasional dicadangkan otomatis ke Google Spreadsheets setiap hari pukul 00:00 WIB tanpa mengganggu aktivitas pengguna.',
    steps: [
      'Buka menu Sinkronisasi Sheets & Drive dan hubungkan akun Google Workspace resmi pengelola.',
      'Buat atau tautkan Spreadsheet tujuan backup pada panel konfigurasi.',
      'Saat spreadsheet sudah tertaut, sistem otomatis mencadangkan 5 sheet utama setiap pukul 00:00 WIB secara diam-diam tanpa notifikasi/konfirmasi tambahan.',
      'Gunakan tombol Sinkronisasi Sekarang kapan saja jika ingin mengirim pembaruan data seketika sebelum pergantian hari.',
    ],
    table: {
      headers: ['Nama Sheet', 'Data yang Dicadangkan'],
      rows: [
        ['Data_Nilai', 'Seluruh nilai kesamaptaan, kebugaran, SKD/akademik, & catatan pembina'],
        ['Data_Siswa', 'Daftar siswa aktif, program, target akademi, & NID'],
        ['Data_Pembayaran', 'Tagihan, nominal terbayar, sisa tagihan, metode, & log cicilan'],
        ['Data_Pendaftaran', 'Data calon pendaftar baru & status verifikasi'],
        ['Data_Absensi', 'Riwayat kehadiran harian siswa & status manual/barcode'],
      ],
    },
  },
  {
    id: 'simulation-maintenance',
    chapter: 'Bab 9',
    title: 'Simulasi Tampilan Peran & Checklist Pemeliharaan',
    summary:
      'Team IT dapat menguji tampilan tiap peran secara langsung tanpa keluar sesi serta menjalankan pemeriksaan rutin agar portal tetap optimal.',
    steps: [
      'Gunakan panel Simulasi Tampilan Peran di bagian bawah menu sidebar untuk melihat persis tampilan Admin, Bendahara, Pengajar, Murid, atau Orang Tua.',
      'Kembalikan simulasi ke Team IT setelah selesai memeriksa agar seluruh menu kontrol sistem tampil kembali.',
      'Jalankan checklist pemeliharaan berkala di bawah ini setiap minggu.',
    ],
    table: {
      headers: ['Frekuensi', 'Tugas Pemeliharaan Team IT', 'Menu Terkait'],
      rows: [
        [
          'Harian',
          'Pastikan status tautan Google Sheets aktif sebelum jam 00:00 WIB & pantau pendaftar baru',
          'Sinkronisasi Sheets & Pendaftaran Siswa',
        ],
        [
          'Mingguan',
          'Tinjau daftar akun aktif, perpanjang akun yang hampir kedaluwarsa, & nonaktifkan akun tidak terpakai',
          'Hak Akses & Enkripsi',
        ],
        [
          'Bulanan',
          'Unduh rekapan PDF nilai & cek konsistensi tabel pembayaran dengan Bendahara',
          'Unduh Rekapan Nilai & Tabel Pembayaran',
        ],
        [
          'Saat Update',
          'Pastikan Environment Variables di Vercel lengkap & lakukan Redeploy setelah perubahan kode',
          'Pengaturan Server / Vercel',
        ],
      ],
    },
  },
];
