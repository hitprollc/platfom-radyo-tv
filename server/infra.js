// Nginx (antre wèb ak RTMP) ak Icecast.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DATA, RUN, HLS, MEDIA, ROOT, PORT, API_PORT, ICE_PORT, RTMP_PORT } from './config.js';
import { secret, log } from './db.js';
import { channels, outputs } from './channels.js';
import { Proc, proc } from './proc.js';

const modPath = ['/usr/lib/nginx/modules/ngx_rtmp_module.so', '/usr/share/nginx/modules/ngx_rtmp_module.so'].find((f) => fs.existsSync(f));
const x = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function nginxConf() {
  const tok = secret('internal');
  return `daemon off; worker_processes auto; pid ${RUN}/nginx.pid; error_log stderr warn;
events { worker_connections 8192; }
http {
  include /etc/nginx/mime.types; default_type application/octet-stream; access_log off; sendfile on; tcp_nopush on; server_tokens off;
  client_body_temp_path ${RUN}/ngx_body; proxy_temp_path ${RUN}/ngx_proxy; fastcgi_temp_path ${RUN}/ngx_f; uwsgi_temp_path ${RUN}/ngx_u; scgi_temp_path ${RUN}/ngx_s;
  gzip on; gzip_types text/css application/javascript application/json image/svg+xml application/vnd.apple.mpegurl; gzip_min_length 800; gzip_proxied any;
  set_real_ip_from 127.0.0.1; set_real_ip_from 10.0.0.0/8; set_real_ip_from 172.16.0.0/12; set_real_ip_from 192.168.0.0/16; set_real_ip_from fc00::/7; real_ip_header X-Forwarded-For; real_ip_recursive on;
  map $http_upgrade $conn { default upgrade; '' ''; }
  map $http_x_forwarded_proto $xproto { default $http_x_forwarded_proto; '' $scheme; }
  upstream api { server 127.0.0.1:${API_PORT}; keepalive 32; }
  server { listen ${PORT}; client_max_body_size 0;
    proxy_http_version 1.1; proxy_set_header Host $http_host; proxy_set_header X-Real-IP $remote_addr; proxy_set_header X-Forwarded-Proto $xproto; proxy_set_header Connection $conn; proxy_set_header Upgrade $http_upgrade;
    location ^~ /internal/ { return 404; }
    location ~ ^/hls/.+\\.(ts|m4s|mp4)$ { root ${path.dirname(HLS)}; rewrite ^/hls/(.*)$ /${path.basename(HLS)}/$1 break; add_header Access-Control-Allow-Origin *; add_header Cache-Control "public, max-age=60"; }
    location ~ ^/retou/\\d+/[\\w.-]+\\.ts$ { root ${DATA}; add_header Access-Control-Allow-Origin *; add_header Cache-Control "public, max-age=60"; }
    location ^~ /static/ { alias ${ROOT}/web/; add_header Cache-Control "public, max-age=300"; }
    location ^~ /_media/ { internal; alias ${MEDIA}/; }
    location ~ ^/listen/([a-z0-9-]+)/([A-Za-z0-9._-]+)$ { proxy_pass http://127.0.0.1:${ICE_PORT}/$1/$2?ip=$remote_addr&t=$arg_t; proxy_buffering off; proxy_read_timeout 1h; proxy_set_header Connection ''; proxy_set_header Referer $http_referer; add_header Access-Control-Allow-Origin * always; add_header Cache-Control "no-store" always; add_header X-Accel-Buffering no; }
    location / { proxy_pass http://api; proxy_request_buffering off; proxy_read_timeout 1h; proxy_send_timeout 1h; }
  } }
`;
}

// Yon sèl travayè pou RTMP: moun k ap voye a ak moun k ap li a dwe nan menm pwosesis la.
const rtmpConf = () => { const tok = secret('internal'); return `${modPath ? `load_module ${modPath};` : ''}
daemon off; worker_processes 1; pid ${RUN}/rtmp.pid; error_log stderr crit;
events { worker_connections 1024; }
rtmp { access_log off; server { listen ${RTMP_PORT}; chunk_size 4096; ping 20s; ping_timeout 10s;
  application live { live on; record off; wait_key on; wait_video on; drop_idle_publisher 12s;
    allow play 127.0.0.1; deny play all;
    on_publish http://127.0.0.1:${API_PORT}/internal/${tok}/rtmp/on; on_publish_done http://127.0.0.1:${API_PORT}/internal/${tok}/rtmp/off; } } }
`; };

