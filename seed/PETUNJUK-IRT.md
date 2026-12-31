# Penilaian IRT ala UTBK (tryout SNBT)

## Cara kerjanya
- Bagian tryout dengan penilaian **"Nilai UTBK 200–900 (IRT, SNBT)"** (`tryout_sections.penilaian = 'irt'`) dinilai dengan model IRT.
- Tahap awal: model Rasch. Semua soal `a = 1`; kesulitan `b` dari level soal: L1 −1,5 · L2 −0,5 · L3 +0,5 · L4 +1,5.
  Bila `questions.irt_a` / `irt_b` sudah terisi (hasil kalibrasi), nilai itu yang dipakai.
- Kemampuan (theta) per subtes ditaksir dengan EAP, prior normal baku. Soal kosong dihitung salah.
- Nilai subtes = 500 + 100 × theta, dibulatkan, dibatasi 200 sampai 900. Nilai akhir = rata-rata nilai subtes IRT.
- Disimpan saat sesi selesai: `tryout_session_scores` (theta, galat baku, nilai per bagian) dan `tryout_sessions.nilai_akhir`.
  Halaman hasil memakai nilai tersimpan, jadi nilai siswa tidak berubah setelah kalibrasi ulang.
- Tryout CASN tidak terpengaruh (penilaian `poin` / `skor_opsi` tetap aturan BKN).

## Catatan model Rasch
Dengan `a = 1` untuk semua soal, di **satu subtes yang sama** jumlah benar yang sama selalu menghasilkan nilai yang sama,
apa pun soal yang benar. Perbedaan tingkat kesulitan terasa antarsubtes dan antarpaket. Setelah kalibrasi 2PL mengisi
daya beda (`irt_a`) yang berbeda-beda, soal mana yang benar mulai ikut berpengaruh.

Contoh dengan paket Tryout SNBT 1 (label level saat ini, tanpa L4):
- PU (30 soal): 0 benar = 211, 15 = 472, 30 = 743
- PPU (20 soal): 0 = 246, 10 = 467, 20 = 703
- PK (20 soal): 0 = 267, 10 = 492, 20 = 721

## Kalibrasi ulang (jalankan nanti, bila tiap soal sudah punya sekitar 200 jawaban)
```
npm run kalibrasi:irt                      # pratinjau saja, tidak mengubah database
npm run kalibrasi:irt -- --minimal=150     # ganti batas minimum jawaban per soal
npm run kalibrasi:irt -- --model=rasch     # hanya kesulitan
npm run kalibrasi:irt -- --tulis           # simpan irt_a dan irt_b ke tabel questions
```
Metode: marginal maximum likelihood dengan EM (Bock-Aitkin), prior lemah b ~ N(b dari level, 1), log a ~ N(0, 0,5).
Soal di bawah batas minimum tidak diubah dan menjadi jangkar skala.

Mengembalikan ke nilai dari level (di SQL Editor): `UPDATE questions SET irt_a = NULL, irt_b = NULL WHERE id IN (...);`

## Mengaktifkan IRT di sebuah paket
Admin → Tryout → ubah paket draf → Penilaian tiap bagian: "Nilai UTBK 200–900 (IRT, SNBT)".
Berpindah antara "Jumlah benar" dan IRT tidak menghapus soal yang sudah tersusun.

## Hasil TO menggeser pemetaan (migrasi 022)

Saat sesi tryout ber-IRT ditutup, jawaban per soal menggeser `student_mastery` per subtopik (paket CASN tidak ikut).
Angka ada di `src/config/rr.js` (TO_*), logikanya di `src/services/tryoutPemetaan.js`.

- Subtopik yang tidak ada di TO, dan soal yang kosong, tidak mengubah apa pun.
- RR masih kosong (belum pernah dijawab, belum dikalibrasi) -> penempatan. Posisi 0-300 = (level - 1) x 100 + RR.
  Dari jawaban: level tertinggi yang benar, RR 50 (tidak ada yang benar = L1 RR 0). Dari subtes: nilai IRT - 350
  (nilai 500 = L2 RR 50). Bobot jawaban n/(n+1), n = soal subtopik itu yang dijawab.
- RR sudah jalan -> geser per soal, 2x drill menurut jarak level soal vs level siswa:
  di atas +30 / -2, selevel +20 / -4, di bawah +10 / -8 (poin_reward 10). Soal multi-subtopik: benar penuh ke tiap
  subtopik, salah dibagi rata. Strike, turun/naik level, dan gerbang Level 3 sama dengan drill; tanpa cooldown.
- Tiap perubahan dicatat di `tryout_mastery_log`; `tryout_sessions.pemetaan_at` menandai sesi yang sudah diterapkan.
  Halaman hasil menampilkan ringkasannya (`pemetaan` di GET /api/tryout-paket/sesi/:sid/hasil).
- Sesi yang selesai sebelum fitur ini tidak diproses ulang.
