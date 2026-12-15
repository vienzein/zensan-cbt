'use strict';

/**
 * Impor paket tryout SKD CASN dari sheet "Bank Soal" milik tim ahli CASN (diekspor sebagai CSV).
 * Bagian murni: membaca kolom, memeriksa tiap baris, mencocokkan ke topik/subtopik aplikasi, dan menyusun
 * rencana paket. Penulisan ke database ada di scripts/impor-paket-casn.js.
 *
 * Kolom sheet (urutan bebas, huruf besar/kecil dan keterangan dalam kurung diabaikan):
 *   ID, Subtes, Subkomponen, Topik, Tingkat Kesulitan, Soal, Opsi A-E, Kunci (TWK/TIU), Skor A-E (TKP),
 *   Pembahasan. Opsional: Paket (mis. "TO-1": baris yang masuk paket tryout itu), Topik Zensan, Subtopik Zensan
 *   (nama persis di aplikasi bila Subkomponen/Topik sheet tidak cocok otomatis).
 *   Kolom lain (Cek Skor TKP, Sumber/Referensi) dibaca tetapi tidak disimpan.
 *
 * Tata letak kedua (sheet paket "Tryout SKD CASN Zensan"): No, Subtes, Modul, Topik, Subtopik, Level (1-4), Soal,
 *   Opsi A-E, Kunci, Skor A-E, Gambar soal, Pembahasan, URL gambar. Di sini Topik dan Subtopik sudah memakai nama
 *   topik/subtopik aplikasi, jadi dicocokkan persis. "URL gambar" menjadi gambar soal (alamat https).
 */

const HURUF = ['A', 'B', 'C', 'D', 'E'];
const SUBTES = ['TWK', 'TIU', 'TKP'];
const LEVEL = { mudah: 1, sedang: 2, sulit: 3 };

// Format SKD CASN menurut KepmenPANRB 674/2026: jumlah soal, alokasi menit (dijumlah jadi satu timer 100 menit),
// cara penilaian, dan nilai ambang batas formasi umum.
const FORMAT_SKD = Object.freeze([
  { subtes: 'TWK', jumlah: 30, menit: 30, penilaian: 'poin', ambang: 65 },
  { subtes: 'TIU', jumlah: 35, menit: 35, penilaian: 'poin', ambang: 80 },
  { subtes: 'TKP', jumlah: 45, menit: 35, penilaian: 'skor_opsi', ambang: 166 },
]);
const TOTAL_MENIT = 100;

