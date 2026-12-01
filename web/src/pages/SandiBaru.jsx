import { useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { Layar, Logo, Galat } from '../components/Dasar.jsx';

// Muncul setelah siswa membuka tautan atur ulang kata sandi dari email.
export default function SandiBaru({ onSelesai }) {
  const [sandi, setSandi] = useState('');
  const [ulang, setUlang] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');

  async function simpan(e) {
    e.preventDefault();
    if (sandi !== ulang) return setGalat('Kata sandi dan ulangannya tidak sama.');
    setSibuk(true);
    setGalat('');
    const { error } = await supabase.auth.updateUser({ password: sandi });
    setSibuk(false);
    if (error) return setGalat(error.message);
    window.history.replaceState(null, '', window.location.pathname);
    return onSelesai();
  }

  return (
    <Layar>
      <div className="flex flex-1 flex-col justify-center">
        <Logo className="mx-auto h-14" />
        <h1 className="mt-8 text-center text-2xl font-extrabold">Buat kata sandi baru</h1>
        <p className="mt-1 text-center text-sm text-redup">Minimal 6 karakter. Setelah disimpan, kamu langsung masuk.</p>
        <form onSubmit={simpan} className="mt-8 space-y-3">
          <input
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            placeholder="Kata sandi baru"
            value={sandi}
            onChange={(e) => setSandi(e.target.value)}
            className="w-full rounded-2xl border border-line bg-card px-4 py-3.5 outline-none focus:border-aksen"
          />
          <input
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            placeholder="Ulangi kata sandi baru"
            value={ulang}
            onChange={(e) => setUlang(e.target.value)}
            className="w-full rounded-2xl border border-line bg-card px-4 py-3.5 outline-none focus:border-aksen"
          />
          {galat && <Galat pesan={galat} />}
          <button type="submit" disabled={sibuk} className="w-full rounded-2xl bg-lime py-3.5 font-bold text-bg disabled:opacity-60">
            {sibuk ? 'Menyimpan…' : 'Simpan kata sandi'}
          </button>
        </form>
      </div>
    </Layar>
  );
}
