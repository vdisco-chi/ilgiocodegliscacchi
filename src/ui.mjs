// UI: unico modulo che tocca il DOM. Consuma solo l'API di Game.
import { Game } from './game.mjs';
import { LANGS, getDict, detect, isRtl } from './i18n.mjs';

const STORAGE_KEY = 'scacchi_passplay_v1';
const THEME_KEY = 'scacchi_theme_v1';
const LANG_KEY = 'scacchi_lang_v1';

// Preset: etichette via chiavi i18n (contengono la notazione tempo).
const PRESETS = [
  { key: 'preset_bullet', min: 1, inc: 0 },
  { key: 'preset_blitz', min: 3, inc: 2 },
  { key: 'preset_rapid', min: 10, inc: 0 },
  { key: 'preset_1510', min: 15, inc: 10 },
  { key: 'preset_classic', min: 30, inc: 0 },
];

// Entrambi i colori usano gli stessi glifi PIENI: la distinzione bianco/nero
// avviene via CSS (colore riempimento + contorno), così i due lati appaiono
// come un unico set coerente invece di outline (bianchi) vs pieni (neri).
const GLYPH = {
  w: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

// Unico punto di creazione del markup pezzo: scacchiera, catturati, promo.
function pieceHtml(color, type) {
  return GLYPH[color][type];
}

const PIECE_KEY = { q: 'piece_queen', r: 'piece_rook', b: 'piece_bishop', n: 'piece_knight' };
const THEMES = ['foresta', 'minimal', 'blu'];
const DEFAULT_THEME = 'foresta';

// Migrazione tema salvato in localStorage (scacchi_theme_v1).
// Valori v3 validi passano; vecchi valori (legno/verde) e sconosciuti -> foresta.
export function migrateTheme(raw) {
  return THEMES.includes(raw) ? raw : DEFAULT_THEME;
}

// Reason (stringa italiana stabile da Game) -> chiave i18n.
const REASON_KEY = {
  'scaccomatto': 'reason_checkmate',
  'stallo': 'reason_stalemate',
  'triplice ripetizione': 'reason_threefold',
  'materiale insufficiente': 'reason_insufficient',
  'regola delle 50 mosse': 'reason_fifty',
  'tempo scaduto': 'reason_timeout',
  'tempo scaduto (materiale insufficiente): patta': 'reason_timeout_insufficient',
};

// localStorage sicuro (puo' non esistere in modalita' privata).
const store = {
  ok: (() => {
    try {
      const k = '__scacchi_test__';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      return true;
    } catch (e) { return false; }
  })(),
  save(v) { if (this.ok) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(v)); } catch (e) {} } },
  load() { if (!this.ok) return null; try { const s = localStorage.getItem(STORAGE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } },
  clear() { if (this.ok) { try { localStorage.removeItem(STORAGE_KEY); } catch (e) {} } },
  getTheme() { if (!this.ok) return null; try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; } },
  setTheme(t) { if (this.ok) { try { localStorage.setItem(THEME_KEY, t); } catch (e) {} } },
  getLang() { if (!this.ok) return null; try { return localStorage.getItem(LANG_KEY); } catch (e) { return null; } },
  setLang(c) { if (this.ok) { try { localStorage.setItem(LANG_KEY, c); } catch (e) {} } },
};

let game = null;
let selected = null;      // casella selezionata
let legal = [];           // mosse legali (verbose) dalla casella selezionata
let soloMode = false;     // "Gioca da solo": disattiva la rotazione automatica
let audioOn = true;       // effetti sonori (persistiti nelle prefs)
let awaitingResume = false; // partita ripristinata/importata in pausa: attende il primo tocco
let currentTheme = 'foresta'; // tema scacchiera (persistito a parte in localStorage)
let pendingPromo = null;  // {from, to, flags}
let currentLang = 'it';
let dict = getDict('it');
let currentFlip = false;  // orientamento corrente dei pezzi (false = dritti verso il Bianco)
let orientedOnce = false; // true dopo il primo posizionamento (per evitare animazione iniziale)
let els = {};

