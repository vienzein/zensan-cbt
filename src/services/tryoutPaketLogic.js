'use strict';

const { HttpError } = require('../errors');

// Logika murni tryout paket (tanpa database) supaya mudah diuji.

const MAKS_BAGIAN = 12;
const MAKS_SOAL_BAGIAN = 200;
const MAKS_DURASI_MENIT = 240;
const bad = (m) => new HttpError(422, 'VALIDATION_ERROR', m);
const bulat = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN);

/** Validasi isi paket dari admin. Hasilnya bentuk bersih yang siap disimpan. */
function parsePaket(body) {
  const b = body || {};
  const nama = String(b.nama ?? '').trim();
  if (!nama) throw bad('Nama paket wajib diisi');
  if (nama.length > 160) throw bad('Nama paket maksimal 160 karakter');
  const tes = bulat(b.curriculum_group_id);
  if (!Number.isInteger(tes) || tes <= 0) throw bad('Pilih jenis tes');
  const bagian = Array.isArray(b.bagian) ? b.bagian : [];
  if (!bagian.length) throw bad('Tambahkan minimal satu bagian (subtes)');
  if (bagian.length > MAKS_BAGIAN) throw bad(`Maksimal ${MAKS_BAGIAN} bagian`);
  const dipakai = new Set();
  const bersih = bagian.map((x, i) => {
    const sid = bulat(x && x.subject_id);
    const jumlah = bulat(x && x.jumlah_soal);
    const durasi = bulat(x && x.durasi_menit);
    if (!Number.isInteger(sid) || sid <= 0) throw bad(`Bagian ${i + 1}: pilih subtes`);
    if (dipakai.has(sid)) throw bad(`Bagian ${i + 1}: subtes yang sama sudah dipakai di bagian lain`);
    dipakai.add(sid);
    if (!Number.isInteger(jumlah) || jumlah < 1 || jumlah > MAKS_SOAL_BAGIAN) {
      throw bad(`Bagian ${i + 1}: jumlah soal 1 sampai ${MAKS_SOAL_BAGIAN}`);
    }
    if (!Number.isInteger(durasi) || durasi < 1 || durasi > MAKS_DURASI_MENIT) {
      throw bad(`Bagian ${i + 1}: durasi 1 sampai ${MAKS_DURASI_MENIT} menit`);
    }
    return { urutan: i + 1, subject_id: sid, jumlah_soal: jumlah, durasi_menit: durasi };
  });
  const program = String(b.program_kode ?? 'tryout').trim() || 'tryout';
  return {
    nama,
    deskripsi: String(b.deskripsi ?? '').trim().slice(0, 2000),
    curriculum_group_id: tes,
    program_kode: program,
    is_gratis: b.is_gratis === true,
    bagian: bersih,
  };
}

/**
 * Menggeser sesi ke bagian yang benar menurut jam sekarang. Bagian yang waktunya habis ditutup otomatis;
 * waktu bagian berikutnya dihitung dari batas bagian sebelumnya (bukan dari "sekarang"), jadi siswa yang
 * menghilang tidak mendapat waktu tambahan.
 *
 * @param {number} bagianAktif  urutan bagian aktif (mulai dari 1)
 * @param {number} mulaiMs      awal waktu bagian aktif (ms)
 * @param {number[]} durasiMenit durasi tiap bagian berurutan
 * @param {number} nowMs
 * @returns {{aktif:number, mulaiMs:number, ditutup:number[], selesai:boolean}}
 */
function sinkronBagian({ bagianAktif, mulaiMs, durasiMenit, nowMs }) {
  const n = durasiMenit.length;
  let aktif = bagianAktif;
  let mulai = mulaiMs;
  const ditutup = [];
  while (aktif <= n) {
    const batas = mulai + durasiMenit[aktif - 1] * 60000;
    if (nowMs < batas) return { aktif, mulaiMs: mulai, ditutup, selesai: false };
    ditutup.push(aktif);
    mulai = batas;
    aktif += 1;
  }
  return { aktif: n + 1, mulaiMs: mulai, ditutup, selesai: true };
}

/** Sisa detik bagian aktif (tidak negatif). */
function sisaDetik({ mulaiMs, durasiMenit, nowMs }) {
  return Math.max(0, Math.ceil((mulaiMs + durasiMenit * 60000 - nowMs) / 1000));
}

/**
 * Ringkasan nilai: benar, salah (dijawab tetapi keliru), dan kosong, per bagian dan total.
 * @param {Array<{bagian:number, jawaban:any, isCorrect:boolean}>} butir satu entri per soal di paket
 */
function ringkasNilai(butir) {
  const per = new Map();
  for (const x of butir) {
    if (!per.has(x.bagian)) per.set(x.bagian, { bagian: x.bagian, benar: 0, salah: 0, kosong: 0, total: 0 });
    const s = per.get(x.bagian);
    s.total += 1;
    const kosong = x.jawaban === null || x.jawaban === undefined || x.jawaban === '' || (Array.isArray(x.jawaban) && !x.jawaban.length);
    if (kosong) s.kosong += 1;
    else if (x.isCorrect) s.benar += 1;
    else s.salah += 1;
  }
  const bagian = [...per.values()].sort((a, b) => a.bagian - b.bagian).map((s) => ({
    ...s,
    persen: s.total ? Math.round((s.benar / s.total) * 100) : 0,
  }));
  const total = bagian.reduce((n, s) => n + s.total, 0);
  const benar = bagian.reduce((n, s) => n + s.benar, 0);
  return {
    bagian,
    total: {
      benar,
      salah: bagian.reduce((n, s) => n + s.salah, 0),
      kosong: bagian.reduce((n, s) => n + s.kosong, 0),
      total,
      persen: total ? Math.round((benar / total) * 100) : 0,
    },
  };
}

/** True bila siswa boleh mengerjakan paket: gratis, akun admin, atau akses program aktif. */
function bolehMengerjakan({ isGratis, bebas, aksesAktif }) {
  return isGratis === true || bebas === true || aksesAktif === true;
}

module.exports = { MAKS_BAGIAN, parsePaket, sinkronBagian, sisaDetik, ringkasNilai, bolehMengerjakan };
