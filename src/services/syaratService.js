'use strict';

const { HttpError } = require('../errors');
const { VERSI_SYARAT } = require('../config/syarat');

/** POST /api/me/syarat — catat bahwa siswa menyetujui versi dokumen yang berlaku. */
async function setujuiSyarat(pool, studentId, versi) {
  if (versi !== VERSI_SYARAT) {
    throw new HttpError(
      400,
      'VERSI_SYARAT_USANG',
      'Versi Syarat & Ketentuan sudah berubah. Muat ulang halaman lalu baca versi terbaru.',
    );
  }
  const { rowCount } = await pool.query(
    `UPDATE students SET syarat_versi = $2, syarat_disetujui_pada = now() WHERE id = $1::uuid`,
    [studentId, VERSI_SYARAT],
  );
  if (!rowCount) throw new HttpError(404, 'SISWA_TIDAK_DITEMUKAN', 'Siswa tidak ditemukan');
  return { syarat_versi: VERSI_SYARAT, perlu_setuju: false };
}

module.exports = { setujuiSyarat };
