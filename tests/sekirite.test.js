// Koneksyon an 2 etap ak siyati S3, verifye ak egzanp ofisyèl yo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'seki-')); process.env.DATA_DIR = tmp; process.env.LOG = 'off';
const db = await import('../server/db.js'), de = await import('../server/deetap.js'), s3 = await import('../server/deyo.js'), { sha } = await import('../server/crypt.js');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('kòd 2 etap: menm rezilta ak RFC 6238', () => {
  const s = de.b32(Buffer.from('12345678901234567890')); assert.equal(s, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  for (const [t, c] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']]) assert.equal(de.code(s, Math.floor(t / 30)), c);
  const k = de.match(s, '287082', 0, 59000); assert.equal(k, 1); assert.equal(de.match(s, '287082', k, 59000), 0, 'yon kòd pa sèvi 2 fwa'); assert.equal(de.match(s, '287082', 0, 200000), 0, 'yon vye kòd pa pase');
});
test('kòd sekou: chak kòd pase yon sèl fwa', () => {
  const id = db.insert('users', { email: 'a@b.c', name: 'A', pass: 'x', role: 'admin', totp: de.b32(Buffer.alloc(20, 1)), totp_codes: JSON.stringify([sha('ABCDE23456')]) }), u = () => db.get('SELECT * FROM users WHERE id=?', id);
  assert.equal(de.pass2(u(), 'zzzzz-zzzzz'), false); assert.equal(de.pass2(u(), 'abcde-23456'), true); assert.equal(de.pass2(u(), 'abcde-23456'), false);
});
test('siyati S3: egzanp ki nan dokiman AWS la', () => {
  const c = { key: 'AKIAIOSFODNN7EXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', region: 'us-east-1' }, e = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const h = s3.sign(c, 'GET', new URL('https://examplebucket.s3.amazonaws.com/test.txt'), { range: 'bytes=0-9', 'x-amz-content-sha256': e }, new Date('2013-05-24T00:00:00Z')); assert.match(h.authorization, /Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
  const l = s3.sign(c, 'GET', new URL('https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J'), { 'x-amz-content-sha256': e }, new Date('2013-05-24T00:00:00Z')); assert.match(l.authorization, /Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7$/);
  assert.match(s3.presign(c, 'test.txt', 86400, new Date('2013-05-24T00:00:00Z'), 'https://examplebucket.s3.amazonaws.com/test.txt'), /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/);
});
