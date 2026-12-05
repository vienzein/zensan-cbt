import { Fragment, useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { pecahRumus } from '../lib/rumus.js';

function ubah(isi, blok) {
  try {
    return katex.renderToString(isi, {
      displayMode: blok,
      throwOnError: false, // rumus salah tulis tampil merah, bukan membuat halaman galat
      strict: 'ignore',
      trust: false,
      output: 'htmlAndMathml',
    });
  } catch {
    return null;
  }
}

// Menampilkan teks yang boleh memuat rumus LaTeX: $...$ (sebaris) dan $$...$$ (satu baris sendiri).
// Teks tanpa rumus tampil apa adanya.
export default function Rumus({ teks }) {
  const bagian = useMemo(() => pecahRumus(teks), [teks]);
  return (
    <>
      {bagian.map((b, i) => {
        if (b.jenis === 'teks') return <Fragment key={i}>{b.isi}</Fragment>;
        const html = ubah(b.isi, b.blok);
        if (html === null) return <Fragment key={i}>{b.blok ? `$$${b.isi}$$` : `$${b.isi}$`}</Fragment>;
        return (
          <span
            key={i}
            className={b.blok ? 'my-2 block overflow-x-auto' : undefined}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </>
  );
}
