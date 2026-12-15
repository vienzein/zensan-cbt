'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parsePaket, sinkronBagian, sisaDetik, ringkasNilai, bolehMengerjakan, samaStruktur, pilihPerWacana,
  skorOpsiValid, nilaiButir,
} = require('../src/services/tryoutPaketLogic');
const { isAnswerCorrect } = require('../src/services/grading');

const ok = (o = {}) => ({
  nama: ' Tryout SNBT 1 ', curriculum_group_id: '10',
  bagian: [{ subject_id: '1', jumlah_soal: '20', durasi_menit: '30' }, { subject_id: 2, jumlah_soal: 10, durasi_menit: 15 }],
  ...o,
});
const galat = (o, re) => assert.throws(() => parsePaket(o), (e) => e.status === 422 && re.test(e.message));

test('parsePaket: bentuk bersih, bagian diberi urutan, angka dari teks diterima', () => {
  const p = parsePaket(ok());
  assert.equal(p.nama, 'Tryout SNBT 1');
  assert.equal(p.curriculum_group_id, 10);
  assert.equal(p.program_kode, 'tryout');
  assert.equal(p.is_gratis, false);
  assert.deepEqual(p.bagian[0], {
    urutan: 1, subject_id: 1, nama: null, jumlah_soal: 20, durasi_menit: 30, penilaian: 'benar', nilai_ambang: null,
  });
  assert.equal(p.bagian[1].urutan, 2);
  assert.equal(p.mode_waktu, 'per_bagian');
});

test('parsePaket: is_gratis hanya true bila benar-benar true', () => {
  assert.equal(parsePaket(ok({ is_gratis: true })).is_gratis, true);
  assert.equal(parsePaket(ok({ is_gratis: 'true' })).is_gratis, false);
});

test('parsePaket: validasi nama, tes, bagian, subtes ganda, jumlah, durasi', () => {
  galat(ok({ nama: '  ' }), /Nama paket/);
  galat(ok({ curriculum_group_id: null }), /jenis tes/);
  galat(ok({ bagian: [] }), /minimal satu bagian/);
  galat(ok({ bagian: Array.from({ length: 13 }, (_, i) => ({ subject_id: i + 1, jumlah_soal: 5, durasi_menit: 5 })) }), /Maksimal/);
  galat(ok({ bagian: [{ subject_id: 1, jumlah_soal: 5, durasi_menit: 5 }, { subject_id: 1, jumlah_soal: 5, durasi_menit: 5 }] }), /nama bagian yang berbeda/);
  galat(ok({ bagian: [{ subject_id: 1, nama: 'x'.repeat(81), jumlah_soal: 5, durasi_menit: 5 }] }), /maksimal 80/);
  galat(ok({ bagian: [{ subject_id: 1, jumlah_soal: 0, durasi_menit: 5 }] }), /jumlah soal/);
  galat(ok({ bagian: [{ subject_id: 1, jumlah_soal: 5, durasi_menit: 241 }] }), /durasi/);
  galat(ok({ bagian: [{ subject_id: 'x', jumlah_soal: 5, durasi_menit: 5 }] }), /pilih subtes/);
  assert.throws(() => parsePaket(null), (e) => e.status === 422);
});

const MIN = 60000;
const T0 = Date.UTC(2026, 11, 5, 8, 0, 0);

test('sinkronBagian: masih di dalam waktu = tetap di bagian aktif', () => {
  const r = sinkronBagian({ bagianAktif: 1, mulaiMs: T0, durasiMenit: [30, 15], nowMs: T0 + 10 * MIN });
  assert.deepEqual(r, { aktif: 1, mulaiMs: T0, ditutup: [], selesai: false });
});

test('sinkronBagian: bagian 1 habis -> pindah ke bagian 2, waktu bagian 2 dihitung dari batas bagian 1', () => {
  const r = sinkronBagian({ bagianAktif: 1, mulaiMs: T0, durasiMenit: [30, 15], nowMs: T0 + 35 * MIN });
  assert.equal(r.aktif, 2);
  assert.deepEqual(r.ditutup, [1]);
  assert.equal(r.mulaiMs, T0 + 30 * MIN); // bukan sekarang: siswa tidak mendapat waktu tambahan
  assert.equal(r.selesai, false);
});