function $(id) { return document.getElementById(id); }

// ---------------- I18N ----------------

function t(key, vars) {
  let s = (dict && dict[key] != null) ? dict[key] : key;
  if (vars) for (const k in vars) s = s.split('{' + k + '}').join(vars[k]);
  return s;
}

function reasonText(reason) {
  const k = REASON_KEY[reason];
  return k ? t(k) : (reason || '');
}

function applyTranslations() {
  document.title = t('app_title');
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.getAttribute('data-i18n'));
  });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => {
    el.setAttribute('placeholder', t(el.getAttribute('data-i18n-ph')));
  });
}

function setLang(code) {
  currentLang = code;
  dict = getDict(code);
  store.setLang(code);
  document.documentElement.setAttribute('dir', isRtl(code) ? 'rtl' : 'ltr');
  document.documentElement.setAttribute('lang', code);
  applyTranslations();
  if (game) render();
}

function loadLang() {
  const saved = store.getLang();
  const code = saved || detect(typeof navigator !== 'undefined' ? navigator.language : 'it');
  setLang(code);
}

function initLangSelect() {
  els.langSelect.innerHTML = '';
  for (const l of LANGS) {
    const o = document.createElement('option');
    o.value = l.code;
    o.textContent = l.native;
    els.langSelect.appendChild(o);
  }
  els.langSelect.value = currentLang;
  els.langSelect.addEventListener('change', () => setLang(els.langSelect.value));
}

function fmtTime(ms) {
  ms = Math.max(0, ms);
  if (ms < 20000) return (ms / 1000).toFixed(1);
  const s = Math.floor(ms / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function findKing(color) {
  for (const row of '87654321') {
    for (const file of 'abcdefgh') {
      const sq = file + row;
      const p = game.chess.get(sq);
      if (p && p.type === 'k' && p.color === color) return sq;
    }
  }
  return null;
}

// Ordine FISSO delle caselle (a8..h1): il mapping dei click non cambia mai.
// La rotazione verso il giocatore di turno e' puramente visiva (CSS transform).
function boardSquares() {
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];
  const out = [];
  for (const r of ranks) for (const f of files) out.push(f + r);
  return out;
}

// ---------------- AUDIO (campioni pre-renderizzati offline) ----------------

let audioCtx = null;
let samples = null;       // { nome: AudioBuffer }
let samplesPending = false;

// Crea/riprende l'AudioContext e avvia il rendering offline dei campioni.
// DEVE essere chiamata dentro un gesto utente (policy autoplay).
function ensureAudio() {
  if (!audioOn) return null;
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
      renderSamples();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  } catch (e) { return null; }
}

function noiseBuffer(ctx, dur) {
  const len = Math.max(1, Math.ceil(ctx.sampleRate * dur));
  const b = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

// Transiente d'impatto: breve rumore filtrato passa-banda.
function transient(ctx, t0, { dur = 0.02, gain = 0.5, freq = 2000, q = 0.7 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, dur);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(bp).connect(g).connect(ctx.destination);
  src.start(t0); src.stop(t0 + dur);
}

// Corpo risonante legnoso: oscillatori smorzati con lieve calo di intonazione.
function wood(ctx, t0, { freq = 200, dur = 0.12, gain = 0.35, drop = 0.85 } = {}) {
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * drop), t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  const osc2 = ctx.createOscillator();
  osc2.type = 'sine'; osc2.frequency.value = freq * 2.01;
  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(0.0001, t0);
  g2.gain.exponentialRampToValueAtTime(gain * 0.4, t0 + 0.003);
  g2.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.6);
  osc.connect(g).connect(ctx.destination);
  osc2.connect(g2).connect(ctx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
  osc2.start(t0); osc2.stop(t0 + dur + 0.02);
}

// Campanella (promozione): sinusoidi con parziale inarmonica e coda lunga.
function bell(ctx, t0, { freq = 1200, dur = 0.35, gain = 0.22 } = {}) {
  [1, 2.76].forEach((mult, i) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine'; osc.frequency.value = freq * mult;
    const g = ctx.createGain();
    const gg = gain * (i === 0 ? 1 : 0.4);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gg, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  });
}

