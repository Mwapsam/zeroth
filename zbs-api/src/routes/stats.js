const express = require('express');
const router = express.Router();
const { getDB } = require('../db');

router.get('/platform', (_req, res) => {
  const db = getDB();
  res.json({ data: {
    coreServices: db.services.length,
    clients: '1M+', services: 250, rating: 4.8, countries: 15, loans: '5K+',
    partners: db.partners.length, users: db.users.length, adverts: db.adverts.length
  }});
});

module.exports = router;