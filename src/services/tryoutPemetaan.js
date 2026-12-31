'use strict';

const C = require('../config/rr');
const { applyRr, adjustCounts } = require('./drillScoring');

/**
 * Logika murni (tanpa DB): hasil tryout paket menggeser pemetaan siswa per subtopik.
 *
 * Aturan (disetujui Alvien, 2027-01-01):
 *  1. Subtopik yang tidak ada di TO tidak berubah. Soal kosong (tidak dijawab) tidak menggeser apa pun.
 *  2. RR subtopik masih kosong (belum pernah dijawab dan belum dikalibrasi) -> PENEMPATAN:
 *       posisi dari jawaban = level tertinggi yang dijawab benar, RR di tengah level itu
 *                             (tidak ada yang benar = L1 RR 0)
 *       posisi dari subtes  = nilai IRT subtes - TO_POSISI_DARI_NILAI
 *       posisi akhir        = w * jawaban + (1 - w) * subtes, w = n / (n + 1), n = soal subtopik itu yang dijawab
 *     Soal yang terikat ke beberapa subtopik dihitung 1 soal untuk tiap subtopiknya.
 *  3. RR sudah jalan -> GESER per soal, dasar sama dengan drill (benar = poin_reward, salah = 20% poin_reward),
 *     dikali menurut jarak level soal vs level siswa (TO_JARAK), lalu dikali TO_PENGALI.
 *     Soal multi-subtopik: benar = tiap subtopik naik penuh; salah = penurunan dibagi rata ke subtopiknya.
 *     Strike, turun level, naik level di RR 100, dan gerbang Level 3/Elite sama dengan drill. Tanpa cooldown.
 *
 * Posisi 0-300 = (level - 1) * 100 + RR. Semua ID diperlakukan sebagai string.
 */

const clampRr = (n) => Math.min(C.RR_MAX, Math.max(C.RR_MIN, n));
const kosongJawab = (j) =>
  j === null || j === undefined || j === '' || (Array.isArray(j) && !j.length);

/** Ubah posisi 0-300 menjadi { level 1-3, rr 0-100 }. */
function dariPosisi(posisi) {
  const p = Math.min(300, Math.max(0, Math.round(posisi)));
  const level = Math.min(C.LEVEL_MAX, Math.floor(p / 100) + 1);
  return { level, rr: clampRr(p - (level - 1) * 100) };
}

/** Posisi dari nilai IRT subtes (200-900): nilai 500 = L2 RR 50. */
function posisiDariNilai(nilai) {
  return Math.min(300, Math.max(0, Number(nilai) - C.TO_POSISI_DARI_NILAI));
}

/**
 * Penempatan satu subtopik dari jawabannya di TO.
 * @param {Array<{levelSoal:number, isCorrect:boolean, nilaiSubtes:number|null}>} jawaban hanya yang dijawab
 * @returns {{level:number, rr:number, n:number, bobot:number, posisiJawaban:number, posisiSubtes:number|null}}
 */
function tempatkan(jawaban) {
  const n = jawaban.length;
  const benar = jawaban.filter((j) => j.isCorrect).map((j) => j.levelSoal);
  const tertinggi = benar.length ? Math.max(...benar) : 0;
  const posisiJawaban = tertinggi ? (tertinggi - 1) * 100 + C.TO_RR_TENGAH : 0;

  const nilai = jawaban.map((j) => j.nilaiSubtes).filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v)));
  const posisiSubtes = nilai.length ? posisiDariNilai(nilai.reduce((s, v) => s + Number(v), 0) / nilai.length) : null;

  const bobot = posisiSubtes === null ? 1 : n / (n + 1);
  const posisi = bobot * posisiJawaban + (1 - bobot) * (posisiSubtes === null ? 0 : posisiSubtes);
  return { ...dariPosisi(posisi), n, bobot, posisiJawaban, posisiSubtes };
}

/** Kelompok jarak level soal terhadap level siswa. */
function jarak(levelSoal, levelSiswa) {
  if (levelSoal > levelSiswa) return 'atas';
  if (levelSoal < levelSiswa) return 'bawah';
  return 'sama';
}

/**
 * Delta RR satu soal TO untuk satu subtopik yang RR-nya sudah jalan.
 * @param {{isCorrect:boolean, levelSoal:number, poinReward:number, levelSiswa:number, jumlahSubtopik?:number}} p
 */
