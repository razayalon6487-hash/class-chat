'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const WebSocket = require('ws');

const PORT = 8099;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-test-'));

let passed = 0;
function ok(cond, label) {
  if (!cond) throw new Error('FAIL: ' + label);
  passed++;
  console.log('  ok -', label);
}
async function post(p, body) {
  const res = await fetch(BASE + p, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}
function connect(token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?token=${encodeURIComponent(token)}`);
    const events = [];
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      events.push(msg);
      if (msg.type === 'welcome') resolve({ ws, events, welcome: msg });
    });
    ws.on('close', (code) => reject(new Error('closed:' + code)));
    ws.on('error', () => {});
    setTimeout(() => reject(new Error('timeout')), 3000);
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  srv.stderr.on('data', (d) => process.stderr.write('[srv] ' + d));
  await wait(800);

  try {
    let r = await fetch(BASE + '/');
    let j = await r.json();
    ok(r.status === 200 && j.ok === true && j.service === 'class-chat-server', 'health endpoint');

    // register
    r = await post('/api/register', { name: 'דנה', password: 'secret1' });
    ok(r.status === 201 && r.data.token && r.data.user.name === 'דנה', 'register dana');
    const dana = r.data;

    r = await post('/api/register', { name: 'דנה', password: 'other' });
    ok(r.status === 409, 'duplicate name rejected (exact)');
    r = await post('/api/register', { name: '  דנה  ', password: 'other' });
    ok(r.status === 409, 'duplicate name rejected (trimmed)');
    r = await post('/api/register', { name: 'א', password: 'secret1' });
    ok(r.status === 400, 'short name rejected');
    r = await post('/api/register', { name: 'יוסי', password: '123' });
    ok(r.status === 400, 'short password rejected');

    r = await post('/api/register', { name: 'יוסי', password: 'pass1234' });
    ok(r.status === 201 && r.data.user.id !== dana.user.id, 'register yossi');
    const yossi = r.data;

    // login
    r = await post('/api/login', { name: 'דנה', password: 'wrong' });
    ok(r.status === 401, 'login wrong password rejected');
    r = await post('/api/login', { name: 'nobody', password: 'secret1' });
    ok(r.status === 401, 'login unknown user rejected');
    r = await post('/api/login', { name: 'דנה', password: 'secret1' });
    ok(r.status === 200 && r.data.token && r.data.user.id === dana.user.id, 'login dana');
    const dana2 = r.data;

    // ws: bad token
    await new Promise((resolve) => {
      const bad = new WebSocket(`ws://127.0.0.1:${PORT}/ws?token=nope`);
      bad.on('close', (code) => { ok(code === 4001, 'ws rejects bad token with 4001'); resolve(); });
      bad.on('error', () => {});
    });

    // ws: dana + yossi connect
    const c1 = await connect(dana.token);
    ok(c1.welcome.user.name === 'דנה' && c1.welcome.online.length === 1 && c1.welcome.history.length === 0, 'dana welcome');
    const c2 = await connect(yossi.token);
    ok(c2.welcome.online.length === 2, 'yossi sees 2 online');
    await wait(150);
    ok(c1.events.some((e) => e.type === 'presence' && e.online.length === 2), 'dana got presence update');

    // send message
    c1.ws.send(JSON.stringify({ type: 'send', text: '  שלום לכולם!  ' }));
    await wait(200);
    const danaMsg = c2.events.find((e) => e.type === 'message');
    ok(danaMsg && danaMsg.message.text === 'שלום לכולם!' && danaMsg.message.name === 'דנה' && danaMsg.message.userId === dana.user.id, 'yossi received dana message (trimmed)');
    ok(c1.events.some((e) => e.type === 'message' && e.message.id === danaMsg.message.id), 'dana got own echo');

    c2.ws.send(JSON.stringify({ type: 'send', text: 'אהלן דנה 👋' }));
    await wait(200);
    ok(c1.events.filter((e) => e.type === 'message').length === 2, 'dana received yossi reply');

    // empty / too long / bad json ignored
    const beforeInvalid = c2.events.filter((e) => e.type === 'message').length;
    c1.ws.send(JSON.stringify({ type: 'send', text: '   ' }));
    c1.ws.send('not json');
    c1.ws.send(JSON.stringify({ type: 'send', text: 'x'.repeat(2001) }));
    await wait(150);
    ok(c2.events.filter((e) => e.type === 'message').length === beforeInvalid, 'invalid messages ignored');

    // second connection with dana's second token (multi-device) + history
    const c3 = await connect(dana2.token);
    ok(c3.welcome.history.length === 2 && c3.welcome.history[0].text === 'שלום לכולם!' && c3.welcome.history[1].text === 'אהלן דנה 👋', 'history chronological');
    ok(c3.welcome.online.length === 2, 'online list dedupes multi-device');

    // disconnect → presence
    c2.ws.close();
    await wait(200);
    ok(c1.events.some((e) => e.type === 'presence' && e.online.length === 1 && e.online[0].name === 'דנה'), 'presence after yossi left');

    // logout invalidates token
    r = await post('/api/logout', { token: yossi.token });
    ok(r.status === 200, 'logout ok');
    await new Promise((resolve) => {
      const bad = new WebSocket(`ws://127.0.0.1:${PORT}/ws?token=${yossi.token}`);
      bad.on('close', (code) => { ok(code === 4001, 'logged-out token rejected'); resolve(); });
      bad.on('error', () => {});
    });

    // persistence across restart check: counts reflect data
    r = await fetch(BASE + '/');
    j = await r.json();
    ok(j.users === 2 && j.messages === 2, 'counts correct');

    c1.ws.close();
    c3.ws.close();
    console.log(`\nALL ${passed} CHECKS PASSED`);
  } finally {
    srv.kill();
    await new Promise((resolve) => srv.once('exit', resolve));
    try {
      fs.rmSync(DATA_DIR, { recursive: true, force: true });
    } catch {}
  }
})().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
