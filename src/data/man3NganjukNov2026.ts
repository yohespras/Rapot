import type {
  Assessment,
  GenderType,
  GraduationStatus,
  ProgramType,
  Student,
  StudentRegistration,
  StudentSensitivePii,
} from '../types.ts';
import { recomputeAllAssessmentRankings } from '../lib/rankings.ts';

export const MAN3_NGANJUK_BRANCH_ID = 'man-3-nganjuk';
export const MAN3_NGANJUK_BRANCH_NAME = 'MAN 3 Nganjuk';
export const MAN3_NGANJUK_ADDRESS =
  '7XWX+6JF, Jl. Bolawi No.49, Baleturi, Kec. Prambon, Kabupaten Nganjuk, Jawa Timur 64484';
export const MAN3_NGANJUK_REGISTERED_AT_ISO = '2026-11-01T08:00:00.000Z';

interface KesamaptaanMatchScores {
  lari: number;
  pullUpOrChinning: number;
  pushUp: number;
  sitUp: number;
  shuttleRun: number;
  bateraiA: number;
  bateraiB: number;
  totalNilai: number;
}

interface Man3NganjukEntry {
  studentId: string;
  order: number;
  name: string;
  gender: GenderType;
  program: Extract<ProgramType, 'KEDINASAN' | 'TNI/POLRI'>;
  skd?: { twk: number; tiu: number; tkp: number; total: number };
  psikotesTotal?: number;
  kesamaptaan?: KesamaptaanMatchScores;
  decemberKesamaptaan?: KesamaptaanMatchScores;
}

