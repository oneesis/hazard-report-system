// Perekam hanya-baca query Neon inti-ebl (dipakai workflow rekam-neon.yml).
// Tiap 4 mnt: delta pg_stat_statements per (role, query); juga menjaga DB tetap hidup agar statistik tak ter-reset.
// Hasil: rekam-laporan.txt (total + per jam WITA). Argumen: lama rekam dalam menit.
const fs = require('fs');
const { neon } = require('@neondatabase/serverless');
const s = neon(process.env.NEON_INTI_URL);
const AKHIR = Date.now() + Number(process.argv[2] || 340) * 60e3;
const tot = new Map(), perJam = new Map(), ukuran = new Map();
let lama = new Map(), reset = null;
const q = (t) => s(Object.assign([t], { raw: [t] }));
const wita = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');

async function byteBaris(query) { // perkiraan byte/baris untuk "SELECT data|* FROM tabel"
  const m = query.match(/^\s*select\s+(?:data|\*)\s+from\s+([a-z_."]+)\s*$/i);
  if (!m) return null;
  if (!ukuran.has(m[1])) { try { ukuran.set(m[1], (await q(`SELECT avg(length(x::text))::int b FROM ${m[1]} x`))[0].b); } catch { ukuran.set(m[1], null); } }
  return ukuran.get(m[1]);
}
async function langkah() {
  const r = +new Date((await s`select stats_reset from pg_stat_statements_info`)[0].stats_reset);
  const baru = new Map((await s`select o.rolname r, queryid::text id, sum(calls)::int c, sum(rows)::int n, max(query) q
    from pg_stat_statements p join pg_roles o on o.oid = p.userid where o.rolname <> 'cloud_admin' group by 1, 2`).map((x) => [x.r + '|' + x.id, x]));
  if (reset !== null && r !== reset) { console.log(wita(), 'statistik ter-reset (compute restart)'); lama = new Map(); }
  const jam = wita().slice(0, 13).replace(' ', 'T');
  for (const [k, x] of baru) {
    const l = lama.get(k), dc = x.c - (l?.c || 0), dn = x.n - (l?.n || 0);
    if (reset === null || (dc <= 0 && dn <= 0)) continue; // langkah pertama = titik awal saja
    for (const m of [tot, (perJam.get(jam) || perJam.set(jam, new Map()).get(jam))]) {
      const t = m.get(k) || { r: x.r, q: x.q, c: 0, n: 0 }; t.c += dc; t.n += dn; m.set(k, t);
    }
  }
  lama = baru; reset = r;
}
async function lapor() {
  const rows = [];
  for (const x of tot.values()) { const b = await byteBaris(x.q); rows.push({ ...x, mb: b ? (x.n * b) / 2 ** 20 : null }); }
  rows.sort((a, b) => (b.mb ?? b.n / 2000) - (a.mb ?? a.n / 2000));
  let out = `Rekam ${wita()} (WITA)\n\nTOP QUERY (MB = perkiraan, hanya utk SELECT data/* FROM tabel)\n`;
  for (const x of rows.slice(0, 60)) out += `${x.r.padEnd(14)} ${String(x.c).padStart(6)}x ${String(x.n).padStart(8)} baris ${x.mb != null ? x.mb.toFixed(1).padStart(7) + ' MB' : '          '} | ${x.q.replace(/\s+/g, ' ').slice(0, 220)}\n`;
  out += '\nPER JAM (WITA): total baris | 5 query teratas (role:baris:query)\n';
  for (const [jam, m] of [...perJam].sort()) {
    const a = [...m.values()].sort((x, y) => y.n - x.n);
    out += `${jam.slice(5)}  ${a.reduce((t, x) => t + x.n, 0)} | ` + a.slice(0, 5).map((x) => `${x.r}:${x.n}:${x.q.replace(/\s+/g, ' ').slice(0, 70)}`).join(' || ') + '\n';
  }
  fs.writeFileSync('rekam-laporan.txt', out);
}
(async () => {
  let terakhir = 0;
  while (Date.now() < AKHIR) {
    try { await langkah(); } catch (e) { console.log(wita(), 'galat', e.message.slice(0, 120)); }
    if (Date.now() - terakhir > 30 * 60e3) { terakhir = Date.now(); await lapor().catch(() => {}); }
    await new Promise((r) => setTimeout(r, Math.max(0, Math.min(240e3, AKHIR - Date.now()))));
  }
  await lapor();
  console.log(fs.readFileSync('rekam-laporan.txt', 'utf8'));
})();
