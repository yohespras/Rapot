import type {
  Assessment,
  GenderType,
  Student,
  StudentRegistration,
  StudentSensitivePii,
} from '../types.ts';

export interface November2026ParticipantRow {
  studentId: string;
  order: number;
  nid: string;
  gender: GenderType;
  ranking: number;
  name: string;
  lari: number;
  pullUpOrChinning: number;
  pushUp: number;
  sitUp: number;
  shuttleRun: number;
  bateraiA: number;
  bateraiB: number;
  totalNilai: number;
}

interface RawPdfRow {
  ranking: number;
  name: string;
  lari: number;
  pullUpOrChinning: number;
  pushUp: number;
  sitUp: number;
  shuttleRun: number;
  bateraiA: number;
  bateraiB: number;
  totalNilai: number;
}

const RAW_PUTRA_NOVEMBER_2026: RawPdfRow[] = [
  { ranking: 1, name: 'SADEWA M. A.', lari: 79, pullUpOrChinning: 100, pushUp: 100, sitUp: 100, shuttleRun: 47, bateraiA: 79, bateraiB: 86.75, totalNilai: 82.875 },
  { ranking: 2, name: 'NUR HASAN ABI JADID N.', lari: 65, pullUpOrChinning: 82, pushUp: 100, sitUp: 96, shuttleRun: 51, bateraiA: 65, bateraiB: 82.25, totalNilai: 80 },
  { ranking: 3, name: 'DITMAR HARGO YUDAN', lari: 69, pullUpOrChinning: 100, pushUp: 100, sitUp: 100, shuttleRun: 45, bateraiA: 69, bateraiB: 86.25, totalNilai: 77.625 },
  { ranking: 4, name: 'ZULFAN HAMDANA', lari: 67, pullUpOrChinning: 70, pushUp: 100, sitUp: 100, shuttleRun: 56, bateraiA: 67, bateraiB: 81.5, totalNilai: 74.25 },
  { ranking: 5, name: 'SYAFFARIZAL KAKA A.L.', lari: 69, pullUpOrChinning: 94, pushUp: 100, sitUp: 92, shuttleRun: 30, bateraiA: 69, bateraiB: 79, totalNilai: 74 },
  { ranking: 6, name: 'BRAMESTI GALANG M.', lari: 66, pullUpOrChinning: 70, pushUp: 100, sitUp: 100, shuttleRun: 51, bateraiA: 66, bateraiB: 80.25, totalNilai: 73.125 },
  { ranking: 7, name: "MA'ARIF BAGUS G.", lari: 66, pullUpOrChinning: 76, pushUp: 100, sitUp: 96, shuttleRun: 36, bateraiA: 66, bateraiB: 77, totalNilai: 71.5 },
  { ranking: 8, name: 'ALIF SANJIV AL-ZAMROZI', lari: 68, pullUpOrChinning: 70, pushUp: 100, sitUp: 100, shuttleRun: 28, bateraiA: 68, bateraiB: 74.5, totalNilai: 71.25 },
  { ranking: 9, name: 'PUJI AHMAD W.', lari: 57, pullUpOrChinning: 100, pushUp: 100, sitUp: 100, shuttleRun: 34, bateraiA: 57, bateraiB: 83.5, totalNilai: 70.25 },
  { ranking: 10, name: 'YOGA AZIZ PRATAMA', lari: 65, pullUpOrChinning: 58, pushUp: 100, sitUp: 100, shuttleRun: 40, bateraiA: 65, bateraiB: 74.5, totalNilai: 69.75 },
  { ranking: 11, name: 'IDAFI DIWANGGA A.', lari: 66, pullUpOrChinning: 46, pushUp: 100, sitUp: 100, shuttleRun: 41, bateraiA: 66, bateraiB: 71.75, totalNilai: 68.875 },
  { ranking: 12, name: 'EDWIN TRI B.', lari: 48, pullUpOrChinning: 100, pushUp: 100, sitUp: 100, shuttleRun: 56, bateraiA: 48, bateraiB: 89, totalNilai: 68.5 },
  { ranking: 13, name: 'M. AFIF UBAIDILLAH', lari: 56, pullUpOrChinning: 76, pushUp: 100, sitUp: 100, shuttleRun: 40, bateraiA: 56, bateraiB: 79, totalNilai: 67.5 },
  { ranking: 14, name: 'OKY SETIABUDI', lari: 57, pullUpOrChinning: 76, pushUp: 100, sitUp: 100, shuttleRun: 32, bateraiA: 57, bateraiB: 77, totalNilai: 67 },
  { ranking: 15, name: 'M. WILDAN NUHARI', lari: 49, pullUpOrChinning: 64, pushUp: 100, sitUp: 100, shuttleRun: 56, bateraiA: 49, bateraiB: 80, totalNilai: 64.5 },
  { ranking: 16, name: 'M. AHDA AKMALUDDIN', lari: 56, pullUpOrChinning: 82, pushUp: 100, sitUp: 80, shuttleRun: 19, bateraiA: 56, bateraiB: 70.25, totalNilai: 63.125 },
  { ranking: 17, name: 'ANGGA EKA RADITYA', lari: 54, pullUpOrChinning: 26, pushUp: 100, sitUp: 100, shuttleRun: 58, bateraiA: 54, bateraiB: 71, totalNilai: 62.5 },
  { ranking: 18, name: 'MOH. CHOIRUL A.A.W.', lari: 45, pullUpOrChinning: 64, pushUp: 100, sitUp: 100, shuttleRun: 45, bateraiA: 45, bateraiB: 77.25, totalNilai: 61.125 },
  { ranking: 19, name: 'ALDO BRIKA RIZKY PUTRA P.', lari: 38, pullUpOrChinning: 100, pushUp: 100, sitUp: 100, shuttleRun: 32, bateraiA: 38, bateraiB: 83, totalNilai: 60.5 },
  { ranking: 20, name: 'RASTRA INDRA W.', lari: 43, pullUpOrChinning: 76, pushUp: 100, sitUp: 100, shuttleRun: 29, bateraiA: 43, bateraiB: 76.25, totalNilai: 59.625 },
  { ranking: 21, name: 'SAPTA EVANDA R.', lari: 51, pullUpOrChinning: 88, pushUp: 73, sitUp: 100, shuttleRun: 11, bateraiA: 51, bateraiB: 68, totalNilai: 59.5 },
  { ranking: 22, name: 'WIARDENTHA G.I', lari: 52, pullUpOrChinning: 35, pushUp: 100, sitUp: 100, shuttleRun: 28, bateraiA: 52, bateraiB: 65.75, totalNilai: 58.875 },
  { ranking: 23, name: 'DENDY HENDRO', lari: 65, pullUpOrChinning: 20, pushUp: 79, sitUp: 68, shuttleRun: 41, bateraiA: 65, bateraiB: 52, totalNilai: 58.5 },
  { ranking: 24, name: 'AHMAD MAULANA H. Q.', lari: 57, pullUpOrChinning: 26, pushUp: 67, sitUp: 100, shuttleRun: 47, bateraiA: 57, bateraiB: 60, totalNilai: 58.5 },
  { ranking: 25, name: "DHIYA' TSANI K.", lari: 55, pullUpOrChinning: 8, pushUp: 100, sitUp: 100, shuttleRun: 36, bateraiA: 55, bateraiB: 61, totalNilai: 58 },
  { ranking: 26, name: 'M. MEIKO ADI S.A.', lari: 51, pullUpOrChinning: 64, pushUp: 97, sitUp: 48, shuttleRun: 43, bateraiA: 51, bateraiB: 63, totalNilai: 57 },
  { ranking: 27, name: 'KRISHNA NUHA A.', lari: 51, pullUpOrChinning: 32, pushUp: 100, sitUp: 100, shuttleRun: 20, bateraiA: 51, bateraiB: 63, totalNilai: 57 },
  { ranking: 28, name: 'BAGUS W.', lari: 53, pullUpOrChinning: 0, pushUp: 88, sitUp: 84, shuttleRun: 64, bateraiA: 53, bateraiB: 59, totalNilai: 56 },
  { ranking: 29, name: 'AXELLE GAVIN S.', lari: 52, pullUpOrChinning: 58, pushUp: 79, sitUp: 88, shuttleRun: 13, bateraiA: 52, bateraiB: 59.5, totalNilai: 55.75 },
  { ranking: 30, name: 'M. WILDAN DWI P.', lari: 35, pullUpOrChinning: 58, pushUp: 100, sitUp: 100, shuttleRun: 47, bateraiA: 35, bateraiB: 76.25, totalNilai: 55.625 },
  { ranking: 31, name: 'ANDI DWI ARDIAN', lari: 58, pullUpOrChinning: 39, pushUp: 82, sitUp: 68, shuttleRun: 24, bateraiA: 58, bateraiB: 53.25, totalNilai: 55.625 },
  { ranking: 32, name: 'SAFRIZAL RENDY', lari: 42, pullUpOrChinning: 64, pushUp: 73, sitUp: 88, shuttleRun: 45, bateraiA: 42, bateraiB: 67.5, totalNilai: 54.75 },
  { ranking: 33, name: 'ALFIN POETRA R.', lari: 43, pullUpOrChinning: 46, pushUp: 100, sitUp: 100, shuttleRun: 17, bateraiA: 43, bateraiB: 65.75, totalNilai: 54.375 },
  { ranking: 34, name: 'M ILMI AKBAR A.', lari: 48, pullUpOrChinning: 39, pushUp: 100, sitUp: 60, shuttleRun: 43, bateraiA: 48, bateraiB: 60.5, totalNilai: 54.25 },
  { ranking: 35, name: 'LEO ROMADHON', lari: 43, pullUpOrChinning: 52, pushUp: 100, sitUp: 80, shuttleRun: 30, bateraiA: 43, bateraiB: 65.5, totalNilai: 54.25 },
  { ranking: 36, name: 'HISYAM NIRWASITA', lari: 49, pullUpOrChinning: 14, pushUp: 79, sitUp: 100, shuttleRun: 36, bateraiA: 49, bateraiB: 57.25, totalNilai: 53.125 },
  { ranking: 37, name: 'GUSTIAN ABIYU W.', lari: 34, pullUpOrChinning: 58, pushUp: 94, sitUp: 84, shuttleRun: 47, bateraiA: 34, bateraiB: 70.75, totalNilai: 52.375 },
  { ranking: 38, name: 'AHMAD ARYA ILHAM A.', lari: 44, pullUpOrChinning: 32, pushUp: 100, sitUp: 100, shuttleRun: 6, bateraiA: 44, bateraiB: 59.5, totalNilai: 51.75 },
  { ranking: 39, name: 'YORDAN SURYA U.', lari: 52, pullUpOrChinning: 58, pushUp: 55, sitUp: 76, shuttleRun: 10, bateraiA: 52, bateraiB: 49.75, totalNilai: 50.875 },
  { ranking: 40, name: 'ELOK NURALVIAN', lari: 45, pullUpOrChinning: 20, pushUp: 100, sitUp: 88, shuttleRun: 19, bateraiA: 45, bateraiB: 56.75, totalNilai: 50.875 },
  { ranking: 41, name: 'MUHAMMAD KRISHNA DWIYANTO', lari: 45, pullUpOrChinning: 0, pushUp: 100, sitUp: 100, shuttleRun: 22, bateraiA: 45, bateraiB: 55.5, totalNilai: 50.25 },
  { ranking: 42, name: 'NUR IQBAL HASAN', lari: 40, pullUpOrChinning: 76, pushUp: 40, sitUp: 88, shuttleRun: 38, bateraiA: 40, bateraiB: 60.5, totalNilai: 50.25 },
  { ranking: 43, name: 'RAYHAN EZZAN', lari: 66, pullUpOrChinning: 64, pushUp: 64, sitUp: 84, shuttleRun: 47, bateraiA: 66, bateraiB: 64.75, totalNilai: 50 },
  { ranking: 44, name: 'ACHAM ROSI YOGA P.', lari: 42, pullUpOrChinning: 26, pushUp: 85, sitUp: 76, shuttleRun: 43, bateraiA: 42, bateraiB: 57.5, totalNilai: 49.75 },
  { ranking: 45, name: 'MOCH. YOFA A.', lari: 34, pullUpOrChinning: 58, pushUp: 91, sitUp: 100, shuttleRun: 0, bateraiA: 34, bateraiB: 62.25, totalNilai: 48.125 },
  { ranking: 46, name: 'REGANATA JIBRILLIANT G.', lari: 48, pullUpOrChinning: 14, pushUp: 64, sitUp: 88, shuttleRun: 26, bateraiA: 48, bateraiB: 48, totalNilai: 48 },
  { ranking: 47, name: 'FARREL ADNAN P.', lari: 36, pullUpOrChinning: 39, pushUp: 79, sitUp: 100, shuttleRun: 19, bateraiA: 36, bateraiB: 59.25, totalNilai: 47.625 },
  { ranking: 48, name: 'ANDI NUGROHO', lari: 28, pullUpOrChinning: 82, pushUp: 100, sitUp: 68, shuttleRun: 15, bateraiA: 28, bateraiB: 66.25, totalNilai: 47.125 },
  { ranking: 49, name: 'TANZILU NUR ROHMAN', lari: 32, pullUpOrChinning: 58, pushUp: 82, sitUp: 100, shuttleRun: 0, bateraiA: 32, bateraiB: 60, totalNilai: 46 },
  { ranking: 50, name: 'DAMAS R.', lari: 26, pullUpOrChinning: 35, pushUp: 94, sitUp: 100, shuttleRun: 34, bateraiA: 26, bateraiB: 65.75, totalNilai: 45.875 },
  { ranking: 51, name: 'ILHAM KURNIAWAN RIZKI', lari: 44, pullUpOrChinning: 0, pushUp: 79, sitUp: 60, shuttleRun: 52, bateraiA: 44, bateraiB: 47.75, totalNilai: 45.875 },
  { ranking: 52, name: 'AHMAD REZA ABDUL LATIF', lari: 29, pullUpOrChinning: 52, pushUp: 85, sitUp: 72, shuttleRun: 36, bateraiA: 29, bateraiB: 61.25, totalNilai: 45.125 },
  { ranking: 53, name: 'JABAR UBAIDILAH A.', lari: 46, pullUpOrChinning: 4, pushUp: 46, sitUp: 88, shuttleRun: 38, bateraiA: 46, bateraiB: 44, totalNilai: 45 },
  { ranking: 54, name: 'RANDISCA FLETA P.', lari: 20, pullUpOrChinning: 40, pushUp: 100, sitUp: 100, shuttleRun: 40, bateraiA: 20, bateraiB: 70, totalNilai: 45 },
  { ranking: 55, name: 'HAIKAL FAHRI AKBAR', lari: 41, pullUpOrChinning: 4, pushUp: 79, sitUp: 84, shuttleRun: 10, bateraiA: 41, bateraiB: 44.25, totalNilai: 42.625 },
  { ranking: 56, name: 'RAFIF FAHRIZAL S.', lari: 37, pullUpOrChinning: 0, pushUp: 94, sitUp: 80, shuttleRun: 15, bateraiA: 37, bateraiB: 47.25, totalNilai: 42.125 },
  { ranking: 57, name: 'MADA MAHENDRA', lari: 52, pullUpOrChinning: 0, pushUp: 46, sitUp: 56, shuttleRun: 21, bateraiA: 52, bateraiB: 30.75, totalNilai: 41.375 },
  { ranking: 58, name: 'RIYVAN NAUFAL F.N.', lari: 26, pullUpOrChinning: 0, pushUp: 97, sitUp: 100, shuttleRun: 22, bateraiA: 26, bateraiB: 54.75, totalNilai: 40.375 },
  { ranking: 59, name: 'MAULANA RAMADHAN', lari: 15, pullUpOrChinning: 39, pushUp: 79, sitUp: 100, shuttleRun: 45, bateraiA: 15, bateraiB: 65.75, totalNilai: 40.375 },
  { ranking: 60, name: 'AZLAN FATIR R.', lari: 35, pullUpOrChinning: 8, pushUp: 50, sitUp: 80, shuttleRun: 36, bateraiA: 35, bateraiB: 43.5, totalNilai: 39.25 },
  { ranking: 61, name: 'ARYA TRESNO W.', lari: 36, pullUpOrChinning: 0, pushUp: 94, sitUp: 41, shuttleRun: 32, bateraiA: 36, bateraiB: 41.75, totalNilai: 38.875 },
  { ranking: 62, name: 'AHMAD GALIH F.', lari: 38, pullUpOrChinning: 0, pushUp: 40, sitUp: 80, shuttleRun: 38, bateraiA: 38, bateraiB: 39.5, totalNilai: 38.75 },
  { ranking: 63, name: 'NHOA DIASMYKA A. W.', lari: 41, pullUpOrChinning: 20, pushUp: 55, sitUp: 64, shuttleRun: 4, bateraiA: 41, bateraiB: 35.75, totalNilai: 38.375 },
  { ranking: 64, name: 'M ZAIM FADLI NASRULAH', lari: 33, pullUpOrChinning: 26, pushUp: 64, sitUp: 38, shuttleRun: 47, bateraiA: 33, bateraiB: 43.75, totalNilai: 38.375 },
  { ranking: 65, name: 'ALIF OKTASANDY T.I.', lari: 14, pullUpOrChinning: 52, pushUp: 64, sitUp: 100, shuttleRun: 32, bateraiA: 14, bateraiB: 62, totalNilai: 38 },
  { ranking: 66, name: 'PAMBUDI UTAMA GILANG PRASETYA P.', lari: 27, pullUpOrChinning: 14, pushUp: 64, sitUp: 100, shuttleRun: 15, bateraiA: 27, bateraiB: 48.25, totalNilai: 37.625 },
  { ranking: 67, name: 'DIANDRA NADHIF', lari: 32, pullUpOrChinning: 26, pushUp: 79, sitUp: 64, shuttleRun: 0, bateraiA: 32, bateraiB: 42.25, totalNilai: 37.125 },
  { ranking: 68, name: 'DANIEL MAHHA DWITAMA', lari: 28, pullUpOrChinning: 14, pushUp: 73, sitUp: 52, shuttleRun: 38, bateraiA: 28, bateraiB: 44.25, totalNilai: 36.125 },
  { ranking: 69, name: 'ALDO BIMA', lari: 34, pullUpOrChinning: 0, pushUp: 52, sitUp: 52, shuttleRun: 40, bateraiA: 34, bateraiB: 36, totalNilai: 35 },
  { ranking: 70, name: 'WISNU WARDANA M.', lari: 38, pullUpOrChinning: 32, pushUp: 34, sitUp: 38, shuttleRun: 0, bateraiA: 38, bateraiB: 26, totalNilai: 32 },
  { ranking: 71, name: 'HADFI FIKRAR RASID', lari: 37, pullUpOrChinning: 0, pushUp: 55, sitUp: 68, shuttleRun: 2, bateraiA: 37, bateraiB: 31.25, totalNilai: 34.125 },
  { ranking: 72, name: 'M. FAIQ AZIZI S.', lari: 34, pullUpOrChinning: 0, pushUp: 46, sitUp: 64, shuttleRun: 17, bateraiA: 34, bateraiB: 31.75, totalNilai: 32.875 },
  { ranking: 73, name: 'MOCHAMAD NIZAM Z.R.', lari: 6, pullUpOrChinning: 14, pushUp: 100, sitUp: 80, shuttleRun: 45, bateraiA: 6, bateraiB: 59.75, totalNilai: 32.875 },
  { ranking: 74, name: 'ABDUL AZIS W.', lari: 33, pullUpOrChinning: 14, pushUp: 76, sitUp: 10, shuttleRun: 21, bateraiA: 33, bateraiB: 30.25, totalNilai: 31.625 },
  { ranking: 75, name: 'SATRIA PUTRA H.', lari: 15, pullUpOrChinning: 20, pushUp: 64, sitUp: 64, shuttleRun: 43, bateraiA: 15, bateraiB: 47.75, totalNilai: 31.375 },
  { ranking: 76, name: 'RAKA YURIS PRABOWO', lari: 23, pullUpOrChinning: 14, pushUp: 55, sitUp: 88, shuttleRun: 0, bateraiA: 23, bateraiB: 39.25, totalNilai: 31.125 },
  { ranking: 77, name: 'FAUZAN A.P.S.', lari: 4, pullUpOrChinning: 22, pushUp: 100, sitUp: 100, shuttleRun: 0, bateraiA: 4, bateraiB: 55.5, totalNilai: 29.75 },
  { ranking: 78, name: 'WAHYU TRI HARIANTO', lari: 30, pullUpOrChinning: 0, pushUp: 76, sitUp: 22, shuttleRun: 15, bateraiA: 30, bateraiB: 28.25, totalNilai: 29.125 },
  { ranking: 79, name: 'RAFEL ARMYNANDO R.P.', lari: 0, pullUpOrChinning: 36, pushUp: 64, sitUp: 92, shuttleRun: 32, bateraiA: 0, bateraiB: 56, totalNilai: 28 },
  { ranking: 80, name: 'MUHAMMAD DAVID S.', lari: 33, pullUpOrChinning: 0, pushUp: 64, sitUp: 28, shuttleRun: 0, bateraiA: 33, bateraiB: 23, totalNilai: 28 },
  { ranking: 81, name: 'JANUAR NANDA S.', lari: 18, pullUpOrChinning: 46, pushUp: 55, sitUp: 41, shuttleRun: 0, bateraiA: 18, bateraiB: 35.5, totalNilai: 26.75 },
  { ranking: 82, name: 'M. AKMA ARTHUR ROKHIM', lari: 19, pullUpOrChinning: 4, pushUp: 88, sitUp: 30, shuttleRun: 0, bateraiA: 19, bateraiB: 30.5, totalNilai: 24.75 },
  { ranking: 83, name: 'M. HAVIN AL-AQIEL', lari: 14, pullUpOrChinning: 0, pushUp: 64, sitUp: 68, shuttleRun: 6, bateraiA: 14, bateraiB: 34.5, totalNilai: 24.25 },
  { ranking: 84, name: 'FADHIL AGHA UTOMO', lari: 0, pullUpOrChinning: 37, pushUp: 50, sitUp: 100, shuttleRun: 6, bateraiA: 0, bateraiB: 48.25, totalNilai: 24.125 },
  { ranking: 85, name: 'ROFIQ', lari: 0, pullUpOrChinning: 39, pushUp: 42, sitUp: 80, shuttleRun: 30, bateraiA: 0, bateraiB: 47.75, totalNilai: 23.875 },
  { ranking: 86, name: 'M. REHAN P.', lari: 0, pullUpOrChinning: 16, pushUp: 52, sitUp: 100, shuttleRun: 0, bateraiA: 0, bateraiB: 42, totalNilai: 21 },
  { ranking: 87, name: 'RAKSAKA EUTHA P.A.', lari: 18, pullUpOrChinning: 0, pushUp: 58, sitUp: 32, shuttleRun: 0, bateraiA: 18, bateraiB: 22.5, totalNilai: 20.25 },
  { ranking: 88, name: 'ARSYAD FATHURRAHMAN HAFID', lari: 8, pullUpOrChinning: 0, pushUp: 58, sitUp: 18, shuttleRun: 21, bateraiA: 8, bateraiB: 24.25, totalNilai: 16.125 },
  { ranking: 89, name: 'FHVIO', lari: 9, pullUpOrChinning: 0, pushUp: 46, sitUp: 28, shuttleRun: 11, bateraiA: 9, bateraiB: 21.25, totalNilai: 15.125 },
  { ranking: 90, name: 'ALZAVINO MUTTAFAQUN A.J.P', lari: 0, pullUpOrChinning: 15, pushUp: 38, sitUp: 41, shuttleRun: 0, bateraiA: 0, bateraiB: 23.5, totalNilai: 11.75 },
  { ranking: 91, name: 'RAIHAN ABDILLAH', lari: 0, pullUpOrChinning: 5, pushUp: 40, sitUp: 48, shuttleRun: 0, bateraiA: 0, bateraiB: 23.25, totalNilai: 11.625 },
  { ranking: 92, name: 'AZZAMADITYA HEYUNDA', lari: 1, pullUpOrChinning: 0, pushUp: 34, sitUp: 48, shuttleRun: 0, bateraiA: 1, bateraiB: 20.5, totalNilai: 10.75 },
];

