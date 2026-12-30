'use strict';

// Kalibrasi ulang parameter soal IRT dari jawaban siswa (logika murni).
//
// Metode: marginal maximum likelihood dengan algoritma EM (Bock-Aitkin). Kemampuan peserta tidak ditaksir satu per
// satu, melainkan dirata-ratakan atas sebaran normal baku (titik kuadratur), sehingga hasilnya tidak bias walau
// tiap peserta hanya mengerjakan 20-30 soal. Prior lemah menjaga hasil tetap wajar pada data kecil:
//   b ~ N(b_awal, 1), log a ~ N(0, 0,5).
// Soal yang jawabannya belum mencapai batas minimum TIDAK diestimasi; parameternya tetap (dari level atau
// kalibrasi sebelumnya) dan ikut dipakai menaksir sebaran kemampuan, jadi nilai lama dan baru tetap sebanding.

const { parameterSoal, peluang } = require('./irt');

const BATAS = Object.freeze({ bMaks: 5, aMin: 0.25, aMaks: 3 });
const klem = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * @param {Array<{peserta:string, soal:string, benar:boolean}>} respons  satu baris per soal per peserta-bagian
 * @param {Map<string, {level_soal:any, irt_a?:any, irt_b?:any}>} soal  data soal saat ini
 * @param {{minimal?:number, model?:'2pl'|'rasch', putaran?:number}} [opsi]
 * @returns {{soal: Array<{id:string, n:number, p_benar:number, a_lama:number, b_lama:number, a:number, b:number,
 *            diestimasi:boolean}>, peserta:number}}
 */
function kalibrasi(respons, soal, opsi = {}) {
  const minimal = opsi.minimal ?? 200;
  const model = opsi.model || '2pl';
  const putaran = opsi.putaran ?? 30;

  const perSoal = new Map();
  const perPeserta = new Map();
  for (const r of respons) {
    if (!soal.has(r.soal)) continue;
    if (!perSoal.has(r.soal)) perSoal.set(r.soal, []);
    if (!perPeserta.has(r.peserta)) perPeserta.set(r.peserta, []);
    const x = { peserta: r.peserta, soal: r.soal, u: r.benar ? 1 : 0 };
    perSoal.get(r.soal).push(x);
    perPeserta.get(r.peserta).push(x);
  }

  const par = new Map();
  for (const [id, q] of soal) {
    const p = parameterSoal(q);
    par.set(id, { a: p.a, b: p.b, a0: p.a, b0: p.b, n: (perSoal.get(id) || []).length });
  }
  const diestimasi = (id) => par.get(id).n >= minimal;

  // titik kuadratur -4..4 dengan bobot normal baku
  const titik = [];
  for (let t = -4; t <= 4.0001; t += 0.2) titik.push(t);
  const bobot0 = titik.map((t) => Math.exp(-0.5 * t * t));
  const K = titik.length;

  for (let it = 0; it < putaran; it += 1) {
    // E: sebaran posterior tiap peserta atas titik kuadratur, lalu jumlah harapan per soal per titik
    const r = new Map(); // soal -> Float64Array(K) harapan benar
    const n = new Map(); // soal -> Float64Array(K) harapan peserta
    for (const q of perSoal.keys()) {
      if (diestimasi(q)) { r.set(q, new Float64Array(K)); n.set(q, new Float64Array(K)); }
    }
    for (const xs of perPeserta.values()) {
      const logw = bobot0.map((w) => Math.log(w));
      for (const x of xs) {
        const { a, b } = par.get(x.soal);
        for (let k = 0; k < K; k += 1) {
          const p = peluang(titik[k], a, b);
          logw[k] += x.u ? Math.log(p) : Math.log(1 - p);
        }
      }
      const m = Math.max(...logw);
      const w = logw.map((l) => Math.exp(l - m));
      const sw = w.reduce((s2, v) => s2 + v, 0);
      for (let k = 0; k < K; k += 1) w[k] /= sw;
      for (const x of xs) {
        if (!r.has(x.soal)) continue;
        const rr = r.get(x.soal);
        const nn = n.get(x.soal);
        for (let k = 0; k < K; k += 1) { nn[k] += w[k]; if (x.u) rr[k] += w[k]; }
      }
    }
    // M: parameter tiap soal (Newton, beberapa langkah)
    for (const [qid, rr] of r) {
      const nn = n.get(qid);
      const s2 = par.get(qid);
      for (let langkah = 0; langkah < 6; langkah += 1) {
        let gb = -(s2.b - s2.b0);
        let hb = -1;
        for (let k = 0; k < K; k += 1) {
          const p = peluang(titik[k], s2.a, s2.b);
          gb += -s2.a * (rr[k] - nn[k] * p);
          hb -= s2.a * s2.a * nn[k] * p * (1 - p);
        }
        s2.b = klem(s2.b - gb / hb, -BATAS.bMaks, BATAS.bMaks);
        if (model === 'rasch') continue;
        const la = Math.log(s2.a);
        let ga = -la / 0.25;
        let ha = -1 / 0.25;
        for (let k = 0; k < K; k += 1) {
          const d = titik[k] - s2.b;
          const p = peluang(titik[k], s2.a, s2.b);
          ga += s2.a * d * (rr[k] - nn[k] * p);
          ha -= (s2.a * d) ** 2 * nn[k] * p * (1 - p);
        }
        s2.a = klem(Math.exp(la - ga / ha), BATAS.aMin, BATAS.aMaks);
      }
    }
  }

  const r3 = (x) => Math.round(x * 1000) / 1000;
  return {
    peserta: perPeserta.size,
    soal: [...par.entries()].map(([id, s]) => {
      const xs = perSoal.get(id) || [];
      return {
        id,
        n: s.n,
        p_benar: xs.length ? r3(xs.reduce((n, x) => n + x.u, 0) / xs.length) : null,
        a_lama: r3(s.a0),
        b_lama: r3(s.b0),
        a: r3(s.a),
        b: r3(s.b),
        diestimasi: diestimasi(id),
      };
    }),
  };
}

module.exports = { kalibrasi, BATAS };
