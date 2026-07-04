import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../src/chess.mjs';
import { Game } from '../src/game.mjs';

function play(game, moves) {
  for (const m of moves) {
    const r = game.move(m);
    assert.ok(r.ok, `mossa fallita: ${JSON.stringify(m)}`);
  }
}

// Prepara una Game su una posizione data (una mossa prima del matto).
function gameFromFen(fen) {
  const g = new Game();
  g.chess = new Chess(fen);
  return g;
}

test("matto dell'imbecille (fool's mate) - vince il nero", () => {
  const g = new Game();
  play(g, [
    { from: 'f2', to: 'f3' },
    { from: 'e7', to: 'e5' },
    { from: 'g2', to: 'g4' },
    { from: 'd8', to: 'h4' },
  ]);
  const s = g.state();
  assert.ok(s.result, 'risultato deve esistere');
  assert.equal(s.result.winner, 'b');
  assert.equal(s.result.reason, 'scaccomatto');
  assert.equal(g.move({ from: 'e1', to: 'e2' }).ok, false, 'partita chiusa');
});

test('matto affogato (smothered mate) - vince il bianco', () => {
  // Re nero soffocato in h8 dai propri pezzi; Cf7# dal cavallo in g5.
  const g = gameFromFen('6rk/6pp/8/6N1/8/8/8/7K w - - 0 1');
  const r = g.move({ from: 'g5', to: 'f7' });
  assert.ok(r.ok);
  assert.equal(r.san, 'Nf7#');
  const s = g.state();
  assert.ok(s.result);
  assert.equal(s.result.winner, 'w');
  assert.equal(s.result.reason, 'scaccomatto');
});

test('matto di corridoio (back-rank mate) - vince il bianco', () => {
  // Re nero in g8 bloccato dai pedoni f7/g7/h7; Te8#.
  const g = gameFromFen('6k1/5ppp/8/8/8/8/8/4R2K w - - 0 1');
  const r = g.move({ from: 'e1', to: 'e8' });
  assert.ok(r.ok);
  assert.equal(r.san, 'Re8#');
  const s = g.state();
  assert.ok(s.result);
  assert.equal(s.result.winner, 'w');
  assert.equal(s.result.reason, 'scaccomatto');
});

test('matto dello scolaro (scholar mate) - vince il bianco', () => {
  const g = new Game();
  play(g, [
    { from: 'e2', to: 'e4' }, { from: 'e7', to: 'e5' },
    { from: 'f1', to: 'c4' }, { from: 'b8', to: 'c6' },
    { from: 'd1', to: 'h5' }, { from: 'g8', to: 'f6' },
    { from: 'h5', to: 'f7' }, // Qxf7#
  ]);
  const s = g.state();
  assert.ok(s.result, 'scholar mate');
  assert.equal(s.result.winner, 'w');
  assert.equal(s.result.reason, 'scaccomatto');
});
