// Aturan isi laporan (2026-12-24). Laporan asal isi ("a", ".", "Bahaya") tidak bisa
// ditindaklanjuti PIC. Aturan yang sama disalin di script.js (form tanpa bundler).
const crypto = require('crypto');

/** Teks bermakna: cukup huruf dan tidak berulang satu huruf ("aaaaaaaaaaaaaaa"). */
function teksBermakna(s, minHuruf) {
  const huruf = String(s || '').toLowerCase().replace(/[^a-z]/g, '');
  return huruf.length >= minHuruf && new Set(huruf).size >= Math.min(4, minHuruf);
}

/** md5 tiap foto base64 (field form: satu data URL atau JSON array). Sama dengan md5Checksum Google Drive. */
function md5Foto(field) {
  if (!field) return [];
  let list = Array.isArray(field) ? field : [field];
  if (!Array.isArray(field) && String(field).trim().startsWith('[')) { try { list = JSON.parse(field); } catch {} }
  return list.filter(Boolean).map((b) => crypto.createHash('md5')
    .update(Buffer.from(String(b).replace(/^data:.+;base64,/, ''), 'base64')).digest('hex'));
}

/** Kunci deskripsi untuk deteksi dobel: huruf kecil, spasi dirapikan. */
const kunciDeskripsi = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

module.exports = { teksBermakna, md5Foto, kunciDeskripsi };