// Sweep (en passant): rumore attraverso passa-banda in salita.
function sweep(ctx, t0, { dur = 0.14, gain = 0.18, f0 = 500, f1 = 1800 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, dur);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass'; bp.Q.value = 4;
  bp.frequency.setValueAtTime(f0, t0);
  bp.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(bp).connect(g).connect(ctx.destination);
  src.start(t0); src.stop(t0 + dur);
}

// Accento acuto (scacco).
function sine(ctx, t0, { freq = 1500, dur = 0.14, gain = 0.16, type = 'sine' } = {}) {
  const osc = ctx.createOscillator();
  osc.type = type; osc.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

function buildSample(ctx, name) {
  const t0 = 0;
  if (name === 'move') {
    transient(ctx, t0, { dur: 0.02, gain: 0.5, freq: 2600, q: 0.8 });
    wood(ctx, t0, { freq: 210, dur: 0.10, gain: 0.34 });
  } else if (name === 'capture') {
    transient(ctx, t0, { dur: 0.025, gain: 0.6, freq: 1500, q: 0.7 });
    wood(ctx, t0, { freq: 150, dur: 0.16, gain: 0.42 });
    transient(ctx, t0 + 0.035, { dur: 0.02, gain: 0.4, freq: 900 });
    wood(ctx, t0 + 0.035, { freq: 105, dur: 0.14, gain: 0.34 });
  } else if (name === 'castle') {
    transient(ctx, t0, { dur: 0.02, gain: 0.45, freq: 2200 });
    wood(ctx, t0, { freq: 170, dur: 0.09, gain: 0.32 });
    transient(ctx, t0 + 0.10, { dur: 0.02, gain: 0.45, freq: 2000 });
    wood(ctx, t0 + 0.10, { freq: 150, dur: 0.10, gain: 0.32 });
  } else if (name === 'enpassant') {
    transient(ctx, t0, { dur: 0.02, gain: 0.5, freq: 2400 });
    wood(ctx, t0, { freq: 200, dur: 0.09, gain: 0.3 });
    sweep(ctx, t0 + 0.03, { dur: 0.16, gain: 0.16, f0: 500, f1: 1900 });
  } else if (name === 'promote') {
    transient(ctx, t0, { dur: 0.02, gain: 0.45, freq: 2400 });
    wood(ctx, t0, { freq: 210, dur: 0.10, gain: 0.3 });
    bell(ctx, t0 + 0.06, { freq: 1245, dur: 0.4, gain: 0.2 });
  } else if (name === 'check') {
    transient(ctx, t0, { dur: 0.02, gain: 0.5, freq: 3200, q: 1 });
    wood(ctx, t0, { freq: 240, dur: 0.09, gain: 0.28 });
    sine(ctx, t0 + 0.02, { freq: 1660, dur: 0.14, gain: 0.16 });
  } else if (name === 'end') {
    const notes = [[523.25, 0, 0.22], [392.0, 0.22, 0.22], [261.63, 0.44, 0.4]];
    for (const [f, at, d] of notes) {
      transient(ctx, at, { dur: 0.02, gain: 0.25, freq: f * 3 });
      wood(ctx, at, { freq: f, dur: d, gain: 0.26, drop: 0.98 });
    }
  }
}

function renderSamples() {
  if (samples || samplesPending) return;
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OAC) { samples = {}; return; }
  const sr = (audioCtx && audioCtx.sampleRate) || 44100;
  const DUR = { move: 0.16, capture: 0.26, castle: 0.26, enpassant: 0.26, promote: 0.5, check: 0.22, end: 0.9 };
  samplesPending = true;
  const out = {};
  const jobs = Object.keys(DUR).map((name) => {
    try {
      const ctx = new OAC(1, Math.max(1, Math.ceil(sr * DUR[name])), sr);
      buildSample(ctx, name);
      return ctx.startRendering().then((buf) => { out[name] = buf; });
    } catch (e) { return Promise.resolve(); }
  });
  Promise.all(jobs)
    .then(() => { samples = out; samplesPending = false; })
    .catch(() => { samples = {}; samplesPending = false; });
}

