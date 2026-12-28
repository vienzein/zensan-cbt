'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  bDariLevel, parameterSoal, eap, nilaiSkala, nilaiSubtes, nilaiPaketIrt,
} = require('../src/services/irt');
const { parsePaket, ringkasNilai, samaStruktur } = require('../src/services/tryoutPaketLogic');

// 20 soal seperti satu subtes paket SNBT 1: 2 L1, 12 L2, 6 L3
const LEVEL20 = [1, 1, ...Array(12).fill(2), ...Array(6).fill(3)];
const butir = (pola, level = LEVEL20) => level.map((l, i) => ({ level_soal: l, isCorrect: pola(i, l) }));

test('bDariLevel: L1 -1,5; L2 -0,5; L3 +0,5; L4 +1,5; lainnya 0', () => {
  assert.deepEqual([1, 2, 3, 4].map(bDariLevel), [-1.5, -0.5, 0.5, 1.5]);
  assert.equal(bDariLevel(null), 0);
  assert.equal(bDariLevel(9), 0);
});

test('parameterSoal: hasil kalibrasi dipakai bila ada, bila kosong jatuh ke level dan a = 1', () => {
  assert.deepEqual(parameterSoal({ level_soal: 3 }), { a: 1, b: 0.5 });
  assert.deepEqual(parameterSoal({ level_soal: 3, irt_a: '1.400', irt_b: '-0.250' }), { a: 1.4, b: -0.25 });
  assert.deepEqual(parameterSoal({ level_soal: 2, irt_a: '0', irt_b: null }), { a: 1, b: -0.5 });
});

test('nilaiSkala: 500 + 100 theta, dibatasi 200 sampai 900', () => {
  assert.equal(nilaiSkala(0), 500);
  assert.equal(nilaiSkala(1.234), 623);
  assert.equal(nilaiSkala(-9), 200);
  assert.equal(nilaiSkala(9), 900);
});

test('eap: tanpa jawaban = prior (theta 0, galat baku 1)', () => {
  const r = eap([]);
  assert.ok(Math.abs(r.theta) < 1e-6);
  assert.ok(Math.abs(r.se - 1) < 0.01);
});

test('nilaiSubtes: benar semua tetap berhingga dan di atas 500, salah semua di bawah 500', () => {
  const semua = nilaiSubtes(butir(() => true));
  const nol = nilaiSubtes(butir(() => false));
  assert.equal(semua.benar, 20);
  assert.equal(nol.benar, 0);
  assert.ok(Number.isFinite(semua.theta) && semua.theta > 1.5, `theta benar semua ${semua.theta}`);
  assert.ok(nol.theta < -1.5, `theta salah semua ${nol.theta}`);
  assert.ok(semua.nilai > 650 && semua.nilai <= 900, `nilai ${semua.nilai}`);
  assert.ok(nol.nilai < 350 && nol.nilai >= 200, `nilai ${nol.nilai}`);
  assert.ok(semua.se > 0 && semua.se < 1);
});

test('nilaiSubtes: model Rasch (a = 1 semua) — jumlah benar sama di subtes yang sama = nilai sama', () => {
  // Ini sifat Rasch: jumlah benar sudah memuat semua informasi. Pola jawaban baru berpengaruh setelah kalibrasi
  // memberi daya beda (a) yang berbeda-beda.
  const mudah = nilaiSubtes(butir((i) => i < 10));
  const sulit = nilaiSubtes(butir((i) => i >= 10));
  assert.equal(mudah.benar, 10);
  assert.equal(sulit.benar, 10);
  assert.equal(sulit.nilai, mudah.nilai);
});

