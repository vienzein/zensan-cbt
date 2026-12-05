// Memecah teks menjadi bagian teks biasa dan rumus LaTeX.
//   $...$   rumus sebaris           (mis. $\frac{a}{b}$)
//   $$...$$ rumus satu baris sendiri
//   \$      tanda dolar biasa (bukan rumus)
// Aturan agar tanda dolar biasa (mis. "$5 dan $10") tidak salah dianggap rumus:
//   - setelah $ pembuka tidak boleh spasi;
//   - sebelum $ penutup tidak boleh spasi;
//   - $ penutup tidak boleh langsung diikuti angka.
// Rumus yang tidak ditutup dibiarkan sebagai teks biasa.

const GARIS_MIRING_DOLAR = '\u0000DOLAR\u0000';

export function pecahRumus(teks) {
  const sumber = String(teks ?? '').replace(/\\\$/g, GARIS_MIRING_DOLAR);
  const bagian = [];
  let buf = '';
  let i = 0;

  const keluarkanTeks = () => {
    if (buf) bagian.push({ jenis: 'teks', isi: buf.split(GARIS_MIRING_DOLAR).join('$') });
    buf = '';
  };

  while (i < sumber.length) {
    if (sumber[i] !== '$') {
      buf += sumber[i];
      i += 1;
      continue;
    }

    // $$ ... $$ (blok)
    if (sumber[i + 1] === '$') {
      const tutup = sumber.indexOf('$$', i + 2);
      if (tutup > i + 2) {
        const isi = sumber.slice(i + 2, tutup).trim();
        if (isi) {
          keluarkanTeks();
          bagian.push({ jenis: 'rumus', isi: isi.split(GARIS_MIRING_DOLAR).join('\\$'), blok: true });
          i = tutup + 2;
          continue;
        }
      }
      buf += '$$';
      i += 2;
      continue;
    }

    // $ ... $ (sebaris)
    const awal = i + 1;
    let tutup = -1;
    if (awal < sumber.length && !/\s/.test(sumber[awal])) {
      for (let j = awal; j < sumber.length; j += 1) {
        if (sumber[j] === '\n') break; // rumus sebaris tidak melewati baris baru
        if (sumber[j] !== '$') continue;
        const sebelum = sumber[j - 1];
        const sesudah = sumber[j + 1];
        if (/\s/.test(sebelum)) continue;
        if (sesudah !== undefined && /[0-9]/.test(sesudah)) continue;
        tutup = j;
        break;
      }
    }
    if (tutup > awal) {
      keluarkanTeks();
      bagian.push({ jenis: 'rumus', isi: sumber.slice(awal, tutup).split(GARIS_MIRING_DOLAR).join('\\$'), blok: false });
      i = tutup + 1;
    } else {
      buf += '$';
      i += 1;
    }
  }
  keluarkanTeks();
  return bagian;
}

/** True bila teks memuat setidaknya satu rumus. */
export function adaRumus(teks) {
  return pecahRumus(teks).some((b) => b.jenis === 'rumus');
}
