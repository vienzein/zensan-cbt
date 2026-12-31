'use strict';

const { hitungPemetaanTo, ringkasPemetaan } = require('./tryoutPemetaan');
const { updateTopicMastery } = require('./drillSubmitService');

/**
 * Terapkan hasil satu sesi tryout ke pemetaan siswa (student_mastery / student_topic_mastery).
 * Dipanggil sekali, di dalam transaksi yang menutup sesi. Hanya bagian ber-penilaian 'irt' (tryout SNBT) yang
 * dipakai; paket tanpa IRT (mis. SKD CASN) tidak menggeser pemetaan.
 *
 * @param {import('pg').PoolClient} client
 * @param {{id:string, student_id:string}} sesi
 * @param {Array<{urutan:number, bagian:number, questionId:string, levelSoal:number, poinReward:number,
 *                jawaban:any, isCorrect:boolean}>} butir semua soal paket, berurutan
 * @param {Map<number,{penilaian:string, nilai?:number}>} bagianInfo nilai IRT per bagian
 * @returns {Promise<{diterapkan:boolean, jumlah_subtopik:number}>}
 */
async function terapkanPemetaanTo(client, sesi, butir, bagianInfo) {
  const nilaiBagian = new Map();
  for (const [k, v] of bagianInfo) if (v.penilaian === 'irt' && v.nilai !== undefined) nilaiBagian.set(k, v.nilai);
  const butirIrt = butir.filter((b) => nilaiBagian.has(b.bagian));
  if (!butirIrt.length) return { diterapkan: false, jumlah_subtopik: 0 };

  // Subtopik tiap soal (hanya subtopik dan topik yang aktif)
  const qids = [...new Set(butirIrt.map((b) => String(b.questionId)))];
  const { rows: ikat } = await client.query(
    `SELECT qs.question_id, qs.subtopic_id, st.topic_id
       FROM question_subtopics qs
       JOIN subtopics st ON st.id = qs.subtopic_id
       JOIN topics t ON t.id = st.topic_id
      WHERE qs.question_id = ANY($1::bigint[]) AND st.is_active AND t.is_active
      ORDER BY qs.question_id, qs.subtopic_id`,
    [qids],
  );
  const subOf = new Map();
  const topikSubtopik = new Map();
  for (const r of ikat) {
    const q = String(r.question_id);
    if (!subOf.has(q)) subOf.set(q, []);
    subOf.get(q).push(String(r.subtopic_id));
    topikSubtopik.set(String(r.subtopic_id), String(r.topic_id));
  }
  const butirLengkap = butirIrt.map((b) => ({ ...b, subtopicIds: subOf.get(String(b.questionId)) || [] }));

  const subtopicIds = [...topikSubtopik.keys()];
  if (!subtopicIds.length) return { diterapkan: false, jumlah_subtopik: 0 };
  const topicIds = [...new Set(topikSubtopik.values())];
  const studentId = sesi.student_id;

  // Kunci baris mastery dalam urutan ID tetap (sama seperti drill) supaya tidak deadlock.
  // RR "kosong" = baris baru, atau belum pernah dijawab dan belum dikalibrasi.
  await client.query(
    `INSERT INTO student_mastery (student_id, subtopic_id)
     SELECT $1::uuid, s FROM unnest($2::bigint[]) AS s ON CONFLICT DO NOTHING`,
    [studentId, subtopicIds],
  );
  const sm = await client.query(
    `SELECT subtopic_id, current_level, rank_rating, strike_count, is_calibrated, last_answered_at
       FROM student_mastery
      WHERE student_id = $1::uuid AND subtopic_id = ANY($2::bigint[])
      ORDER BY subtopic_id FOR UPDATE`,
    [studentId, subtopicIds],
  );
  const subtopicState = new Map(sm.rows.map((r) => [String(r.subtopic_id), {
    current_level: r.current_level,
    rank_rating: r.rank_rating,
    strike_count: r.strike_count,
    kosong: !r.is_calibrated && r.last_answered_at === null,
  }]));

  await client.query(
    `INSERT INTO student_topic_mastery (student_id, topic_id)
     SELECT $1::uuid, t FROM unnest($2::bigint[]) AS t ON CONFLICT DO NOTHING`,
    [studentId, topicIds],
  );
  const tm = await client.query(
    `SELECT topic_id, is_elite, elite_rr, strike_count, level3_unlocked
       FROM student_topic_mastery
      WHERE student_id = $1::uuid AND topic_id = ANY($2::bigint[])
      ORDER BY topic_id FOR UPDATE`,
    [studentId, topicIds],
  );
  const topicState = new Map(tm.rows.map((r) => [String(r.topic_id), {
    is_elite: r.is_elite, elite_rr: r.elite_rr, strike_count: r.strike_count, level3_unlocked: r.level3_unlocked,
  }]));
  const cnt = await client.query(
    `SELECT st.topic_id, count(*)::int AS total,
            (count(*) FILTER (WHERE COALESCE(sm.current_level, 1) >= 2))::int AS at2plus,
            (count(*) FILTER (WHERE COALESCE(sm.current_level, 1) = 3))::int AS at3
       FROM subtopics st
  LEFT JOIN student_mastery sm ON sm.student_id = $1::uuid AND sm.subtopic_id = st.id
      WHERE st.topic_id = ANY($2::bigint[]) AND st.is_active
      GROUP BY st.topic_id`,
    [studentId, topicIds],
  );
  const topicCounts = new Map(cnt.rows.map((r) => [String(r.topic_id), { total: r.total, at2plus: r.at2plus, at3: r.at3 }]));

  const calc = hitungPemetaanTo({
    butir: butirLengkap, nilaiBagian, subtopicState, topikSubtopik, topicState, topicCounts,
  });

  if (calc.subtopicUpdates.length) {
    await client.query(
      `UPDATE student_mastery sm
          SET current_level = u.lvl, rank_rating = u.rr, strike_count = u.strike, last_answered_at = now()
         FROM unnest($2::bigint[], $3::smallint[], $4::smallint[], $5::smallint[]) AS u(subtopic_id, lvl, rr, strike)
        WHERE sm.student_id = $1::uuid AND sm.subtopic_id = u.subtopic_id`,
      [
        studentId,
        calc.subtopicUpdates.map((u) => u.subtopicId),
        calc.subtopicUpdates.map((u) => u.current_level),
        calc.subtopicUpdates.map((u) => u.rank_rating),
        calc.subtopicUpdates.map((u) => u.strike_count),
      ],
    );
  }
  await updateTopicMastery(client, studentId, calc.topicUpdates);

  if (calc.logs.length) {
    const L = calc.logs;
    await client.query(
      `INSERT INTO tryout_mastery_log
         (session_id, student_id, subtopic_id, topic_id, question_id, jenis, level_before, level_after,
          rr_before, rr_after, rr_delta, strike_after, jumlah_soal)
       SELECT $1::uuid, $2::uuid, u.sid, u.tid, u.qid, u.jenis, u.lb, u.la, u.rb, u.ra, u.rd, u.sa, u.n
         FROM unnest($3::bigint[], $4::bigint[], $5::bigint[], $6::varchar[], $7::smallint[], $8::smallint[],
                     $9::smallint[], $10::smallint[], $11::smallint[], $12::smallint[], $13::smallint[])
              WITH ORDINALITY AS u(sid, tid, qid, jenis, lb, la, rb, ra, rd, sa, n, i)
        ORDER BY u.i`,
      [
        sesi.id, studentId,
        L.map((l) => l.subtopicId), L.map((l) => l.topicId ?? null), L.map((l) => l.questionId ?? null),
        L.map((l) => l.jenis), L.map((l) => l.levelBefore), L.map((l) => l.levelAfter),
        L.map((l) => l.rrBefore), L.map((l) => l.rrAfter), L.map((l) => l.rrDelta),
        L.map((l) => l.strikeAfter), L.map((l) => l.jumlahSoal),
      ],
    );
  }
  await client.query('UPDATE tryout_sessions SET pemetaan_at = now() WHERE id = $1', [sesi.id]);
  return { diterapkan: true, jumlah_subtopik: calc.subtopicUpdates.length };
}