test('sinkronBagian: siswa menghilang lama = banyak bagian ditutup, lalu selesai', () => {
  const r = sinkronBagian({ bagianAktif: 1, mulaiMs: T0, durasiMenit: [30, 15], nowMs: T0 + 500 * MIN });
  assert.deepEqual(r.ditutup, [1, 2]);
  assert.equal(r.selesai, true);
});

test('sinkronBagian: tepat di batas dianggap habis', () => {
  const r = sinkronBagian({ bagianAktif: 1, mulaiMs: T0, durasiMenit: [30], nowMs: T0 + 30 * MIN });
  assert.equal(r.selesai, true);
});

test('sisaDetik: dibulatkan ke atas dan tidak negatif', () => {
  assert.equal(sisaDetik({ mulaiMs: T0, durasiMenit: 1, nowMs: T0 + 500 }), 60);
  assert.equal(sisaDetik({ mulaiMs: T0, durasiMenit: 1, nowMs: T0 + 59500 }), 1);
  assert.equal(sisaDetik({ mulaiMs: T0, durasiMenit: 1, nowMs: T0 + 90000 }), 0);
});

test('ringkasNilai: benar, salah, kosong per bagian dan total', () => {
  const r = ringkasNilai([
    { bagian: 1, jawaban: 'A', isCorrect: true },
    { bagian: 1, jawaban: 'B', isCorrect: false },
    { bagian: 1, jawaban: null, isCorrect: false },
    { bagian: 2, jawaban: 'C', isCorrect: true },
    { bagian: 2, jawaban: [], isCorrect: false },
    { bagian: 2, jawaban: '', isCorrect: false },
  ]);
  assert.deepEqual(r.bagian[0], { bagian: 1, benar: 1, salah: 1, kosong: 1, total: 3, persen: 33 });
  assert.deepEqual(r.bagian[1], { bagian: 2, benar: 1, salah: 0, kosong: 2, total: 3, persen: 33 });
  assert.deepEqual(r.total, { benar: 2, salah: 1, kosong: 3, total: 6, persen: 33 });
});

test('ringkasNilai: tanpa butir = nol', () => {
  assert.deepEqual(ringkasNilai([]).total, { benar: 0, salah: 0, kosong: 0, total: 0, persen: 0 });
});

test('bolehMengerjakan: gratis, admin, atau akses aktif', () => {
  assert.equal(bolehMengerjakan({ isGratis: true }), true);
  assert.equal(bolehMengerjakan({ bebas: true }), true);
  assert.equal(bolehMengerjakan({ aksesAktif: true }), true);
  assert.equal(bolehMengerjakan({}), false);
  assert.equal(bolehMengerjakan({ isGratis: 'true' }), false);
});

test('parsePaket: subtes sama boleh di dua bagian bila namanya beda (PPU dan PBM dari KL)', () => {
  const p = parsePaket(ok({ bagian: [
    { subject_id: 28, nama: ' Pengetahuan dan Pemahaman Umum ', jumlah_soal: 20, durasi_menit: 15 },
    { subject_id: 28, nama: 'Pemahaman Bacaan dan Menulis', jumlah_soal: 20, durasi_menit: 25 },
  ] }));
  assert.equal(p.bagian[0].nama, 'Pengetahuan dan Pemahaman Umum');
  assert.equal(p.bagian[1].subject_id, 28);
  galat(ok({ bagian: [
    { subject_id: 28, nama: 'PPU', jumlah_soal: 5, durasi_menit: 5 },
    { subject_id: 28, nama: 'ppu', jumlah_soal: 5, durasi_menit: 5 },
  ] }), /nama bagian yang berbeda/);
});

test('samaStruktur: hanya nama dan durasi berubah = sama; jumlah atau subtes berubah = beda', () => {
  const lama = [{ urutan: 1, subject_id: '12', jumlah_soal: 30 }, { urutan: 2, subject_id: '28', jumlah_soal: 20 }];
  assert.equal(samaStruktur(lama, [{ urutan: 1, subject_id: 12, jumlah_soal: 30, durasi_menit: 99 }, { urutan: 2, subject_id: 28, jumlah_soal: 20 }]), true);
  assert.equal(samaStruktur(lama, [{ urutan: 1, subject_id: 12, jumlah_soal: 25 }, { urutan: 2, subject_id: 28, jumlah_soal: 20 }]), false);
  assert.equal(samaStruktur(lama, [{ urutan: 1, subject_id: 28, jumlah_soal: 30 }, { urutan: 2, subject_id: 12, jumlah_soal: 20 }]), false);
  assert.equal(samaStruktur(lama, lama.slice(0, 1)), false);
});

