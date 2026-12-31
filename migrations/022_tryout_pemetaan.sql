-- Hasil tryout paket (penilaian IRT) menggeser pemetaan siswa per subtopik. Hanya menambah: tidak ada data
-- yang dihapus atau diubah.
--   * tryout_mastery_log: catatan tiap perubahan level/RR subtopik akibat satu sesi tryout.
--       jenis 'penempatan' = subtopik yang RR-nya masih kosong ditempatkan (question_id NULL)
--       jenis 'geser'      = RR yang sudah jalan digeser oleh satu soal (question_id terisi)
--   * tryout_sessions.pemetaan_at: kapan pemetaan dari sesi ini diterapkan (NULL = belum / tidak berlaku).
BEGIN;

CREATE TABLE IF NOT EXISTS tryout_mastery_log (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id    UUID        NOT NULL REFERENCES tryout_sessions(id) ON DELETE CASCADE,
    student_id    UUID        NOT NULL,
    subtopic_id   BIGINT      NOT NULL REFERENCES subtopics(id),
    topic_id      BIGINT,
    question_id   BIGINT      REFERENCES questions(id),
    jenis         VARCHAR(12) NOT NULL CHECK (jenis IN ('penempatan', 'geser')),
    level_before  SMALLINT    NOT NULL,
    level_after   SMALLINT    NOT NULL,
    rr_before     SMALLINT    NOT NULL,
    rr_after      SMALLINT    NOT NULL,
    rr_delta      SMALLINT,
    strike_after  SMALLINT    NOT NULL DEFAULT 0,
    jumlah_soal   SMALLINT    NOT NULL DEFAULT 1,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tryout_mastery_log_session ON tryout_mastery_log(session_id);
CREATE INDEX IF NOT EXISTS idx_tryout_mastery_log_siswa ON tryout_mastery_log(student_id, subtopic_id);
-- Sama seperti tabel lain: RLS aktif tanpa kebijakan, aplikasi mengakses lewat service_role di server.
ALTER TABLE tryout_mastery_log ENABLE ROW LEVEL SECURITY;

ALTER TABLE tryout_sessions ADD COLUMN IF NOT EXISTS pemetaan_at TIMESTAMPTZ;
COMMENT ON COLUMN tryout_sessions.pemetaan_at IS
  'Kapan hasil sesi ini menggeser pemetaan (student_mastery). NULL = belum diterapkan atau paket tanpa IRT.';

COMMIT;
