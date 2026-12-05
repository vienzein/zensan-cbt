'use strict';

// Statistik soal: seberapa banyak siswa menjawab benar. Baru ditampilkan setelah cukup banyak
// siswa berbeda menjawab, supaya angka dari satu-dua orang tidak menyesatkan.
const MIN_PENJAWAB = 10;
const BATAS_MUDAH = 70; // persen benar >= 70 -> mudah
const BATAS_SEDANG = 40; // 40..69 -> sedang; di bawahnya -> sulit

/** @returns {null | {persen_benar:number, persen_salah:number, jumlah_penjawab:number, tingkat:string}} */
function ringkasStatistik({ benar, total, penjawab }) {
  const b = Number(benar) || 0;
  const t = Number(total) || 0;
  const p = Number(penjawab) || 0;
  if (t <= 0 || p < MIN_PENJAWAB) return null;
  const persenBenar = Math.round((b / t) * 100);
  return {
    persen_benar: persenBenar,
    persen_salah: 100 - persenBenar,
    jumlah_penjawab: p,
    tingkat: persenBenar >= BATAS_MUDAH ? 'mudah' : persenBenar >= BATAS_SEDANG ? 'sedang' : 'sulit',
  };
}

/** Peta question_id -> ringkasan statistik (hanya soal yang sudah cukup penjawab). Soal tidak dijawab tidak dihitung. */
async function muatStatistik(client, questionIds) {
  if (!questionIds.length) return new Map();
  const { rows } = await client.query(
    `SELECT question_id,
            count(*)::int AS total,
            count(*) FILTER (WHERE is_correct)::int AS benar,
            count(DISTINCT student_id)::int AS penjawab
       FROM student_answer_history
      WHERE question_id = ANY($1::bigint[]) AND jawaban_siswa IS NOT NULL
      GROUP BY question_id`,
    [questionIds],
  );
  const peta = new Map();
  for (const r of rows) {
    const s = ringkasStatistik(r);
    if (s) peta.set(Number(r.question_id), s);
  }
  return peta;
}

module.exports = { MIN_PENJAWAB, ringkasStatistik, muatStatistik };
