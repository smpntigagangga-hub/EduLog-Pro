import {
  ADMIN_EMAIL,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_LETTERHEAD,
  SUMMATIVE_UH_KEY,
  type AppDataSnapshot,
  type AttendanceSheet,
  type BkCase,
  type CurriculumPlan,
  type EffectiveWeekPlan,
  type LearningObjective,
  type LessonPlan,
  type MasterClass,
  type MasterStudent,
  type SchoolCalendar,
  type SchoolClass,
  type Student,
  type StudentGrade,
  type TeachingJournal,
  type TeachingSchedule,
  type TpScoreEntry,
  type UserProfile,
} from '../types/edulog';

import heroClassroomImg from '../assets/images/hero_edulog_classroom_1797636426422.webp';
import avatarAdminImg from '../assets/images/avatar_admin_indrakusuma_1797636426350.webp';
import avatarSitiImg from '../assets/images/avatar_guru_siti_1797636426552.webp';
import avatarBudiImg from '../assets/images/avatar_guru_budi_1797636427069.webp';

export const SEED_ADMIN_UID = 'admin_indra_kusuma';
export const SEED_GURU_1_UID = 'guru_siti_rahma';
export const SEED_GURU_2_UID = 'guru_budi_santoso';
export const SEED_BK_1_UID = 'bk_dewi_anggraini';
export const SEED_BK_2_UID = 'bk_rizal_pratama';

export const HERO_CLASSROOM_IMG = heroClassroomImg;
export const AVATAR_ADMIN_IMG = avatarAdminImg;
export const AVATAR_SITI_IMG = avatarSitiImg;
export const AVATAR_BUDI_IMG = avatarBudiImg;

const NOW = '2026-12-18T08:00:00.000Z';

export const MASTER_CLASS_7A_ID = 'mcls_vii_a';
export const MASTER_CLASS_8A_ID = 'mcls_viii_a';
export const MASTER_CLASS_9A_ID = 'mcls_ix_a';

