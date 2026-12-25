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

  const DEFAULT_SERVER = 'http://localhost:8080';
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
      throw new Error('אין חיבור לשרת - בדוק את כתובת השרת בתחתית המסך');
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

  function resetChatView() {
    const box = $('#messages');
    box.innerHTML = '';
    const empty = el('div', 'empty-state');
    empty.id = 'empty-state';
    const icon = el('div', 'empty-icon');
    icon.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3C6.5 3 2 6.9 2 11.7c0 2.6 1.3 5 3.5 6.6-.1 1-.5 2.3-1.5 3.4 1.8-.2 3.5-.9 4.8-1.8 1 .3 2.1.4 3.2.4 5.5 0 10-3.9 10-8.6S17.5 3 12 3z"/></svg>';
    empty.append(icon, el('div', 'empty-title', 'עוד אין הודעות'), el('div', 'empty-sub', 'תהיה הראשון לפתוח את השיחה!'));
    box.appendChild(empty);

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
      $('#msg-input').focus();
    } else if (data.type === 'message') {
      appendMessage(data.message, true);
    } else if (data.type === 'presence') {
      state.online = data.online || [];
      renderOnline();
    }
  }

  function setConnStatus(kind, text) {
    const st = $('#conn-status');
    st.classList.remove('online', 'offline', 'connecting');
    st.classList.add(kind);
    $('#conn-text').textContent = text;
    const online = kind === 'online';
    $('#btn-send').disabled = !online;
    $('#msg-input').disabled = !online;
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

    if (!mine && !grouped) {
      const av = el('div', 'avatar', initialOf(msg.name));
      av.style.background = msg.color;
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
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') closeTheme();
    });

    $('#custom-color').addEventListener('input', (ev) => {
      setBackground({ type: 'color', color: ev.target.value });
    });
    $('#btn-pick-image').addEventListener('click', onPickImage);
    $('#btn-clear-image').addEventListener('click', () => {
      setBackground({ type: 'preset', id: 'default' });
    });

    $('#btn-logout').addEventListener('click', logout);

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