function playSound(type) {
  const ctx = ensureAudio();
  if (!ctx || !samples) return; // se i campioni non sono ancora pronti, salta
  const buf = samples[type] || samples.move;
  if (!buf) return;
  try {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.9;
    src.connect(g).connect(ctx.destination);
    src.start();
  } catch (e) {}
}

// Sceglie il suono in base a SAN, stato e flag della mossa (chess.js).
function soundForMove(san, state, flags) {
  flags = flags || '';
  if (state.result) return 'end';
  if (state.inCheck) return 'check';
  if (san && san.indexOf('=') !== -1) return 'promote';
  if (flags.indexOf('e') !== -1) return 'enpassant';
  if (san && san.indexOf('O-O') !== -1) return 'castle';
  if (flags.indexOf('c') !== -1 || (san && san.indexOf('x') !== -1)) return 'capture';
  return 'move';
}

// ---------------- TEMI ----------------

function applyTheme(t) {
  if (!THEMES.includes(t)) t = DEFAULT_THEME;
  currentTheme = t;
  // Il tema di default (foresta) e' la palette :root: nessun data-theme.
  if (t === DEFAULT_THEME) document.body.removeAttribute('data-theme');
  else document.body.setAttribute('data-theme', t);
  document.querySelectorAll('.theme-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.theme === t);
  });
}

function loadTheme() {
  const t = migrateTheme(store.getTheme());
  applyTheme(t);
  store.setTheme(t); // consolida l'eventuale migrazione dei vecchi valori
}

// ---------------- SETUP SCREEN ----------------

