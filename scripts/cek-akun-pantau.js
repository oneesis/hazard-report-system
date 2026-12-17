// Cek: token akun perusahaan (role PERUSAHAAN) ditolak untuk aksi tulis & aksi pribadi. Jalankan: node scripts/cek-akun-pantau.js
process.env.JWT_SECRET = 'uji';
const path = require('path').resolve(__dirname, '..');
const jwt = require(path + '/node_modules/jsonwebtoken');
const handler = require(path + '/api/index.js');
const tok = jwt.sign({ nik: 'PT:rml-ebl', nama: 'x', role: 'PERUSAHAAN', perusahaan: 'PT RML', semua: false }, 'uji');
const call = (method, query, body) => new Promise((done) => {
  const res = { headers: {}, setHeader() {}, status(c) { this.c = c; return this; }, json(b) { done([this.c, b.message]); }, end() { done([this.c]); } };
  handler({ method, query, body, headers: { authorization: 'Bearer ' + tok } }, res);
});
(async () => {
  const cases = [['POST', {}, { action: 'submitHazardReport' }], ['POST', {}, { action: 'proposeChange' }],
    ['GET', { action: 'getMyObj' }], ['GET', { action: 'getPendingChanges' }], ['GET', { action: 'saveDraft' }]];
  for (const c of cases) { const [code, msg] = await call(...c); console.log(c[2]?.action || c[1].action, code, msg); if (code !== 403) process.exitCode = 1; }
})();
