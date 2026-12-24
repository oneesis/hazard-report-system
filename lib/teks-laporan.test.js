const test = require('node:test');
const assert = require('node:assert');
const { teksBermakna, md5Foto, kunciDeskripsi } = require('./teks-laporan');

test('deskripsi asal isi ditolak, deskripsi wajar lolos', () => {
  for (const s of ['a', '.', '...', 'Bahaya', 'Tersetrum', 'aaaaaaaaaaaaaaaaaaaa', 'Q', '']) assert.equal(teksBermakna(s, 15), false, s);
  for (const s of ['Sampah berserakan', 'Pohon tumbang ke jalan angkut', 'Kabel terkelupas di panel office']) assert.equal(teksBermakna(s, 15), true, s);
});
test('tindakan minimal 5 huruf', () => {
  assert.equal(teksBermakna('a', 5), false);
  assert.equal(teksBermakna('Merapikan', 5), true);
  assert.equal(teksBermakna('Di perbaiki', 5), true);
});
test('md5 foto = md5 byte gambar, tunggal maupun JSON array', () => {
  const b = 'data:image/jpeg;base64,' + Buffer.from('abc').toString('base64');
  const h = '900150983cd24fb0d6963f7d28e17f72'; // md5("abc")
  assert.deepEqual(md5Foto(b), [h]);
  assert.deepEqual(md5Foto(JSON.stringify([b, b])), [h, h]);
  assert.deepEqual(md5Foto(''), []);
});
test('kunci deskripsi', () => assert.equal(kunciDeskripsi('  Pohon   Tumbang '), 'pohon tumbang'));
