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
    created_at INTEGER NOT NULL,
    banned INTEGER NOT NULL DEFAULT 0,
    locked INTEGER NOT NULL DEFAULT 0,
    lock_msg TEXT NOT NULL DEFAULT ''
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
  CREATE TABLE IF NOT EXISTS notices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    text TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    seen INTEGER NOT NULL DEFAULT 0
  );
`);

function ensureColumn(table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((r) => r.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
}
ensureColumn('users', 'banned', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'locked', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'lock_msg', "TEXT NOT NULL DEFAULT ''");

const COLORS = [
  '#f472b6', '#fb923c', '#facc15', '#4ade80', '#34d399',
  '#22d3ee', '#60a5fa', '#a78bfa', '#e879f9', '#f87171',
];

const q = {
  userByName: db.prepare('SELECT * FROM users WHERE name_lower = ?'),
  userById: db.prepare('SELECT * FROM users WHERE id = ?'),
  insertUser: db.prepare(
    'INSERT INTO users (name, name_lower, color, pass_salt, pass_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ),
  insertToken: db.prepare('INSERT INTO tokens (token, user_id, created_at) VALUES (?, ?, ?)'),
  tokenUser: db.prepare('SELECT u.* FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.token = ?'),
  deleteToken: db.prepare('DELETE FROM tokens WHERE token = ?'),
  deleteUserTokens: db.prepare('DELETE FROM tokens WHERE user_id = ?'),
  insertMessage: db.prepare(
    'INSERT INTO messages (user_id, name, color, text, ts) VALUES (?, ?, ?, ?, ?)'
  ),
  history: db.prepare(
    'SELECT id, user_id AS userId, name, color, text, ts FROM messages ORDER BY id DESC LIMIT ?'
  ),
  messageExists: db.prepare('SELECT id FROM messages WHERE id = ?'),
  deleteMessage: db.prepare('DELETE FROM messages WHERE id = ?'),
  clearMessages: db.prepare('DELETE FROM messages'),
  countUsers: db.prepare('SELECT COUNT(*) AS n FROM users'),
  countMessages: db.prepare('SELECT COUNT(*) AS n FROM messages'),
  listUsers: db.prepare('SELECT id, name, color, banned, locked, lock_msg, created_at FROM users ORDER BY id'),
  renameUser: db.prepare('UPDATE users SET name = ?, name_lower = ? WHERE id = ?'),
  renameUserMessages: db.prepare('UPDATE messages SET name = ? WHERE user_id = ?'),
  setBanned: db.prepare('UPDATE users SET banned = ? WHERE id = ?'),
  setLocked: db.prepare('UPDATE users SET locked = ?, lock_msg = ? WHERE id = ?'),
  userMessageIds: db.prepare('SELECT id FROM messages WHERE user_id = ?'),
  deleteUserMessages: db.prepare('DELETE FROM messages WHERE user_id = ?'),
  deleteUserNotices: db.prepare('DELETE FROM notices WHERE user_id = ?'),
  deleteUser: db.prepare('DELETE FROM users WHERE id = ?'),
  insertNotice: db.prepare('INSERT INTO notices (user_id, text, created_at, seen) VALUES (?, ?, ?, 0)'),
  markNoticeSeen: db.prepare('UPDATE notices SET seen = 1 WHERE id = ?'),
  unseenNotices: db.prepare('SELECT id, text, created_at FROM notices WHERE user_id = ? AND seen = 0 ORDER BY id'),
  markNoticesSeen: db.prepare('UPDATE notices SET seen = 1 WHERE user_id = ? AND seen = 0'),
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

function cleanText(raw, max) {
  return typeof raw === 'string' ? raw.replace(/\r\n/g, '\n').trim().slice(0, max) : '';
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
  if (userRow.banned) {
    return sendJson(res, 403, { error: 'החשבון שלך נחסם על ידי המנהל' });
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

function sendWs(ws, data) {
  try {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
  } catch {}
}

function broadcastToUser(userId, data) {
  const raw = JSON.stringify(data);
  let delivered = false;
  for (const c of clients) {
    if (c.user.id === userId && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(raw);
      delivered = true;
    }
  }
  return delivered;
}

function closeUserSockets(userId, code, reason) {
  for (const c of [...clients]) {
    if (c.user.id === userId) {
      try {
        c.ws.close(code, reason);
      } catch {}
    }
  }
}

function latestMessages(limit) {
  return q.history.all(limit).reverse().map((row) => ({
    id: Number(row.id),
    userId: Number(row.userId),
    name: row.name,
    color: row.color,
    text: row.text,
    ts: Number(row.ts),
  }));
}

function adminUsers() {
  const online = new Set([...clients].map((c) => c.user.id));
  return q.listUsers.all().map((r) => ({
    id: Number(r.id),
    name: r.name,
    color: r.color,
    online: online.has(Number(r.id)),
    banned: !!r.banned,
    locked: !!r.locked,
    lockMsg: r.lock_msg || '',
    createdAt: Number(r.created_at),
  }));
}

function statsData() {
  return {
    users: Number(q.countUsers.get().n),
    messages: Number(q.countMessages.get().n),
    online: new Set([...clients].map((c) => c.user.id)).size,
  };
}

function handleAdmin(client, msg) {
  const reqId = msg.reqId;
  const reply = (ok, extra) => sendWs(client.ws, { type: 'admin_result', reqId, ok, ...(extra || {}) });

  const me = q.userById.get(client.user.id);
  if (!me) return reply(false, { error: 'החשבון לא נמצא' });
  if (me.banned) return reply(false, { error: 'החשבון חסום' });
  if (me.locked) return reply(false, { error: 'החשבון נעול' });

  const action = msg.action;
  const now = Date.now();

  if (action === 'users') return reply(true, { users: adminUsers() });
  if (action === 'messages') return reply(true, { messages: latestMessages(150) });
  if (action === 'stats') return reply(true, { stats: statsData() });

  if (action === 'announce' || action === 'clear_messages') {
    if (action === 'announce') {
      const text = cleanText(msg.text, 500);
      if (!text) return reply(false, { error: 'כתוב הודעה' });
      broadcast({ type: 'notice', text, ts: now }, client.ws);
      return reply(true);
    }
    q.clearMessages.run();
    broadcast({ type: 'messages_cleared' });
    return reply(true);
  }

  if (action === 'delete_message') {
    const id = Number(msg.id);
    if (!Number.isInteger(id) || !q.messageExists.get(id)) {
      return reply(false, { error: 'ההודעה כבר לא קיימת' });
    }
    q.deleteMessage.run(id);
    broadcast({ type: 'message_deleted', id });
    return reply(true);
  }

  const targetId = Number(msg.userId);
  const target = Number.isInteger(targetId) ? q.userById.get(targetId) : null;
  if (!target) return reply(false, { error: 'המשתמש לא נמצא' });

  if (action === 'notice') {
    const text = cleanText(msg.text, 500);
    if (!text) return reply(false, { error: 'כתוב הודעה' });
    const info = q.insertNotice.run(targetId, text, now);
    const id = Number(info.lastInsertRowid);
    const delivered = broadcastToUser(targetId, { type: 'notice', id, text, ts: now });
    if (delivered) q.markNoticeSeen.run(id);
    return reply(true, { delivered });
  }

  if (targetId === me.id) {
    return reply(false, { error: 'אי אפשר לעשות את זה לחשבון שלך' });
  }

  if (action === 'rename') {
    const name = normalizeName(msg.name);
    if (name.length < 2 || name.length > 20) {
      return reply(false, { error: 'השם צריך להיות בין 2 ל-20 תווים' });
    }
    const other = q.userByName.get(name.toLowerCase());
    if (other && Number(other.id) !== targetId) {
      return reply(false, { error: 'השם הזה כבר תפוס' });
    }
    try {
      q.renameUser.run(name, name.toLowerCase(), targetId);
    } catch {
      return reply(false, { error: 'השם הזה כבר תפוס' });
    }
    q.renameUserMessages.run(name, targetId);
    for (const c of clients) {
      if (c.user.id === targetId) c.user.name = name;
    }
    broadcast({ type: 'user_renamed', userId: targetId, name });
    broadcast({ type: 'presence', online: onlineList() });
    return reply(true);
  }

  if (action === 'ban') {
    q.setBanned.run(1, targetId);
    closeUserSockets(targetId, 4003, 'banned');
    return reply(true);
  }

  if (action === 'unban') {
    q.setBanned.run(0, targetId);
    return reply(true);
  }

  if (action === 'lock') {
    const message = cleanText(msg.message, 500);
    q.setLocked.run(1, message, targetId);
    broadcastToUser(targetId, { type: 'locked', message });
    return reply(true);
  }

  if (action === 'unlock') {
    q.setLocked.run(0, '', targetId);
    broadcastToUser(targetId, { type: 'unlocked' });
    return reply(true);
  }

  if (action === 'delete_user') {
    const ids = q.userMessageIds.all(targetId).map((r) => Number(r.id));
    q.deleteUserMessages.run(targetId);
    q.deleteUserTokens.run(targetId);
    q.deleteUserNotices.run(targetId);
    q.deleteUser.run(targetId);
    closeUserSockets(targetId, 4001, 'deleted');
    if (ids.length) broadcast({ type: 'messages_deleted', ids });
    return reply(true);
  }

  return reply(false, { error: 'פעולה לא מוכרת' });
}

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://localhost');
  const token = url.searchParams.get('token') || '';
  const tokenRow = token ? q.tokenUser.get(token) : null;
  if (!tokenRow) {
    ws.close(4001, 'unauthorized');
    return;
  }
  if (tokenRow.banned) {
    ws.close(4003, 'banned');
    return;
  }

  const user = publicUser(tokenRow);
  const client = { ws, user, alive: true, windowStart: 0, windowCount: 0 };
  clients.add(client);

  const notices = q.unseenNotices.all(user.id).map((r) => ({
    id: Number(r.id),
    text: r.text,
    ts: Number(r.created_at),
  }));
  if (notices.length) q.markNoticesSeen.run(user.id);

  ws.send(JSON.stringify({
    type: 'welcome',
    user,
    online: onlineList(),
    history: latestMessages(200),
    locked: !!tokenRow.locked,
    lockMsg: tokenRow.lock_msg || '',
    notices,
  }));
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
      sendWs(ws, { type: 'pong' });
      return;
    }
    if (msg.type === 'admin') {
      handleAdmin(client, msg);
      return;
    }
    if (msg.type !== 'send') return;

    const text = cleanText(msg.text, 2001);
    if (!text || text.length > 2000) return;

    const fresh = q.userById.get(client.user.id);
    if (!fresh) {
      try {
        ws.close(4001, 'unauthorized');
      } catch {}
      return;
    }
    if (fresh.banned) {
      try {
        ws.close(4003, 'banned');
      } catch {}
      return;
    }
    if (fresh.locked) {
      sendWs(ws, { type: 'locked', message: fresh.lock_msg || '' });
      return;
    }

    if (text.toLowerCase() === 'panel') {
      sendWs(ws, { type: 'admin_open' });
      return;
    }

    const now = Date.now();
    if (now - client.windowStart > 5000) {
      client.windowStart = now;
      client.windowCount = 0;
    }
    if (++client.windowCount > 10) return;

    const info = q.insertMessage.run(fresh.id, fresh.name, fresh.color, text, now);
    const message = {
      id: Number(info.lastInsertRowid),
      userId: Number(fresh.id),
      name: fresh.name,
      color: fresh.color,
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
