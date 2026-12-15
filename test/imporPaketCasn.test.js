'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCsv } = require('../src/services/imporSoal');
const { validasiCasn, cocokkanTopik, rencanaPaket, normalKolom } = require('../src/services/imporPaketCasn');

const KEPALA = 'ID;Subtes;Subkomponen;Topik;Tingkat Kesulitan;Soal;Opsi A;Opsi B;Opsi C;Opsi D;Opsi E;Kunci (TWK/TIU);'
  + 'Skor A (TKP);Skor B (TKP);Skor C (TKP);Skor D (TKP);Skor E (TKP);Cek Skor TKP;Pembahasan;Sumber/Referensi;Paket';
const baris = (o = {}) => {
  const d = {
    id: 'TWK-001', subtes: 'TWK', sub: 'Bahasa Indonesia', topik: 'Ide pokok', tk: 'Mudah', soal: 'Soal?',
    a: 'a', b: 'b', c: 'c', d: 'd', e: 'e', kunci: 'B', skor: ['', '', '', '', ''], bahas: 'Karena.', paket: 'TO-1', ...o,
  };
  return [d.id, d.subtes, d.sub, d.topik, d.tk, d.soal, d.a, d.b, d.c, d.d, d.e, d.kunci, ...d.skor, '', d.bahas, 'sumber', d.paket].join(';');
};
const baca = (...r) => validasiCasn(parseCsv([KEPALA, ...r].join('\n')));

test('normalKolom: keterangan dalam kurung dan huruf besar diabaikan', () => {
  assert.equal(normalKolom('Kunci (TWK/TIU)'), 'kunci');
  assert.equal(normalKolom('Skor  A (TKP)'), 'skor a');
  assert.equal(normalKolom('Tingkat Kesulitan'), 'tingkat kesulitan');
});

test('validasiCasn: TWK dan TKP sah; kunci TKP = opsi berskor 5', () => {
  const r = baca(baris(), baris({ id: 'TKP-001', subtes: 'TKP', sub: 'Pelayanan publik', kunci: '', skor: ['2', '5', '3', '4', '1'], tk: 'Sulit' }));
  assert.deepEqual(r.galat, []);
  assert.equal(r.soal[0].kunci, 'B');
  assert.equal(r.soal[0].skorOpsi, null);
  assert.equal(r.soal[0].paket, 'TO-1');
  assert.deepEqual(r.soal[1].skorOpsi, { A: 2, B: 5, C: 3, D: 4, E: 1 });
  assert.equal(r.soal[1].kunci, 'B');
  assert.equal(r.soal[1].level, 3);
  assert.equal(r.soal[1].opsi.length, 5);
});

test('validasiCasn: kesalahan umum dilaporkan per baris', () => {
  const r = baca(
    baris({ id: 'TWK-002', kunci: 'F' }),
    baris({ id: 'TWK-002', soal: 'lain' }),
    baris({ id: 'TKP-002', subtes: 'TKP', kunci: '', skor: ['1', '2', '3', '4', '4'] }),
    baris({ id: 'TKP-003', subtes: 'TKP', kunci: 'A', skor: ['2', '5', '3', '4', '1'] }),
    baris({ id: 'TIU-001', subtes: 'TIU', skor: ['1', '', '', '', ''] }),
    baris({ id: 'TWK-009', e: '' }),
    baris({ id: 'TWK-010', tk: 'Sangat sulit' }),
    baris({ id: 'X-1', subtes: 'SKB' }),
  );
  const pesan = r.galat.map((g) => `${g.id}: ${g.pesan}`);
  assert.ok(pesan.some((p) => /TWK-002: Kunci "F"/.test(p)));
  assert.ok(pesan.some((p) => /ID TWK-002 sudah dipakai/.test(p)));
  assert.ok(pesan.some((p) => /TKP-002: TKP: skor 1, 2, 3, 4, dan 5/.test(p)));
  assert.ok(pesan.some((p) => /TKP-003: .*berbeda dengan opsi berskor 5 \(B\)/.test(p)));
  assert.ok(pesan.some((p) => /TIU-001: TIU: kolom Skor/.test(p)));
  assert.ok(pesan.some((p) => /TWK-009: Opsi E kosong/.test(p)));
  assert.ok(pesan.some((p) => /TWK-010: Tingkat Kesulitan/.test(p)));
  assert.ok(pesan.some((p) => /X-1: Subtes "SKB"/.test(p)));
  assert.equal(r.soal.length, 0);
});

test('validasiCasn: kolom wajib yang hilang dilaporkan', () => {
  const r = validasiCasn(parseCsv('ID;Subtes;Soal\nTWK-1;TWK;x'));
  assert.match(r.galat[0].pesan, /kolom belum ada: subkomponen/);
});

const TOPIK = [
  { id: 1, subtes: 'TIU', nama: 'Berhitung', sub: [{ id: 11, nama: 'Operasi bilangan, pecahan, desimal, dan persen' }, { id: 12, nama: 'Pangkat dan akar' }] },
  { id: 2, subtes: 'TIU', nama: 'Deret Angka', sub: [{ id: 21, nama: 'Deret aritmetika dan bertingkat' }, { id: 22, nama: 'Deret huruf' }] },
  { id: 3, subtes: 'TKP', nama: 'Anti Radikalisme', sub: [{ id: 31, nama: 'Sikap terhadap informasi provokatif dan hoaks' }, { id: 32, nama: 'Bertindak bijak dan menolak kekerasan' }] },
  { id: 4, subtes: 'TWK', nama: 'Bahasa Indonesia', sub: [{ id: 41, nama: 'Ide pokok serta informasi tersurat dan tersirat' }, { id: 42, nama: 'Kalimat efektif' }] },
];
const cocok = (o) => cocokkanTopik({ topikZensan: '', subtopikZensan: '', ...o }, TOPIK);

