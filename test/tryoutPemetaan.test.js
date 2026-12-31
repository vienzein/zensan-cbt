'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  hitungPemetaanTo, tempatkan, deltaGeser, dariPosisi, posisiDariNilai, ringkasPemetaan,
} = require('../src/services/tryoutPemetaan');

let u = 0;
const soal = (o) => {
  u += 1;
  return {
    urutan: u, questionId: `Q${u}`, bagian: 1, levelSoal: 2, poinReward: 10, jawaban: 'A', isCorrect: true,
    subtopicIds: ['S1'], ...o,
  };
};
const state = (o = {}) => ({ current_level: 2, rank_rating: 50, strike_count: 0, kosong: false, ...o });
const jalankan = ({ butir, subs = { S1: state() }, nilai = 500, topik = {}, counts }) => hitungPemetaanTo({
  butir,
  nilaiBagian: new Map([[1, nilai]]),
  subtopicState: new Map(Object.entries(subs)),
  topikSubtopik: new Map(Object.keys(subs).map((k) => [k, 'T1'])),
  topicState: new Map([['T1', { is_elite: false, elite_rr: 0, strike_count: 0, level3_unlocked: true, ...topik }]]),
  topicCounts: new Map([['T1', counts || { total: 10, at2plus: 5, at3: 0 }]]),
});
const sub = (r, id = 'S1') => r.subtopicUpdates.find((x) => x.subtopicId === id);

test('posisi: nilai subtes 500 = L2 RR 50, 350 = L1 RR 0, 650+ = L3 RR 100', () => {
  assert.deepEqual(dariPosisi(posisiDariNilai(500)), { level: 2, rr: 50 });
  assert.deepEqual(dariPosisi(posisiDariNilai(350)), { level: 1, rr: 0 });
  assert.deepEqual(dariPosisi(posisiDariNilai(200)), { level: 1, rr: 0 });
  assert.deepEqual(dariPosisi(posisiDariNilai(700)), { level: 3, rr: 100 });
});

test('bobot penempatan n/(n+1): 1 -> 50%, 2 -> 67%, 3 -> 75%, 4 -> 80%', () => {
  const j = (n) => Array.from({ length: n }, () => ({ levelSoal: 1, isCorrect: true, nilaiSubtes: 500 }));
  assert.equal(tempatkan(j(1)).bobot, 1 / 2);
  assert.equal(tempatkan(j(2)).bobot, 2 / 3);
  assert.equal(tempatkan(j(3)).bobot, 3 / 4);
  assert.equal(tempatkan(j(4)).bobot, 4 / 5);
});

test('penempatan: 1 soal L3 benar, subtes 500 -> separuh L3 RR 50, separuh L2 RR 50 = L3 RR 0', () => {
  const r = jalankan({ butir: [soal({ levelSoal: 3 })], subs: { S1: state({ current_level: 1, rank_rating: 0, kosong: true }) } });
  assert.deepEqual({ ...sub(r) }, { subtopicId: 'S1', current_level: 3, rank_rating: 0, strike_count: 0 });
  assert.equal(r.logs[0].jenis, 'penempatan');
});

test('penempatan: 3 soal, benar tertinggi L2, subtes 600 -> 75% x 150 + 25% x 250 = L2 RR 75', () => {
  const r = jalankan({
    nilai: 600,
    butir: [soal({ levelSoal: 1 }), soal({ levelSoal: 2 }), soal({ levelSoal: 3, isCorrect: false, jawaban: 'B' })],
    subs: { S1: state({ current_level: 1, rank_rating: 0, kosong: true }) },
  });
  assert.equal(sub(r).current_level, 2);
  assert.equal(sub(r).rank_rating, 75);
});

test('penempatan: tidak ada yang benar -> posisi jawaban L1 RR 0, ditambah subtes', () => {
  const r = jalankan({
    nilai: 450,
    butir: [soal({ isCorrect: false, jawaban: 'B' })],
    subs: { S1: state({ current_level: 1, rank_rating: 0, kosong: true }) },
  });
  // 50% x 0 + 50% x 100 = 50 -> L1 RR 50
  assert.equal(sub(r).current_level, 1);
  assert.equal(sub(r).rank_rating, 50);
});

test('soal kosong tidak menggeser apa pun dan tidak dihitung sebagai soal penempatan', () => {
  const r = jalankan({
    butir: [soal({ jawaban: null, isCorrect: false })],
    subs: { S1: state({ kosong: true }), S2: state() },
  });
  assert.equal(r.subtopicUpdates.length, 0);
  assert.equal(r.logs.length, 0);
});

test('subtopik yang tidak ada di TO tidak berubah', () => {
  const r = jalankan({ butir: [soal({})], subs: { S1: state(), S2: state() } });
  assert.deepEqual(r.subtopicUpdates.map((x) => x.subtopicId), ['S1']);
});

