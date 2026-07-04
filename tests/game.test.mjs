import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../src/chess.mjs';
import { Game } from '../src/game.mjs';

function fakeNow(start = 1000) {
  let t = start;
  const fn = () => t;
  fn.advance = (ms) => { t += ms; };
  return fn;
}

test('undo ripristina posizione, turno e cronologia; NON il tempo', () => {
  const now = fakeNow();
  const g = new Game({ timeControl: { initialMs: 60000, incrementMs: 0 }, now });
  now.advance(5000);
  g.move({ from: 'e2', to: 'e4' }); // bianco usa 5s (senza incremento)
  now.advance(3000);
  g.move({ from: 'e7', to: 'e5' }); // nero usa 3s

  const beforeUndoFen = g.chess.fen();
  const wTimeSpent = g.clock.timeLeft('w'); // 55000
  const bTimeSpent = g.clock.timeLeft('b'); // 57000
  assert.equal(wTimeSpent, 55000);
  assert.equal(bTimeSpent, 57000);

  const r = g.undo();
  assert.ok(r.ok);
  // posizione: torna dopo e4 (turno nero)
  assert.equal(g.chess.turn(), 'b');
  assert.deepEqual(g.chess.history(), ['e4']);
  assert.notEqual(g.chess.fen(), beforeUndoFen);
  // tempo NON restituito: resta consumato
  assert.equal(g.clock.timeLeft('w'), 55000);
  assert.equal(g.clock.timeLeft('b'), 57000);
});

test('undo di una cattura ripristina la lista dei catturati', () => {
  const g = new Game();
  g.chess = new Chess('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1');
  g.move({ from: 'd1', to: 'h5' }); // Qh5
  g.move({ from: 'b8', to: 'c6' }); // Nc6
  g.move({ from: 'h5', to: 'e5' }); // Qxe5 cattura pedone nero
  assert.equal(g.captured.w.length, 1);
  assert.equal(g.captured.w[0].type, 'p');
  g.undo();
  assert.equal(g.captured.w.length, 0);
});

test('bandierina = sconfitta al tempo (avversario con materiale sufficiente)', () => {
  const now = fakeNow();
  const g = new Game({ timeControl: { initialMs: 2000, incrementMs: 0 }, now });
  // bianco muove, poi il nero lascia scadere il tempo
  g.move({ from: 'e2', to: 'e4' }); // ora tocca al nero
  now.advance(2500);               // nero supera il proprio tempo
  const res = g.checkTime();
  assert.ok(res, 'partita finita');
  assert.equal(res.winner, 'w');
  assert.equal(res.reason, 'tempo scaduto');
});

test('bandierina con avversario a materiale insufficiente = patta', () => {
  const now = fakeNow();
  const g = new Game({ timeControl: { initialMs: 2000, incrementMs: 0 }, now });
  // Il bianco fa scadere il tempo, ma l'avversario (nero) ha solo il re
  // e non puo' dare matto: la bandierina vale patta.
  g.chess = new Chess('7k/8/8/8/8/8/8/KQ6 w - - 0 1');
  // tocca al bianco (attivo 'w'); il bianco fa scadere il tempo.
  now.advance(2500);
  const res = g.checkTime();
  assert.ok(res, 'partita finita');
  assert.equal(res.draw, true);
  assert.match(res.reason, /materiale insufficiente/);
});

test('serialize/restore round-trip', () => {
  const now = fakeNow();
  const g = new Game({ timeControl: { initialMs: 180000, incrementMs: 2000 }, now });
  now.advance(4000);
  g.move({ from: 'e2', to: 'e4' });
  now.advance(2000);
  g.move({ from: 'c7', to: 'c5' });
  now.advance(1000);
  g.move({ from: 'g1', to: 'f3' });

  const json = JSON.parse(JSON.stringify(g.serialize()));
  const g2 = Game.restore(json, fakeNow());

  assert.equal(g2.chess.fen(), g.chess.fen(), 'FEN uguale');
  assert.deepEqual(g2.chess.history(), g.chess.history(), 'storico uguale');
  assert.equal(g2.chess.turn(), g.chess.turn(), 'turno uguale');
  assert.equal(g2.clock.timeLeft('w'), g.clock.timeLeft('w'), 'tempo bianco');
  assert.equal(g2.clock.timeLeft('b'), g.clock.timeLeft('b'), 'tempo nero');
  // la posizione ricostruita e' giocabile
  assert.ok(g2.legalMoves('d7').length > 0);
});

test('incremento accreditato tramite Game.move solo a chi muove', () => {
  const now = fakeNow();
  const g = new Game({ timeControl: { initialMs: 60000, incrementMs: 5000 }, now });
  now.advance(10000);
  g.move({ from: 'e2', to: 'e4' }); // bianco: 60000-10000+5000 = 55000
  assert.equal(g.clock.timeLeft('w'), 55000);
  assert.equal(g.clock.timeLeft('b'), 60000);
});
