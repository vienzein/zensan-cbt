'use strict';

const express = require('express');
const pool = require('./db');
const { createAuth } = require('./middleware/auth');
const drillRouter = require('./routes/drill');
const domain0Router = require('./routes/domain0');
const soalRouter = require('./routes/soal');
const tryoutRouter = require('./routes/tryout');
const tryoutPaketRouter = require('./routes/tryoutPaket');
const meRouter = require('./routes/me');
const kurikulumRouter = require('./routes/kurikulum');
const adminRouter = require('./routes/admin');
const { createRequireAdmin } = require('./middleware/admin');
const { createJatahHarian } = require('./middleware/akses');
const pembayaranRouter = require('./routes/pembayaran');

const app = express();
app.use(express.json({ limit: '100kb' }));

// Data API selalu segar: jangan di-cache browser dan jangan dijawab 304 tanpa isi.
app.set('etag', false);
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Semua endpoint /api wajib login (token Supabase); middleware mengisi req.user.id
app.use('/api', createAuth({ pool }));

// Jatah gratis harian untuk memulai sesi drill; aktif hanya bila WAJIB_BAYAR_CBT=1 (lihat src/config/akses.js).
// Sesi yang sudah berjalan (jawab/submit) dan Domain 0 tidak dibatasi.
app.post('/api/drill/start', createJatahHarian({ pool }));

app.use('/api/drill', drillRouter);
app.use('/api/domain0', domain0Router);
app.use('/api/soal', soalRouter);
app.use('/api/tryout', tryoutRouter);
app.use('/api/tryout-paket', tryoutPaketRouter);
app.use('/api/me', meRouter);
app.use('/api/pembayaran', pembayaranRouter);
app.use('/api/kurikulum', kurikulumRouter);
app.use('/api/admin', createRequireAdmin({ pool }), adminRouter);

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && err.status) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details },
    });
  }
  if (err instanceof SyntaxError && err.status === 400) {
    return res.status(400).json({ error: { code: 'BAD_JSON', message: 'JSON tidak valid' } });
  }
  console.error('[unhandled]', err);
  return res.status(500).json({ error: { code: 'INTERNAL', message: 'Terjadi kesalahan server' } });
});

module.exports = app;

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  // Express 5 mengirim galat ke callback bila server gagal dibuka (mis. port sedang dipakai).
  app.listen(port, (err) => {
    if (err) {
      console.error(err.code === 'EADDRINUSE' ? `Port ${port} sedang dipakai proses lain` : `Server gagal berjalan: ${err.message}`);
      process.exit(1);
    }
    console.log(`API berjalan di :${port}`);
  });
}
