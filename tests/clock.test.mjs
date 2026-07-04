import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Clock } from '../src/clock.mjs';

// Sorgente temporale falsa e controllabile.
function fakeNow() {
  let t = 1000;
  const fn = () => t;
  fn.advance = (ms) => { t += ms; };
  fn.set = (v) => { t = v; };
  return fn;
}

test('incremento accreditato solo a chi ha mosso', () => {
  const now = fakeNow();
  const c = new Clock({ whiteMs: 10000, blackMs: 10000, incrementMs: 2000, now });
  c.start('w');
  now.advance(3000); // bianco usa 3s
  c.press('w');      // bianco: 10000-3000+2000 = 9000, tocca al nero
  assert.equal(c.timeLeft('w'), 9000);
  assert.equal(c.timeLeft('b'), 10000); // nero invariato, niente incremento
});

test('cambio turno avvia orologio avversario', () => {
  const now = fakeNow();
  const c = new Clock({ whiteMs: 10000, blackMs: 10000, incrementMs: 0, now });
  c.start('w');
  now.advance(1000);
  c.press('w');
  assert.equal(c.active, 'b');
  now.advance(4000); // ora scorre il nero
  assert.equal(c.timeLeft('b'), 6000);
  assert.equal(c.timeLeft('w'), 9000); // bianco fermo
});

test('bandierina: scadenza tempo del colore attivo', () => {
  const now = fakeNow();
  let flagged = null;
  const c = new Clock({ whiteMs: 5000, blackMs: 5000, incrementMs: 0, now });
  c.onFlag((color) => { flagged = color; });
  c.start('w');
  now.advance(5001);
  assert.equal(c.checkFlag(), 'w');
  assert.equal(flagged, 'w');
  assert.equal(c.timeLeft('w'), 0);
});

test('pause/resume non consuma tempo mentre in pausa', () => {
  const now = fakeNow();
  const c = new Clock({ whiteMs: 10000, blackMs: 10000, incrementMs: 0, now });
  c.start('w');
  now.advance(1000);
  c.pause();
  now.advance(50000); // tempo reale passa ma in pausa
  c.resume();
  assert.equal(c.timeLeft('w'), 9000);
});
