import { useCallback, useEffect, useState } from 'react';
import { supabase, supabaseSiap } from './lib/supabase.js';
import { api } from './lib/api.js';
import Masuk from './pages/Masuk.jsx';
import PilihTes from './pages/PilihTes.jsx';
import Beranda from './pages/Beranda.jsx';
import PilihDrill from './pages/PilihDrill.jsx';
import Ujian from './pages/Ujian.jsx';
import Hasil from './pages/Hasil.jsx';
import Stage from './pages/Stage.jsx';
import Admin from './pages/Admin.jsx';
import Profil from './pages/Profil.jsx';
import Portal from './pages/Portal.jsx';
import Bayar from './pages/Bayar.jsx';
import Kelas from './pages/Kelas.jsx';
import Tryout from './pages/Tryout.jsx';
import SandiBaru from './pages/SandiBaru.jsx';
import GerbangSyarat from './pages/GerbangSyarat.jsx';
import { Layar, Memuat, Galat } from './components/Dasar.jsx';

export default function App() {
  const [sesi, setSesi] = useState(undefined); // undefined = belum tahu, null = belum login
  const [me, setMe] = useState(null);
  const [galat, setGalat] = useState('');
  const [ganti, setGanti] = useState(false); // true = tampilkan layar pilih tes
  // Layar di atas Beranda: null | {nama:'pilih', data} | {nama:'ujian', sesi} | {nama:'hasil', mode, hasil}
  const [layar, setLayar] = useState(null);
  // Kerangka super app: 'home' (Portal) | 'cbt' (Drill Soal) | 'kelas' | 'bayar'. Modul baru tinggal menambah nilai di sini.
  const [modul, setModul] = useState('home');
  const [bayar, setBayar] = useState({ program: null, dari: null, alasan: null });
  const [akses, setAkses] = useState(null);
  // true saat siswa datang dari tautan atur ulang kata sandi: tampilkan formulir kata sandi baru dulu.
  const [pulihkan, setPulihkan] = useState(() => typeof window !== 'undefined' && /type=recovery/.test(window.location.hash));

  useEffect(() => {
    if (!supabaseSiap) return undefined;
    supabase.auth.getSession().then(({ data }) => setSesi(data.session));
    const { data } = supabase.auth.onAuthStateChange((e, s) => {
      if (e === 'PASSWORD_RECOVERY') setPulihkan(true);
      setSesi(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const muatProfil = useCallback(async () => {
    setGalat('');
    try {
      setMe(await api.me());
    } catch (e) {
      setGalat(e.message);
    }
  }, []);

  const muatAkses = useCallback(async () => {
    try {
      setAkses(await api.akses());
    } catch {
      setAkses(null); // Portal tetap tampil tanpa status akses
    }
  }, []);

  // Siswa yang mencentang syarat saat mendaftar tercatat di metadata akun: catat persetujuannya otomatis.
  // Siswa lain (akun lama, atau dokumen berubah) melihat layar GerbangSyarat.
  const sudahCentang = !!(me && sesi?.user?.user_metadata?.syarat_versi === me.syarat_versi);
  useEffect(() => {
    if (me?.perlu_setuju && sudahCentang) {
      api.setujuiSyarat(me.syarat_versi).then(muatProfil).catch(() => {});
    }
  }, [me, sudahCentang, muatProfil]);

  useEffect(() => {
    if (sesi) {
      muatProfil();
      muatAkses();
    } else {
      setMe(null);
      setAkses(null);
      setModul('home');
    }
  }, [sesi, muatProfil, muatAkses]);

  const bukaBayar = useCallback((program = null, dari = null, alasan = null) => {
    setLayar(null);
    setBayar({ program, dari, alasan });
    setModul('bayar');
  }, []);

  // Server menjawab 402 bila akses program belum aktif: arahkan ke halaman bayar.
  useEffect(() => {
    const dengar = (e) => bukaBayar(e.detail?.program || 'cbt', e.detail?.program || 'cbt', e.detail?.alasan || null);
    window.addEventListener('zq-akses', dengar);
    return () => window.removeEventListener('zq-akses', dengar);
  }, [bukaBayar]);

  if (!supabaseSiap) {
    return (
      <Layar>
        <Galat
          pesan="Kunci Supabase belum diisi. Salin web/.env.example menjadi web/.env, isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY, lalu jalankan ulang npm run dev."
        />
      </Layar>
    );
  }
  if (sesi === undefined) return <Memuat />;
  if (!sesi) return <Masuk />;
  if (pulihkan) return <SandiBaru onSelesai={() => setPulihkan(false)} />;
  if (galat) {
    return (
      <Layar>
        <Galat pesan={galat} aksi="Coba lagi" onAksi={muatProfil} />
        <button className="mt-4 text-sm text-redup underline" onClick={() => supabase.auth.signOut()}>
          Keluar
        </button>
      </Layar>
    );
  }
  if (!me) return <Memuat />;
  if (me.perlu_setuju) {
    return sudahCentang ? <Memuat /> : <GerbangSyarat versi={me.syarat_versi} onSelesai={muatProfil} />;
  }

  // Akun admin tidak pernah melihat halaman drill: langsung ke ruang admin sesuai perannya.
  if (me.is_admin) return <Admin me={me} onKeluar={() => supabase.auth.signOut()} />;

  const keHome = () => {
    setLayar(null);
    setModul('home');
    muatAkses();
  };

  if (modul === 'bayar') {
    return (
      <Bayar
        programAwal={bayar.program}
        dariModul={bayar.dari}
        alasan={bayar.alasan}
        onKembali={keHome}
        onBukaCbt={() => {
          setModul('cbt');
          muatAkses();
        }}
      />
    );
  }
  if (modul === 'kelas') return <Kelas onKembali={keHome} />;
  if (modul === 'tryout') return <Tryout onKembali={keHome} />;
  if (modul === 'home') {
    return (
      <Portal
        me={me}
        akses={akses}
        onBukaCbt={() => setModul('cbt')}
        onBukaKelas={() => setModul('kelas')}
        onBukaTryout={() => setModul('tryout')}
        onBayar={(program) => bukaBayar(program || null, null)}
      />
    );
  }

  if (!me.tes_aktif || ganti) {
    return (
      <PilihTes
        bisaBatal={Boolean(me.tes_aktif)}
        onBatal={() => setGanti(false)}
        onTerpilih={(profil) => {
          setMe(profil);
          setGanti(false);
        }}
      />
    );
  }

  const kembali = () => setLayar(null);

  // Menu bawah: Beranda, Latihan (pilih drill), Profil.
  async function pindah(kunci) {
    if (kunci === 'home') return keHome();
    if (kunci === 'beranda') return setLayar(null);
    if (kunci === 'profil') return setLayar({ nama: 'profil' });
    if (kunci === 'latihan') {
      try {
        setLayar({ nama: 'pilih', data: await api.beranda(me.tes_aktif.id) });
      } catch (e) {
        if (e.code !== 'AKSES_DIPERLUKAN') setGalat(e.message); // 402 sudah mengarahkan ke halaman bayar
      }
    }
    return undefined;
  }

  if (layar?.nama === 'pilih') {
    return (
      <PilihDrill
        data={layar.data}
        onBatal={kembali}
        onNav={pindah}
        email={me.email}
        onMulai={(sesi) => setLayar({ nama: 'ujian', sesi })}
      />
    );
  }
  if (layar?.nama === 'ujian') {
    return (
      <Ujian
        key={layar.sesi.attempt_id}
        sesi={layar.sesi}
        onKeluar={kembali}
        onSelesai={(hasil) => setLayar({ nama: 'hasil', mode: layar.sesi.mode, hasil })}
      />
    );
  }
  if (layar?.nama === 'stage') {
    return <Stage tesId={me.tes_aktif.id} onKembali={kembali} />;
  }
  if (layar?.nama === 'profil') {
    return <Profil me={me} onNav={pindah} onMeBerubah={muatProfil} />;
  }
  if (layar?.nama === 'hasil') {
    return <Hasil mode={layar.mode} hasil={layar.hasil} onKembali={kembali} />;
  }

  return (
    <Beranda
      me={me}
      onGantiTes={() => setGanti(true)}
      onPilihDrill={(data) => setLayar({ nama: 'pilih', data })}
      onSesi={(sesi) => setLayar({ nama: 'ujian', sesi })}
      onStage={() => setLayar({ nama: 'stage' })}
      onNav={pindah}
    />
  );
}
