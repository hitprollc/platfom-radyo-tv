// Dekò ki bouje dèyè yon chèn: twal limyè pou TV, onn son pou radyo. Li fèt ak yon ti shader, pa ak yon videyo: li pa depanse entènèt.
import { html, useEffect, useRef } from '../../vendor/preact.js';

const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FS = `precision highp float;uniform vec2 r;uniform float t,k,e,z;uniform vec3 a,b;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
vec3 twal(vec2 p,vec3 a,vec3 b){vec2 q=p*.62+z;for(float i=1.;i<4.;i++){q.x+=.62/i*sin(i*1.35*q.y+t*.22+z);q.y+=.5/i*cos(i*1.2*q.x+t*.17);}
float f=q.x*2.2+q.y*1.5,s=.5+.5*sin(f*1.6),d=s*s*(3.-2.*s),y=.5+.5*sin(f*19.+sin(q.y*3.)*2.),l=pow(.5+.5*sin(f*1.6-.9),14.);
vec3 c=mix(b*.35,a,d*.92)*(.16+.84*d);c*=.86+.14*y;c+=mix(a,vec3(1.,.86,.68),.6)*l*.38;return c*mix(.55,1.,smoothstep(-2.,.8,p.y));}
vec3 onn(vec2 p){vec2 q=p-vec2(0.,.2);float d=length(q),g=atan(q.y,q.x),m=n(vec2(cos(g),sin(g))*1.6+d*1.5-t*.2+z)*.55,c=0.;
for(float i=0.;i<9.;i++){float R=.34+i*.135+.045*sin(g*3.+t*.5+i*.6+z)*(1.+e)+.035*sin(g*7.-t*.8+i);float w=abs(d-R);c+=.0036/(w+.0035)*(1.-i*.085);}
return mix(b,a,clamp(1.3-d,0.,1.))*(.62*exp(-d*1.25)+m*.32*exp(-d*.6)*smoothstep(0.,.4,d))+mix(a,vec3(.86,.95,1.),.35)*c*.28;}
void main(){vec2 p=(gl_FragCoord.xy*2.-r)/min(r.x,r.y);float w=smoothstep(.1,1.3,p.x*.55-p.y*.75+.35);vec3 c=k<.5?twal(p,a,b):k<1.5?onn(p):twal(p,mix(a,vec3(.2,.5,1.),w),mix(b,vec3(.03,.1,.36),w));
c*=1.-.28*smoothstep(.5,2.1,length(p*vec2(.9,.6)));c+=(h(gl_FragCoord.xy+t)-.5)*.022;gl_FragColor=vec4(max(c,vec3(.032,.036,.046)),1.);}`;
const rgb = (x) => [1, 3, 5].map((i) => (parseInt(x.slice(i, i + 2), 16) / 255) ** 1.15);
/** Chak chèn gen pwòp nyans pa li, men TV toujou cho, radyo toujou ble. kind "de": tou de, pou ekran ki pa yon chèn. */
const TON = { tv: [['#ff7a2e', '#5a1206'], ['#ff9b3d', '#6b1030'], ['#ff5c3a', '#3d0d1c'], ['#ffb14a', '#5c2204']], rd: [['#4a9dff', '#0a1f5c'], ['#3cc4ff', '#0b2a6b'], ['#6d8bff', '#161456'], ['#35b5e8', '#073352']] };
export function Deko({ kind = 'tv', n = 0, on = true, e = 0 }) {
  const c = useRef(), E = useRef(e); E.current = e;
  useEffect(() => {
    const el = c.current, g = el.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' }); if (!g) return;
    const sh = (y, s) => { const x = g.createShader(y); g.shaderSource(x, s); g.compileShader(x); return x; }, P = g.createProgram(); g.attachShader(P, sh(g.VERTEX_SHADER, VS)); g.attachShader(P, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(P); if (!g.getProgramParameter(P, g.LINK_STATUS)) return; g.useProgram(P);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); const l = g.getAttribLocation(P, 'p'); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 2, g.FLOAT, false, 0, 0);
    const U = Object.fromEntries(['r', 't', 'k', 'e', 'z', 'a', 'b'].map((x) => [x, g.getUniformLocation(P, x)])), T = (TON[kind] || TON.tv)[n % 4]; g.uniform3fv(U.a, rgb(T[0])); g.uniform3fv(U.b, rgb(T[1])); g.uniform1f(U.k, { tv: 0, rd: 1 }[kind] ?? 2); g.uniform1f(U.z, n * 1.7);
    // Yon imaj twoub pa bezwen tout piksèl yo: mwatye gwosè a, 30 imaj pa segonn, epi batri a rete.
    const fit = () => { const k = kind === 'rd' ? 1 : .6; el.width = Math.max(1, el.clientWidth * k); el.height = Math.max(1, el.clientHeight * k); g.viewport(0, 0, el.width, el.height); g.uniform2f(U.r, el.width, el.height); };
    let raf, last = 0, v = 0; const still = matchMedia('(prefers-reduced-motion:reduce)').matches, draw = (t) => { g.uniform1f(U.t, t / 1000 + 20); v += (E.current - v) * .08; g.uniform1f(U.e, v); g.drawArrays(g.TRIANGLES, 0, 3); }, loop = (t) => { raf = requestAnimationFrame(loop); if (t - last < 32) return; last = t; draw(t); };
    fit(); draw(0); const ro = new ResizeObserver(() => { fit(); draw(last); }); ro.observe(el); if (on && !still) raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); g.getExtension('WEBGL_lose_context')?.loseContext(); };
  }, [kind, n, on]);
  return html`<canvas ref=${c} key=${kind + n + on} class="deko" aria-hidden="true"></canvas>`;
}
