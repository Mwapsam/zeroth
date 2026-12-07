const express = require('express');
const router = express.Router();
const { getDB, saveDB } = require('../db');
const { authenticate } = require('../middleware/auth');

router.get('/profile', authenticate, (req, res) => {
  const wallet = getDB().wallets.find(w => w.userId === req.user.id);
  const { passwordHash, ...safe } = req.user;
  res.json({ data: { ...safe, wallet } });
});

router.put('/profile', authenticate, (req, res) => {
  const allowed = ['name', 'email', 'phone', 'country', 'avatar'];
  for (const k of allowed) if (req.body[k] !== undefined) req.user[k] = req.body[k];
  saveDB();
  const { passwordHash, ...safe } = req.user;
  res.json({ data: safe });
});

module.exports = router;