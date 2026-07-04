import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGS, KEYS, getDict, detect, isRtl } from '../src/i18n.mjs';
import { Game } from '../src/game.mjs';

function fakeNow(start = 1000) {
  let t = start;
  const fn = () => t;
  fn.advance = (ms) => { t += ms; };
  return fn;
}

// ---------------- i18n ----------------

test('esistono ~50 lingue, ognuna con codice, nome nativo e flag rtl', () => {
  assert.ok(LANGS.length >= 48, 'almeno 48 lingue');
  const seen = new Set();
  for (const l of LANGS) {
    assert.equal(typeof l.code, 'string');
    assert.ok(l.code.length > 0);
    assert.equal(typeof l.native, 'string');
    assert.ok(l.native.length > 0, `nome nativo per ${l.code}`);
    assert.equal(typeof l.rtl, 'boolean');
    assert.ok(!seen.has(l.code), `codice duplicato: ${l.code}`);
    seen.add(l.code);
  }
  assert.ok(seen.has('it'), 'italiano presente');
});

test("ogni lingua ha esattamente le stesse chiavi di 'it'", () => {
  const itKeys = [...KEYS].sort();
  assert.ok(itKeys.length >= 40, 'almeno 40 chiavi UI');
  for (const l of LANGS) {
    const dict = getDict(l.code);
    const keys = Object.keys(dict).sort();
    assert.deepEqual(keys, itKeys, `chiavi complete per ${l.code}`);
    for (const k of KEYS) {
      assert.equal(typeof dict[k], 'string', `${l.code}.${k} e' stringa`);
      assert.ok(dict[k].length > 0, `${l.code}.${k} non vuota`);
    }
  }
});

test('flag RTL corretti: solo ar, ur, fa, he', () => {
  const rtl = new Set(LANGS.filter((l) => l.rtl).map((l) => l.code));
  assert.deepEqual([...rtl].sort(), ['ar', 'fa', 'he', 'ur']);
  for (const c of ['ar', 'ur', 'fa', 'he']) assert.equal(isRtl(c), true, `${c} rtl`);
  for (const c of ['it', 'en', 'zh', 'ru']) assert.equal(isRtl(c), false, `${c} ltr`);
});

test('detect: match primario ISO con fallback it', () => {
  assert.equal(detect('it-IT'), 'it');
  assert.equal(detect('en-US'), 'en');
  assert.equal(detect('en'), 'en');
  assert.equal(detect('pt_BR'), 'pt');
  assert.equal(detect('zh-Hant-HK'), 'zh');
  assert.equal(detect('xx-YY'), 'it', 'lingua sconosciuta -> it');
  assert.equal(detect(''), 'it');
  assert.equal(detect(undefined), 'it');
  assert.equal(detect(null), 'it');
});

test('getDict fa fallback su it per chiave mancante', () => {
  const en = getDict('en');
  assert.equal(en.white, 'White');
  // lingua inesistente ritorna comunque il dizionario italiano completo
  const unknown = getDict('zz');
  assert.deepEqual(Object.keys(unknown).sort(), [...KEYS].sort());
  assert.equal(unknown.white, 'Bianco');
});

// ---------------- prefs soloMode / migrazione ----------------

test('prefs.soloMode di default false, audio true', () => {
  const g = new Game({ now: fakeNow() });
  assert.deepEqual(g.prefs, { soloMode: false, audio: true });
});

test('serialize/restore round-trip con soloMode', () => {
  const g = new Game({ prefs: { soloMode: true, audio: true }, now: fakeNow() });
  g.move({ from: 'e2', to: 'e4' });
  const json = JSON.parse(JSON.stringify(g.serialize()));
  assert.deepEqual(json.prefs, { soloMode: true, audio: true });
  const g2 = Game.restore(json, fakeNow());
  assert.deepEqual(g2.prefs, { soloMode: true, audio: true });
});

test('menù: pausa -> serialize -> restore conserva i tempi', () => {
  const now = fakeNow();
  const g = new Game({ timeControl: { initialMs: 60000, incrementMs: 0 }, now });
  now.advance(5000);            // il Bianco pensa 5s
  g.move({ from: 'e2', to: 'e4' });
  now.advance(3000);            // il Nero pensa 3s, poi si apre il Menù
  g.clock.pause();             // "Menù": congela gli orologi
  const before = g.state().times;
  const json = JSON.parse(JSON.stringify(g.serialize()));
  assert.deepEqual(json.remaining, { w: 55000, b: 57000 });
  now.advance(100000);         // tempo trascorso nel menù: non deve intaccare i tempi
  const g2 = Game.restore(json, now);
  assert.deepEqual(g2.state().times, before, 'tempi identici dopo il ripristino');
  assert.deepEqual(g2.state().times, { w: 55000, b: 57000 });
});

test('migrazione salvataggi v1: chiave legacy `rotate` scartata senza errore', () => {
  // Salvataggio vecchio stile con `rotate` e senza `soloMode`.
  const legacy = {
    version: 1,
    timeControl: { initialMs: 60000, incrementMs: 0 },
    history: ['e4'],
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    remaining: { w: 60000, b: 60000 },
    captured: { w: [], b: [] },
    result: null,
    active: 'b',
    prefs: { rotate: true, audio: false },
  };
  const g = Game.restore(legacy, fakeNow());
  assert.equal('rotate' in g.prefs, false, 'rotate scartato');
  assert.deepEqual(g.prefs, { soloMode: false, audio: false });
  // e non ricompare nella riserializzazione
  const json = JSON.parse(JSON.stringify(g.serialize()));
  assert.equal('rotate' in json.prefs, false);
  assert.deepEqual(json.prefs, { soloMode: false, audio: false });
});

test('migrazione via costruttore diretto: rotate ignorato', () => {
  const g = new Game({ prefs: { rotate: false, audio: true }, now: fakeNow() });
  assert.deepEqual(g.prefs, { soloMode: false, audio: true });
});