const MAN3_NGANJUK_NOV_2026_ENTRIES: Man3NganjukEntry[] = [
  // --- SEKOLAH KEDINASAN (8 Peserta) ---
  {
    studentId: 'stu-man3ngj-01',
    order: 1,
    name: 'M. ILMI AKBAR AL-KHOIR',
    gender: 'PUTRA',
    program: 'KEDINASAN',
    skd: { twk: 65, tiu: 60, tkp: 175, total: 300 },
    kesamaptaan: {
      lari: 48,
      pullUpOrChinning: 39,
      pushUp: 100,
      sitUp: 60,
      shuttleRun: 43,
      bateraiA: 48,
      bateraiB: 60.5,
      totalNilai: 54.25,
    },
    decemberKesamaptaan: {
      lari: 40,
      pullUpOrChinning: 52,
      pushUp: 82,
      sitUp: 100,
      shuttleRun: 47,
      bateraiA: 40,
      bateraiB: 70.25,
      totalNilai: 55.125,
    },
  },
  {
    studentId: 'stu-man3ngj-02',
    order: 2,
    name: 'AHMAD REZA ABDUL LATIF',
    gender: 'PUTRA',
    program: 'KEDINASAN',
    skd: { twk: 75, tiu: 85, tkp: 194, total: 354 },
    kesamaptaan: {
      lari: 29,
      pullUpOrChinning: 52,
      pushUp: 85,
      sitUp: 72,
      shuttleRun: 36,
      bateraiA: 29,
      bateraiB: 61.25,
      totalNilai: 45.125,
    },
    decemberKesamaptaan: {
      lari: 44,
      pullUpOrChinning: 32,
      pushUp: 73,
      sitUp: 80,
      shuttleRun: 36,
      bateraiA: 44,
      bateraiB: 55.25,
      totalNilai: 49.625,
    },
  },
  {
    studentId: 'stu-man3ngj-03',
    order: 3,
    name: 'ABDUL AZIS WIJAKSONO',
    gender: 'PUTRA',
    program: 'KEDINASAN',
    skd: { twk: 65, tiu: 65, tkp: 174, total: 304 },
    kesamaptaan: {
      lari: 33,
      pullUpOrChinning: 14,
      pushUp: 76,
      sitUp: 10,
      shuttleRun: 21,
      bateraiA: 33,
      bateraiB: 30.25,
      totalNilai: 31.625,
    },
    decemberKesamaptaan: {
      lari: 42,
      pullUpOrChinning: 20,
      pushUp: 70,
      sitUp: 18,
      shuttleRun: 41,
      bateraiA: 42,
      bateraiB: 37.25,
      totalNilai: 39.625,
    },
  },
  {
    studentId: 'stu-man3ngj-04',
    order: 4,
    name: 'M. MULAZIMATUL FAHMI',
    gender: 'PUTRA',
    program: 'KEDINASAN',
    skd: { twk: 55, tiu: 75, tkp: 173, total: 303 },
    decemberKesamaptaan: {
      lari: 20,
      pullUpOrChinning: 58,
      pushUp: 67,
      sitUp: 80,
      shuttleRun: 43,
      bateraiA: 20,
      bateraiB: 62,
      totalNilai: 41,
    },
  },
  {
    studentId: 'stu-man3ngj-05',
    order: 5,
    name: 'MUHAMMAD DAVIT SETYAWAN',
    gender: 'PUTRA',
    program: 'KEDINASAN',
    skd: { twk: 75, tiu: 55, tkp: 153, total: 283 },
    kesamaptaan: {
      lari: 33,
      pullUpOrChinning: 0,
      pushUp: 64,
      sitUp: 28,
      shuttleRun: 0,
      bateraiA: 33,
      bateraiB: 23,
      totalNilai: 28,
    },
    decemberKesamaptaan: {
      lari: 24,
      pullUpOrChinning: 0,
      pushUp: 64,
      sitUp: 35,
      shuttleRun: 0,
      bateraiA: 24,
      bateraiB: 24.75,
      totalNilai: 24.375,
    },
  },
  {
    studentId: 'stu-man3ngj-06',
    order: 6,
    name: 'TERRYZA ANFIELDA SUSANTO',
    gender: 'PUTRI',
    program: 'KEDINASAN',
    skd: { twk: 85, tiu: 75, tkp: 199, total: 359 },
    kesamaptaan: {
      lari: 45,
      pullUpOrChinning: 22,
      pushUp: 48,
      sitUp: 91,
      shuttleRun: 85,
      bateraiA: 45,
      bateraiB: 61.5,
      totalNilai: 53.25,
    },
  },
  {
    studentId: 'stu-man3ngj-07',
    order: 7,
    name: 'ANIDA RINA DESTYA',
    gender: 'PUTRI',
    program: 'KEDINASAN',
    skd: { twk: 80, tiu: 90, tkp: 205, total: 375 },
  },
  {
    studentId: 'stu-man3ngj-08',
    order: 8,
    name: 'HADFI FIKRAR RASYID',
    gender: 'PUTRA',
    program: 'KEDINASAN',
    skd: { twk: 90, tiu: 60, tkp: 169, total: 319 },
    kesamaptaan: {
      lari: 37,
      pullUpOrChinning: 0,
      pushUp: 55,
      sitUp: 68,
      shuttleRun: 2,
      bateraiA: 37,
      bateraiB: 31.25,
      totalNilai: 34.125,
    },
  },

  // --- TNI / POLRI (12 Peserta) ---
  {
    studentId: 'stu-man3ngj-09',
    order: 9,
    name: 'HISYAM NIRWASITA HUTAMA',
    gender: 'PUTRA',
    program: 'TNI/POLRI',
    psikotesTotal: 29.6,
    kesamaptaan: {
      lari: 49,
      pullUpOrChinning: 14,
      pushUp: 79,
      sitUp: 100,
      shuttleRun: 36,
      bateraiA: 49,
      bateraiB: 57.25,
      totalNilai: 53.125,
    },
    decemberKesamaptaan: {
      lari: 34,
      pullUpOrChinning: 20,
      pushUp: 79,
      sitUp: 96,
      shuttleRun: 43,
      bateraiA: 34,
      bateraiB: 59.5,
      totalNilai: 46.75,
    },
  },
  {
    studentId: 'stu-man3ngj-10',
    order: 10,
    name: 'MAULANA RAMADHAN',
    gender: 'PUTRA',
    program: 'TNI/POLRI',
    psikotesTotal: 45.6,
    kesamaptaan: {
      lari: 15,
      pullUpOrChinning: 39,
      pushUp: 79,
      sitUp: 100,
      shuttleRun: 45,
      bateraiA: 15,
      bateraiB: 65.75,
      totalNilai: 40.375,
    },
    decemberKesamaptaan: {
      lari: 33,
      pullUpOrChinning: 46,
      pushUp: 61,
      sitUp: 96,
      shuttleRun: 40,
      bateraiA: 33,
      bateraiB: 60.75,
      totalNilai: 46.875,
    },
  },
  {
    studentId: 'stu-man3ngj-11',
    order: 11,
    name: 'M. VAJID AL BUKHORI',
    gender: 'PUTRA',
    program: 'TNI/POLRI',
    psikotesTotal: 44.8,
    decemberKesamaptaan: {
      lari: 26,
      pullUpOrChinning: 8,
      pushUp: 79,
      sitUp: 80,
      shuttleRun: 19,
      bateraiA: 26,
      bateraiB: 46.5,
      totalNilai: 36.25,
    },
  },
  {
    studentId: 'stu-man3ngj-12',
    order: 12,
    name: 'M. AKMA ATHURROKHIM',
    gender: 'PUTRA',
    program: 'TNI/POLRI',
    psikotesTotal: 44.8,
    kesamaptaan: {
      lari: 19,
      pullUpOrChinning: 4,
      pushUp: 88,
      sitUp: 30,
      shuttleRun: 0,
      bateraiA: 19,
      bateraiB: 30.5,
      totalNilai: 24.75,
    },
    decemberKesamaptaan: {
      lari: 41,
      pullUpOrChinning: 20,
      pushUp: 97,
      sitUp: 52,
      shuttleRun: 19,
      bateraiA: 41,
      bateraiB: 47,
      totalNilai: 44,
    },
  },
  {
    studentId: 'stu-man3ngj-13',
    order: 13,
    name: 'LEO ROMADHON',
    gender: 'PUTRA',
    program: 'TNI/POLRI',
    psikotesTotal: 0,
    kesamaptaan: {
      lari: 43,
      pullUpOrChinning: 52,
      pushUp: 100,
      sitUp: 80,
      shuttleRun: 30,
      bateraiA: 43,
      bateraiB: 65.5,
      totalNilai: 54.25,
    },
  },
  {
    studentId: 'stu-man3ngj-14',
    order: 14,
    name: 'M. AFIF UBAIDILLAH',
    gender: 'PUTRA',
    program: 'TNI/POLRI',
    psikotesTotal: 42.8,
    kesamaptaan: {
      lari: 56,
      pullUpOrChinning: 76,
      pushUp: 100,
      sitUp: 100,
      shuttleRun: 40,
      bateraiA: 56,
      bateraiB: 79,
      totalNilai: 67.5,
    },
    decemberKesamaptaan: {
      lari: 54,
      pullUpOrChinning: 64,
      pushUp: 85,
      sitUp: 100,
      shuttleRun: 34,
      bateraiA: 54,
      bateraiB: 70.75,
      totalNilai: 62.375,
    },
  },
  {
    studentId: 'stu-man3ngj-15',
    order: 15,
    name: 'ILHAM KURNIAWAN RIZKI',
    gender: 'PUTRA',
    program: 'TNI/POLRI',
    psikotesTotal: 35.6,
    kesamaptaan: {
      lari: 44,
      pullUpOrChinning: 0,
      pushUp: 79,
      sitUp: 60,
      shuttleRun: 52,
      bateraiA: 44,
      bateraiB: 47.75,
      totalNilai: 45.875,
    },
    decemberKesamaptaan: {
      lari: 37,
      pullUpOrChinning: 0,
      pushUp: 46,
      sitUp: 68,
      shuttleRun: 51,
      bateraiA: 37,
      bateraiB: 41.25,
      totalNilai: 39.125,
    },
  },
  {
    studentId: 'stu-man3ngj-16',
    order: 16,
    name: 'ZULFAN HAMDANA',
    gender: 'PUTRA',
    program: 'TNI/POLRI',
    psikotesTotal: 51.2,
    kesamaptaan: {
      lari: 67,
      pullUpOrChinning: 70,
      pushUp: 100,
      sitUp: 100,
      shuttleRun: 56,
      bateraiA: 67,
      bateraiB: 81.5,
      totalNilai: 74.25,
    },
    decemberKesamaptaan: {
      lari: 59,
      pullUpOrChinning: 76,
      pushUp: 100,
      sitUp: 100,
      shuttleRun: 38,
      bateraiA: 59,
      bateraiB: 78.5,
      totalNilai: 68.75,
    },
  },
  {
    studentId: 'stu-man3ngj-17',
    order: 17,
    name: 'M. WILDAN DWI PRASETYA',
    gender: 'PUTRA',
    program: 'TNI/POLRI',
    psikotesTotal: 67.6,
    kesamaptaan: {
      lari: 35,
      pullUpOrChinning: 58,
      pushUp: 100,
      sitUp: 100,
      shuttleRun: 47,
      bateraiA: 35,
      bateraiB: 76.25,
      totalNilai: 55.625,
    },
    decemberKesamaptaan: {
      lari: 52,
      pullUpOrChinning: 52,
      pushUp: 100,
      sitUp: 100,
      shuttleRun: 58,
      bateraiA: 52,
      bateraiB: 77.5,
      totalNilai: 64.75,
    },
  },
  {
    studentId: 'stu-man3ngj-18',
    order: 18,
    name: 'M. MEIKO ADI SAPUTRA AJI',
    gender: 'PUTRA',
    program: 'TNI/POLRI',
    psikotesTotal: 48,
    kesamaptaan: {
      lari: 51,
      pullUpOrChinning: 64,
      pushUp: 97,
      sitUp: 48,
      shuttleRun: 43,
      bateraiA: 51,
      bateraiB: 63,
      totalNilai: 57,
    },
    decemberKesamaptaan: {
      lari: 52,
      pullUpOrChinning: 52,
      pushUp: 100,
      sitUp: 88,
      shuttleRun: 32,
      bateraiA: 52,
      bateraiB: 68,
      totalNilai: 60,
    },
  },
  {
    studentId: 'stu-man3ngj-19',
    order: 19,
    name: 'M. WILDAN NUHARI',
    gender: 'PUTRA',
    program: 'TNI/POLRI',
    psikotesTotal: 0,
    kesamaptaan: {
      lari: 49,
      pullUpOrChinning: 64,
      pushUp: 100,
      sitUp: 100,
      shuttleRun: 56,
      bateraiA: 49,
      bateraiB: 80,
      totalNilai: 64.5,
    },
  },
  {
    studentId: 'stu-man3ngj-20',
    order: 20,
    name: 'M. ZITNI NURON ALA',
    gender: 'PUTRA',
    program: 'TNI/POLRI',
    psikotesTotal: 0,
  },
];