function deltaGeser({ isCorrect, levelSoal, poinReward, levelSiswa, jumlahSubtopik = 1 }) {
  const m = C.TO_JARAK[jarak(levelSoal, levelSiswa)];
  const poin = Number(poinReward) || 0;
  if (poin <= 0) return 0;
  if (isCorrect) return Math.round(poin * m.benar * C.TO_PENGALI);
  const dasar = Math.max(1, Math.round(poin * C.WRONG_PENALTY_RATE));
  const total = dasar * m.salah * C.TO_PENGALI;
  return -Math.max(1, Math.round(total / Math.max(1, jumlahSubtopik)));
}

/**
 * @param {object} p
 * @param {Array} p.butir  semua soal TO berurutan; tiap item:
 *   { urutan, questionId, bagian, levelSoal, poinReward, jawaban, isCorrect, subtopicIds: string[] }
 * @param {Map<number, number>} p.nilaiBagian  nilai IRT 200-900 per bagian
 * @param {Map<string,{current_level,rank_rating,strike_count,kosong:boolean}>} p.subtopicState
 * @param {Map<string,string>} p.topikSubtopik  subtopicId -> topicId
 * @param {Map<string,{is_elite,elite_rr,strike_count,level3_unlocked}>} p.topicState
 * @param {Map<string,{total,at2plus,at3}>} [p.topicCounts]
 * @returns {{subtopicUpdates, topicUpdates, logs}}
 */