test('geser: jarak level x2 drill (atas +30/-2, sama +20/-4, bawah +10/-8)', () => {
  const d = (levelSoal, isCorrect) => deltaGeser({ isCorrect, levelSoal, poinReward: 10, levelSiswa: 2 });
  assert.equal(d(3, true), 30);
  assert.equal(d(3, false), -2);
  assert.equal(d(2, true), 20);
  assert.equal(d(2, false), -4);
  assert.equal(d(1, true), 10);
  assert.equal(d(1, false), -8);
});

test('geser: soal multi-subtopik benar penuh ke tiap subtopik, salah dibagi rata', () => {
  const benar = jalankan({ butir: [soal({ subtopicIds: ['S1', 'S2'] })], subs: { S1: state(), S2: state() } });
  assert.equal(sub(benar, 'S1').rank_rating, 70);
  assert.equal(sub(benar, 'S2').rank_rating, 70);
  const salah = jalankan({
    butir: [soal({ subtopicIds: ['S1', 'S2'], isCorrect: false, jawaban: 'B' })], subs: { S1: state(), S2: state() },
  });
  assert.equal(sub(salah, 'S1').rank_rating, 48); // -4 dibagi 2
  assert.equal(sub(salah, 'S2').rank_rating, 48);
});

test('soal multi-subtopik: satu subtopik ditempatkan, satu digeser', () => {
  const r = jalankan({
    butir: [soal({ levelSoal: 2, subtopicIds: ['S1', 'S2'] })],
    subs: { S1: state({ current_level: 1, rank_rating: 0, kosong: true }), S2: state() },
  });
  assert.equal(r.logs.find((l) => l.subtopicId === 'S1').jenis, 'penempatan');
  assert.deepEqual([sub(r, 'S1').current_level, sub(r, 'S1').rank_rating], [2, 50]);
  assert.equal(sub(r, 'S2').rank_rating, 70);
});

test('geser: RR mencapai 100 naik level, RR awal 20 (sama dengan drill)', () => {
  const r = jalankan({ butir: [soal({ levelSoal: 3 })], subs: { S1: state({ rank_rating: 80 }) } });
  assert.equal(sub(r).current_level, 3);
  assert.equal(sub(r).rank_rating, 20);
});

test('geser: L2 ke L3 tertahan di 100 selama Level 3 topik belum terbuka', () => {
  const r = jalankan({
    butir: [soal({ levelSoal: 3 })], subs: { S1: state({ rank_rating: 80 }) },
    topik: { level3_unlocked: false }, counts: { total: 10, at2plus: 1, at3: 0 },
  });
  assert.equal(sub(r).current_level, 2);
  assert.equal(sub(r).rank_rating, 100);
});

test('geser: salah saat RR 0 -> Strike 1, lalu Strike 2 turun level ke RR 70', () => {
  const r = jalankan({
    butir: [soal({ isCorrect: false, jawaban: 'B' }), soal({ isCorrect: false, jawaban: 'B' })],
    subs: { S1: state({ rank_rating: 0 }) },
  });
  assert.equal(sub(r).current_level, 1);
  assert.equal(sub(r).rank_rating, 70);
  assert.equal(sub(r).strike_count, 0);
});

test('geser berurutan memakai level terbaru siswa', () => {
  // L2 RR 90: L3 benar +30 -> naik ke L3 RR 20; berikutnya soal L2 = di bawah -> benar +10
  const r = jalankan({ butir: [soal({ levelSoal: 3 }), soal({ levelSoal: 2 })], subs: { S1: state({ rank_rating: 90 }) } });
  assert.equal(sub(r).current_level, 3);
  assert.equal(sub(r).rank_rating, 30);
});

test('penempatan membuka Level 3 topik bila >= 50% subtopik di Level 2+', () => {
  const r = jalankan({
    butir: [soal({ levelSoal: 2 })], subs: { S1: state({ current_level: 1, rank_rating: 0, kosong: true }) },
    topik: { level3_unlocked: false }, counts: { total: 4, at2plus: 1, at3: 0 },
  });
  assert.equal(r.topicUpdates[0].level3_unlocked, true);
  assert.equal(r.topicUpdates[0].is_elite, false);
});

test('ringkasPemetaan: satu baris per subtopik dari sebelum ke sesudah', () => {
  const r = jalankan({ butir: [soal({}), soal({ isCorrect: false, jawaban: 'B' })], subs: { S1: state() } });
  const s = ringkasPemetaan(r.logs);
  assert.equal(s.length, 1);
  assert.deepEqual([s[0].level_sebelum, s[0].rr_sebelum, s[0].level_sesudah, s[0].rr_sesudah, s[0].jumlah_soal],
    [2, 50, 2, 66, 2]);
});
