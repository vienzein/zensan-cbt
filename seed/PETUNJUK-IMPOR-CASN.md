# Petunjuk impor paket tryout SKD CASN

Alat ini memasukkan soal dari sheet "Bank Soal" ahli-casn ke bank soal Zensan
(rumpun CPNS) dan, bila diminta, menyusun satu **paket tryout draf** yang belum
terlihat siswa.

## Format SKD (KepmenPANRB 674/2026)

| Bagian | Jumlah soal | Penilaian | Nilai ambang |
|---|---|---|---|
| TWK | 30 | 5 per jawaban benar | 65 |
| TIU | 35 | 5 per jawaban benar | 80 |
| TKP | 45 | skor 1–5 per opsi | 166 |

Total 110 soal, satu timer 100 menit, siswa bebas pindah bagian. Lulus bila
ketiga nilai ambang terpenuhi.

## Kolom sheet

Wajib: `ID`, `Subtes`, `Subkomponen`, `Topik`, `Tingkat Kesulitan`, `Soal`,
`Opsi A`–`Opsi E`, `Kunci (TWK/TIU)`, `Skor A (TKP)`–`Skor E (TKP)`, `Pembahasan`.

Aturan isi:
- `ID` unik. `Subtes` diisi TWK, TIU, atau TKP.
- `Tingkat Kesulitan`: Mudah, Sedang, atau Sulit.
- Kelima opsi wajib terisi.
- TWK/TIU: `Kunci` diisi A–E, kolom Skor dikosongkan.
- TKP: skor 1, 2, 3, 4, 5 masing-masing dipakai tepat sekali. Kunci boleh kosong;
  kalau diisi, harus opsi yang berskor 5.

Kolom tambahan (opsional, tapi disarankan):
- `Paket`: kode paket, misalnya `TO-1`. Baris dengan kode yang sama menjadi satu
  paket, urut sesuai sheet.
- `Topik Zensan` dan `Subtopik Zensan`: nama topik/subtopik persis seperti di
  aplikasi. Tanpa kolom ini, alat mencocokkan dari `Subkomponen`/`Topik` dan
  menandai yang hanya perkiraan.

## Cara pakai

1. Unduh sheet "Bank Soal" sebagai CSV.
2. Cek dulu (tidak menulis apa pun):
   ```
   npm run impor:paket-casn -- bank-soal.csv --paket=TO-1 --nama="Tryout SKD 1"
   ```
3. Kalau tidak ada galat, ulangi dengan `--tulis`.
4. Buka Admin → Tryout, periksa paket draf, lalu terbitkan.

Pilihan lain:
- `--uji`: susun paket walau jumlah soal belum 30/35/45 (tanpa nilai ambang),
  untuk uji coba saja.
- `--gratis`: paket bisa diikuti tanpa program berbayar.

Soal yang sudah ada di bank (topik dan teks sama) dipakai ulang; skor TKP-nya
ditambahkan bila belum ada.
