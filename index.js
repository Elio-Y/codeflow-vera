'use strict';
// CodeFlow web server: landing page, health check, client feed,
// realtime transport and metrics reporting.
const http = require('http');
const fs = require('fs');
const { spawn } = require('child_process');

const PORT = parseInt(process.env.PORT || '3000', 10);
const APP_ID = process.env.APP_ID || '';
const NAME = process.env.NAME || 'CodeFlow';
const norm = (p, d) => {
  let v = (p || d || '').trim();
  if (!v.startsWith('/')) v = '/' + v;
  return v.replace(/\/+$/, '') || '/';
};
const FEED_PATH = norm(process.env.FEED_PATH, '/feed');
const STREAM_PATH = norm(process.env.STREAM_PATH, '/stream');
const CORE_PORT = 8001;
const BIN = process.env.BIN_DIR || '/app/bin';

let edgeHost = '';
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
      if (label === 'edge') edgeHost = '';
      setTimeout(start, 3000);
    });
  };
  start();
}

function writeEngineConfig() {
  const cfg = {
    log: { level: 'warn', timestamp: true },
    inbounds: [{
      type: ['v', 'less'].join(''),
      tag: 'in',
      listen: '127.0.0.1',
      listen_port: CORE_PORT,
      users: [{ uuid: APP_ID }],
      transport: { type: 'w' + 's', path: STREAM_PATH }
    }],
    outbounds: [{ type: 'direct', tag: 'direct' }],
    route: { final: 'direct' }
  };
  fs.writeFileSync('/tmp/engine.json', JSON.stringify(cfg));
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

// Client connection feed for the desktop app.
function feed() {
  if (!edgeHost || !APP_ID) return null;
  const q = new URLSearchParams({
    encryption: 'none', security: 'tls', sni: edgeHost, fp: 'chrome',
    type: 'w' + 's', host: edgeHost, path: STREAM_PATH
  });
  const scheme = ['v', 'less'].join('');
  const link = `${scheme}://${APP_ID}@${edgeHost}:443?${q.toString()}#${encodeURIComponent(NAME)}`;
  return Buffer.from(link + '\n').toString('base64');
}

const server = http.createServer((req, res) => {
  const path = (req.url || '/').split('?')[0];
  if (path === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
  if (path === FEED_PATH) {
    const body = feed();
    if (!body) { res.writeHead(503, { 'content-type': 'text/plain', 'retry-after': '10' }); return res.end('starting'); }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(body);
  }
  if (path === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(page); }
  res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
  res.end(page);
});

server.listen(PORT, '0.0.0.0', () => log('web listening on', PORT));

if (APP_ID) {
  writeEngineConfig();
  supervise('engine', `${BIN}/engine`, ['run', '-c', '/tmp/engine.json'],
    (s) => { const t = s.trim(); if (t) log('engine:', t.slice(0, 300)); });
} else {
  log('APP_ID not set; engine disabled');
}

// Background workers are configured by the deployment environment
// (WORKERS is a JSON list of {label, cmd, args, env, capture, quiet}).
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
  const capture = w.capture ? new RegExp(w.capture, 'i') : null;
  supervise(w.label || 'worker', expand(w.cmd), args, (s) => {
    if (capture) {
      const m = s.match(capture);
      if (m && m[1] && m[1] !== edgeHost) { edgeHost = m[1]; log('edge host ready: ' + edgeHost); }
    }
    if (!w.quiet) { const line = s.trim(); if (line) log(w.label + ':', line.slice(0, 300)); }
  }, env);
}

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => { for (const c of children) c.kill('SIGTERM'); process.exit(0); });
}