const RAW_PUTRI_NOVEMBER_2026: RawPdfRow[] = [
  { ranking: 1, name: 'NOVITA DWI WULAN SARI', lari: 33, pullUpOrChinning: 45, pushUp: 100, sitUp: 100, shuttleRun: 72, bateraiA: 33, bateraiB: 79.25, totalNilai: 56.125 },
  { ranking: 2, name: 'TERRYZIA AFIFIELDA S.', lari: 45, pullUpOrChinning: 22, pushUp: 48, sitUp: 91, shuttleRun: 85, bateraiA: 45, bateraiB: 61.5, totalNilai: 53.25 },
  { ranking: 3, name: 'IKMILAL KAUNAIN', lari: 33, pullUpOrChinning: 40, pushUp: 76, sitUp: 73, shuttleRun: 75, bateraiA: 33, bateraiB: 66, totalNilai: 49.5 },
  { ranking: 4, name: 'ALFIYARIZQY NURILMI A.', lari: 37, pullUpOrChinning: 12, pushUp: 72, sitUp: 66, shuttleRun: 81, bateraiA: 37, bateraiB: 57.75, totalNilai: 47.375 },
  { ranking: 5, name: 'RAYYA VASTHI ANANDINI', lari: 29, pullUpOrChinning: 27, pushUp: 97, sitUp: 60, shuttleRun: 75, bateraiA: 29, bateraiB: 64.75, totalNilai: 46.875 },
  { ranking: 6, name: 'FELIA DWI OCTAVIONA', lari: 32, pullUpOrChinning: 40, pushUp: 86, sitUp: 60, shuttleRun: 60, bateraiA: 32, bateraiB: 61.5, totalNilai: 46.75 },
  { ranking: 7, name: 'RIMA NUR AINI', lari: 20, pullUpOrChinning: 52, pushUp: 100, sitUp: 64, shuttleRun: 76, bateraiA: 20, bateraiB: 73, totalNilai: 46.5 },
  { ranking: 8, name: 'DESINTA TRIHAP S.', lari: 26, pullUpOrChinning: 42, pushUp: 65, sitUp: 42, shuttleRun: 90, bateraiA: 26, bateraiB: 59.75, totalNilai: 42.875 },
  { ranking: 9, name: 'DEVI CHEZA P.', lari: 24, pullUpOrChinning: 32, pushUp: 76, sitUp: 66, shuttleRun: 68, bateraiA: 24, bateraiB: 60.5, totalNilai: 42.25 },
  { ranking: 10, name: 'SITI SHANDY R.', lari: 25, pullUpOrChinning: 47, pushUp: 76, sitUp: 42, shuttleRun: 62, bateraiA: 25, bateraiB: 56.75, totalNilai: 40.875 },
  { ranking: 11, name: 'ARINA HUSNIASARI', lari: 40, pullUpOrChinning: 1, pushUp: 55, sitUp: 26, shuttleRun: 75, bateraiA: 40, bateraiB: 39.25, totalNilai: 39.625 },
  { ranking: 12, name: 'ANDITA GANTARI J.P', lari: 25, pullUpOrChinning: 5, pushUp: 76, sitUp: 60, shuttleRun: 71, bateraiA: 25, bateraiB: 53, totalNilai: 39 },
  { ranking: 13, name: 'NAYLA AURA ALSHAF', lari: 20, pullUpOrChinning: 27, pushUp: 93, sitUp: 42, shuttleRun: 54, bateraiA: 20, bateraiB: 54, totalNilai: 37 },
  { ranking: 14, name: 'BUNGA CHANTYKA A.', lari: 31, pullUpOrChinning: 2, pushUp: 65, sitUp: 29, shuttleRun: 64, bateraiA: 31, bateraiB: 40, totalNilai: 35.5 },
  { ranking: 15, name: 'AGINTA AULIA A.', lari: 21, pullUpOrChinning: 10, pushUp: 79, sitUp: 37, shuttleRun: 64, bateraiA: 21, bateraiB: 47.5, totalNilai: 34.25 },
  { ranking: 16, name: 'PRAMITHA VIRAINIA A.P.', lari: 24, pullUpOrChinning: 7, pushUp: 65, sitUp: 42, shuttleRun: 63, bateraiA: 24, bateraiB: 44.25, totalNilai: 34.125 },
  { ranking: 17, name: 'MARHIZA ANJARWATI D.A.', lari: 29, pullUpOrChinning: 1, pushUp: 58, sitUp: 21, shuttleRun: 76, bateraiA: 29, bateraiB: 39, totalNilai: 34 },
  { ranking: 18, name: 'DAVINA AULIA E.', lari: 12, pullUpOrChinning: 12, pushUp: 100, sitUp: 33, shuttleRun: 59, bateraiA: 12, bateraiB: 51, totalNilai: 31.5 },
  { ranking: 19, name: 'KESYA AULIA S. P', lari: 20, pullUpOrChinning: 1, pushUp: 55, sitUp: 26, shuttleRun: 56, bateraiA: 20, bateraiB: 34.5, totalNilai: 27.25 },
  { ranking: 20, name: 'NABILA KHAISYA P.', lari: 12, pullUpOrChinning: 10, pushUp: 55, sitUp: 39, shuttleRun: 43, bateraiA: 12, bateraiB: 36.75, totalNilai: 24.375 },
];

