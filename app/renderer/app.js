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

  const HAD_PRIOR_USE = (() => {
    try {
      return ['cc_session', 'cc_last_name', 'cc_bg', 'cc_server'].some((k) => localStorage.getItem(k) !== null);
    } catch {
      return false;
    }
  })();

  const DEFAULT_SERVER = 'https://class-chat-server-lod9.onrender.com';
  const PANEL_OWNER_NAME = 'justraz';
  const APP_VERSION = '1.4.0';
  const DEFAULT_UPDATE_URL = 'https://github.com/razayalon6487-hash/class-chat/releases/latest/download/ClassChat-Setup.exe';
  const GROUP_WINDOW_MS = 3 * 60 * 1000;

  const TTL_OPTIONS = [
    { ms: 0, label: 'בלי מחיקה אוטומטית', short: '', ico: '🚫' },
    { ms: 30000, label: '30 שניות', short: '30 שנ׳', ico: '⏱' },
    { ms: 60000, label: 'דקה', short: 'דקה', ico: '⏱' },
    { ms: 300000, label: '5 דקות', short: '5 דק׳', ico: '⏱' },
    { ms: 3600000, label: 'שעה', short: 'שעה', ico: '⏱' },
    { ms: 86400000, label: '24 שעות', short: '24 שע׳', ico: '⏱' },
  ];

  const STICKER_LIST = [
    '😂', '🤣', '😎', '🥳', '😱', '🤯', '😍', '🥰', '😴', '🤡', '👻', '💀',
    '🔥', '💯', '🎉', '❤️', '💔', '👍', '👎', '🙏', '🤝', '💪', '🍿', '🥜',
    '🍕', '⚽', '🚀', '✨', '🌈', '🎯', '😭', '🤔', '😏', '🫠', '🤩', '😇',
    '🤑', '👑', '🐐', '🧠', '🫡', '🤗', '😤', '🫣', '🥶', '🤪', '😜', '🥲',
  ];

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

  const REACTION_EMOJIS = ['❤️', '😂', '👍', '🔥', '😮', '😢', '🎉'];
  const NEON_COLORS = ['#00e5ff', '#ff2d95', '#39ff14', '#ffd400', '#b45cff', '#ff5c33', '#00ffb3', '#ff3b3b', '#4d7cff', '#ffffff'];
  const BAMBA_BG = 'radial-gradient(at 20% 15%, rgba(255,214,120,.9) 0, transparent 55%), radial-gradient(at 85% 20%, rgba(255,150,40,.85) 0, transparent 55%), radial-gradient(at 50% 95%, rgba(200,70,0,.9) 0, transparent 60%), linear-gradient(160deg, #ffb347 0%, #ff8a00 50%, #d95700 100%)';

  // ===================== מצב =====================

  const state = {
    server: store.get('cc_server', DEFAULT_SERVER),
    session: store.get('cc_session', null),
    authMode: 'login',
    avatarDraft: '',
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
    users: new Map(),
    roles: [],
    userRoles: {},
    polls: [],
    chatPollIds: new Set(),
    reactions: new Map(),
    profile: { userId: null, editing: false, draftAvatar: '' },
    pendingProfile: new Map(),
    profileSeq: 0,
    roleEditColor: '#00e5ff',
    rec: null,
    recPending: false,
    serverVersion: null,
    warnAnnounced: false,
    // v1.3
    msgCache: new Map(),
    reads: new Map(),
    readSent: new Set(),
    favoriteIds: [],
    scheduled: [],
    replyTarget: null,
    editing: null,
    ttlMs: 0,
    mention: { open: false, items: [], index: 0, start: 0, end: 0, query: '' },
    searchReqId: 0,
    searchPending: false,
    readsFor: null,
    deleteTarget: null,
    // v1.4 - עדכון גרסה
    appUpdate: null,
    updating: false,
    updateInstalling: false,
    updatePercent: 0,
    updateError: '',
  };

  function myId() {
    return state.session && state.session.user ? state.session.user.id : -1;
  }

  function canSend() {
    return !!state.ws && state.ws.readyState === WebSocket.OPEN;
  }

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

  let bambaFxReady = false;

  function setBambaFx(on) {
    const fx = $('#bamba-fx');
    if (!fx) return;
    fx.classList.toggle('on', !!on);
    if (on && !bambaFxReady) {
      bambaFxReady = true;
      for (let i = 0; i < 42; i++) {
        const p = el('span', 'bamba-piece' + (i % 5 === 0 ? ' big' : ''));
        const size = 16 + Math.random() * 26;
        p.style.left = (Math.random() * 100).toFixed(2) + '%';
        p.style.width = size.toFixed(1) + 'px';
        p.style.height = (size * (0.8 + Math.random() * 0.35)).toFixed(1) + 'px';
        p.style.animationDuration = (4.5 + Math.random() * 5.5).toFixed(2) + 's';
        p.style.animationDelay = (-Math.random() * 10).toFixed(2) + 's';
        p.style.setProperty('--drift', (Math.random() * 120 - 60).toFixed(0) + 'px');
        p.style.setProperty('--spin', (Math.random() * 720 - 360).toFixed(0) + 'deg');
        p.style.opacity = (0.72 + Math.random() * 0.28).toFixed(2);
        fx.appendChild(p);
      }
    }
  }

  function applyBackground() {
    const bg = getBg();
    const layer = $('#bg-layer');
    const overlay = $('#bg-overlay');
    let bamba = false;
    if (bg.type === 'image' && bg.dataUrl) {
      layer.style.background = 'url("' + bg.dataUrl + '") center / cover no-repeat';
      overlay.style.background = 'rgba(6, 9, 20, 0.45)';
    } else if (bg.type === 'color' && bg.color) {
      layer.style.background = bg.color;
      overlay.style.background = 'transparent';
    } else if (bg.type === 'preset' && bg.id === 'bamba') {
      layer.style.background = BAMBA_BG;
      overlay.style.background = 'transparent';
      bamba = true;
    } else {
      const preset = BG_PRESETS.find((p) => p.id === bg.id) || BG_PRESETS[0];
      layer.style.background = preset.css;
      overlay.style.background = 'transparent';
    }
    setBambaFx(bamba);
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
    const bambaBtn = $('#btn-bamba');
    if (bambaBtn) {
      bambaBtn.classList.toggle('active', activeId === 'bamba');
      const cta = bambaBtn.querySelector('.bamba-card-cta');
      if (cta) cta.textContent = activeId === 'bamba' ? 'כבה' : 'הפעל';
    }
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
    $('#register-extra').classList.toggle('hidden', isLogin);
    $('#auth-submit').textContent = isLogin ? 'התחבר' : 'צור חשבון והתחבר';
    $('#auth-password').placeholder = isLogin ? 'הסיסמה שלך' : 'לפחות 4 תווים';
    $('#auth-password').autocomplete = isLogin ? 'current-password' : 'new-password';
    hideAuthError();
  }

  function updateAvatarPreview() {
    const p = $('#avatar-preview');
    if (state.avatarDraft) {
      applyAvatar(p, { name: '', avatar: state.avatarDraft, color: '#7c6cff' });
    } else {
      p.style.backgroundImage = '';
      p.classList.remove('has-img');
      p.style.background = 'rgba(255,255,255,.08)';
      p.textContent = '+';
    }
  }

  async function onPickAvatarDraft() {
    const dataUrl = await pickImageFile();
    if (!dataUrl) return;
    try {
      state.avatarDraft = await shrinkImage(dataUrl, 128, 0.82);
      updateAvatarPreview();
      $('#auth-error').classList.add('hidden');
    } catch {
      toast('לא הצלחתי לטעון את התמונה');
    }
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
    $('#auth-bio').value = '';
    state.avatarDraft = '';
    updateAvatarPreview();
    setAuthMode('login');
    $('#auth-name').focus();
  }

  async function onAuthSubmit(ev) {
    ev.preventDefault();
    hideAuthError();

    const name = $('#auth-name').value.replace(/\s+/g, ' ').trim();
    const password = $('#auth-password').value;
    const registering = state.authMode === 'register';

    if (name.length < 2) return showAuthError('הכנס שם באורך 2 תווים לפחות');
    if (password.length < 4) return showAuthError('הסיסמה צריכה להכיל לפחות 4 תווים');
    if (registering && password !== $('#auth-confirm').value) {
      return showAuthError('הסיסמאות לא תואמות');
    }
    if (registering && !state.avatarDraft) {
      return showAuthError('צריך להוסיף תמונת פרופיל לפני שממשיכים');
    }

    const btn = $('#auth-submit');
    btn.disabled = true;
    btn.textContent = registering ? 'יוצר חשבון...' : 'מתחבר...';

    try {
      const path = registering ? '/api/register' : '/api/login';
      const payload = registering
        ? { name, password, avatar: state.avatarDraft, bio: $('#auth-bio').value.trim() }
        : { name, password };
      const data = await apiPost(path, payload);
      store.set('cc_last_name', data.user.name);
      state.session = { token: data.token, user: data.user };
      store.set('cc_session', state.session);
      $('#auth-password').value = '';
      $('#auth-confirm').value = '';
      $('#auth-bio').value = '';
      state.avatarDraft = '';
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

  function applyAvatar(node, user) {
    if (!node) return;
    const name = user && user.name ? user.name : '';
    const avatar = user && user.avatar ? user.avatar : '';
    if (user && user.color) node.style.background = user.color;
    if (avatar) {
      node.textContent = '';
      node.style.backgroundImage = 'url("' + avatar + '")';
      node.style.backgroundSize = 'cover';
      node.style.backgroundPosition = 'center';
      node.classList.add('has-img');
    } else {
      node.style.backgroundImage = '';
      node.classList.remove('has-img');
      node.textContent = initialOf(name);
    }
  }

  function setChatUser(user) {
    $('#me-name').textContent = user.name;
    applyAvatar($('#me-avatar'), user);
    updateAdminButton();
  }

  function updateAdminButton() {
    const btn = $('#btn-admin-panel');
    if (!btn) return;
    const me = state.session && state.session.user;
    const isOwner = !!me && String(me.name || '').trim().toLowerCase() === PANEL_OWNER_NAME;
    btn.classList.toggle('hidden', !(isOwner && !state.locked));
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
    state.users = new Map();
    state.roles = [];
    state.userRoles = {};
    state.polls = [];
    state.appUpdate = null;
    state.updating = false;
    state.updateInstalling = false;
    state.updatePercent = 0;
    state.updateError = '';
    state.chatPollIds.clear();
    state.reactions.clear();
    state.msgCache.clear();
    state.reads.clear();
    state.readSent.clear();
    state.favoriteIds = [];
    state.scheduled = [];
    state.replyTarget = null;
    state.editing = null;
    state.ttlMs = 0;
    state.searchReqId = 0;
    state.searchPending = false;
    state.readsFor = null;
    state.deleteTarget = null;
    state.mention = { open: false, items: [], index: 0, start: 0, end: 0, query: '' };
    hideMentionPop();
    renderComposerBanner();
    renderTtlButton();
    state.serverVersion = null;
    state.warnAnnounced = false;
    state.recPending = false;
    updateServerWarn();
    updateAdminButton();
    renderOnline();
    hideNewMsgBtn();
    $('#msg-input').value = '';
    autoResizeInput();
    state.reconnectAttempts = 0;
    state.reconnectDelay = 1000;
    setConnStatus('connecting', 'מתחבר...');
    renderAppUpdate();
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
        checkServerVersionFromHealth();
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

  function updateServerWarn() {
    const warn = $('#server-warn');
    if (!warn) return;
    const outdated = state.serverVersion === '';
    warn.classList.toggle('hidden', !outdated);
    if (outdated && !state.warnAnnounced) {
      state.warnAnnounced = true;
      toast('השרת לא מעודכן - חלק מהאפשרויות החדשות לא יעבדו');
    }
  }

  function requireModernServer() {
    if (state.serverVersion !== '') return true;
    toast('השרת לא מעודכן - צריך לעדכן את השרת כדי להשתמש בזה');
    return false;
  }

  function serverAtLeast(min) {
    if (state.serverVersion === '') return false;
    if (!state.serverVersion) return true;
    const a = String(state.serverVersion).split('.').map((n) => Number(n) || 0);
    const b = min.split('.').map((n) => Number(n) || 0);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const x = a[i] || 0;
      const y = b[i] || 0;
      if (x !== y) return x > y;
    }
    return true;
  }

  function requireUploadServer() {
    if (serverAtLeast('1.2.0')) return true;
    toast('השרת לא מעודכן - צריך לעדכן את השרת כדי לשלוח תמונות וקבצים');
    return false;
  }

  function requireV13Server() {
    if (serverAtLeast('1.3.0')) return true;
    toast('השרת לא מעודכן - צריך לעדכן את השרת כדי להשתמש בתכונה הזאת');
    return false;
  }

  // ===================== עדכון חדש =====================

  const noticedVersions = new Set();

  function showNewVersionNotice(version) {
    const ver = String(version || '').trim();
    if (!ver || noticedVersions.has(ver)) return;
    noticedVersions.add(ver);
    const modal = $('#newver-modal');
    if (!modal || !modal.classList.contains('hidden')) return;
    $('#newver-text').textContent = 'גרסה ' + ver + ' הותקנה עכשיו.\nצריך להתחבר מחדש כדי להמשיך להשתמש באפליקציה.';
    const btn = $('#btn-newver-ok');
    btn.textContent = state.session ? 'התחבר מחדש' : 'הבנתי';
    modal.classList.remove('hidden');
  }

  function checkAppVersionNotice() {
    const prev = store.get('cc_seen_app', null);
    store.set('cc_seen_app', APP_VERSION);
    if (prev === null) {
      if (HAD_PRIOR_USE) showNewVersionNotice(APP_VERSION);
      return;
    }
    if (prev !== APP_VERSION) showNewVersionNotice(APP_VERSION);
  }

  function checkServerVersionNotice(version) {
    if (!version) return;
    const prev = store.get('cc_seen_server', null);
    store.set('cc_seen_server', version);
    if (prev === null) {
      if (HAD_PRIOR_USE) showNewVersionNotice(version);
      return;
    }
    if (prev !== version) showNewVersionNotice(version);
  }

  function dismissNewVersionNotice() {
    $('#newver-modal').classList.add('hidden');
    if (state.session) logout();
  }

  async function checkServerVersionFromHealth() {
    try {
      const res = await fetch(endpoints().http + '/', { signal: AbortSignal.timeout(10000) });
      if (!res.ok) return;
      const info = await res.json();
      if (info && typeof info.version === 'string') checkServerVersionNotice(info.version);
    } catch {}
  }

  function handleServerEvent(data) {
    if (data.type === 'welcome') {
      state.serverVersion = typeof data.serverVersion === 'string' ? data.serverVersion : '';
      updateServerWarn();
      checkServerVersionNotice(state.serverVersion);
      if (data.user && state.session) {
        state.session.user = data.user;
        store.set('cc_session', state.session);
        setChatUser(data.user);
      }
      state.users = new Map((data.users || []).map((u) => [Number(u.id), u]));
      if (data.user) {
        const existing = state.users.get(Number(data.user.id)) || {};
        state.users.set(Number(data.user.id), { ...existing, ...data.user });
      }
      state.roles = data.roles || [];
      state.userRoles = data.userRoles || {};
      state.reactions.clear();
      state.favoriteIds = Array.isArray(data.favoriteIds) ? data.favoriteIds.map(Number) : [];
      state.scheduled = Array.isArray(data.scheduled) ? data.scheduled : [];
      state.readSent.clear();
      state.replyTarget = null;
      state.editing = null;
      hideMentionPop();
      renderComposerBanner();
      renderTtlButton();
      buildSearchUsers();
      state.polls = (data.polls || []).map(normalizePoll);
      state.online = data.online || [];
      renderOnline();
      applyAppUpdate(data.update || null);
      const timeline = [
        ...(data.history || []).map((m) => ({ ts: Number(m.ts) || 0, msg: m })),
        ...state.polls.map((p) => ({ ts: Number(p.createdAt) || 0, poll: p })),
      ].sort((a, b) => a.ts - b.ts);
      for (const item of timeline) {
        if (item.msg) {
          const msg = item.msg;
          if (state.messageIds.has(msg.id)) {
            state.reactions.set(Number(msg.id), Array.isArray(msg.reactions) ? msg.reactions : []);
            state.reads.set(Number(msg.id), Array.isArray(msg.reads) ? msg.reads : []);
            state.msgCache.set(Number(msg.id), msg);
            const row = document.querySelector('.msg[data-id="' + Number(msg.id) + '"] .reactions');
            if (row) fillReactionsRow(row, msg.id);
          } else {
            appendMessage(msg, false);
          }
        } else {
          const node = document.querySelector('#messages .poll-msg[data-poll-id="' + item.poll.id + '"]');
          if (node) updateChatPollNode(node, item.poll);
          else appendPollCard(item.poll, false);
        }
      }
      scrollToBottom(true);
      refreshReadStatusVisibility();
      refreshFavoriteButtons();
      if (favoritesModalOpen()) renderFavoritesList();
      if (scheduleModalOpen()) renderScheduledList();
      scheduleReads();
      setConnStatus('online', 'מחובר');
      if (data.locked) showLock(data.lockMsg || '');
      else hideLock();
      for (const n of data.notices || []) queueNotice(n.text);
      if (!state.locked) $('#msg-input').focus();
    } else if (data.type === 'message') {
      appendMessage(data.message, true);
      const m = data.message;
      if (m && m.userId !== myId() && Array.isArray(m.mentions) && m.mentions.map(Number).includes(Number(myId()))) {
        toast('🔔 ' + m.name + ' תייג אותך');
      }
    } else if (data.type === 'message_edited') {
      onMessageEdited(data);
    } else if (data.type === 'message_hidden') {
      removeMessageNode(data.id);
    } else if (data.type === 'reads_update') {
      onReadsUpdate(data.reads);
    } else if (data.type === 'favorites_update') {
      state.favoriteIds = Array.isArray(data.favoriteIds) ? data.favoriteIds.map(Number) : [];
      refreshFavoriteButtons();
    } else if (data.type === 'scheduled_update') {
      state.scheduled = Array.isArray(data.items) ? data.items : [];
      if (scheduleModalOpen()) renderScheduledList();
    } else if (data.type === 'search_results') {
      renderSearchResults(Array.isArray(data.items) ? data.items : [], data.reqId);
    } else if (data.type === 'presence') {
      state.online = data.online || [];
      renderOnline();
      if (state.profile.userId) renderProfileStatus();
      if (adminState.open) refreshAdminData();
    } else if (data.type === 'locked') {
      showLock(data.message || '');
    } else if (data.type === 'unlocked') {
      hideLock();
      toast('החשבון שלך שוחרר מהנעילה');
    } else if (data.type === 'notice') {
      queueNotice(data.text);
    } else if (data.type === 'update') {
      showUpdateModal(data.text);
    } else if (data.type === 'update_announced') {
      applyAppUpdate(data.update || null, true);
    } else if (data.type === 'update_cleared') {
      applyAppUpdate(null);
    } else if (data.type === 'admin_open') {
      openAdminPanel();
    } else if (data.type === 'admin_denied') {
      toast('רק מנהלים יכולים לפתוח את פאנל המנהלים');
    } else if (data.type === 'admin_result') {
      const cb = adminState.pending.get(data.reqId);
      if (cb) {
        adminState.pending.delete(data.reqId);
        cb(data);
      }
    } else if (data.type === 'user_renamed') {
      onUserRenamed(data.userId, data.name);
    } else if (data.type === 'user_updated') {
      onUserUpdated(data.user);
    } else if (data.type === 'user_deleted') {
      onUserDeleted(data.userId);
    } else if (data.type === 'roles') {
      state.roles = data.roles || [];
      state.userRoles = data.userRoles || {};
      refreshRoleChips();
      renderAssignList();
    } else if (data.type === 'message_deleted') {
      removeMessageNode(data.id);
    } else if (data.type === 'messages_deleted') {
      for (const id of data.ids || []) removeMessageNode(id);
    } else if (data.type === 'messages_cleared') {
      clearAllMessages();
    } else if (data.type === 'reaction_update') {
      onReactionUpdate(data.messageId, data.reactions);
    } else if (data.type === 'polls_update') {
      updatePolls(data.polls, true);
    } else if (data.type === 'profile_data') {
      onProfileData(data.profile);
    } else if (data.type === 'profile_saved') {
      const cb = state.pendingProfile.get(data.reqId);
      if (cb) {
        state.pendingProfile.delete(data.reqId);
        cb(data);
      }
    } else if (data.type === 'action_error') {
      toast(data.message || 'משהו לא הצליח');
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
    const enabled = state.connOnline && !state.locked && !updateLockActive();
    $('#btn-send').disabled = !enabled;
    $('#msg-input').disabled = !enabled;
    $('#btn-mic').disabled = !enabled;
    $('#btn-more').disabled = !enabled;
    const ttlBtn = $('#btn-ttl');
    if (ttlBtn) ttlBtn.disabled = !enabled;
    if (!enabled) hideMentionPop();
    if (!enabled && state.rec) stopRecording(true);
  }

  // ===================== נעילה =====================

  function showLock(message) {
    state.locked = true;
    $('#lock-msg').textContent = message || 'החשבון שלך ננעל על ידי המנהל.';
    $('#lock-screen').classList.remove('hidden');
    closeAdminPanel();
    updateComposer();
    updateAdminButton();
  }

  function hideLock() {
    state.locked = false;
    $('#lock-screen').classList.add('hidden');
    updateComposer();
    updateAdminButton();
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

  function rolesOf(userId) {
    const ids = state.userRoles[String(userId)] || [];
    return ids.map((id) => state.roles.find((r) => r.id === id)).filter(Boolean);
  }

  function roleChip(role, big) {
    const chip = el('span', 'role-chip' + (big ? ' role-chip-lg' : ''));
    chip.style.setProperty('--rc', role.color);
    chip.appendChild(el('span', 'role-ico', role.icon));
    chip.appendChild(el('span', 'role-name', role.name));
    return chip;
  }

  function appendRoleChips(container, userId) {
    const roles = rolesOf(userId);
    for (const role of roles.slice(0, 3)) container.appendChild(roleChip(role));
    if (roles.length > 3) container.appendChild(el('span', 'role-more', '+' + (roles.length - 3)));
  }

  function refreshRoleChips() {
    document.querySelectorAll('#messages .msg').forEach((node) => {
      const meta = node.querySelector('.msg-meta');
      if (!meta) return;
      meta.querySelectorAll('.role-chip, .role-more').forEach((n) => n.remove());
      appendRoleChips(meta, Number(node.dataset.userId));
    });
    renderOnline();
    if (adminState.open) {
      renderAdminUsers();
      renderAdminRoles();
    }
    if (state.profile.userId) renderProfile();
    renderAssignList();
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
      const item = el('div', 'online-item clickable');
      item.title = 'לחצו לצפייה בפרופיל';
      const info = state.users.get(Number(user.id)) || user;
      const av = el('div', 'avatar');
      applyAvatar(av, { name: user.name, color: user.color, avatar: info.avatar });
      item.append(av, el('span', 'name', user.name));
      if (me && user.id === me.id) item.appendChild(el('span', 'you-tag', '(אתה)'));
      item.addEventListener('click', () => openProfile(user.id));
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

  function voiceUrl(audio) {
    return endpoints().http + '/voice/' + encodeURIComponent(audio);
  }

  function fileUrl(file) {
    return endpoints().http + '/file/' + encodeURIComponent(file);
  }

  function fmtBytes(n) {
    const b = Number(n) || 0;
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
    return (b / 1024 / 1024).toFixed(2) + ' MB';
  }

  function fmtDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function buildReactionsRow(messageId) {
    const row = el('div', 'reactions');
    row.dataset.for = String(messageId);
    fillReactionsRow(row, messageId);
    return row;
  }

  function fillReactionsRow(row, messageId) {
    row.innerHTML = '';
    const list = state.reactions.get(Number(messageId)) || [];
    const meId = myId();
    row.classList.toggle('empty', list.length === 0);
    for (const r of list) {
      const pill = el('button', 'reaction-pill' + (r.users.includes(meId) ? ' mine' : ''));
      pill.type = 'button';
      pill.title = r.users.length + ' תגובות';
      pill.append(el('span', 'reaction-emoji', r.emoji), el('span', 'reaction-count', String(r.users.length)));
      pill.addEventListener('click', (ev) => {
        ev.stopPropagation();
        sendReact(messageId, r.emoji);
      });
      row.appendChild(pill);
    }
    const add = el('button', 'reaction-add');
    add.type = 'button';
    add.title = 'הוסף תגובה';
    add.textContent = '😊+';
    add.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openEmojiPicker(add, Number(messageId));
    });
    row.appendChild(add);
  }

  function sendReact(messageId, emoji) {
    if (!canSend()) return toast('אין חיבור לשרת כרגע');
    if (!requireModernServer()) return;
    state.ws.send(JSON.stringify({ type: 'react', messageId: Number(messageId), emoji }));
  }

  function hideEmojiPicker() {
    const picker = $('#emoji-picker');
    if (picker) picker.classList.add('hidden');
  }

  function openEmojiPicker(anchor, messageId) {
    const picker = $('#emoji-picker');
    if (!picker.classList.contains('hidden') && picker.dataset.for === String(messageId)) {
      picker.classList.add('hidden');
      return;
    }
    picker.innerHTML = '';
    picker.dataset.for = String(messageId);
    for (const emoji of REACTION_EMOJIS) {
      const b = el('button', 'emoji-opt', emoji);
      b.type = 'button';
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        picker.classList.add('hidden');
        sendReact(messageId, emoji);
      });
      picker.appendChild(b);
    }
    picker.classList.remove('hidden');
    const r = anchor.getBoundingClientRect();
    const pw = picker.offsetWidth;
    const ph = picker.offsetHeight;
    const top = r.top - ph - 8 < 8 ? r.bottom + 8 : r.top - ph - 8;
    const left = Math.min(window.innerWidth - pw - 10, Math.max(10, r.left - pw / 2 + r.width / 2));
    picker.style.top = top + 'px';
    picker.style.left = left + 'px';
  }

  function onReactionUpdate(messageId, reactions) {
    const id = Number(messageId);
    state.reactions.set(id, Array.isArray(reactions) ? reactions : []);
    const row = document.querySelector('.msg[data-id="' + id + '"] .reactions');
    if (row) fillReactionsRow(row, id);
  }

  function buildVoiceBubble(msg) {
    const bubble = el('div', 'bubble voice-bubble');
    const audio = el('audio', 'voice-audio');
    audio.controls = true;
    audio.preload = 'none';
    audio.src = voiceUrl(msg.audio);
    bubble.appendChild(audio);
    bubble.appendChild(el('span', 'bubble-time', fmtTime(msg.ts)));
    return bubble;
  }

  function openImageLightbox(src, alt) {
    const modal = $('#img-modal');
    const img = $('#img-modal-img');
    img.src = src;
    img.alt = alt || '';
    modal.classList.remove('hidden');
  }

  function closeImageLightbox() {
    const modal = $('#img-modal');
    if (!modal || modal.classList.contains('hidden')) return;
    modal.classList.add('hidden');
    $('#img-modal-img').src = '';
  }

  function buildImageBubble(msg) {
    const bubble = el('div', 'bubble image-bubble');
    const src = fileUrl(msg.file);
    const img = el('img', 'chat-image');
    img.src = src;
    img.alt = msg.fileName || 'תמונה';
    img.loading = 'lazy';
    img.addEventListener('click', () => openImageLightbox(src, img.alt));
    img.addEventListener('load', () => {
      if (isNearBottom()) scrollToBottom(true);
    });
    bubble.append(img, el('span', 'bubble-time', fmtTime(msg.ts)));
    return bubble;
  }

  async function downloadChatFile(msg) {
    try {
      const res = await fetch(fileUrl(msg.file));
      if (!res.ok) throw new Error('bad');
      const blob = await res.blob();
      const obj = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = obj;
      a.download = String(msg.fileName || 'file').replace(/[\\/:*?"<>|]/g, '_');
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(obj), 15000);
    } catch {
      toast('לא הצלחתי להוריד את הקובץ');
    }
  }

  function buildFileBubble(msg) {
    const bubble = el('button', 'bubble file-bubble');
    bubble.type = 'button';
    bubble.title = 'לחצו להורדת הקובץ';
    const info = el('span', 'file-info');
    info.append(el('span', 'file-name', msg.fileName || 'קובץ'), el('span', 'file-sub', fmtBytes(msg.fileSize) + ' · ' + fmtTime(msg.ts)));
    bubble.append(el('span', 'file-ico', '📎'), info, el('span', 'file-dl', '⬇'));
    bubble.addEventListener('click', () => downloadChatFile(msg));
    return bubble;
  }

  // ===================== תצוגת הודעה (גרסה 1.3) =====================

  function snippetOf(msg, max) {
    if (!msg) return '';
    let s = '';
    if (msg.kind === 'voice') s = '🎙️ הודעה קולית';
    else if (msg.kind === 'image') s = '🖼️ תמונה';
    else if (msg.kind === 'file') s = '📎 ' + (msg.fileName || 'קובץ');
    else if (msg.kind === 'sticker') s = msg.text || 'מדבקה';
    else s = msg.text || '';
    return s.replace(/\s+/g, ' ').trim().slice(0, max || 80);
  }

  function ttlShortLabel(ms) {
    const o = TTL_OPTIONS.filter((x) => x.ms > 0).find((x) => x.ms === Number(ms));
    if (o) return o.short;
    const sec = Math.max(1, Math.round(Number(ms) / 1000));
    return sec >= 60 ? Math.round(sec / 60) + ' דק׳' : sec + ' שנ׳';
  }

  function fmtDateTime(ts) {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return '';
    const d = new Date(n);
    const opts = { day: 'numeric', month: 'short' };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString('he-IL', opts) + ' ' + fmtTime(n);
  }

  function isFavorite(id) {
    return state.favoriteIds.includes(Number(id));
  }

  function isAdminMe() {
    const me = state.session && state.session.user;
    return !!(me && me.isAdmin);
  }

  function buildMentionFragment(text, mentionIds) {
    const frag = document.createDocumentFragment();
    const raw = String(text || '');
    const names = [];
    for (const id of mentionIds || []) {
      const u = state.users.get(Number(id));
      if (u && u.name) names.push(u.name);
    }
    if (!names.length) {
      frag.appendChild(document.createTextNode(raw));
      return frag;
    }
    names.sort((a, b) => b.length - a.length);
    const lower = raw.toLowerCase();
    const marks = [];
    const used = [];
    const beforeRe = /[\s([{,;:!?"'\-]/;
    const afterRe = /[\s)\]},.!?;:'"\-]/;
    for (const name of names) {
      const needle = '@' + name.toLowerCase();
      let from = 0;
      while (true) {
        const idx = lower.indexOf(needle, from);
        if (idx < 0) break;
        const end = idx + needle.length;
        const beforeOk = idx === 0 || beforeRe.test(raw[idx - 1]);
        const afterOk = end >= raw.length || afterRe.test(raw[end]);
        if (beforeOk && afterOk && !used.some(([a, b]) => idx < b && end > a)) {
          used.push([idx, end]);
          marks.push({ start: idx, end });
          break;
        }
        from = idx + 1;
      }
    }
    if (!marks.length) {
      frag.appendChild(document.createTextNode(raw));
      return frag;
    }
    marks.sort((a, b) => a.start - b.start);
    let pos = 0;
    for (const m of marks) {
      if (m.start > pos) frag.appendChild(document.createTextNode(raw.slice(pos, m.start)));
      frag.appendChild(el('span', 'mention', raw.slice(m.start, m.end)));
      pos = m.end;
    }
    if (pos < raw.length) frag.appendChild(document.createTextNode(raw.slice(pos)));
    return frag;
  }

  function jumpToMessage(id) {
    const num = Number(id);
    if (!Number.isInteger(num)) return false;
    const node = document.querySelector('#messages .msg[data-id="' + num + '"]');
    if (!node) {
      toast('ההודעה המקורית כבר לא זמינה');
      return false;
    }
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    node.classList.remove('flash');
    void node.offsetWidth;
    node.classList.add('flash');
    setTimeout(() => node.classList.remove('flash'), 1500);
    return true;
  }

  function buildReplyQuote(msg) {
    if (!msg.replyTo) return null;
    const q = el('div', 'reply-quote');
    q.title = 'לחצו כדי להגיע להודעה המקורית';
    q.append(el('div', 'reply-quote-name', msg.replyName || 'הודעה'), el('div', 'reply-quote-text', msg.replySnippet || ''));
    q.addEventListener('click', (ev) => {
      ev.stopPropagation();
      jumpToMessage(msg.replyTo);
    });
    return q;
  }

  function readsOf(id) {
    const list = state.reads.get(Number(id));
    if (Array.isArray(list)) return list;
    const cached = state.msgCache.get(Number(id));
    return cached && Array.isArray(cached.reads) ? cached.reads : [];
  }

  function readersText(list) {
    return list.length ? 'נקרא על ידי ' + list.length : 'נשלח';
  }

  function updateReadStatusEl(id) {
    const num = Number(id);
    const btn = document.querySelector('#messages .msg[data-id="' + num + '"] .read-status');
    if (!btn) return;
    const list = readsOf(num);
    btn.classList.toggle('seen', list.length > 0);
    const check = btn.querySelector('.rs-check');
    if (check) check.textContent = list.length ? '✓✓' : '✓';
    const txt = btn.querySelector('.rs-text');
    if (txt) txt.textContent = readersText(list);
  }

  function buildReadStatus(msg) {
    const list = readsOf(msg.id);
    const btn = el('button', 'read-status' + (list.length ? ' seen' : ''));
    btn.type = 'button';
    btn.title = 'לחצו לצפייה במי קרא את ההודעה';
    btn.append(el('span', 'rs-check', list.length ? '✓✓' : '✓'), el('span', 'rs-text', readersText(list)));
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openReadsModal(msg.id);
    });
    return btn;
  }

  function refreshReadStatusVisibility() {
    const nodes = [...document.querySelectorAll('#messages .msg.mine')];
    for (const node of nodes) {
      const next = node.nextElementSibling;
      const hide = !!(next && next.classList.contains('msg') && next.classList.contains('mine'));
      const rs = node.querySelector('.read-status');
      if (rs) rs.classList.toggle('hidden', hide);
    }
  }

  function buildTtlChip(msg) {
    const total = Math.max(0, Number(msg.expiresAt) - Number(msg.ts));
    const chip = el('span', 'ttl-chip', '⏱ ' + ttlShortLabel(total));
    chip.title = 'ההודעה תימחק אוטומטית';
    return chip;
  }

  function msgActBtn(cls, text, title, onClick) {
    const b = el('button', 'msg-act ' + cls, text);
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-label', title);
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onClick();
    });
    return b;
  }

  function buildMsgActions(msg, mine) {
    const acts = el('div', 'msg-actions');
    acts.appendChild(msgActBtn('act-reply', '↩', 'השב להודעה', () => setReplyTarget(msg)));
    if (mine && (msg.kind === 'text' || !msg.kind)) {
      acts.appendChild(msgActBtn('act-edit', '✏️', 'ערוך הודעה', () => startEditMessage(msg)));
    }
    const favOn = isFavorite(msg.id);
    acts.appendChild(msgActBtn('act-fav' + (favOn ? ' on' : ''), favOn ? '⭐' : '☆', favOn ? 'הסר ממועדפים' : 'שמור במועדפים', () => toggleFavorite(msg.id)));
    acts.appendChild(msgActBtn('act-del', '🗑️', 'מחק הודעה', () => openDeleteMsgModal(msg, mine)));
    return acts;
  }

  function buildBubble(msg) {
    if (msg.kind === 'voice' && msg.audio) return buildVoiceBubble(msg);
    if (msg.kind === 'image' && msg.file) return buildImageBubble(msg);
    if (msg.kind === 'file' && msg.file) return buildFileBubble(msg);
    if (msg.kind === 'sticker' && msg.text) {
      const bubble = el('div', 'bubble sticker-bubble');
      bubble.appendChild(el('span', 'sticker-emoji', msg.text));
      if (msg.expiresAt > 0) bubble.appendChild(buildTtlChip(msg));
      bubble.appendChild(el('span', 'bubble-time', fmtTime(msg.ts)));
      return bubble;
    }
    const bubble = el('div', 'bubble');
    const textEl = el('span', 'bubble-text');
    textEl.appendChild(buildMentionFragment(msg.text, msg.mentions));
    bubble.appendChild(textEl);
    if (msg.editedAt) bubble.appendChild(el('span', 'edited-tag', '(נערך)'));
    if (msg.expiresAt > 0) bubble.appendChild(buildTtlChip(msg));
    bubble.appendChild(el('span', 'bubble-time', fmtTime(msg.ts)));
    return bubble;
  }

  function buildMessageNode(msg, mine, grouped) {
    const wrap = el('div', 'msg ' + (mine ? 'mine' : 'other') + (grouped ? ' cont' : ''));
    wrap.dataset.id = String(msg.id);
    wrap.dataset.userId = String(msg.userId);
    const info = state.users.get(Number(msg.userId)) || {};

    if (!mine && !grouped) {
      const av = el('div', 'avatar');
      av.dataset.userId = String(msg.userId);
      av.title = 'לחצו לצפייה בפרופיל';
      applyAvatar(av, { name: msg.name, color: msg.color, avatar: info.avatar });
      av.addEventListener('click', () => openProfile(msg.userId));
      wrap.appendChild(av);
    }

    const body = el('div', 'msg-body');
    if (!mine && !grouped) {
      const meta = el('div', 'msg-meta');
      const nameEl = el('span', 'msg-name', msg.name);
      nameEl.style.color = msg.color;
      meta.appendChild(nameEl);
      appendRoleChips(meta, msg.userId);
      body.appendChild(meta);
    }

    const row = el('div', 'msg-row');
    const col = el('div', 'msg-bubble-col');
    const quote = buildReplyQuote(msg);
    if (quote) col.appendChild(quote);
    col.appendChild(buildBubble(msg));
    row.append(col, buildMsgActions(msg, mine));
    body.appendChild(row);
    body.appendChild(buildReactionsRow(msg.id));
    if (mine) body.appendChild(buildReadStatus(msg));
    wrap.appendChild(body);
    return wrap;
  }

  function refreshMessageNode(id) {
    const num = Number(id);
    const msg = state.msgCache.get(num);
    const node = document.querySelector('#messages .msg[data-id="' + num + '"]');
    if (!msg || !node) return;
    const grouped = node.classList.contains('cont');
    const fresh = buildMessageNode(msg, msg.userId === myId(), grouped);
    node.replaceWith(fresh);
    refreshReadStatusVisibility();
  }

  function refreshFavoriteButtons() {
    document.querySelectorAll('#messages .msg').forEach((node) => {
      const id = Number(node.dataset.id);
      const btn = node.querySelector('.act-fav');
      if (!btn) return;
      const on = isFavorite(id);
      btn.classList.toggle('on', on);
      btn.textContent = on ? '⭐' : '☆';
      btn.title = on ? 'הסר ממועדפים' : 'שמור במועדפים';
    });
    if (favoritesModalOpen()) renderFavoritesList();
  }

  function onMessageEdited(data) {
    const id = Number(data.id);
    const msg = state.msgCache.get(id);
    if (!msg) return;
    const myNum = Number(myId());
    const wasMentioned = (msg.mentions || []).map(Number).includes(myNum);
    const newMentions = Array.isArray(data.mentions) ? data.mentions.map(Number) : [];
    msg.text = data.text;
    msg.editedAt = data.editedAt;
    msg.mentions = newMentions;
    refreshMessageNode(id);
    if (state.replyTarget && state.replyTarget.id === id) {
      state.replyTarget.snippet = snippetOf(msg);
      renderComposerBanner();
    }
    if (!wasMentioned && newMentions.includes(myNum) && Number(msg.userId) !== myNum) {
      toast('🔔 ' + msg.name + ' תייג אותך');
    }
  }

  function onReadsUpdate(reads) {
    const map = reads && typeof reads === 'object' ? reads : {};
    for (const key of Object.keys(map)) {
      const id = Number(key);
      const list = Array.isArray(map[key]) ? map[key] : [];
      state.reads.set(id, list);
      const cached = state.msgCache.get(id);
      if (cached) cached.reads = list;
      updateReadStatusEl(id);
    }
    if (state.readsFor && map[state.readsFor]) renderReadsList();
  }

  // ===================== סימון נקרא =====================

  let readTimer = null;

  function scheduleReads() {
    if (readTimer) clearTimeout(readTimer);
    readTimer = setTimeout(flushReads, 350);
  }

  function flushReads() {
    readTimer = null;
    if (!state.session || state.locked || !canSend()) return;
    if (!serverAtLeast('1.3.0')) return;
    if (document.hidden) return;
    const box = $('#messages');
    if (!box) return;
    const br = box.getBoundingClientRect();
    if (br.height <= 0) return;
    const ids = [];
    for (const node of box.querySelectorAll('.msg.other')) {
      const id = Number(node.dataset.id);
      if (!Number.isInteger(id) || state.readSent.has(id)) continue;
      const r = node.getBoundingClientRect();
      if (r.bottom > br.top && r.top < br.bottom) ids.push(id);
      if (ids.length >= 200) break;
    }
    if (!ids.length) return;
    for (const id of ids) state.readSent.add(id);
    state.ws.send(JSON.stringify({ type: 'mark_read', ids }));
  }

  function appendMessage(msg, live) {
    if (!msg || state.messageIds.has(msg.id)) return;
    if (!state.session || !state.session.user) return;
    const id = Number(msg.id);
    state.messageIds.add(id);
    state.reactions.set(id, Array.isArray(msg.reactions) ? msg.reactions : []);
    state.reads.set(id, Array.isArray(msg.reads) ? msg.reads : []);
    state.msgCache.set(id, msg);

    const box = $('#messages');
    const empty = $('#empty-state');
    if (empty) empty.remove();

    const wasNearBottom = isNearBottom();
    const mine = msg.userId === myId();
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
    refreshReadStatusVisibility();

    if (live) {
      if (wasNearBottom) {
        scrollToBottom(false);
      } else if (!mine) {
        showNewMsgBtn();
      }
      if (!mine) scheduleReads();
    }
  }

  function removeMessageNode(id) {
    const num = Number(id);
    state.messageIds.delete(num);
    state.reactions.delete(num);
    state.reads.delete(num);
    state.msgCache.delete(num);
    if (state.favoriteIds.includes(num)) state.favoriteIds = state.favoriteIds.filter((x) => x !== num);
    if (state.editing && state.editing.id === num) cancelEditMessage();
    if (state.replyTarget && state.replyTarget.id === num) clearReplyTarget();
    if (state.readsFor === num) closeReadsModal();
    const box = $('#messages');
    const node = box.querySelector('.msg[data-id="' + num + '"]');
    const all = box.querySelectorAll('.msg');
    const wasLast = !!node && node === all[all.length - 1];
    if (node) node.remove();
    if (wasLast) state.lastRender = { userId: null, ts: 0, dayKey: state.lastRender.dayKey };
    if (!box.querySelector('.msg') && !box.querySelector('.poll-msg')) {
      box.querySelectorAll('.day-sep').forEach((n) => n.remove());
      state.lastRender = { userId: null, ts: 0, dayKey: null };
      showEmptyState();
    } else {
      refreshReadStatusVisibility();
    }
    refreshFavoriteButtons();
  }

  function clearAllMessages() {
    document.querySelectorAll('#messages .msg, #messages .day-sep').forEach((n) => n.remove());
    state.messageIds.clear();
    state.reactions.clear();
    state.msgCache.clear();
    state.reads.clear();
    state.readSent.clear();
    state.favoriteIds = [];
    state.lastRender = { userId: null, ts: 0, dayKey: null };
    hideNewMsgBtn();
    cancelEditMessage();
    clearReplyTarget();
    if (favoritesModalOpen()) renderFavoritesList();
    if (state.readsFor) renderReadsList();
    if (!document.querySelector('#messages .poll-msg')) showEmptyState();
  }

  function refreshUserAvatarAndName(userId) {
    const id = Number(userId);
    const u = state.users.get(id);
    if (!u) return;
    document.querySelectorAll('.msg[data-user-id="' + id + '"]').forEach((node) => {
      const av = node.querySelector('.avatar');
      if (av) applyAvatar(av, u);
      const nameEl = node.querySelector('.msg-name');
      if (nameEl) {
        nameEl.textContent = u.name;
        nameEl.style.color = u.color;
      }
    });
  }

  function onUserRenamed(userId, name) {
    const id = Number(userId);
    if (!name || !Number.isInteger(id)) return;
    const existing = state.users.get(id);
    state.users.set(id, { ...(existing || {}), id, name });
    refreshUserAvatarAndName(id);
    state.online = state.online.map((o) => (o.id === id ? { ...o, name } : o));
    if (state.session && state.session.user && state.session.user.id === id) {
      state.session.user.name = name;
      store.set('cc_session', state.session);
      setChatUser(state.session.user);
    }
    renderOnline();
    if (adminState.open) refreshAdminData();
    if (state.profile.userId === id) renderProfile();
  }

  function onUserUpdated(user) {
    if (!user || !Number.isInteger(Number(user.id))) return;
    const id = Number(user.id);
    const merged = { ...(state.users.get(id) || {}), ...user, id };
    state.users.set(id, merged);
    const me = state.session && state.session.user;
    if (me && me.id === id) {
      const wasAdmin = !!me.isAdmin;
      Object.assign(state.session.user, {
        name: merged.name,
        color: merged.color,
        avatar: merged.avatar,
        bio: merged.bio,
        isAdmin: merged.isAdmin,
      });
      store.set('cc_session', state.session);
      setChatUser(state.session.user);
      if (wasAdmin && !merged.isAdmin && adminState.open) {
        closeAdminPanel();
        toast('ההרשאה שלך כמנהל בוטלה');
      }
    }
    refreshUserAvatarAndName(id);
    renderOnline();
    if (adminState.open) renderAdminUsers();
    if (state.profile.userId === id) renderProfile();
  }

  function onUserDeleted(userId) {
    const id = Number(userId);
    state.users.delete(id);
    delete state.userRoles[String(id)];
    for (const [mid, list] of [...state.reads]) {
      const next = (list || []).filter((r) => Number(r.userId) !== id);
      if (next.length !== (list || []).length) {
        state.reads.set(mid, next);
        const cached = state.msgCache.get(mid);
        if (cached) cached.reads = next;
        updateReadStatusEl(mid);
      }
    }
    if (state.readsFor) renderReadsList();
    if (state.profile.userId === id) closeProfile();
    if (adminState.open) {
      renderAdminUsers();
      renderAdminRoles();
    }
    renderOnline();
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
    if (state.editing) {
      state.ws.send(JSON.stringify({ type: 'edit', messageId: Number(state.editing.id), text }));
      cancelEditMessage();
      input.focus();
      return;
    }
    const payload = { type: 'send', text };
    if (state.replyTarget) payload.replyTo = Number(state.replyTarget.id);
    if (state.ttlMs) payload.ttl = Number(state.ttlMs);
    state.ws.send(JSON.stringify(payload));
    input.value = '';
    autoResizeInput();
    hideMentionPop();
    clearReplyTarget();
    hideNewMsgBtn();
    scrollToBottom(false);
    input.focus();
  }

  // ===================== מצבי כתיבה: מענה, עריכה, הודעה נעלמת (גרסה 1.3) =====================

  function renderComposerBanner() {
    const banner = $('#composer-banner');
    if (!banner) return;
    const editing = state.editing;
    const reply = state.replyTarget;
    if (!editing && !reply) {
      banner.classList.add('hidden');
      return;
    }
    banner.classList.remove('hidden');
    banner.classList.toggle('editing', !!editing);
    if (editing) {
      const msg = state.msgCache.get(Number(editing.id));
      $('#banner-icon').textContent = '✏️';
      $('#banner-title').textContent = 'עריכת הודעה';
      $('#banner-text').textContent = msg ? snippetOf(msg) : '';
    } else {
      $('#banner-icon').textContent = '↩';
      $('#banner-title').textContent = 'מגיב ל-' + reply.name;
      $('#banner-text').textContent = reply.snippet;
    }
  }

  function setReplyTarget(msg) {
    if (!msg) return;
    if (state.editing) cancelEditMessage();
    state.replyTarget = { id: Number(msg.id), name: msg.name, snippet: snippetOf(msg) };
    hideMentionPop();
    renderComposerBanner();
    const input = $('#msg-input');
    if (!state.locked) input.focus();
  }

  function clearReplyTarget() {
    if (!state.replyTarget) return;
    state.replyTarget = null;
    renderComposerBanner();
  }

  function startEditMessage(msg) {
    if (!msg || Number(msg.userId) !== Number(myId())) return;
    if ((msg.kind || 'text') !== 'text') return toast('אפשר לערוך רק הודעת טקסט');
    if (!state.msgCache.has(Number(msg.id))) return;
    clearReplyTarget();
    state.editing = { id: Number(msg.id) };
    const input = $('#msg-input');
    input.value = msg.text || '';
    autoResizeInput();
    renderComposerBanner();
    input.focus();
    try {
      input.setSelectionRange(input.value.length, input.value.length);
    } catch {}
  }

  function cancelEditMessage() {
    if (!state.editing) return;
    state.editing = null;
    const input = $('#msg-input');
    if (input) input.value = '';
    autoResizeInput();
    hideMentionPop();
    renderComposerBanner();
  }

  function onBannerCancel() {
    if (state.editing) {
      cancelEditMessage();
      if (!state.locked) $('#msg-input').focus();
    } else if (state.replyTarget) {
      clearReplyTarget();
    }
  }

  // ---- הודעה נעלמת ----

  function closeTtlMenu() {
    const m = $('#ttl-menu');
    if (m) m.classList.add('hidden');
  }

  function toggleTtlMenu() {
    const m = $('#ttl-menu');
    if (!m) return;
    buildTtlMenu();
    m.classList.toggle('hidden');
  }

  function buildTtlMenu() {
    const m = $('#ttl-menu');
    if (!m) return;
    m.innerHTML = '';
    for (const o of TTL_OPTIONS) {
      const active = state.ttlMs === o.ms;
      const b = el('button', 'more-item ttl-item' + (active ? ' active' : ''));
      b.type = 'button';
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('aria-checked', active ? 'true' : 'false');
      b.append(el('span', 'more-ico', o.ico), el('span', 'ttl-item-label', o.label), el('span', 'ttl-check', active ? '✓' : ''));
      b.addEventListener('click', () => {
        state.ttlMs = o.ms;
        closeTtlMenu();
        renderTtlButton();
        if (o.ms) toast('הודעות חדשות ייעלמו אחרי ' + o.short);
        else toast('מחיקה אוטומטית כובתה');
      });
      m.appendChild(b);
    }
  }

  function renderTtlButton() {
    const btn = $('#btn-ttl');
    if (!btn) return;
    const active = state.ttlMs > 0;
    btn.classList.toggle('active', active);
    const o = TTL_OPTIONS.find((x) => x.ms === state.ttlMs);
    const txt = $('#ttl-text');
    if (txt) txt.textContent = active && o ? o.short : '⏱';
    btn.title = active ? 'הודעות נעלמות פעיל: ' + (o ? o.label : '') : 'הודעה נעלמת (מחיקה אוטומטית אחרי זמן)';
  }

  // ---- השלמה אוטומטית של תיוגים ----

  function hideMentionPop() {
    if (state.mention && state.mention.open) {
      state.mention.open = false;
      state.mention.items = [];
      state.mention.index = 0;
    }
    const pop = $('#mention-pop');
    if (pop) pop.classList.add('hidden');
  }

  function updateMentionPop() {
    const pop = $('#mention-pop');
    const input = $('#msg-input');
    if (!pop || !input) return;
    if (state.editing || state.locked || !canSend()) return hideMentionPop();
    if (!serverAtLeast('1.3.0')) return hideMentionPop();
    const pos = typeof input.selectionStart === 'number' ? input.selectionStart : input.value.length;
    const before = input.value.slice(0, pos);
    const m = /(^|\s)@([^\s@]{0,20})$/.exec(before);
    if (!m) return hideMentionPop();
    const query = m[2].toLowerCase();
    const meId = Number(myId());
    const items = [...state.users.values()]
      .filter((u) => Number(u.id) !== meId && (!query || String(u.name).toLowerCase().includes(query)))
      .sort((a, b) => {
        const as = String(a.name).toLowerCase().startsWith(query) ? 0 : 1;
        const bs = String(b.name).toLowerCase().startsWith(query) ? 0 : 1;
        return as - bs || String(a.name).localeCompare(String(b.name), 'he');
      })
      .slice(0, 8);
    if (!items.length) return hideMentionPop();
    const prev = state.mention;
    const sameQuery = prev.open && prev.query === query;
    const index = sameQuery ? Math.min(prev.index, items.length - 1) : 0;
    state.mention = { open: true, items, index, start: pos - m[2].length - 1, end: pos, query };
    renderMentionPop();
  }

  function renderMentionPop() {
    const pop = $('#mention-pop');
    if (!pop) return;
    pop.innerHTML = '';
    const st = state.mention;
    st.items.forEach((u, i) => {
      const item = el('button', 'mention-item' + (i === st.index ? ' active' : ''));
      item.type = 'button';
      const av = el('span', 'avatar');
      applyAvatar(av, u);
      item.append(av, el('span', 'mention-item-name', '@' + u.name));
      item.addEventListener('mousedown', (ev) => ev.preventDefault());
      item.addEventListener('click', (ev) => {
        ev.stopPropagation();
        insertMention(u);
      });
      pop.appendChild(item);
    });
    pop.classList.remove('hidden');
  }

  function insertMention(user) {
    const input = $('#msg-input');
    const st = state.mention;
    if (!input || !user || !st.open) return;
    const value = input.value;
    const start = Math.max(0, Math.min(st.start, value.length));
    const end = Math.max(start, Math.min(st.end, value.length));
    const insert = '@' + user.name + ' ';
    input.value = value.slice(0, start) + insert + value.slice(end);
    const caret = start + insert.length;
    hideMentionPop();
    autoResizeInput();
    input.focus();
    try {
      input.setSelectionRange(caret, caret);
    } catch {}
  }

  // ===================== מודלים: מחיקה, מועדפים, סטטוס קריאה, חיפוש, תזמון, מדבקות =====================

  function openDeleteMsgModal(msg, mine) {
    if (!requireV13Server()) return;
    const canAll = !!mine || isAdminMe();
    state.deleteTarget = { id: Number(msg.id), canAll };
    $('#del-msg-hint').textContent = '"' + snippetOf(msg) + '"';
    $('#btn-del-all').classList.toggle('hidden', !canAll);
    $('#btn-del-me').textContent = canAll ? 'מחק רק לי' : 'מחק אצלי';
    $('#del-msg-modal').classList.remove('hidden');
  }

  function closeDeleteMsgModal() {
    const m = $('#del-msg-modal');
    if (m) m.classList.add('hidden');
    state.deleteTarget = null;
  }

  function confirmDeleteMsg(scope) {
    const t = state.deleteTarget;
    if (!t) return closeDeleteMsgModal();
    if (scope === 'all' && !t.canAll) return closeDeleteMsgModal();
    if (!canSend()) {
      toast('אין חיבור לשרת כרגע');
      return closeDeleteMsgModal();
    }
    if (scope === 'all') state.ws.send(JSON.stringify({ type: 'delete_message', messageId: t.id }));
    else state.ws.send(JSON.stringify({ type: 'hide_message', messageId: t.id }));
    closeDeleteMsgModal();
    toast(scope === 'all' ? 'ההודעה נמחקה לכולם' : 'ההודעה נמחקה רק אצלך');
  }

  function toggleFavorite(messageId) {
    if (!requireV13Server()) return;
    if (!canSend()) return toast('אין חיבור לשרת כרגע');
    const id = Number(messageId);
    const next = !isFavorite(id);
    if (next) state.favoriteIds = [id, ...state.favoriteIds.filter((x) => x !== id)];
    else state.favoriteIds = state.favoriteIds.filter((x) => x !== id);
    refreshFavoriteButtons();
    state.ws.send(JSON.stringify({ type: 'favorite_set', messageId: id, favorited: next }));
    toast(next ? 'ההודעה נשמרה במועדפים ⭐' : 'ההודעה הוסרה מהמועדפים');
  }

  function openReadsModal(messageId) {
    const id = Number(messageId);
    const msg = state.msgCache.get(id);
    state.readsFor = id;
    $('#reads-hint').textContent = msg ? '"' + snippetOf(msg) + '"' : '';
    renderReadsList();
    $('#reads-modal').classList.remove('hidden');
  }

  function closeReadsModal() {
    const m = $('#reads-modal');
    if (m) m.classList.add('hidden');
    state.readsFor = null;
  }

  function renderReadsList() {
    const wrap = $('#reads-list');
    if (!wrap) return;
    wrap.innerHTML = '';
    const id = state.readsFor;
    const list = id ? readsOf(id) : [];
    if (!list.length) {
      wrap.appendChild(el('div', 'adm-empty', 'עדיין אף אחד לא קרא את ההודעה'));
      return;
    }
    for (const r of list) {
      const u = state.users.get(Number(r.userId)) || { name: 'משתמש ' + r.userId, color: '#7c6cff' };
      const item = el('div', 'reader-item');
      const av = el('span', 'avatar');
      applyAvatar(av, u);
      item.append(av, el('span', 'reader-name', u.name), el('span', 'reader-time', fmtDateTime(r.ts)));
      wrap.appendChild(item);
    }
  }

  function favoritesModalOpen() {
    const m = $('#favorites-modal');
    return !!m && !m.classList.contains('hidden');
  }

  function openFavoritesModal() {
    renderFavoritesList();
    $('#favorites-modal').classList.remove('hidden');
  }

  function closeFavoritesModal() {
    const m = $('#favorites-modal');
    if (m) m.classList.add('hidden');
  }

  function renderFavoritesList() {
    const wrap = $('#favorites-list');
    if (!wrap) return;
    wrap.innerHTML = '';
    const items = state.favoriteIds.map((id) => state.msgCache.get(Number(id))).filter(Boolean);
    if (!items.length) {
      wrap.appendChild(el('div', 'adm-empty', 'עוד אין הודעות מועדפות - לחצו על ☆ ליד הודעה כדי לשמור אותה כאן'));
      return;
    }
    for (const msg of items) {
      const item = el('div', 'fav-item');
      const head = el('div', 'fav-head');
      const name = el('span', 'fav-name', msg.name);
      name.style.color = msg.color;
      head.append(name, el('span', 'fav-time', fmtDateTime(msg.ts)));
      const text = el('div', 'fav-text', snippetOf(msg, 300) || '(הודעה ריקה)');
      const actions = el('div', 'fav-actions');
      const jump = el('button', 'ghost-btn', 'קפוץ להודעה');
      jump.type = 'button';
      jump.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeFavoritesModal();
        jumpToMessage(msg.id);
      });
      const unfav = el('button', 'ghost-btn', 'הסר ממועדפים');
      unfav.type = 'button';
      unfav.addEventListener('click', (ev) => {
        ev.stopPropagation();
        toggleFavorite(msg.id);
      });
      actions.append(jump, unfav);
      item.append(head, text, actions);
      item.addEventListener('click', () => {
        closeFavoritesModal();
        jumpToMessage(msg.id);
      });
      wrap.appendChild(item);
    }
  }

  function openSearchModal() {
    buildSearchUsers();
    $('#search-modal').classList.remove('hidden');
    $('#search-query').focus();
  }

  function closeSearchModal() {
    const m = $('#search-modal');
    if (m) m.classList.add('hidden');
  }

  function buildSearchUsers() {
    const sel = $('#search-user');
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = '';
    const all = el('option', '', 'כל התלמידים');
    all.value = '';
    sel.appendChild(all);
    const users = [...state.users.values()].sort((a, b) => String(a.name).localeCompare(String(b.name), 'he'));
    for (const u of users) {
      const opt = el('option', '', u.name);
      opt.value = String(u.id);
      sel.appendChild(opt);
    }
    if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
  }

  function runSearch() {
    if (!requireV13Server()) return;
    if (!canSend()) return toast('אין חיבור לשרת כרגע');
    const query = $('#search-query').value.trim();
    const userId = Number($('#search-user').value) || 0;
    const parseDay = (v, endOfDay) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
      if (!m) return 0;
      return endOfDay
        ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999).getTime()
        : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0).getTime();
    };
    const from = parseDay($('#search-from').value, false);
    const to = parseDay($('#search-to').value, true);
    if (!query && !userId && !from && !to) return toast('מלאו לפחות תנאי חיפוש אחד');
    if (from && to && from > to) return toast('תאריך ההתחלה צריך להיות לפני תאריך הסיום');
    const reqId = ++state.searchReqId;
    state.searchPending = true;
    const results = $('#search-results');
    results.innerHTML = '';
    results.appendChild(el('div', 'adm-empty', 'מחפש...'));
    state.ws.send(JSON.stringify({ type: 'search', reqId, query, userId, from, to }));
  }

  function clearSearch() {
    $('#search-query').value = '';
    $('#search-user').value = '';
    $('#search-from').value = '';
    $('#search-to').value = '';
    $('#search-results').innerHTML = '';
    state.searchReqId++;
    state.searchPending = false;
  }

  function renderSearchResults(items, reqId) {
    if (reqId !== state.searchReqId) return;
    state.searchPending = false;
    const wrap = $('#search-results');
    if (!wrap) return;
    wrap.innerHTML = '';
    if (!items.length) {
      wrap.appendChild(el('div', 'adm-empty', 'לא נמצאו הודעות מתאימות'));
      return;
    }
    wrap.appendChild(el('div', 'search-count', items.length >= 100 ? 'מציג 100 תוצאות אחרונות' : items.length + ' תוצאות'));
    for (const msg of items) {
      const item = el('div', 'search-item');
      const head = el('div', 'search-head');
      const name = el('span', 'search-name', msg.name);
      name.style.color = msg.color;
      head.append(name, el('span', 'search-time', fmtDateTime(msg.ts)));
      const text = el('div', 'search-text', snippetOf(msg, 220));
      item.append(head, text);
      item.addEventListener('click', () => {
        const exists = !!document.querySelector('#messages .msg[data-id="' + Number(msg.id) + '"]');
        closeSearchModal();
        if (!exists) toast('ההודעה הזאת לא נטענה בצ\'אט (ישנה מדי)');
        else jumpToMessage(msg.id);
      });
      wrap.appendChild(item);
    }
  }

  function scheduleModalOpen() {
    const m = $('#schedule-modal');
    return !!m && !m.classList.contains('hidden');
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function toLocalInputValue(ts) {
    const d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function openScheduleModal() {
    const textArea = $('#sched-text');
    if (!textArea.value.trim()) textArea.value = $('#msg-input').value.trim();
    const dt = $('#sched-time');
    dt.min = toLocalInputValue(Date.now() + 60000);
    if (!dt.value) {
      const next = new Date(Date.now() + 5 * 60000);
      next.setSeconds(0, 0);
      next.setMinutes(Math.ceil(next.getMinutes() / 5) * 5);
      dt.value = toLocalInputValue(next.getTime());
    }
    renderScheduledList();
    $('#schedule-modal').classList.remove('hidden');
    textArea.focus();
  }

  function closeScheduleModal() {
    const m = $('#schedule-modal');
    if (m) m.classList.add('hidden');
  }

  function fmtCountdown(targetTs) {
    const diff = Math.max(0, Number(targetTs) - Date.now());
    if (diff < 45000) return 'בעוד רגע';
    const min = Math.round(diff / 60000);
    if (min < 60) return 'בעוד ' + min + (min === 1 ? ' דקה' : ' דקות');
    const hrs = Math.round(diff / 3600000);
    if (hrs < 24) return 'בעוד ' + hrs + (hrs === 1 ? ' שעה' : ' שעות');
    const days = Math.round(diff / 86400000);
    return 'בעוד ' + days + (days === 1 ? ' יום' : ' ימים');
  }

  function renderScheduledList() {
    const wrap = $('#sched-list');
    if (!wrap) return;
    wrap.innerHTML = '';
    const items = state.scheduled || [];
    if (!items.length) {
      wrap.appendChild(el('div', 'adm-empty', 'אין הודעות מתוזמנות כרגע'));
      return;
    }
    for (const s of items) {
      const row = el('div', 'sched-item');
      const info = el('div', 'sched-item-info');
      info.append(
        el('div', 'sched-item-text', s.text),
        el('div', 'sched-item-time', fmtDateTime(s.sendAt) + ' · ' + fmtCountdown(s.sendAt))
      );
      const cancel = el('button', 'sched-cancel', '✕');
      cancel.type = 'button';
      cancel.title = 'בטל הודעה מתוזמנת';
      cancel.setAttribute('aria-label', 'בטל הודעה מתוזמנת');
      cancel.addEventListener('click', () => {
        if (!canSend()) return toast('אין חיבור לשרת כרגע');
        state.ws.send(JSON.stringify({ type: 'schedule_cancel', id: Number(s.id) }));
      });
      row.append(info, cancel);
      wrap.appendChild(row);
    }
  }

  function submitSchedule() {
    if (!requireV13Server()) return;
    if (!canSend()) return toast('אין חיבור לשרת כרגע');
    const text = $('#sched-text').value.trim();
    if (!text) return toast('כתבו את ההודעה לתזמון');
    const raw = $('#sched-time').value;
    const sendAt = raw ? new Date(raw).getTime() : NaN;
    if (!Number.isFinite(sendAt)) return toast('בחרו תאריך ושעה');
    if (sendAt < Date.now() + 1000) return toast('בחרו זמן עתידי');
    state.ws.send(JSON.stringify({ type: 'schedule_message', text, sendAt }));
    $('#sched-text').value = '';
    toast('ההודעה תישלח אוטומטית בזמן שנבחר ⏰');
  }

  let stickerGridBuilt = false;

  function openStickerModal() {
    buildStickerGrid();
    $('#sticker-modal').classList.remove('hidden');
  }

  function closeStickerModal() {
    const m = $('#sticker-modal');
    if (m) m.classList.add('hidden');
  }

  function buildStickerGrid() {
    if (stickerGridBuilt) return;
    const grid = $('#sticker-grid');
    if (!grid) return;
    stickerGridBuilt = true;
    for (const s of STICKER_LIST) {
      const b = el('button', 'sticker-opt', s);
      b.type = 'button';
      b.title = 'שלח מדבקה';
      b.addEventListener('click', () => sendSticker(s));
      grid.appendChild(b);
    }
  }

  function sendSticker(sticker) {
    if (!requireV13Server()) return;
    if (!canSend()) return toast('אין חיבור לשרת כרגע');
    if (state.locked) return;
    const payload = { type: 'send_sticker', sticker };
    if (state.replyTarget) payload.replyTo = Number(state.replyTarget.id);
    if (state.ttlMs) payload.ttl = Number(state.ttlMs);
    state.ws.send(JSON.stringify(payload));
    closeStickerModal();
    clearReplyTarget();
    hideNewMsgBtn();
    scrollToBottom(false);
  }

  // ===================== תפריט 3 נקודות, תמונות וקבצים =====================

  function closeMoreMenu() {
    const menu = $('#more-menu');
    if (menu) menu.classList.add('hidden');
  }

  function toggleMoreMenu() {
    const menu = $('#more-menu');
    if (!menu) return;
    menu.classList.toggle('hidden');
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  }

  async function onChatImagePicked(file) {
    if (!file) return;
    if (state.locked) return;
    if (!canSend()) return toast('אין חיבור לשרת כרגע');
    if (!requireUploadServer()) return;
    if (file.size > 12 * 1024 * 1024) return toast('התמונה גדולה מדי (עד 12MB)');
    const dataUrl = await readFileAsDataUrl(file);
    if (!dataUrl) return toast('לא הצלחתי לקרוא את התמונה');
    let shrunk;
    try {
      shrunk = await shrinkImage(dataUrl, 1400, 0.85);
    } catch {
      return toast('לא הצלחתי לקרוא את התמונה');
    }
    const comma = shrunk.indexOf(',');
    if (comma < 0) return toast('לא הצלחתי לקרוא את התמונה');
    const mime = shrunk.slice(5, comma).split(';')[0].toLowerCase();
    const data = shrunk.slice(comma + 1);
    if (data.length > 5400000) return toast('התמונה גדולה מדי');
    if (!canSend()) return toast('אין חיבור לשרת כרגע');
    state.ws.send(JSON.stringify({ type: 'send_file', kind: 'image', name: file.name || 'image', mime, data }));
    hideNewMsgBtn();
    scrollToBottom(false);
  }

  async function onChatFilePicked(file) {
    if (!file) return;
    if (state.locked) return;
    if (!canSend()) return toast('אין חיבור לשרת כרגע');
    if (!requireUploadServer()) return;
    if (!file.size) return toast('הקובץ ריק');
    if (file.size > 4 * 1024 * 1024) return toast('הקובץ גדול מדי (עד 4MB)');
    const dataUrl = await readFileAsDataUrl(file);
    const comma = dataUrl.indexOf(',');
    if (comma < 0) return toast('לא הצלחתי לקרוא את הקובץ');
    const data = dataUrl.slice(comma + 1);
    const mime = (file.type || 'application/octet-stream').toLowerCase().slice(0, 100);
    if (!canSend()) return toast('אין חיבור לשרת כרגע');
    state.ws.send(JSON.stringify({ type: 'send_file', kind: 'file', name: file.name || 'קובץ', mime, data }));
    hideNewMsgBtn();
    scrollToBottom(false);
  }

  // ===================== הודעות קוליות =====================

  function pickRecorderMime() {
    if (typeof MediaRecorder === 'undefined') return '';
    const list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    for (const m of list) {
      try {
        if (MediaRecorder.isTypeSupported(m)) return m;
      } catch {}
    }
    return '';
  }

  async function startRecording() {
    if (state.rec || state.recPending || state.locked) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      return toast('הקלטה קולית לא נתמכת במכשיר הזה');
    }
    if (!requireModernServer()) return;
    state.recPending = true;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      state.recPending = false;
      return toast('לא הצלחתי לגשת למיקרופון - בדקו הרשאות');
    }
    state.recPending = false;
    const mime = pickRecorderMime();
    let recorder;
    try {
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      return toast('הקלטה קולית לא נתמכת במכשיר הזה');
    }
    const rec = {
      stream,
      recorder,
      chunks: [],
      canceled: false,
      startTs: Date.now(),
      timer: null,
      autoTimer: null,
      mime: String(recorder.mimeType || mime || 'audio/webm').split(';')[0].trim(),
    };
    state.rec = rec;
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size) rec.chunks.push(ev.data);
    };
    recorder.onstop = () => finalizeRecording(rec);
    try {
      recorder.start(250);
    } catch {
      state.rec = null;
      stream.getTracks().forEach((t) => t.stop());
      return toast('לא הצלחתי להתחיל הקלטה');
    }
    $('#msg-form').classList.add('recording');
    $('#rec-bar').classList.remove('hidden');
    $('#rec-time').textContent = '0:00';
    rec.timer = setInterval(() => {
      const sec = Math.floor((Date.now() - rec.startTs) / 1000);
      $('#rec-time').textContent = fmtDuration(sec);
    }, 250);
    rec.autoTimer = setTimeout(() => stopRecording(false), 90000);
  }

  function stopRecording(canceled) {
    const rec = state.rec;
    if (!rec) return;
    rec.canceled = !!canceled;
    clearInterval(rec.timer);
    clearTimeout(rec.autoTimer);
    state.rec = null;
    try {
      if (rec.recorder.state !== 'inactive') rec.recorder.stop();
    } catch {}
    try {
      rec.stream.getTracks().forEach((t) => t.stop());
    } catch {}
    $('#msg-form').classList.remove('recording');
    $('#rec-bar').classList.add('hidden');
  }

  async function finalizeRecording(rec) {
    if (rec.canceled) return;
    const blob = new Blob(rec.chunks, { type: rec.mime });
    const duration = Math.min(120, (Date.now() - rec.startTs) / 1000);
    if (!blob.size || duration < 0.5) return toast('ההקלטה קצרה מדי');
    if (blob.size > 2800000) return toast('ההקלטה ארוכה מדי - נסו הקלטה קצרה יותר');
    if (!canSend()) return toast('אין חיבור לשרת כרגע');
    let data = '';
    try {
      const buf = await blob.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      const CH = 0x8000;
      for (let i = 0; i < bytes.length; i += CH) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
      }
      data = btoa(binary);
    } catch {
      return toast('לא הצלחתי לעבד את ההקלטה');
    }
    state.ws.send(JSON.stringify({ type: 'send_voice', data, mime: rec.mime, duration: Math.round(duration * 10) / 10 }));
    scrollToBottom(false);
  }

  // ===================== פרופילים =====================

  function fetchProfile(id) {
    if (!canSend()) return;
    if (state.serverVersion === '') return;
    state.ws.send(JSON.stringify({ type: 'get_profile', userId: Number(id) }));
  }

  function openProfile(userId) {
    const id = Number(userId);
    if (!Number.isInteger(id) || id <= 0) return;
    if (!state.users.get(id) && id !== myId()) return;
    state.profile.userId = id;
    state.profile.editing = false;
    state.profile.draftAvatar = '';
    renderProfile();
    $('#profile-modal').classList.remove('hidden');
    fetchProfile(id);
  }

  function closeProfile() {
    $('#profile-modal').classList.add('hidden');
    state.profile.userId = null;
    state.profile.editing = false;
    state.profile.draftAvatar = '';
  }

  function renderProfileStatus() {
    const id = state.profile.userId;
    if (!id) return;
    const st = $('#profile-status');
    const online = state.online.some((o) => o.id === id);
    st.textContent = online ? '● מחובר עכשיו' : '○ לא מחובר';
    st.classList.toggle('on', online);
  }

  function renderProfile() {
    const id = state.profile.userId;
    if (!id) return;
    const isSelf = id === myId();
    const u = state.users.get(id) || (isSelf ? state.session.user : null);
    if (!u) return;
    const av = $('#profile-avatar');
    av.style.background = u.color || '#7c6cff';
    applyAvatar(av, u);
    const nameEl = $('#profile-name');
    nameEl.textContent = u.name;
    nameEl.style.color = u.color || '';
    const badges = $('#profile-badges');
    badges.innerHTML = '';
    if (u.isAdmin) badges.appendChild(el('span', 'adm-badge admin', '👑 מנהל'));
    if (isSelf) badges.appendChild(el('span', 'adm-badge me', 'אתה'));
    for (const role of rolesOf(id)) badges.appendChild(roleChip(role, true));
    renderProfileStatus();
    const bio = $('#profile-bio');
    const hasBio = !!(u.bio && u.bio.trim());
    bio.textContent = hasBio ? u.bio : (isSelf ? 'עוד לא כתבת על עצמך - לחצו על "ערוך פרופיל"' : 'אין תיאור עדיין');
    bio.classList.toggle('empty', !hasBio);
    const meta = $('#profile-meta');
    if (u.createdAt) {
      const d = new Date(Number(u.createdAt));
      meta.textContent = 'הצטרף/ה ב-' + d.toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });
    } else {
      meta.textContent = '';
    }
    $('#btn-profile-edit').classList.toggle('hidden', !isSelf);
    $('#profile-view').classList.remove('hidden');
    $('#profile-edit').classList.add('hidden');
  }

  function startProfileEdit() {
    const id = state.profile.userId;
    const me = state.session && state.session.user;
    if (!id || !me || id !== me.id) return;
    state.profile.editing = true;
    state.profile.draftAvatar = '';
    const u = state.users.get(id) || me;
    const avEl = $('#profile-avatar-edit');
    avEl.style.background = u.color || '#7c6cff';
    applyAvatar(avEl, u);
    $('#profile-bio-input').value = u.bio || '';
    $('#profile-view').classList.add('hidden');
    $('#profile-edit').classList.remove('hidden');
    $('#profile-bio-input').focus();
  }

  async function onPickProfileAvatar() {
    const dataUrl = await pickImageFile();
    if (!dataUrl) return;
    try {
      const shrunk = await shrinkImage(dataUrl, 128, 0.82);
      state.profile.draftAvatar = shrunk;
      const me = state.session.user;
      const avEl = $('#profile-avatar-edit');
      avEl.style.background = me.color || '#7c6cff';
      applyAvatar(avEl, { name: me.name, color: me.color, avatar: shrunk });
    } catch {
      toast('לא הצלחתי לטעון את התמונה');
    }
  }

  function saveProfileEdit() {
    const me = state.session && state.session.user;
    if (!me) return;
    if (!canSend()) return toast('אין חיבור לשרת כרגע');
    if (!requireModernServer()) return;
    const bio = $('#profile-bio-input').value.trim().slice(0, 200);
    const avatar = state.profile.draftAvatar || '';
    const reqId = ++state.profileSeq;
    const btn = $('#btn-profile-save');
    btn.disabled = true;
    const timer = setTimeout(() => {
      if (state.pendingProfile.has(reqId)) {
        state.pendingProfile.delete(reqId);
        btn.disabled = false;
        toast('השרת לא הגיב, נסה שוב');
      }
    }, 8000);
    state.pendingProfile.set(reqId, (res) => {
      clearTimeout(timer);
      btn.disabled = false;
      if (!res.ok) return toast(res.error || 'לא הצלחתי לשמור את הפרופיל');
      state.profile.editing = false;
      state.profile.draftAvatar = '';
      toast('הפרופיל עודכן');
      renderProfile();
    });
    state.ws.send(JSON.stringify({ type: 'profile_save', reqId, avatar, bio }));
  }

  function onProfileData(profile) {
    if (!profile || !profile.id) return;
    const id = Number(profile.id);
    const merged = { ...(state.users.get(id) || {}), ...profile, id };
    state.users.set(id, merged);
    if (Array.isArray(profile.roles)) state.userRoles[String(id)] = profile.roles;
    if (state.profile.userId === id) renderProfile();
    const me = state.session && state.session.user;
    if (me && me.id === id) {
      me.avatar = merged.avatar;
      me.bio = merged.bio;
      me.isAdmin = merged.isAdmin;
      store.set('cc_session', state.session);
      setChatUser(me);
    }
  }

  // ===================== סקרים =====================

  function normalizePoll(p) {
    const src = p && typeof p === 'object' ? p : {};
    const options = Array.isArray(src.options) ? src.options : [];
    const voters = Array.isArray(src.voters) ? src.voters : [];
    return {
      ...src,
      options,
      voters: options.map((_, i) => (Array.isArray(voters[i]) ? voters[i] : [])),
      closed: !!src.closed,
    };
  }

  function updatePolls(polls, announce) {
    const prev = new Set(state.polls.map((p) => p.id));
    state.polls = (Array.isArray(polls) ? polls : []).map(normalizePoll);
    syncChatPolls();
    if (announce) {
      const meId = myId();
      for (const p of state.polls) {
        if (!prev.has(p.id) && p.createdBy !== meId) toast('סקר חדש: ' + p.question);
      }
    }
  }

  function sendPollAdmin(action, pollId) {
    if (!canSend()) return toast('אין חיבור לשרת כרגע');
    state.ws.send(JSON.stringify({ type: action, pollId: Number(pollId) }));
  }

  function pollMiniBtn(label, onClick, danger) {
    const b = el('button', 'poll-mini' + (danger ? ' danger' : ''), label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function buildPollCard(p) {
    const me = state.session && state.session.user;
    const isAdmin = !!(me && me.isAdmin);
    const card = el('div', 'poll-card' + (p.closed ? ' closed' : ''));
    const head = el('div', 'poll-head');
    head.appendChild(el('div', 'poll-question', p.question));
    head.appendChild(el('div', 'poll-meta', 'נשאל על ידי ' + p.creatorName + ' · ' + fmtTime(p.createdAt) + (p.closed ? ' · סגור' : '')));
    card.appendChild(head);
    const total = p.voters.reduce((sum, v) => sum + v.length, 0);
    p.options.forEach((text, idx) => {
      const voters = p.voters[idx] || [];
      const count = voters.length;
      const pct = total ? Math.round((count / total) * 100) : 0;
      const mine = !!me && voters.includes(me.id);
      const opt = el('button', 'poll-opt' + (mine ? ' mine' : '') + (p.closed ? ' is-closed' : ''));
      opt.type = 'button';
      opt.disabled = !!p.closed;
      const bar = el('span', 'poll-bar');
      bar.style.width = pct + '%';
      const rowTop = el('span', 'poll-opt-row');
      rowTop.append(
        el('span', 'poll-opt-text', (mine ? '✓ ' : '') + text),
        el('span', 'poll-opt-count', count + ' · ' + pct + '%')
      );
      opt.append(bar, rowTop);
      opt.addEventListener('click', () => {
        if (p.closed) return;
        if (!canSend()) return toast('אין חיבור לשרת כרגע');
        state.ws.send(JSON.stringify({ type: 'poll_vote', pollId: p.id, optionIdx: idx }));
      });
      card.appendChild(opt);
    });
    const foot = el('div', 'poll-foot');
    foot.appendChild(el('span', 'poll-total', total ? total + ' הצביעו' : 'אף אחד עוד לא הצביע'));
    const canManage = !!me && (isAdmin || p.createdBy === me.id);
    if (canManage) {
      foot.appendChild(pollMiniBtn(p.closed ? 'פתח מחדש' : 'סגור סקר', () => sendPollAdmin('poll_close', p.id)));
      foot.appendChild(pollMiniBtn('מחק', async () => {
        const val = await openAdminDialog({
          title: 'מחיקת סקר',
          hint: 'למחוק את הסקר "' + p.question + '"? אי אפשר לבטל את זה.',
          input: false,
          confirmText: 'מחק סקר',
          danger: true,
        });
        if (val === null) return;
        sendPollAdmin('poll_delete', p.id);
      }, true));
    }
    card.appendChild(foot);
    return card;
  }

  function buildChatPoll(p) {
    const wrap = el('div', 'poll-msg');
    wrap.dataset.pollId = String(p.id);
    wrap.dataset.ts = String(p.createdAt || 0);
    const tag = el('div', 'poll-msg-tag');
    tag.append(el('span', 'poll-msg-ico', '📊'), el('span', '', 'סקר חדש · ' + p.creatorName + ' · ' + fmtTime(p.createdAt)));
    wrap.append(tag, buildPollCard(p));
    return wrap;
  }

  function appendPollCard(p, live) {
    if (state.chatPollIds.has(p.id)) return;
    const box = $('#messages');
    const empty = $('#empty-state');
    if (empty) empty.remove();
    const wasNearBottom = isNearBottom();
    box.appendChild(buildChatPoll(p));
    state.chatPollIds.add(p.id);
    state.lastRender = { userId: null, ts: 0, dayKey: state.lastRender.dayKey };
    if (live) {
      if (wasNearBottom) scrollToBottom(false);
      else showNewMsgBtn();
    }
  }

  function updateChatPollNode(node, p) {
    const fresh = buildChatPoll(p);
    node.replaceWith(fresh);
  }

  function syncChatPolls() {
    const box = $('#messages');
    if (!box) return;
    const ids = new Set(state.polls.map((p) => p.id));
    for (const node of [...box.querySelectorAll('.poll-msg')]) {
      const id = Number(node.dataset.pollId);
      if (!ids.has(id)) {
        node.remove();
        state.chatPollIds.delete(id);
      }
    }
    const wasNearBottom = isNearBottom();
    let added = false;
    for (const p of state.polls) {
      const existing = box.querySelector('.poll-msg[data-poll-id="' + p.id + '"]');
      if (existing) updateChatPollNode(existing, p);
      else {
        appendPollCard(p, false);
        added = true;
      }
    }
    if (added && wasNearBottom) scrollToBottom(false);
    if (!box.querySelector('.msg') && !box.querySelector('.poll-msg')) showEmptyState();
  }

  function updatePollAddBtn() {
    const count = $('#poll-options').querySelectorAll('.poll-opt-edit').length;
    $('#btn-poll-add-opt').disabled = count >= 6;
  }

  function addPollOptionRow(value) {
    const wrap = $('#poll-options');
    const rows = wrap.querySelectorAll('.poll-opt-edit');
    if (rows.length >= 6) return toast('אפשר עד 6 אפשרויות');
    const row = el('div', 'poll-opt-edit');
    const input = el('input');
    input.type = 'text';
    input.maxLength = 80;
    input.placeholder = 'אפשרות ' + (rows.length + 1);
    input.value = value || '';
    input.spellcheck = false;
    input.autocomplete = 'off';
    const rm = el('button', 'poll-opt-rm', '✕');
    rm.type = 'button';
    rm.title = 'הסר אפשרות';
    rm.addEventListener('click', () => {
      if (wrap.querySelectorAll('.poll-opt-edit').length <= 2) return toast('צריך לפחות 2 אפשרויות');
      row.remove();
      updatePollAddBtn();
    });
    row.append(input, rm);
    wrap.appendChild(row);
    updatePollAddBtn();
  }

  function openPollNewModal() {
    $('#poll-question').value = '';
    const wrap = $('#poll-options');
    wrap.innerHTML = '';
    addPollOptionRow('');
    addPollOptionRow('');
    $('#poll-modal').classList.remove('hidden');
    $('#poll-question').focus();
  }

  function closePollNewModal() {
    $('#poll-modal').classList.add('hidden');
  }

  function submitPollCreate() {
    if (!canSend()) return toast('אין חיבור לשרת כרגע');
    if (!requireModernServer()) return;
    const question = $('#poll-question').value.trim();
    if (question.length < 2) return toast('כתבו שאלה לסקר');
    const options = [...$('#poll-options').querySelectorAll('.poll-opt-edit input')]
      .map((i) => i.value.trim())
      .filter((v) => v.length > 0);
    if (options.length < 2) return toast('צריך לפחות 2 אפשרויות');
    if (options.length > 6) return toast('אפשר עד 6 אפשרויות');
    state.ws.send(JSON.stringify({ type: 'poll_create', question, options }));
    closePollNewModal();
    toast('הסקר פורסם בצ\'אט!');
  }

  // ===================== עדכון גדול =====================

  function showUpdateModal(text) {
    if (typeof text !== 'string' || !text.trim()) return;
    $('#update-text').textContent = text.trim();
    $('#update-modal').classList.remove('hidden');
  }

  function hideUpdateModal() {
    $('#update-modal').classList.add('hidden');
  }

  // ===================== עדכון גרסה (בצע עדכון) =====================

  function compareVersions(a, b) {
    const pa = String(a || '').split('.').map((n) => Number(n) || 0);
    const pb = String(b || '').split('.').map((n) => Number(n) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const x = pa[i] || 0;
      const y = pb[i] || 0;
      if (x !== y) return x > y ? 1 : -1;
    }
    return 0;
  }

  function updateApplies(upd) {
    if (!upd || typeof upd !== 'object' || !upd.title) return false;
    if (!upd.version) return true;
    return compareVersions(APP_VERSION, upd.version) < 0;
  }

  function updateLockActive() {
    return updateApplies(state.appUpdate) && !!state.appUpdate.mandatory;
  }

  function updateTargetUrl(upd) {
    const raw = upd && typeof upd.url === 'string' ? upd.url.trim() : '';
    return raw || DEFAULT_UPDATE_URL;
  }

  function updateProgressText() {
    if (state.updateError) return state.updateError;
    if (!state.updating) return '';
    if (state.updateInstalling) return 'ההורדה הושלמה - מתקין את העדכון ומפעיל את האפליקציה מחדש...';
    if (state.updatePercent > 0) return 'מוריד את העדכון… ' + state.updatePercent + '%';
    return 'מוריד את העדכון…';
  }

  function renderAppUpdate() {
    const upd = state.appUpdate;
    const active = updateApplies(upd);
    const sideBtn = $('#btn-do-update');
    if (sideBtn) {
      sideBtn.classList.toggle('hidden', !(active && !upd.mandatory));
      const label = $('#btn-do-update-label');
      if (label) {
        if (state.updating) {
          label.textContent = state.updateInstalling
            ? 'מתקין עדכון…'
            : state.updatePercent > 0
              ? 'מוריד עדכון… ' + state.updatePercent + '%'
              : 'מוריד עדכון…';
        } else {
          label.textContent = 'בצע עדכון';
        }
      }
      sideBtn.disabled = state.updating;
    }

    const installBtn = $('#btn-update-install');
    if (installBtn) {
      installBtn.disabled = state.updating;
      installBtn.textContent = state.updating
        ? state.updateInstalling ? 'מתקין…' : 'מוריד…'
        : state.updateError ? 'נסה שוב' : 'התקן עדכון';
    }
    const status = $('#update-lock-status');
    if (status) {
      const text = updateProgressText();
      status.textContent = text;
      status.classList.toggle('hidden', !text);
      status.classList.toggle('error', !!state.updateError);
    }

    const lock = $('#update-lock');
    if (!lock) return;
    if (active && upd.mandatory) {
      $('#update-lock-title').textContent = upd.title;
      $('#update-lock-text').textContent = upd.message || '';
      const clearBtn = $('#btn-update-lock-clear');
      const isAdmin = !!(state.session && state.session.user && state.session.user.isAdmin);
      clearBtn.classList.toggle('hidden', !isAdmin);
      clearBtn.disabled = state.updating;
      const wasHidden = lock.classList.contains('hidden');
      lock.classList.remove('hidden');
      if (wasHidden) {
        const ae = document.activeElement;
        if (ae && typeof ae.blur === 'function') ae.blur();
        closeMoreMenu();
        hideMentionPop();
      }
    } else {
      lock.classList.add('hidden');
    }
    updateComposer();
    if (adminState.open) renderAdminUpdate();
  }

  function applyAppUpdate(upd, announce) {
    const next = upd && typeof upd === 'object' && upd.title ? upd : null;
    const before = JSON.stringify(state.appUpdate);
    state.appUpdate = next;
    if (before !== JSON.stringify(next)) {
      state.updating = false;
      state.updateInstalling = false;
      state.updatePercent = 0;
      state.updateError = '';
    }
    renderAppUpdate();
    if (announce && updateApplies(next) && !next.mandatory) {
      toast('עדכון חדש זמין: ' + next.title + ' - לחצו על "בצע עדכון" בצד');
    }
  }

  function onUpdateProgress(data) {
    if (!state.updating || !data) return;
    if (data.phase === 'download') {
      const pct = Math.max(0, Math.min(100, Number(data.percent) || 0));
      if (pct !== state.updatePercent) {
        state.updatePercent = pct;
        renderAppUpdate();
      }
    } else if (data.phase === 'install') {
      state.updateInstalling = true;
      state.updatePercent = 100;
      renderAppUpdate();
    }
  }

  async function startAppUpdate() {
    const upd = state.appUpdate;
    if (!updateApplies(upd) || state.updating) return;
    if (!window.desktop || typeof window.desktop.installUpdate !== 'function') {
      toast('התקנת עדכון אוטומטית אפשרית רק מאפליקציית המחשב');
      return;
    }
    state.updating = true;
    state.updateInstalling = false;
    state.updatePercent = 0;
    state.updateError = '';
    renderAppUpdate();
    toast('מתחיל להוריד את העדכון...');
    const res = await window.desktop.installUpdate(updateTargetUrl(upd));
    if (!res || !res.ok) {
      state.updating = false;
      state.updateInstalling = false;
      state.updateError = (res && res.error) || 'הורדת העדכון נכשלה';
      renderAppUpdate();
      toast('העדכון לא הצליח: ' + state.updateError);
    }
  }

  // ===================== פאנל המנהלים =====================

  const ICONS = {
    pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    unlock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 7.5-1.5"/></svg>',
    ban: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M5.7 5.7l12.6 12.6"/></svg>',
    msg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-8 8H4l2.2-3.3A8 8 0 1 1 21 12z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>',
    crown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z"/></svg>',
    tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4L12 22 2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.4"/></svg>',
  };

  const adminState = {
    open: false,
    tab: 'users',
    users: [],
    messages: [],
    stats: { users: 0, online: 0, messages: 0 },
    pending: new Map(),
    seq: 0,
    roleEditing: null,
    assignUser: null,
  };

  const NEW_ADMIN_ACTIONS = new Set(['update_all', 'update_publish', 'update_clear', 'set_admin', 'role_create', 'role_update', 'role_delete', 'role_assign']);

  function adminRequest(action, params) {
    return new Promise((resolve) => {
      if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
        return resolve({ ok: false, error: 'אין חיבור לשרת' });
      }
      if (state.serverVersion === '' && NEW_ADMIN_ACTIONS.has(action)) {
        return resolve({ ok: false, error: 'השרת לא מעודכן - צריך לעדכן את השרת' });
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
    renderAdminRoles();
    refreshAdminData();
  }

  function closeAdminPanel() {
    if (!adminState.open) return;
    adminState.open = false;
    closeRoleModal();
    closeAssignModal();
    $('#admin-panel').classList.add('hidden');
  }

  function switchAdminTab(tab) {
    adminState.tab = tab;
    document.querySelectorAll('.admin-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    $('#admin-sec-users').classList.toggle('hidden', tab !== 'users');
    $('#admin-sec-roles').classList.toggle('hidden', tab !== 'roles');
    $('#admin-sec-messages').classList.toggle('hidden', tab !== 'messages');
    $('#admin-sec-update').classList.toggle('hidden', tab !== 'update');
    $('#admin-sec-general').classList.toggle('hidden', tab !== 'general');
    if (tab === 'roles') renderAdminRoles();
    if (tab === 'update') renderAdminUpdate();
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

      const av = el('div', 'avatar');
      av.style.background = u.color;
      applyAvatar(av, u);

      const info = el('div', 'adm-user-info');
      const nameLine = el('div', 'adm-user-name');
      nameLine.appendChild(el('span', '', u.name));
      if (isSelf) nameLine.appendChild(el('span', 'adm-badge me', 'אתה'));
      if (u.isAdmin) nameLine.appendChild(el('span', 'adm-badge admin', '👑 מנהל'));
      nameLine.appendChild(el('span', 'adm-badge ' + (u.online ? 'online' : 'offline'), u.online ? 'מחובר' : 'לא מחובר'));
      if (u.banned) nameLine.appendChild(el('span', 'adm-badge banned', 'חסום'));
      if (u.locked) nameLine.appendChild(el('span', 'adm-badge locked', 'נעול'));
      for (const role of rolesOf(u.id)) nameLine.appendChild(roleChip(role));
      info.appendChild(nameLine);
      if (u.locked && u.lockMsg) info.appendChild(el('div', 'adm-user-note', 'הודעת נעילה: ' + u.lockMsg));

      const actions = el('div', 'adm-actions');
      const roleBtn = admBtn('רולים', ICONS.tag, () => openAssignModal(u));
      actions.append(
        admBtn('שם', ICONS.pencil, () => adminRename(u), null, isSelf),
        admBtn(u.isAdmin ? 'הסר ניהול' : 'עשה מנהל', ICONS.crown, () => adminToggleAdmin(u), 'warn', isSelf),
        roleBtn,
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
      body.append(head, el('div', 'adm-msg-text', m.kind === 'voice' ? '🎙️ הודעה קולית' : m.kind === 'image' ? '🖼️ תמונה' : m.kind === 'file' ? '📎 קובץ: ' + (m.fileName || 'קובץ') : m.kind === 'sticker' ? '😀 מדבקה: ' + m.text : m.text));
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

  async function adminUpdateAll() {
    const val = await openAdminDialog({
      title: 'עדכון גדול לכולם 🚀',
      hint: 'העדכון יוצג לכל מי שמחובר כרגע בחלון "עדכון גדול יצא!" עם הטקסט שתכתוב.',
      placeholder: 'כתוב את תוכן העדכון...',
      multiline: true,
      maxlength: 1500,
      confirmText: 'שלח עדכון',
    });
    if (val === null) return;
    if (!val) return toast('כתוב את תוכן העדכון');
    const res = await adminRequest('update_all', { text: val });
    if (!res.ok) return toast(res.error || 'לא הצלחתי');
    toast('העדכון נשלח לכל המחוברים!');
  }

  function renderAdminUpdate() {
    const box = $('#admin-update-current');
    if (!box) return;
    const upd = state.appUpdate;
    box.innerHTML = '';
    if (!upd) {
      box.className = 'admin-update-current none';
      box.appendChild(el('span', '', 'אין עדכון פעיל כרגע.'));
    } else {
      box.className = 'admin-update-current';
      const line = el('div');
      line.append(el('strong', '', 'עדכון פעיל: '), document.createTextNode(upd.title));
      if (upd.mandatory) line.appendChild(el('span', 'admin-update-badge', 'חובה - נעול לכולם'));
      box.appendChild(line);
      const meta = [];
      if (upd.version) meta.push('גרסה ' + upd.version);
      if (upd.by) meta.push('פורסם על ידי ' + upd.by);
      if (meta.length) box.appendChild(el('div', '', meta.join(' · ')));
      if (upd.message) box.appendChild(el('div', '', upd.message));
    }
    const clearBtn = $('#btn-admin-upd-clear');
    if (clearBtn) clearBtn.disabled = !upd || state.updating;
  }

  async function adminPublishUpdate() {
    const title = $('#admin-upd-title').value.trim();
    const message = $('#admin-upd-message').value.trim();
    const version = $('#admin-upd-version').value.trim();
    const url = $('#admin-upd-url').value.trim();
    const mandatory = $('#admin-upd-mandatory').checked;
    if (!title) return toast('כתוב שם לעדכון');
    if (version && !/^\d+(\.\d+){1,3}$/.test(version)) return toast('גרסת עדכון לא תקינה - למשל 1.5.0');
    if (url && !/^https?:\/\/\S+$/i.test(url)) return toast('קישור ההורדה חייב להתחיל ב-http או https');
    if (mandatory) {
      const ok = await openAdminDialog({
        title: 'עדכון חובה',
        hint: 'העדכון ינעל את המסך של כל המשתמשים (גם שלך) עם "יש עדכון חדש!" עד שילחצו על "התקן עדכון". אפשר לבטל מהכפתור "בטל עדכון (מנהל)" שעל מסך הנעילה.',
        input: false,
        confirmText: 'פרסם עדכון חובה',
        danger: true,
      });
      if (ok === null) return;
    }
    const btn = $('#btn-admin-upd-publish');
    btn.disabled = true;
    const res = await adminRequest('update_publish', { title, message, version, url, mandatory });
    btn.disabled = false;
    if (!res.ok) return toast(res.error || 'לא הצלחתי לפרסם את העדכון');
    applyAppUpdate(res.update || null);
    $('#admin-upd-title').value = '';
    $('#admin-upd-message').value = '';
    $('#admin-upd-version').value = '';
    $('#admin-upd-mandatory').checked = false;
    toast(mandatory ? 'עדכון החובה פורסם והמסך ננעל לכולם!' : 'העדכון פורסם! הכפתור "בצע עדכון" הופיע אצל כולם');
  }

  async function adminClearUpdate() {
    const val = await openAdminDialog({
      title: 'ביטול העדכון',
      hint: 'הכפתור "בצע עדכון" ייעלם מכל המשתמשים, ומסך הנעילה של עדכון חובה (אם יש) ייפתח.',
      input: false,
      confirmText: 'בטל עדכון',
      danger: true,
    });
    if (val === null) return;
    const res = await adminRequest('update_clear');
    if (!res.ok) return toast(res.error || 'לא הצלחתי לבטל את העדכון');
    applyAppUpdate(null);
    toast('העדכון בוטל');
  }

  async function adminToggleAdmin(u) {
    const makeAdmin = !u.isAdmin;
    const val = await openAdminDialog({
      title: makeAdmin ? 'מינוי מנהל' : 'הסרת הרשאת מנהל',
      hint: makeAdmin
        ? u.name + ' יהפוך למנהל ויוכל לפתוח את הפאנל ולשלוט בצ\'אט (לחסום, לנעול, למחוק, ליצור רולים ועוד).'
        : u.name + ' יפסיק להיות מנהל ולא יוכל יותר לפתוח את פאנל המנהלים.',
      input: false,
      confirmText: makeAdmin ? 'עשה מנהל' : 'הסר ניהול',
      danger: !makeAdmin,
    });
    if (val === null) return;
    const res = await adminRequest('set_admin', { userId: u.id, admin: makeAdmin });
    if (!res.ok) return toast(res.error || 'לא הצלחתי');
    toast(makeAdmin ? u.name + ' הוא עכשיו מנהל 👑' : 'הרשאת המנהל של ' + u.name + ' הוסרה');
    refreshAdminData();
  }

  function renderAdminRoles() {
    const list = $('#admin-roles-list');
    if (!list) return;
    list.innerHTML = '';
    $('#admin-roles-summary').textContent = state.roles.length
      ? state.roles.length + ' רולים' + (state.roles.length >= 24 ? ' (הגעתם למקסימום)' : '')
      : '';
    if (!state.roles.length) {
      list.appendChild(el('div', 'adm-empty', 'עוד אין רולים - לחצו על "צור רול חדש" כדי להתחיל'));
      return;
    }
    for (const role of state.roles) {
      let holders = 0;
      for (const key of Object.keys(state.userRoles)) {
        if ((state.userRoles[key] || []).includes(role.id)) holders++;
      }
      const row = el('div', 'adm-role');
      row.style.setProperty('--rc', role.color);
      const preview = el('div', 'adm-role-preview');
      preview.appendChild(roleChip(role, true));
      const meta = el('div', 'adm-role-meta', holders === 1 ? 'משויך למשתמש אחד' : 'משויך ל-' + holders + ' משתמשים');
      const info = el('div', 'adm-role-info');
      info.append(preview, meta);
      const actions = el('div', 'adm-actions');
      actions.append(
        admBtn('ערוך', ICONS.pencil, () => openRoleModal(role)),
        admBtn('מחק', ICONS.trash, () => adminDeleteRole(role), 'danger')
      );
      row.append(info, actions);
      list.appendChild(row);
    }
  }

  function openRoleModal(role) {
    adminState.roleEditing = role ? { id: role.id } : { id: null };
    $('#role-modal-title').textContent = role ? 'עריכת רול' : 'רול חדש';
    $('#role-name').value = role ? role.name : '';
    $('#role-icon').value = role ? role.icon : '';
    const color = role && /^#[0-9a-fA-F]{6}$/.test(role.color) ? role.color : NEON_COLORS[0];
    $('#role-color').value = color;
    state.roleEditColor = color;
    buildRoleColors();
    updateRolePreview();
    $('#role-modal').classList.remove('hidden');
    $('#role-name').focus();
  }

  function closeRoleModal() {
    const m = $('#role-modal');
    if (m) m.classList.add('hidden');
    adminState.roleEditing = null;
  }

  function buildRoleColors() {
    const wrap = $('#role-colors');
    if (!wrap) return;
    wrap.innerHTML = '';
    const current = (state.roleEditColor || '').toLowerCase();
    for (const c of NEON_COLORS) {
      const dot = el('button', 'role-color-dot' + (c === current ? ' active' : ''));
      dot.type = 'button';
      dot.style.setProperty('--rc', c);
      dot.title = c;
      dot.addEventListener('click', () => {
        state.roleEditColor = c;
        $('#role-color').value = c;
        buildRoleColors();
        updateRolePreview();
      });
      wrap.appendChild(dot);
    }
  }

  function updateRolePreview() {
    const chip = $('#role-preview');
    if (!chip) return;
    const name = $('#role-name').value.trim() || 'רול';
    const icon = Array.from($('#role-icon').value.trim()).slice(0, 3).join('') || '⭐';
    const color = $('#role-color').value || NEON_COLORS[0];
    state.roleEditColor = color;
    chip.style.setProperty('--rc', color);
    chip.innerHTML = '';
    chip.append(el('span', 'role-ico', icon), el('span', 'role-name', name));
  }

  async function saveRoleModal() {
    const editing = adminState.roleEditing;
    const name = $('#role-name').value.trim();
    const icon = $('#role-icon').value.trim();
    const color = $('#role-color').value;
    if (name.length < 1 || name.length > 16) return toast('שם הרול צריך להיות בין 1 ל-16 תווים');
    if (!icon) return toast('בחרו אייקון (אימוג\'י) לרול');
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) return toast('צבע הרול לא תקין');
    const params = { name, icon, color };
    let res;
    if (editing && editing.id) {
      res = await adminRequest('role_update', { id: editing.id, ...params });
    } else {
      res = await adminRequest('role_create', params);
    }
    if (!res.ok) return toast(res.error || 'לא הצלחתי לשמור את הרול');
    closeRoleModal();
    toast(editing && editing.id ? 'הרול עודכן' : 'הרול נוצר! ' + icon);
    renderAdminRoles();
  }

  async function adminDeleteRole(role) {
    const val = await openAdminDialog({
      title: 'מחיקת רול',
      hint: 'למחוק את הרול "' + role.name + '"? הוא יוסר מכל המשתמשים שאליהם הוא משויך.',
      input: false,
      confirmText: 'מחק רול',
      danger: true,
    });
    if (val === null) return;
    const res = await adminRequest('role_delete', { id: role.id });
    if (!res.ok) return toast(res.error || 'לא הצלחתי למחוק את הרול');
    toast('הרול נמחק');
    renderAdminRoles();
  }

  function openAssignModal(u) {
    adminState.assignUser = u;
    $('#assign-title').textContent = 'רולים של ' + u.name;
    $('#assign-modal').classList.remove('hidden');
    renderAssignList();
  }

  function closeAssignModal() {
    const m = $('#assign-modal');
    if (m) m.classList.add('hidden');
    adminState.assignUser = null;
  }

  function renderAssignList() {
    const list = $('#assign-list');
    if (!list) return;
    if (!$('#assign-modal') || $('#assign-modal').classList.contains('hidden')) return;
    const user = adminState.assignUser;
    if (!user) return;
    list.innerHTML = '';
    if (!state.roles.length) {
      list.appendChild(el('div', 'adm-empty', 'עוד אין רולים - צרו רול בלשונית "תפקידים"'));
      return;
    }
    const mine = state.userRoles[String(user.id)] || [];
    for (const role of state.roles) {
      const on = mine.includes(role.id);
      const pill = el('button', 'assign-pill' + (on ? ' on' : ''));
      pill.type = 'button';
      pill.append(roleChip(role, true), el('span', 'assign-state', on ? '✓ משויך' : '+ הוסף'));
      pill.addEventListener('click', async () => {
        pill.disabled = true;
        const res = await adminRequest('role_assign', { userId: user.id, roleId: role.id, add: !on });
        pill.disabled = false;
        if (!res.ok) toast(res.error || 'לא הצלחתי');
      });
      list.appendChild(pill);
    }
  }

  function resetOverlays() {
    state.locked = false;
    $('#lock-screen').classList.add('hidden');
    $('#update-lock').classList.add('hidden');
    const adr = adminDialogResolve;
    adminDialogResolve = null;
    $('#admin-dialog').classList.add('hidden');
    if (adr) adr(null);
    closeAdminPanel();
    closeProfile();
    closePollNewModal();
    hideUpdateModal();
    closeRoleModal();
    closeAssignModal();
    hideEmojiPicker();
    closeMoreMenu();
    closeTtlMenu();
    hideMentionPop();
    closeDeleteMsgModal();
    closeReadsModal();
    closeFavoritesModal();
    closeSearchModal();
    closeScheduleModal();
    closeStickerModal();
    cancelEditMessage();
    clearReplyTarget();
    if (readTimer) {
      clearTimeout(readTimer);
      readTimer = null;
    }
    renderComposerBanner();
    closeImageLightbox();
    $('#newver-modal').classList.add('hidden');
    if (state.rec) stopRecording(true);
    notices.queue = [];
    $('#notice-modal').classList.add('hidden');
    for (const cb of adminState.pending.values()) cb({ ok: false, error: 'ההתחברות נותקה' });
    adminState.pending.clear();
    for (const cb of state.pendingProfile.values()) cb({ ok: false, error: 'ההתחברות נותקה' });
    state.pendingProfile.clear();
    updateComposer();
  }

  // ===================== חיווט אירועים =====================

  function bindEvents() {
    $('#tab-login').addEventListener('click', () => setAuthMode('login'));
    $('#tab-register').addEventListener('click', () => setAuthMode('register'));
    $('#auth-form').addEventListener('submit', onAuthSubmit);
    $('#btn-avatar-pick').addEventListener('click', onPickAvatarDraft);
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

    $('#btn-more').addEventListener('click', (ev) => {
      ev.stopPropagation();
      toggleMoreMenu();
    });
    $('#btn-menu-poll').addEventListener('click', () => {
      closeMoreMenu();
      openPollNewModal();
    });
    $('#btn-menu-image').addEventListener('click', () => {
      closeMoreMenu();
      $('#chat-image-input').click();
    });
    $('#btn-menu-file').addEventListener('click', () => {
      closeMoreMenu();
      $('#chat-file-input').click();
    });
    $('#btn-menu-sticker').addEventListener('click', () => {
      closeMoreMenu();
      openStickerModal();
    });
    $('#btn-menu-schedule').addEventListener('click', () => {
      closeMoreMenu();
      openScheduleModal();
    });
    $('#chat-image-input').addEventListener('change', (ev) => {
      const file = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (file) onChatImagePicked(file);
    });
    $('#chat-file-input').addEventListener('change', (ev) => {
      const file = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (file) onChatFilePicked(file);
    });
    $('#btn-newver-ok').addEventListener('click', dismissNewVersionNotice);
    $('#img-modal').addEventListener('click', closeImageLightbox);
    $('#msg-input').addEventListener('input', () => {
      autoResizeInput();
      updateMentionPop();
    });
    $('#msg-input').addEventListener('keydown', (ev) => {
      if (state.mention.open) {
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
          ev.preventDefault();
          const st = state.mention;
          if (st.items.length) {
            st.index = (st.index + (ev.key === 'ArrowDown' ? 1 : -1) + st.items.length) % st.items.length;
            renderMentionPop();
          }
          return;
        }
        if (ev.key === 'Enter' || ev.key === 'Tab') {
          if (!ev.isComposing) {
            ev.preventDefault();
            const u = state.mention.items[state.mention.index];
            if (u) insertMention(u);
            return;
          }
        }
        if (ev.key === 'Escape') {
          ev.preventDefault();
          hideMentionPop();
          return;
        }
      }
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
        ev.preventDefault();
        sendMessage();
      }
    });
    $('#btn-ttl').addEventListener('click', (ev) => {
      ev.stopPropagation();
      toggleTtlMenu();
    });
    $('#banner-cancel').addEventListener('click', onBannerCancel);
    $('#btn-favorites').addEventListener('click', openFavoritesModal);
    $('#btn-search').addEventListener('click', openSearchModal);

    $('#btn-mic').addEventListener('click', () => {
      if (state.rec) stopRecording(false);
      else startRecording();
    });
    $('#btn-rec-cancel').addEventListener('click', () => stopRecording(true));
    $('#btn-rec-send').addEventListener('click', () => stopRecording(false));

    $('#me-btn').addEventListener('click', () => {
      const id = myId();
      if (id > 0) openProfile(id);
    });

    $('#btn-admin-panel').addEventListener('click', () => {
      if (state.locked) return;
      if (!state.ws || state.ws.readyState !== WebSocket.OPEN) return toast('אין חיבור לשרת כרגע');
      state.ws.send(JSON.stringify({ type: 'send', text: 'Panel' }));
    });

    $('#btn-poll-add-opt').addEventListener('click', () => addPollOptionRow(''));
    $('#btn-poll-create').addEventListener('click', submitPollCreate);
    $('#btn-poll-cancel').addEventListener('click', closePollNewModal);
    $('#btn-poll-x').addEventListener('click', closePollNewModal);
    document.querySelector('#poll-modal .modal-backdrop').addEventListener('click', closePollNewModal);

    $('#btn-profile-close').addEventListener('click', closeProfile);
    document.querySelector('#profile-modal .modal-backdrop').addEventListener('click', closeProfile);
    $('#btn-profile-edit').addEventListener('click', startProfileEdit);
    $('#btn-profile-cancel').addEventListener('click', renderProfile);
    $('#btn-profile-save').addEventListener('click', saveProfileEdit);
    $('#btn-profile-avatar-pick').addEventListener('click', onPickProfileAvatar);

    $('#btn-update-ok').addEventListener('click', hideUpdateModal);

    $('#btn-theme').addEventListener('click', openTheme);
    $('#btn-theme-close').addEventListener('click', closeTheme);
    document.querySelector('#theme-modal .modal-backdrop').addEventListener('click', closeTheme);

    $('#btn-bamba').addEventListener('click', () => {
      const active = getBg().type === 'preset' && getBg().id === 'bamba';
      if (active) {
        setBackground({ type: 'preset', id: 'default' });
        toast('מצב במבה כובה');
      } else {
        setBackground({ type: 'preset', id: 'bamba' });
        toast('מצב במבה הופעל! 🥜');
      }
    });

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
    $('#btn-admin-update').addEventListener('click', adminUpdateAll);
    $('#btn-admin-upd-publish').addEventListener('click', adminPublishUpdate);
    $('#btn-admin-upd-clear').addEventListener('click', adminClearUpdate);
    $('#admin-upd-url').value = DEFAULT_UPDATE_URL;
    $('#btn-do-update').addEventListener('click', startAppUpdate);
    $('#btn-update-install').addEventListener('click', startAppUpdate);
    $('#btn-update-lock-clear').addEventListener('click', adminClearUpdate);
    if (window.desktop && typeof window.desktop.onUpdateProgress === 'function') {
      window.desktop.onUpdateProgress(onUpdateProgress);
    }
    $('#btn-admin-role-new').addEventListener('click', () => openRoleModal(null));

    $('#btn-role-x').addEventListener('click', closeRoleModal);
    $('#btn-role-cancel').addEventListener('click', closeRoleModal);
    $('#btn-role-save').addEventListener('click', saveRoleModal);
    document.querySelector('#role-modal .modal-backdrop').addEventListener('click', closeRoleModal);
    $('#role-name').addEventListener('input', updateRolePreview);
    $('#role-icon').addEventListener('input', updateRolePreview);
    $('#role-color').addEventListener('input', () => {
      state.roleEditColor = $('#role-color').value;
      buildRoleColors();
      updateRolePreview();
    });

    $('#btn-assign-x').addEventListener('click', closeAssignModal);
    $('#btn-assign-done').addEventListener('click', closeAssignModal);
    document.querySelector('#assign-modal .modal-backdrop').addEventListener('click', closeAssignModal);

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

    $('#btn-del-x').addEventListener('click', closeDeleteMsgModal);
    $('#btn-del-cancel').addEventListener('click', closeDeleteMsgModal);
    $('#btn-del-all').addEventListener('click', () => confirmDeleteMsg('all'));
    $('#btn-del-me').addEventListener('click', () => confirmDeleteMsg('me'));
    document.querySelector('#del-msg-modal .modal-backdrop').addEventListener('click', closeDeleteMsgModal);

    $('#btn-reads-x').addEventListener('click', closeReadsModal);
    document.querySelector('#reads-modal .modal-backdrop').addEventListener('click', closeReadsModal);

    $('#btn-favorites-x').addEventListener('click', closeFavoritesModal);
    document.querySelector('#favorites-modal .modal-backdrop').addEventListener('click', closeFavoritesModal);

    $('#btn-search-x').addEventListener('click', closeSearchModal);
    document.querySelector('#search-modal .modal-backdrop').addEventListener('click', closeSearchModal);
    $('#btn-search-run').addEventListener('click', runSearch);
    $('#btn-search-clear').addEventListener('click', clearSearch);
    $('#search-query').addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing) {
        ev.preventDefault();
        runSearch();
      }
    });

    $('#btn-sched-x').addEventListener('click', closeScheduleModal);
    document.querySelector('#schedule-modal .modal-backdrop').addEventListener('click', closeScheduleModal);
    $('#btn-sched-add').addEventListener('click', submitSchedule);
    $('#sched-text').addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
        ev.preventDefault();
        submitSchedule();
      }
    });

    $('#btn-sticker-x').addEventListener('click', closeStickerModal);
    document.querySelector('#sticker-modal .modal-backdrop').addEventListener('click', closeStickerModal);

    document.addEventListener('click', (ev) => {
      const picker = $('#emoji-picker');
      if (!picker.classList.contains('hidden') && !picker.contains(ev.target)) hideEmojiPicker();
      const menu = $('#more-menu');
      if (!menu.classList.contains('hidden') && !ev.target.closest('.more-wrap')) closeMoreMenu();
      const ttlMenu = $('#ttl-menu');
      if (ttlMenu && !ttlMenu.classList.contains('hidden') && !ev.target.closest('.ttl-wrap')) closeTtlMenu();
      const mpop = $('#mention-pop');
      if (mpop && !mpop.classList.contains('hidden') && !mpop.contains(ev.target) && ev.target !== $('#msg-input')) hideMentionPop();
    });

    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape') return;
      if (!$('#admin-dialog').classList.contains('hidden')) return closeAdminDialog(null);
      if (updateLockActive()) return;
      if (!$('#img-modal').classList.contains('hidden')) return closeImageLightbox();
      if (!$('#del-msg-modal').classList.contains('hidden')) return closeDeleteMsgModal();
      if (!$('#reads-modal').classList.contains('hidden')) return closeReadsModal();
      if (!$('#favorites-modal').classList.contains('hidden')) return closeFavoritesModal();
      if (!$('#search-modal').classList.contains('hidden')) return closeSearchModal();
      if (!$('#schedule-modal').classList.contains('hidden')) return closeScheduleModal();
      if (!$('#sticker-modal').classList.contains('hidden')) return closeStickerModal();
      if (state.mention.open) return hideMentionPop();
      if (!$('#more-menu').classList.contains('hidden')) return closeMoreMenu();
      if (!$('#ttl-menu').classList.contains('hidden')) return closeTtlMenu();
      if (!$('#emoji-picker').classList.contains('hidden')) return hideEmojiPicker();
      if (!$('#notice-modal').classList.contains('hidden')) return dismissNotice();
      if (!$('#update-modal').classList.contains('hidden')) return hideUpdateModal();
      if (!$('#role-modal').classList.contains('hidden')) return closeRoleModal();
      if (!$('#assign-modal').classList.contains('hidden')) return closeAssignModal();
      if (!$('#poll-modal').classList.contains('hidden')) return closePollNewModal();
      if (!$('#profile-modal').classList.contains('hidden')) return closeProfile();
      if (!$('#admin-panel').classList.contains('hidden')) return closeAdminPanel();
      closeTheme();
    });

    $('#new-msg-btn').addEventListener('click', () => {
      hideNewMsgBtn();
      scrollToBottom(false);
    });
    $('#messages').addEventListener('scroll', () => {
      hideEmojiPicker();
      if (isNearBottom()) hideNewMsgBtn();
      scheduleReads();
    });
    window.addEventListener('focus', scheduleReads);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) scheduleReads();
    });
  }

  // ===================== הפעלה =====================

  function boot() {
    buildSwatches();
    applyBackground();
    buildTtlMenu();
    renderTtlButton();
    bindEvents();
    $('#server-url').value = state.server;
    $('#custom-color').value = '#1b1f3b';

    if (state.session && state.session.token && state.session.user) {
      enterChat();
    } else {
      showAuthScreen();
    }
    checkAppVersionNotice();
  }

  boot();
})();
