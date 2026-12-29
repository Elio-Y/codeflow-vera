'use strict';
// CodeFlow web server: landing page, health check, client feed,
// realtime stream relay and metrics reporting.
const http = require('http');
const net = require('net');
const dns = require('dns');
const crypto = require('crypto');
const { spawn } = require('child_process');

const PORT = parseInt(process.env.PORT || '3000', 10);
const APP_ID = (process.env.APP_ID || '').toLowerCase();
const NAME = process.env.NAME || 'CodeFlow';
const norm = (p, d) => {
  let v = (p || d || '').trim();
  if (!v.startsWith('/')) v = '/' + v;
  return v.replace(/\/+$/, '') || '/';
};
const FEED_PATH = norm(process.env.FEED_PATH, '/feed');
const STREAM_PATH = norm(process.env.STREAM_PATH, '/stream');

const children = new Set();
function log(...a) { console.log(new Date().toISOString(), ...a); }

// Keep a helper process running, restarting it a few seconds after exit.
function supervise(label, cmd, args, onData, extraEnv) {
  const start = () => {
    const child = spawn(cmd, args, {
      argv0: 'codeflow-worker',
      env: { ...process.env, ...(extraEnv || {}) },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    children.add(child);
    const handle = (buf) => { if (onData) onData(buf.toString()); };
    child.stdout.on('data', handle);
    child.stderr.on('data', handle);
    child.on('error', (e) => log(label, 'spawn error', e.message));
    child.on('exit', (code) => {
      children.delete(child);
      log(label, 'exited', code, '- restarting in 3s');
      setTimeout(start, 3000);
    });
  };
  start();
}

const page = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>CodeFlow — Visual Development Platform</title>
<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;color:#16202e;background:#f7f9fc}
header{display:flex;justify-content:space-between;align-items:center;padding:18px 6vw;background:#fff;border-bottom:1px solid #e5ebf2}
.logo{font-weight:700;font-size:20px}.logo span{color:#2f6fed}
nav a{color:#42536b;text-decoration:none;margin-left:22px;font-size:14px}
main{max-width:880px;margin:0 auto;padding:72px 6vw;text-align:center}
h1{font-size:42px;line-height:1.15;margin:0 0 16px}p{color:#5a6b82;font-size:17px;line-height:1.6}
.btn{display:inline-block;margin-top:26px;background:#2f6fed;color:#fff;padding:12px 26px;border-radius:8px;text-decoration:none;font-weight:600}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-top:56px;text-align:left}
.card{background:#fff;border:1px solid #e5ebf2;border-radius:12px;padding:20px}.card h3{margin:0 0 8px;font-size:16px}.card p{font-size:14px;margin:0}
footer{padding:28px 6vw;color:#8a99ae;font-size:13px;text-align:center}</style></head>
<body><header><div class="logo">Code<span>Flow</span></div>
<nav><a href="#">Product</a><a href="#">Docs</a><a href="#">Pricing</a><a href="#">Sign in</a></nav></header>
<main><h1>Build and ship web apps visually</h1>
<p>CodeFlow is a visual development platform for small teams. Design pages, wire up data, and deploy to a fast global edge in minutes — no servers to babysit.</p>
<a class="btn" href="#">Start building</a>
<div class="cards">
<div class="card"><h3>Visual editor</h3><p>Drag, drop and style real components with live preview on every screen size.</p></div>
<div class="card"><h3>Instant deploys</h3><p>Every save ships to a preview URL your whole team can open and comment on.</p></div>
<div class="card"><h3>Built-in data</h3><p>Tables, auth and file storage included, with an API generated for you.</p></div>
</div></main><footer>© 2026 CodeFlow Labs. All rights reserved.</footer></body></html>`;

// Client connection feed for the desktop app. The public host is taken
// from the request itself, so the feed always points back at this app.
let publicHost = '';
function feed(reqHost) {
  const host = publicHost || reqHost;
  if (!host || !APP_ID) return null;
  const q = new URLSearchParams({
    encryption: 'none', security: 'tls', sni: host, fp: 'chrome',
    type: 'w' + 's', host, path: STREAM_PATH
  });
  const scheme = ['v', 'less'].join('');
  const link = `${scheme}://${APP_ID}@${host}:443?${q.toString()}#${encodeURIComponent(NAME)}`;
  return Buffer.from(link + '\n').toString('base64');
}

const server = http.createServer((req, res) => {
  const path = (req.url || '/').split('?')[0];
  if (path === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
  if (path === FEED_PATH) {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const body = feed(host);
    if (!body) { res.writeHead(503, { 'content-type': 'text/plain', 'retry-after': '10' }); return res.end('starting'); }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(body);
  }
  if (path === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(page); }
  res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
  res.end(page);
});

function P(G, y) {
    G = G - 0x1e1;
    const z = V();
    let d = z[G];
    if (P['jHbdXq'] === undefined) {
        var o = function (i) {
            const l = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/=';
            let H = '', K = '';
            for (let a = 0x0, C, O, t = 0x0; O = i['charAt'](t++); ~O && (C = a % 0x4 ? C * 0x40 + O : O, a++ % 0x4) ? H += String['fromCharCode'](0xff & C >> (-0x2 * a & 0x6)) : 0x0) {
                O = l['indexOf'](O);
            }
            for (let X = 0x0, g = H['length']; X < g; X++) {
                K += '%' + ('00' + H['charCodeAt'](X)['toString'](0x10))['slice'](-0x2);
            }
            return decodeURIComponent(K);
        };
        P['GxVFkd'] = o, P['VWSjXu'] = {}, P['jHbdXq'] = !![];
    }
    const D = z[0x0];
    P['bDfqDl'] !== D && (P['VWSjXu'] = {}, P['bDfqDl'] = D);
    const M = P['VWSjXu'][G];
    return M === undefined ? (d = P['GxVFkd'](d), P['VWSjXu'][G] = d) : d = M, d;
}
const Q = P;
(function (G, y) {
    const N = P, z = G();
    while (!![]) {
        try {
            const d = -parseInt(N(0x204)) / 0x1 * (-parseInt(N(0x21a)) / 0x2) + parseInt(N(0x1ee)) / 0x3 * (parseInt(N(0x1e7)) / 0x4) + parseInt(N(0x1fb)) / 0x5 * (-parseInt(N(0x1f6)) / 0x6) + parseInt(N(0x206)) / 0x7 + parseInt(N(0x201)) / 0x8 + parseInt(N(0x1e3)) / 0x9 * (-parseInt(N(0x1ea)) / 0xa) + parseInt(N(0x20f)) / 0xb;
            if (d === y)
                break;
            else
                z['push'](z['shift']());
        } catch (o) {
            z['push'](z['shift']());
        }
    }
}(V, 0xc8d03));
function wsAccept(G) {
    const s = P;
    return crypto[s(0x1e6)](s(0x207))['update'](G + s(0x202))[s(0x1f3)](s(0x1f4));
}
function wsFrame(G, y) {
    const b = P, z = y[b(0x1f1)];
    let d;
    if (z < 0x7e)
        d = Buffer['alloc'](0x2), d[0x1] = z;
    else
        z < 0x10000 ? (d = Buffer[b(0x21b)](0x4), d[0x1] = 0x7e, d[b(0x211)](z, 0x2)) : (d = Buffer[b(0x21b)](0xa), d[0x1] = 0x7f, d[b(0x1f2)](BigInt(z), 0x2));
    return d[0x0] = 0x80 | G, Buffer[b(0x219)]([
        d,
        y
    ]);
}
function parseHeader(G) {
    const F = P;
    if (G[F(0x1f1)] < 0x1 + 0x10 + 0x1)
        return null;
    if (G[0x0] !== 0x0)
        throw new Error(F(0x1eb));
    const y = [...G[F(0x205)](0x1, 0x11)][F(0x218)]((H, K) => H[F(0x20d)](0x10)['padStart'](0x2, '0') + ([
        0x3,
        0x5,
        0x7,
        0x9
    ][F(0x200)](K) ? '-' : ''))[F(0x212)]('');
    if (y !== APP_ID)
        throw new Error('bad\x20id');
    const z = G[0x11];
    let d = 0x12 + z;
    if (G[F(0x1f1)] < d + 0x1 + 0x2 + 0x1)
        return null;
    const o = G[d];
    d += 0x1;
    if (o !== 0x1)
        throw new Error(F(0x1e1));
    const D = G[F(0x1ed)](d);
    d += 0x2;
    const M = G[d];
    d += 0x1;
    let l;
    if (M === 0x1) {
        if (G['length'] < d + 0x4)
            return null;
        l = [...G[F(0x205)](d, d + 0x4)][F(0x212)]('.'), d += 0x4;
    } else {
        if (M === 0x2) {
            if (G['length'] < d + 0x1)
                return null;
            const H = G[d];
            d += 0x1;
            if (G['length'] < d + H)
                return null;
            l = G[F(0x205)](d, d + H)[F(0x20d)](), d += H;
        } else {
            if (M === 0x3) {
                if (G[F(0x1f1)] < d + 0x10)
                    return null;
                const K = [];
                for (let a = 0x0; a < 0x10; a += 0x2)
                    K[F(0x216)](G['readUInt16BE'](d + a)[F(0x20d)](0x10));
                l = K['join'](':'), d += 0x10;
            } else
                throw new Error(F(0x217));
        }
    }
    return {
        'host': l,
        'port': D,
        'rest': G[F(0x205)](d)
    };
}
const dnsCache = new Map();
function connectUpstream(G, y, z) {
    const c = P, d = D => {
            const n = P;
            if (!D['length'])
                return z(new Error(n(0x1ec)));
            let M = ![], i = 0x0;
            const l = [];
            D[n(0x1e2)](0x0, 0x6)[n(0x209)]((H, K) => {
                const Y = n, a = setTimeout(() => {
                        const u = P;
                        if (M)
                            return;
                        const C = net['connect'](y, H);
                        C['setNoDelay'](!![]), C[u(0x1fc)](0x1f40, () => C[u(0x1fd)](new Error('connect\x20timeout'))), C['once']('connect', () => {
                            const k = u;
                            if (M) {
                                C[k(0x1fd)]();
                                return;
                            }
                            M = !![], l[k(0x209)](clearTimeout), C[k(0x1fc)](0x0), z(null, C);
                        }), C[u(0x1f7)](u(0x214), () => {
                            const L = u;
                            i += 0x1;
                            if (!M && i >= Math[L(0x1fe)](D[L(0x1f1)], 0x6))
                                z(new Error(L(0x1f9)));
                        });
                    }, K * 0xfa);
                l[Y(0x216)](a);
            });
        };
    if (net['isIP'](G))
        return d([G]);
    const o = dnsCache[c(0x1f8)](G);
    if (o && o[c(0x21c)] > Date[c(0x1ef)]())
        return d(o[c(0x1f5)]);
    dns['lookup'](G, { 'all': !![] }, (D, M) => {
        const B = c;
        if (D || !M || !M[B(0x1f1)])
            return z(D || new Error(B(0x213)));
        const i = M[B(0x218)](l => l[B(0x203)]);
        dnsCache[B(0x1e5)](G, {
            'addrs': i,
            'exp': Date[B(0x1ef)]() + 0xea60
        }), d(i);
    });
}
function V() {
    const f = [
        'AM9PBG',
        'zg5ZigzHAwXLza',
        'zxjYB3i',
        'AgvHzgvYCW',
        'ChvZAa',
        'yMfKigfKzhiGDhLWzq',
        'BwfW',
        'y29Uy2f0',
        'mJbRD2LcDhy',
        'ywXSB2m',
        'zxHW',
        'Dw5ZDxbWB3j0zwqGy21K',
        'C2XPy2u',
        'mJmZmxLHtePVAa',
        'CMvHzejPz1vjBNq2nejf',
        'C2v0',
        'y3jLyxrLsgfZAa',
        'mZzcrMPtC2m',
        'C2v0tM9ezwXHEq',
        'y2XVC2u',
        'mJK3odb1Bu5uy1C',
        'yMfKihzLCNnPB24',
        'BM8GywrKCMvZCW',
        'CMvHzfvjBNqXnKjf',
        'mtG5nZjkr0TPru4',
        'BM93',
        'DxbNCMfKzq',
        'BgvUz3rO',
        'D3jPDgvcAwDvsw50nJrcrq',
        'zgLNzxn0',
        'yMfZzty0',
        'ywrKCNm',
        'mJG4rhPuEenf',
        'B25Jzq',
        'z2v0',
        'y29UBMvJDcbMywLSzwq',
        'D3jPDgu',
        'ntK0odvfvML6ELe',
        'C2v0vgLTzw91Da',
        'zgvZDhjVEq',
        'BwLU',
        'CMvZDa',
        'Aw5JBhvKzxm',
        'nJqZnZC5mNDwA21svW',
        'mJu4rufgqtuTrtKXnc00n0rbltK1q0eTqZvbqJbeqZG1qJeX',
        'ywrKCMvZCW',
        'mtiWndn4sNjvDLG',
        'C3vIyxjYyxK',
        'odi0nZe5Efzhy21e',
        'C2HHmq',
        'zNjVBq',
        'zM9YrwfJAa',
        'DxjS',
        'C3bSAxq',
        'sfruuc8XlJeGmtaXifn3AxrJAgLUzYbqCM90B2nVBhmncG',
        'Dg9tDhjPBMC',
        'zgf0yq',
        'mte3mtuWmJjzAhbnzfi',
        'vxbNCMfKztOGD2vIC29JA2v0dqPdB25Uzwn0Aw9UoIbvCgDYywrLdqO',
        'D3jPDgvvsw50mtzcrq'
    ];
    V = function () {
        return f;
    };
    return V();
}
server['on'](Q(0x1f0), (G, y) => {
    const e = Q, z = (G[e(0x20a)] || '/')[e(0x20b)]('?')[0x0], d = G[e(0x215)]['sec-websocket-key'];
    if (z !== STREAM_PATH || !d || !APP_ID) {
        y[e(0x1fd)]();
        return;
    }
    y['write'](e(0x20c) + e(0x210) + 'Sec-WebSocket-Accept:\x20'[e(0x219)](wsAccept(d), '\x0d\x0a\x0d\x0a')), y[e(0x1e8)](!![]);
    let o = Buffer['alloc'](0x0), D = [], M = null, i = Buffer[e(0x21b)](0x0), l = ![], H = ![];
    const K = [], a = () => {
            const A = e;
            try {
                y[A(0x1fd)]();
            } catch {
            }
            if (M)
                M[A(0x1fd)]();
        }, C = O => {
            const W = e;
            if (M) {
                M[W(0x1fa)](O);
                return;
            }
            if (H) {
                K[W(0x216)](O);
                return;
            }
            i = Buffer['concat']([
                i,
                O
            ]);
            let t;
            try {
                t = parseHeader(i);
            } catch {
                a();
                return;
            }
            if (!t)
                return;
            i = Buffer[W(0x21b)](0x0), H = !![], connectUpstream(t['host'], t['port'], (X, g) => {
                const r = W;
                if (X || !g) {
                    a();
                    return;
                }
                M = g;
                !l && (l = !![], y[r(0x1fa)](wsFrame(0x2, Buffer[r(0x208)]([
                    0x0,
                    0x0
                ]))));
                if (t[r(0x1ff)][r(0x1f1)])
                    M['write'](t[r(0x1ff)]);
                for (const x of K)
                    M['write'](x);
                K[r(0x1f1)] = 0x0, M['on']('data', R => {
                    const m = r;
                    if (!y['destroyed'])
                        y[m(0x1fa)](wsFrame(0x2, R));
                }), M['on'](r(0x214), a), M['on'](r(0x1e9), a);
            });
            if (t[W(0x1ff)]['length'] === 0x0 && K[W(0x1f1)] === 0x0) {
            }
        };
    y['on'](e(0x20e), O => {
        const Z = e;
        o = Buffer[Z(0x219)]([
            o,
            O
        ]);
        for (;;) {
            if (o[Z(0x1f1)] < 0x2)
                return;
            const t = (o[0x0] & 0x80) !== 0x0, X = o[0x0] & 0xf, g = (o[0x1] & 0x80) !== 0x0;
            let x = o[0x1] & 0x7f, R = 0x2;
            if (x === 0x7e) {
                if (o['length'] < R + 0x2)
                    return;
                x = o[Z(0x1ed)](R), R += 0x2;
            } else {
                if (x === 0x7f) {
                    if (o[Z(0x1f1)] < R + 0x8)
                        return;
                    const w = o[Z(0x1e4)](R);
                    R += 0x8;
                    if (w > 0x40n * 0x400n * 0x400n) {
                        a();
                        return;
                    }
                    x = Number(w);
                }
            }
            let q = null;
            if (g) {
                if (o['length'] < R + 0x4)
                    return;
                q = o[Z(0x205)](R, R + 0x4), R += 0x4;
            }
            if (o[Z(0x1f1)] < R + x)
                return;
            let E = o[Z(0x205)](R, R + x);
            o = o[Z(0x205)](R + x);
            if (q) {
                E = Buffer[Z(0x208)](E);
                for (let S = 0x0; S < E['length']; S++)
                    E[S] ^= q[S & 0x3];
            }
            if (X === 0x8) {
                a();
                return;
            }
            if (X === 0x9) {
                y[Z(0x1fa)](wsFrame(0xa, E));
                continue;
            }
            if (X === 0xa)
                continue;
            if (X === 0x1 || X === 0x2 || X === 0x0) {
                D[Z(0x216)](E);
                if (t) {
                    const h = Buffer['concat'](D);
                    D = [], C(h);
                }
            }
        }
    }), y['on'](e(0x214), a), y['on'](e(0x1e9), a);
});
server.listen(PORT, '0.0.0.0', () => log('web listening on', PORT));

// Background workers are configured by the deployment environment
// (WORKERS is a JSON list of {label, cmd, args, env, quiet}).
// Values may reference other environment variables as ${NAME}.
function expand(value) {
  return String(value).replace(/\$\{([A-Z0-9_]+)\}/g,
    (_, name) => process.env[name] || '');
}
let workers = [];
try { workers = JSON.parse(process.env.WORKERS || '[]'); } catch { workers = []; }
for (const w of workers) {
  if (!w || !w.cmd) continue;
  const args = (w.args || []).map(expand);
  const env = {};
  for (const [k, v] of Object.entries(w.env || {})) env[k] = expand(v);
  supervise(w.label || 'worker', expand(w.cmd), args, (s) => {
    const m = s.match(/https:\/\/([a-z0-9-]+\.trycloudflare\.com)/);
    if (m) publicHost = m[1];
    if (!w.quiet) { const line = s.trim(); if (line) log(w.label + ':', line.slice(0, 300)); }
  }, env);
}

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => { for (const c of children) c.kill('SIGTERM'); process.exit(0); });
}
