'use strict';

const express = require('express');
const pool = require('../db');
const { HttpError } = require('../errors');
const svc = require('../services/tryoutPaketService');

const router = express.Router();

const studentId = (req) => {
  const id = req.user && req.user.id;
  if (!id) throw new HttpError(401, 'UNAUTHORIZED', 'Harus login');
  return id;
};
const peran = async (id) => {
  const { rows } = await pool.query('SELECT role FROM students WHERE id = $1::uuid', [id]);
  return rows.length ? rows[0].role : 'siswa';
};
const jalan = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

router.get('/', jalan(async (req, res) => {
  const id = studentId(req);
  res.json(await svc.daftarPaketSiswa(pool, id, await peran(id)));
}));

router.post('/:id/mulai', jalan(async (req, res) => {
  const id = studentId(req);
  res.json(await svc.mulaiSesi(pool, id, await peran(id), req.params.id));
}));

router.get('/sesi/:sid', jalan(async (req, res) => res.json(await svc.ambilSesi(pool, studentId(req), req.params.sid))));

router.put('/sesi/:sid/jawab', jalan(async (req, res) => {
  res.json(await svc.simpanJawaban(pool, studentId(req), req.params.sid, req.body));
}));

router.post('/sesi/:sid/selesai-bagian', jalan(async (req, res) => {
  res.json(await svc.selesaiBagian(pool, studentId(req), req.params.sid));
}));

router.get('/sesi/:sid/hasil', jalan(async (req, res) => res.json(await svc.hasilSesi(pool, studentId(req), req.params.sid))));

module.exports = router;
