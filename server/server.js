'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT) || 8080;
const HOST = '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'chat.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    name_lower TEXT NOT NULL UNIQUE,
    color TEXT NOT NULL,
    pass_salt TEXT NOT NULL,
    pass_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tokens (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    text TEXT NOT NULL,
    ts INTEGER NOT NULL
  );
`);

const COLORS = [
  '#f472b6', '#fb923c', '#facc15', '#4ade80', '#34d399',
  '#22d3ee', '#60a5fa', '#a78bfa', '#e879f9', '#f87171',
];

const q = {
  userByName: db.prepare('SELECT * FROM users WHERE name_lower = ?'),
  insertUser: db.prepare(
    'INSERT INTO users (name, name_lower, color, pass_salt, pass_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ),
  insertToken: db.prepare('INSERT INTO tokens (token, user_id, created_at) VALUES (?, ?, ?)'),
  tokenUser: db.prepare(
    'SELECT u.id, u.name, u.color FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.token = ?'
  ),
  deleteToken: db.prepare('DELETE FROM tokens WHERE token = ?'),
  insertMessage: db.prepare(
    'INSERT INTO messages (user_id, name, color, text, ts) VALUES (?, ?, ?, ?, ?)'
  ),
  history: db.prepare(
    'SELECT id, user_id AS userId, name, color, text, ts FROM messages ORDER BY id DESC LIMIT ?'
  ),
  countUsers: db.prepare('SELECT COUNT(*) AS n FROM users'),
  countMessages: db.prepare('SELECT COUNT(*) AS n FROM messages'),
};

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password, salt, expectedHex) {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function publicUser(row) {
  return { id: Number(row.id), name: row.name, color: row.color };
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 64 * 1024) {
        reject(new Error('too large'));
        req.destroy();
      } else {
        chunks.push(chunk);
      }
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('bad json'));
      }
    });
    req.on('error', reject);
  });
}

function normalizeName(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim();
}

async function handleRegister(req, res) {
  const body = await readBody(req);
  const name = normalizeName(body.name);
  const password = typeof body.password === 'string' ? body.password : '';

  if (name.length < 2 || name.length > 20) {
    return sendJson(res, 400, { error: 'השם צריך להיות בין 2 ל-20 תווים' });
  }
  if (password.length < 4 || password.length > 128) {
    return sendJson(res, 400, { error: 'הסיסמה צריכה להיות באורך 4 עד 128 תווים' });
  }
  if (q.userByName.get(name.toLowerCase())) {
    return sendJson(res, 409, { error: 'השם הזה כבר תפוס, בחר שם אחר' });
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(password, salt);
  const color = COLORS[crypto.randomInt(COLORS.length)];
  let info;
  try {
    info = q.insertUser.run(name, name.toLowerCase(), color, salt, hash, Date.now());
  } catch {
    return sendJson(res, 409, { error: 'השם הזה כבר תפוס, בחר שם אחר' });
  }
  const user = { id: Number(info.lastInsertRowid), name, color };
  const token = crypto.randomBytes(32).toString('hex');
  q.insertToken.run(token, user.id, Date.now());
  sendJson(res, 201, { token, user });
}

async function handleLogin(req, res) {
  const body = await readBody(req);
  const name = normalizeName(body.name);
  const password = typeof body.password === 'string' ? body.password : '';
  const userRow = name ? q.userByName.get(name.toLowerCase()) : null;
  if (!userRow || !verifyPassword(password, userRow.pass_salt, userRow.pass_hash)) {
    return sendJson(res, 401, { error: 'שם או סיסמה שגויים' });
  }
  const user = publicUser(userRow);
  const token = crypto.randomBytes(32).toString('hex');
  q.insertToken.run(token, user.id, Date.now());
  sendJson(res, 200, { token, user });
}

async function handleLogout(req, res) {
  const body = await readBody(req);
  if (typeof body.token === 'string' && body.token) q.deleteToken.run(body.token);
  sendJson(res, 200, { ok: true });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    });
    return res.end();
  }

  try {
    if (req.method === 'GET' && url.pathname === '/') {
      return sendJson(res, 200, {
        ok: true,
        service: 'class-chat-server',
        users: Number(q.countUsers.get().n),
        messages: Number(q.countMessages.get().n),
      });
    }
    if (req.method === 'POST' && url.pathname === '/api/register') return await handleRegister(req, res);
    if (req.method === 'POST' && url.pathname === '/api/login') return await handleLogin(req, res);
    if (req.method === 'POST' && url.pathname === '/api/logout') return await handleLogout(req, res);
    sendJson(res, 404, { error: 'not found' });
  } catch (err) {
    sendJson(res, 400, { error: err.message === 'too large' ? 'בקשה גדולה מדי' : 'בקשה לא תקינה' });
  }
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
const clients = new Set();

function onlineList() {
  const seen = new Map();
  for (const c of clients) {
    if (!seen.has(c.user.id)) seen.set(c.user.id, c.user);
  }
  return [...seen.values()];
}

function broadcast(data, exceptWs) {
  const raw = JSON.stringify(data);
  for (const c of clients) {
    if (c.ws !== exceptWs && c.ws.readyState === WebSocket.OPEN) c.ws.send(raw);
  }
}

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://localhost');
  const token = url.searchParams.get('token') || '';
  const tokenRow = token ? q.tokenUser.get(token) : null;
  if (!tokenRow) {
    ws.close(4001, 'unauthorized');
    return;
  }

  const user = publicUser(tokenRow);
  const client = { ws, user, alive: true, windowStart: 0, windowCount: 0 };
  clients.add(client);

  const history = q.history.all(200).reverse().map((row) => ({
    id: Number(row.id),
    userId: Number(row.userId),
    name: row.name,
    color: row.color,
    text: row.text,
    ts: Number(row.ts),
  }));

  ws.send(JSON.stringify({ type: 'welcome', user, online: onlineList(), history }));
  broadcast({ type: 'presence', online: onlineList() }, ws);

  ws.on('pong', () => {
    client.alive = true;
  });

  ws.on('message', (raw) => {
    client.alive = true;
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      try {
        ws.send('{"type":"pong"}');
      } catch {}
      return;
    }
    if (msg.type !== 'send') return;

    const text = typeof msg.text === 'string' ? msg.text.replace(/\r\n/g, '\n').trim() : '';
    if (!text || text.length > 2000) return;

    const now = Date.now();
    if (now - client.windowStart > 5000) {
      client.windowStart = now;
      client.windowCount = 0;
    }
    if (++client.windowCount > 10) return;

    const info = q.insertMessage.run(user.id, user.name, user.color, text, now);
    const message = {
      id: Number(info.lastInsertRowid),
      userId: user.id,
      name: user.name,
      color: user.color,
      text,
      ts: now,
    };
    broadcast({ type: 'message', message });
  });

  ws.on('close', () => {
    if (!clients.delete(client)) return;
    broadcast({ type: 'presence', online: onlineList() });
  });

  ws.on('error', () => {});
});

const heartbeat = setInterval(() => {
  for (const c of clients) {
    if (!c.alive) {
      c.ws.terminate();
      continue;
    }
    c.alive = false;
    try {
      c.ws.ping();
    } catch {}
  }
}, 30000);
heartbeat.unref?.();

server.listen(PORT, HOST, () => {
  console.log(`class-chat-server listening on http://${HOST}:${PORT}`);
});
