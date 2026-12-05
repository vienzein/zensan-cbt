'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { VERSI_SYARAT, perluSetuju } = require('../src/config/syarat');
const { setujuiSyarat } = require('../src/services/syaratService');

test('perluSetuju: belum pernah atau versi lama = perlu; versi berlaku = tidak', () => {
  assert.equal(perluSetuju(null), true);
  assert.equal(perluSetuju(undefined), true);
  assert.equal(perluSetuju('2020-01-01'), true);
  assert.equal(perluSetuju(VERSI_SYARAT), false);
});

test('setujuiSyarat: versi berlaku dicatat ke baris siswa', async () => {
  const panggilan = [];
  const pool = { query: async (sql, p) => { panggilan.push({ sql, p }); return { rowCount: 1 }; } };
  const r = await setujuiSyarat(pool, 'abc', VERSI_SYARAT);
  assert.deepEqual(r, { syarat_versi: VERSI_SYARAT, perlu_setuju: false });
  assert.equal(panggilan.length, 1);
  assert.deepEqual(panggilan[0].p, ['abc', VERSI_SYARAT]);
  assert.match(panggilan[0].sql, /UPDATE students/);
});

test('setujuiSyarat: versi usang atau kosong ditolak tanpa menyentuh database', async () => {
  let dipanggil = 0;
  const pool = { query: async () => { dipanggil += 1; return { rowCount: 1 }; } };
  for (const v of ['1999-01-01', '', null, undefined, 123]) {
    await assert.rejects(() => setujuiSyarat(pool, 'abc', v), (e) => e.code === 'VERSI_SYARAT_USANG' && e.status === 400);
  }
  assert.equal(dipanggil, 0);
});

test('setujuiSyarat: siswa tidak ada = 404', async () => {
  const pool = { query: async () => ({ rowCount: 0 }) };
  await assert.rejects(() => setujuiSyarat(pool, 'abc', VERSI_SYARAT), (e) => e.status === 404);
});

test('versi di web (web/src/lib/hukum.js) sama dengan versi server', () => {
  const sumber = fs.readFileSync(path.join(__dirname, '../web/src/lib/hukum.js'), 'utf8');
  const m = /VERSI_SYARAT\s*=\s*'([^']+)'/.exec(sumber);
  assert.ok(m, 'VERSI_SYARAT tidak ditemukan di hukum.js');
  assert.equal(m[1], VERSI_SYARAT);
});
