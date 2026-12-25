'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT) || 8080;
const HOST = '0.0.0.0';
const SERVER_VERSION = '1.2.0';
const OWNER_NAME = 'justraz';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const VOICE_DIR = path.join(DATA_DIR, 'voice');
fs.mkdirSync(VOICE_DIR, { recursive: true });
const FILES_DIR = path.join(DATA_DIR, 'files');
fs.mkdirSync(FILES_DIR, { recursive: true });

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
    lock_msg TEXT NOT NULL DEFAULT '',
    avatar TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    is_admin INTEGER NOT NULL DEFAULT 0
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
    ts INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT 'text',
    audio TEXT NOT NULL DEFAULT '',
    duration REAL NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS notices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    text TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    seen INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS reactions (
    message_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    emoji TEXT NOT NULL,
    PRIMARY KEY (message_id, user_id, emoji)
  );
  CREATE TABLE IF NOT EXISTS polls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question TEXT NOT NULL,
    options TEXT NOT NULL,
    created_by INTEGER NOT NULL,
    creator_name TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    closed INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS poll_votes (
    poll_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    option_idx INTEGER NOT NULL,
    PRIMARY KEY (poll_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    icon TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS user_roles (
    user_id INTEGER NOT NULL,
    role_id INTEGER NOT NULL,
    PRIMARY KEY (user_id, role_id)
  );
`);

function ensureColumn(table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((r) => r.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
}
ensureColumn('users', 'banned', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'locked', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'lock_msg', "TEXT NOT NULL DEFAULT ''");
ensureColumn('users', 'avatar', "TEXT NOT NULL DEFAULT ''");
ensureColumn('users', 'bio', "TEXT NOT NULL DEFAULT ''");
ensureColumn('users', 'is_admin', 'INTEGER NOT NULL DEFAULT 0');
if (Number(db.prepare('SELECT COUNT(*) AS n FROM users').get().n) > 0 &&
    Number(db.prepare('SELECT COUNT(*) AS n FROM users WHERE is_admin = 1').get().n) === 0) {
  db.exec('UPDATE users SET is_admin = 1 WHERE id = (SELECT MIN(id) FROM users)');
}
ensureColumn('messages', 'kind', "TEXT NOT NULL DEFAULT 'text'");
ensureColumn('messages', 'audio', "TEXT NOT NULL DEFAULT ''");
ensureColumn('messages', 'duration', 'REAL NOT NULL DEFAULT 0');
ensureColumn('messages', 'file', "TEXT NOT NULL DEFAULT ''");
ensureColumn('messages', 'file_name', "TEXT NOT NULL DEFAULT ''");
ensureColumn('messages', 'file_size', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('messages', 'mime', "TEXT NOT NULL DEFAULT ''");

const COLORS = [
  '#f472b6', '#fb923c', '#facc15', '#4ade80', '#34d399',
  '#22d3ee', '#60a5fa', '#a78bfa', '#e879f9', '#f87171',
];
const REACTION_EMOJIS = ['❤️', '😂', '👍', '🔥', '😮', '😢', '🎉'];
const VOICE_EXT = { 'audio/webm': 'webm', 'audio/mp4': 'mp4', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3' };
const VOICE_CT = { webm: 'audio/webm', mp4: 'audio/mp4', ogg: 'audio/ogg', mp3: 'audio/mpeg' };
const IMAGE_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
const IMAGE_CT = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const MAX_UPLOAD = 4 * 1024 * 1024;
const MAX_ROLES = 24;

const q = {
  userByName: db.prepare('SELECT * FROM users WHERE name_lower = ?'),
  userById: db.prepare('SELECT * FROM users WHERE id = ?'),
  insertUser: db.prepare(
    'INSERT INTO users (name, name_lower, color, pass_salt, pass_hash, created_at, avatar, bio, is_admin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ),
  insertToken: db.prepare('INSERT INTO tokens (token, user_id, created_at) VALUES (?, ?, ?)'),
  tokenUser: db.prepare('SELECT u.* FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.token = ?'),
  deleteToken: db.prepare('DELETE FROM tokens WHERE token = ?'),
  deleteUserTokens: db.prepare('DELETE FROM tokens WHERE user_id = ?'),
  insertMessage: db.prepare(
    'INSERT INTO messages (user_id, name, color, text, ts, kind, audio, duration, file, file_name, file_size, mime) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ),
  history: db.prepare(
    'SELECT id, user_id AS userId, name, color, text, ts, kind, audio, duration, file, file_name, file_size, mime FROM messages ORDER BY id DESC LIMIT ?'
  ),
  messageRow: db.prepare('SELECT * FROM messages WHERE id = ?'),
  messageExists: db.prepare('SELECT id FROM messages WHERE id = ?'),
  deleteMessage: db.prepare('DELETE FROM messages WHERE id = ?'),
  clearMessages: db.prepare('DELETE FROM messages'),
  countUsers: db.prepare('SELECT COUNT(*) AS n FROM users'),
  countMessages: db.prepare('SELECT COUNT(*) AS n FROM messages'),
  listUsers: db.prepare('SELECT id, name, color, banned, locked, lock_msg, created_at, avatar, bio, is_admin FROM users ORDER BY id'),
  renameUser: db.prepare('UPDATE users SET name = ?, name_lower = ? WHERE id = ?'),
  renameUserMessages: db.prepare('UPDATE messages SET name = ? WHERE user_id = ?'),
  setBanned: db.prepare('UPDATE users SET banned = ? WHERE id = ?'),
  setLocked: db.prepare('UPDATE users SET locked = ?, lock_msg = ? WHERE id = ?'),
  setAdmin: db.prepare('UPDATE users SET is_admin = ? WHERE id = ?'),
  updateProfile: db.prepare('UPDATE users SET avatar = ?, bio = ? WHERE id = ?'),
  userMessageIds: db.prepare('SELECT id FROM messages WHERE user_id = ?'),
  deleteUserMessages: db.prepare('DELETE FROM messages WHERE user_id = ?'),
  deleteUserNotices: db.prepare('DELETE FROM notices WHERE user_id = ?'),
  deleteUser: db.prepare('DELETE FROM users WHERE id = ?'),
  insertNotice: db.prepare('INSERT INTO notices (user_id, text, created_at, seen) VALUES (?, ?, ?, 0)'),
  markNoticeSeen: db.prepare('UPDATE notices SET seen = 1 WHERE id = ?'),
  unseenNotices: db.prepare('SELECT id, text, created_at FROM notices WHERE user_id = ? AND seen = 0 ORDER BY id'),
  markNoticesSeen: db.prepare('UPDATE notices SET seen = 1 WHERE user_id = ? AND seen = 0'),
  // reactions
  insertReaction: db.prepare('INSERT OR IGNORE INTO reactions (message_id, user_id, emoji) VALUES (?, ?, ?)'),
  deleteReaction: db.prepare('DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?'),
  getReaction: db.prepare('SELECT 1 AS x FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?'),
  reactionsForMessage: db.prepare('SELECT user_id, emoji FROM reactions WHERE message_id = ? ORDER BY rowid'),
  allReactions: db.prepare('SELECT message_id, user_id, emoji FROM reactions ORDER BY rowid'),
  deleteMessageReactions: db.prepare('DELETE FROM reactions WHERE message_id = ?'),
  deleteReactionsByUser: db.prepare('DELETE FROM reactions WHERE user_id = ?'),
  deleteReactionsOnUserMessages: db.prepare('DELETE FROM reactions WHERE message_id IN (SELECT id FROM messages WHERE user_id = ?)'),
  clearReactions: db.prepare('DELETE FROM reactions'),
  // voice
  userVoiceFiles: db.prepare("SELECT audio FROM messages WHERE user_id = ? AND kind = 'voice' AND audio != ''"),
  allVoiceFiles: db.prepare("SELECT audio FROM messages WHERE kind = 'voice' AND audio != ''"),
  // uploaded images / files
  userDataFiles: db.prepare("SELECT file FROM messages WHERE user_id = ? AND kind IN ('image', 'file') AND file != ''"),
  allDataFiles: db.prepare("SELECT file FROM messages WHERE kind IN ('image', 'file') AND file != ''"),
  // polls
  insertPoll: db.prepare('INSERT INTO polls (question, options, created_by, creator_name, created_at) VALUES (?, ?, ?, ?, ?)'),
  listPolls: db.prepare('SELECT * FROM polls ORDER BY id DESC'),
  pollById: db.prepare('SELECT * FROM polls WHERE id = ?'),
  setPollClosed: db.prepare('UPDATE polls SET closed = ? WHERE id = ?'),
  deletePoll: db.prepare('DELETE FROM polls WHERE id = ?'),
  renamePollCreator: db.prepare('UPDATE polls SET creator_name = ? WHERE created_by = ?'),
  allPollVotes: db.prepare('SELECT poll_id, user_id, option_idx FROM poll_votes'),
  getVote: db.prepare('SELECT option_idx FROM poll_votes WHERE poll_id = ? AND user_id = ?'),
  insertVote: db.prepare(
    'INSERT INTO poll_votes (poll_id, user_id, option_idx) VALUES (?, ?, ?) ON CONFLICT(poll_id, user_id) DO UPDATE SET option_idx = excluded.option_idx'
  ),
  deleteVote: db.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?'),
  deletePollVotes: db.prepare('DELETE FROM poll_votes WHERE poll_id = ?'),
  deleteUserVotes: db.prepare('DELETE FROM poll_votes WHERE user_id = ?'),
  // roles
  insertRole: db.prepare('INSERT INTO roles (name, color, icon, created_at) VALUES (?, ?, ?, ?)'),
  listRoles: db.prepare('SELECT id, name, color, icon FROM roles ORDER BY id'),
  roleById: db.prepare('SELECT * FROM roles WHERE id = ?'),
  countRoles: db.prepare('SELECT COUNT(*) AS n FROM roles'),
  updateRole: db.prepare('UPDATE roles SET name = ?, color = ?, icon = ? WHERE id = ?'),
  deleteRole: db.prepare('DELETE FROM roles WHERE id = ?'),
  deleteRoleAssignments: db.prepare('DELETE FROM user_roles WHERE role_id = ?'),
  listUserRoles: db.prepare('SELECT user_id, role_id FROM user_roles ORDER BY role_id'),
  insertUserRole: db.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)'),
  deleteUserRole: db.prepare('DELETE FROM user_roles WHERE user_id = ? AND role_id = ?'),
  deleteUserRolesByUser: db.prepare('DELETE FROM user_roles WHERE user_id = ?'),
};

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password, salt, expectedHex) {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function isOwnerRow(row) {
  return !!row && String(row.name || '').trim().toLowerCase() === OWNER_NAME;
}

function isAdminRow(row) {
  return !!row && (!!row.is_admin || isOwnerRow(row));
}

function publicUser(row) {
  return {
    id: Number(row.id),
    name: row.name,
    color: row.color,
    avatar: row.avatar || '',
    bio: row.bio || '',
    isAdmin: isAdminRow(row),
  };
}

function userCard(row) {
  return { ...publicUser(row), createdAt: Number(row.created_at) };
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
      if (size > 512 * 1024) {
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

function validateAvatar(raw) {
  if (raw === undefined || raw === null || raw === '') return '';
  if (typeof raw !== 'string' || raw.length > 400000) return null;
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(raw)) return null;
  return raw;
}

function removeVoiceFiles(names) {
  for (const n of names) {
    if (typeof n !== 'string' || !n) continue;
    try {
      fs.unlinkSync(path.join(VOICE_DIR, path.basename(n)));
    } catch {}
  }
}

function removeDataFiles(names) {
  for (const n of names) {
    if (typeof n !== 'string' || !n) continue;
    try {
      fs.unlinkSync(path.join(FILES_DIR, path.basename(n)));
    } catch {}
  }
}

async function handleRegister(req, res) {
  const body = await readBody(req);
  const name = normalizeName(body.name);
  const password = typeof body.password === 'string' ? body.password : '';
  const avatar = validateAvatar(body.avatar);
  const bio = cleanText(body.bio, 200);

  if (name.length < 2 || name.length > 20) {
    return sendJson(res, 400, { error: 'השם צריך להיות בין 2 ל-20 תווים' });
  }
  if (password.length < 4 || password.length > 128) {
    return sendJson(res, 400, { error: 'הסיסמה צריכה להיות באורך 4 עד 128 תווים' });
  }
  if (avatar === null) {
    return sendJson(res, 400, { error: 'תמונת הפרופיל לא תקינה' });
  }
  if (q.userByName.get(name.toLowerCase())) {
    return sendJson(res, 409, { error: 'השם הזה כבר תפוס, בחר שם אחר' });
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(password, salt);
  const color = COLORS[crypto.randomInt(COLORS.length)];
  const first = Number(q.countUsers.get().n) === 0;
  let info;
  try {
    info = q.insertUser.run(name, name.toLowerCase(), color, salt, hash, Date.now(), avatar, bio, first ? 1 : 0);
  } catch {
    return sendJson(res, 409, { error: 'השם הזה כבר תפוס, בחר שם אחר' });
  }
  const row = q.userById.get(Number(info.lastInsertRowid));
  const user = publicUser(row);
  const token = crypto.randomBytes(32).toString('hex');
  q.insertToken.run(token, user.id, Date.now());
  broadcast({ type: 'user_updated', user: userCard(row) });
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
        version: SERVER_VERSION,
        users: Number(q.countUsers.get().n),
        messages: Number(q.countMessages.get().n),
      });
    }
    const voiceMatch = req.method === 'GET' && /^\/voice\/([a-f0-9]{16,32}\.(?:webm|mp4|ogg|mp3))$/.exec(url.pathname);
    if (voiceMatch) {
      const file = path.join(VOICE_DIR, voiceMatch[1]);
      let st = null;
      try {
        st = fs.statSync(file);
      } catch {}
      if (!st || !st.isFile()) return sendJson(res, 404, { error: 'not found' });
      const ext = voiceMatch[1].split('.').pop();
      res.writeHead(200, {
        'Content-Type': VOICE_CT[ext] || 'application/octet-stream',
        'Content-Length': st.size,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=31536000, immutable',
      });
      fs.createReadStream(file).pipe(res);
      return;
    }
    const fileMatch = req.method === 'GET' && /^\/file\/([a-f0-9]{16,32}\.(?:png|jpg|webp|gif|bin))$/.exec(url.pathname);
    if (fileMatch) {
      const file = path.join(FILES_DIR, fileMatch[1]);
      let st = null;
      try {
        st = fs.statSync(file);
      } catch {}
      if (!st || !st.isFile()) return sendJson(res, 404, { error: 'not found' });
      const ext = fileMatch[1].split('.').pop();
      const ct = IMAGE_CT[ext] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': ct,
        'Content-Length': st.size,
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': IMAGE_CT[ext] ? 'inline' : 'attachment',
        'Cache-Control': 'public, max-age=31536000, immutable',
      });
      fs.createReadStream(file).pipe(res);
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/register') return await handleRegister(req, res);
    if (req.method === 'POST' && url.pathname === '/api/login') return await handleLogin(req, res);
    if (req.method === 'POST' && url.pathname === '/api/logout') return await handleLogout(req, res);
    sendJson(res, 404, { error: 'not found' });
  } catch (err) {
    sendJson(res, 400, { error: err.message === 'too large' ? 'בקשה גדולה מדי' : 'בקשה לא תקינה' });
  }
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8 * 1024 * 1024 });
const clients = new Set();

function onlineList() {
  const seen = new Map();
  for (const c of clients) {
    if (!seen.has(c.user.id)) {
      seen.set(c.user.id, { id: c.user.id, name: c.user.name, color: c.user.color });
    }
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

// ===================== תגובות =====================

function reactionsForMessage(messageId) {
  const map = new Map();
  for (const r of q.reactionsForMessage.all(messageId)) {
    if (!map.has(r.emoji)) map.set(r.emoji, []);
    map.get(r.emoji).push(Number(r.user_id));
  }
  return [...map.entries()].map(([emoji, users]) => ({ emoji, users }));
}

function allReactionsMap() {
  const grouped = new Map();
  for (const r of q.allReactions.all()) {
    const id = Number(r.message_id);
    if (!grouped.has(id)) grouped.set(id, new Map());
    const byEmoji = grouped.get(id);
    if (!byEmoji.has(r.emoji)) byEmoji.set(r.emoji, []);
    byEmoji.get(r.emoji).push(Number(r.user_id));
  }
  const out = new Map();
  for (const [id, byEmoji] of grouped) {
    out.set(id, [...byEmoji.entries()].map(([emoji, users]) => ({ emoji, users })));
  }
  return out;
}

function decorateMessage(row, reactionsMap) {
  const id = Number(row.id);
  return {
    id,
    userId: Number(row.userId),
    name: row.name,
    color: row.color,
    text: row.text,
    ts: Number(row.ts),
    kind: row.kind || 'text',
    audio: row.audio || '',
    duration: Number(row.duration || 0),
    file: row.file || '',
    fileName: row.file_name || '',
    fileSize: Number(row.file_size || 0),
    mime: row.mime || '',
    reactions: reactionsMap ? reactionsMap.get(id) || [] : reactionsForMessage(id),
  };
}

function latestMessages(limit) {
  const rows = q.history.all(limit).reverse();
  const reactionsMap = allReactionsMap();
  return rows.map((row) => decorateMessage(row, reactionsMap));
}

// ===================== סקרים =====================

function pollsData() {
  const votesByPoll = new Map();
  for (const v of q.allPollVotes.all()) {
    const pid = Number(v.poll_id);
    if (!votesByPoll.has(pid)) votesByPoll.set(pid, new Map());
    const byOpt = votesByPoll.get(pid);
    const idx = Number(v.option_idx);
    if (!byOpt.has(idx)) byOpt.set(idx, []);
    byOpt.get(idx).push(Number(v.user_id));
  }
  return q.listPolls.all().map((r) => {
    let options = [];
    try {
      options = JSON.parse(r.options);
    } catch {}
    if (!Array.isArray(options)) options = [];
    const byOpt = votesByPoll.get(Number(r.id)) || new Map();
    return {
      id: Number(r.id),
      question: r.question,
      options,
      voters: options.map((_, i) => byOpt.get(i) || []),
      closed: !!r.closed,
      createdBy: Number(r.created_by),
      creatorName: r.creator_name,
      createdAt: Number(r.created_at),
    };
  });
}

function broadcastPolls() {
  broadcast({ type: 'polls_update', polls: pollsData() });
}

function cleanPollOptions(raw) {
  if (!Array.isArray(raw)) return null;
  const opts = raw.map((o) => cleanText(String(o ?? ''), 80)).filter((o) => o.length > 0);
  if (opts.length < 2 || opts.length > 6) return null;
  return opts;
}

// ===================== תפקידים =====================

function rolesSnapshot() {
  const roles = q.listRoles.all().map((r) => ({
    id: Number(r.id),
    name: r.name,
    color: r.color,
    icon: r.icon,
  }));
  const userRoles = {};
  for (const r of q.listUserRoles.all()) {
    const key = String(r.user_id);
    (userRoles[key] = userRoles[key] || []).push(Number(r.role_id));
  }
  return { roles, userRoles };
}

function broadcastRoles() {
  broadcast({ type: 'roles', ...rolesSnapshot() });
}

function readRoleFields(msg) {
  const name = cleanText(msg.name, 16);
  const color = typeof msg.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(msg.color) ? msg.color.toLowerCase() : '';
  const icon = typeof msg.icon === 'string' ? Array.from(String(msg.icon).trim()).slice(0, 3).join('') : '';
  if (name.length < 1 || name.length > 16) return { error: 'שם הרול צריך להיות בין 1 ל-16 תווים' };
  if (!color) return { error: 'צבע הרול לא תקין' };
  if (!icon) return { error: 'בחר אייקון לרול' };
  return { name, color, icon };
}

function adminUsers() {
  const online = new Set([...clients].map((c) => c.user.id));
  const userRoles = rolesSnapshot().userRoles;
  return q.listUsers.all().map((r) => ({
    id: Number(r.id),
    name: r.name,
    color: r.color,
    avatar: r.avatar || '',
    online: online.has(Number(r.id)),
    banned: !!r.banned,
    locked: !!r.locked,
    lockMsg: r.lock_msg || '',
    isAdmin: isAdminRow(r),
    createdAt: Number(r.created_at),
    roles: userRoles[String(r.id)] || [],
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
  if (!isAdminRow(me)) return reply(false, { error: 'אין לך הרשאת מנהל' });

  const action = msg.action;
  const now = Date.now();

  if (action === 'users') return reply(true, { users: adminUsers() });
  if (action === 'messages') return reply(true, { messages: latestMessages(150) });
  if (action === 'stats') return reply(true, { stats: statsData() });

  if (action === 'announce' || action === 'update_all' || action === 'clear_messages') {
    if (action === 'announce') {
      const text = cleanText(msg.text, 500);
      if (!text) return reply(false, { error: 'כתוב הודעה' });
      broadcast({ type: 'notice', text, ts: now }, client.ws);
      return reply(true);
    }
    if (action === 'update_all') {
      const text = cleanText(msg.text, 1500);
      if (!text) return reply(false, { error: 'כתוב את תוכן העדכון' });
      broadcast({ type: 'update', text, ts: now }, client.ws);
      return reply(true);
    }
    const files = q.allVoiceFiles.all().map((r) => r.audio);
    const dataFiles = q.allDataFiles.all().map((r) => r.file);
    q.clearReactions.run();
    q.clearMessages.run();
    removeVoiceFiles(files);
    removeDataFiles(dataFiles);
    broadcast({ type: 'messages_cleared' });
    return reply(true);
  }

  if (action === 'delete_message') {
    const id = Number(msg.id);
    const row = Number.isInteger(id) ? q.messageRow.get(id) : null;
    if (!row) return reply(false, { error: 'ההודעה כבר לא קיימת' });
    q.deleteMessageReactions.run(id);
    q.deleteMessage.run(id);
    if (row.kind === 'voice' && row.audio) removeVoiceFiles([row.audio]);
    if ((row.kind === 'image' || row.kind === 'file') && row.file) removeDataFiles([row.file]);
    broadcast({ type: 'message_deleted', id });
    return reply(true);
  }

  if (action === 'role_create' || action === 'role_update' || action === 'role_delete' || action === 'role_assign') {
    if (action === 'role_create') {
      if (Number(q.countRoles.get().n) >= MAX_ROLES) {
        return reply(false, { error: 'אי אפשר ליצור יותר מ-' + MAX_ROLES + ' רולים' });
      }
      const fields = readRoleFields(msg);
      if (fields.error) return reply(false, { error: fields.error });
      const info = q.insertRole.run(fields.name, fields.color, fields.icon, now);
      broadcastRoles();
      return reply(true, { id: Number(info.lastInsertRowid) });
    }
    if (action === 'role_update') {
      const roleId = Number(msg.id);
      const role = Number.isInteger(roleId) ? q.roleById.get(roleId) : null;
      if (!role) return reply(false, { error: 'הרול לא נמצא' });
      const fields = readRoleFields(msg);
      if (fields.error) return reply(false, { error: fields.error });
      q.updateRole.run(fields.name, fields.color, fields.icon, roleId);
      broadcastRoles();
      return reply(true);
    }
    if (action === 'role_delete') {
      const roleId = Number(msg.id);
      const role = Number.isInteger(roleId) ? q.roleById.get(roleId) : null;
      if (!role) return reply(false, { error: 'הרול לא נמצא' });
      q.deleteRoleAssignments.run(roleId);
      q.deleteRole.run(roleId);
      broadcastRoles();
      return reply(true);
    }
    const targetId = Number(msg.userId);
    const roleId = Number(msg.roleId);
    const target = Number.isInteger(targetId) ? q.userById.get(targetId) : null;
    const role = Number.isInteger(roleId) ? q.roleById.get(roleId) : null;
    if (!target) return reply(false, { error: 'המשתמש לא נמצא' });
    if (!role) return reply(false, { error: 'הרול לא נמצא' });
    if (msg.add) q.insertUserRole.run(targetId, roleId);
    else q.deleteUserRole.run(targetId, roleId);
    broadcastRoles();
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

  if (action === 'set_admin') {
    const admin = !!msg.admin;
    if (!admin && isOwnerRow(target)) {
      return reply(false, { error: 'אי אפשר להסיר הרשאת מנהל מ-JustRaz' });
    }
    q.setAdmin.run(admin ? 1 : 0, targetId);
    broadcast({ type: 'user_updated', user: userCard(q.userById.get(targetId)) });
    return reply(true);
  }

  if (isOwnerRow(target)) {
    return reply(false, { error: 'אי אפשר לשנות או לחסום את החשבון של JustRaz' });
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
    q.renamePollCreator.run(name, targetId);
    for (const c of clients) {
      if (c.user.id === targetId) c.user.name = name;
    }
    broadcast({ type: 'user_renamed', userId: targetId, name });
    broadcast({ type: 'user_updated', user: userCard(q.userById.get(targetId)) });
    broadcast({ type: 'presence', online: onlineList() });
    broadcastPolls();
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
    const files = q.userVoiceFiles.all(targetId).map((r) => r.audio);
    const dataFiles = q.userDataFiles.all(targetId).map((r) => r.file);
    q.deleteReactionsOnUserMessages.run(targetId);
    q.deleteReactionsByUser.run(targetId);
    q.deleteUserMessages.run(targetId);
    q.deleteUserTokens.run(targetId);
    q.deleteUserNotices.run(targetId);
    q.deleteUserRolesByUser.run(targetId);
    q.deleteUserVotes.run(targetId);
    q.deleteUser.run(targetId);
    removeVoiceFiles(files);
    removeDataFiles(dataFiles);
    closeUserSockets(targetId, 4001, 'deleted');
    if (ids.length) broadcast({ type: 'messages_deleted', ids });
    broadcast({ type: 'user_deleted', userId: targetId });
    broadcastRoles();
    broadcastPolls();
    return reply(true);
  }

  return reply(false, { error: 'פעולה לא מוכרת' });
}

// ===================== מגני פעילות =====================

function requireActive(client) {
  const fresh = q.userById.get(client.user.id);
  if (!fresh) {
    try {
      client.ws.close(4001, 'unauthorized');
    } catch {}
    return null;
  }
  if (fresh.banned) {
    try {
      client.ws.close(4003, 'banned');
    } catch {}
    return null;
  }
  if (fresh.locked) {
    sendWs(client.ws, { type: 'locked', message: fresh.lock_msg || '' });
    return null;
  }
  return fresh;
}

function passFlood(client) {
  const now = Date.now();
  if (now - client.windowStart > 5000) {
    client.windowStart = now;
    client.windowCount = 0;
  }
  return ++client.windowCount <= 10;
}

function actionError(client, message) {
  sendWs(client.ws, { type: 'action_error', message });
}

// ===================== הודעות טקסט וקול =====================

function handleSendText(client, msg) {
  const fresh = requireActive(client);
  if (!fresh) return;
  const text = cleanText(msg.text, 2001);
  if (!text) return;
  if (text.length > 2000) return actionError(client, 'ההודעה ארוכה מדי (עד 2000 תווים)');

  if (text.toLowerCase() === 'panel') {
    sendWs(client.ws, { type: isAdminRow(fresh) ? 'admin_open' : 'admin_denied' });
    return;
  }

  if (!passFlood(client)) return;

  const now = Date.now();
  const info = q.insertMessage.run(fresh.id, fresh.name, fresh.color, text, now, 'text', '', 0, '', '', 0, '');
  broadcast({
    type: 'message',
    message: {
      id: Number(info.lastInsertRowid),
      userId: Number(fresh.id),
      name: fresh.name,
      color: fresh.color,
      text,
      ts: now,
      kind: 'text',
      audio: '',
      duration: 0,
      file: '',
      fileName: '',
      fileSize: 0,
      mime: '',
      reactions: [],
    },
  });
}

function handleSendVoice(client, msg) {
  const fresh = requireActive(client);
  if (!fresh) return;

  const data = typeof msg.data === 'string' ? msg.data : '';
  if (!data || data.length > 4800000 || !/^[A-Za-z0-9+/=]+$/.test(data)) {
    return actionError(client, 'ההקלטה לא תקינה');
  }
  const buf = Buffer.from(data, 'base64');
  if (buf.length < 64 || buf.length > 3600000) {
    return actionError(client, 'ההקלטה גדולה או קצרה מדי');
  }
  const base = String(msg.mime || '').split(';')[0].trim().toLowerCase();
  const ext = VOICE_EXT[base];
  if (!ext) return actionError(client, 'סוג הקלטה לא נתמך');
  if (!passFlood(client)) return actionError(client, 'שולחים מהר מדי, חכו רגע');

  const duration = Math.max(0, Math.min(180, Number(msg.duration) || 0));
  const fileName = crypto.randomBytes(10).toString('hex') + '.' + ext;
  try {
    fs.writeFileSync(path.join(VOICE_DIR, fileName), buf);
  } catch {
    return actionError(client, 'לא הצלחתי לשמור את ההקלטה');
  }

  const now = Date.now();
  const info = q.insertMessage.run(fresh.id, fresh.name, fresh.color, '', now, 'voice', fileName, duration, '', '', 0, '');
  broadcast({
    type: 'message',
    message: {
      id: Number(info.lastInsertRowid),
      userId: Number(fresh.id),
      name: fresh.name,
      color: fresh.color,
      text: '',
      ts: now,
      kind: 'voice',
      audio: fileName,
      duration,
      file: '',
      fileName: '',
      fileSize: 0,
      mime: '',
      reactions: [],
    },
  });
}

function handleSendFile(client, msg) {
  const fresh = requireActive(client);
  if (!fresh) return;

  const kind = msg.kind === 'image' ? 'image' : msg.kind === 'file' ? 'file' : '';
  if (!kind) return actionError(client, 'סוג הודעה לא נתמך');
  const data = typeof msg.data === 'string' ? msg.data : '';
  if (!data || data.length > 5600000 || !/^[A-Za-z0-9+/=]+$/.test(data)) {
    return actionError(client, 'הקובץ לא תקין');
  }
  const buf = Buffer.from(data, 'base64');
  if (buf.length < 1 || buf.length > MAX_UPLOAD) {
    return actionError(client, 'הקובץ גדול מדי (עד 4MB)');
  }
  const mime = String(msg.mime || '').split(';')[0].trim().toLowerCase().slice(0, 100);
  let ext = '';
  if (kind === 'image') {
    ext = IMAGE_EXT[mime];
    if (!ext) return actionError(client, 'סוג תמונה לא נתמך');
  } else {
    ext = 'bin';
  }
  if (!passFlood(client)) return actionError(client, 'שולחים מהר מדי, חכו רגע');

  const stored = crypto.randomBytes(10).toString('hex') + '.' + ext;
  try {
    fs.writeFileSync(path.join(FILES_DIR, stored), buf);
  } catch {
    return actionError(client, 'לא הצלחתי לשמור את הקובץ');
  }

  const displayName = kind === 'file'
    ? (cleanText(String(msg.name || '').replace(/[\\/\u0000-\u001f]/g, ' '), 100) || 'קובץ')
    : ('תמונה.' + ext);
  const storedMime = kind === 'image' ? mime : 'application/octet-stream';
  const now = Date.now();
  const info = q.insertMessage.run(fresh.id, fresh.name, fresh.color, '', now, kind, '', 0, stored, displayName, buf.length, storedMime);
  broadcast({
    type: 'message',
    message: {
      id: Number(info.lastInsertRowid),
      userId: Number(fresh.id),
      name: fresh.name,
      color: fresh.color,
      text: '',
      ts: now,
      kind,
      audio: '',
      duration: 0,
      file: stored,
      fileName: displayName,
      fileSize: buf.length,
      mime: storedMime,
      reactions: [],
    },
  });
}

function handleReact(client, msg) {
  const fresh = requireActive(client);
  if (!fresh) return;
  const messageId = Number(msg.messageId);
  const emoji = typeof msg.emoji === 'string' ? msg.emoji : '';
  if (!Number.isInteger(messageId) || !REACTION_EMOJIS.includes(emoji)) return;
  if (!q.messageExists.get(messageId)) return;
  if (q.getReaction.get(messageId, fresh.id, emoji)) {
    q.deleteReaction.run(messageId, fresh.id, emoji);
  } else {
    q.insertReaction.run(messageId, fresh.id, emoji);
  }
  broadcast({ type: 'reaction_update', messageId, reactions: reactionsForMessage(messageId) });
}

function handlePollCreate(client, msg) {
  const fresh = requireActive(client);
  if (!fresh) return;
  if (!passFlood(client)) return actionError(client, 'שולחים מהר מדי, חכו רגע');
  const question = cleanText(msg.question, 140);
  if (question.length < 2) return actionError(client, 'כתוב שאלה לסקר');
  const options = cleanPollOptions(msg.options);
  if (!options) return actionError(client, 'צריך בין 2 ל-6 אפשרויות');
  q.insertPoll.run(question, JSON.stringify(options), fresh.id, fresh.name, Date.now());
  broadcastPolls();
}

function handlePollVote(client, msg) {
  const fresh = requireActive(client);
  if (!fresh) return;
  const pollId = Number(msg.pollId);
  const idx = Number(msg.optionIdx);
  const poll = Number.isInteger(pollId) ? q.pollById.get(pollId) : null;
  if (!poll) return actionError(client, 'הסקר לא נמצא');
  if (poll.closed) return actionError(client, 'הסקר הזה נסגר');
  let options = [];
  try {
    options = JSON.parse(poll.options);
  } catch {}
  if (!Array.isArray(options) || !Number.isInteger(idx) || idx < 0 || idx >= options.length) return;
  const existing = q.getVote.get(pollId, fresh.id);
  if (existing && Number(existing.option_idx) === idx) q.deleteVote.run(pollId, fresh.id);
  else q.insertVote.run(pollId, fresh.id, idx);
  broadcastPolls();
}

function handlePollAdminAction(client, msg, action) {
  const fresh = requireActive(client);
  if (!fresh) return;
  const pollId = Number(msg.pollId);
  const poll = Number.isInteger(pollId) ? q.pollById.get(pollId) : null;
  if (!poll) return actionError(client, 'הסקר לא נמצא');
  if (Number(poll.created_by) !== fresh.id && !isAdminRow(fresh)) {
    return actionError(client, 'רק מי שיצר את הסקר או מנהל יכול לעשות את זה');
  }
  if (action === 'poll_close') {
    q.setPollClosed.run(poll.closed ? 0 : 1, pollId);
  } else {
    q.deletePollVotes.run(pollId);
    q.deletePoll.run(pollId);
  }
  broadcastPolls();
}

function handleGetProfile(client, msg) {
  const uid = Number(msg.userId);
  const row = Number.isInteger(uid) ? q.userById.get(uid) : null;
  if (!row) {
    sendWs(client.ws, { type: 'profile_data', reqId: msg.reqId, error: 'המשתמש לא נמצא' });
    return;
  }
  const userRoles = rolesSnapshot().userRoles;
  sendWs(client.ws, {
    type: 'profile_data',
    reqId: msg.reqId,
    profile: {
      ...userCard(row),
      roles: userRoles[String(uid)] || [],
      online: [...clients].some((c) => c.user.id === uid),
    },
  });
}

function handleProfileSave(client, msg) {
  const reqId = msg.reqId;
  const failed = (error) => sendWs(client.ws, { type: 'profile_saved', reqId, ok: false, error });
  const fresh = requireActive(client);
  if (!fresh) return failed('אי אפשר לערוך את הפרופיל כרגע');
  const avatar = validateAvatar(msg.avatar);
  if (avatar === null) return failed('תמונת הפרופיל לא תקינה');
  const bio = cleanText(msg.bio, 200);
  const finalAvatar = avatar || fresh.avatar || '';
  q.updateProfile.run(finalAvatar, bio, fresh.id);
  for (const c of clients) {
    if (c.user.id === fresh.id) {
      c.user.avatar = finalAvatar;
      c.user.bio = bio;
    }
  }
  broadcast({ type: 'user_updated', user: userCard(q.userById.get(fresh.id)) });
  sendWs(client.ws, { type: 'profile_saved', reqId, ok: true });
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

  const rolesNow = rolesSnapshot();
  ws.send(JSON.stringify({
    type: 'welcome',
    serverVersion: SERVER_VERSION,
    user,
    online: onlineList(),
    history: latestMessages(200),
    locked: !!tokenRow.locked,
    lockMsg: tokenRow.lock_msg || '',
    notices,
    users: q.listUsers.all().map(userCard),
    roles: rolesNow.roles,
    userRoles: rolesNow.userRoles,
    polls: pollsData(),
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
    if (!msg || typeof msg !== 'object') return;

    switch (msg.type) {
      case 'ping':
        sendWs(ws, { type: 'pong' });
        return;
      case 'admin':
        handleAdmin(client, msg);
        return;
      case 'send':
        handleSendText(client, msg);
        return;
      case 'send_voice':
        handleSendVoice(client, msg);
        return;
      case 'send_file':
        handleSendFile(client, msg);
        return;
      case 'react':
        handleReact(client, msg);
        return;
      case 'poll_create':
        handlePollCreate(client, msg);
        return;
      case 'poll_vote':
        handlePollVote(client, msg);
        return;
      case 'poll_close':
      case 'poll_delete':
        handlePollAdminAction(client, msg, msg.type);
        return;
      case 'get_profile':
        handleGetProfile(client, msg);
        return;
      case 'profile_save':
        handleProfileSave(client, msg);
        return;
      default:
        return;
    }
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
