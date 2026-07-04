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

function gameFromFen(fen) {
  const g = new Game();
  g.chess = new Chess(fen);
  return g;
}

// --- EN PASSANT ---

test('en passant disponibile subito dopo la spinta doppia, SAN corretta', () => {
  const g = new Game();
  play(g, [
    { from: 'e2', to: 'e4' }, { from: 'a7', to: 'a6' },
    { from: 'e4', to: 'e5' }, { from: 'd7', to: 'd5' }, // spinta doppia accanto
  ]);
  const dests = g.legalMoves('e5').map((m) => m.to);
  assert.ok(dests.includes('d6'), 'en passant e5xd6 deve essere disponibile');
  const r = g.move({ from: 'e5', to: 'd6' });
  assert.ok(r.ok);
  assert.equal(r.san, 'exd6', 'SAN en passant');
  // pedone d5 rimosso
  assert.ok(!g.chess.get('d5'), 'il pedone catturato d5 deve sparire');
  assert.ok(g.chess.get('d6') && g.chess.get('d6').color === 'w');
});

test('en passant NON disponibile una mossa dopo', () => {
  const g = new Game();
  play(g, [
    { from: 'e2', to: 'e4' }, { from: 'a7', to: 'a6' },
    { from: 'e4', to: 'e5' }, { from: 'd7', to: 'd5' },
    { from: 'h2', to: 'h3' }, { from: 'h7', to: 'h6' }, // occasione persa
  ]);
  const dests = g.legalMoves('e5').map((m) => m.to);
  assert.ok(!dests.includes('d6'), 'en passant non piu\' disponibile');
  assert.equal(g.move({ from: 'e5', to: 'd6' }).ok, false);
});

// --- ARROCCO ---

test('arrocco corto e lungo consentiti', () => {
  const gk = gameFromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const short = gk.move({ from: 'e1', to: 'g1' });
  assert.ok(short.ok);
  assert.equal(short.san, 'O-O');

  const gq = gameFromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const long = gq.move({ from: 'e1', to: 'c1' });
  assert.ok(long.ok);
  assert.equal(long.san, 'O-O-O');
});

test('arrocco negato se il re e\' gia\' mosso', () => {
  // Diritti di arrocco assenti nella FEN => mossa illegale.
  const g = gameFromFen('r3k2r/8/8/8/8/8/8/R3K2R w - - 0 1');
  assert.equal(g.move({ from: 'e1', to: 'g1' }).ok, false);
});

test('arrocco negato con casella di transito attaccata', () => {
  // Torre nera in f8 attacca f1 (transito del re nell'arrocco corto).
  const g = gameFromFen('r4rk1/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  const dests = g.legalMoves('e1').map((m) => m.to);
  assert.ok(!dests.includes('g1'), 'arrocco corto vietato: f1 attaccata');
});

test('arrocco negato con casella occupata', () => {
  // Alfiere in f1 occupa il percorso dell'arrocco corto.
  const g = gameFromFen('r3k2r/8/8/8/8/8/8/R3KB1R w KQkq - 0 1');
  const dests = g.legalMoves('e1').map((m) => m.to);
  assert.ok(!dests.includes('g1'), 'arrocco corto vietato: f1 occupata');
});

test('arrocco negato se il re e\' sotto scacco', () => {
  // Torre nera in e8 da' scacco al re in e1 (re nero in h8).
  const g = gameFromFen('4r2k/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  const dests = g.legalMoves('e1').map((m) => m.to);
  assert.ok(!dests.includes('g1'));
  assert.ok(!dests.includes('c1'));
});

// --- PROMOZIONE ---

test('promozione a tutti e quattro i pezzi', () => {
  for (const [p, glyph] of [['q', '=Q'], ['r', '=R'], ['b', '=B'], ['n', '=N']]) {
    const g = gameFromFen('8/P7/8/8/8/8/8/k6K w - - 0 1');
    const r = g.move({ from: 'a7', to: 'a8', promotion: p });
    assert.ok(r.ok, `promozione ${p}`);
    assert.ok(r.san.includes(glyph), `SAN promozione ${p}: ${r.san}`);
    assert.equal(g.chess.get('a8').type, p);
  }
});

test('promozione con cattura sull\'ottava', () => {
  // Pedone b7 cattura in a8 (torre nera) e promuove a donna.
  const g = gameFromFen('r6k/1P6/8/8/8/8/8/7K w - - 0 1');
  const r = g.move({ from: 'b7', to: 'a8', promotion: 'q' });
  assert.ok(r.ok);
  assert.equal(r.san, 'bxa8=Q+', `SAN: ${r.san}`);
  assert.equal(g.chess.get('a8').type, 'q');
  assert.equal(g.chess.get('a8').color, 'w');
});

// --- PATTE ---

test('stallo rilevato come patta', () => {
  // Classico stallo: re nero in a8, donna bianca in b6, re bianco.
  const g = gameFromFen('k7/8/1Q6/8/8/8/8/K7 b - - 0 1');
  // Nero non ha mosse legali e non e' sotto scacco => stallo.
  // Attiviamo il controllo forzando una verifica sullo stato corrente:
  assert.ok(g.chess.isStalemate());
  // Passiamo attraverso Game: mossa bianca che crea lo stallo.
  const g2 = gameFromFen('k7/8/2Q5/8/8/8/8/K7 w - - 0 1');
  const r = g2.move({ from: 'c6', to: 'b6' }); // Qb6 -> stallo
  assert.ok(r.ok);
  const s = g2.state();
  assert.ok(s.result && s.result.draw);
  assert.equal(s.result.reason, 'stallo');
});

test('triplice ripetizione rilevata', () => {
  const g = new Game();
  const shuffle = [
    { from: 'g1', to: 'f3' }, { from: 'g8', to: 'f6' },
    { from: 'f3', to: 'g1' }, { from: 'f6', to: 'g8' },
    { from: 'g1', to: 'f3' }, { from: 'g8', to: 'f6' },
    { from: 'f3', to: 'g1' }, { from: 'f6', to: 'g8' },
  ];
  play(g, shuffle);
  const s = g.state();
  assert.ok(s.result && s.result.draw, 'deve essere patta');
  assert.equal(s.result.reason, 'triplice ripetizione');
});

test('regola delle 50 mosse rilevata', () => {
  // Contatore halfmove a 99; una mossa non-pedone/non-cattura -> 100 -> patta.
  const g = gameFromFen('7k/8/8/8/8/8/8/K6R w - - 99 60');
  const r = g.move({ from: 'h1', to: 'h2' });
  assert.ok(r.ok);
  const s = g.state();
  assert.ok(s.result && s.result.draw);
  assert.equal(s.result.reason, 'regola delle 50 mosse');
});

test('materiale insufficiente: K vs K, K+B vs K, K+N vs K', () => {
  for (const fen of [
    '8/8/8/4k3/8/8/8/4K3 w - - 0 1',        // K vs K
    '8/8/8/4k3/8/8/8/3BK3 w - - 0 1',        // K+B vs K
    '8/8/8/4k3/8/8/8/3NK3 w - - 0 1',        // K+N vs K
  ]) {
    const g = gameFromFen(fen);
    // forziamo il controllo di fine partita con una mossa neutra del re
    const r = g.move({ from: 'e1', to: 'f1' });
    assert.ok(r.ok, fen);
    const s = g.state();
    assert.ok(s.result && s.result.draw, `patta attesa: ${fen}`);
    assert.equal(s.result.reason, 'materiale insufficiente');
  }
});
