'use strict';

const { HttpError } = require('../errors');

// Logika murni tryout paket (tanpa database) supaya mudah diuji.

const MAKS_BAGIAN = 12;
const MAKS_SOAL_BAGIAN = 200;
const MAKS_DURASI_MENIT = 240;
const MAKS_NAMA_BAGIAN = 80;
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
  // Satu subtes boleh dipakai di beberapa bagian (mis. PPU dan PBM sama-sama dari Kemampuan Linguistik),
  // asalkan tiap bagian itu diberi nama sendiri supaya siswa bisa membedakannya.
  const namaDipakai = new Map();
  const bersih = bagian.map((x, i) => {
    const sid = bulat(x && x.subject_id);
    const jumlah = bulat(x && x.jumlah_soal);
    const durasi = bulat(x && x.durasi_menit);
    const namaBagian = String((x && x.nama) ?? '').trim();
    if (!Number.isInteger(sid) || sid <= 0) throw bad(`Bagian ${i + 1}: pilih subtes`);
    if (namaBagian.length > MAKS_NAMA_BAGIAN) throw bad(`Bagian ${i + 1}: nama bagian maksimal ${MAKS_NAMA_BAGIAN} karakter`);
    const kunci = `${sid}|${namaBagian.toLowerCase()}`;
    if (namaDipakai.has(kunci)) {
      throw bad(`Bagian ${i + 1}: subtes ini sudah dipakai di bagian ${namaDipakai.get(kunci)}. Beri nama bagian yang berbeda.`);
    }
    namaDipakai.set(kunci, i + 1);
    if (!Number.isInteger(jumlah) || jumlah < 1 || jumlah > MAKS_SOAL_BAGIAN) {
      throw bad(`Bagian ${i + 1}: jumlah soal 1 sampai ${MAKS_SOAL_BAGIAN}`);
    }
    if (!Number.isInteger(durasi) || durasi < 1 || durasi > MAKS_DURASI_MENIT) {
      throw bad(`Bagian ${i + 1}: durasi 1 sampai ${MAKS_DURASI_MENIT} menit`);
    }
    return { urutan: i + 1, subject_id: sid, nama: namaBagian || null, jumlah_soal: jumlah, durasi_menit: durasi };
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

/**
 * True bila susunan bagian (urutan, subtes, jumlah soal) sama persis dengan yang tersimpan, sehingga soal yang
 * sudah tersusun bisa dipertahankan saat admin hanya mengubah nama, durasi, deskripsi, atau status gratis.
 * @param {Array<{urutan:number, subject_id:any, jumlah_soal:number}>} lama
 * @param {Array<{urutan:number, subject_id:any, jumlah_soal:number}>} baru
 */
function samaStruktur(lama, baru) {
  if (lama.length !== baru.length) return false;
  const kunci = (b) => `${b.urutan}|${String(b.subject_id)}|${Number(b.jumlah_soal)}`;
  const a = lama.map(kunci).sort();
  const b = baru.map(kunci).sort();
  return a.every((x, i) => x === b[i]);
}

/**
 * Memilih soal untuk satu bagian dengan menjaga satu wacana (stimulus) tetap utuh dan berurutan.
 * Wacana dipilih acak, bergiliran antar topik supaya tersebar, dan hanya diambil bila masih muat.
 *
 * @param {Array<{id:any, topic_id:any, wacana:string}>} kandidat  soal yang boleh dipakai; `wacana` = kunci stimulus
 * @param {number} jumlah  jumlah soal yang dibutuhkan
 * @param {() => number} [acak]  sumber angka acak 0..1 (untuk uji)
 * @returns {string[]|null} id soal berurutan (wacana utuh berdampingan), atau null bila tidak bisa pas
 */
function pilihPerWacana(kandidat, jumlah, acak = Math.random) {
  const kelompok = new Map();
  for (const k of kandidat) {
    const key = String(k.wacana);
    if (!kelompok.has(key)) kelompok.set(key, { topik: String(k.topic_id), ids: [] });
    kelompok.get(key).ids.push(String(k.id));
  }
  const grup = [...kelompok.values()].map((g) => ({ ...g, ids: g.ids.sort((a, b) => Number(a) - Number(b)) }));
  const kocok = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i -= 1) {
      const j = Math.floor(acak() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  // Pengisian rakus bisa meleset (sisa 1 soal padahal wacana terkecil 3), jadi coba beberapa kali dengan acakan lain.
  for (let coba = 0; coba < 40; coba += 1) {
    const hasil = isiSekali(grup, jumlah, kocok);
    if (hasil) return hasil;
  }
  return null;
}

function isiSekali(grup, jumlah, kocok) {
  // antrean per topik, topik digilir supaya soal tersebar
  const perTopik = new Map();
  for (const g of kocok(grup)) {
    if (!perTopik.has(g.topik)) perTopik.set(g.topik, []);
    perTopik.get(g.topik).push(g);
  }
  const antre = kocok([...perTopik.values()]);
  const dipilih = [];
  let sisa = jumlah;
  let maju = true;
  while (sisa > 0 && maju) {
    maju = false;
    for (const q of antre) {
      if (sisa <= 0) break;
      const idx = q.findIndex((g) => g.ids.length <= sisa);
      if (idx === -1) continue;
      const [g] = q.splice(idx, 1);
      dipilih.push(g);
      sisa -= g.ids.length;
      maju = true;
    }
  }
  if (sisa > 0) return null;
  return kocok(dipilih).flatMap((g) => g.ids);
}

/** True bila siswa boleh mengerjakan paket: gratis, akun admin, atau akses program aktif. */
function bolehMengerjakan({ isGratis, bebas, aksesAktif }) {
  return isGratis === true || bebas === true || aksesAktif === true;
}

module.exports = {
  MAKS_BAGIAN, parsePaket, sinkronBagian, sisaDetik, ringkasNilai, bolehMengerjakan, samaStruktur, pilihPerWacana,
};