function iceConf() {
  const base = `http://127.0.0.1:${API_PORT}/internal/${secret('internal')}/ice`;
  const mounts = channels('rd').flatMap((c) => outputs(c.id).filter((o) => o.enabled).map((o) => `
  <mount type="normal"><mount-name>/${x(c.slug)}/${x(o.name)}</mount-name><max-listeners>${+c.cfg.maxview || 1000}</max-listeners><burst-size>${o.bitrate * 125 * 3}</burst-size><hidden>1</hidden>${c.cfg.intro_files?.[o.name] ? `<intro>/${c.cfg.intro_files[o.name]}</intro>` : ''}
   <authentication type="url"><option name="listener_add" value="${base}/add"/><option name="listener_remove" value="${base}/remove"/><option name="auth_header" value="icecast-auth-user: 1"/></authentication></mount>`)).join('');
  return `<icecast><location>-</location><admin>admin@localhost</admin>
 <limits><clients>20000</clients><sources>200</sources><queue-size>1048576</queue-size><client-timeout>30</client-timeout><header-timeout>15</header-timeout><source-timeout>10</source-timeout><burst-on-connect>1</burst-on-connect><burst-size>65535</burst-size></limits>
 <authentication><source-password>${secret('ice_source')}</source-password><relay-password>${secret('ice_relay')}</relay-password><admin-user>admin</admin-user><admin-password>${secret('ice_admin')}</admin-password></authentication>
 <hostname>localhost</hostname><listen-socket><port>${ICE_PORT}</port><bind-address>127.0.0.1</bind-address></listen-socket>${mounts}
 <fileserve>0</fileserve>
 <paths><basedir>/usr/share/icecast2</basedir><logdir>${RUN}</logdir><webroot>${DATA}/intro</webroot><adminroot>/usr/share/icecast2/admin</adminroot></paths>
 <logging><accesslog>-</accesslog><errorlog>icecast.log</errorlog><loglevel>2</loglevel><logsize>5000</logsize></logging><security><chroot>0</chroot></security></icecast>`;
}

const write = (f, s) => { const p = path.join(RUN, f); if (fs.existsSync(p) && fs.readFileSync(p, 'utf8') === s) return false; fs.writeFileSync(p, s, { mode: 0o600 }); return true; };

export function startInfra() {
  write('nginx.conf', nginxConf()); write('rtmp.conf', rtmpConf()); write('icecast.xml', iceConf());
  const t = spawnSync('nginx', ['-t', '-c', `${RUN}/nginx.conf`, '-e', 'stderr']); if (t.status) log('ERÈ', 'nginx', t.stderr.toString());
  new Proc('nginx', { title: 'Sèvè wèb', sub: 'Nginx', cmd: 'nginx', args: ['-c', `${RUN}/nginx.conf`, '-e', 'stderr'] }).start();
  new Proc('rtmp', { title: 'Antre live RTMP', sub: 'Nginx RTMP', cmd: 'nginx', args: ['-c', `${RUN}/rtmp.conf`, '-e', 'stderr'] }).start();
  // Icecast refize kouri kòm root: nan kontenè a tout bagay kouri ak yon itilizatè senp.
  const opts = process.getuid?.() === 0 && process.env.ICE_UID ? { uid: +process.env.ICE_UID, gid: +process.env.ICE_UID } : {};
  if (opts.uid) { fs.chownSync(RUN, opts.uid, opts.gid); fs.chownSync(`${RUN}/icecast.xml`, opts.uid, opts.gid); }
  new Proc('icecast', { title: 'Sèvè son', sub: 'Icecast', cmd: 'icecast2', args: ['-c', `${RUN}/icecast.xml`], opts }).start();
}
/** Icecast reli konfigirasyon li san l pa koupe moun k ap koute yo. */
fs.mkdirSync(path.join(DATA, 'intro'), { recursive: true });
export function reloadIcecast() { if (write('icecast.xml', iceConf())) proc('icecast')?.signal('SIGHUP'); }

export async function iceAdmin(q) {
  const r = await fetch(`http://127.0.0.1:${ICE_PORT}/admin/${q}`, { headers: { authorization: 'Basic ' + Buffer.from('admin:' + secret('ice_admin')).toString('base64') }, signal: AbortSignal.timeout(4000) });
  return r.text();
}
