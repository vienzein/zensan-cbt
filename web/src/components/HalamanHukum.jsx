import { Layar } from './Dasar.jsx';
import { SYARAT, PRIVASI, TERAKHIR_DIPERBARUI } from '../lib/hukum.js';

const DOKUMEN = {
  syarat: { judul: 'Syarat & Ketentuan', bagian: SYARAT },
  privasi: { judul: 'Kebijakan Privasi', bagian: PRIVASI },
};

// Halaman baca dokumen hukum. jenis: 'syarat' | 'privasi'. Dipakai sebelum dan sesudah login.
export default function HalamanHukum({ jenis, onKembali, onGanti }) {
  const d = DOKUMEN[jenis] || DOKUMEN.syarat;
  const lain = jenis === 'privasi' ? 'syarat' : 'privasi';
  return (
    <Layar>
      <div className="flex-1 pb-8">
        <button onClick={onKembali} className="text-sm font-semibold text-aksen">
          ← Kembali
        </button>
        <h1 className="mt-4 text-2xl font-extrabold">{d.judul}</h1>
        <p className="mt-1 text-xs text-redup">Terakhir diperbarui {TERAKHIR_DIPERBARUI}</p>
        <div className="mt-5 space-y-5">
          {d.bagian.map((b) => (
            <section key={b.judul}>
              <h2 className="font-bold">{b.judul}</h2>
              {b.isi.map((p, i) => (
                <p key={i} className="mt-1.5 text-sm leading-relaxed text-redup">
                  {p}
                </p>
              ))}
            </section>
          ))}
        </div>
        {onGanti && (
          <button onClick={() => onGanti(lain)} className="mt-6 text-sm font-semibold text-aksen">
            Baca juga: {DOKUMEN[lain].judul}
          </button>
        )}
      </div>
    </Layar>
  );
}
