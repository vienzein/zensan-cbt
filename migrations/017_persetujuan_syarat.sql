-- Persetujuan Syarat & Ketentuan dan Kebijakan Privasi.
-- syarat_versi = versi dokumen yang terakhir disetujui siswa (cocok dengan src/config/syarat.js).
-- Akun lama bernilai NULL, jadi diminta menyetujui sekali saat login berikutnya.
ALTER TABLE students
  ADD COLUMN IF NOT EXISTS syarat_versi text,
  ADD COLUMN IF NOT EXISTS syarat_disetujui_pada timestamptz;
