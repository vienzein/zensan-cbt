'use strict';

/**
 * Impor paket tryout SKD CASN dari sheet "Bank Soal" tim ahli CASN (File > Download > CSV, tab Bank Soal).
 *
 *   npm run impor:paket-casn -- seed/bank-soal-casn.csv                     # SIMULASI: periksa semua, tidak menyimpan
 *   npm run impor:paket-casn -- seed/bank-soal-casn.csv --tulis             # semua baris masuk bank soal CPNS
 *   ... --paket=TO-1 --nama="Tryout SKD 1" [--tulis]                       # plus buat paket dari baris berkolom Paket = TO-1
 *   --uji     : jumlah soal paket per subtes bebas (paket uji coba kecil); nilai ambang dikosongkan
 *   --gratis  : paket bisa dikerjakan tanpa akses program
 *   --ke-drill: soal baru langsung aktif di drill. Tanpa ini, soal baru yang masuk paket disimpan tersembunyi
 *               (tidak muncul di drill, tetap tampil di tryout) supaya soal tryout tidak bocor sebelum dipakai.
 *
 * Sheet paket tanpa kolom Paket (mis. "Tryout SKD CASN Zensan 01", tab Paket TO): dengan --paket, semua baris
 * menjadi satu paket.
 *
 * Semua baris masuk bank CPNS (TWK, TIU, TKP; skor TKP per opsi ikut tersimpan) sehingga juga bisa dipakai
 * "Susun soal" di halaman admin. Dengan --paket, dibuat satu paket tryout berstatus DRAF (belum terlihat siswa):
 * satu timer 100 menit, TWK/TIU 5 poin per benar, TKP skor 1-5, nilai ambang 65/80/166, soal sesuai urutan baris.
 * Terbitkan dari halaman admin Tryout setelah diperiksa.
 * Soal yang sama (topik + teks soal) yang sudah ada di bank dipakai ulang, tidak dibuat dobel.
 * Semua atau tidak sama sekali (satu transaksi).
 */

const fs = require('node:fs');
const pool = require('../src/db');
const { parseCsv } = require('../src/services/imporSoal');
const { validasiCasn, cocokkanTopik, rencanaPaket } = require('../src/services/imporPaketCasn');
const { waktuSoal } = require('../src/config/waktu');

const [, , berkas, ...flag] = process.argv;
const tulis = flag.includes('--tulis');
const uji = flag.includes('--uji');
const gratis = flag.includes('--gratis');
const keDrill = flag.includes('--ke-drill');
const nama = (flag.find((f) => f.startsWith('--nama=')) || '').slice(7).trim();
const kodePaket = (flag.find((f) => f.startsWith('--paket=')) || '').slice(8).trim();

function keluar(kode, pesan) {
  if (pesan) console.error(pesan);
  process.exit(kode);
}

