import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Memuat, Galat, Batang } from '../components/Dasar.jsx';
import TeksSoal from '../components/TeksSoal.jsx';
import Rumus from '../components/Rumus.jsx';

// Hasil tryout: nilai benar/salah/kosong per bagian, lalu tinjauan semua soal dengan pembahasan.

const sama = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const teksJawab = (j) => (Array.isArray(j) ? j.join(', ') : j ?? '');

function Tinjau({ t }) {
  const [buka, setBuka] = useState(false);
  const kosong = t.jawaban_siswa === null || t.jawaban_siswa === undefined || t.jawaban_siswa === '' || (Array.isArray(t.jawaban_siswa) && !t.jawaban_siswa.length);
  let status = kosong ? 'Kosong' : t.is_correct ? 'Benar' : 'Salah';
  let warna = kosong ? 'bg-card-2 text-redup' : t.is_correct ? 'bg-lime/15 text-lime' : 'bg-bahaya/15 text-bahaya';
  const opsi = Array.isArray(t.opsi_jawaban) ? t.opsi_jawaban : [];
  // Soal dengan skor per opsi (TKP) tidak punya benar/salah: tampilkan skor yang didapat dan skor tiap opsi.
  const perOpsi = t.penilaian === 'skor_opsi' && t.skor_opsi;
  if (perOpsi) {
    status = kosong ? 'Kosong' : `Skor ${t.skor}`;
    warna = kosong ? 'bg-card-2 text-redup' : t.skor >= 4 ? 'bg-lime/15 text-lime' : t.skor >= 3 ? 'bg-emas/15 text-emas' : 'bg-bahaya/15 text-bahaya';
  }
  return (
    <li className="rounded-2xl border border-line bg-card p-4">
      <button onClick={() => setBuka(!buka)} className="flex w-full items-center justify-between gap-2 text-left">
        <span className="font-bold">Soal {t.urutan}{t.ragu ? ' · ragu' : ''}</span>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${warna}`}>{status}</span>
      </button>
      {buka && (
        <div className="mt-3">
          <TeksSoal teks={t.soal_teks} />
          {t.soal_gambar_url && (
            // Gambar figural memuat soal dan kelima pilihan: tampil cukup besar, ketuk untuk ukuran penuh.
            <a href={t.soal_gambar_url} target="_blank" rel="noreferrer" title="Buka gambar ukuran penuh">
              <img src={t.soal_gambar_url} alt="Gambar soal" className="mt-3 max-h-[28rem] w-full rounded-xl object-contain" />
            </a>
          )}
          {opsi.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-sm">
              {opsi.map((o) => {
                const benar = Array.isArray(t.kunci_jawaban) ? t.kunci_jawaban.includes(o.kode) : t.kunci_jawaban === o.kode;
                const dipilih = Array.isArray(t.jawaban_siswa) ? t.jawaban_siswa.includes(o.kode) : t.jawaban_siswa === o.kode;
                if (perOpsi) {
                  return (
                    <li key={o.kode} className={`flex justify-between gap-2 rounded-lg border px-3 py-2 ${dipilih ? 'border-aksen bg-card-2' : 'border-line'}`}>
                      <span><b>{o.kode}.</b> <Rumus teks={o.teks} />{dipilih ? ' (pilihanmu)' : ''}</span>
                      <b className="shrink-0">{t.skor_opsi[o.kode] ?? '-'}</b>
                    </li>
                  );
                }
                return (
                  <li key={o.kode} className={`rounded-lg border px-3 py-2 ${benar ? 'border-lime bg-lime/10' : dipilih ? 'border-bahaya bg-bahaya/10' : 'border-line'}`}>
                    <b>{o.kode}.</b> <Rumus teks={o.teks} />{benar ? ' ✓' : dipilih ? ' ✗' : ''}
                  </li>
                );
              })}
            </ul>
          )}
          {opsi.length === 0 && (
            <p className="mt-3 text-sm">Jawabanmu: <b>{teksJawab(t.jawaban_siswa) || '-'}</b> · Kunci: <b>{teksJawab(t.kunci_jawaban)}</b></p>
          )}
          {!perOpsi && !sama(t.kunci_jawaban, t.jawaban_siswa) && opsi.length > 0 && !kosong && (
            <p className="mt-2 text-xs text-redup">Jawabanmu: {teksJawab(t.jawaban_siswa)} · Kunci: {teksJawab(t.kunci_jawaban)}</p>
          )}
          {t.pembahasan && (
            <div className="mt-3 rounded-xl bg-card-2 p-3 text-sm">
              <p className="mb-1 text-xs font-bold text-redup">Pembahasan</p>
              <TeksSoal teks={t.pembahasan} className="text-sm leading-relaxed" />
              {t.pembahasan_gambar_url && <img src={t.pembahasan_gambar_url} alt="" className="mt-2 max-h-64 w-full rounded-xl object-contain" />}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

// Perubahan pemetaan per subtopik dari tryout ini (hanya tryout SNBT ber-IRT). Disembunyikan bila kosong.
function Pemetaan({ daftar }) {
  const [buka, setBuka] = useState(false);
  if (!daftar || !daftar.length) return null;
  const naik = daftar.filter((p) => p.level_sesudah * 100 + p.rr_sesudah > p.level_sebelum * 100 + p.rr_sebelum).length;
  const tampil = buka ? daftar : daftar.slice(0, 5);
  return (
    <section className="mt-6">
      <h2 className="mb-1 text-lg font-extrabold">Perubahan pemetaan</h2>
      <p className="mb-3 text-xs text-redup">{daftar.length} subtopik berubah, {naik} naik. Subtopik baru ditempatkan dari jawaban dan nilai subtesmu.</p>
      <ul className="space-y-2">
        {tampil.map((p) => (
          <li key={p.subtopic_id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-card px-3 py-2 text-sm">
            <span className="min-w-0">
              <span className="block truncate font-bold">{p.subtopik || `Subtopik ${p.subtopic_id}`}</span>
              <span className="block truncate text-xs text-redup">{p.topik}{p.jenis === 'penempatan' ? ' · penempatan awal' : ''}</span>
            </span>
            <span className="shrink-0 text-right text-xs">
              {p.jenis === 'penempatan' ? '' : `L${p.level_sebelum} RR ${p.rr_sebelum} → `}
              <b>L{p.level_sesudah} RR {p.rr_sesudah}</b>
            </span>
          </li>
        ))}
      </ul>
      {daftar.length > 5 && (
        <button onClick={() => setBuka(!buka)} className="mt-2 text-sm font-bold text-redup">
          {buka ? 'Tampilkan lebih sedikit' : `Lihat semua (${daftar.length})`}
        </button>
      )}
    </section>
  );
}

export default function TryoutHasil({ id, onKembali }) {
  const [d, setD] = useState(null);
  const [galat, setGalat] = useState('');
  const muat = () => {
    setGalat('');
    api.tryoutHasil(id).then(setD).catch((e) => setGalat(e.message));
  };
  useEffect(muat, [id]);

  if (galat) {
    return (
      <div className="mx-auto w-full max-w-md px-5 pt-6">
        <Galat pesan={galat} aksi="Coba lagi" onAksi={muat} />
        <button onClick={onKembali} className="mt-4 text-sm font-bold text-redup">← Kembali</button>
      </div>
    );
  }
  if (!d) return <Memuat />;
  const berskor = d.skor.skor !== undefined;
  const irt = d.skor.nilai_akhir !== undefined && d.skor.nilai_akhir !== null;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-6 pb-10 lg:max-w-3xl">
      <button onClick={onKembali} className="self-start text-sm font-bold text-redup">← Kembali ke daftar tryout</button>
      <h1 className="mt-4 text-[26px] font-extrabold leading-tight tracking-tight">{d.paket.nama}</h1>
      {irt ? (
        <section className="mt-4 rounded-3xl border border-lime/50 bg-card p-5">
          <p className="text-xs text-redup">Nilai akhir (rata-rata semua subtes)</p>
          <p className="text-4xl font-extrabold">{Math.round(d.skor.nilai_akhir)}<span className="text-lg text-redup"> / skala 200–900</span></p>
          <p className="mt-1 text-sm text-redup">{d.skor.benar} benar · {d.skor.salah} salah · {d.skor.kosong} kosong dari {d.skor.total} soal</p>
          <p className="mt-3 text-xs leading-relaxed text-redup">
            Nilai dihitung dengan model IRT seperti UTBK: tingkat kesulitan soal ikut diperhitungkan, jadi jumlah benar
            yang sama bisa menghasilkan nilai berbeda di subtes yang berbeda. Soal kosong dihitung salah.
          </p>
        </section>
      ) : berskor ? (
        <section className={`mt-4 rounded-3xl border bg-card p-5 ${d.skor.lulus === false ? 'border-bahaya/60' : 'border-lime/50'}`}>
          <p className="text-xs text-redup">Nilai total</p>
          <p className="text-4xl font-extrabold">{d.skor.skor}<span className="text-lg text-redup"> / {d.skor.skor_maks}</span></p>
          {d.skor.lulus !== null && d.skor.lulus !== undefined && (
            <p className={`mt-2 inline-block rounded-full px-3 py-1 text-sm font-bold ${d.skor.lulus ? 'bg-lime/15 text-lime' : 'bg-bahaya/15 text-bahaya'}`}>
              {d.skor.lulus ? 'Memenuhi nilai ambang semua subtes' : 'Belum memenuhi nilai ambang'}
            </p>
          )}
          <p className="mt-2 text-sm text-redup">{d.skor.kosong} soal kosong</p>
        </section>
      ) : (
        <section className="mt-4 rounded-3xl border border-lime/50 bg-card p-5">
          <p className="text-xs text-redup">Total</p>
          <p className="text-4xl font-extrabold">{d.skor.benar}<span className="text-lg text-redup"> / {d.skor.total} benar</span></p>
          <p className="mt-1 text-sm text-redup">{d.skor.salah} salah · {d.skor.kosong} kosong · {d.skor.persen}%</p>
        </section>
      )}
      <h2 className="mt-6 mb-3 text-lg font-extrabold">Per subtes</h2>
      <ul className="space-y-3">
        {d.bagian.map((b) => (
          <li key={b.bagian} className="rounded-2xl border border-line bg-card p-4">
            {b.nilai !== undefined ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="font-bold">{b.subtes}</span>
                  <span className="text-lg font-extrabold">{b.nilai}</span>
                </div>
                <div className="mt-2"><Batang persen={Math.round(((b.nilai - 200) / 700) * 100)} /></div>
                <p className="mt-1 text-xs text-redup">{b.benar}/{b.total} benar · {b.salah} salah · {b.kosong} kosong</p>
              </>
            ) : b.skor !== undefined ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="font-bold">{b.subtes}</span>
                  <span className="text-sm font-bold">{b.skor}/{b.skor_maks}</span>
                </div>
                <div className="mt-2"><Batang persen={b.skor_maks ? Math.round((b.skor / b.skor_maks) * 100) : 0} /></div>
                <p className="mt-1 text-xs text-redup">
                  {b.penilaian === 'poin' ? `${b.benar} benar · ${b.salah} salah · ` : ''}{b.kosong} kosong
                  {b.nilai_ambang !== null ? ` · ambang ${b.nilai_ambang}` : ''}
                  {b.lulus === true ? <span className="text-lime"> · memenuhi</span> : null}
                  {b.lulus === false ? <span className="text-bahaya"> · belum memenuhi</span> : null}
                </p>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="font-bold">{b.subtes}</span>
                  <span className="text-sm font-bold">{b.benar}/{b.total}</span>
                </div>
                <div className="mt-2"><Batang persen={b.persen} /></div>
                <p className="mt-1 text-xs text-redup">{b.salah} salah · {b.kosong} kosong</p>
              </>
            )}
          </li>
        ))}
      </ul>
      <Pemetaan daftar={d.pemetaan} />
      <h2 className="mt-6 mb-3 text-lg font-extrabold">Tinjauan &amp; pembahasan</h2>
      {d.bagian.map((b) => (
        <div key={b.bagian} className="mb-4">
          <p className="mb-2 text-sm font-bold text-redup">{b.subtes}</p>
          <ul className="space-y-2">
            {d.tinjauan.filter((t) => t.bagian === b.bagian).map((t) => <Tinjau key={t.question_id} t={t} />)}
          </ul>
        </div>
      ))}
    </div>
  );
}
