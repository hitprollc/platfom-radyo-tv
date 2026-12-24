// Tout chemen ak pò yo soti isit la. Chak valè ka chanje ak yon varyab anviwònman.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const env = process.env;
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA = path.resolve(env.DATA_DIR || path.join(ROOT, 'data'));
export const RUN = path.resolve(env.RUN_DIR || path.join(DATA, 'run'));
export const HLS = path.resolve(env.HLS_DIR || path.join(RUN, 'hls'));
export const MEDIA = path.join(DATA, 'media');
export const BACKUPS = path.join(DATA, 'backups');
export const PORT = +(env.PORT || 8080); // nginx, sèl pòt antre pou navigatè yo
export const API_PORT = +(env.API_PORT || 8081); // sèvè Node la, sou 127.0.0.1 sèlman
export const ICE_PORT = +(env.ICE_PORT || 8000); // Icecast, sou 127.0.0.1 sèlman
export const RTMP_PORT = +(env.RTMP_PORT || 1935);
export const DJ_PORTS = (env.DJ_PORTS || '8100-8119').split('-').map(Number);
export const SRT_PORTS = (env.SRT_PORTS || '9000-9019').split('-').map(Number);
export const FONT = env.FONT_FILE || '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
export const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'))).version;

for (const d of [DATA, RUN, HLS, MEDIA, BACKUPS]) fs.mkdirSync(d, { recursive: true });