/** Perubahan pemetaan dari satu sesi, per subtopik, untuk halaman hasil. */
async function pemetaanSesi(client, sessionId) {
  const { rows } = await client.query(
    `SELECT l.subtopic_id AS "subtopicId", l.jenis, l.level_before AS "levelBefore", l.level_after AS "levelAfter",
            l.rr_before AS "rrBefore", l.rr_after AS "rrAfter", l.jumlah_soal AS "jumlahSoal"
       FROM tryout_mastery_log l WHERE l.session_id = $1 ORDER BY l.id`,
    [sessionId],
  );
  if (!rows.length) return [];
  const nama = await client.query(
    `SELECT st.id, st.nama AS subtopik, t.nama AS topik
       FROM subtopics st JOIN topics t ON t.id = st.topic_id WHERE st.id = ANY($1::bigint[])`,
    [[...new Set(rows.map((r) => r.subtopicId))]],
  );
  const n = new Map(nama.rows.map((r) => [String(r.id), r]));
  return ringkasPemetaan(rows).map((s) => ({
    ...s,
    subtopik: n.has(s.subtopic_id) ? n.get(s.subtopic_id).subtopik : null,
    topik: n.has(s.subtopic_id) ? n.get(s.subtopic_id).topik : null,
  }));
}

module.exports = { terapkanPemetaanTo, pemetaanSesi };
