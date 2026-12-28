'use strict';

// Penilaian IRT ala UTBK (logika murni, tanpa database).
//
// Tahap awal memakai model Rasch/1PL: semua soal dianggap sama kuat membedakan siswa (a = 1) dan yang
// berbeda hanya kesulitannya (b). Selama soal belum dikalibrasi dari data siswa, b diambil dari level soal.
// Kemampuan siswa (theta) diperkirakan per subtes dengan EAP (rata-rata posterior, prior normal baku),
// sehingga siswa yang benar semua atau salah semua tetap mendapat nilai yang wajar.
// Nilai = 500 + 100 * theta, dibatasi 200 sampai 900. Nilai akhir = rata-rata nilai semua subtes IRT.

const B_DARI_LEVEL = Object.freeze({ 1: -1.5, 2: -0.5, 3: 0.5, 4: 1.5 });
const A_BAWAAN = 1;
const SKALA = Object.freeze({ rata: 500, sb: 100, min: 200, maks: 900 });
// Titik kuadratur untuk EAP: -6 sampai 6 dengan langkah 0,05 (241 titik), cukup halus untuk 1-200 soal.
const THETA_MIN = -6;
const THETA_MAKS = 6;
const LANGKAH = 0.05;

const angka = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

/** Kesulitan bawaan dari level 1-4. Level di luar itu dianggap sedang (b = 0). */
function bDariLevel(level) {
  const b = B_DARI_LEVEL[Number(level)];
  return b === undefined ? 0 : b;
}

/**
 * Parameter soal yang dipakai menilai: irt_a/irt_b hasil kalibrasi bila ada, bila kosong jatuh ke nilai bawaan.
 * @param {{irt_a?:any, irt_b?:any, level_soal?:any}} q
 * @returns {{a:number, b:number}}
 */
function parameterSoal(q) {
  const a = angka(q && q.irt_a);
  const b = angka(q && q.irt_b);
  return {
    a: Number.isFinite(a) && a > 0 ? a : A_BAWAAN,
    b: Number.isFinite(b) ? b : bDariLevel(q && q.level_soal),
  };
}

/** Peluang menjawab benar (model logistik 2PL; dengan a = 1 menjadi Rasch). */
function peluang(theta, a, b) {
  return 1 / (1 + Math.exp(-a * (theta - b)));
}

/**
 * Perkiraan kemampuan EAP.
 * @param {Array<{a:number, b:number, benar:boolean}>} respons  soal kosong dihitung salah
 * @param {{rata?:number, sb?:number}} [prior]
 * @returns {{theta:number, se:number}}
 */
function eap(respons, prior = {}) {
  const mu = prior.rata ?? 0;
  const sd = prior.sb ?? 1;
  const n = Math.round((THETA_MAKS - THETA_MIN) / LANGKAH) + 1;
  // Bekerja dalam log supaya tidak underflow pada paket panjang.
  const logw = new Array(n);
  let maksLog = -Infinity;
  for (let i = 0; i < n; i += 1) {
    const t = THETA_MIN + i * LANGKAH;
    let l = -0.5 * ((t - mu) / sd) ** 2;
    for (const r of respons) {
      const p = peluang(t, r.a, r.b);
      l += r.benar ? Math.log(p) : Math.log(1 - p);
    }
    logw[i] = l;
    if (l > maksLog) maksLog = l;
  }
  let sw = 0;
  let st = 0;
  let st2 = 0;
  for (let i = 0; i < n; i += 1) {
    const t = THETA_MIN + i * LANGKAH;
    const w = Math.exp(logw[i] - maksLog);
    sw += w;
    st += w * t;
    st2 += w * t * t;
  }
  const theta = st / sw;
  const varian = Math.max(0, st2 / sw - theta * theta);
  return { theta, se: Math.sqrt(varian) };
}

/** Nilai skala UTBK dari theta: 500 + 100 * theta, dibulatkan dan dibatasi 200-900. */
function nilaiSkala(theta) {
  const v = Math.round(SKALA.rata + SKALA.sb * theta);
  return Math.min(SKALA.maks, Math.max(SKALA.min, v));
}

const bulat3 = (x) => Math.round(x * 1000) / 1000;

/**
 * Nilai satu subtes dari butir-butirnya.
 * @param {Array<{a?:number, b?:number, irt_a?:any, irt_b?:any, level_soal?:any, isCorrect:boolean}>} butir
 * @returns {{theta:number, se:number, nilai:number, jumlah_soal:number, benar:number}}
 */
function nilaiSubtes(butir) {
  const respons = butir.map((x) => {
    const p = x.a !== undefined && x.b !== undefined ? { a: x.a, b: x.b } : parameterSoal(x);
    return { ...p, benar: x.isCorrect === true };
  });
  const { theta, se } = eap(respons);
  return {
    theta: bulat3(theta),
    se: bulat3(se),
    nilai: nilaiSkala(theta),
    jumlah_soal: respons.length,
    benar: respons.filter((r) => r.benar).length,
  };
}

/**
 * Nilai IRT per bagian dan nilai akhir.
 * @param {Array<{bagian:number, isCorrect:boolean, level_soal?:any, irt_a?:any, irt_b?:any}>} butir
 *        butir dari bagian ber-penilaian 'irt' saja
 * @returns {{bagian: Map<number, ReturnType<typeof nilaiSubtes>>, nilai_akhir: number|null}}
 */
function nilaiPaketIrt(butir) {
  const per = new Map();
  for (const x of butir) {
    if (!per.has(x.bagian)) per.set(x.bagian, []);
    per.get(x.bagian).push(x);
  }
  const bagian = new Map();
  for (const [k, v] of per) bagian.set(k, nilaiSubtes(v));
  const nilai = [...bagian.values()].map((s) => s.nilai);
  const akhir = nilai.length ? Math.round((nilai.reduce((n, v) => n + v, 0) / nilai.length) * 100) / 100 : null;
  return { bagian, nilai_akhir: akhir };
}

module.exports = {
  B_DARI_LEVEL, A_BAWAAN, SKALA, bDariLevel, parameterSoal, peluang, eap, nilaiSkala, nilaiSubtes, nilaiPaketIrt,
};
