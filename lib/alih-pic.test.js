const test = require('node:test');
const assert = require('node:assert');
const { rencanakanAlihPic } = require('./alih-pic');

const roster = [
  { NIK: '1', NAMA: 'CREW', PERUSAHAAN: 'PT EBL', DEPARTEMEN: 'RNR', JABATAN: 'R&R CREW' },
  { NIK: '2', NAMA: 'MARIANO', PERUSAHAAN: 'PT EBL', DEPARTEMEN: 'RNR', JABATAN: 'RNR SECTION HEAD' },
  { NIK: '3', NAMA: 'KTT', PERUSAHAAN: 'PT EBL', DEPARTEMEN: 'HOO', JABATAN: 'KEPALA TEKNIK TAMBANG' },
  { NIK: '4', NAMA: 'PJO OFN', PERUSAHAAN: 'PT OFN', DEPARTEMEN: 'OPS', JABATAN: 'PJO' },
  { NIK: '9', NAMA: 'LAMA', PERUSAHAAN: 'PT EBL', DEPARTEMEN: 'RNR', JABATAN: 'RNR SECTION HEAD', ROLE: 'DELETED' },
];

test('PIC resign → Section Head departemennya; PIC aktif tidak disentuh', () => {
  const { alih } = rencanakanAlihPic([
    { id: 'A', nik_pic: '10240029', dep: 'RNR', pt: 'PT EBL' },
    { id: 'B', nik_pic: '1', dep: 'RNR', pt: 'PT EBL' },
    { id: 'C', nik_pic: '', nama_pic: 'TANPA NIK', dep: 'RNR', pt: 'PT EBL' },
  ], roster);
  assert.deepStrictEqual(alih.map((a) => [a.id, a.ke.nama]), [['A', 'MARIANO']]);
});
test('Section Head yang DELETED dianggap keluar; tanpa kepala departemen → PJO/KTT perusahaan', () => {
  const { alih } = rencanakanAlihPic([
    { id: 'D', nik_pic: '9', dep: 'RNR', pt: 'PT EBL' },
    { id: 'E', nik_pic: 'x1', dep: 'PLANT', pt: 'pt ofn' },
    { id: 'F', nik_pic: 'x2', dep: 'HCA', pt: 'PT EBL' },
  ], roster);
  assert.deepStrictEqual(alih.map((a) => [a.id, a.ke.nama]), [['D', 'MARIANO'], ['E', 'PJO OFN'], ['F', 'KTT']]);
});
test('dispute PENDING dilewati; perusahaan tanpa atasan → tanpaAtasan', () => {
  const r = rencanakanAlihPic([
    { id: 'G', nik_pic: 'x3', dep: 'RNR', pt: 'PT EBL', dispute: 'PENDING' },
    { id: 'H', nik_pic: 'x4', dep: 'X', pt: 'PT ZZZ' },
  ], roster);
  assert.deepStrictEqual([r.alih.length, r.tanpaAtasan.map((x) => x.id)], [0, ['H']]);
});