function initSetup() {
  els.presets.innerHTML = '';
  PRESETS.forEach((p) => {
    const b = document.createElement('button');
    b.className = 'preset-btn';
    b.dataset.i18n = p.key;
    b.textContent = t(p.key);
    b.addEventListener('click', () => {
      els.customMin.value = p.min;
      els.customInc.value = p.inc;
      document.querySelectorAll('.preset-btn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
    });
    els.presets.appendChild(b);
  });
  els.customMin.value = 5;
  els.customInc.value = 0;

  els.themes.querySelectorAll('.theme-btn').forEach((b) => {
    b.addEventListener('click', () => { applyTheme(b.dataset.theme); store.setTheme(currentTheme); });
  });

  els.btnStart.addEventListener('click', () => {
    startGame(readTimeControl());
  });

  els.btnResume.addEventListener('click', () => {
    const saved = store.load();
    if (saved) resumeGame(saved);
  });

  els.btnImport.addEventListener('click', onImportPgn);

  refreshResume();
}

function readTimeControl() {
  const min = Math.max(0, parseFloat(els.customMin.value) || 0);
  const inc = Math.max(0, parseFloat(els.customInc.value) || 0);
  const initialMs = Math.max(1000, Math.round(min * 60000)) || 60000;
  return { initialMs, incrementMs: Math.round(inc * 1000) };
}

function refreshResume() {
  const saved = store.load();
  els.btnResume.style.display = saved ? '' : 'none';
}

function onImportPgn() {
  const text = (els.pgnInput.value || '').trim();
  els.importError.textContent = '';
  if (!text) { els.importError.textContent = t('err_pgn_empty'); return; }
  let g;
  try {
    g = Game.fromPgn(text, { timeControl: readTimeControl(), prefs: { soloMode, audio: audioOn } });
  } catch (e) {
    els.importError.textContent = t('err_pgn_invalid');
    return;
  }
  disposeGame();
  game = g;
  els.pgnInput.value = '';
  enterGame({ paused: true });
}

// ---------------- GAME LIFECYCLE ----------------

function startGame(timeControl) {
  disposeGame();
  ensureAudio(); // avvia il rendering dei campioni durante il gesto utente
  game = new Game({ timeControl, prefs: { soloMode, audio: audioOn } });
  enterGame({ paused: false });
}

function resumeGame(saved) {
  disposeGame();
  game = Game.restore(saved);
  enterGame({ paused: true });
}

// Transizione comune verso la schermata di gioco.
function enterGame({ paused = false } = {}) {
  selected = null; legal = []; pendingPromo = null;
  orientedOnce = false; // nessuna animazione al primo posizionamento
  // sincronizza le preferenze UI con quelle del gioco caricato
  soloMode = !!(game.prefs && game.prefs.soloMode);
  audioOn = !(game.prefs && game.prefs.audio === false);
  els.toggleSolo.checked = soloMode;
  els.toggleAudio.checked = audioOn;

  game.clock.onTick(() => { updateClocks(); if (game.checkTime()) render(); });
  els.setupScreen.style.display = 'none';
  els.gameScreen.style.display = 'grid';

  awaitingResume = paused && !game.result;
  setOverlay(awaitingResume);
  setDrawer(false); // il drawer parte sempre chiuso

  autoSave();
  resizeBoard();
  render();
}

function setOverlay(show) {
  els.resumeOverlay.classList.toggle('show', !!show);
}

// Apre/chiude il drawer mobile (su desktop e' display:contents, innocuo).
function setDrawer(open) {
  els.drawer.classList.toggle('open', !!open);
  els.drawerTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function doResume() {
  if (!awaitingResume || !game) return;
  awaitingResume = false;
  setOverlay(false);
  ensureAudio();
  game.clock.resume();
  autoSave();
  render();
}

function disposeGame() {
  if (game && game.clock) game.clock.dispose();
}

// Torna alla schermata iniziale (setup), fermando il gioco corrente.
function showSetup() {
  disposeGame();
  game = null;
  awaitingResume = false;
  setOverlay(false);
  setDrawer(false);
  els.gameScreen.style.display = 'none';
  els.setupScreen.style.display = '';
  refreshResume();
}

function autoSave() {
  if (game) store.save(game.serialize());
}

// ---------------- MOVE INPUT ----------------

function onBoardClick(e) {
  const cell = e.target.closest('.sq');
  if (!cell) return;
  handleSquare(cell.dataset.square);
}

function handleSquare(sq) {
  if (!game || game.result || awaitingResume) return;
  ensureAudio();
  const turn = game.state().turn;
  const piece = game.chess.get(sq);

  if (selected) {
    if (sq === selected) { clearSelection(); render(); return; }
    const mv = legal.find((m) => m.to === sq);
    if (mv) {
      if (mv.promotion) { openPromotion(selected, sq, mv.flags); return; }
      doMove(selected, sq, undefined, mv.flags);
      return;
    }
    if (piece && piece.color === turn) { selectSquare(sq); render(); return; }
    clearSelection(); render(); return;
  }
  if (piece && piece.color === turn) { selectSquare(sq); render(); }
}

function selectSquare(sq) {
  selected = sq;
  legal = game.legalMoves(sq);
}

function clearSelection() { selected = null; legal = []; }

function doMove(from, to, promotion, flags) {
  const r = game.move({ from, to, promotion });
  if (r.ok) {
    playSound(soundForMove(r.san, r.state, flags));
    clearSelection();
    autoSave();
    render({ animate: true });
  } else {
    clearSelection();
    render();
  }
}

// ---------------- PROMOTION MODAL ----------------

function openPromotion(from, to, flags) {
  pendingPromo = { from, to, flags };
  const turn = game.state().turn;
  els.promoChoices.innerHTML = '';
  ['q', 'r', 'b', 'n'].forEach((p) => {
    const b = document.createElement('button');
    b.className = 'promo-choice';
    b.innerHTML = `<span class="glyph ${turn === 'w' ? 'wp' : 'bp'}">${pieceHtml(turn, p)}</span><span class="promo-name">${t(PIECE_KEY[p])}</span>`;
    b.addEventListener('click', () => {
      const pp = pendingPromo; pendingPromo = null;
      els.promoModal.style.display = 'none';
      doMove(pp.from, pp.to, p, pp.flags);
    });
    els.promoChoices.appendChild(b);
  });
  els.promoModal.style.display = 'flex';
}

// ---------------- RENDER ----------------

function render(opts) {
  if (!game) return;
  const animate = !!(opts && opts.animate);
  const s = game.state();
  renderBoard(s);
  applyOrientation(animate);
  updateClocks();
  renderCaptured(s);
  renderHistory(s);
  renderStatus(s);
}

// Flip dei soli pezzi verso il giocatore di turno: griglia, gutter e coordinate
// restano fissi (prospettiva Bianco); ruotano solo i glifi via classe CSS
// pieces-flipped sul contenitore. Anima solo quando serve; niente animazione al
// primo posizionamento / ripristino (la giravolta iniziale viene soppressa).
function applyOrientation(animate) {
  const flip = !!(game && !soloMode && game.state().turn === 'b');
  if (orientedOnce && flip === currentFlip) return;
  const wrap = els.boardWrap;
  const noAnim = !animate || !orientedOnce;
  if (noAnim) {
    wrap.classList.add('no-anim');
    wrap.classList.toggle('pieces-flipped', flip);
    void wrap.offsetWidth; // forza reflow, poi riabilita le transizioni
    wrap.classList.remove('no-anim');
  } else {
    wrap.classList.toggle('pieces-flipped', flip);
  }
  currentFlip = flip;
  orientedOnce = true;
}

function renderBoard(s) {
  const checkColor = s.inCheck && !s.result ? s.turn : null;
  const kingSq = checkColor ? findKing(checkColor) : null;
  const destSet = new Map(legal.map((m) => [m.to, m]));
  // Ultima mossa (storico verbose di chess.js): caselle from/to evidenziate.
  // Regge undo (storico si accorcia) e import PGN (storico popolato).
  const verbose = game.chess.history({ verbose: true });
  const lastMove = verbose.length ? verbose[verbose.length - 1] : null;
  const squares = boardSquares();
  const frag = document.createDocumentFragment();
  for (const sq of squares) {
    const file = sq.charCodeAt(0) - 97;
    const rank = parseInt(sq[1], 10);
    const dark = (file + rank) % 2 === 0;
    const cell = document.createElement('div');
    cell.className = 'sq ' + (dark ? 'dark' : 'light');
    cell.dataset.square = sq;
    if (lastMove && (sq === lastMove.from || sq === lastMove.to)) cell.classList.add('last-move');
    if (sq === selected) cell.classList.add('selected');
    if (sq === kingSq) cell.classList.add('in-check');

    const p = game.chess.get(sq);
    if (p) {
      const span = document.createElement('span');
      span.className = 'glyph ' + (p.color === 'w' ? 'wp' : 'bp');
      span.textContent = pieceHtml(p.color, p.type);
      cell.appendChild(span);
    }
    if (destSet.has(sq)) {
      const dot = document.createElement('span');
      dot.className = p ? 'dest capture' : 'dest';
      cell.appendChild(dot);
    }
    frag.appendChild(cell);
  }
  els.board.innerHTML = '';
  els.board.appendChild(frag);
}

// Gutter coordinate (statici: il mapping della scacchiera non cambia mai).
function buildCoords() {
  els.ranks.innerHTML = '';
  els.files.innerHTML = '';
  for (const r of ['8', '7', '6', '5', '4', '3', '2', '1']) {
    const c = document.createElement('span');
    c.className = 'coord'; c.textContent = r;
    els.ranks.appendChild(c);
  }
  for (const f of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
    const c = document.createElement('span');
    c.className = 'coord'; c.textContent = f;
    els.files.appendChild(c);
  }
}

function updateClocks() {
  if (!game) return;
  const s = game.state();
  els.clockWhiteTime.textContent = fmtTime(s.times.w);
  els.clockBlackTime.textContent = fmtTime(s.times.b);
  const active = game.clock.active;
  const live = !s.result && !awaitingResume;
  els.clockWhite.classList.toggle('active', active === 'w' && live);
  els.clockBlack.classList.toggle('active', active === 'b' && live);
  els.clockWhite.classList.toggle('low', s.times.w < 30000);
  els.clockBlack.classList.toggle('low', s.times.b < 30000);
}

function renderCaptured(s) {
  els.capturedWhite.innerHTML = s.captured.w
    .map((c) => `<span class="glyph bp">${pieceHtml('b', c.type)}</span>`).join('');
  els.capturedBlack.innerHTML = s.captured.b
    .map((c) => `<span class="glyph wp">${pieceHtml('w', c.type)}</span>`).join('');
}

function renderHistory(s) {
  const rows = [];
  for (let i = 0; i < s.history.length; i += 2) {
    const n = i / 2 + 1;
    const w = s.history[i] || '';
    const b = s.history[i + 1] || '';
    rows.push(`<span class="mv-num">${n}.</span><span class="mv">${w}</span><span class="mv">${b}</span>`);
  }
  els.history.innerHTML = rows.join('');
  els.history.scrollTop = els.history.scrollHeight;
}

function renderStatus(s) {
  els.turnIndicator.textContent = t('turn') + ' ' + (s.turn === 'w' ? t('white') : t('black'));
  els.turnIndicator.className = 'turn-indicator ' + (s.turn === 'w' ? 'turn-w' : 'turn-b');

  let text = '', cls = 'banner';
  if (s.result) {
    if (s.result.draw) {
      text = t('result_draw', { reason: reasonText(s.result.reason) });
      cls += ' end draw';
    } else {
      const side = s.result.winner === 'w' ? t('white') : t('black');
      text = t('result_win', { side, reason: reasonText(s.result.reason) });
      cls += ' end win';
    }
    els.turnIndicator.style.visibility = 'hidden';
  } else if (s.inCheck) {
    text = t('check');
    cls += ' check';
    els.turnIndicator.style.visibility = 'visible';
  } else {
    els.turnIndicator.style.visibility = 'visible';
  }
  els.banner.textContent = text;
  els.banner.className = cls;
  els.banner.style.display = text ? 'block' : 'none';
}

// ---------------- BOARD SIZING ----------------

// Lato casella = floor(min(larghezza, altezza disponibili) / 8.5), dove la mezza
// casella extra e' riservata ai gutter delle coordinate. Dipende SOLO dal
// viewport: nessun ricalcolo durante le mosse.
function resizeBoard() {
  if (els.gameScreen.style.display === 'none') return;
  const area = els.boardArea;
  const availW = area.clientWidth - 4;
  const availH = area.clientHeight - 4;
  // min(larghezza, altezza): su mobile cronologia e controlli stanno nel
  // drawer, quindi la riga 1fr della scacchiera ha quasi tutto il viewport
  // e in portrait vince comunque la larghezza (scacchiera a tutto schermo).
  const avail = Math.max(160, Math.min(availW, availH));
  // 8.3 = 8 caselle + 0.3 di gutter coordinate (v3.2: gutter minimo,
  // caselle piu' grandi a parita' di viewport).
  const sq = Math.max(20, Math.floor(avail / 8.3));
  const gut = Math.max(11, Math.round(sq * 0.3));
  const font = Math.max(10, Math.round(sq * 0.34));
  const wrap = els.boardWrap;
  wrap.style.setProperty('--sq', sq + 'px');
  wrap.style.setProperty('--gut', gut + 'px');
  wrap.style.setProperty('--coord-font', font + 'px');
}

// ---------------- PGN EXPORT ----------------

function exportPgn() {
  if (!game) return;
  const pgn = game.pgn();
  const fname = 'partita.pgn';
  let downloaded = false;
  try {
    const a = document.createElement('a');
    a.href = 'data:application/x-chess-pgn;charset=utf-8,' + encodeURIComponent(pgn);
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    downloaded = true;
  } catch (e) { downloaded = false; }

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(pgn)
      .then(() => flashExport(downloaded ? t('export_downloaded') : t('export_copied')))
      .catch(() => flashExport(downloaded ? t('export_downloaded') : t('export_manual')));
  } else {
    flashExport(downloaded ? t('export_downloaded') : t('export_failed'));
  }
}

function flashExport(msg) {
  const b = els.btnExport;
  if (b._t) clearTimeout(b._t);
  if (b._orig === undefined) b._orig = b.textContent;
  b.textContent = msg;
  b._t = setTimeout(() => { b.textContent = t('export_pgn'); }, 1600);
}

// ---------------- CONTROLS ----------------

function wireControls() {
  els.board.addEventListener('click', onBoardClick);
  els.resumeOverlay.addEventListener('click', doResume);

  els.btnUndo.addEventListener('click', () => {
    if (!game || awaitingResume) return;
    const r = game.undo();
    if (r.ok) { clearSelection(); autoSave(); render({ animate: true }); }
  });

  els.btnRestart.addEventListener('click', () => {
    if (!game) return;
    startGame(game.timeControl);
  });

  els.btnNew.addEventListener('click', showSetup);

  // Menù: pausa orologi + autosalvataggio + ritorno alla schermata iniziale.
  // La partita salvata resta ripristinabile via "Riprendi partita".
  els.btnMenu.addEventListener('click', () => {
    if (game) {
      if (!game.result) game.clock.pause(); // congela i tempi al millisecondo
      autoSave();
    }
    showSetup();
  });

  // Drawer mobile: toggle dal trigger, chiusura con tap fuori dal pannello.
  els.drawerTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    setDrawer(!els.drawer.classList.contains('open'));
  });
  document.addEventListener('click', (e) => {
    if (!els.drawer.classList.contains('open')) return;
    if (e.target.closest('#drawer') || e.target.closest('#drawer-trigger')) return;
    setDrawer(false);
  });

  els.btnExport.addEventListener('click', exportPgn);

  els.toggleSolo.addEventListener('change', () => {
    soloMode = els.toggleSolo.checked;
    if (game) { game.prefs.soloMode = soloMode; autoSave(); }
    render({ animate: true });
  });

  els.toggleAudio.addEventListener('change', () => {
    audioOn = els.toggleAudio.checked;
    if (game) { game.prefs.audio = audioOn; autoSave(); }
    if (audioOn) ensureAudio();
  });

  window.addEventListener('resize', resizeBoard);
  window.addEventListener('orientationchange', () => setTimeout(resizeBoard, 100));
  document.addEventListener('visibilitychange', () => { if (game) { game.checkTime(); render(); } });
}

