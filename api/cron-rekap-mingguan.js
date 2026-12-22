// Cron Senin 07.00 WITA (C5, 2026-12-22): rekap laporan Hazard/Inspeksi Open/Progress ke tiap PIC,
// Dept Head/Section Head departemennya, dan SHE. Logika di api/index.js (cronRekapMingguan). ?dry=1 = hitung saja.
const api = require('./index.js');

module.exports = async (req, res) => {
  if (process.env.CRON_SECRET && req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`)
    return res.status(401).json({ error: 'Unauthorized' });
  try {
    res.json(await api.cronRekapMingguan({ dry: (req.query || {}).dry === '1' }));
  } catch (e) {
    console.error('[cron-rekap-mingguan]', e.message);
    res.status(500).json({ status: 'error', message: e.message });
  }
};