test('pilihPerWacana: wacana diambil utuh, berdampingan, dan jumlahnya pas', () => {
  const kandidat = [];
  let id = 1;
  for (let w = 0; w < 8; w += 1) {
    const ukuran = [3, 4, 5, 7][w % 4];
    for (let k = 0; k < ukuran; k += 1) kandidat.push({ id: id++, topic_id: w % 3, wacana: `w${w}` });
  }
  const wacanaDari = new Map(kandidat.map((k) => [String(k.id), k.wacana]));
  for (let ulang = 0; ulang < 50; ulang += 1) {
    const ids = pilihPerWacana(kandidat, 20);
    assert.ok(ids, 'harus menemukan susunan 20 soal');
    assert.equal(ids.length, 20);
    assert.equal(new Set(ids).size, 20);
    // tiap wacana yang dipakai muncul utuh dan tidak terpisah
    const urutWacana = ids.map((x) => wacanaDari.get(x));
    const blok = urutWacana.filter((w, i) => i === 0 || urutWacana[i - 1] !== w);
    assert.equal(new Set(blok).size, blok.length);
    for (const w of new Set(urutWacana)) {
      assert.equal(urutWacana.filter((x) => x === w).length, kandidat.filter((k) => k.wacana === w).length);
    }
  }
});

test('pilihPerWacana: soal tunggal tetap bisa; null bila tidak mungkin pas', () => {
  const tunggal = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, topic_id: i % 3, wacana: `s${i}` }));
  assert.equal(pilihPerWacana(tunggal, 10).length, 10);
  const besar = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, topic_id: 1, wacana: i < 5 ? 'a' : 'b' }));
  assert.equal(pilihPerWacana(besar, 7), null);
  assert.equal(pilihPerWacana(tunggal, 31), null);
});

// ---------- SKD CASN ----------

const skd = (o = {}) => ({
  nama: 'Tryout SKD 1', curriculum_group_id: 11, mode_waktu: 'gabungan',
  bagian: [
    { subject_id: 19, jumlah_soal: 30, durasi_menit: 30, penilaian: 'poin', nilai_ambang: 65 },
    { subject_id: 20, jumlah_soal: 35, durasi_menit: 35, penilaian: 'poin', nilai_ambang: '80' },
    { subject_id: 21, jumlah_soal: 45, durasi_menit: 35, penilaian: 'skor_opsi', nilai_ambang: 166 },
  ],
  ...o,
});

test('parsePaket SKD: mode gabungan, penilaian dan ambang tersimpan', () => {
  const p = parsePaket(skd());
  assert.equal(p.mode_waktu, 'gabungan');
  assert.deepEqual(p.bagian.map((b) => [b.penilaian, b.nilai_ambang]), [['poin', 65], ['poin', 80], ['skor_opsi', 166]]);
});

test('parsePaket SKD: penilaian, ambang, dan timer tidak sah ditolak', () => {
  const ganti = (i, x) => skd({ bagian: skd().bagian.map((b, j) => (j === i ? { ...b, ...x } : b)) });
  galat(ganti(0, { penilaian: 'acak' }), /cara penilaian/);
  galat(ganti(0, { penilaian: 'benar' }), /ambang hanya untuk/);
  galat(ganti(0, { nilai_ambang: 151 }), /melebihi nilai maksimal 150/);
  galat(ganti(2, { nilai_ambang: -1 }), /ambang 0 sampai/);
  galat(skd({ mode_waktu: 'bebas' }), /Cara timer/);
  galat(ganti(0, { durasi_menit: 200 }), /Total durasi timer gabungan/);
  assert.equal(parsePaket(ganti(2, { nilai_ambang: '' })).bagian[2].nilai_ambang, null);
});

test('samaStruktur: ganti cara penilaian = struktur berubah', () => {
  const lama = parsePaket(skd()).bagian;
  const baru = parsePaket(skd({ bagian: skd().bagian.map((b, i) => (i === 2 ? { ...b, penilaian: 'poin' } : b)) })).bagian;
  assert.equal(samaStruktur(lama, lama), true);
  assert.equal(samaStruktur(lama, baru), false);
});