function buildSlugEmail(name: string, order: number): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 32);
  return `${slug || 'peserta'}.${String(order).padStart(3, '0')}@peserta.bintangcendikia.id`;
}

export function buildMan3NganjukNov2026Bundle(actorUid: string): {
  students: Student[];
  piiMap: Record<string, StudentSensitivePii>;
  registrations: StudentRegistration[];
  assessments: Assessment[];
} {
  const students: Student[] = [];
  const piiMap: Record<string, StudentSensitivePii> = {};
  const registrations: StudentRegistration[] = [];
  const rawAssessments: Assessment[] = [];

  for (const entry of MAN3_NGANJUK_NOV_2026_ENTRIES) {
    const nid = `${String(entry.order).padStart(3, '0')}-11-2026`;
    const isKedinasan = entry.program === 'KEDINASAN';

    const student: Student = {
      id: entry.studentId,
      name: entry.name,
      nis: nid,
      nid,
      registrationOrder: entry.order,
      registeredAtIso: MAN3_NGANJUK_REGISTERED_AT_ISO,
      gender: entry.gender,
      program: entry.program,
      batch: 'MAN 3 Nganjuk · November 2026',
      branchId: MAN3_NGANJUK_BRANCH_ID,
      branchName: MAN3_NGANJUK_BRANCH_NAME,
      canSelfEditBiodata: false,
      authorizedUids: [actorUid],
      createdBy: actorUid,
    };
    students.push(student);

    piiMap[entry.studentId] = {
      parentName: `Orang Tua / Wali ${entry.name}`.slice(0, 120),
      parentPhone: 'Konfirmasi via Admin',
      address: MAN3_NGANJUK_ADDRESS,
      targetAcademy: isKedinasan ? 'Sekolah Kedinasan' : 'TNI / POLRI',
    };

    const reg: StudentRegistration = {
      id: entry.studentId.replace(/^stu-/, 'reg-'),
      nid,
      registrationOrder: entry.order,
      registeredAtIso: MAN3_NGANJUK_REGISTERED_AT_ISO,
      branchId: MAN3_NGANJUK_BRANCH_ID,
      branchName: MAN3_NGANJUK_BRANCH_NAME,
      program: isKedinasan ? 'KEDINASAN' : 'TNI',
      gender: entry.gender,
      fullName: entry.name,
      birthPlace: 'Nganjuk',
      birthDate: '',
      birthPlaceDate: 'Nganjuk (Dapat dilengkapi)',
      ethnicity: 'Indonesia',
      religion: 'Islam',
      address: MAN3_NGANJUK_ADDRESS,
      phone: 'Konfirmasi via Admin',
      parentPhone: 'Konfirmasi via Wali',
      email: buildSlugEmail(entry.name, entry.order),
      fatherName: `Ayah / Wali ${entry.name}`.slice(0, 120),
      fatherJob: 'Wali Peserta',
      motherName: `Ibu / Wali ${entry.name}`.slice(0, 120),
      motherJob: 'Wali Peserta',
      siblingNames: 'Data keluarga dapat dilengkapi saat pembaruan biodata',
      schoolStatus: 'MASIH_SEKOLAH',
      schoolDetail: 'MAN 3 Nganjuk',
      educationHistory: {
        sd: 'SD / MI Sederajat',
        sdYear: '-',
        smp: 'SMP / MTs Sederajat',
        smpYear: '-',
        sma: 'MAN 3 Nganjuk',
        smaYear: '2026',
        pt: '-',
        ptYear: '-',
      },
      courses: [
        isKedinasan
          ? 'Pembinaan SKD & Kesamaptaan MAN 3 Nganjuk'
          : 'Pembinaan TNI/POLRI & Kesamaptaan MAN 3 Nganjuk',
      ],
      achievements: [],
      photoDataUrl: '',
      customFields: {},
      status: 'DITERIMA',
      adminNotes: 'Peserta Cabang MAN 3 Nganjuk — Try Out & Kesamaptaan November 2026.',
      linkedStudentId: entry.studentId,
      authorizedUids: [actorUid],
    };
    registrations.push(reg);

    if (entry.kesamaptaan) {
      rawAssessments.push({
        id: `ass-202611-${entry.studentId}`,
        studentId: entry.studentId,
        studentName: entry.name,
        gender: entry.gender,
        period: '2026-11',
        periodLabel: 'November 2026',
        category: 'KESAMAPTAAN',
        ranking: 1,
        branchRanking: 1,
        lari: entry.kesamaptaan.lari,
        pullUpOrChinning: entry.kesamaptaan.pullUpOrChinning,
        pushUp: entry.kesamaptaan.pushUp,
        sitUp: entry.kesamaptaan.sitUp,
        shuttleRun: entry.kesamaptaan.shuttleRun,
        bateraiA: entry.kesamaptaan.bateraiA,
        bateraiB: entry.kesamaptaan.bateraiB,
        totalNilai: entry.kesamaptaan.totalNilai,
        branchId: MAN3_NGANJUK_BRANCH_ID,
        branchName: MAN3_NGANJUK_BRANCH_NAME,
        teacherNotes: `Nilai Kesamaptaan Jasmani November 2026 Cabang MAN 3 Nganjuk: ${entry.kesamaptaan.totalNilai}.`,
        published: true,
        authorizedUids: [actorUid],
        createdBy: actorUid,
        updatedBy: actorUid,
      });
    }

    if (isKedinasan && entry.skd) {
      const keb = entry.kesamaptaan
        ? Number(entry.kesamaptaan.totalNilai.toFixed(2))
        : undefined;
      const skdTotal = entry.skd.total;
      const finalScore = Number(
        (0.6 * ((skdTotal * 100) / 550) + 0.15 * (keb ?? 0)).toFixed(3)
      );
      const passedPg =
        entry.skd.twk >= 65 && entry.skd.tiu >= 80 && entry.skd.tkp >= 156;
      const statusKelulusan: GraduationStatus = passedPg ? 'P/L' : 'TL';

      rawAssessments.push({
        id: `ass-202611-kedinasan-${entry.studentId}`,
        studentId: entry.studentId,
        studentName: entry.name,
        gender: entry.gender,
        period: '2026-11',
        periodLabel: 'November 2026',
        category: 'KEDINASAN',
        ranking: 1,
        branchRanking: 1,
        twk: entry.skd.twk,
        tiu: entry.skd.tiu,
        tkp: entry.skd.tkp,
        skdTotal,
        kesehatan: '',
        psikotes: '',
        ...(keb !== undefined ? { kebugaran: keb } : {}),
        wawancara: 0,
        prestasi: 0,
        finalScore,
        totalNilai: finalScore,
        statusKelulusan,
        branchId: MAN3_NGANJUK_BRANCH_ID,
        branchName: MAN3_NGANJUK_BRANCH_NAME,
        teacherNotes: `Try Out SKD November 2026 (MAN 3 Nganjuk): TWK ${entry.skd.twk}, TIU ${entry.skd.tiu}, TKP ${entry.skd.tkp} (Total SKD ${skdTotal})${keb !== undefined ? `, Kesamaptaan ${keb}` : ''}.`,
        published: true,
        authorizedUids: [actorUid],
        createdBy: actorUid,
        updatedBy: actorUid,
      });
    }

    if (!isKedinasan && entry.psikotesTotal !== undefined) {
      const psiVal = Number(entry.psikotesTotal.toFixed(2));
      const psiKet = psiVal === 0 ? 'PROSES' : psiVal >= 61 ? 'MS' : 'TMS';
      const psiStatus: GraduationStatus =
        psiVal === 0 ? 'PROSES' : psiVal >= 61 ? 'MS' : 'TL';

      rawAssessments.push({
        id: `ass-202611-psikotes-${entry.studentId}`,
        studentId: entry.studentId,
        studentName: entry.name,
        gender: entry.gender,
        period: '2026-11',
        periodLabel: 'November 2026',
        category: 'PSIKOTES',
        ranking: 1,
        branchRanking: 1,
        psikotes: psiKet,
        finalScore: psiVal,
        totalNilai: psiVal,
        statusKelulusan: psiStatus,
        branchId: MAN3_NGANJUK_BRANCH_ID,
        branchName: MAN3_NGANJUK_BRANCH_NAME,
        teacherNotes:
          psiVal === 0
            ? 'Menunggu nilai Try Out Psikotes November 2026 Cabang MAN 3 Nganjuk.'
            : `Nilai Psikotes Try Out November 2026 Cabang MAN 3 Nganjuk: ${psiVal} (${psiKet}).`,
        published: true,
        authorizedUids: [actorUid],
        createdBy: actorUid,
        updatedBy: actorUid,
      });
    }
    if (entry.decemberKesamaptaan) {
      rawAssessments.push({
        id: `ass-202612-${entry.studentId}`,
        studentId: entry.studentId,
        studentName: entry.name,
        gender: entry.gender,
        period: '2026-12',
        periodLabel: 'Desember 2026',
        category: 'KESAMAPTAAN',
        ranking: 1,
        branchRanking: 1,
        lari: entry.decemberKesamaptaan.lari,
        pullUpOrChinning: entry.decemberKesamaptaan.pullUpOrChinning,
        pushUp: entry.decemberKesamaptaan.pushUp,
        sitUp: entry.decemberKesamaptaan.sitUp,
        shuttleRun: entry.decemberKesamaptaan.shuttleRun,
        bateraiA: entry.decemberKesamaptaan.bateraiA,
        bateraiB: entry.decemberKesamaptaan.bateraiB,
        totalNilai: entry.decemberKesamaptaan.totalNilai,
        branchId: MAN3_NGANJUK_BRANCH_ID,
        branchName: MAN3_NGANJUK_BRANCH_NAME,
        teacherNotes: `Nilai Kesamaptaan Jasmani Desember 2026 Cabang MAN 3 Nganjuk: ${entry.decemberKesamaptaan.totalNilai}.`,
        published: true,
        authorizedUids: [actorUid],
        createdBy: actorUid,
        updatedBy: actorUid,
      });
    }
  }

  const assessments = recomputeAllAssessmentRankings(rawAssessments, students);
  return { students, piiMap, registrations, assessments };
}

