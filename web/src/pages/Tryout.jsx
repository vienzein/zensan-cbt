import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Memuat, Galat } from '../components/Dasar.jsx';
import TryoutKerjakan from './TryoutKerjakan.jsx';
import TryoutHasil from './TryoutHasil.jsx';

// Siswa: daftar paket tryout, mulai atau lanjut, mengerjakan dengan timer per bagian, lalu hasil.

function KartuPaket({ p, onMulai, onHasil, sibuk }) {
  const berjalan = p.sesi?.status === 'berlangsung';
  const selesai = p.sesi?.status === 'selesai';
  return (
    <li className="rounded-3xl border border-line bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-redup">{p.tes}</span>
        {p.is_gratis ? (
          <span className="rounded-full bg-lime/15 px-2.5 py-1 text-[11px] font-bold text-lime">Gratis</span>
        ) : !p.boleh ? (
          <span className="rounded-full bg-emas/15 px-2.5 py-1 text-[11px] font-bold text-emas">Perlu akses</span>
        ) : null}
      </div>
      <h3 className="mt-2 text-lg font-extrabold leading-tight">{p.nama}</h3>
      {p.deskripsi && <p className="mt-1 text-sm text-redup">{p.deskripsi}</p>}
      <p className="mt-2 text-sm text-redup">
        {p.total_soal} soal · {p.total_menit} menit · {p.bagian.length} bagian
        {p.mode_waktu === 'gabungan' ? ' · satu timer, bebas pindah bagian' : ''}
      </p>
      <ul className="mt-3 space-y-1 text-sm">
        {p.bagian.map((b) => (
          <li key={b.urutan} className="flex justify-between">
            <span>{b.urutan}. {b.subtes}</span>
            <span className="text-redup">{b.jumlah_soal} soal{p.mode_waktu === 'gabungan' ? '' : ` · ${b.durasi_menit} mnt`}</span>
          </li>
        ))}
      </ul>
      {selesai && (
        <p className="mt-3 rounded-xl bg-card-2 px-3 py-2 text-sm">
          {p.sesi.nilai_akhir !== null && p.sesi.nilai_akhir !== undefined ? (
            <>Nilai akhir kamu: <b>{Math.round(p.sesi.nilai_akhir)}</b> · {p.sesi.benar} benar</>
          ) : p.sesi.skor !== null && p.sesi.skor !== undefined ? (
            <>
              Nilai kamu: <b>{p.sesi.skor}</b>
              {p.sesi.lulus === true ? ' · memenuhi nilai ambang' : p.sesi.lulus === false ? ' · belum memenuhi nilai ambang' : ''}
            </>
          ) : (
            <>Nilai kamu: <b>{p.sesi.benar} benar</b>, {p.sesi.salah} salah, {p.sesi.kosong} kosong</>
          )}
        </p>
      )}
      <div className="mt-4 flex gap-2">
        {selesai ? (
          <button onClick={() => onHasil(p.sesi.id)} className="flex-1 rounded-2xl bg-lime py-3 font-bold text-bg">Lihat hasil &amp; pembahasan</button>
        ) : (
          <button disabled={sibuk} onClick={() => onMulai(p.id)} className="flex-1 rounded-2xl bg-lime py-3 font-bold text-bg disabled:opacity-50">
            {berjalan ? 'Lanjutkan' : p.boleh ? 'Mulai tryout' : 'Beli akses'}
          </button>
        )}
      </div>
      {!selesai && !berjalan && p.boleh && (
        <p className="mt-2 text-xs text-redup">Timer berjalan per bagian dan tidak bisa dijeda. Pastikan kamu punya waktu {p.total_menit} menit tanpa gangguan.</p>
      )}
    </li>
  );
}

export default function Tryout({ onKembali }) {
  const [daftar, setDaftar] = useState(null);
  const [galat, setGalat] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const [layar, setLayar] = useState(null); // null | {nama:'kerjakan', sesi} | {nama:'hasil', id}

  const muat = () => {
    setGalat('');
    api.tryoutDaftar().then(setDaftar).catch((e) => setGalat(e.message));
  };
  useEffect(muat, []);

  async function mulai(id) {
    setSibuk(true);
    setGalat('');
    try {
      const sesi = await api.tryoutMulai(id);
      if (sesi.status === 'selesai') setLayar({ nama: 'hasil', id: sesi.session_id });
      else setLayar({ nama: 'kerjakan', sesi });
    } catch (e) {
      // 402 sudah mengarahkan ke halaman bayar lewat peristiwa zq-akses
      if (e.code !== 'AKSES_DIPERLUKAN') setGalat(e.message);
    }
    setSibuk(false);
  }

  if (layar?.nama === 'kerjakan') {
    return (
      <TryoutKerjakan
        awal={layar.sesi}
        onSelesai={(id) => setLayar({ nama: 'hasil', id })}
        onKeluar={() => { setLayar(null); muat(); }}
      />
    );
  }
  if (layar?.nama === 'hasil') {
    return <TryoutHasil id={layar.id} onKembali={() => { setLayar(null); muat(); }} />;
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-6 pb-10 lg:max-w-3xl">
      <button onClick={onKembali} className="self-start text-sm font-bold text-redup">← Kembali ke Home</button>
      <h1 className="mt-4 text-[28px] font-extrabold tracking-tight">Tryout</h1>
      <p className="mt-1 text-sm text-redup">Simulasi ujian lengkap dengan timer per subtes dan pembahasan.</p>
      <div className="mt-5">
        {galat && <Galat pesan={galat} aksi="Coba lagi" onAksi={muat} />}
        {!galat && !daftar && <Memuat />}
        {daftar && !daftar.length && (
          <p className="rounded-2xl border border-line bg-card p-5 text-sm text-redup">Belum ada paket tryout untuk tes yang kamu pilih.</p>
        )}
        {daftar && daftar.length > 0 && (
          <ul className="space-y-4">
            {daftar.map((p) => <KartuPaket key={p.id} p={p} sibuk={sibuk} onMulai={mulai} onHasil={(id) => setLayar({ nama: 'hasil', id })} />)}
          </ul>
        )}
      </div>
    </div>
  );
}
