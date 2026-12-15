import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { Galat } from '../components/Dasar.jsx';
import TeksSoal from '../components/TeksSoal.jsx';
import Rumus from '../components/Rumus.jsx';

// Mengerjakan tryout: timer per bagian (dihitung server), bebas pindah soal di bagian aktif, tanda ragu-ragu.
// Jawaban disimpan otomatis setiap diubah. Bagian yang waktunya habis ditutup server dan pindah otomatis.
// Mode gabungan (format SKD CASN): satu timer untuk seluruh paket dan bebas pindah antarbagian.

const dua = (n) => String(n).padStart(2, '0');
const jam = (d) => `${dua(Math.floor(d / 60))}:${dua(d % 60)}`;

// Jawaban kosong bila tak ada isi
const terisi = (j) => !(j === null || j === undefined || j === '' || (Array.isArray(j) && !j.length));

export default function TryoutKerjakan({ awal, onSelesai, onKeluar }) {
  const [sesi, setSesi] = useState(awal);
  const [idx, setIdx] = useState(0);
  const [sisa, setSisa] = useState(awal.sisa_detik);
  const [galat, setGalat] = useState('');
  const [konfirmasi, setKonfirmasi] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [tersimpan, setTersimpan] = useState(true);
  const [putaran, setPutaran] = useState(0); // naik tiap sinkron dari server agar hitung mundur dimulai ulang
  const akhir = useRef(Date.now() + awal.sisa_detik * 1000); // waktu habis bagian aktif di jam perangkat
  const sid = sesi.session_id;

  const terapkan = useCallback((s) => {
    if (s.status === 'selesai') return onSelesai(s.session_id);
    setSesi(s);
    setIdx(0);
    setKonfirmasi(false);
    akhir.current = Date.now() + s.sisa_detik * 1000;
    setSisa(s.sisa_detik);
    setPutaran((n) => n + 1);
    return undefined;
  }, [onSelesai]);

  // Hitung mundur; saat 0, minta server menggeser bagian (server yang menentukan, bukan jam perangkat).
  useEffect(() => {
    const t = setInterval(() => {
      const d = Math.max(0, Math.ceil((akhir.current - Date.now()) / 1000));
      setSisa(d);
      if (d === 0) {
        clearInterval(t);
        api.tryoutSesi(sid).then(terapkan).catch((e) => setGalat(e.message));
      }
    }, 500);
    return () => clearInterval(t);
  }, [sid, putaran, terapkan]);

  const gabungan = sesi.mode_waktu === 'gabungan';
  const soal = sesi.soal;
  const q = soal[idx];
  // Di mode gabungan peta soal menampilkan bagian dari soal yang sedang dibuka; nomor dihitung per bagian.
  const bagianLihat = gabungan ? q.bagian : sesi.bagian_aktif;
  const petaSoal = soal.map((x, i) => ({ x, i })).filter(({ x }) => !gabungan || x.bagian === bagianLihat);
  const nomor = gabungan ? petaSoal.findIndex(({ i }) => i === idx) + 1 : idx + 1;
  const pertamaDi = (urutan) => soal.findIndex((x) => x.bagian === urutan);
  const opsi = Array.isArray(q.opsi_jawaban) ? q.opsi_jawaban : [];
  const kompleks = q.tipe_soal === 'pilihan_ganda_kompleks';

  async function simpan(question, jawaban, ragu) {
    setSesi((s) => ({ ...s, soal: s.soal.map((x) => (x.question_id === question ? { ...x, jawaban, ragu } : x)) }));
    setTersimpan(false);
    try {
      const r = await api.tryoutJawab(sid, { question_id: String(question), jawaban, ragu });
      if (r.sisa_detik !== undefined) akhir.current = Date.now() + r.sisa_detik * 1000;
      setTersimpan(true);
      setGalat('');
    } catch (e) {
      if (e.code === 'SESI_SUDAH_SELESAI') onSelesai(sid);
      else setGalat(`Jawaban belum tersimpan: ${e.message}`);
    }
  }

  const pilih = (kode) => {
    if (kompleks) {
      const sekarang = Array.isArray(q.jawaban) ? q.jawaban : [];
      const baru = sekarang.includes(kode) ? sekarang.filter((k) => k !== kode) : [...sekarang, kode];
      simpan(q.question_id, baru.length ? baru : null, q.ragu);
    } else {
      simpan(q.question_id, q.jawaban === kode ? null : kode, q.ragu);
    }
  };

  async function selesaiBagian() {
    setSibuk(true);
    try {
      terapkan(await api.tryoutSelesaiBagian(sid));
    } catch (e) {
      setGalat(e.message);
    }
    setSibuk(false);
  }

  const bagianAktif = sesi.bagian.find((b) => b.urutan === bagianLihat) || sesi.bagian[0];
  const terakhir = gabungan || sesi.bagian_aktif === sesi.jumlah_bagian;
  const kosong = soal.filter((x) => !terisi(x.jawaban)).length;
  const genting = sisa <= 60;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-6 pb-6 lg:max-w-3xl">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs text-redup">{sesi.paket.nama} · bagian {bagianLihat}/{sesi.jumlah_bagian}{gabungan ? ' · satu timer' : ''}</p>
          <p className="truncate font-extrabold">{bagianAktif.subtes}</p>
        </div>
        <span className={`rounded-full px-3 py-1.5 text-sm font-extrabold tabular-nums ${genting ? 'bg-bahaya/20 text-bahaya' : 'bg-card-2 text-aksen'}`}>
          {jam(sisa)}
        </span>
      </header>

      {gabungan && (
        <div className="mt-4 flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Bagian">
          {sesi.bagian.map((b) => {
            const isi = soal.filter((x) => x.bagian === b.urutan);
            const dijawab = isi.filter((x) => terisi(x.jawaban)).length;
            return (
              <button key={b.urutan} role="tab" aria-selected={b.urutan === bagianLihat}
                onClick={() => { const j = pertamaDi(b.urutan); if (j >= 0) setIdx(j); }}
                className={`shrink-0 rounded-xl border px-3 py-2 text-xs font-bold ${b.urutan === bagianLihat ? 'border-aksen bg-card-2' : 'border-line'}`}>
                {b.subtes} <span className="text-redup">{dijawab}/{isi.length}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-1.5" aria-label="Peta soal">
        {petaSoal.map(({ x, i }, n) => (
          <button
            key={x.question_id}
            onClick={() => setIdx(i)}
            className={`grid h-9 w-9 place-items-center rounded-lg border text-xs font-bold ${
              i === idx ? 'border-aksen ring-2 ring-aksen/40' : 'border-line'
            } ${x.ragu ? 'bg-emas text-bg' : terisi(x.jawaban) ? 'bg-lime text-bg' : 'bg-card-2 text-redup'}`}
          >
            {n + 1}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-redup">Hijau = terjawab · Kuning = ragu-ragu · Abu = belum dijawab</p>

      <section className="mt-4 flex-1">
        <div className="rounded-[20px] border border-line bg-card p-[19px]">
          <p className="mb-2 text-xs font-semibold text-redup">Soal {nomor} dari {petaSoal.length}{kompleks ? ' · pilih semua yang benar' : ''}</p>
          <TeksSoal teks={q.soal_teks} className="text-[19px] leading-[1.5] font-bold" />
          {q.soal_gambar_url && (
            // Gambar figural memuat soal dan kelima pilihan: tampil cukup besar, ketuk untuk ukuran penuh.
            <a href={q.soal_gambar_url} target="_blank" rel="noreferrer" title="Buka gambar ukuran penuh">
              <img src={q.soal_gambar_url} alt="Gambar soal" className="mt-4 max-h-[28rem] w-full rounded-2xl object-contain" />
            </a>
          )}
          <div className="mt-5 space-y-[11px]" role="group" aria-label="Pilihan jawaban">
            {opsi.length > 0 ? (
              opsi.map((o) => {
                const aktif = kompleks ? Array.isArray(q.jawaban) && q.jawaban.includes(o.kode) : q.jawaban === o.kode;
                return (
                  <button
                    key={o.kode}
                    onClick={() => pilih(o.kode)}
                    className={`flex min-h-[57px] w-full items-center gap-3 rounded-[13px] border px-[15px] py-[13px] text-left font-bold transition active:scale-[0.99] ${
                      aktif ? 'border-lime bg-card-2' : 'border-line bg-card-2'
                    }`}
                  >
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-sm font-bold ${aktif ? 'bg-lime text-bg' : 'bg-card text-aksen'}`}>{o.kode}</span>
                    <span><Rumus teks={o.teks} /></span>
                  </button>
                );
              })
            ) : (
              <input
                defaultValue={typeof q.jawaban === 'string' ? q.jawaban : ''}
                key={q.question_id}
                onBlur={(e) => { const v = e.target.value.trim(); if (v !== (q.jawaban || '')) simpan(q.question_id, v || null, q.ragu); }}
                placeholder="Ketik jawaban"
                className="w-full rounded-[13px] border border-line bg-card-2 px-4 py-3.5 outline-none focus:border-lime"
              />
            )}
          </div>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={q.ragu} onChange={(e) => simpan(q.question_id, q.jawaban ?? null, e.target.checked)} />
          Tandai ragu-ragu
        </label>
        <p className="mt-1 text-[11px] text-redup">{tersimpan ? 'Jawaban tersimpan otomatis' : 'Menyimpan…'}</p>
      </section>

      {galat && <div className="mt-3"><Galat pesan={galat} /></div>}

      {konfirmasi && (
        <div className="mt-4 rounded-2xl border border-emas/50 bg-card p-4">
          <p className="font-bold">{terakhir ? 'Selesaikan tryout?' : `Selesaikan bagian ${bagianAktif.subtes}?`}</p>
          <p className="mt-1 text-sm text-redup">
            {kosong > 0 ? `Masih ${kosong} soal belum dijawab. ` : ''}
            {gabungan ? 'Setelah ini jawaban tidak bisa diubah lagi.' : 'Setelah ini kamu tidak bisa kembali ke bagian ini.'}
          </p>
          <div className="mt-3 flex gap-2">
            <button disabled={sibuk} onClick={selesaiBagian} className="flex-1 rounded-xl bg-lime py-2.5 text-sm font-bold text-bg disabled:opacity-50">{sibuk ? 'Memproses…' : 'Ya, selesaikan'}</button>
            <button onClick={() => setKonfirmasi(false)} className="rounded-xl border border-line px-4 py-2.5 text-sm font-bold">Batal</button>
          </div>
        </div>
      )}

      <footer className="sticky bottom-0 mt-5 flex gap-2 bg-bg pt-3 pb-2">
        <button disabled={idx === 0} onClick={() => setIdx(idx - 1)} className="min-h-[50px] rounded-[13px] border border-line bg-card-2 px-5 text-sm font-extrabold disabled:opacity-40">←</button>
        {idx < soal.length - 1 ? (
          <button onClick={() => setIdx(idx + 1)} className="min-h-[50px] flex-1 rounded-[13px] bg-lime text-sm font-extrabold text-bg">Berikutnya →</button>
        ) : (
          <button onClick={() => setKonfirmasi(true)} className="min-h-[50px] flex-1 rounded-[13px] bg-lime text-sm font-extrabold text-bg">
            {terakhir ? 'Selesai tryout' : 'Selesai bagian ini'}
          </button>
        )}
        <button onClick={onKeluar} className="min-h-[50px] rounded-[13px] border border-line bg-card-2 px-4 text-xs font-bold text-redup" title="Keluar sementara; timer tetap berjalan">Keluar</button>
      </footer>
    </div>
  );
}
