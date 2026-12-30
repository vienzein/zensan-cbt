'use strict';

/**
 * Kalibrasi ulang kesulitan (b) dan daya beda (a) soal tryout IRT dari jawaban siswa.
 * Bawaan hanya MEMBACA dan menampilkan hasil; database baru diubah dengan --tulis.
 *
 *   npm run kalibrasi:irt                         # pratinjau, soal dengan >= 200 jawaban
 *   npm run kalibrasi:irt -- --minimal=150        # ubah batas minimum jawaban per soal
 *   npm run kalibrasi:irt -- --model=rasch        # hanya kesulitan (a tetap 1)
 *   npm run kalibrasi:irt -- --paket=1            # hanya sesi dari paket tertentu
 *   npm run kalibrasi:irt -- --tulis              # simpan ke questions.irt_a / irt_b
 *
 * Data: semua sesi tryout berstatus selesai, bagian ber-penilaian 'irt'. Soal kosong dihitung salah.
 * Soal di bawah batas minimum tidak diubah dan menjadi jangkar skala.
 * Nilai siswa yang sudah tersimpan TIDAK ikut berubah; parameter baru dipakai untuk sesi berikutnya.
 * Lihat seed/PETUNJUK-IRT.md.
 */

const pool = require('../src/db');
const { kalibrasi } = require('../src/services/kalibrasiIrt');

const flag = process.argv.slice(2);
const ambil = (nama) => (flag.find((f) => f.startsWith(`--${nama}=`)) || '').split('=')[1];
const tulis = flag.includes('--tulis');
const minimal = Number(ambil('minimal') || 200);
const model = ambil('model') === 'rasch' ? 'rasch' : '2pl';
const paket = ambil('paket');

async function main() {
  if (!Number.isInteger(minimal) || minimal < 20) throw new Error('--minimal harus bilangan bulat >= 20');
  if (paket !== undefined && !/^[1-9]\d*$/.test(paket)) throw new Error('--paket harus id paket');

  const { rows } = await pool.query(
    `SELECT t.id || ':' || sc.id AS peserta, q.id::text AS soal, COALESCE(a.is_correct, false) AS benar
       FROM tryout_sessions t
       JOIN tryout_sections sc ON sc.package_id = t.package_id AND sc.penilaian = 'irt'
       JOIN tryout_section_questions sq ON sq.section_id = sc.id
       JOIN questions q ON q.id = sq.question_id
  LEFT JOIN tryout_answers a ON a.session_id = t.id AND a.question_id = q.id
      WHERE t.status = 'selesai' AND ($1::bigint IS NULL OR t.package_id = $1)`,
    [paket ?? null],
  );
  if (!rows.length) {
    console.log('Belum ada jawaban tryout IRT yang selesai. Tidak ada yang dikalibrasi.');
    return;
  }
  const ids = [...new Set(rows.map((r) => r.soal))];
  const q = await pool.query(
    'SELECT id::text AS id, level_soal, irt_a, irt_b FROM questions WHERE id = ANY($1::bigint[])', [ids],
  );
  const soal = new Map(q.rows.map((r) => [r.id, r]));
  const hasil = kalibrasi(rows, soal, { minimal, model });
  const cukup = hasil.soal.filter((s) => s.diestimasi);

  console.log(`Peserta-bagian: ${hasil.peserta} | soal: ${hasil.soal.length} | cukup data (>= ${minimal}): ${cukup.length} | model: ${model}`);
  console.log('id\tn\t%benar\ta_lama\tb_lama\ta_baru\tb_baru');
  for (const s of hasil.soal.sort((x, y) => y.n - x.n)) {
    const baru = s.diestimasi ? `${s.a}\t${s.b}` : '-\t-';
    console.log(`${s.id}\t${s.n}\t${s.p_benar === null ? '-' : Math.round(s.p_benar * 100)}\t${s.a_lama}\t${s.b_lama}\t${baru}`);
  }

  if (!tulis) {
    console.log('\nPratinjau saja. Jalankan lagi dengan --tulis untuk menyimpan.');
    return;
  }
  if (!cukup.length) {
    console.log('\nTidak ada soal dengan data cukup; tidak ada yang disimpan.');
    return;
  }
  await pool.query(
    `UPDATE questions q SET irt_a = v.a, irt_b = v.b, irt_n_kalibrasi = v.n, irt_dikalibrasi_at = now()
       FROM unnest($1::bigint[], $2::numeric[], $3::numeric[], $4::int[]) AS v(id, a, b, n)
      WHERE q.id = v.id`,
    [cukup.map((s) => s.id), cukup.map((s) => (model === 'rasch' ? null : s.a)), cukup.map((s) => s.b), cukup.map((s) => s.n)],
  );
  console.log(`\nTersimpan: ${cukup.length} soal.`);
}

main()
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => pool.end());
