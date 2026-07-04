import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../src/chess.mjs';
import { Game, computeCaptured } from '../src/game.mjs';

function fakeNow(start = 1000) {
  let t = start;
  const fn = () => t;
  fn.advance = (ms) => { t += ms; };
  return fn;
}

test('computeCaptured deriva le liste dei catturati dallo storico', () => {
  const g = new Game();
  g.chess = new Chess('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1');
  g.move({ from: 'd1', to: 'h5' }); // Qh5
  g.move({ from: 'b8', to: 'c6' }); // Nc6
  g.move({ from: 'h5', to: 'e5' }); // Qxe5 il bianco cattura un pedone nero
  g.move({ from: 'c6', to: 'e5' }); // Nxe5 il nero cattura la donna bianca
  const cap = computeCaptured(g.chess);
  assert.equal(cap.w.length, 1);           // il bianco ha catturato 1 pezzo
  assert.equal(cap.w[0].type, 'p');        // un pedone (nero)
  assert.equal(cap.w[0].color, 'b');
  assert.equal(cap.b.length, 1);           // il nero ha catturato 1 pezzo
  assert.equal(cap.b[0].type, 'q');        // la donna (bianca)
  assert.equal(cap.b[0].color, 'w');
  // coerenza con la lista mantenuta incrementalmente da Game.move
  assert.deepEqual(cap, g.captured);
});

test('PGN export/import round-trip: FEN, storico e catturati coincidono', () => {
  const now = fakeNow();
  const g = new Game({ timeControl: { initialMs: 180000, incrementMs: 2000 }, now });
  g.move({ from: 'e2', to: 'e4' });
  g.move({ from: 'd7', to: 'd5' });
  g.move({ from: 'e4', to: 'd5' }); // exd5 cattura
  g.move({ from: 'd8', to: 'd5' }); // Qxd5 cattura

  const pgn = g.pgn();
  assert.ok(pgn.includes('exd5'));

  const g2 = Game.fromPgn(pgn, { timeControl: { initialMs: 180000, incrementMs: 2000 }, now: fakeNow() });
  assert.equal(g2.chess.fen(), g.chess.fen(), 'FEN uguale');
  assert.deepEqual(g2.chess.history(), g.chess.history(), 'storico uguale');
  assert.deepEqual(g2.captured, g.captured, 'catturati uguali');
  // gli orologi partono pieni e in pausa
  assert.equal(g2.clock.paused, true, 'orologio in pausa');
  assert.equal(g2.clock.timeLeft('w'), 180000);
  assert.equal(g2.clock.timeLeft('b'), 180000);
  assert.equal(g2.clock.active, g2.chess.turn());
});

test('fromPgn rileva fine partita (matto) da un PGN concluso', () => {
  const g = Game.fromPgn('1. f3 e5 2. g4 Qh4# 0-1');
  assert.ok(g.result, 'partita conclusa');
  assert.equal(g.result.winner, 'b');
  assert.equal(g.result.reason, 'scaccomatto');
});

test('serialize/restore include le preferenze soloMode e audio', () => {
  const now = fakeNow();
  const g = new Game({
    timeControl: { initialMs: 60000, incrementMs: 0 },
    now,
    prefs: { soloMode: true, audio: false },
  });
  g.move({ from: 'e2', to: 'e4' });

  const json = JSON.parse(JSON.stringify(g.serialize()));
  assert.deepEqual(json.prefs, { soloMode: true, audio: false });

  const g2 = Game.restore(json, fakeNow());
  assert.deepEqual(g2.prefs, { soloMode: true, audio: false });
  // l'orologio ripristinato riparte in pausa (Round 1: "Tocca per riprendere")
  assert.equal(g2.clock.paused, true);
});

test('restore su salvataggio senza prefs usa i default', () => {
  const now = fakeNow();
  const g = new Game({ timeControl: { initialMs: 60000, incrementMs: 0 }, now });
  g.move({ from: 'e2', to: 'e4' });
  const json = JSON.parse(JSON.stringify(g.serialize()));
  delete json.prefs; // salvataggio vecchio stile (v1 senza prefs)
  const g2 = Game.restore(json, fakeNow());
  assert.deepEqual(g2.prefs, { soloMode: false, audio: true });
});
