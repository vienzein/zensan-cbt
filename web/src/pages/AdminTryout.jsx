import { useState } from 'react';
import { api } from '../lib/api.js';
import { Memuat, Galat } from '../components/Dasar.jsx';
import { useMuat } from '../components/AdminDasar.jsx';

// Super admin: paket tryout (subtes, jumlah soal, durasi), susun soal, terbit, arsip.

const input = 'w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-lime';
const NAMA_STATUS = { draf: 'Draf', terbit: 'Terbit', arsip: 'Arsip' };
const WARNA_STATUS = { draf: 'bg-emas/20 text-emas', terbit: 'bg-lime/20 text-lime', arsip: 'bg-line text-redup' };
const pesanGalat = (er) => (er.details?.length
  ? `${er.message}: ${er.details.map((d) => (typeof d === 'string' ? d : `${d.subtes} butuh ${d.diminta}, tersedia ${d.tersedia}`)).join('; ')}`
  : er.message);

function Label({ t, children }) {
  return (
    <label className="block text-xs font-semibold text-redup">
      {t}
      <div className="mt-1 text-sm font-normal text-teks">{children}</div>
    </label>
  );
}

function FormPaket({ pilihan, awal, onSimpan, onBatal }) {
  const tesAwal = awal ? awal.curriculum_group_id : pilihan.tes[0]?.id || '';
  const [f, setF] = useState({
    nama: awal?.nama || '',
    deskripsi: awal?.deskripsi || '',
    curriculum_group_id: tesAwal,
    program_kode: awal?.program_kode || 'tryout',
    is_gratis: awal?.is_gratis || false,
    mode_waktu: awal?.mode_waktu || 'per_bagian',
    bagian: awal
      ? awal.bagian.map((b) => ({
        subject_id: b.subject_id, nama: b.nama || '', jumlah_soal: b.jumlah_soal, durasi_menit: b.durasi_menit,
        penilaian: b.penilaian || 'benar', nilai_ambang: b.nilai_ambang ?? '',
      }))
      : [],
  });
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');
  const tes = pilihan.tes.find((t) => t.id === f.curriculum_group_id);
  const subtes = tes ? tes.subtes : [];
  const ubah = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const ubahBagian = (i, k, v) => setF({ ...f, bagian: f.bagian.map((b, j) => (j === i ? { ...b, [k]: v } : b)) });
  // Satu subtes boleh dipakai di beberapa bagian (mis. PPU dan PBM dari Kemampuan Linguistik), asal namanya beda.
  const tambah = () => {
    const dipakai = new Set(f.bagian.map((b) => b.subject_id));
    const s = subtes.find((x) => !dipakai.has(x.id)) || subtes[0];
    if (s) setF({ ...f, bagian: [...f.bagian, { subject_id: s.id, nama: '', jumlah_soal: 10, durasi_menit: 15, penilaian: 'benar', nilai_ambang: '' }] });
  };
  // Isi cepat format SKD CASN (KepmenPANRB 674/2026): TWK 30, TIU 35, TKP 45 soal, 100 menit satu timer, ambang 65/80/166.
  const isiSkd = () => {
    const cari = (kode) => subtes.find((x) => x.kode === kode);
    const twk = cari('TWK');
    const tiu = cari('TIU');
    const tkp = cari('TKP');
    if (!twk || !tiu || !tkp) return;
    setF({
      ...f,
      mode_waktu: 'gabungan',
      bagian: [
        { subject_id: twk.id, nama: '', jumlah_soal: 30, durasi_menit: 30, penilaian: 'poin', nilai_ambang: 65 },
        { subject_id: tiu.id, nama: '', jumlah_soal: 35, durasi_menit: 35, penilaian: 'poin', nilai_ambang: 80 },
        { subject_id: tkp.id, nama: '', jumlah_soal: 45, durasi_menit: 35, penilaian: 'skor_opsi', nilai_ambang: 166 },
      ],
    });
  };
  const bisaSkd = ['TWK', 'TIU', 'TKP'].every((k) => subtes.some((x) => x.kode === k));
  const geser = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= f.bagian.length) return;
    const b = [...f.bagian];
    [b[i], b[j]] = [b[j], b[i]];
    setF({ ...f, bagian: b });
  };
  const total = f.bagian.reduce((n, b) => ({ soal: n.soal + Number(b.jumlah_soal || 0), menit: n.menit + Number(b.durasi_menit || 0) }), { soal: 0, menit: 0 });

  async function simpan(e) {
    e.preventDefault();
    setSibuk(true);
    setGalat('');
    try {
      if (awal) await api.adminTryoutUbah(awal.id, f);
      else await api.adminTryoutBuat(f);
      await onSimpan();
    } catch (er) {
      setGalat(pesanGalat(er));
      setSibuk(false);
    }
  }

  return (
    <form onSubmit={simpan} className="mb-4 space-y-3 rounded-2xl border border-lime/50 bg-card p-4">
      <p className="font-bold">{awal ? 'Ubah paket (draf)' : 'Paket tryout baru'}</p>
      <Label t="Nama paket"><input value={f.nama} onChange={ubah('nama')} className={input} placeholder="Tryout SNBT 1" /></Label>
      <Label t="Jenis tes">
        <select value={f.curriculum_group_id} onChange={(e) => setF({ ...f, curriculum_group_id: e.target.value, bagian: [] })} className={input}>
          {pilihan.tes.map((t) => <option key={t.id} value={t.id}>{t.nama}</option>)}
        </select>
      </Label>
      <Label t="Timer">
        <select value={f.mode_waktu} onChange={ubah('mode_waktu')} className={input}>
          <option value="per_bagian">Per bagian: tiap bagian punya waktu sendiri, tidak bisa kembali (SNBT)</option>
          <option value="gabungan">Satu timer untuk semua bagian, bebas pindah bagian (SKD CASN)</option>
        </select>
      </Label>
      {bisaSkd && (
        <button type="button" onClick={isiSkd} className="rounded-xl border border-line px-3 py-2 text-sm font-semibold">
          Isi format SKD CASN (TWK 30, TIU 35, TKP 45, 100 menit, ambang 65/80/166)
        </button>
      )}
      <div>
        <p className="text-xs font-semibold text-redup">Bagian (urutan dikerjakan dari atas ke bawah)</p>
        <div className="mt-2 space-y-2">
          {f.bagian.map((b, i) => {
            const s = subtes.find((x) => x.id === b.subject_id);
            const ganda = f.bagian.some((x, j) => j !== i && x.subject_id === b.subject_id);
            return (
              <div key={i} className="rounded-xl border border-line bg-bg p-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-redup">{i + 1}</span>
                  <select value={b.subject_id} onChange={(e) => ubahBagian(i, 'subject_id', e.target.value)} className={input}>
                    {subtes.map((x) => <option key={x.id} value={x.id}>{x.nama}</option>)}
                  </select>
                  <button type="button" onClick={() => geser(i, -1)} className="px-1 text-redup" aria-label="Naik">↑</button>
                  <button type="button" onClick={() => geser(i, 1)} className="px-1 text-redup" aria-label="Turun">↓</button>
                  <button type="button" onClick={() => setF({ ...f, bagian: f.bagian.filter((_, j) => j !== i) })} className="px-1 text-bahaya" aria-label="Hapus">✕</button>
                </div>
                <div className="mt-2">
                  <Label t={ganda ? 'Nama bagian (wajib beda, subtes ini dipakai lagi)' : 'Nama bagian untuk siswa (opsional)'}>
                    <input value={b.nama} onChange={(e) => ubahBagian(i, 'nama', e.target.value)} maxLength={80} className={input}
                      placeholder={s ? s.nama : 'Mis. Pengetahuan dan Pemahaman Umum'} />
                  </Label>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Label t="Jumlah soal"><input type="number" min="1" value={b.jumlah_soal} onChange={(e) => ubahBagian(i, 'jumlah_soal', e.target.value)} className={input} /></Label>
                  <Label t={f.mode_waktu === 'gabungan' ? 'Alokasi menit (dijumlah jadi satu timer)' : 'Durasi (menit)'}><input type="number" min="1" value={b.durasi_menit} onChange={(e) => ubahBagian(i, 'durasi_menit', e.target.value)} className={input} /></Label>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Label t="Penilaian">
                    <select value={b.penilaian} onChange={(e) => setF({
                      ...f,
                      bagian: f.bagian.map((x, j) => (j === i ? { ...x, penilaian: e.target.value, nilai_ambang: e.target.value === 'benar' || e.target.value === 'irt' ? '' : x.nilai_ambang } : x)),
                    })} className={input}>
                      <option value="benar">Jumlah benar</option>
                      <option value="poin">5 poin per benar (TWK, TIU)</option>
                      <option value="skor_opsi">Skor 1–5 per opsi (TKP)</option>
                      <option value="irt">Nilai UTBK 200–900 (IRT, SNBT)</option>
                    </select>
                  </Label>
                  <Label t="Nilai ambang (opsional)">
                    <input type="number" min="0" value={b.nilai_ambang} disabled={b.penilaian === 'benar' || b.penilaian === 'irt'}
                      onChange={(e) => ubahBagian(i, 'nilai_ambang', e.target.value)} className={`${input} disabled:opacity-40`} />
                  </Label>
                </div>
                {(() => {
                  if (!s) return null;
                  const tersedia = b.penilaian === 'skor_opsi' ? s.soal_berskor : s.soal_tersedia;
                  const jenis = b.penilaian === 'skor_opsi' ? 'soal yang sudah punya skor per opsi' : 'soal (Level 1–3)';
                  return Number(b.jumlah_soal) > tersedia
                    ? <p className="mt-1 text-xs text-bahaya">Bank baru punya {tersedia} {jenis}. Tambah soal dulu, atau impor paket dari sheet.</p>
                    : <p className="mt-1 text-xs text-redup">Tersedia {tersedia} {jenis}</p>;
                })()}
              </div>
            );
          })}
        </div>
        <button type="button" onClick={tambah} disabled={!subtes.length || f.bagian.length >= 12}
          className="mt-2 rounded-xl border border-line px-3 py-2 text-sm font-semibold disabled:opacity-40">+ Tambah bagian</button>
        {f.bagian.length > 0 && <p className="mt-2 text-xs text-redup">Total {total.soal} soal, {total.menit} menit{f.mode_waktu === 'gabungan' ? ' dalam satu timer' : ''}</p>}
      </div>
      <Label t="Program akses">
        <select value={f.program_kode} onChange={ubah('program_kode')} className={input}>
          {pilihan.program.map((p) => <option key={p.kode} value={p.kode}>{p.nama}</option>)}
        </select>
      </Label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.is_gratis} onChange={(e) => setF({ ...f, is_gratis: e.target.checked })} />
        Gratis (bisa dikerjakan tanpa akses program)
      </label>
      <Label t="Deskripsi (opsional)"><textarea rows={2} value={f.deskripsi} onChange={ubah('deskripsi')} className={input} /></Label>
      {galat && <p className="text-sm text-bahaya">{galat}</p>}
      <div className="flex gap-2">
        <button disabled={sibuk} className="flex-1 rounded-xl bg-lime py-2.5 text-sm font-bold text-bg disabled:opacity-40">{sibuk ? 'Menyimpan…' : 'Simpan'}</button>
        <button type="button" onClick={onBatal} className="rounded-xl border border-line px-4 py-2.5 text-sm font-bold">Batal</button>
      </div>
    </form>
  );
}

