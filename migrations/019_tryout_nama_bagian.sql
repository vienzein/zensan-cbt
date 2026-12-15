-- 019: nama bagian tryout. Satu subtes bank soal bisa dipakai untuk lebih dari satu bagian
-- (mis. PPU dan PBM sama-sama diambil dari Kemampuan Linguistik), jadi tiap bagian boleh punya nama sendiri.
-- Kosong = memakai nama subtes. SUDAH DIJALANKAN di Supabase zensan-cbt-db pada 16 Des 2026.
ALTER TABLE tryout_sections ADD COLUMN IF NOT EXISTS nama VARCHAR(80);
COMMENT ON COLUMN tryout_sections.nama IS 'Nama bagian yang dilihat siswa (mis. PPU). Kosong = nama subtes.';