/** Paket tryout DRAF format SKD: satu timer, bagian sesuai rencana, soal sesuai urutan baris sheet. */
async function buatPaketDraf(c, { cg, subjectId, rencana, idSoal }) {
  const deskripsi = uji ? 'Paket uji coba format SKD CASN.' : 'Simulasi SKD CASN: 110 soal, 100 menit, nilai ambang TWK 65, TIU 80, TKP 166.';
  const p = await c.query(
    `INSERT INTO tryout_packages (curriculum_group_id, nama, deskripsi, program_kode, is_gratis, mode_waktu, status)
     VALUES ($1, $2, $3, 'tryout', $4, 'gabungan', 'draf') RETURNING id`,
    [cg, nama, deskripsi, gratis],
  );
  const packageId = p.rows[0].id;
  for (let i = 0; i < rencana.bagian.length; i += 1) {
    const b = rencana.bagian[i];
    const sc = await c.query(
      `INSERT INTO tryout_sections (package_id, urutan, subject_id, jumlah_soal, durasi_menit, penilaian, nilai_ambang)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [packageId, i + 1, subjectId.get(b.subtes), b.jumlah_soal, b.durasi_menit, b.penilaian, b.nilai_ambang],
    );
    for (let j = 0; j < b.soal.length; j += 1) {
      await c.query('INSERT INTO tryout_section_questions (section_id, question_id, urutan) VALUES ($1, $2, $3)',
        [sc.rows[0].id, idSoal.get(b.soal[j].id), j + 1]);
    }
  }
  return packageId;
}

async function main() {
  if (!berkas) keluar(2, 'Pemakaian: npm run impor:paket-casn -- <bank-soal.csv> [--paket=TO-1 --nama="Tryout SKD 1"] [--tulis] [--uji] [--gratis]');
  if (kodePaket && !nama) keluar(2, 'Beri nama paket: --nama="Tryout SKD 1"');
  if (nama.length > 160) keluar(2, 'Nama paket maksimal 160 karakter');
  if (!fs.existsSync(berkas)) keluar(2, `Berkas tidak ditemukan: ${berkas}`);

  const { soal, galat } = validasiCasn(parseCsv(fs.readFileSync(berkas, 'utf8')));
  if (galat.length) {
    console.error(`Ada ${galat.length} masalah di berkas. Perbaiki di sheet lalu jalankan lagi (belum ada yang disimpan):\n`);
    galat.slice(0, 60).forEach((g) => console.error(`  baris ${g.baris}${g.id ? ` (${g.id})` : ''}: ${g.pesan}`));
    if (galat.length > 60) console.error(`  ... dan ${galat.length - 60} lainnya`);
    keluar(1);
  }
  if (!soal.length) keluar(1, 'Tidak ada soal di berkas.');
  let rencana = null;
  if (kodePaket) {
    const tanpaKolomPaket = soal.every((s) => !s.paket);
    const isi = tanpaKolomPaket ? soal : soal.filter((s) => s.paket.toUpperCase() === kodePaket.toUpperCase());
    if (tanpaKolomPaket) console.log(`Kolom Paket kosong: semua ${soal.length} baris menjadi paket ${kodePaket}.`);
    if (!isi.length) keluar(1, `Tidak ada baris dengan kolom Paket = ${kodePaket}`);
    rencana = rencanaPaket(isi, { uji });
    if (rencana.pesan) keluar(1, rencana.pesan);
  }

  const c = await pool.connect();
  const masalah = [];
  const stat = { baru: 0, dipakaiUlang: 0, skorDitambah: 0, tersembunyi: 0, bergambar: 0 };
  const sembunyikan = Boolean(rencana) && !keDrill;
  const perkiraan = [];
  try {
    await c.query('BEGIN');
    const cg = (await c.query(`SELECT id FROM curriculum_groups WHERE upper(kode) = 'CPNS'`)).rows[0];
    if (!cg) throw new Error('Jenis tes CPNS belum ada di database');
    const subj = (await c.query('SELECT id, upper(kode) AS kode FROM subjects WHERE curriculum_group_id = $1', [cg.id])).rows;
    const subjectId = new Map(subj.map((s) => [s.kode, s.id]));
    const topik = (await c.query(
      `SELECT t.id, upper(s.kode) AS subtes, t.nama,
              COALESCE(json_agg(json_build_object('id', st.id, 'nama', st.nama) ORDER BY st.id)
                       FILTER (WHERE st.id IS NOT NULL), '[]') AS sub
         FROM topics t JOIN subjects s ON s.id = t.subject_id
    LEFT JOIN subtopics st ON st.topic_id = t.id
        WHERE s.curriculum_group_id = $1 AND t.is_active
     GROUP BY t.id, s.kode, t.nama`,
      [cg.id],
    )).rows;

    const idSoal = new Map(); // ID sheet -> question id
    for (const kode of new Set(soal.map((s) => s.subtes))) {
      if (!subjectId.has(kode)) masalah.push({ baris: 0, id: '', pesan: `Subtes ${kode} belum ada di tes CPNS` });
    }
    for (const s of soal) {
      if (!subjectId.has(s.subtes)) continue;
      const m = cocokkanTopik(s, topik);
      if (m.pesan) { masalah.push({ baris: s.baris, id: s.id, pesan: m.pesan }); continue; }
      if (m.perkiraan) perkiraan.push(`${s.id}: ${s.subkomponen} / ${s.topik} -> ${m.topikNama} / ${m.subtopikNama}`);
      // Soal yang sama = topik, teks soal, opsi, dan kunci sama. Teks pembuka yang sama dengan opsi berbeda
      // (mis. "Kalimat yang paling efektif adalah ...") adalah soal lain dan dibuat baru.
      const ada = await c.query(
        `SELECT id, skor_opsi, opsi_jawaban FROM questions
          WHERE topic_id = $1 AND soal_teks = $2 AND opsi_jawaban = $3::jsonb AND kunci_jawaban = $4::jsonb
          ORDER BY id LIMIT 1`,
        [m.topicId, s.teks, JSON.stringify(s.opsi), JSON.stringify(s.kunci)],
      );
      if (ada.rows.length) {
        const q = ada.rows[0];
        if (s.skorOpsi) {
          if (!q.skor_opsi) {
            await c.query('UPDATE questions SET skor_opsi = $2::jsonb, updated_at = now() WHERE id = $1', [q.id, JSON.stringify(s.skorOpsi)]);
            stat.skorDitambah += 1;
          } else if (!Object.keys(s.skorOpsi).every((k) => q.skor_opsi[k] === s.skorOpsi[k])) {
            masalah.push({ baris: s.baris, id: s.id, pesan: `soal ini sudah ada di bank (id ${q.id}) dengan skor opsi berbeda` });
            continue;
          }
        }
        idSoal.set(s.id, q.id);
        stat.dipakaiUlang += 1;
        continue;
      }
      const ins = await c.query(
        `INSERT INTO questions (topic_id, level_soal, soal_teks, opsi_jawaban, kunci_jawaban, skor_opsi,
                                target_waktu_detik, poin_reward, poin_penalty, is_domain0, pembahasan,
                                soal_gambar_url, approval_status, is_active, hidden_reason)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $7, 10, 2, false, $8, $9, 'disetujui', $10, $11) RETURNING id`,
        [m.topicId, s.level, s.teks, JSON.stringify(s.opsi), JSON.stringify(s.kunci),
          s.skorOpsi ? JSON.stringify(s.skorOpsi) : null, waktuSoal(s.subtes, s.level, m.topikNama), s.pembahasan || null,
          s.gambarUrl, !sembunyikan, sembunyikan ? 'admin' : null],
      );
      if (sembunyikan) stat.tersembunyi += 1;
      if (s.gambarUrl) stat.bergambar += 1;
      await c.query('INSERT INTO question_subtopics (question_id, subtopic_id) VALUES ($1, $2)', [ins.rows[0].id, m.subtopicId]);
      idSoal.set(s.id, ins.rows[0].id);
      stat.baru += 1;
    }
    // Dua baris sheet yang ternyata soal yang sama tidak boleh masuk paket dua kali.
    const kembar = new Map();
    const dalamPaket = new Set(rencana ? rencana.bagian.flatMap((b) => b.soal.map((s) => s.id)) : []);
    for (const [idSheet, qid] of [...idSoal].filter(([idSheet]) => dalamPaket.has(idSheet))) {
      if (kembar.has(String(qid))) masalah.push({ baris: 0, id: idSheet, pesan: `soalnya sama dengan ${kembar.get(String(qid))}` });
      else kembar.set(String(qid), idSheet);
    }

    if (masalah.length) {
      await c.query('ROLLBACK');
      console.error(`Ada ${masalah.length} masalah (belum ada yang disimpan):\n`);
      masalah.slice(0, 60).forEach((g) => console.error(`  ${g.baris ? `baris ${g.baris}` : ''}${g.id ? ` (${g.id})` : ''}: ${g.pesan}`));
      if (masalah.length > 60) console.error(`  ... dan ${masalah.length - 60} lainnya`);
      keluar(1);
    }

    const packageId = rencana ? await buatPaketDraf(c, { cg: cg.id, subjectId, rencana, idSoal }) : null;

    if (tulis) await c.query('COMMIT');
    else {
      await c.query('SET CONSTRAINTS ALL IMMEDIATE'); // periksa aturan database seolah-olah sungguhan
      await c.query('ROLLBACK');
    }
    console.log(tulis ? '\nTERSIMPAN' : '\nSIMULASI (tidak ada yang disimpan; tambahkan --tulis untuk menyimpan)');
    console.log(`  soal baru masuk bank     : ${stat.baru}`);
    console.log(`  soal lama dipakai ulang  : ${stat.dipakaiUlang}`);
    if (stat.skorDitambah) console.log(`  skor TKP ditambahkan ke soal lama: ${stat.skorDitambah}`);
    if (stat.tersembunyi) console.log(`  disembunyikan dari drill   : ${stat.tersembunyi} (tetap tampil di tryout; --ke-drill untuk langsung aktif)`);
    if (stat.bergambar) console.log(`  soal bergambar           : ${stat.bergambar} (pastikan gambarnya sudah diunggah sebelum paket diterbitkan)`);
    ['TWK', 'TIU', 'TKP'].forEach((k) => console.log(`  ${k}: ${soal.filter((s) => s.subtes === k).length} baris`));
    if (perkiraan.length) {
      console.log(`\nTopik/subtopik diperkirakan untuk ${perkiraan.length} soal (isi kolom Topik Zensan/Subtopik Zensan bila keliru):`);
      perkiraan.slice(0, 40).forEach((x) => console.log(`  ${x}`));
      if (perkiraan.length > 40) console.log(`  ... dan ${perkiraan.length - 40} lainnya`);
    }
    if (!rencana) return;
    console.log(tulis ? `\nPaket draf id ${packageId} "${nama}" dibuat.` : `\nPaket "${nama}" (dibuat saat --tulis):`);
    console.log('Susunan paket (satu timer):');
    rencana.bagian.forEach((b, i) => console.log(
      `  ${i + 1}. ${b.subtes}: ${b.jumlah_soal} soal, ${b.penilaian === 'poin' ? '5 poin per benar' : 'skor 1-5 per opsi'}`
      + `${b.nilai_ambang !== null ? `, ambang ${b.nilai_ambang}` : ''}, alokasi ${b.durasi_menit} menit`,
    ));
    console.log(`  Total ${soal.length} soal, ${rencana.bagian.reduce((n, b) => n + b.durasi_menit, 0)} menit.`);
    if (tulis) console.log('\nPaket masih DRAF. Periksa lalu terbitkan dari halaman admin Tryout.');
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch { /* sudah ditutup */ }
    keluar(1, `Dibatalkan, tidak ada yang disimpan. Penyebab:\n  ${e.message}`);
  } finally {
    c.release();
  }
}

main()
  .catch((e) => keluar(1, `Error tak terduga: ${e.message}`))
  .finally(() => pool.end());
