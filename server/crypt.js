import crypto from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(crypto.scrypt), N = { N: 16384, r: 8, p: 1 };
export async function hash(p) { const s = crypto.randomBytes(16), k = await scrypt(p, s, 32, N); return `s1$${s.toString('base64')}$${k.toString('base64')}`; }
export async function verify(p, h) { const [v, s, k] = String(h).split('$'); if (v !== 's1') return false; const a = Buffer.from(k, 'base64'), b = await scrypt(p, Buffer.from(s, 'base64'), 32, N); return crypto.timingSafeEqual(a, b); }
export const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