export const NOVEMBER_2026_REGISTERED_AT_ISO = '2026-11-01T08:00:00.000Z';

export const NOVEMBER_2026_PARTICIPANTS: November2026ParticipantRow[] = [
  ...RAW_PUTRA_NOVEMBER_2026.map((row, idx) => {
    const order = idx + 1;
    const nid = `${String(order).padStart(3, '0')}-11-2026`;
    return {
      ...row,
      studentId: `stu-nov26-putra-${String(idx + 1).padStart(2, '0')}`,
      order,
      nid,
      gender: 'PUTRA' as const,
    };
  }),
  ...RAW_PUTRI_NOVEMBER_2026.map((row, idx) => {
    const order = RAW_PUTRA_NOVEMBER_2026.length + idx + 1;
    const nid = `${String(order).padStart(3, '0')}-11-2026`;
    return {
      ...row,
      studentId: `stu-nov26-putri-${String(idx + 1).padStart(2, '0')}`,
      order,
      nid,
      gender: 'PUTRI' as const,
    };
  }),
];

function buildEmailSlug(name: string, order: number): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 32);
  return `${base || 'peserta'}.${String(order).padStart(3, '0')}`;
}

export function buildNovember2026DefaultPii(
  row: November2026ParticipantRow
): StudentSensitivePii {
  return {
    parentName: `Orang Tua / Wali ${row.name}`.slice(0, 120),
    parentPhone: 'Konfirmasi via Admin',
    address: 'Sekretariat Bintang Cendikia (Dapat diedit sesuai domisili)',
    targetAcademy: 'TNI / POLRI',
  };
}

