-- Tryout format SKD CASN (KepmenPANRB 674/2026): TWK dan TIU bernilai 5 per jawaban benar, TKP bernilai 1-5
-- per opsi, ambang batas per subtes, dan satu timer untuk seluruh paket dengan bebas pindah antarsubtes.
BEGIN;

-- Skor tiap opsi untuk soal yang dinilai per opsi (TKP), mis. {"A":3,"B":5,"C":1,"D":4,"E":2}.
-- Disimpan terpisah dari opsi_jawaban supaya tidak ikut terkirim ke siswa saat mengerjakan.
ALTER TABLE questions ADD COLUMN IF NOT EXISTS skor_opsi JSONB;
ALTER TABLE questions DROP CONSTRAINT IF EXISTS chk_questions_skor_opsi;
ALTER TABLE questions ADD CONSTRAINT chk_questions_skor_opsi
  CHECK (skor_opsi IS NULL OR jsonb_typeof(skor_opsi) = 'object');
COMMENT ON COLUMN questions.skor_opsi IS 'Skor per opsi (TKP SKD): objek {kode_opsi: 1-5}, tiap skor dipakai sekali. NULL untuk soal benar/salah.';

-- Cara timer paket: per_bagian (lama) atau gabungan (satu timer sepanjang jumlah durasi bagian, bebas pindah bagian).
ALTER TABLE tryout_packages ADD COLUMN IF NOT EXISTS mode_waktu VARCHAR(12) NOT NULL DEFAULT 'per_bagian';
ALTER TABLE tryout_packages DROP CONSTRAINT IF EXISTS chk_tryout_packages_mode_waktu;
ALTER TABLE tryout_packages ADD CONSTRAINT chk_tryout_packages_mode_waktu CHECK (mode_waktu IN ('per_bagian', 'gabungan'));

-- Cara menilai tiap bagian dan nilai ambangnya.
ALTER TABLE tryout_sections ADD COLUMN IF NOT EXISTS penilaian VARCHAR(10) NOT NULL DEFAULT 'benar';
ALTER TABLE tryout_sections DROP CONSTRAINT IF EXISTS chk_tryout_sections_penilaian;
ALTER TABLE tryout_sections ADD CONSTRAINT chk_tryout_sections_penilaian CHECK (penilaian IN ('benar', 'poin', 'skor_opsi'));
ALTER TABLE tryout_sections ADD COLUMN IF NOT EXISTS nilai_ambang SMALLINT CHECK (nilai_ambang IS NULL OR nilai_ambang >= 0);
COMMENT ON COLUMN tryout_sections.penilaian IS 'benar = hitung benar saja; poin = 5 per benar (TWK/TIU); skor_opsi = 1-5 per opsi (TKP)';
COMMENT ON COLUMN tryout_sections.nilai_ambang IS 'Nilai ambang batas bagian (mis. TWK 65, TIU 80, TKP 166). NULL = tanpa ambang.';

-- Skor yang didapat per jawaban dan per sesi (diisi server saat sesi selesai).
ALTER TABLE tryout_answers ADD COLUMN IF NOT EXISTS skor SMALLINT;
ALTER TABLE tryout_sessions ADD COLUMN IF NOT EXISTS skor_total SMALLINT;
ALTER TABLE tryout_sessions ADD COLUMN IF NOT EXISTS lulus BOOLEAN;

COMMIT;