function Detail({ id, pilihan, onTutup, onUbah }) {
  const { data, galat, muat } = useMuat(() => api.adminTryoutDetail(id), [id]);
  const [sibuk, setSibuk] = useState('');
  const [pesan, setPesan] = useState('');
  const [ubahForm, setUbahForm] = useState(false);

  async function jalan(nama, fn, ok) {
    if (sibuk) return;
    setSibuk(nama);
    setPesan('');
    try {
      await fn();
      setPesan(ok);
      await muat();
      onUbah();
    } catch (er) {
      setPesan(pesanGalat(er));
    }
    setSibuk('');
  }

  if (galat) return <Galat pesan={galat} aksi="Coba lagi" onAksi={muat} />;
  if (!data) return <Memuat />;
  if (ubahForm) {
    return <FormPaket pilihan={pilihan} awal={data} onBatal={() => setUbahForm(false)}
      onSimpan={async () => { setUbahForm(false); await muat(); onUbah(); }} />;
  }
  const draf = data.status === 'draf';
  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-bold">{data.nama}</p>
          <p className="text-xs text-redup">{data.tes_nama} · program {data.program_kode}{data.is_gratis ? ' · gratis' : ''}{data.mode_waktu === 'gabungan' ? ' · satu timer' : ''}</p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${WARNA_STATUS[data.status]}`}>{NAMA_STATUS[data.status]}</span>
      </div>
      <ul className="mt-3 space-y-1.5">
        {data.bagian.map((b) => (
          <li key={b.id} className="flex items-center justify-between rounded-xl bg-bg px-3 py-2 text-sm">
            <span>{b.urutan}. {b.subtes_nama}{b.nama && b.nama !== b.subtes_bank ? <span className="text-xs text-redup"> (bank {b.subtes_bank})</span> : null}</span>
            <span className="text-xs text-redup">
              {b.jumlah_soal} soal · {b.durasi_menit} mnt ·{' '}
              {b.penilaian === 'poin' ? '5/benar · ' : b.penilaian === 'skor_opsi' ? 'skor 1–5 · ' : b.penilaian === 'irt' ? 'IRT 200–900 · ' : ''}
              {b.nilai_ambang !== null && b.nilai_ambang !== undefined ? `ambang ${b.nilai_ambang} · ` : ''}
              <span className={b.soal_tersusun === b.jumlah_soal ? 'text-lime' : 'text-emas'}>{b.soal_tersusun}/{b.jumlah_soal} tersusun</span>
            </span>
          </li>
        ))}
      </ul>
      {pesan && <p className="mt-3 text-sm">{pesan}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {draf && (
          <>
            <button onClick={() => setUbahForm(true)} className="rounded-xl border border-line px-3 py-2 text-sm font-semibold">Ubah</button>
            <button disabled={!!sibuk} onClick={() => {
              if (data.siap_terbit && !window.confirm('Ganti semua soal paket ini dengan pilihan acak baru? Susunan soal sekarang akan hilang.')) return;
              jalan('susun', () => api.adminTryoutSusun(id), 'Soal tersusun (acak). Tekan lagi untuk mengacak ulang.');
            }}
              className="rounded-xl border border-lime px-3 py-2 text-sm font-semibold text-lime disabled:opacity-40">
              {sibuk === 'susun' ? 'Menyusun…' : data.siap_terbit ? 'Susun ulang soal' : 'Susun soal'}
            </button>
            <button disabled={!!sibuk || !data.siap_terbit} onClick={() => jalan('terbit', () => api.adminTryoutTerbit(id), 'Paket diterbitkan. Siswa sudah bisa melihatnya.')}
              className="rounded-xl bg-lime px-3 py-2 text-sm font-bold text-bg disabled:opacity-40">Terbitkan</button>
            <button disabled={!!sibuk} onClick={() => { if (window.confirm('Hapus paket draf ini?')) jalan('hapus', async () => { await api.adminTryoutHapus(id); onTutup(); }, ''); }}
              className="rounded-xl border border-line px-3 py-2 text-sm font-semibold text-bahaya disabled:opacity-40">Hapus</button>
          </>
        )}
        {data.status === 'terbit' && (
          <button disabled={!!sibuk} onClick={() => { if (window.confirm('Arsipkan paket? Siswa tidak melihatnya lagi, hasil lama tetap ada.')) jalan('arsip', () => api.adminTryoutArsip(id), 'Paket diarsipkan.'); }}
            className="rounded-xl border border-line px-3 py-2 text-sm font-semibold disabled:opacity-40">Arsipkan</button>
        )}
        <button onClick={onTutup} className="rounded-xl border border-line px-3 py-2 text-sm font-semibold">Tutup</button>
      </div>
      {draf && !data.siap_terbit && <p className="mt-2 text-xs text-redup">Susun soal sampai semua bagian lengkap, baru bisa diterbitkan. Paket yang sudah terbit tidak bisa diubah.</p>}
      {draf && data.siap_terbit && <p className="mt-2 text-xs text-redup">Mengubah nama, durasi, atau status gratis tidak mengubah soal. Susun ulang soal akan mengganti semua soal dengan pilihan acak baru.</p>}
    </div>
  );
}

export default function AdminTryout() {
  const daftar = useMuat(() => api.adminTryoutDaftar(), []);
  const pil = useMuat(() => api.adminTryoutPilihan(), []);
  const [buka, setBuka] = useState(null); // id paket yang dibuka
  const [baru, setBaru] = useState(false);

  if (daftar.galat) return <Galat pesan={daftar.galat} aksi="Coba lagi" onAksi={daftar.muat} />;
  if (pil.galat) return <Galat pesan={pil.galat} aksi="Coba lagi" onAksi={pil.muat} />;
  if (!daftar.data || !pil.data) return <Memuat />;

  return (
    <div>
      {baru ? (
        <FormPaket pilihan={pil.data} onBatal={() => setBaru(false)}
          onSimpan={async () => { setBaru(false); await daftar.muat(); }} />
      ) : (
        <button onClick={() => { setBaru(true); setBuka(null); }} className="mb-4 rounded-xl bg-lime px-4 py-2.5 text-sm font-bold text-bg">+ Paket baru</button>
      )}
      {buka && <div className="mb-4"><Detail id={buka} pilihan={pil.data} onTutup={() => { setBuka(null); daftar.muat(); }} onUbah={daftar.muat} /></div>}
      {daftar.data.length === 0 && <p className="text-sm text-redup">Belum ada paket tryout.</p>}
      <ul className="space-y-2">
        {daftar.data.map((p) => (
          <li key={p.id}>
            <button onClick={() => { setBuka(p.id); setBaru(false); }} className="w-full rounded-2xl border border-line bg-card p-4 text-left">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold">{p.nama}</p>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${WARNA_STATUS[p.status]}`}>{NAMA_STATUS[p.status]}</span>
              </div>
              <p className="mt-1 text-xs text-redup">
                {p.tes_nama} · {p.jumlah_bagian} bagian · {p.total_soal} soal · {p.total_menit} menit{p.is_gratis ? ' · gratis' : ''}
              </p>
              {p.status !== 'draf' && <p className="mt-0.5 text-xs text-redup">{p.jumlah_selesai} selesai dari {p.jumlah_sesi} sesi</p>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
