'use strict';

const { HttpError } = require('../errors');
const { withTx, advisoryLock } = require('./tx');
const { isAnswerCorrect } = require('./grading');
const { aksesAktif, bebasAkses } = require('./aksesLogic');
const { terapkanPemetaanTo, pemetaanSesi } = require('./tryoutPemetaanService');
const {
  parsePaket, sinkronBagian, sisaDetik, ringkasNilai, bolehMengerjakan, samaStruktur, pilihPerWacana,
  skorOpsiValid, nilaiButir,
} = require('./tryoutPaketLogic');

// Soal yang layak masuk tryout: aktif, disetujui, tidak disembunyikan, bukan stage Domain 0, topik aktif.
const SOAL_LAYAK = `q.is_active AND NOT q.is_domain0 AND q.level_soal BETWEEN 1 AND 3
  AND q.approval_status = 'disetujui' AND q.hidden_reason IS NULL AND t.is_active`;

const nf = (status, kode, pesan, details) => new HttpError(status, kode, pesan, details);
const tidakAda = () => nf(404, 'TRYOUT_TIDAK_DITEMUKAN', 'Paket tryout tidak ditemukan');
const ID_RE = /^[1-9]\d{0,17}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cekId = (v) => {
  if (!ID_RE.test(String(v))) throw nf(422, 'VALIDATION_ERROR', 'id tidak valid');
  return String(v);
};

// ---------------------------------------------------------------------------------------------
// ADMIN
// ---------------------------------------------------------------------------------------------

async function bagianPaket(db, packageId) {
  const { rows } = await db.query(
    `SELECT sc.id, sc.urutan, sc.subject_id, s.kode AS subtes_kode, COALESCE(sc.nama, s.nama) AS subtes_nama,
            sc.nama, s.nama AS subtes_bank, sc.jumlah_soal, sc.durasi_menit, sc.penilaian, sc.nilai_ambang,
            (SELECT count(*)::int FROM tryout_section_questions x WHERE x.section_id = sc.id) AS soal_tersusun
       FROM tryout_sections sc JOIN subjects s ON s.id = sc.subject_id
      WHERE sc.package_id = $1 ORDER BY sc.urutan`,
    [packageId],
  );
  return rows.map((r) => ({ ...r, id: String(r.id), subject_id: String(r.subject_id) }));
}

const siap = (bagian) => bagian.length > 0 && bagian.every((b) => b.soal_tersusun === b.jumlah_soal);

/** GET /api/admin/tryout-pilihan — jenis tes, subtes beserta jumlah soal yang tersedia, dan program. */
async function pilihan(pool) {
  const tes = await pool.query(
    `SELECT cg.id, cg.kode, cg.nama FROM curriculum_groups cg WHERE cg.is_active ORDER BY cg.id`,
  );
  const sub = await pool.query(
    `SELECT s.id, s.curriculum_group_id, s.kode, s.nama,
            (SELECT count(*)::int FROM questions q JOIN topics t ON t.id = q.topic_id
              WHERE t.subject_id = s.id AND ${SOAL_LAYAK}) AS soal_tersedia,
            (SELECT count(*)::int FROM questions q JOIN topics t ON t.id = q.topic_id
              WHERE t.subject_id = s.id AND ${SOAL_LAYAK} AND q.skor_opsi IS NOT NULL) AS soal_berskor
       FROM subjects s WHERE s.is_active ORDER BY s.urutan, s.id`,
  );
  const prog = await pool.query('SELECT kode, nama FROM programs WHERE is_active ORDER BY urutan, nama');
  return {
    tes: tes.rows.map((t) => ({
      id: String(t.id), kode: t.kode, nama: t.nama,
      subtes: sub.rows.filter((x) => x.curriculum_group_id === t.id)
        .map((x) => ({
          id: String(x.id), kode: x.kode, nama: x.nama, soal_tersedia: x.soal_tersedia, soal_berskor: x.soal_berskor,
        })),
    })),
    program: prog.rows,
  };
}

/** GET /api/admin/tryout */
async function daftarPaket(pool) {
  const { rows } = await pool.query(
    `SELECT p.id, p.nama, p.status, p.is_gratis, p.program_kode, p.mode_waktu, p.created_at,
            cg.nama AS tes_nama,
            (SELECT count(*)::int FROM tryout_sections sc WHERE sc.package_id = p.id) AS jumlah_bagian,
            COALESCE((SELECT sum(sc.jumlah_soal) FROM tryout_sections sc WHERE sc.package_id = p.id), 0)::int AS total_soal,
            COALESCE((SELECT sum(sc.durasi_menit) FROM tryout_sections sc WHERE sc.package_id = p.id), 0)::int AS total_menit,
            (SELECT count(*)::int FROM tryout_sessions se WHERE se.package_id = p.id) AS jumlah_sesi,
            (SELECT count(*)::int FROM tryout_sessions se WHERE se.package_id = p.id AND se.status = 'selesai') AS jumlah_selesai
       FROM tryout_packages p JOIN curriculum_groups cg ON cg.id = p.curriculum_group_id
   ORDER BY p.created_at DESC`,
  );
  return rows.map((r) => ({ ...r, id: String(r.id) }));
}

