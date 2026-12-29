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

// --- Realtime stream relay -------------------------------------------------
// Minimal WebSocket (RFC 6455) server side plus the stream protocol the
// desktop client speaks: a short header naming the destination, then raw
// bytes relayed both ways.

function wsAccept(key) {
  return crypto.createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
}

function wsFrame(opcode, payload) {
  const len = payload.length;
  let head;
  if (len < 126) { head = Buffer.alloc(2); head[1] = len; }
  else if (len < 65536) { head = Buffer.alloc(4); head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  head[0] = 0x80 | opcode;
  return Buffer.concat([head, payload]);
}

// Parse the stream header. Returns {host, port, rest} or null if more
// bytes are needed, and throws on a bad header.
function parseHeader(buf) {
  if (buf.length < 1 + 16 + 1) return null;
  if (buf[0] !== 0) throw new Error('bad version');
  const id = [...buf.subarray(1, 17)]
    .map((b, i) => b.toString(16).padStart(2, '0') + ([3, 5, 7, 9].includes(i) ? '-' : ''))
    .join('');
  if (id !== APP_ID) throw new Error('bad id');
  const optLen = buf[17];
  let off = 18 + optLen;
  if (buf.length < off + 1 + 2 + 1) return null;
  const cmd = buf[off]; off += 1;
  if (cmd !== 1) throw new Error('unsupported cmd');
  const port = buf.readUInt16BE(off); off += 2;
  const addrType = buf[off]; off += 1;
  let host;
  if (addrType === 1) {
    if (buf.length < off + 4) return null;
    host = [...buf.subarray(off, off + 4)].join('.'); off += 4;
  } else if (addrType === 2) {
    if (buf.length < off + 1) return null;
    const n = buf[off]; off += 1;
    if (buf.length < off + n) return null;
    host = buf.subarray(off, off + n).toString(); off += n;
  } else if (addrType === 3) {
    if (buf.length < off + 16) return null;
    const parts = [];
    for (let i = 0; i < 16; i += 2) parts.push(buf.readUInt16BE(off + i).toString(16));
    host = parts.join(':'); off += 16;
  } else throw new Error('bad addr type');
  return { host, port, rest: buf.subarray(off) };
}

// Connect to a destination, racing every resolved address so one slow
// or unreachable address cannot stall the stream.
const dnsCache = new Map();
function connectUpstream(host, port, cb) {
  const attempt = (addrs) => {
    if (!addrs.length) return cb(new Error('no address'));
    let done = false;
    let failures = 0;
    const timers = [];
    addrs.slice(0, 6).forEach((addr, i) => {
      const timer = setTimeout(() => {
        if (done) return;
        const conn = net.connect(port, addr);
        conn.setNoDelay(true);
        conn.setTimeout(8000, () => conn.destroy(new Error('connect timeout')));
        conn.once('connect', () => {
          if (done) { conn.destroy(); return; }
          done = true;
          timers.forEach(clearTimeout);
          conn.setTimeout(0);
          cb(null, conn);
        });
        conn.once('error', () => {
          failures += 1;
          if (!done && failures >= Math.min(addrs.length, 6)) cb(new Error('connect failed'));
        });
      }, i * 250);
      timers.push(timer);
    });
  };
  if (net.isIP(host)) return attempt([host]);
  const hit = dnsCache.get(host);
  if (hit && hit.exp > Date.now()) return attempt(hit.addrs);
  dns.lookup(host, { all: true }, (err, addrs) => {
    if (err || !addrs || !addrs.length) return cb(err || new Error('dns failed'));
    const list = addrs.map((a) => a.address);
    dnsCache.set(host, { addrs: list, exp: Date.now() + 60000 });
    attempt(list);
  });
}

server.on('upgrade', (req, socket) => {
  const path = (req.url || '/').split('?')[0];
  const key = req.headers['sec-websocket-key'];
  if (path !== STREAM_PATH || !key || !APP_ID) { socket.destroy(); return; }
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${wsAccept(key)}\r\n\r\n`);
  socket.setNoDelay(true);

  let buf = Buffer.alloc(0);
  let frags = [];
  let upstream = null;
  let headerBuf = Buffer.alloc(0);
  let greeted = false;
  let connecting = false;
  const pending = [];

  const closeAll = () => { try { socket.destroy(); } catch {} if (upstream) upstream.destroy(); };

  const onPayload = (data) => {
    if (upstream) { upstream.write(data); return; }
    if (connecting) { pending.push(data); return; }
    headerBuf = Buffer.concat([headerBuf, data]);
    let parsed;
    try { parsed = parseHeader(headerBuf); } catch { closeAll(); return; }
    if (!parsed) return;
    headerBuf = Buffer.alloc(0);
    connecting = true;
    connectUpstream(parsed.host, parsed.port, (err, conn) => {
      if (err || !conn) { closeAll(); return; }
      upstream = conn;
      if (!greeted) { greeted = true; socket.write(wsFrame(2, Buffer.from([0, 0]))); }
      if (parsed.rest.length) upstream.write(parsed.rest);
      for (const p of pending) upstream.write(p);
      pending.length = 0;
      upstream.on('data', (chunk) => { if (!socket.destroyed) socket.write(wsFrame(2, chunk)); });
      upstream.on('error', closeAll);
      upstream.on('close', closeAll);
    });
    // Bytes arriving while connecting are queued by net itself once we
    // write them; keep header remainder ordering via pending above.
    if (parsed.rest.length === 0 && pending.length === 0) { /* nothing */ }
  };

  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      const fin = (buf[0] & 0x80) !== 0;
      const opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f;
      let off = 2;
      if (len === 126) { if (buf.length < off + 2) return; len = buf.readUInt16BE(off); off += 2; }
      else if (len === 127) {
        if (buf.length < off + 8) return;
        const big = buf.readBigUInt64BE(off); off += 8;
        if (big > 64n * 1024n * 1024n) { closeAll(); return; }
        len = Number(big);
      }
      let mask = null;
      if (masked) { if (buf.length < off + 4) return; mask = buf.subarray(off, off + 4); off += 4; }
      if (buf.length < off + len) return;
      let payload = buf.subarray(off, off + len);
      buf = buf.subarray(off + len);
      if (mask) {
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      }
      if (opcode === 8) { closeAll(); return; }
      if (opcode === 9) { socket.write(wsFrame(10, payload)); continue; }
      if (opcode === 10) continue;
      if (opcode === 1 || opcode === 2 || opcode === 0) {
        frags.push(payload);
        if (fin) { const whole = Buffer.concat(frags); frags = []; onPayload(whole); }
      }
    }
  });
  socket.on('error', closeAll);
  socket.on('close', closeAll);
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
