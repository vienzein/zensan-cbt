import { useState } from 'react';
import { api } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import { Layar, Logo, Galat } from '../components/Dasar.jsx';
import HalamanHukum from '../components/HalamanHukum.jsx';

// Layar sekali jalan untuk akun yang belum menyetujui Syarat & Ketentuan versi terbaru
// (akun lama, atau dokumen berubah). Tidak bisa dilewati: pilihannya setuju atau keluar.
export default function GerbangSyarat({ versi, onSelesai }) {
  const [centang, setCentang] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');
  const [baca, setBaca] = useState(null);

  if (baca) return <HalamanHukum jenis={baca} onKembali={() => setBaca(null)} onGanti={setBaca} />;

  async function lanjut() {
    setSibuk(true);
    setGalat('');
    try {
      await api.setujuiSyarat(versi);
      onSelesai();
    } catch (e) {
      setGalat(e.message);
      setSibuk(false);
    }
  }

  return (
    <Layar>
      <div className="flex flex-1 flex-col justify-center">
        <Logo className="mx-auto h-14" />
        <h1 className="mt-8 text-center text-2xl font-extrabold">Satu langkah lagi</h1>
        <p className="mt-2 text-center text-sm text-redup">
          Sebelum melanjutkan, baca dan setujui Syarat &amp; Ketentuan dan Kebijakan Privasi kami.
        </p>
        <label className="mt-6 flex items-start gap-3 rounded-2xl border border-line bg-card p-4 text-sm">
          <input
            type="checkbox"
            checked={centang}
            onChange={(e) => setCentang(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0"
          />
          <span>
            Saya sudah membaca dan menyetujui{' '}
            <button type="button" onClick={() => setBaca('syarat')} className="font-semibold text-aksen underline">
              Syarat &amp; Ketentuan
            </button>{' '}
            dan{' '}
            <button type="button" onClick={() => setBaca('privasi')} className="font-semibold text-aksen underline">
              Kebijakan Privasi
            </button>
            .
          </span>
        </label>
        {galat && <div className="mt-3"><Galat pesan={galat} /></div>}
        <button
          onClick={lanjut}
          disabled={!centang || sibuk}
          className="mt-4 w-full rounded-2xl bg-lime py-3.5 font-bold text-bg disabled:opacity-50"
        >
          {sibuk ? 'Memproses…' : 'Setuju dan lanjutkan'}
        </button>
        <button onClick={() => supabase.auth.signOut()} className="mt-5 text-center text-sm text-redup underline">
          Keluar
        </button>
      </div>
    </Layar>
  );
}