export function buildMan3NganjukDec2026Assessments(
  actorUid: string
): Assessment[] {
  const list: Assessment[] = [];
  for (const entry of MAN3_NGANJUK_NOV_2026_ENTRIES) {
    if (!entry.decemberKesamaptaan) continue;
    list.push({
      id: `ass-202612-${entry.studentId}`,
      studentId: entry.studentId,
      studentName: entry.name,
      gender: entry.gender,
      period: '2026-12',
      periodLabel: 'Desember 2026',
      category: 'KESAMAPTAAN',
      ranking: 1,
      branchRanking: 1,
      lari: entry.decemberKesamaptaan.lari,
      pullUpOrChinning: entry.decemberKesamaptaan.pullUpOrChinning,
      pushUp: entry.decemberKesamaptaan.pushUp,
      sitUp: entry.decemberKesamaptaan.sitUp,
      shuttleRun: entry.decemberKesamaptaan.shuttleRun,
      bateraiA: entry.decemberKesamaptaan.bateraiA,
      bateraiB: entry.decemberKesamaptaan.bateraiB,
      totalNilai: entry.decemberKesamaptaan.totalNilai,
      branchId: MAN3_NGANJUK_BRANCH_ID,
      branchName: MAN3_NGANJUK_BRANCH_NAME,
      teacherNotes: `Nilai Kesamaptaan Jasmani Desember 2026 Cabang MAN 3 Nganjuk: ${entry.decemberKesamaptaan.totalNilai}.`,
      published: true,
      authorizedUids: [actorUid],
      createdBy: actorUid,
      updatedBy: actorUid,
    });
  }
  return list;
}
