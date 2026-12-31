'use strict';

/**
 * Konstanta aturan RR. Semua angka "ajaib" ada di sini supaya mudah disetel
 * tanpa menyentuh logika.
 */
module.exports = Object.freeze({
  // Aturan 1 & 2 (permintaan)
  SPEED_BONUS_THRESHOLD: 0.5, // durasi < 50% target_waktu  -> speed bonus
  SPEED_BONUS_RATE: 0.2,      // +20% dari poin soal
  WRONG_PENALTY_RATE: 0.2,    // -20% dari poin soal

  // Pengali kenaikan RR untuk jawaban BENAR menurut level soal (batas bar tetap 0..100, hanya naiknya lebih cepat).
  // Level 1 dipercepat 1,5x; penalti salah tidak ikut dikali. ANGKA AWAL, silakan setel.
  GAIN_MULTIPLIER: Object.freeze({ 1: 1.5, 2: 1, 3: 1, 4: 1 }),

  // Anti-tebak (PRD): < 10% batas waktu = ditandai tebakan, tidak dapat speed bonus
  GUESS_THRESHOLD: 0.1,

  // Batas bar RR
  RR_MIN: 0,
  RR_MAX: 100,

  // Aturan 3: 2-Strike Demotion (PRD)
  STRIKE_AT_RR: 0,          // salah saat RR = 0       -> Strike 1
  STRIKE2_BELOW_RR: 10,     // salah saat RR < 10      -> Strike 2 (jika sudah Strike 1)
  DEMOTION_START_RR: 70,    // RR awal setelah turun level
  LEVEL_MIN: 1,
  LEVEL_MAX: 3,

  // Promosi tanpa tes: RR mencapai 100 -> naik level. NILAI AWAL INI ASUMSI, silakan setel.
  PROMOTION_START_RR: 20,       // RR awal di level baru (PRD belum menetapkan)
  LEVEL3_UNLOCK_RATIO: 0.5,     // Level 3 topik terbuka jika >= 50% subtopik di Level 2+ (PRD)
  ELITE_START_RR: 0,            // elite_rr saat topik baru masuk Elite (PRD belum menetapkan)

  // Domain 0 & tryout kalibrasi. ASUMSI: PRD belum menetapkan ukuran soalnya.
  DOMAIN0_JUMLAH_SOAL: 20,      // jumlah soal tes izin Domain 0 (lulus = benar semua)
  TRYOUT_SOAL_PER_SUBTES: 20,   // soal per subtes pada tryout reguler (ASUMSI)
  CALIBRATION_MAX_SOAL: 90,    // batas atas soal tryout kalibrasi
  CALIBRATION_RR_CLEAN: 30,     // RR awal hasil kalibrasi (PRD)
  CALIBRATION_RR_WRONG: 10,     // RR awal jika ada salah di level yang ditetapkan (PRD)

  // Waktu habis tanpa jawaban di Level 1-2 tidak mengurangi RR, asalkan durasinya benar-benar
  // mendekati batas waktu soal (server memeriksa; tombol Lewati tidak termasuk).
  TIMEOUT_MIN_RATIO: 0.95,
  TIMEOUT_FREE_MAX_LEVEL: 2,

  // Aturan 4: Cooldown
  COOLDOWN_MINUTES: 10,
  CONSECUTIVE_WRONG_COOLDOWN: 5, // 5 salah beruntun dalam satu topik

  // Validasi anti-manipulasi durasi dari client
  DURATION_TOLERANCE_SEC: 5,

  // Tryout paket (penilaian IRT) menggeser pemetaan per subtopik. Disetujui Alvien 2027-01-01.
  // Dasar sama dengan drill (benar = poin_reward, salah = 20% poin_reward), lalu dikali menurut jarak level soal
  // terhadap level siswa di subtopik itu, lalu dikali TO_PENGALI. Tanpa speed bonus, tanpa cooldown.
  TO_PENGALI: 2,
  TO_JARAK: Object.freeze({
    atas: Object.freeze({ benar: 1.5, salah: 0.5 }),  // level soal di atas level siswa
    sama: Object.freeze({ benar: 1, salah: 1 }),
    bawah: Object.freeze({ benar: 0.5, salah: 2 }),   // level soal di bawah level siswa
  }),
  // Penempatan subtopik yang RR-nya masih kosong. Posisi 0-300 = (level - 1) * 100 + RR.
  //   dari jawaban : level tertinggi yang dijawab benar, RR di tengah (50); tidak ada yang benar = L1 RR 0
  //   dari subtes  : posisi = nilai IRT subtes (200-900) - TO_POSISI_DARI_NILAI, jadi nilai 500 = L2 RR 50
  //   bobot jawaban: n / (n + 1), n = jumlah soal subtopik itu yang dijawab di TO; sisanya dari subtes
  TO_RR_TENGAH: 50,
  TO_POSISI_DARI_NILAI: 350,
});