export function createDefaultMasterData(): {
  masterClasses: MasterClass[];
  masterStudents: MasterStudent[];
  bkCases: BkCase[];
} {
  const masterClasses: MasterClass[] = [
    {
      id: MASTER_CLASS_7A_ID,
      name: 'VII-A',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      educationLevel: 'SMP',
      homeroomTeacher: 'Dra. Ratna Sari',
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: MASTER_CLASS_8A_ID,
      name: 'VIII-A',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      educationLevel: 'SMP',
      homeroomTeacher: 'Indra Kusuma, M.Pd.',
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: MASTER_CLASS_9A_ID,
      name: 'IX-A',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      educationLevel: 'SMP',
      homeroomTeacher: 'Ahmad Fauzi, S.Pd.',
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  const students8A: Array<{ nis: string; name: string; gender: 'L' | 'P' }> = [
    { nis: '262708001', name: 'Alya Putri Maharani', gender: 'P' },
    { nis: '262708002', name: 'Bagas Pratama Wijaya', gender: 'L' },
    { nis: '262708003', name: 'Citra Dewi Lestari', gender: 'P' },
    { nis: '262708004', name: 'Dimas Arya Saputra', gender: 'L' },
    { nis: '262708005', name: 'Eka Nabila Sari', gender: 'P' },
    { nis: '262708006', name: 'Fajar Ramadhan Putra', gender: 'L' },
    { nis: '262708007', name: 'Gita Cahya Ramadhani', gender: 'P' },
    { nis: '262708008', name: 'Hafiz Maulana Akbar', gender: 'L' },
    { nis: '262708009', name: 'Intan Permata Kusuma', gender: 'P' },
    { nis: '262708010', name: 'Joko Susilo Wibowo', gender: 'L' },
  ];

  const students7A: Array<{ nis: string; name: string; gender: 'L' | 'P' }> = [
    { nis: '262707001', name: 'Adinda Kirana Putri', gender: 'P' },
    { nis: '262707002', name: 'Bima Sakti Nugroho', gender: 'L' },
    { nis: '262707003', name: 'Cahya Ramadhani', gender: 'P' },
    { nis: '262707004', name: 'Daffa Rizky Pratama', gender: 'L' },
    { nis: '262707005', name: 'Elsa Novita Sari', gender: 'P' },
    { nis: '262707006', name: 'Farhan Hidayatullah', gender: 'L' },
    { nis: '262707007', name: 'Hana Safira Azzahra', gender: 'P' },
    { nis: '262707008', name: 'Irfan Hakim Wijaya', gender: 'L' },
  ];

  const students9A: Array<{ nis: string; name: string; gender: 'L' | 'P' }> = [
    { nis: '262709001', name: 'Aulia Rahmawati', gender: 'P' },
    { nis: '262709002', name: 'Bayu Kurniawan', gender: 'L' },
    { nis: '262709003', name: 'Dina Marlina', gender: 'P' },
    { nis: '262709004', name: 'Galih Prasetyo', gender: 'L' },
    { nis: '262709005', name: 'Kezia Natalia', gender: 'P' },
    { nis: '262709006', name: 'Luthfi Ramadhan', gender: 'L' },
    { nis: '262709007', name: 'Nabila Syakira', gender: 'P' },
    { nis: '262709008', name: 'Raka Mahendra', gender: 'L' },
  ];

  const masterStudents: MasterStudent[] = [
    ...students7A.map((s, idx) => ({
      id: `${MASTER_CLASS_7A_ID}_mstu_${idx + 1}`,
      masterClassId: MASTER_CLASS_7A_ID,
      nis: s.nis,
      name: s.name,
      gender: s.gender,
      active: true,
      createdAt: NOW,
      updatedAt: NOW,
    })),
    ...students8A.map((s, idx) => ({
      id: `${MASTER_CLASS_8A_ID}_mstu_${idx + 1}`,
      masterClassId: MASTER_CLASS_8A_ID,
      nis: s.nis,
      name: s.name,
      gender: s.gender,
      active: true,
      createdAt: NOW,
      updatedAt: NOW,
    })),
    ...students9A.map((s, idx) => ({
      id: `${MASTER_CLASS_9A_ID}_mstu_${idx + 1}`,
      masterClassId: MASTER_CLASS_9A_ID,
      nis: s.nis,
      name: s.name,
      gender: s.gender,
      active: true,
      createdAt: NOW,
      updatedAt: NOW,
    })),
  ];

  const bkCases: BkCase[] = [
    {
      id: 'bkcase_seed_1',
      studentId: `${MASTER_CLASS_8A_ID}_mstu_4`,
      studentName: 'Dimas Arya Saputra',
      studentNis: '262708004',
      classId: MASTER_CLASS_8A_ID,
      className: 'VIII-A',
      counselorUid: SEED_BK_1_UID,
      counselorName: 'Dewi Anggraini, S.Pd.',
      date: '2026-12-17',
      category: 'Kehadiran',
      notes: 'Tidak hadir tanpa keterangan (Alpa) sebanyak 2 kali pada pekan ke-3 Desember 2026.',
      followUpAction: 'Menghubungi orang tua melalui telepon dan menjadwalkan konseling individu hari Senin.',
      status: 'Dalam Pembinaan',
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'bkcase_seed_2',
      studentId: `${MASTER_CLASS_8A_ID}_mstu_8`,
      studentName: 'Hafiz Maulana Akbar',
      studentNis: '262708008',
      classId: MASTER_CLASS_8A_ID,
      className: 'VIII-A',
      counselorUid: SEED_BK_1_UID,
      counselorName: 'Dewi Anggraini, S.Pd.',
      date: '2026-12-18',
      category: 'Akademik',
      notes: 'Sering izin/sakit dan nilai beberapa mata pelajaran perlu pendampingan belajar.',
      followUpAction: 'Koordinasi dengan wali kelas dan orang tua untuk jadwal belajar tambahan di rumah.',
      status: 'Baru',
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'bkcase_seed_3',
      studentId: `${MASTER_CLASS_8A_ID}_mstu_6`,
      studentName: 'Fajar Ramadhan Putra',
      studentNis: '262708006',
      classId: MASTER_CLASS_8A_ID,
      className: 'VIII-A',
      counselorUid: SEED_BK_1_UID,
      counselorName: 'Dewi Anggraini, S.Pd.',
      date: '2026-12-14',
      category: 'Kehadiran',
      notes: 'Izin sakit flu ringan pada Senin, telah menyerahkan surat keterangan orang tua.',
      followUpAction: 'Sudah terverifikasi dan siswa kembali mengikuti pembelajaran normal.',
      status: 'Selesai',
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  return { masterClasses, masterStudents, bkCases };
}

export function createSeedBkUsers(): UserProfile[] {
  return [
    {
      uid: SEED_BK_1_UID,
      email: 'dewi.bk@guru.smp.belajar.id',
      fullName: 'Dewi Anggraini, S.Pd.',
      nip: '19930614 201803 2 005',
      schoolName: 'SMP Negeri 1 Nusantara',
      educationLevel: 'SMP',
      subject: 'Bimbingan & Konseling',
      role: 'bk',
      status: 'active',
      assignedClassNames: ['VII-A', 'VIII-A'],
      avatarUrl: AVATAR_SITI_IMG,
      letterhead: {
        ...DEFAULT_LETTERHEAD,
        teacherName: 'Dewi Anggraini, S.Pd.',
        teacherNip: '19930614 201803 2 005',
      },
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      uid: SEED_BK_2_UID,
      email: 'rizal.bk@guru.smp.belajar.id',
      fullName: 'Rizal Pratama, S.Psi.',
      nip: '19950221 202101 1 009',
      schoolName: 'SMP Negeri 1 Nusantara',
      educationLevel: 'SMP',
      subject: 'Bimbingan & Konseling',
      role: 'bk',
      status: 'pending',
      assignedClassNames: ['IX-A'],
      avatarUrl: AVATAR_BUDI_IMG,
      letterhead: {
        ...DEFAULT_LETTERHEAD,
        teacherName: 'Rizal Pratama, S.Psi.',
        teacherNip: '19950221 202101 1 009',
      },
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];
}

export function buildSeedTeacherData(ownerId: string, teacherName: string, teacherNip?: string) {
  const classId1 = `${ownerId}_cls_8a`;
  const classId2 = `${ownerId}_cls_8b`;

  const classes: SchoolClass[] = [
    {
      id: classId1,
      ownerId,
      masterClassId: MASTER_CLASS_8A_ID,
      name: 'VIII-A',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      educationLevel: 'SMP',
      subject: 'Matematika',
      teacherName,
      kktp: 75,
      weights: {
        formativeWeight: 40,
        summativeWeight: 60,
        useStsSas: true,
        stsWeight: 15,
        sasWeight: 25,
        dailyTestColumns: ['UH 1', 'UH 2', 'UH 3'],
      },
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: classId2,
      ownerId,
      name: 'VIII-B',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      educationLevel: 'SMP',
      subject: 'Matematika',
      teacherName,
      kktp: 75,
      weights: {
        formativeWeight: 40,
        summativeWeight: 60,
        useStsSas: false,
        stsWeight: 0,
        sasWeight: 0,
        dailyTestColumns: ['UH 1', 'UH 2'],
      },
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  const rawStudents: Array<{ nis: string; name: string; gender: 'L' | 'P' }> = [
    { nis: '262708001', name: 'Alya Putri Maharani', gender: 'P' },
    { nis: '262708002', name: 'Bagas Pratama Wijaya', gender: 'L' },
    { nis: '262708003', name: 'Citra Dewi Lestari', gender: 'P' },
    { nis: '262708004', name: 'Dimas Arya Saputra', gender: 'L' },
    { nis: '262708005', name: 'Eka Nabila Sari', gender: 'P' },
    { nis: '262708006', name: 'Fajar Ramadhan Putra', gender: 'L' },
    { nis: '262708007', name: 'Gita Cahya Ramadhani', gender: 'P' },
    { nis: '262708008', name: 'Hafiz Maulana Akbar', gender: 'L' },
    { nis: '262708009', name: 'Intan Permata Kusuma', gender: 'P' },
    { nis: '262708010', name: 'Joko Susilo Wibowo', gender: 'L' },
  ];

  const students: Student[] = rawStudents.map((s, idx) => ({
    id: `${classId1}_stu_${idx + 1}`,
    ownerId,
    classId: classId1,
    masterStudentId: `${MASTER_CLASS_8A_ID}_mstu_${idx + 1}`,
    nis: s.nis,
    name: s.name,
    gender: s.gender,
    active: true,
    createdAt: NOW,
    updatedAt: NOW,
  }));

  const tp1Id = `${classId1}_tp_1`;
  const tp2Id = `${classId1}_tp_2`;
  const tp3Id = `${classId1}_tp_3`;
  const tpB1Id = `${classId2}_tp_1`;

  const learningObjectives: LearningObjective[] = [
    {
      id: tp1Id,
      ownerId,
      classId: classId1,
      code: 'TP-8.1',
      description: 'Menyelesaikan operasi hitung bilangan berpangkat dan bentuk akar dalam konteks sehari-hari.',
      weight: 30,
      formativeColumns: ['Kuis 1', 'LKPD 1'],
      summativeColumns: ['Sumatif 1'],
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: tp2Id,
      ownerId,
      classId: classId1,
      code: 'TP-8.2',
      description: 'Menerapkan teorema Pythagoras untuk menentukan panjang sisi segitiga siku-siku.',
      weight: 35,
      formativeColumns: ['Latihan 1', 'Proyek Mini'],
      summativeColumns: ['Sumatif 2'],
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: tp3Id,
      ownerId,
      classId: classId1,
      code: 'TP-8.3',
      description: 'Menentukan persamaan garis lurus serta menginterpretasikan gradien pada grafik.',
      weight: 35,
      formativeColumns: ['Diskusi', 'Tugas Grafik'],
      summativeColumns: ['Sumatif 3'],
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: tpB1Id,
      ownerId,
      classId: classId2,
      code: 'TP-8.1',
      description: 'Menyelesaikan operasi hitung bilangan berpangkat dan bentuk akar dalam konteks sehari-hari.',
      weight: 100,
      formativeColumns: ['Kuis 1'],
      summativeColumns: ['Sumatif 1'],
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  // Realistic scores including 2 students needing early intervention
  const scoreMatrix: Array<[number[], number[], number[], number, number]> = [
    [[90, 92, 94], [88, 91, 90], [85, 88, 89], 90, 92],
    [[82, 80, 84], [78, 82, 80], [76, 80, 78], 81, 83],
    [[95, 94, 96], [92, 95, 94], [91, 93, 95], 94, 96],
    [[64, 68, 62], [60, 66, 65], [62, 60, 64], 65, 63], // below KKTP
    [[86, 88, 85], [84, 86, 88], [82, 84, 86], 85, 87],
    [[78, 76, 80], [75, 79, 77], [74, 78, 76], 77, 79],
    [[91, 89, 92], [88, 90, 92], [87, 89, 90], 90, 91],
    [[68, 65, 66], [70, 64, 62], [66, 62, 60], 64, 68], // below KKTP
    [[84, 86, 82], [85, 83, 86], [80, 84, 82], 83, 85],
    [[80, 78, 82], [79, 82, 81], [77, 80, 79], 80, 81],
  ];

  const grades: StudentGrade[] = students.map((stu, idx) => {
    const [t1, t2, t3, sts, sas] = scoreMatrix[idx];
    const tpScores: Record<string, TpScoreEntry> = {
      [tp1Id]: {
        formative: { 'Kuis 1': t1[0], 'LKPD 1': t1[1] },
        summative: { 'Sumatif 1': t1[2] },
      },
      [tp2Id]: {
        formative: { 'Latihan 1': t2[0], 'Proyek Mini': t2[1] },
        summative: { 'Sumatif 2': t2[2] },
      },
      [tp3Id]: {
        formative: { Diskusi: t3[0], 'Tugas Grafik': t3[1] },
        summative: { 'Sumatif 3': t3[2] },
      },
      [SUMMATIVE_UH_KEY]: {
        formative: {},
        summative: { 'UH 1': t1[2], 'UH 2': t2[2], 'UH 3': t3[2] },
      },
    };
    return {
      id: `${classId1}_${stu.id}`,
      ownerId,
      classId: classId1,
      studentId: stu.id,
      tpScores,
      sts,
      sas,
      updatedAt: NOW,
    };
  });

  const dates = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
  const attendance: AttendanceSheet[] = dates.map((date, dIdx) => {
    const records: AttendanceSheet['records'] = {};
    const notes: AttendanceSheet['notes'] = {};
    students.forEach((stu, sIdx) => {
      records[stu.id] = 'H';
      if (sIdx === 3 && (dIdx === 1 || dIdx === 3)) {
        records[stu.id] = 'A';
        notes[stu.id] = 'Tanpa keterangan, orang tua telah dihubungi wali kelas.';
      } else if (sIdx === 7 && dIdx === 2) {
        records[stu.id] = 'S';
        notes[stu.id] = 'Demam, surat keterangan orang tua diterima.';
      } else if (sIdx === 7 && dIdx === 4) {
        records[stu.id] = 'I';
        notes[stu.id] = 'Mengikuti acara keluarga di luar kota.';
      } else if (sIdx === 5 && dIdx === 0) {
        records[stu.id] = 'S';
        notes[stu.id] = 'Izin sakit flu ringan.';
      }
    });
    return {
      id: `${classId1}_${date}`,
      ownerId,
      classId: classId1,
      date,
      records,
      notes,
      createdAt: NOW,
      updatedAt: NOW,
    };
  });

  const journals: TeachingJournal[] = [
    {
      id: `${classId1}_jrn_1`,
      ownerId,
      classId: classId1,
      date: '2026-12-14',
      period: 'Jam 1–2 (2 JP)',
      topic: 'Sifat Bilangan Berpangkat dan Bentuk Akar',
      tpIds: [tp1Id],
      method: 'Diskusi kelompok & LKPD terbimbing',
      summary: 'Siswa mengeksplorasi pola perkalian berulang dan menyederhanakan bentuk akar dengan kartu soal.',
      obstacles: 'Dua kelompok memerlukan pengulangan aturan pangkat negatif.',
      reflectionGood: 'Antusiasme diskusi kelompok tinggi dan presentasi berjalan tertib.',
      reflectionChallenge: 'Manajemen waktu saat transisi ke latihan mandiri sedikit molor 10 menit.',
      reflectionFeedback: 'Siswa menyukai penggunaan contoh skala astronomi dan ukuran mikroskop.',
      followUp: 'Berikan 3 soal pengayaan bertahap dan klinik singkat bagi siswa yang masih ragu.',
      status: 'Terlaksana',
      resourceLink: 'https://belajar.kemdikbud.go.id',
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: `${classId1}_jrn_2`,
      ownerId,
      classId: classId1,
      date: '2026-12-16',
      period: 'Jam 3–4 (2 JP)',
      topic: 'Pembuktian dan Penerapan Teorema Pythagoras',
      tpIds: [tp2Id],
      method: 'Problem Based Learning (PBL)',
      summary: 'Menghitung tinggi tiang bendera dan jarak diagonal lapangan sekolah menggunakan sketsa segitiga siku-siku.',
      obstacles: 'Beberapa siswa lupa mengonversi satuan meter ke sentimeter sebelum menghitung.',
      reflectionGood: 'Konteks nyata lapangan sekolah membuat konsep mudah dipahami secara visual.',
      reflectionChallenge: 'Perlu bimbingan khusus untuk Dimas dan Hafiz saat menentukan sisi miring.',
      reflectionFeedback: 'Siswa aktif bertanya saat membuat sketsa proyek mini.',
      followUp: 'Lanjutkan latihan soal cerita terapan dan lakukan remedial terarah sebelum Sumatif 2.',
      status: 'Terlaksana',
      resourceLink: 'https://www.geogebra.org',
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: `${classId1}_jrn_3`,
      ownerId,
      classId: classId1,
      date: '2026-12-18',
      period: 'Jam 5–6 (2 JP)',
      topic: 'Gradien dan Persamaan Garis Lurus',
      tpIds: [tp3Id],
      method: 'Demonstrasi GeoGebra & latihan grafik berpasangan',
      summary: 'Memvisualisasikan kemiringan garis positif, negatif, nol, dan tak terdefinisi pada bidang Kartesius.',
      obstacles: 'Koneksi proyektor sempat terputus selama 5 menit di awal sesi.',
      reflectionGood: 'Sebagian besar siswa cepat mengenali perubahan nilai m terhadap kemiringan grafik.',
      reflectionChallenge: 'Latihan menggambar grafik dari bentuk implisit ax + by = c belum selesai seluruhnya.',
      reflectionFeedback: 'Siswa meminta lembar grafik cetak agar lebih rapi saat berlatih di rumah.',
      followUp: 'Lanjutkan pembahasan 3 nomor tersisa pada pertemuan berikutnya sebelum kuis sumatif.',
      status: 'Sebagian',
      resourceLink: '',
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  // Ensure teacher letterhead defaults exist
  void teacherNip;

  return { classes, students, learningObjectives, attendance, grades, journals };
}

export function createInitialSeedSnapshot(): AppDataSnapshot {
  const adminUser: UserProfile = {
    uid: SEED_ADMIN_UID,
    email: ADMIN_EMAIL,
    fullName: 'Indra Kusuma, M.Pd.',
    nip: '19870518 201101 1 003',
    schoolName: 'SMP Negeri 1 Nusantara',
    educationLevel: 'SMP',
    subject: 'Matematika',
    role: 'admin',
    status: 'active',
    avatarUrl: AVATAR_ADMIN_IMG,
    letterhead: { ...DEFAULT_LETTERHEAD },
    createdAt: NOW,
    updatedAt: NOW,
  };

  const guru1: UserProfile = {
    uid: SEED_GURU_1_UID,
    email: 'siti.rahma@guru.smp.belajar.id',
    fullName: 'Siti Rahma, S.Pd.',
    nip: '19910322 201502 2 008',
    schoolName: 'SMP Negeri 1 Nusantara',
    educationLevel: 'SMP',
    subject: 'Matematika',
    role: 'guru',
    status: 'active',
    avatarUrl: AVATAR_SITI_IMG,
    letterhead: {
      ...DEFAULT_LETTERHEAD,
      teacherName: 'Siti Rahma, S.Pd.',
      teacherNip: '19910322 201502 2 008',
    },
    createdAt: NOW,
    updatedAt: NOW,
  };

  const guru2: UserProfile = {
    uid: SEED_GURU_2_UID,
    email: 'budi.santoso@guru.smp.belajar.id',
    fullName: 'Budi Santoso, S.Pd.',
    nip: '19891109 201604 1 012',
    schoolName: 'SMP Negeri 2 Harapan',
    educationLevel: 'SMP',
    subject: 'Ilmu Pengetahuan Alam',
    role: 'guru',
    status: 'pending',
    avatarUrl: AVATAR_BUDI_IMG,
    letterhead: {
      ...DEFAULT_LETTERHEAD,
      schoolName: 'SMP NEGERI 2 HARAPAN',
      teacherName: 'Budi Santoso, S.Pd.',
      teacherNip: '19891109 201604 1 012',
    },
    createdAt: NOW,
    updatedAt: NOW,
  };

  const adminData = buildSeedTeacherData(SEED_ADMIN_UID, adminUser.fullName, adminUser.nip);
  const sitiData = buildSeedTeacherData(SEED_GURU_1_UID, guru1.fullName, guru1.nip);
  const bkUsers = createSeedBkUsers();
  const masterData = createDefaultMasterData();

  const demoAdminData = createDefaultAdminGuruData(
    SEED_ADMIN_UID,
    adminUser.fullName,
    adminUser.schoolName,
    [...adminData.learningObjectives],
  );

  return {
    users: [adminUser, guru1, guru2, ...bkUsers],
    settings: { ...DEFAULT_GLOBAL_SETTINGS },
    masterClasses: masterData.masterClasses,
    masterStudents: masterData.masterStudents,
    classes: [...adminData.classes, ...sitiData.classes],
    students: [...adminData.students, ...sitiData.students],
    learningObjectives: [...adminData.learningObjectives, ...sitiData.learningObjectives],
    attendance: [...adminData.attendance, ...sitiData.attendance],
    grades: [...adminData.grades, ...sitiData.grades],
    journals: [...adminData.journals, ...sitiData.journals],
    bkCases: masterData.bkCases,
    schoolCalendars: demoAdminData.schoolCalendars,
    teacherCalendarEvents: [],
    effectiveWeeks: demoAdminData.effectiveWeeks,
    curriculumPlans: demoAdminData.curriculumPlans,
    lessonPlans: demoAdminData.lessonPlans,
    teachingSchedules: demoAdminData.teachingSchedules,
    documentTemplates: [],
    adminArchives: [],
    documentRevisions: [],
    auditLogs: [
      {
        id: 'log_seed_1',
        actorUid: SEED_ADMIN_UID,
        actorName: adminUser.fullName,
        action: 'SYSTEM_INIT',
        target: 'Pengaturan Global',
        details: 'Inisialisasi mode registrasi dengan persetujuan admin dan bobot default 40/60.',
        createdAt: '2026-12-15T07:30:00.000Z',
      },
      {
        id: 'log_seed_2',
        actorUid: SEED_GURU_1_UID,
        actorName: guru1.fullName,
        action: 'PRINT_F4',
        target: 'Kelas VIII-A',
        details: 'Mencetak rekap nilai formatif dan sumatif ukuran F4 Landscape.',
        createdAt: '2026-12-17T10:15:00.000Z',
      },
      {
        id: 'log_seed_3',
        actorUid: SEED_GURU_2_UID,
        actorName: guru2.fullName,
        action: 'REGISTER',
        target: 'budi.santoso@guru.smp.belajar.id',
        details: 'Pendaftaran akun guru baru menunggu persetujuan administrator.',
        createdAt: '2026-12-18T06:45:00.000Z',
      },
    ],
  };
}

export function createDefaultAdminGuruData(
  ownerId: string,
  ownerName: string,
  schoolName: string,
  tps: LearningObjective[],
): {
  schoolCalendars: SchoolCalendar[];
  effectiveWeeks: EffectiveWeekPlan[];
  curriculumPlans: CurriculumPlan[];
  lessonPlans: LessonPlan[];
  teachingSchedules: TeachingSchedule[];
} {
  const schoolId = 'school_default';
  const calId = 'cal_demo_2627_ganjil';
  const schoolCalendars: SchoolCalendar[] = [
    {
      id: calId,
      schoolId,
      schoolName,
      academicYear: '2026/2027',
      semester: 'Ganjil',
      startDate: '2026-07-13',
      endDate: '2026-12-18',
      schoolDays: [1, 2, 3, 4, 5],
      status: 'draft',
      version: 1,
      changeSummary: '[CONTOH DEMO] Kerangka awal semester ganjil — sesuaikan dengan kalender resmi dinas/sekolah Anda.',
      events: [
        {
          id: 'ev_demo_mpls',
          title: '[CONTOH DEMO] Masa Pengenalan Lingkungan Sekolah (MPLS)',
          category: 'kegiatan_sekolah',
          startDate: '2026-07-13',
          endDate: '2026-07-15',
          affectsEffectiveWeek: true,
          description: 'Contoh agenda awal tahun ajaran. Edit atau hapus sesuai SK sekolah.',
        },
        {
          id: 'ev_demo_sts',
          title: '[CONTOH DEMO] Pekan Asesmen / STS Ganjil',
          category: 'asesmen',
          startDate: '2026-09-21',
          endDate: '2026-09-25',
          affectsEffectiveWeek: true,
          description: 'Contoh minggu asesmen tengah semester.',
        },
        {
          id: 'ev_demo_sas',
          title: '[CONTOH DEMO] Pekan Ujian / SAS Ganjil',
          category: 'ujian',
          startDate: '2026-12-07',
          endDate: '2026-12-11',
          affectsEffectiveWeek: true,
          description: 'Contoh minggu sumatif akhir semester.',
        },
      ],
      updatedByUid: ownerId,
      updatedByName: ownerName,
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  const effectiveWeeks: EffectiveWeekPlan[] = [
    {
      id: `rme_demo_${ownerId}`,
      ownerId,
      schoolId,
      calendarId: calId,
      calendarVersion: 1,
      academicYear: '2026/2027',
      semester: 'Ganjil',
      subject: 'Matematika',
      gradeLevel: 'VIII',
      jpPerWeek: 4,
      meetingsPerWeek: 2,
      schoolDays: [1, 2, 3, 4, 5],
      monthOverrides: [],
      status: 'draft',
      notes: '[CONTOH DEMO] Hasil otomatis dari kalender draf sekolah.',
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  const cpId = `cp_demo_${ownerId}`;
  const tpIds = tps.slice(0, 3).map((t) => t.id);
  const curriculumPlans: CurriculumPlan[] = [
    {
      id: cpId,
      ownerId,
      schoolId,
      planType: 'cp',
      subject: 'Matematika',
      phase: 'D',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      element: 'Geometri & Bilangan',
      description:
        '[CONTOH DEMO] Pada akhir fase D, peserta didik dapat menyelesaikan masalah kontekstual dengan menerapkan pola bilangan, persamaan garis lurus, dan teorema Pythagoras.',
      sourceReference: 'Salin dari dokumen CP resmi Kemendikbudristek terbaru',
      status: 'draft',
      version: 1,
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: `atp_demo_${ownerId}`,
      ownerId,
      schoolId,
      planType: 'atp',
      subject: 'Matematika',
      phase: 'D',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      title: '[CONTOH DEMO] ATP Matematika Kelas VIII Semester Ganjil',
      cpId,
      tpIds,
      tpAllocations: Object.fromEntries(
        tpIds.map((id, i) => [
          id,
          { jp: 8, month: i === 0 ? '2026-07' : i === 1 ? '2026-08' : '2026-10', weekLabel: `Unit ${i + 1}` },
        ]),
      ),
      calendarVersion: 1,
      status: 'draft',
      version: 1,
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  const lessonPlans: LessonPlan[] = tpIds[0]
    ? [
        {
          id: `rpp_demo_${ownerId}`,
          ownerId,
          schoolId,
          title: '[CONTOH DEMO] Modul Ajar Pertemuan 1 — Pola Bilangan & Konfigurasi Objek',
          subject: 'Matematika',
          phase: 'D',
          className: 'VIII-A',
          academicYear: '2026/2027',
          semester: 'Ganjil',
          planScope: 'meeting',
          meetingNumber: 'Pertemuan 1',
          unitName: 'Unit 1',
          timeAllocation: '2 x 40 menit (2 JP)',
          meetingCount: 1,
          cpId,
          atpId: `atp_demo_${ownerId}`,
          tpIds: [tpIds[0]],
          learningModel: 'Problem-Based Learning (PBL)',
          method: 'Diskusi kelompok, tanya jawab, presentasi',
          media: 'LKPD, papan tulis, kartu pola bilangan',
          sources: 'Buku Matematika Kelas VIII & bahan ajar guru',
          p5Profile: 'Bernalar kritis, Gotong royong',
          essentialQuestions: 'Bagaimana kita menemukan aturan umum dari susunan benda yang berulang?',
          openingActivity: 'Salam, doa, apersepsi pola di lingkungan sekitar, dan penyampaian tujuan belajar.',
          coreActivity: 'Siswa bekerja dalam kelompok kecil mengamati gambar konfigurasi objek pada LKPD, mencatat tabel perubahan, dan mempresentasikan temuannya.',
          closingActivity: 'Refleksi singkat, simpulan bersama, dan umpan balik untuk pertemuan berikutnya.',
          assessment: 'Formatif: observasi diskusi & LKPD singkat. Tindak lanjut: pengayaan soal pola kontekstual.',
          status: 'draft',
          calendarVersion: 1,
          version: 1,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ]
    : [];

  const teachingSchedules: TeachingSchedule[] = [
    {
      id: `sch_demo_${ownerId}`,
      ownerId,
      schoolId,
      isOfficial: false,
      academicYear: '2026/2027',
      semester: 'Ganjil',
      title: '[CONTOH DEMO] Jadwal Mengajar Pribadi',
      breakTimes: '09:30–09:50 & 12:00–12:30',
      slots: [
        {
          id: 'sl_demo_1',
          dayOfWeek: 1,
          periodLabel: 'Jam 1–2',
          startTime: '07:30',
          endTime: '08:50',
          subject: 'Matematika',
          className: 'VIII-A',
          teacherName: ownerName,
          room: 'R. VIII-A',
          jp: 2,
        },
        {
          id: 'sl_demo_2',
          dayOfWeek: 3,
          periodLabel: 'Jam 3–4',
          startTime: '08:50',
          endTime: '10:30',
          subject: 'Matematika',
          className: 'VIII-A',
          teacherName: ownerName,
          room: 'R. VIII-A',
          jp: 2,
        },
      ],
      status: 'draft',
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  return { schoolCalendars, effectiveWeeks, curriculumPlans, lessonPlans, teachingSchedules };
}
