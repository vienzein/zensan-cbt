-- Tryout paket: paket tetap yang dibuat admin, terdiri dari beberapa bagian (subtes) dengan timer sendiri.
-- Soal tiap bagian dipilih sekali saat paket disusun, jadi semua peserta mengerjakan soal yang sama.
-- Sesi siswa disimpan di tabel sendiri supaya tidak memengaruhi RR, streak, dan jatah drill.
BEGIN;

CREATE TABLE tryout_packages (
    id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    curriculum_group_id  BIGINT       NOT NULL REFERENCES curriculum_groups(id) ON DELETE RESTRICT,
    nama                 VARCHAR(160) NOT NULL,
    deskripsi            TEXT         NOT NULL DEFAULT '',
    program_kode         VARCHAR(30)  NOT NULL DEFAULT 'tryout' REFERENCES programs(kode),
    is_gratis            BOOLEAN      NOT NULL DEFAULT FALSE,   -- true = boleh dikerjakan siapa saja tanpa akses program
    status               VARCHAR(10)  NOT NULL DEFAULT 'draf' CHECK (status IN ('draf', 'terbit', 'arsip')),
    dibuat_oleh          UUID         REFERENCES students(id) ON DELETE SET NULL,
    created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_tryout_packages_status ON tryout_packages(status, curriculum_group_id);

CREATE TABLE tryout_sections (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    package_id    BIGINT   NOT NULL REFERENCES tryout_packages(id) ON DELETE CASCADE,
    urutan        SMALLINT NOT NULL CHECK (urutan > 0),
    subject_id    BIGINT   NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
    jumlah_soal   SMALLINT NOT NULL CHECK (jumlah_soal BETWEEN 1 AND 200),
    durasi_menit  SMALLINT NOT NULL CHECK (durasi_menit BETWEEN 1 AND 240),
    UNIQUE (package_id, urutan)
);

CREATE TABLE tryout_section_questions (
    section_id   BIGINT   NOT NULL REFERENCES tryout_sections(id) ON DELETE CASCADE,
    question_id  BIGINT   NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
    urutan       SMALLINT NOT NULL CHECK (urutan > 0),
    PRIMARY KEY (section_id, question_id),
    UNIQUE (section_id, urutan)
);
CREATE INDEX idx_tryout_section_questions_question ON tryout_section_questions(question_id);

CREATE TABLE tryout_sessions (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id       BIGINT      NOT NULL REFERENCES tryout_packages(id) ON DELETE RESTRICT,
    student_id       UUID        NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    status           VARCHAR(10) NOT NULL DEFAULT 'berlangsung' CHECK (status IN ('berlangsung', 'selesai')),
    bagian_aktif     SMALLINT    NOT NULL DEFAULT 1,            -- urutan bagian yang sedang dikerjakan
    bagian_mulai_at  TIMESTAMPTZ NOT NULL DEFAULT now(),        -- awal waktu bagian aktif (dasar timer di server)
    started_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at      TIMESTAMPTZ,
    jumlah_benar     SMALLINT    NOT NULL DEFAULT 0,
    jumlah_salah     SMALLINT    NOT NULL DEFAULT 0,
    jumlah_kosong    SMALLINT    NOT NULL DEFAULT 0
);
-- Satu sesi berjalan per siswa per paket
CREATE UNIQUE INDEX uq_tryout_session_berjalan ON tryout_sessions(student_id, package_id) WHERE status = 'berlangsung';
CREATE INDEX idx_tryout_sessions_student ON tryout_sessions(student_id, started_at DESC);

CREATE TABLE tryout_answers (
    session_id   UUID        NOT NULL REFERENCES tryout_sessions(id) ON DELETE CASCADE,
    question_id  BIGINT      NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
    jawaban      JSONB,
    ragu         BOOLEAN     NOT NULL DEFAULT FALSE,
    is_correct   BOOLEAN,                                       -- diisi server saat sesi selesai
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (session_id, question_id)
);

-- Program tryout (harga 0 = belum ditetapkan; atur harga lewat tab admin Kelas > Program & akses)
INSERT INTO programs (kode, nama, deskripsi, harga_rupiah, durasi_hari, urutan)
VALUES ('tryout', 'Tryout ZenQuest', 'Simulasi ujian lengkap dengan timer per subtes dan pembahasan.', 0, 30, 20)
ON CONFLICT (kode) DO NOTHING;

COMMIT;
