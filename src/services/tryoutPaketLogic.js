'use strict';

const { HttpError } = require('../errors');
const { nilaiPaketIrt } = require('./irt');

// Logika murni tryout paket (tanpa database) supaya mudah diuji.

const MAKS_BAGIAN = 12;
const MAKS_SOAL_BAGIAN = 200;
const MAKS_DURASI_MENIT = 240;
const MAKS_NAMA_BAGIAN = 80;
const MAKS_AMBANG = 1000;
// Cara menilai satu bagian:
//   benar     = hitung benar/salah/kosong saja (format SNBT lama)
//   poin      = benar dapat POIN_BENAR, salah/kosong 0 (TWK dan TIU di SKD CASN)
//   skor_opsi = tiap opsi punya skor 1-5 di questions.skor_opsi, kosong 0 (TKP di SKD CASN)
//   irt       = nilai ala UTBK 200-900 dari pola jawaban (model IRT, lihat services/irt.js); soal tetap benar/salah
const PENILAIAN = ['benar', 'poin', 'skor_opsi', 'irt'];
// Penilaian yang soalnya cukup benar/salah (tanpa skor per opsi): soal tersusun bisa dipakai bergantian.
const benarSalah = (p) => (p === 'irt' || !p ? 'benar' : p);
const POIN_BENAR = 5;
const SKOR_OPSI_MAKS = 5;
// Cara timer paket: per_bagian = tiap bagian punya waktu sendiri dan tidak bisa kembali;
// gabungan = satu timer untuk seluruh paket (jumlah durasi semua bagian), bebas pindah antarbagian (format SKD).
const MODE_WAKTU = ['per_bagian', 'gabungan'];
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
    const penilaian = String((x && x.penilaian) || 'benar');
    if (!PENILAIAN.includes(penilaian)) throw bad(`Bagian ${i + 1}: cara penilaian tidak dikenal`);
    const ambangMentah = x && x.nilai_ambang;
    let ambang = null;
    if (ambangMentah !== undefined && ambangMentah !== null && String(ambangMentah).trim() !== '') {
      ambang = bulat(ambangMentah);
      if (!Number.isInteger(ambang) || ambang < 0 || ambang > MAKS_AMBANG) {
        throw bad(`Bagian ${i + 1}: nilai ambang 0 sampai ${MAKS_AMBANG}`);
      }
      if (penilaian === 'benar' || penilaian === 'irt') {
        throw bad(`Bagian ${i + 1}: nilai ambang hanya untuk penilaian poin atau skor per opsi`);
      }
      const maks = jumlah * (penilaian === 'poin' ? POIN_BENAR : SKOR_OPSI_MAKS);
      if (ambang > maks) throw bad(`Bagian ${i + 1}: nilai ambang melebihi nilai maksimal ${maks}`);
    }
    return {
      urutan: i + 1, subject_id: sid, nama: namaBagian || null, jumlah_soal: jumlah, durasi_menit: durasi,
      penilaian, nilai_ambang: ambang,
    };
  });
  const modeWaktu = String(b.mode_waktu || 'per_bagian');
  if (!MODE_WAKTU.includes(modeWaktu)) throw bad('Cara timer tidak dikenal');
  if (modeWaktu === 'gabungan') {
    const total = bersih.reduce((n, x) => n + x.durasi_menit, 0);
    if (total > MAKS_DURASI_MENIT) throw bad(`Total durasi timer gabungan maksimal ${MAKS_DURASI_MENIT} menit`);
  }
  const program = String(b.program_kode ?? 'tryout').trim() || 'tryout';
  return {
    mode_waktu: modeWaktu,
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
function ringkasNilai(butir, info) {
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
  const hasil = {
    bagian,
    total: {
      benar,
      salah: bagian.reduce((n, s) => n + s.salah, 0),
      kosong: bagian.reduce((n, s) => n + s.kosong, 0),
      total,
      persen: total ? Math.round((benar / total) * 100) : 0,
    },
  };
  if (!info) return hasil;
  return tambahIrt(tambahSkor(hasil, butir, info), butir, info);
}

/**
 * Tambahkan nilai IRT (theta, galat baku, nilai 200-900) untuk bagian ber-penilaian 'irt', dan nilai akhir
 * (rata-rata nilai bagian IRT) di total. Butir perlu membawa level_soal dan, bila ada, irt_a/irt_b.
 */
function tambahIrt(hasil, butir, info) {
  const bagianIrt = new Set([...info].filter(([, i]) => i && i.penilaian === 'irt').map(([k]) => k));
  if (!bagianIrt.size) return hasil;
  const irt = nilaiPaketIrt(butir.filter((x) => bagianIrt.has(x.bagian)));
  const bagian = hasil.bagian.map((s) => {
    const n = irt.bagian.get(s.bagian);
    return n ? { ...s, penilaian: 'irt', theta: n.theta, se: n.se, nilai: n.nilai } : s;
  });
  return { ...hasil, bagian, total: { ...hasil.total, nilai_akhir: irt.nilai_akhir } };
}

/**
 * Tambahkan skor, skor maksimal, ambang, dan lulus untuk bagian yang dinilai dengan poin atau skor per opsi.
 * @param {Map<number,{penilaian:string, nilai_ambang:number|null}>} info per urutan bagian
 */
function tambahSkor(hasil, butir, info) {
  const skor = new Map();
  for (const x of butir) skor.set(x.bagian, (skor.get(x.bagian) || 0) + (Number(x.skor) || 0));
  let adaSkor = false;
  const bagian = hasil.bagian.map((s) => {
    const i = info.get(s.bagian) || {};
    const penilaian = i.penilaian || 'benar';
    if (penilaian === 'benar' || penilaian === 'irt') return { ...s, penilaian };
    adaSkor = true;
    const maks = s.total * (penilaian === 'poin' ? POIN_BENAR : SKOR_OPSI_MAKS);
    const ambang = i.nilai_ambang === null || i.nilai_ambang === undefined ? null : Number(i.nilai_ambang);
    const nilai = skor.get(s.bagian) || 0;
    return { ...s, penilaian, skor: nilai, skor_maks: maks, nilai_ambang: ambang, lulus: ambang === null ? null : nilai >= ambang };
  });
  if (!adaSkor) return { ...hasil, bagian };
  const berskor = bagian.filter((s) => s.penilaian === 'poin' || s.penilaian === 'skor_opsi');
  const dgnAmbang = berskor.filter((s) => s.nilai_ambang !== null);
  return {
    bagian,
    total: {
      ...hasil.total,
      skor: berskor.reduce((n, s) => n + s.skor, 0),
      skor_maks: berskor.reduce((n, s) => n + s.skor_maks, 0),
      // Lulus hanya bila SEMUA bagian yang punya ambang terpenuhi (aturan SKD). null = paket tanpa ambang.
      lulus: dgnAmbang.length ? dgnAmbang.every((s) => s.lulus) : null,
    },
  };
}

/**
 * True bila skor_opsi sah untuk opsi soal: objek {kode: skor}, kodenya persis sama dengan kode opsi,
 * skor bilangan bulat 1-5, dan tiap skor dipakai sekali (aturan TKP).
 */
function skorOpsiValid(skorOpsi, opsi) {
  if (!skorOpsi || typeof skorOpsi !== 'object' || Array.isArray(skorOpsi)) return false;
  const kode = (Array.isArray(opsi) ? opsi : []).map((o) => o && o.kode);
  const kunci = Object.keys(skorOpsi);
  if (!kode.length || kunci.length !== kode.length || !kode.every((k) => kunci.includes(k))) return false;
  const nilai = kunci.map((k) => skorOpsi[k]);
  if (!nilai.every((v) => Number.isInteger(v) && v >= 1 && v <= SKOR_OPSI_MAKS)) return false;
  return new Set(nilai).size === nilai.length;
}

/**
 * Nilai satu jawaban menurut cara penilaian bagiannya.
 * @returns {{isCorrect:boolean, skor:number|null}} skor null untuk penilaian 'benar'
 */
function nilaiButir({ penilaian, kunci, skorOpsi, jawaban, cocok }) {
  const kosong = jawaban === null || jawaban === undefined || jawaban === '' || (Array.isArray(jawaban) && !jawaban.length);
  if (penilaian === 'skor_opsi') {
    const s = !kosong && typeof jawaban === 'string' && skorOpsi && Number.isInteger(skorOpsi[jawaban]) ? skorOpsi[jawaban] : 0;
    return { isCorrect: s === SKOR_OPSI_MAKS, skor: s };
  }
  const benar = !kosong && cocok(kunci, jawaban);
  if (penilaian === 'poin') return { isCorrect: benar, skor: benar ? POIN_BENAR : 0 };
  return { isCorrect: benar, skor: null };
}

/**
 * True bila susunan bagian (urutan, subtes, jumlah soal) sama persis dengan yang tersimpan, sehingga soal yang
 * sudah tersusun bisa dipertahankan saat admin hanya mengubah nama, durasi, deskripsi, atau status gratis.
 * @param {Array<{urutan:number, subject_id:any, jumlah_soal:number}>} lama
 * @param {Array<{urutan:number, subject_id:any, jumlah_soal:number}>} baru
 */
function samaStruktur(lama, baru) {
  if (lama.length !== baru.length) return false;
  // benar dan irt sama-sama memakai soal benar/salah, jadi berpindah di antara keduanya tidak perlu menyusun ulang soal.
  const kunci = (b) => `${b.urutan}|${String(b.subject_id)}|${Number(b.jumlah_soal)}|${benarSalah(b.penilaian)}`;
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
  MAKS_BAGIAN, PENILAIAN, POIN_BENAR, MODE_WAKTU, skorOpsiValid, nilaiButir, parsePaket, sinkronBagian, sisaDetik, ringkasNilai, bolehMengerjakan, samaStruktur, pilihPerWacana,
};