export function buildNovember2026StudentRecord(
  row: November2026ParticipantRow,
  actorUid: string
): Student {
  return {
    id: row.studentId,
    name: row.name,
    nis: row.nid,
    nid: row.nid,
    registrationOrder: row.order,
    registeredAtIso: NOVEMBER_2026_REGISTERED_AT_ISO,
    gender: row.gender,
    program: 'TNI/POLRI',
    batch: 'Gelombang I 2026',
    branchId: 'pusat',
    branchName: 'Sekretariat Pusat',
    authorizedUids: [actorUid],
    createdBy: actorUid,
  };
}

export function buildNovember2026AssessmentRecord(
  row: November2026ParticipantRow,
  actorUid: string
): Assessment {
  return {
    id: `ass-202611-${row.studentId}`,
    studentId: row.studentId,
    studentName: row.name,
    gender: row.gender,
    period: '2026-11',
    periodLabel: 'November 2026',
    category: 'KESAMAPTAAN',
    ranking: row.ranking,
    branchRanking: row.ranking,
    lari: row.lari,
    pullUpOrChinning: row.pullUpOrChinning,
    pushUp: row.pushUp,
    sitUp: row.sitUp,
    shuttleRun: row.shuttleRun,
    bateraiA: row.bateraiA,
    bateraiB: row.bateraiB,
    totalNilai: row.totalNilai,
    branchId: 'pusat',
    branchName: 'Sekretariat Pusat',
    published: true,
    authorizedUids: [actorUid],
    createdBy: actorUid,
    updatedBy: actorUid,
  };
}