/** GET /api/admin/tryout/:id */
async function detailPaket(pool, id) {
  cekId(id);
  const { rows } = await pool.query(
    `SELECT p.id, p.nama, p.deskripsi, p.status, p.is_gratis, p.program_kode, p.mode_waktu, p.curriculum_group_id,
            cg.nama AS tes_nama
       FROM tryout_packages p JOIN curriculum_groups cg ON cg.id = p.curriculum_group_id
      WHERE p.id = $1`,
    [id],
  );
  if (!rows.length) throw tidakAda();
  const bagian = await bagianPaket(pool, id);
  const r = rows[0];
  return { ...r, id: String(r.id), curriculum_group_id: String(r.curriculum_group_id), bagian, siap_terbit: siap(bagian) };
}

async function simpanBagian(client, packageId, bagian) {
  await client.query('DELETE FROM tryout_sections WHERE package_id = $1', [packageId]);
  for (const b of bagian) {
    await client.query(
      `INSERT INTO tryout_sections (package_id, urutan, subject_id, nama, jumlah_soal, durasi_menit, penilaian, nilai_ambang)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [packageId, b.urutan, b.subject_id, b.nama, b.jumlah_soal, b.durasi_menit, b.penilaian, b.nilai_ambang],
    );
  }
}

async function cekReferensi(client, p) {
  const prog = await client.query('SELECT 1 FROM programs WHERE kode = $1', [p.program_kode]);
  if (!prog.rows.length) throw nf(422, 'VALIDATION_ERROR', 'Program tidak ditemukan');
  const subs = await client.query(
    `SELECT id FROM subjects WHERE curriculum_group_id = $1 AND id = ANY($2::bigint[])`,
    [p.curriculum_group_id, p.bagian.map((b) => b.subject_id)],
  );
  if (subs.rows.length !== p.bagian.length) {
    throw nf(422, 'VALIDATION_ERROR', 'Ada subtes yang bukan bagian dari jenis tes yang dipilih');
  }
}

/** POST /api/admin/tryout */
function buatPaket(pool, adminId, body) {
  const p = parsePaket(body);
  return withTx(pool, async (client) => {
    await cekReferensi(client, p);
    const ins = await client.query(
      `INSERT INTO tryout_packages (curriculum_group_id, nama, deskripsi, program_kode, is_gratis, mode_waktu, dibuat_oleh)
       VALUES ($1, $2, $3, $4, $5, $6, $7::uuid) RETURNING id`,
      [p.curriculum_group_id, p.nama, p.deskripsi, p.program_kode, p.is_gratis, p.mode_waktu, adminId],
    );
    await simpanBagian(client, ins.rows[0].id, p.bagian);
    return { id: String(ins.rows[0].id) };
  });
}

async function kunciPaket(client, id) {
  const { rows } = await client.query('SELECT id, status FROM tryout_packages WHERE id = $1 FOR UPDATE', [id]);
  if (!rows.length) throw tidakAda();
  return rows[0];
}

/**
 * PUT /api/admin/tryout/:id — hanya paket berstatus draf. Bila urutan, subtes, dan jumlah soal tiap bagian
 * tidak berubah, soal yang sudah tersusun dipertahankan (hanya nama bagian dan durasi yang diperbarui).
 * Bila susunannya berubah, bagian dibuat ulang dan soal perlu disusun lagi.
 */
function ubahPaket(pool, id, body) {
  cekId(id);
  const p = parsePaket(body);
  return withTx(pool, async (client) => {
    const paket = await kunciPaket(client, id);
    if (paket.status !== 'draf') {
      throw nf(409, 'PAKET_SUDAH_TERBIT', 'Paket yang sudah terbit tidak bisa diubah. Buat paket baru bila perlu.');
    }
    await cekReferensi(client, p);
    await client.query(
      `UPDATE tryout_packages
          SET curriculum_group_id = $2, nama = $3, deskripsi = $4, program_kode = $5, is_gratis = $6, mode_waktu = $7,
              updated_at = now()
        WHERE id = $1`,
      [id, p.curriculum_group_id, p.nama, p.deskripsi, p.program_kode, p.is_gratis, p.mode_waktu],
    );
    const lama = await bagianPaket(client, id);
    if (samaStruktur(lama, p.bagian)) {
      for (const b of p.bagian) {
        await client.query(
          `UPDATE tryout_sections SET nama = $3, durasi_menit = $4, nilai_ambang = $5, penilaian = $6
            WHERE package_id = $1 AND urutan = $2`,
          [id, b.urutan, b.nama, b.durasi_menit, b.nilai_ambang, b.penilaian],
        );
      }
      return { id: String(id), soal_dipertahankan: true };
    }
    await simpanBagian(client, id, p.bagian);
    return { id: String(id), soal_dipertahankan: false };
  });
}

/**
 * POST /api/admin/tryout/:id/susun-soal — memilih soal tiap bagian secara acak dan tersebar antar topik.
 * Soal yang berbagi wacana diambil utuh dan diletakkan berdampingan. Satu soal tidak dipakai di dua bagian.
 */
function susunSoal(pool, id) {
  cekId(id);
  return withTx(pool, async (client) => {
    const paket = await kunciPaket(client, id);
    if (paket.status !== 'draf') throw nf(409, 'PAKET_SUDAH_TERBIT', 'Soal paket yang sudah terbit tidak bisa disusun ulang');
    const bagian = await bagianPaket(client, id);
    if (!bagian.length) throw nf(422, 'PAKET_KOSONG', 'Paket belum punya bagian');

    const kurang = [];
    const pilihan = [];
    const terpakai = new Set();
    for (const b of bagian) {
      const { rows } = await client.query(
        `SELECT q.id, q.topic_id, md5(left(q.soal_teks, 150)) AS wacana, q.opsi_jawaban, q.skor_opsi
           FROM questions q JOIN topics t ON t.id = q.topic_id
          WHERE ${SOAL_LAYAK} AND t.subject_id = $1
            AND NOT EXISTS (SELECT 1 FROM question_reports r WHERE r.question_id = q.id AND r.status IN ('baru', 'ditinjau'))`,
        [b.subject_id],
      );
      // Bagian yang dinilai per opsi (TKP) hanya boleh berisi soal yang skor tiap opsinya sudah lengkap.
      if (b.penilaian === 'skor_opsi') {
        const sah = rows.filter((r) => skorOpsiValid(r.skor_opsi, r.opsi_jawaban));
        rows.length = 0;
        rows.push(...sah);
      }
      // wacana yang sebagian soalnya sudah dipakai bagian lain tidak diambil lagi supaya tidak terpotong
      const wacanaTerpakai = new Set(rows.filter((r) => terpakai.has(String(r.id))).map((r) => r.wacana));
      const kandidat = rows.filter((r) => !wacanaTerpakai.has(r.wacana));
      const ids = pilihPerWacana(kandidat, b.jumlah_soal);
      if (!ids) {
        kurang.push({ bagian: b.urutan, subtes: b.subtes_nama, diminta: b.jumlah_soal, tersedia: kandidat.length });
        continue;
      }
      ids.forEach((x) => terpakai.add(x));
      pilihan.push({ b, ids });
    }
    if (kurang.length) {
      throw nf(422, 'SOAL_KURANG', 'Soal di bank belum cukup (atau wacananya tidak pas) untuk beberapa bagian', kurang);
    }

    for (const { b, ids } of pilihan) {
      await client.query('DELETE FROM tryout_section_questions WHERE section_id = $1', [b.id]);
      for (let i = 0; i < ids.length; i += 1) {
        await client.query(
          'INSERT INTO tryout_section_questions (section_id, question_id, urutan) VALUES ($1, $2, $3)',
          [b.id, ids[i], i + 1],
        );
      }
    }
    await client.query('UPDATE tryout_packages SET updated_at = now() WHERE id = $1', [id]);
    return { id: String(id), bagian: await bagianPaket(client, id) };
  });
}

/** POST /api/admin/tryout/:id/terbit */
function terbitkan(pool, id) {
  cekId(id);
  return withTx(pool, async (client) => {
    const paket = await kunciPaket(client, id);
    if (paket.status === 'terbit') return { id: String(id), status: 'terbit' };
    if (paket.status === 'arsip') throw nf(409, 'PAKET_DIARSIPKAN', 'Paket yang diarsipkan tidak bisa diterbitkan lagi');
    const bagian = await bagianPaket(client, id);
    if (!siap(bagian)) throw nf(422, 'SOAL_BELUM_LENGKAP', 'Susun soal sampai lengkap dulu sebelum menerbitkan');
    const opsi = await client.query(
      `SELECT sc.urutan, q.id, q.opsi_jawaban, q.skor_opsi
         FROM tryout_sections sc
         JOIN tryout_section_questions sq ON sq.section_id = sc.id
         JOIN questions q ON q.id = sq.question_id
        WHERE sc.package_id = $1 AND sc.penilaian = 'skor_opsi'`,
      [id],
    );
    const tanpaSkor = opsi.rows.filter((r) => !skorOpsiValid(r.skor_opsi, r.opsi_jawaban));
    if (tanpaSkor.length) {
      throw nf(422, 'SKOR_OPSI_BELUM_LENGKAP', `${tanpaSkor.length} soal di bagian skor per opsi belum punya skor 1-5 yang lengkap`,
        tanpaSkor.slice(0, 20).map((r) => ({ bagian: r.urutan, question_id: String(r.id) })));
    }
    await client.query(`UPDATE tryout_packages SET status = 'terbit', updated_at = now() WHERE id = $1`, [id]);
    return { id: String(id), status: 'terbit' };
  });
}

/** POST /api/admin/tryout/:id/arsip — menyembunyikan paket dari siswa; sesi lama dan hasilnya tetap ada. */
async function arsipkan(pool, id) {
  cekId(id);
  const { rowCount } = await pool.query(
    `UPDATE tryout_packages SET status = 'arsip', updated_at = now() WHERE id = $1`, [id],
  );
  if (!rowCount) throw tidakAda();
  return { id: String(id), status: 'arsip' };
}

/** DELETE /api/admin/tryout/:id — hanya draf yang belum punya sesi. */
async function hapusPaket(pool, id) {
  cekId(id);
  const { rows } = await pool.query('SELECT status FROM tryout_packages WHERE id = $1', [id]);
  if (!rows.length) throw tidakAda();
  if (rows[0].status !== 'draf') throw nf(409, 'PAKET_SUDAH_TERBIT', 'Hanya paket draf yang bisa dihapus. Arsipkan paket yang sudah terbit.');
  await pool.query('DELETE FROM tryout_packages WHERE id = $1', [id]);
  return { id: String(id), dihapus: true };
}

// ---------------------------------------------------------------------------------------------
// SISWA
// ---------------------------------------------------------------------------------------------

async function aksesProgram(db, studentId, kode, role) {
  if (bebasAkses(role)) return { bebas: true, aksesAktif: true };
  const { rows } = await db.query(
    'SELECT berlaku_sampai FROM student_access WHERE student_id = $1::uuid AND program_kode = $2',
    [studentId, kode],
  );
  return { bebas: false, aksesAktif: rows.length > 0 && aksesAktif(rows[0].berlaku_sampai) };
}

/** GET /api/tryout-paket — paket terbit untuk tes aktif siswa, beserta status siswa pada tiap paket. */
async function daftarPaketSiswa(pool, studentId, role) {
  const me = await pool.query('SELECT active_curriculum_group_id AS tes FROM students WHERE id = $1::uuid', [studentId]);
  if (!me.rows.length) throw nf(404, 'SISWA_TIDAK_DITEMUKAN', 'Siswa tidak ditemukan');
  const tes = me.rows[0].tes;

  const { rows } = await pool.query(
    `SELECT p.id, p.nama, p.deskripsi, p.is_gratis, p.program_kode, p.mode_waktu, cg.nama AS tes_nama
       FROM tryout_packages p JOIN curriculum_groups cg ON cg.id = p.curriculum_group_id
      WHERE p.status = 'terbit' AND ($1::bigint IS NULL OR p.curriculum_group_id = $1)
   ORDER BY p.created_at DESC`,
    [tes],
  );
  if (!rows.length) return { paket: [] };
  const ids = rows.map((r) => r.id);

  const bag = await pool.query(
    `SELECT sc.package_id, sc.urutan, COALESCE(sc.nama, s.nama) AS subtes_nama, sc.jumlah_soal, sc.durasi_menit
       FROM tryout_sections sc JOIN subjects s ON s.id = sc.subject_id
      WHERE sc.package_id = ANY($1::bigint[]) ORDER BY sc.package_id, sc.urutan`,
    [ids],
  );
  const sesi = await pool.query(
    `SELECT DISTINCT ON (package_id) package_id, id, status, jumlah_benar, jumlah_salah, jumlah_kosong, skor_total, lulus,
            nilai_akhir
       FROM tryout_sessions WHERE student_id = $1::uuid AND package_id = ANY($2::bigint[])
   ORDER BY package_id, (status = 'berlangsung') DESC, started_at DESC`,
    [studentId, ids],
  );
  const aks = new Map();
  for (const kode of new Set(rows.map((r) => r.program_kode))) aks.set(kode, await aksesProgram(pool, studentId, kode, role));

  return {
    paket: rows.map((p) => {
      const bagian = bag.rows.filter((b) => b.package_id === p.id).map((b) => ({
        urutan: b.urutan, subtes: b.subtes_nama, jumlah_soal: b.jumlah_soal, durasi_menit: b.durasi_menit,
      }));
      const s = sesi.rows.find((x) => x.package_id === p.id);
      const a = aks.get(p.program_kode);
      return {
        id: String(p.id),
        nama: p.nama,
        deskripsi: p.deskripsi,
        tes: p.tes_nama,
        is_gratis: p.is_gratis,
        program_kode: p.program_kode,
        mode_waktu: p.mode_waktu,
        boleh: bolehMengerjakan({ isGratis: p.is_gratis, bebas: a.bebas, aksesAktif: a.aksesAktif }),
        bagian,
        total_soal: bagian.reduce((n, b) => n + b.jumlah_soal, 0),
        total_menit: bagian.reduce((n, b) => n + b.durasi_menit, 0),
        sesi: s
          ? {
            id: s.id,
            status: s.status,
            ...(s.status === 'selesai'
              ? {
                benar: s.jumlah_benar,
                salah: s.jumlah_salah,
                kosong: s.jumlah_kosong,
                skor: s.skor_total,
                lulus: s.lulus,
                nilai_akhir: s.nilai_akhir === null ? null : Number(s.nilai_akhir),
              }
              : {}),
          }
          : null,
      };
    }),
  };
}

async function sesiMilik(client, studentId, sessionId, { kunci = true } = {}) {
  if (!UUID_RE.test(String(sessionId))) throw nf(404, 'SESI_TIDAK_DITEMUKAN', 'Sesi tryout tidak ditemukan');
  const { rows } = await client.query(
    `SELECT id, package_id, student_id, status, bagian_aktif, bagian_mulai_at,
            (SELECT p.mode_waktu FROM tryout_packages p WHERE p.id = tryout_sessions.package_id) AS mode_waktu,
            extract(epoch FROM now()) * 1000 AS now_ms,
            extract(epoch FROM bagian_mulai_at) * 1000 AS mulai_ms
       FROM tryout_sessions WHERE id = $1 AND student_id = $2::uuid ${kunci ? 'FOR UPDATE' : ''}`,
    [sessionId, studentId],
  );
  if (!rows.length) throw nf(404, 'SESI_TIDAK_DITEMUKAN', 'Sesi tryout tidak ditemukan');
  return rows[0];
}

/**
 * Durasi tiap "langkah" timer. Mode per_bagian: satu langkah per bagian. Mode gabungan: satu langkah saja
 * sepanjang jumlah durasi semua bagian, sehingga seluruh paket dikerjakan dengan satu timer.
 */
async function durasiBagian(client, packageId, modeWaktu) {
  const { rows } = await client.query(
    'SELECT urutan, durasi_menit FROM tryout_sections WHERE package_id = $1 ORDER BY urutan', [packageId],
  );
  const durasi = rows.map((r) => r.durasi_menit);
  if (modeWaktu === 'gabungan') return [durasi.reduce((n, d) => n + d, 0)];
  return durasi;
}

/** Penilaian semua butir paket; dipakai saat menutup sesi dan saat menampilkan hasil. */
function nilaiSemua(rows) {
  return rows.map((r) => {
    const n = nilaiButir({
      penilaian: r.penilaian, kunci: r.kunci_jawaban, skorOpsi: r.skor_opsi, jawaban: r.jawaban, cocok: isAnswerCorrect,
    });
    return { ...r, isCorrect: n.isCorrect, skor: n.skor };
  });
}
const infoBagian = (rows) => new Map(rows.map((r) => [r.bagian, { penilaian: r.penilaian, nilai_ambang: r.nilai_ambang }]));

/** Menilai seluruh soal paket lalu menutup sesi. */
async function tutupSesi(client, sesi) {
  const { rows } = await client.query(
    `SELECT sc.id AS section_id, sc.urutan AS bagian, sc.penilaian, sc.nilai_ambang, q.id AS question_id, q.kunci_jawaban,
            q.skor_opsi, q.level_soal, q.irt_a, q.irt_b, q.poin_reward, a.jawaban
       FROM tryout_sections sc
       JOIN tryout_section_questions sq ON sq.section_id = sc.id
       JOIN questions q ON q.id = sq.question_id
  LEFT JOIN tryout_answers a ON a.session_id = $1 AND a.question_id = q.id
      WHERE sc.package_id = $2
   ORDER BY sc.urutan, sq.urutan`,
    [sesi.id, sesi.package_id],
  );
  const butir = nilaiSemua(rows).map((r) => ({
    bagian: r.bagian,
    questionId: r.question_id,
    jawaban: r.jawaban,
    isCorrect: r.isCorrect,
    skor: r.skor,
    level_soal: r.level_soal,
    irt_a: r.irt_a,
    irt_b: r.irt_b,
    poin_reward: r.poin_reward,
  }));
  const dijawab = butir.filter((x) => x.jawaban !== null && x.jawaban !== undefined);
  if (dijawab.length) {
    await client.query(
      `UPDATE tryout_answers a SET is_correct = v.ok, skor = v.skor
         FROM unnest($2::bigint[], $3::boolean[], $4::smallint[]) AS v(qid, ok, skor)
        WHERE a.session_id = $1 AND a.question_id = v.qid`,
      [sesi.id, dijawab.map((x) => x.questionId), dijawab.map((x) => x.isCorrect), dijawab.map((x) => x.skor)],
    );
  }
  const ringkas = ringkasNilai(butir, infoBagian(rows));
  const n = ringkas.total;
  // Nilai IRT per bagian disimpan supaya laporan dan kalibrasi ulang tidak perlu menghitung ulang.
  const sectionOf = new Map(rows.map((r) => [r.bagian, r.section_id]));
  for (const b of ringkas.bagian.filter((x) => x.penilaian === 'irt')) {
    await client.query(
      `INSERT INTO tryout_session_scores (session_id, section_id, theta, se, nilai, benar, jumlah_soal)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (session_id, section_id)
       DO UPDATE SET theta = EXCLUDED.theta, se = EXCLUDED.se, nilai = EXCLUDED.nilai, benar = EXCLUDED.benar,
                     jumlah_soal = EXCLUDED.jumlah_soal, dihitung_at = now()`,
      [sesi.id, sectionOf.get(b.bagian), b.theta, b.se, b.nilai, b.benar, b.total],
    );
  }
  // Hasil TO SNBT (bagian IRT) menggeser pemetaan siswa per subtopik. Sesi hanya ditutup sekali, jadi ini juga sekali.
  await terapkanPemetaanTo(client, sesi, butir.map((x, i) => ({
    urutan: i + 1,
    bagian: x.bagian,
    questionId: x.questionId,
    levelSoal: x.level_soal,
    poinReward: x.poin_reward,
    jawaban: x.jawaban,
    isCorrect: x.isCorrect,
  })), new Map(ringkas.bagian.map((b) => [b.bagian, { penilaian: b.penilaian, nilai: b.nilai }])));
  await client.query(
    `UPDATE tryout_sessions
        SET status = 'selesai', finished_at = now(), jumlah_benar = $2, jumlah_salah = $3, jumlah_kosong = $4,
            skor_total = $5, lulus = $6, nilai_akhir = $7
      WHERE id = $1`,
    [sesi.id, n.benar, n.salah, n.kosong, n.skor === undefined ? null : n.skor, n.lulus === undefined ? null : n.lulus,
      n.nilai_akhir === undefined ? null : n.nilai_akhir],
  );
}

/** Geser sesi ke bagian yang benar menurut jam server; selesaikan sesi bila semua bagian habis. */
async function sinkron(client, sesi) {
  if (sesi.status === 'selesai') return sesi;
  const durasi = await durasiBagian(client, sesi.package_id, sesi.mode_waktu);
  const r = sinkronBagian({
    bagianAktif: sesi.bagian_aktif, mulaiMs: Number(sesi.mulai_ms), durasiMenit: durasi, nowMs: Number(sesi.now_ms),
  });
  if (r.selesai) {
    await tutupSesi(client, sesi);
    return { ...sesi, status: 'selesai' };
  }
  if (r.ditutup.length) {
    await client.query(
      `UPDATE tryout_sessions SET bagian_aktif = $2, bagian_mulai_at = to_timestamp($3::double precision / 1000.0) WHERE id = $1`,
      [sesi.id, r.aktif, r.mulaiMs],
    );
    return { ...sesi, bagian_aktif: r.aktif, mulai_ms: r.mulaiMs };
  }
  return sesi;
}

async function keadaanSesi(client, sesi) {
  if (sesi.status === 'selesai') return { session_id: sesi.id, status: 'selesai' };
  const paket = await client.query('SELECT id, nama FROM tryout_packages WHERE id = $1', [sesi.package_id]);
  const bagianRows = await client.query(
    `SELECT sc.id, sc.urutan, COALESCE(sc.nama, s.nama) AS subtes_nama, sc.jumlah_soal, sc.durasi_menit
       FROM tryout_sections sc JOIN subjects s ON s.id = sc.subject_id
      WHERE sc.package_id = $1 ORDER BY sc.urutan`,
    [sesi.package_id],
  );
  const gabungan = sesi.mode_waktu === 'gabungan';
  const aktif = bagianRows.rows.find((b) => b.urutan === sesi.bagian_aktif);
  // Mode gabungan: semua soal paket dikirim sekaligus (bebas pindah antarbagian) dengan satu timer.
  // Skor per opsi (questions.skor_opsi) sengaja TIDAK dikirim selama sesi berjalan.
  const soal = await client.query(
    `SELECT sq.question_id, sq.urutan, sc.urutan AS bagian, q.tipe_soal, q.soal_teks, q.soal_gambar_url, q.opsi_jawaban,
            a.jawaban, COALESCE(a.ragu, false) AS ragu
       FROM tryout_section_questions sq
       JOIN tryout_sections sc ON sc.id = sq.section_id
       JOIN questions q ON q.id = sq.question_id
  LEFT JOIN tryout_answers a ON a.session_id = $1 AND a.question_id = q.id
      WHERE ${gabungan ? 'sc.package_id = $2' : 'sq.section_id = $2'} ORDER BY sc.urutan, sq.urutan`,
    [sesi.id, gabungan ? sesi.package_id : aktif.id],
  );
  const durasi = gabungan ? bagianRows.rows.reduce((n, b) => n + b.durasi_menit, 0) : aktif.durasi_menit;
  const statusBagian = (b) => {
    if (gabungan) return 'aktif';
    return b.urutan < sesi.bagian_aktif ? 'selesai' : b.urutan === sesi.bagian_aktif ? 'aktif' : 'menunggu';
  };
  return {
    session_id: sesi.id,
    status: 'berlangsung',
    mode_waktu: gabungan ? 'gabungan' : 'per_bagian',
    paket: { id: String(paket.rows[0].id), nama: paket.rows[0].nama },
    bagian_aktif: sesi.bagian_aktif,
    jumlah_bagian: bagianRows.rows.length,
    bagian: bagianRows.rows.map((b) => ({
      urutan: b.urutan,
      subtes: b.subtes_nama,
      jumlah_soal: b.jumlah_soal,
      durasi_menit: b.durasi_menit,
      status: statusBagian(b),
    })),
    durasi_menit: durasi,
    sisa_detik: sisaDetik({ mulaiMs: Number(sesi.mulai_ms), durasiMenit: durasi, nowMs: Number(sesi.now_ms) }),
    soal: soal.rows,
  };
}

/** POST /api/tryout-paket/:id/mulai — mulai sesi baru, atau lanjutkan yang masih berjalan. */
function mulaiSesi(pool, studentId, role, packageId) {
  cekId(packageId);
  return withTx(pool, async (client) => {
    await advisoryLock(client, `tryout-paket:${studentId}:${packageId}`);
    const p = await client.query(
      'SELECT id, status, is_gratis, program_kode FROM tryout_packages WHERE id = $1', [packageId],
    );
    if (!p.rows.length || p.rows[0].status !== 'terbit') throw tidakAda();
    const paket = p.rows[0];

    const buka = await client.query(
      `SELECT id FROM tryout_sessions WHERE student_id = $1::uuid AND package_id = $2 AND status = 'berlangsung'`,
      [studentId, packageId],
    );
    let sessionId = buka.rows[0] && buka.rows[0].id;

    if (!sessionId) {
      const a = await aksesProgram(client, studentId, paket.program_kode, role);
      if (!bolehMengerjakan({ isGratis: paket.is_gratis, bebas: a.bebas, aksesAktif: a.aksesAktif })) {
        throw nf(402, 'AKSES_DIPERLUKAN', 'Tryout ini memerlukan akses program. Beli akses di halaman Pembayaran.', {
          program: paket.program_kode,
        });
      }
      if (!a.bebas) {
        const pernah = await client.query(
          `SELECT 1 FROM tryout_sessions WHERE student_id = $1::uuid AND package_id = $2 AND status = 'selesai'`,
          [studentId, packageId],
        );
        if (pernah.rows.length) throw nf(409, 'TRYOUT_SUDAH_SELESAI', 'Tryout ini sudah kamu kerjakan. Lihat hasilnya.');
      }
      const ada = await client.query('SELECT count(*)::int AS n FROM tryout_sections WHERE package_id = $1', [packageId]);
      if (!ada.rows[0].n) throw nf(422, 'PAKET_KOSONG', 'Paket belum punya bagian');
      const ins = await client.query(
        `INSERT INTO tryout_sessions (package_id, student_id) VALUES ($1, $2::uuid) RETURNING id`,
        [packageId, studentId],
      );
      sessionId = ins.rows[0].id;
    }

    const sesi = await sinkron(client, await sesiMilik(client, studentId, sessionId));
    return keadaanSesi(client, sesi);
  });
}

/** GET /api/tryout-paket/sesi/:sid */
function ambilSesi(pool, studentId, sessionId) {
  return withTx(pool, async (client) => {
    const sesi = await sinkron(client, await sesiMilik(client, studentId, sessionId));
    return keadaanSesi(client, sesi);
  });
}

/** PUT /api/tryout-paket/sesi/:sid/jawab {question_id, jawaban, ragu} — simpan (boleh diubah selama bagian aktif). */
function simpanJawaban(pool, studentId, sessionId, body) {
  const b = body || {};
  const qid = cekId(b.question_id);
  let jawaban = b.jawaban === undefined ? null : b.jawaban;
  if (jawaban !== null && typeof jawaban !== 'string' && !Array.isArray(jawaban)) {
    throw nf(422, 'VALIDATION_ERROR', 'Jawaban tidak valid');
  }
  if (typeof jawaban === 'string') {
    jawaban = jawaban.slice(0, 500);
    if (jawaban.trim() === '') jawaban = null;
  }
  if (Array.isArray(jawaban)) {
    jawaban = jawaban.map((x) => String(x).slice(0, 20)).slice(0, 10);
    if (!jawaban.length) jawaban = null;
  }
  const ragu = b.ragu === true;

  return withTx(pool, async (client) => {
    const sesi = await sinkron(client, await sesiMilik(client, studentId, sessionId));
    if (sesi.status === 'selesai') throw nf(409, 'SESI_SUDAH_SELESAI', 'Waktu tryout sudah habis atau sesi sudah selesai');

    const gabungan = sesi.mode_waktu === 'gabungan';
    const ada = await client.query(
      `SELECT 1 FROM tryout_sections sc JOIN tryout_section_questions sq ON sq.section_id = sc.id
        WHERE sc.package_id = $1 AND ($4 OR sc.urutan = $2) AND sq.question_id = $3`,
      [sesi.package_id, sesi.bagian_aktif, qid, gabungan],
    );
    if (!ada.rows.length) throw nf(422, 'SOAL_BUKAN_BAGIAN_AKTIF', 'Soal ini bukan bagian yang sedang dikerjakan');

    await client.query(
      `INSERT INTO tryout_answers (session_id, question_id, jawaban, ragu, updated_at)
       VALUES ($1, $2, $3::jsonb, $4, now())
       ON CONFLICT (session_id, question_id)
       DO UPDATE SET jawaban = EXCLUDED.jawaban, ragu = EXCLUDED.ragu, updated_at = now()`,
      [sessionId, qid, jawaban === null ? null : JSON.stringify(jawaban), ragu],
    );
    return { question_id: qid, tersimpan: true, sisa_detik: (await keadaanSesi(client, sesi)).sisa_detik };
  });
}

/** POST /api/tryout-paket/sesi/:sid/selesai-bagian — akhiri bagian aktif lebih awal (tidak bisa kembali). */
function selesaiBagian(pool, studentId, sessionId) {
  return withTx(pool, async (client) => {
    let sesi = await sinkron(client, await sesiMilik(client, studentId, sessionId));
    if (sesi.status === 'selesai') return { session_id: sesi.id, status: 'selesai' };
    const durasi = await durasiBagian(client, sesi.package_id, sesi.mode_waktu);
    if (sesi.bagian_aktif >= durasi.length) {
      await tutupSesi(client, sesi);
      return { session_id: sesi.id, status: 'selesai' };
    }
    await client.query(
      `UPDATE tryout_sessions SET bagian_aktif = bagian_aktif + 1, bagian_mulai_at = now() WHERE id = $1`, [sesi.id],
    );
    sesi = await sesiMilik(client, studentId, sessionId, { kunci: false });
    return keadaanSesi(client, sesi);
  });
}

/** GET /api/tryout-paket/sesi/:sid/hasil — nilai per bagian dan tinjauan; hanya setelah sesi selesai. */
function hasilSesi(pool, studentId, sessionId) {
  return withTx(pool, async (client) => {
    const sesi = await sinkron(client, await sesiMilik(client, studentId, sessionId));
    if (sesi.status !== 'selesai') throw nf(409, 'SESI_BELUM_SELESAI', 'Hasil tersedia setelah tryout selesai');

    const paket = await client.query('SELECT id, nama FROM tryout_packages WHERE id = $1', [sesi.package_id]);
    const { rows } = await client.query(
      `SELECT sc.urutan AS bagian, COALESCE(sc.nama, s.nama) AS subtes_nama, sc.penilaian, sc.nilai_ambang,
              sq.urutan, q.id AS question_id, q.tipe_soal, q.soal_teks,
              q.soal_gambar_url, q.opsi_jawaban, q.kunci_jawaban, q.skor_opsi, q.pembahasan, q.pembahasan_gambar_url,
              q.level_soal, q.irt_a, q.irt_b, a.jawaban, COALESCE(a.ragu, false) AS ragu
         FROM tryout_sections sc
         JOIN subjects s ON s.id = sc.subject_id
         JOIN tryout_section_questions sq ON sq.section_id = sc.id
         JOIN questions q ON q.id = sq.question_id
    LEFT JOIN tryout_answers a ON a.session_id = $1 AND a.question_id = q.id
        WHERE sc.package_id = $2
     ORDER BY sc.urutan, sq.urutan`,
      [sesi.id, sesi.package_id],
    );
    const butir = nilaiSemua(rows);
    const nilai = ringkasNilai(
      butir.map((x) => ({
        bagian: x.bagian, jawaban: x.jawaban, isCorrect: x.isCorrect, skor: x.skor,
        level_soal: x.level_soal, irt_a: x.irt_a, irt_b: x.irt_b,
      })),
      infoBagian(rows),
    );
    const nama = new Map(rows.map((r) => [r.bagian, r.subtes_nama]));
    // Nilai IRT yang tersimpan saat sesi ditutup dipakai apa adanya, supaya nilai siswa tidak bergeser diam-diam
    // setelah kesulitan soal dikalibrasi ulang. Hitungan ulang di atas hanya cadangan untuk sesi lama.
    const tersimpan = await client.query(
      `SELECT sc.urutan AS bagian, ss.theta, ss.se, ss.nilai, t.nilai_akhir
         FROM tryout_session_scores ss
         JOIN tryout_sections sc ON sc.id = ss.section_id
         JOIN tryout_sessions t ON t.id = ss.session_id
        WHERE ss.session_id = $1`,
      [sesi.id],
    );
    const simpan = new Map(tersimpan.rows.map((r) => [r.bagian, r]));
    const bagian = nilai.bagian.map((b) => {
      const t = simpan.get(b.bagian);
      const dasar = t && b.penilaian === 'irt' ? { ...b, theta: Number(t.theta), se: Number(t.se), nilai: t.nilai } : b;
      return { ...dasar, subtes: nama.get(b.bagian) };
    });
    const skor = tersimpan.rows.length && tersimpan.rows[0].nilai_akhir !== null && nilai.total.nilai_akhir !== undefined
      ? { ...nilai.total, nilai_akhir: Number(tersimpan.rows[0].nilai_akhir) }
      : nilai.total;
    return {
      session_id: sesi.id,
      paket: { id: String(paket.rows[0].id), nama: paket.rows[0].nama },
      skor,
      bagian,
      // Perubahan level/RR per subtopik dari TO ini (kosong untuk paket tanpa IRT atau sesi lama)
      pemetaan: await pemetaanSesi(client, sesi.id),
      tinjauan: butir.map((x) => ({
        bagian: x.bagian,
        urutan: x.urutan,
        question_id: String(x.question_id),
        tipe_soal: x.tipe_soal,
        soal_teks: x.soal_teks,
        soal_gambar_url: x.soal_gambar_url,
        opsi_jawaban: x.opsi_jawaban,
        kunci_jawaban: x.kunci_jawaban,
        jawaban_siswa: x.jawaban,
        ragu: x.ragu,
        is_correct: x.isCorrect,
        penilaian: x.penilaian,
        skor: x.skor,
        skor_opsi: x.penilaian === 'skor_opsi' ? x.skor_opsi : null,
        pembahasan: x.pembahasan,
        pembahasan_gambar_url: x.pembahasan_gambar_url,
      })),
    };
  });
}

module.exports = {
  pilihan, daftarPaket, detailPaket, buatPaket, ubahPaket, susunSoal, terbitkan, arsipkan, hapusPaket,
  daftarPaketSiswa, mulaiSesi, ambilSesi, simpanJawaban, selesaiBagian, hasilSesi,
};