// ---------------- BOOT ----------------

function init() {
  els = {
    setupScreen: $('setup-screen'),
    gameScreen: $('game-screen'),
    presets: $('presets'),
    themes: $('themes'),
    langSelect: $('lang-select'),
    customMin: $('custom-min'),
    customInc: $('custom-inc'),
    pgnInput: $('pgn-input'),
    btnImport: $('btn-import'),
    importError: $('import-error'),
    btnStart: $('btn-start'),
    btnResume: $('btn-resume'),
    board: $('board'),
    boardArea: $('board-area'),
    boardWrap: $('board-wrap'),
    ranks: $('ranks'),
    files: $('files'),
    resumeOverlay: $('resume-overlay'),
    clockWhite: $('clock-white'),
    clockBlack: $('clock-black'),
    clockWhiteTime: $('clock-white-time'),
    clockBlackTime: $('clock-black-time'),
    capturedWhite: $('captured-white'),
    capturedBlack: $('captured-black'),
    history: $('history'),
    turnIndicator: $('turn-indicator'),
    banner: $('banner'),
    btnUndo: $('btn-undo'),
    btnRestart: $('btn-restart'),
    btnNew: $('btn-new'),
    btnMenu: $('btn-menu'),
    btnExport: $('btn-export'),
    toggleSolo: $('toggle-solo'),
    toggleAudio: $('toggle-audio'),
    drawer: $('drawer'),
    drawerTrigger: $('drawer-trigger'),
    promoModal: $('promo-modal'),
    promoChoices: $('promo-choices'),
  };
  loadTheme();
  loadLang();
  initLangSelect();
  buildCoords();
  initSetup();
  wireControls();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}