export function buildNovember2026RegistrationId(studentId: string): string {
  return studentId.replace(/^stu-/, 'reg-');
}

export function buildNovember2026RegistrationRecord(
  row: November2026ParticipantRow,
  authorizedUids: string[] = []
): StudentRegistration {
  const emailSlug = buildEmailSlug(row.name, row.order);
  return {
    id: buildNovember2026RegistrationId(row.studentId),
    nid: row.nid,
    registrationOrder: row.order,
    registeredAtIso: NOVEMBER_2026_REGISTERED_AT_ISO,
    branchId: 'pusat',
    branchName: 'Sekretariat Pusat',
    program: 'TNI',
    gender: row.gender,
    fullName: row.name,
    birthPlace: 'Indonesia',
    birthDate: '',
    birthPlaceDate: 'Indonesia (Dapat diedit)',
    ethnicity: 'Indonesia',
    religion: 'Sesuai Identitas',
    address: 'Sekretariat Bintang Cendikia (Dapat diedit sesuai domisili)',
    phone: 'Konfirmasi via Admin',
    parentPhone: 'Konfirmasi via Wali',
    email: `${emailSlug}@peserta.bintangcendikia.id`,
    fatherName: `Ayah / Wali ${row.name}`.slice(0, 120),
    fatherJob: 'Wali Peserta (Dapat diedit)',
    motherName: `Ibu / Wali ${row.name}`.slice(0, 120),
    motherJob: 'Wali Peserta (Dapat diedit)',
    siblingNames: 'Data keluarga dapat dilengkapi saat pembaruan biodata',
    schoolStatus: 'LULUS',
    schoolDetail: 'SMA / SMK / MA Sederajat (Gelombang I 2026)',
    educationHistory: {
      sd: 'SD / MI Sederajat',
      sdYear: '2019',
      smp: 'SMP / MTs Sederajat',
      smpYear: '2022',
      sma: 'SMA / SMK / MA Sederajat',
      smaYear: '2025',
      pt: '-',
      ptYear: '-',
    },
    courses: ['Pembinaan Kesamaptaan Jasmani Bintang Cendikia'],
    achievements: [
      `Peringkat #${row.ranking} ${row.gender} Kesamaptaan November 2026 (Nilai ${row.totalNilai})`,
    ],
    photoDataUrl: '',
    customFields: {},
    status: 'DITERIMA',
    adminNotes: `Peserta aktif Tes Kesamaptaan November 2026 (Peringkat #${row.ranking} ${row.gender}). Biodata siap dilengkapi/diedit.`,
    linkedStudentId: row.studentId,
    authorizedUids,
  };
}

