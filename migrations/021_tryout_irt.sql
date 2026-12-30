-- Penilaian IRT ala UTBK untuk tryout SNBT. Hanya menambah: tidak ada data yang dihapus atau diubah.
--   * questions.irt_a / irt_b: daya beda dan kesulitan hasil kalibrasi. NULL = belum dikalibrasi; aplikasi lalu
--     memakai a = 1 dan b dari level soal (L1 -1,5; L2 -0,5; L3 +0,5; L4 +1,5).
--   * tryout_sections.penilaian boleh 'irt'.
--   * tryout_session_scores: kemampuan (theta), galat baku, dan nilai 200-900 tiap bagian IRT per sesi.
--   * tryout_sessions.nilai_akhir: rata-rata nilai bagian IRT.
BEGIN;

ALTER TABLE questions ADD COLUMN IF NOT EXISTS irt_a NUMERIC(6,3);
ALTER TABLE questions ADD COLUMN IF NOT EXISTS irt_b NUMERIC(6,3);
ALTER TABLE questions ADD COLUMN IF NOT EXISTS irt_n_kalibrasi INTEGER;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS irt_dikalibrasi_at TIMESTAMPTZ;
ALTER TABLE questions DROP CONSTRAINT IF EXISTS chk_questions_irt;
ALTER TABLE questions ADD CONSTRAINT chk_questions_irt
  CHECK ((irt_a IS NULL OR (irt_a > 0 AND irt_a <= 5)) AND (irt_b IS NULL OR irt_b BETWEEN -6 AND 6));
COMMENT ON COLUMN questions.irt_a IS 'Daya beda IRT hasil kalibrasi. NULL = pakai 1 (Rasch).';
COMMENT ON COLUMN questions.irt_b IS 'Kesulitan IRT hasil kalibrasi. NULL = dari level_soal (L1 -1.5, L2 -0.5, L3 0.5, L4 1.5).';
COMMENT ON COLUMN questions.irt_n_kalibrasi IS 'Jumlah jawaban siswa yang dipakai saat irt_a/irt_b dihitung.';

ALTER TABLE tryout_sections DROP CONSTRAINT IF EXISTS chk_tryout_sections_penilaian;
ALTER TABLE tryout_sections ADD CONSTRAINT chk_tryout_sections_penilaian
  CHECK (penilaian IN ('benar', 'poin', 'skor_opsi', 'irt'));
COMMENT ON COLUMN tryout_sections.penilaian IS
  'benar = hitung benar saja; poin = 5 per benar (TWK/TIU); skor_opsi = 1-5 per opsi (TKP); irt = nilai UTBK 200-900';

CREATE TABLE IF NOT EXISTS tryout_session_scores (
    session_id   UUID         NOT NULL REFERENCES tryout_sessions(id) ON DELETE CASCADE,
    section_id   BIGINT       NOT NULL REFERENCES tryout_sections(id) ON DELETE CASCADE,
    theta        NUMERIC(6,3) NOT NULL,
    se           NUMERIC(6,3) NOT NULL,
    nilai        SMALLINT     NOT NULL CHECK (nilai BETWEEN 0 AND 1000),
    benar        SMALLINT     NOT NULL DEFAULT 0,
    jumlah_soal  SMALLINT     NOT NULL DEFAULT 0,
    dihitung_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (session_id, section_id)
);
CREATE INDEX IF NOT EXISTS idx_tryout_session_scores_section ON tryout_session_scores(section_id);
-- Sama seperti tabel lain: RLS aktif tanpa kebijakan, aplikasi mengakses lewat service_role di server.
ALTER TABLE tryout_session_scores ENABLE ROW LEVEL SECURITY;

ALTER TABLE tryout_sessions ADD COLUMN IF NOT EXISTS nilai_akhir NUMERIC(6,2);
COMMENT ON COLUMN tryout_sessions.nilai_akhir IS 'Rata-rata nilai IRT (200-900) semua bagian ber-penilaian irt. NULL bila paket tanpa IRT.';

COMMIT;
