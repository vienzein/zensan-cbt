'use strict';

// Versi Syarat & Ketentuan + Kebijakan Privasi yang berlaku. Ubah nilainya setiap kali isi dokumen
// berubah secara berarti: semua siswa otomatis diminta menyetujui ulang saat login berikutnya.
// Harus sama dengan VERSI_SYARAT di web/src/lib/hukum.js (dijaga oleh test/syarat.test.js).
const VERSI_SYARAT = '2026-12-05';

/** True bila siswa perlu menyetujui (belum pernah, atau versi lama). */
const perluSetuju = (versiTersimpan) => versiTersimpan !== VERSI_SYARAT;

module.exports = { VERSI_SYARAT, perluSetuju };
