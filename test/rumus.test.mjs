import test from 'node:test';
import assert from 'node:assert/strict';
import { pecahRumus, adaRumus } from '../web/src/lib/rumus.js';

test('teks tanpa tanda dolar tetap satu bagian teks', () => {
  assert.deepEqual(pecahRumus('Hitung nilai x.'), [{ jenis: 'teks', isi: 'Hitung nilai x.' }]);
});

test('rumus sebaris dipisah dari teks di sekitarnya', () => {
  const b = pecahRumus('Nilai $x^2 + 1$ adalah');
  assert.deepEqual(b, [
    { jenis: 'teks', isi: 'Nilai ' },
    { jenis: 'rumus', isi: 'x^2 + 1', blok: false },
    { jenis: 'teks', isi: ' adalah' },
  ]);
});

test('rumus blok memakai dua tanda dolar', () => {
  const b = pecahRumus('Diketahui:\n$$\\frac{a}{b} = 2$$\nMaka a = ?');
  assert.equal(b.length, 3);
  assert.deepEqual(b[1], { jenis: 'rumus', isi: '\\frac{a}{b} = 2', blok: true });
});

test('tanda dolar mata uang tidak dianggap rumus', () => {
  const t = 'Harga $5 dan $10 per buah';
  assert.deepEqual(pecahRumus(t), [{ jenis: 'teks', isi: t }]);
  assert.equal(adaRumus(t), false);
});

test('\\$ menjadi tanda dolar biasa', () => {
  const b = pecahRumus('Biaya \\$5 dan rumus $x$');
  assert.equal(b[0].isi, 'Biaya $5 dan rumus ');
  assert.deepEqual(b[1], { jenis: 'rumus', isi: 'x', blok: false });
});

test('rumus yang tidak ditutup dibiarkan sebagai teks', () => {
  assert.deepEqual(pecahRumus('a $b tanpa penutup'), [{ jenis: 'teks', isi: 'a $b tanpa penutup' }]);
});

test('rumus sebaris tidak melewati baris baru', () => {
  const t = 'baris satu $x\nbaris dua y$';
  assert.equal(adaRumus(t), false);
});

test('beberapa rumus dalam satu kalimat', () => {
  const b = pecahRumus('Jika $a=1$ dan $b=2$, maka $a+b$.');
  assert.equal(b.filter((x) => x.jenis === 'rumus').length, 3);
});

test('spasi setelah $ pembuka atau sebelum $ penutup bukan rumus', () => {
  assert.equal(adaRumus('uang $ 5 dan $ 6'), false);
});

test('null dan undefined aman', () => {
  assert.deepEqual(pecahRumus(null), []);
  assert.deepEqual(pecahRumus(undefined), []);
});
