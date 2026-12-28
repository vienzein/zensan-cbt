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
