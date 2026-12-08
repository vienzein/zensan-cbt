'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePaket, sinkronBagian, sisaDetik, ringkasNilai, bolehMengerjakan } = require('../src/services/tryoutPaketLogic');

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
  assert.deepEqual(p.bagian[0], { urutan: 1, subject_id: 1, jumlah_soal: 20, durasi_menit: 30 });
  assert.equal(p.bagian[1].urutan, 2);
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
  galat(ok({ bagian: [{ subject_id: 1, jumlah_soal: 5, durasi_menit: 5 }, { subject_id: 1, jumlah_soal: 5, durasi_menit: 5 }] }), /sama sudah dipakai/);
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