test('cocokkanTopik: nama sama, spasi beda, lewat subtopik, kata dasar', () => {
  assert.equal(cocok({ subtes: 'TWK', subkomponen: 'Bahasa Indonesia', topik: 'Ide pokok' }).subtopicId, 41);
  assert.equal(cocok({ subtes: 'TKP', subkomponen: 'Antiradikalisme', topik: 'Video provokatif di grup' }).topicId, 3);
  const deret = cocok({ subtes: 'TIU', subkomponen: 'Numerik', topik: 'Deret huruf' });
  assert.deepEqual([deret.topicId, deret.subtopicId, deret.perkiraan], [2, 22, false]);
  const hitung = cocok({ subtes: 'TIU', subkomponen: 'Numerik', topik: 'Operasi hitung' });
  assert.equal(hitung.topicId, 1);
  assert.equal(hitung.perkiraan, true);
});

test('cocokkanTopik: kolom Topik Zensan/Subtopik Zensan dipakai persis, salah ketik ditolak', () => {
  assert.equal(cocok({ subtes: 'TIU', subkomponen: 'x', topik: 'y', topikZensan: 'Berhitung', subtopikZensan: 'Pangkat dan akar' }).subtopicId, 12);
  assert.match(cocok({ subtes: 'TIU', subkomponen: 'x', topik: 'y', topikZensan: 'Aljabar' }).pesan, /tidak ada di TIU/);
  assert.match(cocok({ subtes: 'TIU', subkomponen: 'Figural', topik: 'Rotasi gambar' }).pesan, /Isi kolom Topik Zensan/);
});

const soalN = (subtes, n) => Array.from({ length: n }, (_, i) => ({ id: `${subtes}-${i + 1}`, subtes }));

test('rencanaPaket: format SKD penuh 30/35/45, ambang 65/80/166, 100 menit', () => {
  const r = rencanaPaket([...soalN('TWK', 30), ...soalN('TIU', 35), ...soalN('TKP', 45)]);
  assert.deepEqual(r.bagian.map((b) => [b.subtes, b.jumlah_soal, b.penilaian, b.nilai_ambang]), [
    ['TWK', 30, 'poin', 65], ['TIU', 35, 'poin', 80], ['TKP', 45, 'skor_opsi', 166],
  ]);
  assert.equal(r.bagian.reduce((n, b) => n + b.durasi_menit, 0), 100);
});

test('rencanaPaket: komposisi kurang ditolak kecuali --uji', () => {
  const isi = [...soalN('TWK', 3), ...soalN('TIU', 2), ...soalN('TKP', 5)];
  assert.match(rencanaPaket(isi).pesan, /TWK 3 dari 30, TIU 2 dari 35, TKP 5 dari 45/);
  const r = rencanaPaket(isi, { uji: true });
  assert.ok(r.bagian.every((b) => b.nilai_ambang === null));
  assert.equal(r.bagian.reduce((n, b) => n + b.durasi_menit, 0), 100);
});

test('validasiCasn: tata letak sheet paket (No, Level angka, Topik/Subtopik nama aplikasi, URL gambar)', () => {
  const kepala = 'No,Subtes,Modul,Topik,Subtopik,Level,Soal,Opsi A,Opsi B,Opsi C,Opsi D,Opsi E,Kunci,'
    + 'Skor A,Skor B,Skor C,Skor D,Skor E,Gambar soal,Pembahasan,URL gambar (setelah diunggah)';
  const r = validasiCasn(parseCsv([
    kepala,
    '56,TIU,U5,Serial,Perubahan posisi,4,Gambar berikutnya adalah ...,Gambar A,Gambar B,Gambar C,Gambar D,Gambar E,C,,,,,,F01.png,Karena.,https://contoh.supabase.co/storage/v1/object/public/soal/ab12.png',
    '57,TIU,U5,Serial,Perubahan unsur,2,Soal?,a,b,c,d,e,A,,,,,,F02.png,Karena.,',
  ].join('\n')));
  assert.equal(r.soal.length, 1);
  const s = r.soal[0];
  assert.deepEqual([s.id, s.level, s.topikZensan, s.subtopikZensan, s.gambarUrl],
    ['56', 4, 'Serial', 'Perubahan posisi', 'https://contoh.supabase.co/storage/v1/object/public/soal/ab12.png']);
  assert.match(r.galat[0].pesan, /Gambar soal F02.png belum punya URL gambar/);
  const t = cocokkanTopik(s, [{ id: 9, subtes: 'TIU', nama: 'Serial', sub: [{ id: 91, nama: 'Perubahan unsur' }, { id: 92, nama: 'Perubahan posisi' }] }]);
  assert.deepEqual([t.topicId, t.subtopicId, t.perkiraan], [9, 92, false]);
});