function hitungPemetaanTo({ butir, nilaiBagian, subtopicState, topikSubtopik, topicState, topicCounts = new Map() }) {
  const subs = new Map([...subtopicState].map(([k, v]) => [k, { ...v }]));
  const tops = new Map([...topicState].map(([k, v]) => [k, { ...v }]));
  const counts = new Map([...topicCounts].map(([k, v]) => [k, { ...v }]));
  const countsOf = (tid) => {
    if (!counts.has(tid)) counts.set(tid, { total: 0, at2plus: 0, at3: 0 });
    return counts.get(tid);
  };
  const touchedSubs = new Set();
  const touchedTops = new Set();
  const logs = [];

  const dijawab = butir
    .filter((b) => !kosongJawab(b.jawaban) && b.levelSoal >= 1 && b.levelSoal <= 3 && b.subtopicIds.length)
    .sort((a, b) => a.urutan - b.urutan);

  const cekGerbang = (tid, bolehElite) => {
    const topic = tops.get(tid);
    if (!topic) return;
    const c = countsOf(tid);
    if (!topic.level3_unlocked && c.total > 0 && c.at2plus >= c.total * C.LEVEL3_UNLOCK_RATIO) {
      topic.level3_unlocked = true;
      touchedTops.add(tid);
    }
    if (bolehElite && !topic.is_elite && c.total > 0 && c.at3 === c.total) {
      topic.is_elite = true;
      topic.elite_rr = C.ELITE_START_RR;
      topic.strike_count = 0;
      touchedTops.add(tid);
    }
  };

  // 1. Penempatan subtopik yang RR-nya masih kosong (memakai semua jawabannya di TO sekaligus)
  const perSubtopik = new Map();
  for (const b of dijawab) {
    for (const sid of b.subtopicIds) {
      const st = subs.get(sid);
      if (!st || !st.kosong) continue;
      if (!perSubtopik.has(sid)) perSubtopik.set(sid, { jawaban: [], urutanAkhir: b.urutan, soalAkhir: b.questionId });
      const g = perSubtopik.get(sid);
      g.jawaban.push({
        levelSoal: b.levelSoal,
        isCorrect: b.isCorrect === true,
        nilaiSubtes: nilaiBagian.has(b.bagian) ? nilaiBagian.get(b.bagian) : null,
      });
      g.urutanAkhir = b.urutan;
      g.soalAkhir = b.questionId;
    }
  }
  const ditempatkan = new Set();
  for (const [sid, g] of perSubtopik) {
    const st = subs.get(sid);
    const tid = topikSubtopik.get(sid);
    const hasil = tempatkan(g.jawaban);
    const levelBefore = st.current_level;
    const rrBefore = st.rank_rating;
    st.current_level = hasil.level;
    st.rank_rating = hasil.rr;
    st.strike_count = 0;
    st.kosong = false;
    if (tid !== undefined) {
      if (levelBefore !== hasil.level) adjustCounts(countsOf(tid), levelBefore, hasil.level);
      cekGerbang(tid, false); // seperti tryout kalibrasi: penempatan membuka Level 3 topik, tidak memberi Elite
    }
    ditempatkan.add(sid);
    touchedSubs.add(sid);
    logs.push({
      jenis: 'penempatan',
      urutan: g.urutanAkhir,
      questionId: null,
      subtopicId: sid,
      topicId: tid,
      levelBefore,
      levelAfter: hasil.level,
      rrBefore,
      rrAfter: hasil.rr,
      strikeAfter: 0,
      rrDelta: null,
      jumlahSoal: hasil.n,
    });
  }

  // 2. Geser subtopik yang RR-nya sudah jalan, soal demi soal
  for (const b of dijawab) {
    for (const sid of b.subtopicIds) {
      if (ditempatkan.has(sid)) continue;
      const st = subs.get(sid);
      if (!st || st.kosong) continue;
      const tid = topikSubtopik.get(sid);
      const topic = tid === undefined ? null : tops.get(tid);
      const isCorrect = b.isCorrect === true;
      const delta = deltaGeser({
        isCorrect, levelSoal: b.levelSoal, poinReward: b.poinReward, levelSiswa: st.current_level,
        jumlahSubtopik: b.subtopicIds.length,
      });

      const levelBefore = st.current_level;
      const r = applyRr(st, 'rank_rating', delta, isCorrect);
      if (r.strike2) {
        if (st.current_level > C.LEVEL_MIN) {
          st.current_level -= 1;
          st.rank_rating = C.DEMOTION_START_RR;
        } else {
          st.rank_rating = C.RR_MIN;
        }
        st.strike_count = 0;
      } else if (
        isCorrect && st.rank_rating >= C.RR_MAX && st.current_level < C.LEVEL_MAX &&
        !(st.current_level === 2 && !(topic && topic.level3_unlocked))
      ) {
        st.current_level += 1;
        st.rank_rating = C.PROMOTION_START_RR;
        st.strike_count = 0;
      }
      if (tid !== undefined) {
        if (st.current_level !== levelBefore) adjustCounts(countsOf(tid), levelBefore, st.current_level);
        if (st.current_level !== levelBefore || isCorrect) cekGerbang(tid, true);
      }
      touchedSubs.add(sid);
      logs.push({
        jenis: 'geser',
        urutan: b.urutan,
        questionId: b.questionId,
        subtopicId: sid,
        topicId: tid,
        levelBefore,
        levelAfter: st.current_level,
        rrBefore: r.rrBefore,
        rrAfter: st.rank_rating,
        strikeAfter: r.strikeAfter,
        rrDelta: delta,
        jumlahSoal: 1,
      });
    }
  }

  return {
    logs,
    subtopicUpdates: [...touchedSubs].map((id) => {
      const s = subs.get(id);
      return { subtopicId: id, current_level: s.current_level, rank_rating: s.rank_rating, strike_count: s.strike_count };
    }),
    topicUpdates: [...touchedTops].map((id) => ({ topicId: id, ...tops.get(id), cooldownTriggered: false })),
  };
}

/** Ringkas log per subtopik untuk ditampilkan di hasil: level/RR sebelum dan sesudah TO. */
function ringkasPemetaan(logs) {
  const per = new Map();
  for (const l of logs) {
    const id = String(l.subtopicId);
    if (!per.has(id)) {
      per.set(id, {
        subtopic_id: id, jenis: l.jenis, level_sebelum: l.levelBefore, rr_sebelum: l.rrBefore,
        level_sesudah: l.levelAfter, rr_sesudah: l.rrAfter, jumlah_soal: 0,
      });
    }
    const s = per.get(id);
    s.level_sesudah = l.levelAfter;
    s.rr_sesudah = l.rrAfter;
    s.jumlah_soal += l.jumlahSoal || 0;
  }
  return [...per.values()];
}

module.exports = {
  hitungPemetaanTo, tempatkan, deltaGeser, dariPosisi, posisiDariNilai, jarak, ringkasPemetaan,
};