/** "Kunci (TWK/TIU)" -> "kunci", "Skor A (TKP)" -> "skor a", "Opsi  B" -> "opsi b". */
const normalKolom = (h) => String(h).replace(/\(.*?\)/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
// Untuk mencocokkan nama topik: huruf kecil, tanda baca jadi spasi.
const normalNama = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Ubah hasil parseCsv (kolom sudah huruf kecil) menjadi baris dengan kunci kolom yang dinormalkan. */
function normalBaris({ kolom, baris }) {
  const peta = kolom.map(normalKolom);
  return {
    kolom: peta,
    baris: baris.map((r) => {
      const o = { _nomor: r._nomor };
      kolom.forEach((k, i) => { o[peta[i]] = r[k] ?? ''; });
      return o;
    }),
  };
}

const KOLOM_WAJIB = ['id', 'subtes', 'subkomponen', 'topik', 'tingkat kesulitan', 'soal',
  'opsi a', 'opsi b', 'opsi c', 'opsi d', 'opsi e', 'kunci', 'skor a', 'skor b', 'skor c', 'skor d', 'skor e', 'pembahasan'];

/**
 * Periksa semua baris. Baris yang seluruhnya kosong dilewati.
 * @returns {{soal:object[], galat:{baris:number, id:string, pesan:string}[]}}
 */
// Nama kolom lain yang berarti sama (tata letak sheet paket).
const ALIAS_KOLOM = { no: 'id', level: 'tingkat kesulitan', 'url gambar': 'gambar url' };

/** Samakan tata letak sheet paket (No, Level, Topik + Subtopik nama aplikasi) dengan tata letak Bank Soal. */
function samakanTataLetak({ kolom, baris }) {
  const alias = (k) => ALIAS_KOLOM[k] || k;
  const k2 = kolom.map(alias);
  const pakaiSubtopik = k2.includes('subtopik') && !k2.includes('subkomponen');
  const b2 = baris.map((r) => {
    const o = {};
    Object.entries(r).forEach(([k, v]) => { o[alias(k)] = v; });
    if (pakaiSubtopik) {
      // Topik/Subtopik di sheet paket sudah nama aplikasi: cocokkan persis.
      o.subkomponen = o.topik;
      if (!(o['topik zensan'] || '').trim()) o['topik zensan'] = o.topik;
      if (!(o['subtopik zensan'] || '').trim()) o['subtopik zensan'] = o.subtopik;
    }
    return o;
  });
  return { kolom: pakaiSubtopik ? [...k2, 'subkomponen'] : k2, baris: b2 };
}

function validasiCasn(terbaca) {
  const { kolom, baris } = samakanTataLetak(normalBaris(terbaca));
  const kurang = KOLOM_WAJIB.filter((k) => !kolom.includes(k));
  if (kurang.length) {
    return { soal: [], galat: [{ baris: 1, id: '', pesan: `kolom belum ada: ${kurang.join(', ')}` }] };
  }
  const soal = [];
  const galat = [];
  const idDipakai = new Map();
  for (const r of baris) {
    if (!r.soal && !r.id && !r.subtes) continue;
    const id = r.id.trim();
    const salah = (pesan) => galat.push({ baris: r._nomor, id, pesan });
    const n0 = galat.length;

    if (!id) salah('ID kosong');
    else if (idDipakai.has(id.toUpperCase())) salah(`ID ${id} sudah dipakai di baris ${idDipakai.get(id.toUpperCase())}`);
    else idDipakai.set(id.toUpperCase(), r._nomor);

    const subtes = r.subtes.trim().toUpperCase();
    if (!SUBTES.includes(subtes)) salah(`Subtes "${r.subtes}" harus TWK, TIU, atau TKP`);
    const tk = r['tingkat kesulitan'].trim().toLowerCase();
    const level = LEVEL[tk] || (/^[1-4]$/.test(tk) ? Number(tk) : null);
    if (!level) salah(`Tingkat Kesulitan "${r['tingkat kesulitan']}" harus Mudah, Sedang, Sulit, atau angka 1 sampai 4`);
    const teks = r.soal.trim();
    if (!teks) salah('Soal kosong');
    if (!r.subkomponen.trim() && !(r['topik zensan'] || '').trim()) salah('Subkomponen kosong');

    const opsi = HURUF.map((h) => ({ kode: h, teks: (r[`opsi ${h.toLowerCase()}`] || '').trim() }));
    const opsiKosong = opsi.filter((o) => !o.teks).map((o) => o.kode);
    if (opsiKosong.length) salah(`Opsi ${opsiKosong.join(', ')} kosong (SKD memakai 5 opsi)`);

    const skorTeks = HURUF.map((h) => (r[`skor ${h.toLowerCase()}`] || '').trim());
    const adaSkor = skorTeks.some(Boolean);
    let kunci = r.kunci.trim().toUpperCase();
    let skorOpsi = null;
    if (subtes === 'TKP') {
      const nilai = skorTeks.map(Number);
      if (skorTeks.some((s) => !s)) salah('TKP: Skor A sampai E wajib diisi');
      else if (!nilai.every((v) => Number.isInteger(v) && v >= 1 && v <= 5)) salah('TKP: skor harus bilangan bulat 1 sampai 5');
      else if (new Set(nilai).size !== 5) salah('TKP: skor 1, 2, 3, 4, dan 5 masing-masing dipakai tepat sekali');
      else {
        skorOpsi = Object.fromEntries(HURUF.map((h, i) => [h, nilai[i]]));
        const terbaik = HURUF[nilai.indexOf(5)];
        if (kunci && kunci !== terbaik) salah(`TKP: kolom Kunci "${kunci}" berbeda dengan opsi berskor 5 (${terbaik}); kosongkan Kunci atau samakan`);
        kunci = terbaik; // kunci soal TKP = opsi berskor 5 (dipakai juga saat soal muncul di drill)
      }
    } else if (SUBTES.includes(subtes)) {
      if (!HURUF.includes(kunci)) salah(`Kunci "${r.kunci}" harus salah satu dari A sampai E`);
      if (adaSkor) salah(`${subtes}: kolom Skor A-E hanya untuk TKP, kosongkan`);
    }

    const gambarUrl = (r['gambar url'] || '').trim();
    if (gambarUrl && !/^https:\/\/[^\s]+$/.test(gambarUrl)) salah(`URL gambar "${gambarUrl}" harus alamat https`);
    if ((r['gambar soal'] || '').trim() && !gambarUrl) salah(`Gambar soal ${r['gambar soal'].trim()} belum punya URL gambar`);

    if (galat.length === n0) {
      soal.push({
        baris: r._nomor,
        id,
        subtes,
        subkomponen: r.subkomponen.trim(),
        topik: r.topik.trim(),
        topikZensan: (r['topik zensan'] || '').trim(),
        subtopikZensan: (r['subtopik zensan'] || '').trim(),
        level,
        teks,
        opsi,
        kunci,
        skorOpsi,
        pembahasan: r.pembahasan.trim(),
        gambarUrl: gambarUrl || null,
        paket: (r.paket || '').trim(),
      });
    }
  }
  return { soal, galat };
}

/** Satu-satunya elemen yang memenuhi syarat, atau null bila tidak ada/lebih dari satu. */
function satu(daftar, syarat) {
  const cocok = daftar.filter(syarat);
  return cocok.length === 1 ? cocok[0] : null;
}
const rapat = (s) => normalNama(s).replace(/ /g, ''); // "Anti Radikalisme" = "Antiradikalisme"
const sama = (a, b) => rapat(a) !== '' && rapat(a) === rapat(b);
const mirip = (a, b) => {
  const x = rapat(a);
  const y = rapat(b);
  return x.length >= 4 && y.length >= 4 && (x.includes(y) || y.includes(x));
};
// Kata bermakna (>= 4 huruf, bukan kata sambung) untuk mencari subtopik terdekat.
const KATA_UMUM = new Set(['dalam', 'serta', 'dengan', 'untuk', 'pada', 'yang', 'dari', 'antar', 'tidak']);
const kata = (s) => new Set(normalNama(s).split(' ').filter((w) => w.length >= 4 && !KATA_UMUM.has(w)));
function skorKata(a, b) {
  const x = [...kata(a)];
  let n = 0;
  // Kata sama, atau kata dasar di dalam kata berimbuhan (mis. "hitung" di "berhitung").
  for (const w of kata(b)) if (x.some((v) => v === w || (w.length >= 5 && v.includes(w)) || (v.length >= 5 && w.includes(v)))) n += 1;
  return n;
}
/** Elemen dengan kata sama terbanyak (minimal 1, dan tidak seri), atau null. */
function terdekat(daftar, teks) {
  const nilai = daftar.map((x) => [x, skorKata(x.nama, teks)]).sort((a, b) => b[1] - a[1]);
  if (!nilai.length || nilai[0][1] === 0 || (nilai[1] && nilai[1][1] === nilai[0][1])) return null;
  return nilai[0][0];
}

/**
 * Cocokkan satu soal ke topik dan subtopik aplikasi.
 * Topik: kolom "Topik Zensan" (persis), lalu Subkomponen/Topik sheet yang sama atau memuat nama topik, lalu subtopik
 * yang cocok dengan kolom Topik (topiknya ikut), lalu kata yang sama terbanyak.
 * Subtopik: kolom "Subtopik Zensan" (persis), lalu sama/memuat, lalu kata yang sama terbanyak, lalu subtopik pertama.
 * Hasil yang memakai dua langkah terakhir ditandai `perkiraan` supaya bisa diperiksa.
 * @param {{subtes:string, subkomponen:string, topik:string, topikZensan:string, subtopikZensan:string}} s
 * @param {Array<{id:any, subtes:string, nama:string, sub:Array<{id:any, nama:string}>}>} daftarTopik
 * @returns {{topicId:any, topikNama:string, subtopicId:any, subtopikNama:string, perkiraan:boolean}|{pesan:string}}
 */
function cocokkanTopik(s, daftarTopik) {
  const topik = daftarTopik.filter((t) => t.subtes === s.subtes);
  let perkiraan = false;
  let t = null;
  let sub = null;
  if (s.topikZensan) {
    t = satu(topik, (x) => sama(x.nama, s.topikZensan));
    if (!t) return { pesan: `Topik Zensan "${s.topikZensan}" tidak ada di ${s.subtes}. Pilihan: ${topik.map((x) => x.nama).join('; ')}` };
  } else {
    t = satu(topik, (x) => sama(x.nama, s.subkomponen))
      || satu(topik, (x) => sama(x.nama, s.topik))
      || satu(topik, (x) => mirip(x.nama, s.subkomponen))
      || satu(topik, (x) => mirip(x.nama, s.topik));
    if (!t) {
      // Topik sheet sering setingkat subtopik aplikasi (mis. "Deret huruf" ada di topik Deret Angka).
      const semuaSub = topik.flatMap((x) => x.sub.map((y) => ({ ...y, topik: x })));
      const lewatSub = satu(semuaSub, (y) => sama(y.nama, s.topik)) || satu(semuaSub, (y) => mirip(y.nama, s.topik));
      if (lewatSub) { t = lewatSub.topik; sub = lewatSub; }
    }
    if (!t) {
      t = terdekat(topik, `${s.subkomponen} ${s.topik}`);
      if (t) perkiraan = true;
    }
    if (!t) {
      return { pesan: `Subkomponen "${s.subkomponen}" / Topik "${s.topik}" tidak cocok dengan topik ${s.subtes} di aplikasi. `
        + `Isi kolom Topik Zensan dengan salah satu: ${topik.map((x) => x.nama).join('; ')}` };
    }
  }
  if (!t.sub.length) return { pesan: `Topik ${t.nama} belum punya subtopik di aplikasi` };
  if (s.subtopikZensan) {
    sub = satu(t.sub, (x) => sama(x.nama, s.subtopikZensan));
    if (!sub) return { pesan: `Subtopik Zensan "${s.subtopikZensan}" tidak ada di topik ${t.nama}. Pilihan: ${t.sub.map((x) => x.nama).join('; ')}` };
  } else if (!sub) {
    sub = satu(t.sub, (x) => sama(x.nama, s.topik)) || satu(t.sub, (x) => mirip(x.nama, s.topik));
    if (!sub) {
      sub = terdekat(t.sub, s.topik) || t.sub[0];
      if (t.sub.length > 1) perkiraan = true;
    }
  }
  return { topicId: t.id, topikNama: t.nama, subtopicId: sub.id, subtopikNama: sub.nama, perkiraan };
}

/**
 * Susun rencana bagian paket dari soal yang lolos. Tanpa `uji`, jumlah soal tiap subtes harus persis format SKD
 * (TWK 30, TIU 35, TKP 45). Dengan `uji`, jumlah boleh berapa saja (paket uji coba kecil): nilai ambang dikosongkan
 * dan 100 menit dibagi sebanding jumlah soal.
 * @returns {{bagian:object[]}|{pesan:string}}
 */
function rencanaPaket(soal, { uji = false } = {}) {
  const per = new Map(SUBTES.map((k) => [k, soal.filter((s) => s.subtes === k)]));
  if (!uji) {
    const beda = FORMAT_SKD.filter((f) => per.get(f.subtes).length !== f.jumlah);
    if (beda.length) {
      return {
        pesan: `Komposisi belum sesuai format SKD: ${beda.map((f) => `${f.subtes} ${per.get(f.subtes).length} dari ${f.jumlah}`).join(', ')}. `
          + 'Pakai --uji untuk paket uji coba dengan jumlah soal bebas.',
      };
    }
  }
  const total = soal.length;
  const ada = FORMAT_SKD.filter((f) => per.get(f.subtes).length > 0);
  if (!ada.length) return { pesan: 'Tidak ada soal TWK, TIU, atau TKP di berkas' };
  let sisaMenit = TOTAL_MENIT;
  const bagian = ada.map((f, i) => {
    const n = per.get(f.subtes).length;
    let menit = f.menit;
    if (uji) {
      menit = i === ada.length - 1 ? sisaMenit : Math.max(1, Math.round((TOTAL_MENIT * n) / total));
      sisaMenit -= menit;
    }
    return {
      subtes: f.subtes,
      jumlah_soal: n,
      durasi_menit: Math.max(1, menit),
      penilaian: f.penilaian,
      nilai_ambang: uji ? null : f.ambang,
      soal: per.get(f.subtes),
    };
  });
  return { bagian };
}

module.exports = {
  FORMAT_SKD, TOTAL_MENIT, normalKolom, validasiCasn, cocokkanTopik, rencanaPaket,
};
