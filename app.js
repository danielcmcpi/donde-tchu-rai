/* Donde Tchu rai — Frontend PWA (zero segredos no código) */
(() => {
  'use strict';

  const STORAGE_KEYS = {
    endpoint: 'dtr_endpoint',
    token: 'dtr_token',
    theme: 'dtr_theme',
    readerSize: 'dtr_reader_size',
    dictCache: 'dtr_dict_cache'
  };

  const MAX_REC_SEC = 90;
  const MAX_B64_CHARS = 3800000;
  const THEMES = ['light', 'dark', 'sepia'];
  const THEME_COLORS = { light: '#E4E6E1', dark: '#121821', sepia: '#E7DEC7' };
  const THEME_LABELS = { light: 'CLARO', dark: 'ESCURO', sepia: 'SÉPIA' };
  const VALID_TABS = ['hud', 'interview', 'reader', 'sources', 'videos', 'report'];

  const CURATED_VIDEOS = [
    {
      title: 'Pronúncia técnica e clareza em inglês acadêmico',
      desc: 'Técnicas de ritmo, entonação e redução de hesitação em falas técnicas.',
      query: 'academic interview english speaking tips pronunciation'
    },
    {
      title: 'Shadowing para destravar fluência em 4 semanas',
      desc: 'Treino diário de repetição imediata para naturalidade na fala.',
      query: 'english shadowing practice intermediate academic'
    },
    {
      title: 'Vocabulário de Terras Raras e Minerais Críticos (EN)',
      desc: 'Explicações em inglês sobre cadeia de suprimentos, ímãs e geopolítica.',
      query: 'rare earth elements critical minerals supply chain explained'
    },
    {
      title: 'Como responder perguntas difíceis em entrevistas técnicas',
      desc: 'Estruturas curtas (contexto, argumento e limite) para arguições.',
      query: 'how to answer hard interview questions english structure'
    },
    {
      title: 'Pronúncia de termos de Geologia, Mineração e Sustentabilidade',
      desc: 'Estudos de caso sobre mineração, água, rejeitos e transição energética.',
      query: 'critical minerals mining sustainability environmental impacts'
    }
  ];

  const state = {
    endpoint: '',
    token: '',
    theme: 'dark',
    readerSize: 18,
    activeTab: 'hud',
    settings: { dailyGoalMin: 30, currentWeek: 1, theme: 'dark' },
    sources: [],
    marks: { highlights: [], focusTerms: [] },
    report: { todayMinutes: 0, dailyGoalMin: 30, avgScore: 0, totalSessions: 0, recommendation: '', recent: [] },
    readerTexts: [],
    activeDocId: null,
    readerLang: 'en',
    readerMode: 'dict',
    // Modo leitura paginado
    bookOpen: false,
    bookPage: 0,
    bookTotalPages: 1,
    bookStride: 0,
    suppressClickUntil: 0,
    // Dicionário
    dictCache: {},
    activeDictEntry: null,
    // Entrevista
    currentQuestion: null,
    askedQuestions: [],
    history: [],
    sessionScores: [],
    sessionNotes: [],
    // Timer de estudo
    timerSec: 0,
    timerRunning: false,
    timerInterval: null,
    // Gravação e reprodução
    mediaRecorder: null,
    mediaStream: null,
    audioChunks: [],
    recSeconds: 0,
    recInterval: null,
    isRecording: false,
    audioPlayer: null,
    lastObjectUrl: null,
    lastAudioPayload: null,
    lastSpokenText: ''
  };

  const $ = (id) => document.getElementById(id);

  function on(id, event, handler) {
    const el = $(id);
    if (el) el.addEventListener(event, handler);
  }

  /* ==================== INICIALIZAÇÃO ==================== */
  document.addEventListener('DOMContentLoaded', () => {
    registerServiceWorker();
    loadLocalPrefs();
    applyTheme(state.theme);
    applyReaderSize(state.readerSize);
    renderCuratedVideos();
    bindEvents();
    updateEndpointBadge();

    if (!$('rd-book-btn') || !$('book-overlay')) {
      showToast('Atualize o index.html no GitHub e recarregue (Ctrl+Shift+R).');
    }

    if (state.endpoint && state.token) {
      enterApp();
    } else {
      showAuth();
    }
  });

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  function loadLocalPrefs() {
    state.endpoint = localStorage.getItem(STORAGE_KEYS.endpoint) || '';
    state.token = sessionStorage.getItem(STORAGE_KEYS.token) || localStorage.getItem(STORAGE_KEYS.token) || '';
    const savedTheme = localStorage.getItem(STORAGE_KEYS.theme);
    if (THEMES.includes(savedTheme)) state.theme = savedTheme;
    const savedSize = Number(localStorage.getItem(STORAGE_KEYS.readerSize) || '18');
    if (savedSize >= 14 && savedSize <= 30) state.readerSize = savedSize;
    try {
      state.dictCache = JSON.parse(localStorage.getItem(STORAGE_KEYS.dictCache) || '{}');
    } catch {
      state.dictCache = {};
    }
  }

  /* ==================== UTILITÁRIOS UI ==================== */
  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3600);
  }

  function setBusy(btn, busy, labelBusy) {
    if (!btn) return;
    if (busy) {
      btn.dataset.origLabel = btn.textContent;
      if (labelBusy) btn.textContent = labelBusy;
      btn.disabled = true;
    } else {
      if (btn.dataset.origLabel) btn.textContent = btn.dataset.origLabel;
      btn.disabled = false;
    }
  }

  function applyTheme(theme) {
    state.theme = THEMES.includes(theme) ? theme : 'dark';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem(STORAGE_KEYS.theme, state.theme);
    const meta = $('meta-theme-color');
    if (meta) meta.setAttribute('content', THEME_COLORS[state.theme]);
    const btn = $('hud-theme-btn');
    if (btn) btn.textContent = THEME_LABELS[state.theme];
    const bBtn = $('book-theme-btn');
    if (bBtn) bBtn.textContent = THEME_LABELS[state.theme];
  }

  function applyReaderSize(size) {
    state.readerSize = Math.max(14, Math.min(30, size));
    document.documentElement.style.setProperty('--reader-size', state.readerSize + 'px');
    localStorage.setItem(STORAGE_KEYS.readerSize, String(state.readerSize));
    if (state.bookOpen) {
      requestAnimationFrame(() => layoutBookPages(true));
    }
  }

  function formatMMSS(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return m + ':' + s;
  }

  function clearChildren(el) {
    if (!el) return;
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function elText(tag, text, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = text;
    return node;
  }

  /* ==================== HISTÓRICO DE NAVEGAÇÃO (VOLTAR NATIVO) ==================== */
  function buildHash(nav) {
    if (nav.dictOpen) {
      return '#' + nav.tab + (nav.bookOpen ? '-book' : '') + '-dict';
    }
    if (nav.bookOpen) return '#reader-book';
    return '#' + nav.tab;
  }

  function pushNavState(next) {
    const cur = history.state;
    if (
      cur && cur.dtr &&
      cur.tab === next.tab &&
      Boolean(cur.bookOpen) === Boolean(next.bookOpen) &&
      Boolean(cur.dictOpen) === Boolean(next.dictOpen)
    ) {
      return;
    }
    history.pushState({ dtr: true, tab: next.tab, bookOpen: Boolean(next.bookOpen), dictOpen: Boolean(next.dictOpen) }, '', buildHash(next));
  }

  function replaceNavState(next) {
    history.replaceState({ dtr: true, tab: next.tab, bookOpen: Boolean(next.bookOpen), dictOpen: Boolean(next.dictOpen) }, '', buildHash(next));
  }

  function handlePopState(event) {
    const authScreen = $('auth-screen');
    if (!state.token || (authScreen && authScreen.hidden === false)) {
      return;
    }
    const st = event.state;
    if (!st || !st.dtr) {
      return;
    }
    const targetTab = VALID_TABS.includes(st.tab) ? st.tab : 'hud';
    const wantBook = Boolean(st.bookOpen) && targetTab === 'reader' && Boolean(getActiveDoc());
    const wantDict = Boolean(st.dictOpen) && Boolean(state.activeDictEntry);

    applyTabUI(targetTab);

    if (wantBook && !state.bookOpen) {
      openBookModeUI();
    } else if (!wantBook && state.bookOpen) {
      closeBookModeUI();
    }

    if (!wantDict) {
      closeDictPopoverUI();
    }
  }

  /* ==================== API PROXY (APPS SCRIPT) ==================== */
  function isValidEndpoint(url) {
    return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.trim());
  }

  async function apiCall(action, payload = {}, skipAuth = false) {
    if (!state.endpoint) throw new Error('Configure a URL do servidor primeiro.');
    const body = JSON.stringify({
      action,
      token: skipAuth ? '' : state.token,
      payload
    });
    const res = await fetch(state.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body
    });
    if (!res.ok) throw new Error('Falha de rede HTTP ' + res.status);
    const data = await res.json();
    if (data.unauthorized) {
      lockSession('Sessão expirada. Digite o PIN novamente.', false);
      throw new Error('Sessão expirada.');
    }
    if (!data.ok) {
      throw new Error(data.error || 'Erro desconhecido no servidor.');
    }
    return data;
  }

  /* ==================== AUTENTICAÇÃO E URL DO SERVIDOR ==================== */
  function showAuth(msg) {
    closeBookModeUI();
    closeDictPopoverUI();
    const shell = $('app-shell');
    const auth = $('auth-screen');
    if (shell) shell.hidden = true;
    if (auth) auth.hidden = false;
    const pin = $('auth-pin');
    if (pin) pin.value = '';
    const err = $('auth-error');
    if (err) {
      if (msg) {
        err.textContent = msg;
        err.hidden = false;
      } else {
        err.hidden = true;
      }
    }
    updateEndpointBadge();
  }

  function updateEndpointBadge(forceOpen) {
    const badge = $('auth-endpoint-status');
    const wrap = $('auth-endpoint-wrap');
    const toggle = $('auth-toggle-url');
    const input = $('auth-endpoint');
    if (!badge || !wrap || !input) return;

    if (state.endpoint) {
      badge.textContent = 'SERVIDOR: CONFIGURADO';
      badge.classList.add('badge-gold');
      input.value = state.endpoint;
      wrap.hidden = forceOpen ? false : true;
    } else {
      badge.textContent = 'SERVIDOR: NÃO CONFIGURADO';
      badge.classList.remove('badge-gold');
      wrap.hidden = false;
    }

    if (toggle) {
      toggle.textContent = wrap.hidden ? (state.endpoint ? 'Editar URL' : 'Configurar URL') : 'Fechar';
    }
  }

  function saveEndpointValue(raw) {
    const url = String(raw || '').trim();
    if (!url) {
      showAuth('Cole a URL do Web App antes de salvar.');
      return false;
    }
    if (!isValidEndpoint(url)) {
      showAuth('URL inválida. Ela deve começar com https://script.google.com/macros/s/ e terminar em /exec.');
      return false;
    }
    state.endpoint = url;
    localStorage.setItem(STORAGE_KEYS.endpoint, url);
    const err = $('auth-error');
    if (err) err.hidden = true;
    updateEndpointBadge(false);
    showToast('URL do servidor salva neste aparelho.');
    return true;
  }

  async function pasteEndpointFromClipboard() {
    const input = $('auth-endpoint');
    const wrap = $('auth-endpoint-wrap');
    if (wrap) wrap.hidden = false;

    if (!navigator.clipboard || !navigator.clipboard.readText) {
      if (input) {
        input.focus();
        input.select();
      }
      showToast('Segure dentro do campo acima e toque em Colar.');
      return;
    }
    try {
      const text = String((await navigator.clipboard.readText()) || '').trim();
      if (!text) {
        showToast('Área de transferência vazia.');
        return;
      }
      if (input) input.value = text;
      saveEndpointValue(text);
    } catch {
      if (input) {
        input.focus();
        input.select();
      }
      showToast('Permissão de leitura negada. Segure no campo e toque em Colar.');
    }
  }

  async function handleLogin() {
    const wrap = $('auth-endpoint-wrap');
    const input = $('auth-endpoint');
    const typedUrl = input ? input.value.trim() : '';

    if (!state.endpoint || (wrap && !wrap.hidden && typedUrl && typedUrl !== state.endpoint)) {
      if (!saveEndpointValue(typedUrl)) return;
    }
    if (!state.endpoint) {
      updateEndpointBadge(true);
      showAuth('Cole a URL do Web App antes de entrar.');
      return;
    }

    const pinEl = $('auth-pin');
    const pin = pinEl ? pinEl.value.trim() : '';
    if (!/^\d{6}$/.test(pin)) {
      showAuth('Digite um PIN numérico de 6 dígitos.');
      return;
    }

    const btn = $('auth-submit');
    setBusy(btn, true, 'VALIDANDO...');
    const err = $('auth-error');
    if (err) err.hidden = true;
    try {
      const data = await apiCall('auth', { pin }, true);
      state.token = data.token;
      localStorage.setItem(STORAGE_KEYS.token, data.token);
      if (pinEl) pinEl.value = '';
      await enterApp();
    } catch (e) {
      showAuth(e.message);
    } finally {
      setBusy(btn, false);
    }
  }

  async function lockSession(msg, notifyServer = true) {
    stopRecording(true);
    stopSpeaking();
    stopTimer();
    closeBookModeUI();
    closeDictPopoverUI();

    if (state.lastObjectUrl) {
      URL.revokeObjectURL(state.lastObjectUrl);
      state.lastObjectUrl = null;
    }
    state.audioPlayer = null;
    state.lastAudioPayload = null;
    state.lastSpokenText = '';

    const oldToken = state.token;
    if (notifyServer && oldToken && state.endpoint) {
      try {
        await fetch(state.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'logout', token: oldToken, payload: {} })
        });
      } catch {}
    }

    state.token = '';
    state.sources = [];
    state.readerTexts = [];
    state.activeDocId = null;
    state.marks = { highlights: [], focusTerms: [] };
    state.dictCache = {};
    state.currentQuestion = null;
    state.askedQuestions = [];
    state.history = [];
    state.sessionScores = [];
    state.sessionNotes = [];

    const angleSel = $('iv-angle-select');
    if (angleSel) angleSel.value = 'random';

    localStorage.removeItem(STORAGE_KEYS.token);
    sessionStorage.removeItem(STORAGE_KEYS.token);
    localStorage.removeItem(STORAGE_KEYS.dictCache);

    const ttsNote = $('iv-tts-note');
    if (ttsNote) {
      ttsNote.textContent = '';
      ttsNote.hidden = true;
    }

    clearReaderView();
    history.replaceState({ dtr: false }, '', '#auth');
    showAuth(msg || 'Sessão encerrada e cache local limpo.');
  }

  async function enterApp() {
    const auth = $('auth-screen');
    const shell = $('app-shell');
    if (auth) auth.hidden = true;
    if (shell) shell.hidden = false;
    applyTabUI('hud');
    replaceNavState({ tab: 'hud', bookOpen: false, dictOpen: false });
    try {
      const data = await apiCall('bootstrap');
      state.settings = data.settings || state.settings;
      state.sources = data.sources || [];
      state.marks = data.marks || { highlights: [], focusTerms: [] };
      state.report = data.report || state.report;
      if (state.settings.theme) applyTheme(state.settings.theme);
      renderAll();
      loadReaderList(true);
      showToast('Conectado ao servidor seguro.');
    } catch (e) {
      if (state.token) showToast(e.message);
    }
  }

  /* ==================== CRONÔMETRO ==================== */
  function toggleTimer() {
    if (state.timerRunning) {
      stopTimer();
    } else {
      startTimer();
    }
  }

  function startTimer() {
    if (state.timerRunning) return;
    state.timerRunning = true;
    const toggle = $('hud-timer-toggle');
    if (toggle) toggle.classList.add('active-opt');
    state.timerInterval = setInterval(() => {
      state.timerSec++;
      const t = $('hud-timer');
      if (t) t.textContent = formatMMSS(state.timerSec);
    }, 1000);
  }

  function stopTimer() {
    state.timerRunning = false;
    clearInterval(state.timerInterval);
    state.timerInterval = null;
    const toggle = $('hud-timer-toggle');
    if (toggle) toggle.classList.remove('active-opt');
  }

  /* ==================== RENDERIZAÇÃO GERAL ==================== */
  function applyTabUI(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.hidden = p.id !== 'tab-' + tabName;
    });
    window.scrollTo({ top: 0 });
    if (tabName === 'report') refreshReport();
    if (tabName === 'reader' && !state.readerTexts.length) loadReaderList(true);
  }

  function switchTab(tabName) {
    if (!VALID_TABS.includes(tabName)) return;
    const pop = $('dict-popover');
    if (state.activeTab === tabName && !state.bookOpen && (!pop || pop.hidden)) return;
    closeDictPopoverUI();
    if (state.bookOpen) closeBookModeUI();
    applyTabUI(tabName);
    pushNavState({ tab: tabName, bookOpen: false, dictOpen: false });
  }

  function renderAll() {
    renderHud();
    renderSources();
    renderFocusTerms();
    renderHighlights();
    renderReport();
  }

  function renderHud() {
    const rep = state.report;
    const goal = Number(state.settings.dailyGoalMin || rep.dailyGoalMin || 30);
    const today = Number(rep.todayMinutes || 0);
    const pct = Math.max(0, Math.min(100, Math.round((today / Math.max(1, goal)) * 100)));

    $('hud-week').textContent = 'S' + (state.settings.currentWeek || 1);
    $('iv-week-label').textContent = String(state.settings.currentWeek || 1);
    $('hud-goal-bar').style.width = pct + '%';
    $('hud-goal-text').textContent = today + ' / ' + goal + ' min';

    $('stat-today').textContent = today + ' min';
    $('stat-avg').textContent = rep.avgScore > 0 ? rep.avgScore.toFixed(1) + ' / 10' : '-- / 10';
    $('stat-sessions').textContent = String(rep.totalSessions || 0);
    $('stat-focus-count').textContent = String((state.marks.focusTerms || []).length);
    $('hud-recommendation').textContent = rep.recommendation || 'Conclua sua primeira sessão para calibrar o ritmo.';

    $('hud-goal-input').value = String(goal);
    $('hud-week-select').value = String(state.settings.currentWeek || 1);
  }

  function renderFocusTerms() {
    const container = $('hud-focus-list');
    clearChildren(container);
    const terms = state.marks.focusTerms || [];
    if (!terms.length) {
      container.appendChild(elText('p', 'Nenhum termo marcado ainda.', 'hint'));
      return;
    }
    terms.forEach((term, idx) => {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.appendChild(document.createTextNode(term));
      const del = elText('button', '×', 'chip-del');
      del.type = 'button';
      del.title = 'Remover termo';
      del.addEventListener('click', async () => {
        state.marks.focusTerms.splice(idx, 1);
        renderFocusTerms();
        renderHud();
        await saveMarks();
      });
      chip.appendChild(del);
      container.appendChild(chip);
    });
  }

  /* ==================== FONTES ==================== */
  function renderSources() {
    const list = $('src-list');
    clearChildren(list);
    if (!state.sources.length) {
      list.appendChild(elText('p', 'Nenhuma fonte salva ainda.', 'hint'));
      return;
    }
    state.sources.forEach((src) => {
      const row = document.createElement('div');
      row.className = 'list-item';
      const main = document.createElement('div');
      main.className = 'list-item-main';
      main.appendChild(elText('div', src.title, 'list-item-title'));
      main.appendChild(elText('div', src.chars + ' caracteres', 'hint mono'));
      const btn = elText('button', 'Excluir', 'btn btn-sm btn-danger');
      btn.type = 'button';
      btn.addEventListener('click', async () => {
        try {
          await apiCall('source_delete', { id: src.id });
          state.sources = state.sources.filter((s) => s.id !== src.id);
          renderSources();
          showToast('Fonte removida.');
        } catch (e) {
          showToast(e.message);
        }
      });
      row.appendChild(main);
      row.appendChild(btn);
      list.appendChild(row);
    });
  }

  async function handleSourceFile(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > 500000) {
      showToast('Arquivo grande demais (limite: 500 KB de texto).');
      return;
    }
    const text = await file.text();
    if (!$('src-title').value.trim()) {
      $('src-title').value = file.name.replace(/\.(txt|md)$/i, '');
    }
    $('src-text').value = text.slice(0, 60000);
    showToast('Texto importado. Confira e clique em Salvar na nuvem.');
  }

  async function handleSaveSource() {
    const title = $('src-title').value.trim();
    const text = $('src-text').value.trim();
    if (text.length < 20) {
      showToast('Cole pelo menos 20 caracteres.');
      return;
    }
    const btn = $('src-save-btn');
    setBusy(btn, true, 'SALVANDO...');
    try {
      const data = await apiCall('source_save', { title, text });
      state.sources.unshift(data.source);
      $('src-title').value = '';
      $('src-text').value = '';
      $('src-file').value = '';
      renderSources();
      showToast('Fonte salva no Google Drive privado.');
    } catch (e) {
      showToast(e.message);
    } finally {
      setBusy(btn, false);
    }
  }

  /* ==================== LEITOR ==================== */
  function getActiveDoc() {
    return state.readerTexts.find((d) => d.id === state.activeDocId) || null;
  }

  function clearReaderView() {
    const title = $('rd-title');
    if (title) title.textContent = 'Nenhum texto aberto';
    clearChildren($('rd-keyterms'));
    clearChildren($('rd-body-en'));
    clearChildren($('rd-body-pt'));
    clearChildren($('book-columns'));
    const ptWrap = $('rd-pt-wrap');
    if (ptWrap) ptWrap.hidden = true;
    clearChildren($('rd-doc-select'));
  }

  async function loadReaderList(silent) {
    try {
      const data = await apiCall('reader_list');
      state.readerTexts = data.texts || [];
      renderReaderSelect();
      if (state.readerTexts.length && !state.activeDocId) {
        state.activeDocId = state.readerTexts[0].id;
      }
      renderActiveDoc();
      if (!silent) showToast('Lista de textos atualizada.');
    } catch (e) {
      if (!silent) showToast(e.message);
    }
  }

  async function generateReaderDoc() {
    const topic = $('rd-topic-input').value.trim();
    const level = $('rd-level-select').value;
    const btn = $('rd-gen-btn');
    setBusy(btn, true, 'GERANDO...');
    try {
      const data = await apiCall('reader_generate', { topic, level });
      state.readerTexts.unshift(data.text);
      state.activeDocId = data.text.id;
      state.bookPage = 0;
      renderReaderSelect();
      renderActiveDoc();
      showToast('Novo texto de estudo gerado e salvo.');
    } catch (e) {
      showToast(e.message);
    } finally {
      setBusy(btn, false);
    }
  }

  function renderReaderSelect() {
    const sel = $('rd-doc-select');
    if (!sel) return;
    clearChildren(sel);
    if (!state.readerTexts.length) {
      const opt = elText('option', 'Nenhum texto salvo ainda');
      opt.value = '';
      sel.appendChild(opt);
      return;
    }
    state.readerTexts.forEach((doc) => {
      const opt = elText('option', doc.title);
      opt.value = doc.id;
      if (doc.id === state.activeDocId) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  function renderActiveDoc() {
    const doc = getActiveDoc();
    const enBox = $('rd-body-en');
    const ptBox = $('rd-body-pt');
    const ktBox = $('rd-keyterms');
    if (!enBox || !ptBox || !ktBox) return;
    clearChildren(enBox);
    clearChildren(ptBox);
    clearChildren(ktBox);

    if (!doc) {
      $('rd-title').textContent = 'Nenhum texto aberto';
      enBox.appendChild(elText('p', 'Gere um texto acima para começar a leitura.', 'hint'));
      $('rd-pt-wrap').hidden = true;
      if (state.bookOpen) closeBookModeUI();
      return;
    }

    $('rd-title').textContent = doc.title;

    (doc.keyTerms || []).forEach((kt) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.title = kt.pt || '';
      chip.textContent = kt.term + (kt.pt ? ' → ' + kt.pt : '');
      chip.addEventListener('click', () => addFocusTerm(kt.term));
      ktBox.appendChild(chip);
    });

    const docHighlights = (state.marks.highlights || [])
      .filter((h) => h.docId === doc.id && h.text)
      .map((h) => h.text);

    const paragraphs = String(doc.englishText || '').split(/\n+/).filter(Boolean);
    paragraphs.forEach((pText) => {
      const p = document.createElement('p');
      if (state.readerMode === 'dict') {
        appendDictionarySpans(p, pText);
      } else {
        appendHighlightedText(p, pText, docHighlights);
      }
      enBox.appendChild(p);
    });

    const ptParagraphs = String(doc.portugueseTranslation || '').split(/\n+/).filter(Boolean);
    ptParagraphs.forEach((ptText) => {
      ptBox.appendChild(elText('p', ptText));
    });

    updateReaderLangUI();
    updateReaderModeUI();

    if (state.bookOpen) {
      renderBookContent(true);
    }
  }

  function appendDictionarySpans(parent, paragraph) {
    const tokens = paragraph.split(/([A-Za-zÀ-ÿ'-]+)/);
    tokens.forEach((tok) => {
      if (!tok) return;
      if (/^[A-Za-zÀ-ÿ'-]+$/.test(tok)) {
        const span = document.createElement('span');
        span.className = 'rw';
        span.textContent = tok;
        span.dataset.word = tok;
        span.dataset.sent = paragraph.slice(0, 280);
        attachWordHoldHandlers(span);
        parent.appendChild(span);
      } else {
        parent.appendChild(document.createTextNode(tok));
      }
    });
  }

  function appendHighlightedText(parent, text, highlights) {
    if (!highlights.length) {
      parent.appendChild(document.createTextNode(text));
      return;
    }
    const sorted = [...highlights].sort((a, b) => b.length - a.length);
    let cursor = 0;
    const lower = text.toLowerCase();

    while (cursor < text.length) {
      let bestIdx = -1;
      let bestLen = 0;
      for (const h of sorted) {
        const idx = lower.indexOf(h.toLowerCase(), cursor);
        if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
          bestIdx = idx;
          bestLen = h.length;
        }
      }
      if (bestIdx === -1) {
        parent.appendChild(document.createTextNode(text.slice(cursor)));
        break;
      }
      if (bestIdx > cursor) {
        parent.appendChild(document.createTextNode(text.slice(cursor, bestIdx)));
      }
      const mark = document.createElement('mark');
      mark.className = 'hl';
      mark.textContent = text.slice(bestIdx, bestIdx + bestLen);
      parent.appendChild(mark);
      cursor = bestIdx + bestLen;
    }
  }

  function attachWordHoldHandlers(span) {
    let holdTimer = null;
    let moved = false;
    let startX = 0;
    let startY = 0;

    const cancel = () => {
      clearTimeout(holdTimer);
      holdTimer = null;
      span.classList.remove('rw-holding');
    };

    span.addEventListener('pointerdown', (e) => {
      if (state.readerMode !== 'dict') return;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      if (e.pointerType === 'mouse') {
        return;
      }
      span.classList.add('rw-holding');
      holdTimer = setTimeout(() => {
        span.classList.remove('rw-holding');
        if (!moved) {
          state.suppressClickUntil = Date.now() + 450;
          lookupWord(span.dataset.word, span.dataset.sent);
        }
      }, 400);
    });

    span.addEventListener('pointermove', (e) => {
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
        moved = true;
        cancel();
      }
    });

    span.addEventListener('pointerup', cancel);
    span.addEventListener('pointercancel', cancel);
    span.addEventListener('click', (e) => {
      if (state.readerMode !== 'dict') return;
      if (Date.now() < state.suppressClickUntil) return;
      if (e.pointerType === 'mouse' || e.detail === 1) {
        lookupWord(span.dataset.word, span.dataset.sent);
      }
    });
  }

  function updateReaderLangUI() {
    ['rd-lang-en', 'book-lang-en'].forEach((id) => {
      const node = $(id);
      if (node) node.classList.toggle('active-opt', state.readerLang === 'en');
    });
    ['rd-lang-pt', 'book-lang-pt'].forEach((id) => {
      const node = $(id);
      if (node) node.classList.toggle('active-opt', state.readerLang === 'pt');
    });
    ['rd-lang-both', 'book-lang-both'].forEach((id) => {
      const node = $(id);
      if (node) node.classList.toggle('active-opt', state.readerLang === 'both');
    });

    const en = $('rd-body-en');
    const pt = $('rd-pt-wrap');
    if (en) en.hidden = state.readerLang === 'pt';
    if (pt) pt.hidden = state.readerLang === 'en';
  }

  function updateReaderModeUI() {
    const isDict = state.readerMode === 'dict';
    ['rd-mode-dict', 'book-mode-dict'].forEach((id) => {
      const node = $(id);
      if (node) node.classList.toggle('active-opt', isDict);
    });
    ['rd-mode-hl', 'book-mode-hl'].forEach((id) => {
      const node = $(id);
      if (node) node.classList.toggle('active-opt', !isDict);
    });
    const rdHl = $('rd-hl-btn');
    const bkHl = $('book-hl-btn');
    if (rdHl) rdHl.hidden = isDict;
    if (bkHl) bkHl.hidden = isDict;

    const rdEn = $('rd-body-en');
    if (rdEn) {
      rdEn.classList.toggle('mode-dict', isDict);
      rdEn.classList.toggle('mode-hl', !isDict);
    }
    const bkCols = $('book-columns');
    if (bkCols) {
      bkCols.classList.toggle('mode-dict', isDict);
      bkCols.classList.toggle('mode-hl', !isDict);
    }

    const meta = $('rd-meta');
    if (meta) {
      meta.textContent = isDict
        ? 'Modo Dicionário: segure em uma palavra no celular (ou clique no PC) para traduzir no contexto.'
        : 'Modo Grifar: selecione um trecho normalmente e toque em "Grifar seleção".';
    }
  }

  /* ==================== MODO LEITURA PAGINADO ==================== */
  function openBookMode() {
    if (!$('book-overlay')) {
      showToast('Atualize o index.html no GitHub para ativar o Modo leitura.');
      return;
    }
    if (!getActiveDoc()) {
      showToast('Gere ou selecione um texto antes de abrir o modo leitura.');
      return;
    }
    state.bookPage = 0;
    openBookModeUI();
    pushNavState({ tab: 'reader', bookOpen: true, dictOpen: false });
  }

  function openBookModeUI() {
    const doc = getActiveDoc();
    const ov = $('book-overlay');
    if (!doc || !ov) return;
    state.bookOpen = true;
    document.body.classList.add('book-open');
    ov.hidden = false;
    const mini = $('book-doc-title-mini');
    if (mini) mini.textContent = doc.title;
    renderBookContent(false);
  }

  function requestCloseBookMode() {
    if (history.state && history.state.dtr && history.state.dictOpen) {
      closeDictPopoverUI();
      history.go(-2);
      return;
    }
    if (history.state && history.state.dtr && history.state.bookOpen) {
      history.back();
      return;
    }
    closeBookModeUI();
  }

  function closeBookModeUI() {
    state.bookOpen = false;
    document.body.classList.remove('book-open');
    const ov = $('book-overlay');
    if (ov) ov.hidden = true;
  }

  function renderBookContent(keepRatio) {
    const doc = getActiveDoc();
    const cols = $('book-columns');
    if (!cols) return;
    clearChildren(cols);
    if (!doc) return;

    cols.appendChild(elText('h3', doc.title, 'book-col-title'));

    const docHighlights = (state.marks.highlights || [])
      .filter((h) => h.docId === doc.id && h.text)
      .map((h) => h.text);

    if (state.readerLang === 'en' || state.readerLang === 'both') {
      const enParas = String(doc.englishText || '').split(/\n+/).filter(Boolean);
      enParas.forEach((pText) => {
        const p = document.createElement('p');
        if (state.readerMode === 'dict') {
          appendDictionarySpans(p, pText);
        } else {
          appendHighlightedText(p, pText, docHighlights);
        }
        cols.appendChild(p);
      });
    }

    if (state.readerLang === 'both') {
      const div = document.createElement('div');
      div.className = 'book-pt-divider';
      div.appendChild(elText('span', 'TRADUÇÃO COMPLETA (PT-BR)', 'badge badge-gold'));
      cols.appendChild(div);
    }

    if (state.readerLang === 'pt' || state.readerLang === 'both') {
      const ptParas = String(doc.portugueseTranslation || '').split(/\n+/).filter(Boolean);
      ptParas.forEach((ptText) => {
        cols.appendChild(elText('p', ptText));
      });
    }

    updateReaderLangUI();
    updateReaderModeUI();
    requestAnimationFrame(() => layoutBookPages(keepRatio));
  }

  function layoutBookPages(keepRatio) {
    if (!state.bookOpen) return;
    const vp = $('book-viewport');
    const cols = $('book-columns');
    if (!vp || !cols) return;
    const w = Math.floor(vp.getBoundingClientRect().width);
    const h = Math.floor(vp.getBoundingClientRect().height);
    if (w < 80 || h < 80) return;

    const oldRatio = state.bookTotalPages > 1 ? state.bookPage / (state.bookTotalPages - 1) : 0;
    const gap = window.innerWidth <= 640 ? 24 : 36;

    cols.style.transition = 'none';
    cols.style.width = w + 'px';
    cols.style.height = h + 'px';
    cols.style.columnWidth = w + 'px';
    cols.style.columnGap = gap + 'px';
    cols.style.transform = 'translateX(0px)';
    vp.scrollLeft = 0;

    const totalScroll = cols.scrollWidth;
    const stride = w + gap;
    const total = Math.max(1, Math.ceil((totalScroll - 6) / stride));

    state.bookStride = stride;
    state.bookTotalPages = total;

    const nextPage = keepRatio
      ? Math.round(oldRatio * (total - 1))
      : Math.min(state.bookPage, total - 1);
    state.bookPage = Math.max(0, Math.min(total - 1, nextPage));

    cols.style.transform = 'translateX(-' + (state.bookPage * stride) + 'px)';
    updateBookFooterUI();

    requestAnimationFrame(() => {
      cols.style.transition = 'transform 0.22s ease';
    });
  }

  function goBookPage(target) {
    if (!state.bookOpen) return;
    const clamped = Math.max(0, Math.min(state.bookTotalPages - 1, target));
    if (clamped === state.bookPage) return;
    const pop = $('dict-popover');
    if (pop && !pop.hidden) {
      requestCloseDict();
    }
    state.bookPage = clamped;
    const vp = $('book-viewport');
    const cols = $('book-columns');
    if (vp) vp.scrollLeft = 0;
    if (cols) cols.style.transform = 'translateX(-' + (state.bookPage * state.bookStride) + 'px)';
    updateBookFooterUI();
  }

  function updateBookFooterUI() {
    const cur = state.bookPage + 1;
    const total = Math.max(1, state.bookTotalPages);
    const pct = total > 1 ? Math.round((cur / total) * 100) : 100;
    const label = $('book-page-label');
    const fill = $('book-progress-fill');
    if (label) label.textContent = 'Página ' + cur + ' / ' + total;
    if (fill) fill.style.width = pct + '%';

    const atStart = state.bookPage <= 0;
    const atEnd = state.bookPage >= total - 1;
    ['book-prev-btn', 'book-prev-edge'].forEach((id) => {
      const b = $(id);
      if (b) b.disabled = atStart;
    });
    ['book-next-btn', 'book-next-edge'].forEach((id) => {
      const b = $(id);
      if (b) b.disabled = atEnd;
    });
  }

  function bindBookSwipe() {
    const stage = $('book-stage');
    if (!stage) return;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let tracking = false;

    stage.addEventListener('touchstart', (e) => {
      if (!state.bookOpen || state.readerMode !== 'dict' || e.touches.length !== 1) {
        tracking = false;
        return;
      }
      const x = e.touches[0].clientX;
      if (x <= 28 || x >= window.innerWidth - 28) {
        tracking = false;
        return;
      }
      startX = x;
      startY = e.touches[0].clientY;
      startTime = Date.now();
      tracking = true;
    }, { passive: true });

    stage.addEventListener('touchend', (e) => {
      if (!tracking || !e.changedTouches.length) return;
      tracking = false;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      const dt = Date.now() - startTime;
      if (dt < 750 && Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        state.suppressClickUntil = Date.now() + 450;
        if (dx < 0) goBookPage(state.bookPage + 1);
        else goBookPage(state.bookPage - 1);
      }
    }, { passive: true });
  }

  /* ==================== DICIONÁRIO ==================== */
  async function lookupWord(rawWord, context) {
    const word = String(rawWord || '').replace(/^[^A-Za-zÀ-ÿ]+|[^A-Za-zÀ-ÿ]+$/g, '');
    if (!word) return;
    const key = word.toLowerCase();
    const pop = $('dict-popover');
    if (!pop) return;
    const wasHidden = pop.hidden;

    $('dict-word').textContent = word;
    $('dict-ipa').textContent = '';
    $('dict-pt').textContent = 'Buscando tradução contextual...';
    $('dict-tip').textContent = '';
    pop.hidden = false;

    if (wasHidden) {
      pushNavState({ tab: state.activeTab, bookOpen: state.bookOpen, dictOpen: true });
    }

    if (state.dictCache[key]) {
      renderDictEntry(state.dictCache[key]);
      return;
    }

    try {
      const data = await apiCall('dict_lookup', { word, context });
      const entry = data.entry || { word, pt: 'Sem tradução retornada', ipa: '', tip: '' };
      state.dictCache[key] = entry;
      localStorage.setItem(STORAGE_KEYS.dictCache, JSON.stringify(state.dictCache));
      renderDictEntry(entry);
    } catch (e) {
      $('dict-pt').textContent = 'Erro: ' + e.message;
    }
  }

  function renderDictEntry(entry) {
    state.activeDictEntry = entry;
    $('dict-word').textContent = entry.word || '';
    $('dict-ipa').textContent = entry.ipa ? ' ' + entry.ipa : '';
    $('dict-pt').textContent = entry.pt || '';
    $('dict-tip').textContent = entry.tip || '';
  }

  function requestCloseDict() {
    if (history.state && history.state.dtr && history.state.dictOpen) {
      history.back();
      return;
    }
    closeDictPopoverUI();
  }

  function closeDictPopoverUI() {
    const pop = $('dict-popover');
    if (pop) pop.hidden = true;
    state.activeDictEntry = null;
  }

  async function addFocusTerm(term) {
    const clean = String(term || '').trim();
    if (!clean) return;
    const list = state.marks.focusTerms || [];
    if (!list.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      list.push(clean);
      state.marks.focusTerms = list;
      renderFocusTerms();
      renderHud();
      await saveMarks();
      showToast('"' + clean + '" adicionado à próxima entrevista.');
    } else {
      showToast('Termo já está na fila.');
    }
  }

  async function addHighlight(selectedText) {
    const clean = String(selectedText || '').trim().slice(0, 320);
    if (clean.length < 2) {
      showToast('Selecione primeiro um trecho no texto em inglês.');
      return;
    }
    state.marks.highlights = state.marks.highlights || [];
    state.marks.highlights.unshift({
      id: 'hl_' + Date.now(),
      docId: state.activeDocId || '',
      text: clean,
      createdAt: new Date().toISOString()
    });
    window.getSelection().removeAllRanges();
    renderHighlights();
    renderActiveDoc();
    await saveMarks();
    showToast('Trecho grifado e sincronizado.');
  }

  function renderHighlights() {
    const list = $('rd-hl-list');
    clearChildren(list);
    const items = state.marks.highlights || [];
    if (!items.length) {
      list.appendChild(elText('p', 'Nenhum trecho grifado ainda.', 'hint'));
      return;
    }
    items.forEach((h, idx) => {
      const row = document.createElement('div');
      row.className = 'list-item';
      const main = document.createElement('div');
      main.className = 'list-item-main';
      main.appendChild(elText('div', '“' + h.text + '”', 'list-item-title'));
      const actions = document.createElement('div');
      actions.className = 'btn-row';
      const btnFocus = elText('button', 'Cobrar na entrevista', 'btn btn-sm btn-gold');
      btnFocus.type = 'button';
      btnFocus.addEventListener('click', () => addFocusTerm(h.text.slice(0, 60)));
      const btnDel = elText('button', 'Excluir', 'btn btn-sm btn-danger');
      btnDel.type = 'button';
      btnDel.addEventListener('click', async () => {
        state.marks.highlights.splice(idx, 1);
        renderHighlights();
        renderActiveDoc();
        await saveMarks();
      });
      actions.appendChild(btnFocus);
      actions.appendChild(btnDel);
      row.appendChild(main);
      row.appendChild(actions);
      list.appendChild(row);
    });
  }

  async function saveMarks() {
    try {
      await apiCall('marks_save', {
        highlights: state.marks.highlights || [],
        focusTerms: state.marks.focusTerms || []
      });
    } catch (e) {
      showToast('Falha ao sincronizar marcações: ' + e.message);
    }
  }

  /* ==================== ÁUDIO (TTS GEMINI + FALLBACK NAVEGADOR) ==================== */
  function stopSpeaking() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (state.audioPlayer) {
      try {
        state.audioPlayer.pause();
        state.audioPlayer.currentTime = 0;
      } catch {}
    }
  }

  function showTtsNote(msg) {
    const note = $('iv-tts-note');
    if (!note) return;
    if (msg) {
      note.textContent = msg;
      note.hidden = false;
    } else {
      note.textContent = '';
      note.hidden = true;
    }
  }

  function playServerAudioOrFallback(audioPayload, text) {
    stopSpeaking();
    state.lastAudioPayload = audioPayload || null;
    state.lastSpokenText = text || '';
    const badge = $('iv-tts-badge');

    if (audioPayload && !audioPayload.fallbackTts && audioPayload.audioBase64) {
      try {
        if (state.lastObjectUrl) {
          URL.revokeObjectURL(state.lastObjectUrl);
          state.lastObjectUrl = null;
        }
        const mime = String(audioPayload.mimeType || 'audio/wav');
        let srcUrl = '';
        if (mime.toLowerCase().includes('pcm') || mime.toLowerCase().includes('l16')) {
          const rateMatch = mime.match(/rate=(\d+)/i);
          const rate = rateMatch ? Number(rateMatch[1]) : 24000;
          const wavBlob = pcmBase64ToWavBlob(audioPayload.audioBase64, rate);
          srcUrl = URL.createObjectURL(wavBlob);
          state.lastObjectUrl = srcUrl;
        } else {
          srcUrl = 'data:' + mime + ';base64,' + audioPayload.audioBase64;
        }

        const player = new Audio(srcUrl);
        state.audioPlayer = player;
        if (badge) {
          badge.textContent = 'VOZ: GEMINI';
          badge.classList.add('badge-gold');
        }
        showTtsNote('');

        player.onerror = () => {
          if (badge) {
            badge.textContent = 'VOZ: NAVEGADOR';
            badge.classList.remove('badge-gold');
          }
          showTtsNote('Falha ao decodificar o áudio do Gemini. Usando voz do navegador.');
          speakBrowser(text);
        };

        player.play().catch((err) => {
          if (err && err.name === 'NotAllowedError') {
            if (badge) {
              badge.textContent = 'VOZ: GEMINI (REOUVIR)';
              badge.classList.add('badge-gold');
            }
            showTtsNote('Áudio do Gemini pronto! Toque em "Reouvir (EN)" para reproduzir.');
            return;
          }
          if (badge) {
            badge.textContent = 'VOZ: NAVEGADOR';
            badge.classList.remove('badge-gold');
          }
          showTtsNote('Erro ao reproduzir áudio do Gemini. Usando voz do navegador.');
          speakBrowser(text);
        });
        return;
      } catch {
        // segue para fallback abaixo
      }
    }

    if (badge) {
      badge.textContent = 'VOZ: NAVEGADOR';
      badge.classList.remove('badge-gold');
    }
    if (audioPayload && audioPayload.reason) {
      showTtsNote('Voz do Gemini indisponível (' + audioPayload.reason + '). Usando voz do navegador.');
    } else {
      showTtsNote('Usando voz do navegador. Configure GEMINI_TTS_MODEL no Apps Script para ativar a voz do Gemini.');
    }
    speakBrowser(text);
  }

  function speakBrowser(text) {
    if (!text || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = 0.94;
    const voices = window.speechSynthesis.getVoices();
    const enVoice = voices.find((v) => /^en-US/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang));
    if (enVoice) utter.voice = enVoice;
    window.speechSynthesis.speak(utter);
  }

  function pcmBase64ToWavBlob(base64, sampleRate) {
    const raw = atob(base64);
    const dataLen = raw.length;
    const buffer = new ArrayBuffer(44 + dataLen);
    const view = new DataView(buffer);
    const writeStr = (offset, s) => {
      for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataLen, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataLen, true);
    for (let i = 0; i < dataLen; i++) view.setUint8(44 + i, raw.charCodeAt(i));
    return new Blob([buffer], { type: 'audio/wav' });
  }

  /* ==================== ENTREVISTA & GRAVAÇÃO ==================== */
  async function startInterviewQuestion() {
    stopSpeaking();
    showTtsNote('');
    const btn = $('iv-start-btn');
    const angle = $('iv-angle-select') ? $('iv-angle-select').value : 'random';
    setBusy(btn, true, 'GERANDO...');
    try {
      const data = await apiCall('interview_start', {
        week: state.settings.currentWeek || 1,
        angle,
        avoidQuestions: state.askedQuestions.slice(-15)
      });
      const q = data.question || {};
      state.currentQuestion = q.question || '';
      if (state.currentQuestion) {
        state.askedQuestions.push(state.currentQuestion);
        if (state.askedQuestions.length > 25) state.askedQuestions = state.askedQuestions.slice(-25);
      }
      $('iv-focus-tag').textContent = q.focusTag || 'ENTREVISTA';
      $('iv-question-text').textContent = state.currentQuestion;
      $('iv-hint-text').textContent = q.hintPt ? 'Dica: ' + q.hintPt : '';
      $('iv-question-card').hidden = false;
      $('iv-rec-btn').disabled = false;
      $('iv-rec-status').textContent = 'Pronto para gravar (até 90 s).';
      $('iv-rec-timer').textContent = '00:00 / 01:30';
      startTimer();
      playServerAudioOrFallback(data.audio, state.currentQuestion);
    } catch (e) {
      showToast(e.message);
    } finally {
      setBusy(btn, false);
    }
  }

  function pickAudioMime() {
    if (!window.MediaRecorder) return '';
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  }

  async function toggleRecording() {
    if (state.isRecording) {
      stopRecording(false);
      return;
    }
    if (!state.currentQuestion) {
      showToast('Clique em Nova pergunta primeiro.');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      showToast('Gravação indisponível neste navegador. Use o envio por texto.');
      return;
    }
    stopSpeaking();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickAudioMime();
      const opts = mime ? { mimeType: mime, audioBitsPerSecond: 24000 } : { audioBitsPerSecond: 24000 };
      const recorder = new MediaRecorder(stream, opts);
      state.mediaStream = stream;
      state.mediaRecorder = recorder;
      state.audioChunks = [];
      state.recSeconds = 0;
      state.isRecording = true;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) state.audioChunks.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (state.audioChunks.length && !recorder._cancelled) {
          const blob = new Blob(state.audioChunks, { type: mime || 'audio/webm' });
          sendAudioBlob(blob, mime || 'audio/webm');
        }
      };

      recorder.start();
      $('iv-rec-btn').classList.add('recording');
      $('iv-rec-btn').textContent = 'PARAR E ENVIAR';
      $('iv-rec-status').textContent = 'Gravando... toque novamente para enviar.';
      state.recInterval = setInterval(() => {
        state.recSeconds++;
        $('iv-rec-timer').textContent = formatMMSS(state.recSeconds) + ' / 01:30';
        if (state.recSeconds >= MAX_REC_SEC) {
          stopRecording(false);
        }
      }, 1000);
    } catch {
      showToast('Permissão de microfone negada ou indisponível.');
    }
  }

  function stopRecording(cancel) {
    clearInterval(state.recInterval);
    state.recInterval = null;
    state.isRecording = false;
    const btn = $('iv-rec-btn');
    if (btn) {
      btn.classList.remove('recording');
      btn.textContent = 'FALAR / ENVIAR';
    }
    if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
      state.mediaRecorder._cancelled = Boolean(cancel);
      state.mediaRecorder.stop();
    }
    if (cancel && state.mediaStream) {
      state.mediaStream.getTracks().forEach((t) => t.stop());
    }
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '');
        resolve(res.split(',')[1] || '');
      };
      reader.onerror = () => reject(new Error('Falha ao ler áudio.'));
      reader.readAsDataURL(blob);
    });
  }

  async function sendAudioBlob(blob, mime) {
    $('iv-rec-status').textContent = 'Compactando e enviando ao Gemini...';
    $('iv-rec-btn').disabled = true;
    try {
      const b64 = await blobToBase64(blob);
      if (b64.length > MAX_B64_CHARS) {
        showToast('Áudio ficou pesado demais. Grave uma resposta mais curta.');
        $('iv-rec-status').textContent = 'Tente gravar uma resposta até 60–90 s.';
        return;
      }
      await submitInterviewTurn({ audioBase64: b64, audioMime: mime });
    } catch (e) {
      showToast(e.message);
      $('iv-rec-status').textContent = 'Erro ao enviar áudio.';
    } finally {
      $('iv-rec-btn').disabled = !state.currentQuestion;
    }
  }

  async function sendTextFallback() {
    const text = $('iv-text-fallback').value.trim();
    if (!state.currentQuestion) {
      showToast('Gere uma pergunta primeiro.');
      return;
    }
    if (text.length < 3) {
      showToast('Escreva sua resposta em inglês.');
      return;
    }
    const btn = $('iv-send-text-btn');
    setBusy(btn, true, 'ENVIANDO...');
    try {
      await submitInterviewTurn({ textFallback: text });
      $('iv-text-fallback').value = '';
    } catch (e) {
      showToast(e.message);
    } finally {
      setBusy(btn, false);
    }
  }

  async function submitInterviewTurn(media) {
    const data = await apiCall('interview_turn', {
      ...media,
      history: state.history.slice(-6),
      currentQuestion: state.currentQuestion,
      week: state.settings.currentWeek || 1
    });

    const t = data.turn || {};
    const prevQ = state.currentQuestion;
    state.history.push({ q: prevQ, a: t.transcript || media.textFallback || '' });
    if (t.scores) state.sessionScores.push(t.scores);
    if (t.correctionPt) state.sessionNotes.push(String(t.correctionPt).slice(0, 120));

    $('iv-turn-count').textContent = String(state.history.length);
    $('iv-finish-btn').disabled = state.history.length === 0;
    $('iv-transcript').textContent = t.transcript || media.textFallback || '—';
    $('iv-reply').textContent = t.reply || '—';
    $('iv-correction').textContent = t.correctionPt || '—';
    $('iv-natural').textContent = t.naturalVersion || '—';

    const sRow = $('iv-scores-row');
    clearChildren(sRow);
    const sc = t.scores || {};
    [
      ['NOTA', sc.overall],
      ['PRONÚNCIA', sc.pronunciation],
      ['GRAMÁTICA', sc.grammar],
      ['CLAREZA', sc.clarity],
      ['TÉCNICO', sc.technical]
    ].forEach(([label, val], i) => {
      const b = elText('span', label + ': ' + (val != null ? Number(val).toFixed(1) : '--'), i === 0 ? 'badge badge-gold' : 'badge');
      sRow.appendChild(b);
    });
    $('iv-feedback-card').hidden = false;

    renderSessionHistory();

    if (t.nextQuestion) {
      state.currentQuestion = t.nextQuestion;
      state.askedQuestions.push(t.nextQuestion);
      if (state.askedQuestions.length > 25) state.askedQuestions = state.askedQuestions.slice(-25);
      $('iv-question-text').textContent = t.nextQuestion;
      $('iv-hint-text').textContent = 'Pergunta de continuação baseada na sua resposta.';
    }
    $('iv-rec-status').textContent = 'Feedback recebido! Grave a próxima resposta.';
    $('iv-rec-timer').textContent = '00:00 / 01:30';

    const spoken = [t.reply || '', t.nextQuestion || ''].join(' ').trim();
    playServerAudioOrFallback(data.audio, spoken);
  }

  function renderSessionHistory() {
    const list = $('iv-history-list');
    clearChildren(list);
    state.history.slice().reverse().forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'inner-card';
      row.appendChild(elText('div', 'P: ' + item.q, 'hint'));
      row.appendChild(elText('div', 'R' + (state.history.length - idx) + ': ' + item.a, 'fb-text'));
      list.appendChild(row);
    });
  }

  async function finishInterviewSession() {
    if (!state.sessionScores.length) {
      showToast('Complete ao menos um turno antes de salvar.');
      return;
    }
    const avg = (field) => {
      const vals = state.sessionScores.map((s) => Number(s[field] || 0));
      return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
    };
    const minutes = Math.max(1, Math.round(state.timerSec / 60));
    const payload = {
      week: state.settings.currentWeek || 1,
      minutes,
      scores: {
        overall: avg('overall'),
        pronunciation: avg('pronunciation'),
        grammar: avg('grammar'),
        clarity: avg('clarity'),
        technical: avg('technical')
      },
      notes: state.sessionNotes.slice(-2).join(' | ').slice(0, 290)
    };

    const btn = $('iv-finish-btn');
    setBusy(btn, true, 'SALVANDO...');
    try {
      const data = await apiCall('session_finish', payload);
      state.report = data.report;
      state.history = [];
      state.sessionScores = [];
      state.sessionNotes = [];
      state.timerSec = 0;
      $('hud-timer').textContent = '00:00';
      stopTimer();
      $('iv-turn-count').textContent = '0';
      $('iv-finish-btn').disabled = true;
      renderAll();
      showToast('Sessão salva! Nota média: ' + payload.scores.overall.toFixed(1) + '/10.');
    } catch (e) {
      showToast(e.message);
    } finally {
      setBusy(btn, false);
    }
  }

  /* ==================== VÍDEOS YOUTUBE ==================== */
  function openYouTubeSearch(query) {
    const clean = String(query || '').trim();
    if (!clean) return;
    const url = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(clean);
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function renderCuratedVideos() {
    const list = $('vid-list');
    clearChildren(list);
    CURATED_VIDEOS.forEach((v) => {
      const row = document.createElement('div');
      row.className = 'list-item';
      const main = document.createElement('div');
      main.className = 'list-item-main';
      main.appendChild(elText('div', v.title, 'list-item-title'));
      main.appendChild(elText('div', v.desc, 'hint'));
      const btn = elText('button', 'Abrir no YouTube ↗', 'btn btn-sm btn-primary');
      btn.type = 'button';
      btn.addEventListener('click', () => openYouTubeSearch(v.query));
      row.appendChild(main);
      row.appendChild(btn);
      list.appendChild(row);
    });
  }

  /* ==================== RELATÓRIO ==================== */
  async function refreshReport() {
    try {
      const data = await apiCall('report_get');
      state.report = data.report;
      renderHud();
      renderReport();
    } catch (e) {
      showToast(e.message);
    }
  }

  function renderReport() {
    const rep = state.report;
    $('rep-today').textContent = (rep.todayMinutes || 0) + ' min';
    $('rep-goal').textContent = (rep.dailyGoalMin || 30) + ' min';
    $('rep-avg').textContent = rep.avgScore > 0 ? rep.avgScore.toFixed(1) + ' / 10' : '-- / 10';
    $('rep-total').textContent = String(rep.totalSessions || 0);
    $('rep-rec').textContent = rep.recommendation || '';

    const tbody = $('rep-tbody');
    clearChildren(tbody);
    const rows = rep.recent || [];
    if (!rows.length) {
      const tr = document.createElement('tr');
      const td = elText('td', 'Nenhuma sessão salva ainda.');
      td.colSpan = 5;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }
    rows.forEach((r) => {
      const tr = document.createElement('tr');
      tr.appendChild(elText('td', r.date, 'mono'));
      tr.appendChild(elText('td', 'S' + r.week, 'mono'));
      tr.appendChild(elText('td', String(r.minutes), 'mono'));
      tr.appendChild(elText('td', Number(r.score || 0).toFixed(1), 'mono'));
      tr.appendChild(elText('td', r.notes || '—'));
      tbody.appendChild(tr);
    });
  }

  /* ==================== EVENTOS ==================== */
  async function cycleTheme() {
    const next = THEMES[(THEMES.indexOf(state.theme) + 1) % THEMES.length];
    applyTheme(next);
    try {
      await apiCall('settings_save', { theme: next });
      state.settings.theme = next;
    } catch {}
  }

  function setReaderLang(lang) {
    state.readerLang = lang;
    updateReaderLangUI();
    if (state.bookOpen) {
      state.bookPage = 0;
      renderBookContent(false);
    }
  }

  function setReaderMode(mode) {
    state.readerMode = mode;
    const pop = $('dict-popover');
    if (mode === 'hl' && pop && !pop.hidden) {
      requestCloseDict();
    }
    renderActiveDoc();
  }

  function bindEvents() {
    window.addEventListener('popstate', handlePopState);

    window.addEventListener('keydown', (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const pop = $('dict-popover');
      if (e.key === 'Escape') {
        if (pop && !pop.hidden) requestCloseDict();
        else if (state.bookOpen) requestCloseBookMode();
      } else if (state.bookOpen && e.key === 'ArrowRight') {
        goBookPage(state.bookPage + 1);
      } else if (state.bookOpen && e.key === 'ArrowLeft') {
        goBookPage(state.bookPage - 1);
      }
    });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      if (!state.bookOpen) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => layoutBookPages(true), 120);
    });

    // Auth e URL do servidor
    on('auth-toggle-url', 'click', () => {
      const wrap = $('auth-endpoint-wrap');
      const toggle = $('auth-toggle-url');
      if (!wrap) return;
      wrap.hidden = !wrap.hidden;
      if (toggle) {
        toggle.textContent = wrap.hidden ? (state.endpoint ? 'Editar URL' : 'Configurar URL') : 'Fechar';
      }
      if (!wrap.hidden && $('auth-endpoint')) {
        $('auth-endpoint').focus();
      }
    });
    on('auth-paste-url', 'click', pasteEndpointFromClipboard);
    on('auth-save-url', 'click', () => {
      const input = $('auth-endpoint');
      saveEndpointValue(input ? input.value : '');
    });
    on('auth-clear-url', 'click', () => {
      state.endpoint = '';
      localStorage.removeItem(STORAGE_KEYS.endpoint);
      if ($('auth-endpoint')) $('auth-endpoint').value = '';
      updateEndpointBadge(true);
      showToast('URL removida deste navegador.');
    });
    on('auth-keypad', 'click', (e) => {
      const key = e.target.dataset && e.target.dataset.key;
      if (!key) return;
      const input = $('auth-pin');
      if (!input) return;
      if (key === 'clear') input.value = '';
      else if (key === 'back') input.value = input.value.slice(0, -1);
      else if (input.value.length < 6) input.value += key;
    });
    on('auth-pin', 'keydown', (e) => {
      if (e.key === 'Enter') handleLogin();
    });
    on('auth-submit', 'click', handleLogin);

    // Header HUD
    on('hud-timer-toggle', 'click', toggleTimer);
    on('hud-theme-btn', 'click', cycleTheme);
    on('hud-lock-btn', 'click', () => lockSession());

    // Navegação inferior
    on('nav-tabs', 'click', (e) => {
      const btn = e.target.closest('.tab-btn');
      if (btn && btn.dataset.tab) switchTab(btn.dataset.tab);
    });

    // Painel
    on('btn-go-interview', 'click', () => switchTab('interview'));
    on('btn-go-reader', 'click', () => switchTab('reader'));
    on('hud-save-settings', 'click', async () => {
      const dailyGoalMin = Number($('hud-goal-input').value || 30);
      const currentWeek = Number($('hud-week-select').value || 1);
      try {
        const data = await apiCall('settings_save', { dailyGoalMin, currentWeek });
        state.settings = data.settings;
        state.report.dailyGoalMin = data.settings.dailyGoalMin;
        renderHud();
        showToast('Configuração salva na nuvem.');
      } catch (e) {
        showToast(e.message);
      }
    });

    // Entrevista
    on('iv-start-btn', 'click', startInterviewQuestion);
    on('iv-finish-btn', 'click', finishInterviewSession);
    on('iv-replay-btn', 'click', () => {
      playServerAudioOrFallback(state.lastAudioPayload, state.lastSpokenText || state.currentQuestion);
    });
    on('iv-rec-btn', 'click', toggleRecording);
    on('iv-send-text-btn', 'click', sendTextFallback);

    // Leitor
    on('rd-book-btn', 'click', openBookMode);
    on('rd-gen-btn', 'click', generateReaderDoc);
    on('rd-refresh-btn', 'click', () => loadReaderList(false));
    on('rd-doc-select', 'change', (e) => {
      state.activeDocId = e.target.value;
      state.bookPage = 0;
      renderActiveDoc();
    });
    on('rd-font-dec', 'click', () => applyReaderSize(state.readerSize - 2));
    on('rd-font-inc', 'click', () => applyReaderSize(state.readerSize + 2));
    on('rd-lang-en', 'click', () => setReaderLang('en'));
    on('rd-lang-pt', 'click', () => setReaderLang('pt'));
    on('rd-lang-both', 'click', () => setReaderLang('both'));
    on('rd-mode-dict', 'click', () => setReaderMode('dict'));
    on('rd-mode-hl', 'click', () => setReaderMode('hl'));
    on('rd-hl-btn', 'click', () => addHighlight(window.getSelection().toString()));
    on('rd-body-en', 'contextmenu', (e) => {
      if (state.readerMode === 'dict') e.preventDefault();
    });

    // Modo leitura paginado
    on('book-exit-btn', 'click', requestCloseBookMode);
    on('book-font-dec', 'click', () => applyReaderSize(state.readerSize - 2));
    on('book-font-inc', 'click', () => applyReaderSize(state.readerSize + 2));
    on('book-lang-en', 'click', () => setReaderLang('en'));
    on('book-lang-pt', 'click', () => setReaderLang('pt'));
    on('book-lang-both', 'click', () => setReaderLang('both'));
    on('book-mode-dict', 'click', () => setReaderMode('dict'));
    on('book-mode-hl', 'click', () => setReaderMode('hl'));
    on('book-hl-btn', 'click', () => addHighlight(window.getSelection().toString()));
    on('book-theme-btn', 'click', cycleTheme);
    on('book-prev-btn', 'click', () => goBookPage(state.bookPage - 1));
    on('book-next-btn', 'click', () => goBookPage(state.bookPage + 1));
    on('book-prev-edge', 'click', () => goBookPage(state.bookPage - 1));
    on('book-next-edge', 'click', () => goBookPage(state.bookPage + 1));
    on('book-columns', 'contextmenu', (e) => {
      if (state.readerMode === 'dict') e.preventDefault();
    });
    on('book-viewport', 'scroll', () => {
      const vp = $('book-viewport');
      if (vp && vp.scrollLeft !== 0) vp.scrollLeft = 0;
    });
    bindBookSwipe();

    // Dicionário Popover
    on('dict-close-btn', 'click', requestCloseDict);
    on('dict-speak-btn', 'click', () => {
      if (state.activeDictEntry) speakBrowser(state.activeDictEntry.word);
    });
    on('dict-hl-btn', 'click', () => {
      if (state.activeDictEntry) addHighlight(state.activeDictEntry.word);
    });
    on('dict-focus-btn', 'click', () => {
      if (state.activeDictEntry) addFocusTerm(state.activeDictEntry.word);
    });

    // Fontes
    on('src-file', 'change', handleSourceFile);
    on('src-save-btn', 'click', handleSaveSource);

    // Vídeos
    on('vid-search-btn', 'click', () => openYouTubeSearch($('vid-search-input').value));
    on('vid-search-input', 'keydown', (e) => {
      if (e.key === 'Enter') openYouTubeSearch($('vid-search-input').value);
    });

    // Relatório
    on('rep-refresh-btn', 'click', refreshReport);
  }
})();
