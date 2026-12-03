'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { waktuSoal } = require('../src/config/waktu');

test('tabel waktu sesuai kesepakatan: L3/L4 = waktu asli SNBT, L2 sekitar 80%, L1 sekitar 60%', () => {
  const tabel = {
    PU: [35, 50, 60, 60],
    KL: [35, 50, 60, 60],
    NUM: [55, 70, 90, 90],
    LBI: [55, 70, 90, 90],
    LBE: [55, 70, 90, 90],
  };
  for (const [kode, [l1, l2, l3, l4]] of Object.entries(tabel)) {
    assert.deepEqual([1, 2, 3, 4].map((l) => waktuSoal(kode, l)), [l1, l2, l3, l4], kode);
  }
});

test('kode subtes tidak peka huruf besar/kecil; subtes asing memakai waktu bawaan', () => {
  assert.equal(waktuSoal('num', 3), 90);
  assert.equal(waktuSoal('TWK', 3), 60);
  assert.equal(waktuSoal('TWK', 1), 35);
});

test('CPNS: waktu per topik TIU (verbal, numerik, figural) dan TKP; topik tak dikenal memakai rumus subtes', () => {
  assert.deepEqual([1, 2, 3, 4].map((l) => waktuSoal('TIU', l, 'Silogisme')), [50, 65, 65, 65]);
  assert.deepEqual([1, 2].map((l) => waktuSoal('TIU', l, 'Deret Angka')), [70, 90]);
  assert.deepEqual([1, 2].map((l) => waktuSoal('tiu', l, 'Penalaran Matriks')), [60, 80]);
  assert.deepEqual([1, 2].map((l) => waktuSoal('TKP', l, 'Profesionalisme')), [45, 55]);
  assert.deepEqual([1, 2].map((l) => waktuSoal('TWK', l, 'Integritas')), [35, 50]);
  assert.equal(waktuSoal('TIU', 1, 'Topik Lain'), 35);
  assert.equal(waktuSoal('TIU', 1), 35);
});

test('level tidak dikenal ditolak', () => {
  assert.throws(() => waktuSoal('NUM', 5));
  assert.throws(() => waktuSoal('NUM', 0));
});
