'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { MIN_PENJAWAB, ringkasStatistik, muatStatistik } = require('../src/services/statistikSoal');

test('ringkasStatistik: kurang dari batas penjawab = null (tidak ditampilkan)', () => {
  assert.equal(ringkasStatistik({ benar: 5, total: 9, penjawab: MIN_PENJAWAB - 1 }), null);
  assert.equal(ringkasStatistik({ benar: 0, total: 0, penjawab: 0 }), null);
  assert.equal(ringkasStatistik({}), null);
});

test('ringkasStatistik: persen dibulatkan, benar + salah = 100', () => {
  const s = ringkasStatistik({ benar: 2, total: 3, penjawab: 12 });
  assert.equal(s.persen_benar, 67);
  assert.equal(s.persen_salah, 33);
  assert.equal(s.jumlah_penjawab, 12);
});

test('ringkasStatistik: tingkat mudah / sedang / sulit menurut batas', () => {
  const t = (b) => ringkasStatistik({ benar: b, total: 100, penjawab: 50 }).tingkat;
  assert.equal(t(70), 'mudah');
  assert.equal(t(69), 'sedang');
  assert.equal(t(40), 'sedang');
  assert.equal(t(39), 'sulit');
  assert.equal(t(0), 'sulit');
});

test('muatStatistik: tanpa soal tidak menyentuh database', async () => {
  let n = 0;
  const client = { query: async () => { n += 1; return { rows: [] }; } };
  const peta = await muatStatistik(client, []);
  assert.equal(peta.size, 0);
  assert.equal(n, 0);
});

test('muatStatistik: hanya soal dengan penjawab cukup yang masuk peta; kunci peta berupa angka', async () => {
  const client = {
    query: async (sql, p) => {
      assert.match(sql, /student_answer_history/);
      assert.match(sql, /jawaban_siswa IS NOT NULL/);
      assert.deepEqual(p, [[1, 2]]);
      return { rows: [
        { question_id: '1', total: 40, benar: 30, penjawab: 25 },
        { question_id: '2', total: 4, benar: 4, penjawab: 3 },
      ] };
    },
  };
  const peta = await muatStatistik(client, [1, 2]);
  assert.equal(peta.size, 1);
  assert.equal(peta.get(1).persen_benar, 75);
  assert.equal(peta.get(1).tingkat, 'mudah');
  assert.equal(peta.has(2), false);
});