test('nilaiSubtes: setelah kalibrasi (a berbeda), soal mana yang benar ikut berpengaruh', () => {
  const lv = [2, 2, 2, 2];
  const ka = (i) => (i < 2 ? '0.5' : '2.0');
  const benarDayaBedaTinggi = nilaiSubtes(lv.map((l, i) => ({ level_soal: l, irt_a: ka(i), isCorrect: i >= 2 })));
  const benarDayaBedaRendah = nilaiSubtes(lv.map((l, i) => ({ level_soal: l, irt_a: ka(i), isCorrect: i < 2 })));
  assert.ok(benarDayaBedaTinggi.nilai > benarDayaBedaRendah.nilai);
});

test('nilaiSubtes: jumlah benar sama di subtes yang lebih sulit = nilai lebih tinggi', () => {
  const ringan = nilaiSubtes(butir((i) => i < 10, Array(20).fill(1)));
  const berat = nilaiSubtes(butir((i) => i < 10, Array(20).fill(3)));
  assert.ok(berat.nilai > ringan.nilai, `${berat.nilai} > ${ringan.nilai}`);
});

test('nilaiSubtes: nilai naik bila jumlah benar naik (pola mudah dulu)', () => {
  let sebelum = -Infinity;
  for (let k = 0; k <= 20; k += 1) {
    const n = nilaiSubtes(butir((i) => i < k)).nilai;
    assert.ok(n >= sebelum, `k=${k}: ${n} >= ${sebelum}`);
    sebelum = n;
  }
});

test('nilaiPaketIrt: nilai akhir = rata-rata nilai bagian', () => {
  const b = [
    ...butir(() => true).map((x) => ({ ...x, bagian: 1 })),
    ...butir(() => false).map((x) => ({ ...x, bagian: 2 })),
    ...butir((i) => i % 2 === 0).map((x) => ({ ...x, bagian: 3 })),
  ];
  const r = nilaiPaketIrt(b);
  const nilai = [1, 2, 3].map((k) => r.bagian.get(k).nilai);
  assert.equal(r.nilai_akhir, Math.round((nilai.reduce((n, v) => n + v, 0) / 3) * 100) / 100);
  assert.equal(nilaiPaketIrt([]).nilai_akhir, null);
});

test('ringkasNilai: bagian irt mendapat theta, se, nilai; total mendapat nilai_akhir; tanpa skor poin', () => {
  const b = [
    ...butir(() => true).map((x) => ({ ...x, bagian: 1, jawaban: 'A' })),
    ...butir((i) => i < 5).map((x, i) => ({ ...x, bagian: 2, jawaban: i < 15 ? 'A' : null })),
  ];
  const info = new Map([[1, { penilaian: 'irt', nilai_ambang: null }], [2, { penilaian: 'irt', nilai_ambang: null }]]);
  const r = ringkasNilai(b, info);
  assert.equal(r.bagian[0].penilaian, 'irt');
  assert.equal(r.bagian[0].benar, 20);
  assert.ok(r.bagian[0].nilai > r.bagian[1].nilai);
  assert.equal(r.bagian[1].kosong, 5);
  assert.equal(r.total.nilai_akhir, (r.bagian[0].nilai + r.bagian[1].nilai) / 2);
  assert.equal(r.total.skor, undefined);
  assert.equal(r.total.lulus, undefined);
});

test('ringkasNilai: paket tanpa irt tidak berubah (tanpa nilai_akhir)', () => {
  const b = butir(() => true).map((x) => ({ ...x, bagian: 1, jawaban: 'A' }));
  const r = ringkasNilai(b, new Map([[1, { penilaian: 'benar', nilai_ambang: null }]]));
  assert.equal(r.total.nilai_akhir, undefined);
  assert.equal(r.bagian[0].nilai, undefined);
});

test('parsePaket: penilaian irt diterima, tanpa nilai ambang', () => {
  const body = {
    nama: 'TO', curriculum_group_id: 1,
    bagian: [{ subject_id: 1, jumlah_soal: 20, durasi_menit: 30, penilaian: 'irt' }],
  };
  assert.equal(parsePaket(body).bagian[0].penilaian, 'irt');
  assert.throws(
    () => parsePaket({ ...body, bagian: [{ ...body.bagian[0], nilai_ambang: 10 }] }),
    (e) => e.status === 422 && /nilai ambang hanya/.test(e.message),
  );
});

