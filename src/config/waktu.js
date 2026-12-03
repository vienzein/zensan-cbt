'use strict';

/**
 * Waktu per soal (detik) = waktu dasar subtes (rata-rata ujian SNBT asli) x faktor level,
 * dibulatkan ke kelipatan 5 detik. Level 3 dan 4 memakai waktu asli SNBT; Level 1-2 lebih pendek
 * karena soalnya lebih sederhana. Angka ini hanya nilai bawaan saat impor soal: waktu tiap soal tetap
 * disimpan di `questions.target_waktu_detik` dan boleh ditimpa per soal.
 */
const WAKTU_DASAR = Object.freeze({
  PU: 60, // 30 soal / 30 menit
  KL: 60, // gabungan PPU (45) dan PBM (75); usulan, tim akademik menetapkan angka asli
  NUM: 90, // Level 3 = 90 detik (ditetapkan pengguna); Level 1/2 diturunkan lewat FAKTOR_LEVEL
  LBI: 90, // 30 soal / 45 menit
  LBE: 90, // 20 soal / 30 menit
});

const FAKTOR_LEVEL = Object.freeze({ 1: 0.6, 2: 0.8, 3: 1, 4: 1 });

// Waktu per topik (detik, [L1, L2, L3, L4]) untuk subtes yang soalnya sangat berbeda antartopik.
// Dipakai lebih dulu daripada rumus di atas. Kunci: "SUBTES|Nama topik" persis seperti di silabus.
// CPNS: TIU dibagi verbal, numerik, figural; TKP lebih cepat dari rumus umum. Level 3-4 memakai angka Level 2.
const VERBAL = [50, 65, 65, 65];
const NUMERIK = [70, 90, 90, 90];
const FIGURAL = [60, 80, 80, 80];
const WAKTU_TOPIK = Object.freeze({
  'TIU|Silogisme': VERBAL,
  'TIU|Penalaran Induktif': VERBAL,
  'TIU|Analitis': VERBAL,
  'TIU|Berhitung': NUMERIK,
  'TIU|Deret Angka': NUMERIK,
  'TIU|Perbandingan Kuantitatif': NUMERIK,
  'TIU|Soal Cerita': NUMERIK,
  'TIU|Serial': FIGURAL,
  'TIU|Analogi': FIGURAL,
  'TIU|Penalaran Matriks': FIGURAL,
  'TKP|Pelayanan Publik': [45, 55, 55, 55],
  'TKP|Jejaring Kerja': [45, 55, 55, 55],
  'TKP|Sosial Budaya': [45, 55, 55, 55],
  'TKP|Adaptasi terhadap TIK': [45, 55, 55, 55],
  'TKP|Profesionalisme': [45, 55, 55, 55],
  'TKP|Anti Radikalisme': [45, 55, 55, 55],
  'TKP|Strategi Mengerjakan TKP': [45, 55, 55, 55],
});

// Jika subtes tidak ada di tabel (mis. subtes CPNS), pakai nilai ini.
const WAKTU_BAWAAN = 60;

const bulatkan5 = (n) => Math.max(5, Math.round(n / 5) * 5);

/** Waktu bawaan satu soal; `topik` (opsional) memakai WAKTU_TOPIK bila ada. @returns {number} detik */
function waktuSoal(kodeSubtes, level, topik) {
  const faktor = FAKTOR_LEVEL[level];
  if (!faktor) throw new Error(`Level soal tidak dikenal: ${level}`);
  const khusus = WAKTU_TOPIK[`${String(kodeSubtes || '').toUpperCase()}|${String(topik || '').trim()}`];
  if (khusus) return khusus[Number(level) - 1];
  const dasar = WAKTU_DASAR[String(kodeSubtes || '').toUpperCase()] ?? WAKTU_BAWAAN;
  return bulatkan5(dasar * faktor);
}

module.exports = { WAKTU_DASAR, FAKTOR_LEVEL, WAKTU_BAWAAN, WAKTU_TOPIK, waktuSoal };