test('skorOpsiValid: 1-5 sekali tiap opsi, kode sama dengan opsi', () => {
  const opsi = ['A', 'B', 'C', 'D', 'E'].map((kode) => ({ kode, teks: kode }));
  assert.equal(skorOpsiValid({ A: 3, B: 5, C: 1, D: 4, E: 2 }, opsi), true);
  assert.equal(skorOpsiValid({ A: 3, B: 5, C: 1, D: 4, E: 4 }, opsi), false); // 4 dua kali
  assert.equal(skorOpsiValid({ A: 3, B: 5, C: 1, D: 4 }, opsi), false); // E tak berskor
  assert.equal(skorOpsiValid({ A: 3, B: 5, C: 1, D: 4, F: 2 }, opsi), false);
  assert.equal(skorOpsiValid({ A: 3, B: 6, C: 1, D: 4, E: 2 }, opsi), false);
  assert.equal(skorOpsiValid({ A: '3', B: 5, C: 1, D: 4, E: 2 }, opsi), false);
  assert.equal(skorOpsiValid(null, opsi), false);
  assert.equal(skorOpsiValid([1, 2], opsi), false);
});

test('nilaiButir: poin 5/0, skor per opsi, kosong 0', () => {
  const n = (o) => nilaiButir({ cocok: isAnswerCorrect, ...o });
  assert.deepEqual(n({ penilaian: 'poin', kunci: 'B', jawaban: 'B' }), { isCorrect: true, skor: 5 });
  assert.deepEqual(n({ penilaian: 'poin', kunci: 'B', jawaban: 'C' }), { isCorrect: false, skor: 0 });
  assert.deepEqual(n({ penilaian: 'poin', kunci: 'B', jawaban: null }), { isCorrect: false, skor: 0 });
  const skorOpsi = { A: 3, B: 5, C: 1, D: 4, E: 2 };
  assert.deepEqual(n({ penilaian: 'skor_opsi', kunci: 'B', skorOpsi, jawaban: 'D' }), { isCorrect: false, skor: 4 });
  assert.deepEqual(n({ penilaian: 'skor_opsi', kunci: 'B', skorOpsi, jawaban: 'B' }), { isCorrect: true, skor: 5 });
  assert.deepEqual(n({ penilaian: 'skor_opsi', kunci: 'B', skorOpsi, jawaban: null }), { isCorrect: false, skor: 0 });
  assert.deepEqual(n({ penilaian: 'benar', kunci: 'B', jawaban: 'B' }), { isCorrect: true, skor: null });
});

test('ringkasNilai SKD: skor, maksimal, ambang, lulus hanya bila semua ambang terpenuhi', () => {
  const info = new Map([
    [1, { penilaian: 'poin', nilai_ambang: 10 }],
    [2, { penilaian: 'skor_opsi', nilai_ambang: 8 }],
  ]);
  const butir = [
    { bagian: 1, jawaban: 'A', isCorrect: true, skor: 5 },
    { bagian: 1, jawaban: 'A', isCorrect: true, skor: 5 },
    { bagian: 1, jawaban: null, isCorrect: false, skor: 0 },
    { bagian: 2, jawaban: 'C', isCorrect: false, skor: 4 },
    { bagian: 2, jawaban: 'D', isCorrect: false, skor: 3 },
  ];
  const r = ringkasNilai(butir, info);
  assert.deepEqual(r.bagian.map((b) => [b.skor, b.skor_maks, b.lulus]), [[10, 15, true], [7, 10, false]]);
  assert.equal(r.total.skor, 17);
  assert.equal(r.total.skor_maks, 25);
  assert.equal(r.total.lulus, false);
  butir[4].skor = 4;
  assert.equal(ringkasNilai(butir, info).total.lulus, true);
});

test('ringkasNilai tanpa info penilaian tetap sama seperti dulu', () => {
  const r = ringkasNilai([{ bagian: 1, jawaban: 'A', isCorrect: true }], new Map([[1, { penilaian: 'benar' }]]));
  assert.equal(r.total.skor, undefined);
  assert.equal(r.bagian[0].penilaian, 'benar');
});
