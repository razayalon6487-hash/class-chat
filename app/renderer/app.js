(() => {
  'use strict';

  // ===================== עזרים =====================

  const $ = (sel) => document.querySelector(sel);

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      localStorage.setItem(key, JSON.stringify(value));
    },
    remove(key) {
      localStorage.removeItem(key);
    },
  };

  const DEFAULT_SERVER = 'https://class-chat-server-lod9.onrender.com';
  const GROUP_WINDOW_MS = 3 * 60 * 1000;

  const BG_PRESETS = [
    { id: 'default', label: 'לילה', css: 'radial-gradient(at 18% 18%, rgba(64,72,168,.85) 0, transparent 52%), radial-gradient(at 82% 12%, rgba(126,64,190,.7) 0, transparent 55%), radial-gradient(at 50% 95%, rgba(18,92,140,.75) 0, transparent 58%), #0b1020' },
    { id: 'ocean', label: 'אוקיינוס', css: 'linear-gradient(135deg, #0f2027 0%, #203a43 50%, #2c5364 100%)' },
    { id: 'midnight', label: 'חצות', css: 'linear-gradient(135deg, #000428 0%, #004e92 100%)' },
    { id: 'sunset', label: 'שקיעה', css: 'linear-gradient(135deg, #3a1c71 0%, #d76d77 55%, #ffaf7b 100%)' },
    { id: 'grape', label: 'ענבים', css: 'linear-gradient(135deg, #41295a 0%, #2f0743 100%)' },
    { id: 'forest', label: 'יער', css: 'linear-gradient(135deg, #134e5e 0%, #35a37a 100%)' },
    { id: 'candy', label: 'ורוד', css: 'linear-gradient(135deg, #ff9a9e 0%, #fad0c4 55%, #fbc2eb 100%)' },
    { id: 'peach', label: 'אפרסק', css: 'linear-gradient(135deg, #ffecd2 0%, #fcb69f 100%)' },
    { id: 'sky', label: 'שמיים', css: 'linear-gradient(135deg, #a1c4fd 0%, #c2e9fb 100%)' },
    { id: 'solid-dark', label: 'שחור', css: '#000000' },
  ];

  // ===================== מצב =====================

  const state = {
    server: store.get('cc_server', DEFAULT_SERVER),
    session: store.get('cc_session', null),
    authMode: 'login',
    ws: null,
    leaveChat: false,
    reconnectTimer: null,
    reconnectDelay: 1000,
    reconnectAttempts: 0,
    pingTimer: null,
    online: [],
    messageIds: new Set(),
    lastRender: { userId: null, ts: 0, dayKey: null },
    connOnline: false,
    locked: false,
  };

  // ===================== כתובת שרת =====================

  function normalizeServerUrl(raw) {
    let s = String(raw || '').trim().replace(/\/+$/, '');
    if (!s) s = DEFAULT_SERVER;
    if (!/^https?:\/\//i.test(s)) {
      const isLocal = /^(localhost|127\.|192\.168\.|10\.|\[::1\])(:|\/|$)/i.test(s);
      s = (isLocal ? 'http://' : 'https://') + s;
    }
    return s;
  }

  function endpoints() {
    return { http: state.server, ws: state.server.replace(/^http/i, 'ws') };
  }

  async function apiPost(path, body) {
    let res;
    try {
      res = await fetch(endpoints().http + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(25000),
      });
    } catch (err) {
      if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        throw new Error('השרת לא מגיב כרגע (אולי הוא מתעורר) - נסה שוב בעוד חצי דקה');
      }
      throw new Error('אין חיבור לשרת - נסה שוב בעוד רגע');
    }
    let data = {};
    try {
      data = await res.json();
    } catch {}
    if (!res.ok) throw new Error(data.error || 'שגיאה בשרת (' + res.status + ')');
    return data;
  }

  // ===================== toast =====================

  let toastTimer = null;
  function toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 2800);
  }

  // ===================== רקע =====================

  function getBg() {
    return store.get('cc_bg', { type: 'preset', id: 'default' });
  }

  function applyBackground() {
    const bg = getBg();
    const layer = $('#bg-layer');
    const overlay = $('#bg-overlay');
    if (bg.type === 'image' && bg.dataUrl) {
      layer.style.background = 'url("' + bg.dataUrl + '") center / cover no-repeat';
      overlay.style.background = 'rgba(6, 9, 20, 0.45)';
    } else if (bg.type === 'color' && bg.color) {
      layer.style.background = bg.color;
      overlay.style.background = 'transparent';
    } else {
      const preset = BG_PRESETS.find((p) => p.id === bg.id) || BG_PRESETS[0];
      layer.style.background = preset.css;
      overlay.style.background = 'transparent';
    }
    highlightSwatch();
  }

  function setBackground(bg) {
    try {
      store.set('cc_bg', bg);
    } catch {
      toast('התמונה גדולה מדי לשמירה - נסה תמונה אחרת');
      return;
    }
    if (bg.type === 'color' && bg.color) $('#custom-color').value = bg.color;
    applyBackground();
  }

  function buildSwatches() {
    const wrap = $('#swatches');
    wrap.innerHTML = '';
    for (const preset of BG_PRESETS) {
      const btn = el('button', 'swatch');
      btn.type = 'button';
      btn.title = preset.label;
      btn.dataset.id = preset.id;
      btn.style.background = preset.css;
      btn.addEventListener('click', () => setBackground({ type: 'preset', id: preset.id }));
      wrap.appendChild(btn);
    }
  }

  function highlightSwatch() {
    const bg = getBg();
    const activeId = bg.type === 'preset' ? bg.id || 'default' : null;
    document.querySelectorAll('.swatch').forEach((s) => {
      s.classList.toggle('active', s.dataset.id === activeId);
    });
  }

  function pickImageFile() {
    if (window.desktop && window.desktop.pickImage) {
      return window.desktop.pickImage();
    }
    return new Promise((resolve) => {
      const input = $('#file-input');
      input.value = '';
      input.onchange = () => {
        const file = input.files && input.files[0];
        if (!file) return resolve(null);
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      };
      input.click();
    });
  }

  function shrinkImage(dataUrl, maxDim, quality) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        if (scale === 1 && dataUrl.length < 2_500_000) return resolve(dataUrl);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('bad image'));
      img.src = dataUrl;
    });
  }

  async function onPickImage() {
    const dataUrl = await pickImageFile();
    if (!dataUrl) return;
    try {
      const shrunk = await shrinkImage(dataUrl, 1920, 0.85);
      setBackground({ type: 'image', dataUrl: shrunk });
      toast('תמונת הרקע עודכנה');
    } catch {
      toast('לא הצלחתי לטעון את התמונה');
    }
  }

  function openTheme() {
    $('#theme-modal').classList.remove('hidden');
  }

  function closeTheme() {
    $('#theme-modal').classList.add('hidden');
  }

  // ===================== מסך התחברות =====================

  function showAuthError(msg) {
    const e = $('#auth-error');
    e.textContent = msg;
    e.classList.remove('hidden');
  }

  function hideAuthError() {
    $('#auth-error').classList.add('hidden');
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    const isLogin = mode === 'login';
    $('#tab-login').classList.toggle('active', isLogin);
    $('#tab-register').classList.toggle('active', !isLogin);
    $('#confirm-field').classList.toggle('hidden', isLogin);
    $('#auth-submit').textContent = isLogin ? 'התחבר' : 'צור חשבון והתחבר';
    $('#auth-password').placeholder = isLogin ? 'הסיסמה שלך' : 'לפחות 4 תווים';
    $('#auth-password').autocomplete = isLogin ? 'current-password' : 'new-password';
    hideAuthError();
  }

  function showAuthScreen() {
    closeSocket();
    resetOverlays();
    $('#chat-screen').classList.add('hidden');
    $('#auth-screen').classList.remove('hidden');
    const lastName = store.get('cc_last_name', '');
    $('#auth-name').value = lastName || '';
    $('#auth-password').value = '';
    $('#auth-confirm').value = '';
    setAuthMode('login');
    $('#auth-name').focus();
  }

  async function onAuthSubmit(ev) {
    ev.preventDefault();
    hideAuthError();

    const name = $('#auth-name').value.replace(/\s+/g, ' ').trim();
    const password = $('#auth-password').value;

    if (name.length < 2) return showAuthError('הכנס שם באורך 2 תווים לפחות');
    if (password.length < 4) return showAuthError('הסיסמה צריכה להכיל לפחות 4 תווים');
    if (state.authMode === 'register' && password !== $('#auth-confirm').value) {
      return showAuthError('הסיסמאות לא תואמות');
    }

    const btn = $('#auth-submit');
    btn.disabled = true;
    btn.textContent = state.authMode === 'login' ? 'מתחבר...' : 'יוצר חשבון...';

    try {
      const path = state.authMode === 'login' ? '/api/login' : '/api/register';
      const data = await apiPost(path, { name, password });
      store.set('cc_last_name', data.user.name);
      state.session = { token: data.token, user: data.user };
      store.set('cc_session', state.session);
      $('#auth-password').value = '';
      $('#auth-confirm').value = '';
      enterChat();
    } catch (err) {
      setAuthMode(state.authMode);
      showAuthError(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = state.authMode === 'login' ? 'התחבר' : 'צור חשבון והתחבר';
    }
  }

  function onSaveServer() {
    state.server = normalizeServerUrl($('#server-url').value);
    store.set('cc_server', state.server);
    $('#server-url').value = state.server;
    toast('כתובת השרת נשמרה');
  }

  // ===================== כניסה לצ'אט =====================

  function enterChat() {
    state.leaveChat = false;
    setChatUser(state.session.user);
    $('#auth-screen').classList.add('hidden');
    $('#chat-screen').classList.remove('hidden');
    resetChatView();
    connect();
  }

  function setChatUser(user) {
    $('#me-name').textContent = user.name;
    const av = $('#me-avatar');
    av.textContent = initialOf(user.name);
    av.style.background = user.color;
  }

  function showEmptyState() {
    const box = $('#messages');
    if ($('#empty-state')) return;
    const empty = el('div', 'empty-state');
    empty.id = 'empty-state';
    const icon = el('div', 'empty-icon');
    icon.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3C6.5 3 2 6.9 2 11.7c0 2.6 1.3 5 3.5 6.6-.1 1-.5 2.3-1.5 3.4 1.8-.2 3.5-.9 4.8-1.8 1 .3 2.1.4 3.2.4 5.5 0 10-3.9 10-8.6S17.5 3 12 3z"/></svg>';
    empty.append(icon, el('div', 'empty-title', 'עוד אין הודעות'), el('div', 'empty-sub', 'תהיה הראשון לפתוח את השיחה!'));
    box.appendChild(empty);
  }

  function resetChatView() {
    resetOverlays();
    const box = $('#messages');
    box.innerHTML = '';
    showEmptyState();

    state.messageIds.clear();
    state.lastRender = { userId: null, ts: 0, dayKey: null };
    state.online = [];
    renderOnline();
    hideNewMsgBtn();
    $('#msg-input').value = '';
    autoResizeInput();
    state.reconnectAttempts = 0;
    state.reconnectDelay = 1000;
    setConnStatus('connecting', 'מתחבר...');
  }

  async function logout() {
    state.leaveChat = true;
    const token = state.session && state.session.token;
    closeSocket();
    state.session = null;
    store.remove('cc_session');
    if (token) {
      try {
        fetch(endpoints().http + '/api/logout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        }).catch(() => {});
      } catch {}
    }
    showAuthScreen();
    toast('התנתקת בהצלחה');
  }

  // ===================== חיבור WebSocket =====================

  function closeSocket() {
    if (state.ws) {
      const ws = state.ws;
      state.ws = null;
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      try {
        ws.close();
      } catch {}
    }
    clearTimeout(state.reconnectTimer);
    clearInterval(state.pingTimer);
  }

  function connect() {
    closeSocket();
    if (!state.session) return;

    const waking = state.reconnectAttempts > 2;
    setConnStatus('connecting', waking ? 'השרת מתעורר, עוד רגע...' : 'מתחבר...');

    let ws;
    try {
      ws = new WebSocket(endpoints().ws + '/ws?token=' + encodeURIComponent(state.session.token));
    } catch {
      scheduleReconnect();
      return;
    }
    state.ws = ws;

    ws.onopen = () => {
      if (state.ws !== ws) return;
      state.reconnectAttempts = 0;
      state.reconnectDelay = 1000;
      clearInterval(state.pingTimer);
      state.pingTimer = setInterval(() => {
        if (state.ws === ws && ws.readyState === WebSocket.OPEN) ws.send('{"type":"ping"}');
      }, 25000);
    };

    ws.onmessage = (ev) => {
      if (state.ws !== ws) return;
      let data;
      try {
        data = JSON.parse(ev.data);
      } catch {
        return;
      }
      handleServerEvent(data);
    };

    ws.onclose = (ev) => {
      if (state.ws !== ws) return;
      state.ws = null;
      clearInterval(state.pingTimer);
      if (state.leaveChat) return;
      if (ev.code === 4001) {
        state.session = null;
        store.remove('cc_session');
        showAuthScreen();
        showAuthError('פג התוקף של ההתחברות - התחבר שוב');
        return;
      }
      if (ev.code === 4003) {
        state.session = null;
        store.remove('cc_session');
        showAuthScreen();
        showAuthError('החשבון שלך נחסם על ידי המנהל');
        return;
      }
      scheduleReconnect();
    };

    ws.onerror = () => {};
  }

  function scheduleReconnect() {
    if (state.leaveChat || !state.session) return;
    state.reconnectAttempts++;
    setConnStatus(
      'offline',
      state.reconnectAttempts > 2 ? 'השרת לא מגיב - מנסה שוב...' : 'מנותק - מנסה להתחבר מחדש...'
    );
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = setTimeout(connect, state.reconnectDelay);
    state.reconnectDelay = Math.min(Math.round(state.reconnectDelay * 1.6), 8000);
  }

  function handleServerEvent(data) {
    if (data.type === 'welcome') {
      if (data.user && state.session) {
        state.session.user = data.user;
        store.set('cc_session', state.session);
        setChatUser(data.user);
      }
      state.online = data.online || [];
      renderOnline();
      for (const msg of data.history || []) appendMessage(msg, false);
      scrollToBottom(true);
      setConnStatus('online', 'מחובר');
      if (data.locked) showLock(data.lockMsg || '');
      else hideLock();
      for (const n of data.notices || []) queueNotice(n.text);
      if (!state.locked) $('#msg-input').focus();
    } else if (data.type === 'message') {
      appendMessage(data.message, true);
    } else if (data.type === 'presence') {
      state.online = data.online || [];
      renderOnline();
      if (adminState.open) refreshAdminData();
    } else if (data.type === 'locked') {
      showLock(data.message || '');
    } else if (data.type === 'unlocked') {
      hideLock();
      toast('החשבון שלך שוחרר מהנעילה');
    } else if (data.type === 'notice') {
      queueNotice(data.text);
    } else if (data.type === 'admin_open') {
      openAdminPanel();
    } else if (data.type === 'admin_result') {
      const cb = adminState.pending.get(data.reqId);
      if (cb) {
        adminState.pending.delete(data.reqId);
        cb(data);
      }
    } else if (data.type === 'user_renamed') {
      onUserRenamed(data.userId, data.name);
    } else if (data.type === 'message_deleted') {
      removeMessageNode(data.id);
    } else if (data.type === 'messages_deleted') {
      for (const id of data.ids || []) removeMessageNode(id);
    } else if (data.type === 'messages_cleared') {
      clearAllMessages();
    }
  }

  function setConnStatus(kind, text) {
    const st = $('#conn-status');
    st.classList.remove('online', 'offline', 'connecting');
    st.classList.add(kind);
    $('#conn-text').textContent = text;
    state.connOnline = kind === 'online';
    updateComposer();
  }

  function updateComposer() {
    const enabled = state.connOnline && !state.locked;
    $('#btn-send').disabled = !enabled;
    $('#msg-input').disabled = !enabled;
  }

  // ===================== נעילה =====================

  function showLock(message) {
    state.locked = true;
    $('#lock-msg').textContent = message || 'החשבון שלך ננעל על ידי המנהל.';
    $('#lock-screen').classList.remove('hidden');
    closeAdminPanel();
    updateComposer();
  }

  function hideLock() {
    state.locked = false;
    $('#lock-screen').classList.add('hidden');
    updateComposer();
  }

  // ===================== הודעות מהמנהל =====================

  const notices = { queue: [] };

  function queueNotice(text) {
    if (typeof text !== 'string' || !text.trim()) return;
    notices.queue.push(text.trim());
    showNextNotice();
  }

  function showNextNotice() {
    if (!$('#notice-modal').classList.contains('hidden')) return;
    const text = notices.queue.shift();
    if (text === undefined) return;
    $('#notice-text').textContent = text;
    $('#notice-modal').classList.remove('hidden');
  }

  function dismissNotice() {
    $('#notice-modal').classList.add('hidden');
    showNextNotice();
  }

  // ===================== תצוגת משתמשים =====================

  function initialOf(name) {
    const chars = Array.from(String(name || '').trim());
    return chars.length ? chars[0].toUpperCase() : '?';
  }

  function renderOnline() {
    $('#online-count').textContent = String(state.online.length);
    const list = $('#online-list');
    list.innerHTML = '';
    const me = state.session && state.session.user;
    const sorted = [...state.online].sort((a, b) => {
      if (me && a.id === me.id) return -1;
      if (me && b.id === me.id) return 1;
      return a.name.localeCompare(b.name, 'he');
    });
    for (const user of sorted) {
      const item = el('div', 'online-item');
      const av = el('div', 'avatar', initialOf(user.name));
      av.style.background = user.color;
      item.append(av, el('span', 'name', user.name));
      if (me && user.id === me.id) item.appendChild(el('span', 'you-tag', '(אתה)'));
      list.appendChild(item);
    }
  }

  // ===================== תצוגת הודעות =====================

  function fmtTime(ts) {
    return new Date(ts).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  }

  function dayKeyOf(ts) {
    const d = new Date(ts);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  function dayLabel(ts) {
    const d = new Date(ts);
    const now = new Date();
    const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diffDays = Math.round((startOf(now) - startOf(d)) / 86400000);
    if (diffDays === 0) return 'היום';
    if (diffDays === 1) return 'אתמול';
    const opts = { day: 'numeric', month: 'long' };
    if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString('he-IL', opts);
  }

  function buildMessageNode(msg, mine, grouped) {
    const wrap = el('div', 'msg ' + (mine ? 'mine' : 'other') + (grouped ? ' cont' : ''));
    wrap.dataset.id = String(msg.id);
    wrap.dataset.userId = String(msg.userId);

    if (!mine && !grouped) {
      const av = el('div', 'avatar', initialOf(msg.name));
      av.style.background = msg.color;
      av.dataset.userId = String(msg.userId);
      wrap.appendChild(av);
    }

    const body = el('div', 'msg-body');
    if (!mine && !grouped) {
      const meta = el('div', 'msg-meta');
      const nameEl = el('span', 'msg-name', msg.name);
      nameEl.style.color = msg.color;
      meta.appendChild(nameEl);
      body.appendChild(meta);
    }

    const bubble = el('div', 'bubble');
    bubble.appendChild(el('span', 'bubble-text', msg.text));
    bubble.appendChild(el('span', 'bubble-time', fmtTime(msg.ts)));
    body.appendChild(bubble);
    wrap.appendChild(body);
    return wrap;
  }

  function appendMessage(msg, live) {
    if (!msg || state.messageIds.has(msg.id)) return;
    if (!state.session || !state.session.user) return;
    state.messageIds.add(msg.id);

    const box = $('#messages');
    const empty = $('#empty-state');
    if (empty) empty.remove();

    const wasNearBottom = isNearBottom();
    const mine = msg.userId === state.session.user.id;
    const dayKey = dayKeyOf(msg.ts);
    const sameDay = state.lastRender.dayKey === dayKey;
    const grouped =
      sameDay &&
      state.lastRender.userId === msg.userId &&
      msg.ts - state.lastRender.ts < GROUP_WINDOW_MS;

    if (!sameDay) {
      box.appendChild(el('div', 'day-sep', dayLabel(msg.ts)));
      state.lastRender.dayKey = dayKey;
    }

    box.appendChild(buildMessageNode(msg, mine, grouped));
    state.lastRender.userId = msg.userId;
    state.lastRender.ts = msg.ts;

    if (live) {
      if (wasNearBottom) {
        scrollToBottom(false);
      } else if (!mine) {
        showNewMsgBtn();
      }
    }
  }

  function removeMessageNode(id) {
    const num = Number(id);
    state.messageIds.delete(num);
    const node = document.querySelector('.msg[data-id="' + num + '"]');
    if (node) node.remove();
    if (!document.querySelector('#messages .msg')) {
      document.querySelectorAll('#messages .day-sep').forEach((n) => n.remove());
      showEmptyState();
    }
  }

  function clearAllMessages() {
    document.querySelectorAll('#messages .msg, #messages .day-sep').forEach((n) => n.remove());
    state.messageIds.clear();
    state.lastRender = { userId: null, ts: 0, dayKey: null };
    hideNewMsgBtn();
    showEmptyState();
  }

  function onUserRenamed(userId, name) {
    const id = Number(userId);
    if (!name || !Number.isInteger(id)) return;
    document.querySelectorAll('.msg[data-user-id="' + id + '"] .msg-name').forEach((n) => {
      n.textContent = name;
    });
    document.querySelectorAll('.msg[data-user-id="' + id + '"] .avatar').forEach((a) => {
      a.textContent = initialOf(name);
    });
    if (state.session && state.session.user && state.session.user.id === id) {
      state.session.user.name = name;
      store.set('cc_session', state.session);
      setChatUser(state.session.user);
    }
    if (adminState.open) refreshAdminData();
  }

  function isNearBottom() {
    const box = $('#messages');
    return box.scrollHeight - box.scrollTop - box.clientHeight < 140;
  }

  function scrollToBottom(instant) {
    const box = $('#messages');
    if (instant) {
      box.scrollTop = box.scrollHeight;
    } else {
      box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
    }
  }

  function showNewMsgBtn() {
    $('#new-msg-btn').classList.remove('hidden');
  }

  function hideNewMsgBtn() {
    $('#new-msg-btn').classList.add('hidden');
  }

  // ===================== שליחת הודעות =====================

  function autoResizeInput() {
    const input = $('#msg-input');
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  }

  function sendMessage() {
    const input = $('#msg-input');
    const text = input.value.trim();
    if (!text) return;
    if (state.locked) return;
    if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
      toast('אין חיבור לשרת כרגע');
      return;
    }
    state.ws.send(JSON.stringify({ type: 'send', text }));
    input.value = '';
    autoResizeInput();
    hideNewMsgBtn();
    scrollToBottom(false);
    input.focus();
  }

  // ===================== פאנל המנהלים =====================

  const ICONS = {
    pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    unlock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 7.5-1.5"/></svg>',
    ban: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M5.7 5.7l12.6 12.6"/></svg>',
    msg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-8 8H4l2.2-3.3A8 8 0 1 1 21 12z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>',
  };

  const adminState = {
    open: false,
    tab: 'users',
    users: [],
    messages: [],
    stats: { users: 0, online: 0, messages: 0 },
    pending: new Map(),
    seq: 0,
  };

  function adminRequest(action, params) {
    return new Promise((resolve) => {
      if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
        return resolve({ ok: false, error: 'אין חיבור לשרת' });
      }
      const reqId = ++adminState.seq;
      const timer = setTimeout(() => {
        adminState.pending.delete(reqId);
        resolve({ ok: false, error: 'השרת לא הגיב, נסה שוב' });
      }, 8000);
      adminState.pending.set(reqId, (res) => {
        clearTimeout(timer);
        resolve(res);
      });
      state.ws.send(JSON.stringify({ type: 'admin', action, reqId, ...(params || {}) }));
    });
  }

  function openAdminPanel() {
    if (!state.session) return;
    adminState.open = true;
    $('#admin-panel').classList.remove('hidden');
    switchAdminTab(adminState.tab || 'users');
    refreshAdminData();
  }

  function closeAdminPanel() {
    if (!adminState.open) return;
    adminState.open = false;
    $('#admin-panel').classList.add('hidden');
  }

  function switchAdminTab(tab) {
    adminState.tab = tab;
    document.querySelectorAll('.admin-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    $('#admin-sec-users').classList.toggle('hidden', tab !== 'users');
    $('#admin-sec-messages').classList.toggle('hidden', tab !== 'messages');
    $('#admin-sec-general').classList.toggle('hidden', tab !== 'general');
  }

  async function refreshAdminData() {
    const [u, m, s] = await Promise.all([
      adminRequest('users'),
      adminRequest('messages'),
      adminRequest('stats'),
    ]);
    if (!adminState.open) return;
    if (u.ok) {
      adminState.users = u.users || [];
      renderAdminUsers();
    }
    if (m.ok) {
      adminState.messages = m.messages || [];
      renderAdminMessages();
    }
    if (s.ok && s.stats) {
      adminState.stats = s.stats;
      renderAdminStats();
    }
  }

  function renderAdminStats() {
    $('#stat-users').textContent = String(adminState.stats.users);
    $('#stat-online').textContent = String(adminState.stats.online);
    $('#stat-messages').textContent = String(adminState.stats.messages);
  }

  function admBtn(label, icon, onClick, variant, disabled) {
    const b = el('button', 'adm-btn' + (variant ? ' ' + variant : ''));
    b.type = 'button';
    b.innerHTML = icon;
    b.appendChild(el('span', '', label));
    if (disabled) {
      b.disabled = true;
    } else {
      b.addEventListener('click', onClick);
    }
    return b;
  }

  function renderAdminUsers() {
    const list = $('#admin-users-list');
    list.innerHTML = '';
    const me = state.session && state.session.user;
    const onlineCount = adminState.users.filter((u) => u.online).length;
    $('#admin-users-summary').textContent = adminState.users.length + ' חשבונות · ' + onlineCount + ' מחוברים';
    if (!adminState.users.length) {
      list.appendChild(el('div', 'adm-empty', 'עוד אין חשבונות'));
      return;
    }
    for (const u of adminState.users) {
      const isSelf = !!me && u.id === me.id;
      const row = el('div', 'adm-user' + (u.banned ? ' is-banned' : '') + (u.locked ? ' is-locked' : ''));

      const av = el('div', 'avatar', initialOf(u.name));
      av.style.background = u.color;

      const info = el('div', 'adm-user-info');
      const nameLine = el('div', 'adm-user-name');
      nameLine.appendChild(el('span', '', u.name));
      if (isSelf) nameLine.appendChild(el('span', 'adm-badge me', 'אתה'));
      nameLine.appendChild(el('span', 'adm-badge ' + (u.online ? 'online' : 'offline'), u.online ? 'מחובר' : 'לא מחובר'));
      if (u.banned) nameLine.appendChild(el('span', 'adm-badge banned', 'חסום'));
      if (u.locked) nameLine.appendChild(el('span', 'adm-badge locked', 'נעול'));
      info.appendChild(nameLine);
      if (u.locked && u.lockMsg) info.appendChild(el('div', 'adm-user-note', 'הודעת נעילה: ' + u.lockMsg));

      const actions = el('div', 'adm-actions');
      actions.append(
        admBtn('שם', ICONS.pencil, () => adminRename(u), null, isSelf),
        admBtn(u.locked ? 'שחרר' : 'נעל', u.locked ? ICONS.unlock : ICONS.lock, () => adminToggleLock(u), 'warn', isSelf),
        admBtn(u.banned ? 'בטל חסימה' : 'חסום', ICONS.ban, () => adminToggleBan(u), 'warn', isSelf),
        admBtn('הודעה למסך', ICONS.msg, () => adminSendNotice(u)),
        admBtn('מחק', ICONS.trash, () => adminDeleteUser(u), 'danger', isSelf)
      );
      row.append(av, info, actions);
      list.appendChild(row);
    }
  }

  function renderAdminMessages() {
    const list = $('#admin-messages-list');
    list.innerHTML = '';
    const count = adminState.messages.length;
    $('#admin-messages-summary').textContent = count ? count + ' הודעות אחרונות' : '';
    if (!count) {
      list.appendChild(el('div', 'adm-empty', 'אין הודעות בצ\'אט'));
      return;
    }
    for (const m of adminState.messages) {
      const row = el('div', 'adm-msg');
      const body = el('div', 'adm-msg-body');
      const head = el('div', 'adm-msg-head');
      const av = el('div', 'avatar avatar-sm', initialOf(m.name));
      av.style.background = m.color;
      const who = el('span', 'adm-msg-name', m.name);
      who.style.color = m.color;
      head.append(av, who, el('span', 'adm-msg-time', fmtTime(m.ts)));
      body.append(head, el('div', 'adm-msg-text', m.text));
      row.append(body, admBtn('מחק', ICONS.trash, () => adminDeleteMessage(m), 'danger'));
      list.appendChild(row);
    }
  }

  let adminDialogResolve = null;

  function openAdminDialog(opts) {
    return new Promise((resolve) => {
      adminDialogResolve = resolve;
      $('#admin-dialog-title').textContent = opts.title || '';
      const hint = $('#admin-dialog-hint');
      hint.textContent = opts.hint || '';
      hint.classList.toggle('hidden', !opts.hint);

      const useInput = opts.input !== false && !opts.multiline;
      const useArea = !!opts.multiline;
      $('#admin-dialog-input-wrap').classList.toggle('hidden', !useInput);
      $('#admin-dialog-area-wrap').classList.toggle('hidden', !useArea);

      const input = $('#admin-dialog-input');
      input.value = useInput && typeof opts.value === 'string' ? opts.value : '';
      input.placeholder = useInput ? opts.placeholder || '' : '';
      input.maxLength = opts.maxlength || 20;

      const area = $('#admin-dialog-area');
      area.value = useArea && typeof opts.value === 'string' ? opts.value : '';
      area.placeholder = useArea ? opts.placeholder || '' : '';
      area.maxLength = opts.maxlength || 500;

      const ok = $('#admin-dialog-ok');
      ok.textContent = opts.confirmText || 'אישור';
      ok.classList.toggle('danger', !!opts.danger);

      $('#admin-dialog').classList.remove('hidden');
      if (useInput) {
        input.focus();
        input.select();
      } else if (useArea) {
        area.focus();
      } else {
        ok.focus();
      }
    });
  }

  function closeAdminDialog(result) {
    $('#admin-dialog').classList.add('hidden');
    const resolve = adminDialogResolve;
    adminDialogResolve = null;
    if (resolve) resolve(result);
  }

  function submitAdminDialog() {
    let val = '';
    if (!$('#admin-dialog-input-wrap').classList.contains('hidden')) {
      val = $('#admin-dialog-input').value;
    } else if (!$('#admin-dialog-area-wrap').classList.contains('hidden')) {
      val = $('#admin-dialog-area').value;
    }
    closeAdminDialog(val.trim());
  }

  async function adminRename(u) {
    const val = await openAdminDialog({
      title: 'שינוי שם',
      hint: 'השם החדש של ' + u.name + ':',
      value: u.name,
      maxlength: 20,
      confirmText: 'שנה שם',
    });
    if (val === null) return;
    const name = val.replace(/\s+/g, ' ').trim();
    if (name.length < 2 || name.length > 20) return toast('השם צריך להיות בין 2 ל-20 תווים');
    if (name === u.name) return;
    const res = await adminRequest('rename', { userId: u.id, name });
    if (!res.ok) return toast(res.error || 'לא הצלחתי לשנות שם');
    toast('השם שונה ל-' + name);
    refreshAdminData();
  }

  async function adminToggleLock(u) {
    if (u.locked) {
      const res = await adminRequest('unlock', { userId: u.id });
      if (!res.ok) return toast(res.error || 'לא הצלחתי');
      toast(u.name + ' שוחרר מהנעילה');
      return refreshAdminData();
    }
    const val = await openAdminDialog({
      title: 'נעילת חשבון',
      hint: u.name + ' לא יוכל לכתוב בצ\'אט ולא לפתוח את הפאנל, ויראה על המסך את ההודעה שתכתוב.',
      placeholder: 'הודעה שתוצג על המסך (לא חובה)',
      multiline: true,
      maxlength: 500,
      confirmText: 'נעל את החשבון',
      danger: true,
    });
    if (val === null) return;
    const res = await adminRequest('lock', { userId: u.id, message: val });
    if (!res.ok) return toast(res.error || 'לא הצלחתי');
    toast(u.name + ' ננעל');
    refreshAdminData();
  }

  async function adminToggleBan(u) {
    if (u.banned) {
      const res = await adminRequest('unban', { userId: u.id });
      if (!res.ok) return toast(res.error || 'לא הצלחתי');
      toast(u.name + ' שוחרר מהחסימה');
      return refreshAdminData();
    }
    const val = await openAdminDialog({
      title: 'חסימת חשבון',
      hint: u.name + ' ייחסם מיד ויועף מהצ\'אט, ולא יוכל להתחבר עד שתבטל את החסימה.',
      input: false,
      confirmText: 'חסום',
      danger: true,
    });
    if (val === null) return;
    const res = await adminRequest('ban', { userId: u.id });
    if (!res.ok) return toast(res.error || 'לא הצלחתי');
    toast(u.name + ' נחסם');
    refreshAdminData();
  }

  async function adminSendNotice(u) {
    const val = await openAdminDialog({
      title: 'הודעה על המסך',
      hint: 'ההודעה תוצג על המסך של ' + u.name + '.',
      placeholder: 'כתוב את ההודעה...',
      multiline: true,
      maxlength: 500,
      confirmText: 'שלח הודעה',
    });
    if (val === null) return;
    if (!val) return toast('כתוב הודעה');
    const res = await adminRequest('notice', { userId: u.id, text: val });
    if (!res.ok) return toast(res.error || 'לא הצלחתי');
    toast(res.delivered
      ? 'ההודעה הוצגה על המסך של ' + u.name
      : u.name + ' לא מחובר - ההודעה תוצג כשיתחבר');
  }

  async function adminDeleteUser(u) {
    const val = await openAdminDialog({
      title: 'מחיקת חשבון',
      hint: 'למחוק לצמיתות את ' + u.name + ' ואת כל ההודעות שלו? אי אפשר לבטל את זה.',
      input: false,
      confirmText: 'מחק חשבון',
      danger: true,
    });
    if (val === null) return;
    const res = await adminRequest('delete_user', { userId: u.id });
    if (!res.ok) return toast(res.error || 'לא הצלחתי');
    toast('החשבון נמחק');
    refreshAdminData();
  }

  async function adminDeleteMessage(m) {
    const res = await adminRequest('delete_message', { id: m.id });
    if (!res.ok) return toast(res.error || 'לא הצלחתי');
    toast('ההודעה נמחקה');
    refreshAdminData();
  }

  async function adminClearChat() {
    const val = await openAdminDialog({
      title: 'ניקוי הצ\'אט',
      hint: 'למחוק את כל ההודעות של כולם? אי אפשר לבטל את זה.',
      input: false,
      confirmText: 'מחק הכל',
      danger: true,
    });
    if (val === null) return;
    const res = await adminRequest('clear_messages');
    if (!res.ok) return toast(res.error || 'לא הצלחתי');
    toast('כל ההודעות נמחקו');
    refreshAdminData();
  }

  async function adminAnnounce() {
    const val = await openAdminDialog({
      title: 'הודעה לכולם',
      hint: 'ההודעה תוצג על המסך של כל מי שמחובר עכשיו.',
      placeholder: 'כתוב את ההודעה...',
      multiline: true,
      maxlength: 500,
      confirmText: 'שלח לכולם',
    });
    if (val === null) return;
    if (!val) return toast('כתוב הודעה');
    const res = await adminRequest('announce', { text: val });
    if (!res.ok) return toast(res.error || 'לא הצלחתי');
    toast('ההודעה נשלחה לכל המחוברים');
  }

  function resetOverlays() {
    state.locked = false;
    $('#lock-screen').classList.add('hidden');
    $('#admin-dialog').classList.add('hidden');
    adminDialogResolve = null;
    closeAdminPanel();
    notices.queue = [];
    $('#notice-modal').classList.add('hidden');
    for (const cb of adminState.pending.values()) cb({ ok: false, error: 'ההתחברות נותקה' });
    adminState.pending.clear();
    updateComposer();
  }

  // ===================== חיווט אירועים =====================

  function bindEvents() {
    $('#tab-login').addEventListener('click', () => setAuthMode('login'));
    $('#tab-register').addEventListener('click', () => setAuthMode('register'));
    $('#auth-form').addEventListener('submit', onAuthSubmit);
    $('#btn-server-save').addEventListener('click', onSaveServer);
    $('#server-url').addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        onSaveServer();
      }
    });

    $('#msg-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      sendMessage();
    });
    $('#msg-input').addEventListener('input', autoResizeInput);
    $('#msg-input').addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
        ev.preventDefault();
        sendMessage();
      }
    });

    $('#btn-theme').addEventListener('click', openTheme);
    $('#btn-theme-close').addEventListener('click', closeTheme);
    document.querySelector('.modal-backdrop').addEventListener('click', closeTheme);

    $('#custom-color').addEventListener('input', (ev) => {
      setBackground({ type: 'color', color: ev.target.value });
    });
    $('#btn-pick-image').addEventListener('click', onPickImage);
    $('#btn-clear-image').addEventListener('click', () => {
      setBackground({ type: 'preset', id: 'default' });
    });

    $('#btn-logout').addEventListener('click', logout);
    $('#btn-lock-logout').addEventListener('click', logout);
    $('#btn-notice-ok').addEventListener('click', dismissNotice);

    document.querySelectorAll('.admin-tab').forEach((b) => {
      b.addEventListener('click', () => switchAdminTab(b.dataset.tab));
    });
    $('#btn-admin-close').addEventListener('click', closeAdminPanel);
    $('#btn-admin-refresh').addEventListener('click', refreshAdminData);
    $('#btn-admin-clear').addEventListener('click', adminClearChat);
    $('#btn-admin-announce').addEventListener('click', adminAnnounce);

    $('#btn-admin-dialog-x').addEventListener('click', () => closeAdminDialog(null));
    $('#admin-dialog-cancel').addEventListener('click', () => closeAdminDialog(null));
    $('#admin-dialog-ok').addEventListener('click', submitAdminDialog);
    document.querySelector('#admin-dialog .modal-backdrop').addEventListener('click', () => closeAdminDialog(null));
    $('#admin-dialog-input').addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing) {
        ev.preventDefault();
        submitAdminDialog();
      }
    });

    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape') return;
      if (!$('#admin-dialog').classList.contains('hidden')) return closeAdminDialog(null);
      if (!$('#notice-modal').classList.contains('hidden')) return dismissNotice();
      if (!$('#admin-panel').classList.contains('hidden')) return closeAdminPanel();
      closeTheme();
    });

    $('#new-msg-btn').addEventListener('click', () => {
      hideNewMsgBtn();
      scrollToBottom(false);
    });
    $('#messages').addEventListener('scroll', () => {
      if (isNearBottom()) hideNewMsgBtn();
    });
  }

  // ===================== הפעלה =====================

  function boot() {
    buildSwatches();
    applyBackground();
    bindEvents();
    $('#server-url').value = state.server;
    $('#custom-color').value = '#1b1f3b';

    if (state.session && state.session.token && state.session.user) {
      enterChat();
    } else {
      showAuthScreen();
    }
  }

  boot();
})();