test('samaStruktur: benar <-> irt tidak perlu menyusun ulang soal', () => {
  const lama = [{ urutan: 1, subject_id: 5, jumlah_soal: 20, penilaian: 'benar' }];
  assert.equal(samaStruktur(lama, [{ ...lama[0], penilaian: 'irt' }]), true);
  assert.equal(samaStruktur(lama, [{ ...lama[0], penilaian: 'skor_opsi' }]), false);
});

test('kalibrasi: data simulasi — kesulitan soal kembali mendekati nilai sebenarnya, soal kurang data tetap', () => {
  const { kalibrasi } = require('../src/services/kalibrasiIrt');
  // generator acak tetap supaya hasil uji stabil
  let seed = 42;
  const acak = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const normal = () => Math.sqrt(-2 * Math.log(acak() + 1e-12)) * Math.cos(2 * Math.PI * acak());
  const sebenarnya = [-1.2, -0.3, 0.4, 1.1, 0.0];
  const soal = new Map(sebenarnya.map((_, i) => [String(i), { level_soal: 2 }]));
  soal.set('jarang', { level_soal: 3 });
  const respons = [];
  for (let p = 0; p < 600; p += 1) {
    const t = normal();
    sebenarnya.forEach((b, i) => respons.push({ peserta: `s${p}`, soal: String(i), benar: acak() < 1 / (1 + Math.exp(-(t - b))) }));
    if (p < 50) respons.push({ peserta: `s${p}`, soal: 'jarang', benar: acak() < 0.5 });
  }
  const r = kalibrasi(respons, soal, { minimal: 200, model: 'rasch' });
  const per = new Map(r.soal.map((s) => [s.id, s]));
  sebenarnya.forEach((b, i) => {
    const s = per.get(String(i));
    assert.equal(s.diestimasi, true);
    assert.ok(Math.abs(s.b - b) < 0.35, `soal ${i}: ${s.b} vs ${b}`);
  });
  assert.equal(per.get('jarang').diestimasi, false);
  assert.equal(per.get('jarang').b, 0.5);
  // urutan kesulitan terjaga
  const urut = sebenarnya.map((_, i) => per.get(String(i)).b);
  assert.ok(urut[0] < urut[1] && urut[1] < urut[2] && urut[2] < urut[3]);
});

test('kalibrasi 2PL: daya beda tinggi dan rendah terbedakan', () => {
  const { kalibrasi } = require('../src/services/kalibrasiIrt');
  let seed = 7;
  const acak = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const normal = () => Math.sqrt(-2 * Math.log(acak() + 1e-12)) * Math.cos(2 * Math.PI * acak());
  const tb = [[0.6, -1], [1.8, -0.2], [1, 0.5], [2.2, 1], [0.8, 0], [1.2, -0.6], [1, 1.4], [1.5, 0.2]];
  const soal = new Map(tb.map((_, i) => [String(i), { level_soal: 2 }]));
  const respons = [];
  for (let p = 0; p < 800; p += 1) {
    const t = normal();
    tb.forEach(([a, b], i) => respons.push({ peserta: `s${p}`, soal: String(i), benar: acak() < 1 / (1 + Math.exp(-a * (t - b))) }));
  }
  const r = kalibrasi(respons, soal, { minimal: 200 });
  const a = r.soal.map((s) => s.a);
  assert.ok(a[3] > 1.5 && a[0] < 0.9, `a: ${a.join(', ')}`);
  r.soal.forEach((s, i) => assert.ok(Math.abs(s.b - tb[i][1]) < 0.4, `soal ${i}: b ${s.b} vs ${tb[i][1]}`));
});
